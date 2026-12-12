import type {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameSecretGuide,
  LocalizedTextMap,
  MapBackupSource,
} from '../types';
import {
  DEFAULT_CIRCUIT_CONFIG,
  emitCircuitFailover,
  isSourceAllowedByCircuit,
  recordProviderFailure,
  recordProviderSuccess,
} from './multiSourceService';
import {
  isBlockedExternalEmbedSite,
  isCrossGameLeakageUrl,
  normalizePortableAssetPath,
  validateExternalMapUrl,
} from './mapImageService';

export interface MapSource {
  id: string;
  type: 'xyz_tiles' | 'image_overlay';
  url: string;
  bounds: [[number, number], [number, number]];
  minZoom?: number;
  maxZoom?: number;
}

export interface SecretMarker {
  id: string;
  category: 'secret_location' | 'treasure' | 'rare_vehicle' | 'easter_egg' | 'boss';
  specialty: string;
  x: number;
  y: number;
  title: Record<string, string>;
  description: Record<string, string>;
  imageUrl?: string;
  verified: boolean;
}

export interface GameMapPackage {
  gameId: string;
  title: Record<string, string>;
  theme: { accent: string; surface: string; cardRadius: string };
  mapSources: MapSource[];
  secretDataFeeds: string[];
  markers: SecretMarker[];
}

function resolvePackageUrl(pathOrUrl: string): string {
  const trimmed = pathOrUrl.trim();
  if (!trimmed || /^(javascript|vbscript|file):/i.test(trimmed) || trimmed.includes('..')) {
    return '';
  }
  if (/^(https?:|blob:|data:)/i.test(trimmed)) {
    return trimmed;
  }
  const baseUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : './';

  if (trimmed.startsWith('./')) {
    return `${baseUrl}${trimmed.slice(2)}`;
  }
  if (trimmed.startsWith('/')) {
    return `${baseUrl}${trimmed.slice(1)}`;
  }
  return `${baseUrl}${trimmed}`;
}

/**
 * Silent probe verifying a map tile or image source loads cleanly within timeoutMs
 * before mounting or switching providers inside the site (no external redirects).
 */
export async function probeMapSource(source: MapSource, timeoutMs = 2500): Promise<boolean> {
  const rawUrl =
    source.type === 'xyz_tiles'
      ? source.url.replace('{z}', '1').replace('{x}', '0').replace('{y}', '0')
      : source.url;

  const testUrl = resolvePackageUrl(rawUrl);
  if (!testUrl) return false;
  if (typeof Image === 'undefined') {
    return /^(\.|\/|https?:)/i.test(rawUrl.trim());
  }

  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.src = '';
      resolve(false);
    }, timeoutMs);

    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth > 0);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    img.referrerPolicy = 'no-referrer';
    img.src = testUrl;
  });
}

/**
 * Selects the first healthy map source silently from the multi-source priority list
 * and integrates with the global circuit breaker so UI toast stays accurate.
 */
export async function resolveWorkingMapSource(
  sources: MapSource[],
  context?: { gameId?: string; mapId?: string; timeoutMs?: number },
): Promise<MapSource | null> {
  if (!Array.isArray(sources) || sources.length === 0) return null;
  const timeoutMs = context?.timeoutMs ?? 2500;
  let primaryFailed = false;
  let primaryTripped = false;

  for (let i = 0; i < sources.length; i += 1) {
    const source = sources[i];
    if (!source || !source.url) continue;

    if (!isSourceAllowedByCircuit(source.url, Date.now(), DEFAULT_CIRCUIT_CONFIG)) {
      if (i === 0) primaryFailed = true;
      continue;
    }

    const ok = await probeMapSource(source, timeoutMs);
    if (ok) {
      recordProviderSuccess(source.url);
      if (primaryFailed && i > 0 && context?.gameId && context?.mapId) {
        emitCircuitFailover({
          resourceKind: 'map',
          gameId: context.gameId,
          mapId: context.mapId,
          fromUrl: sources[0].url,
          toUrl: source.url,
          toLabel: source.id,
          usedBackupIndex: i - 1,
          circuitTripped: primaryTripped,
          timestampMs: Date.now(),
        });
      }
      return source;
    }

    const failInfo = recordProviderFailure(source.url, Date.now(), DEFAULT_CIRCUIT_CONFIG);
    if (i === 0) {
      primaryFailed = true;
      primaryTripped = failInfo.tripped;
    }
  }

  return sources[sources.length - 1] ?? null;
}

/**
 * Imports and merges inline package markers and all external/static secretDataFeeds
 * while deduplicating strictly by ID and (category + rounded coordinates).
 */
export async function importAndMergeGameSecrets(pkg: GameMapPackage): Promise<SecretMarker[]> {
  const merged = new Map<string, SecretMarker>();
  const coordSeen = new Set<string>();

  const registerItem = (item: SecretMarker) => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      typeof item.x !== 'number' ||
      typeof item.y !== 'number' ||
      !Number.isFinite(item.x) ||
      !Number.isFinite(item.y) ||
      item.x < 0 ||
      item.x > 10000 ||
      item.y < 0 ||
      item.y > 10000
    ) {
      return;
    }
    const coordKey = `${item.category}_${Math.round(item.x)}_${Math.round(item.y)}`;
    if (!merged.has(item.id) && !coordSeen.has(coordKey)) {
      merged.set(item.id, item);
      coordSeen.add(coordKey);
    }
  };

  for (const marker of pkg.markers || []) {
    registerItem(marker);
  }

  if (typeof fetch !== 'function' || !Array.isArray(pkg.secretDataFeeds)) {
    return Array.from(merged.values());
  }

  const feedResults = await Promise.allSettled(
    pkg.secretDataFeeds.slice(0, 8).map(async (feedUrl) => {
      const resolved = resolvePackageUrl(feedUrl);
      if (!resolved) return [];
      const res = await fetch(resolved, { cache: 'no-cache' });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : Array.isArray(data?.markers) ? data.markers : [];
    }),
  );

  for (const result of feedResults) {
    if (result.status !== 'fulfilled') continue;
    for (const item of result.value as SecretMarker[]) {
      registerItem(item);
    }
  }

  return Array.from(merged.values());
}

export function mapSecretCategoryToCommunity(
  category: SecretMarker['category'] | string,
): CommunityMarkerCategory {
  const norm = String(category || '').toLowerCase().trim();
  if (norm === 'treasure') return 'treasure';
  if (norm === 'rare_vehicle' || norm === 'vehicle') return 'rare_vehicle';
  if (norm === 'easter_egg' || norm === 'mystery') return 'mystery';
  if (norm === 'boss' || norm === 'container_poi' || norm === 'poi') return 'container_poi';
  return 'secret';
}

export function secretMarkerToCommunityMarker(
  item: SecretMarker,
  gameId: string,
  mapId: string,
  index = 0,
): CommunityMarkerRecord {
  const titleEn = item.title?.en?.trim() || item.title?.ar?.trim() || item.id;
  const titleAr = item.title?.ar?.trim() || titleEn;
  const descEn = item.description?.en?.trim() || item.description?.ar?.trim() || '';
  const descAr = item.description?.ar?.trim() || descEn;
  const localizedTitle: LocalizedTextMap = {
    en: titleEn,
    ar: titleAr,
    ...(item.title?.fr ? { fr: item.title.fr } : {}),
    ...(item.title?.es ? { es: item.title.es } : {}),
    ...(item.title?.tr ? { tr: item.title.tr } : {}),
  };
  const localizedDescription: LocalizedTextMap = {
    en: descEn,
    ar: descAr,
    ...(item.description?.fr ? { fr: item.description.fr } : {}),
    ...(item.description?.es ? { es: item.description.es } : {}),
    ...(item.description?.tr ? { tr: item.description.tr } : {}),
  };
  const now = Date.now() - index;
  const category = mapSecretCategoryToCommunity(item.category);

  return {
    id: item.id,
    gameId,
    mapId,
    title: titleEn,
    description: descEn,
    ...(item.specialty ? { accessGuide: item.specialty.slice(0, 120) } : {}),
    ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
    pinned: Boolean(item.verified || category === 'treasure'),
    tipsCount: 0,
    category,
    x: Math.round(Math.max(0, Math.min(10000, item.x)) * 100) / 100,
    z: Math.round(Math.max(0, Math.min(10000, item.y)) * 100) / 100,
    authorUid: 'atlas_package_feed',
    authorName: 'Atlas Package',
    confirmCount: item.verified ? 6 : 2,
    rejectCount: 0,
    moderationStatus: item.verified ? 'verified' : 'pending_review',
    localizedTitle,
    localizedDescription,
    createdAtMs: now,
    updatedAtMs: now,
    sourceScope: 'static',
  };
}

export function secretMarkerToSecretGuide(
  item: SecretMarker,
  mapId: string,
): GameSecretGuide {
  const title = item.title?.en?.trim() || item.title?.ar?.trim() || item.id;
  const titleAr = item.title?.ar?.trim() || title;
  const description = item.description?.en?.trim() || item.description?.ar?.trim() || '';
  const descriptionAr = item.description?.ar?.trim() || description;
  const category = mapSecretCategoryToCommunity(item.category);
  const difficulty: GameSecretGuide['difficulty'] =
    item.category === 'boss' ? 'hard' : item.category === 'treasure' ? 'medium' : 'medium';

  return {
    id: item.id.startsWith('sec_') ? item.id : `sec_${item.id}`,
    title,
    titleAr,
    description,
    descriptionAr,
    unlockSteps: item.specialty || description,
    unlockStepsAr: item.specialty || descriptionAr,
    ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
    difficulty,
    category,
    mapId,
    x: Math.round(Math.max(0, Math.min(10000, item.x)) * 100) / 100,
    z: Math.round(Math.max(0, Math.min(10000, item.y)) * 100) / 100,
    ...(item.verified ? { verified: true } : {}),
  };
}

export function packageMapSourcesToBackups(
  sources: MapSource[],
  gameId?: string,
): MapBackupSource[] {
  const out: MapBackupSource[] = [];
  const seen = new Set<string>();
  for (const s of sources) {
    if (!s || !s.url) continue;
    const isXyz = s.type === 'xyz_tiles';
    const check = validateExternalMapUrl(s.url, isXyz);
    if (!check.valid || !check.normalized) continue;
    const normalized = normalizePortableAssetPath(check.normalized);
    if (isBlockedExternalEmbedSite(normalized)) continue;
    if (isCrossGameLeakageUrl(gameId || '', normalized)) continue;
    const key = `${isXyz ? 'xyz_tiles' : 'image_url'}:${normalized}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      sourceType: isXyz ? 'xyz_tiles' : 'image_url',
      sourceUrl: normalized,
      label: s.id,
    });
  }
  return out;
}

export async function fetchGameMapPackage(
  gameId: string,
  signal?: AbortSignal,
): Promise<GameMapPackage | null> {
  if (!gameId || gameId === 'arma_reforger' || typeof fetch !== 'function') {
    return null;
  }
  const safeId = gameId.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const url = resolvePackageUrl(`./data/games/${safeId}.json`);
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: 'no-cache', signal });
    if (!res.ok) return null;
    const json = (await res.json()) as Partial<GameMapPackage>;
    if (
      !json ||
      typeof json.gameId !== 'string' ||
      !Array.isArray(json.markers) ||
      (!Array.isArray(json.mapSources) && !Array.isArray(json.secretDataFeeds))
    ) {
      return null;
    }
    return {
      gameId: json.gameId,
      title: json.title && typeof json.title === 'object' ? json.title : { en: json.gameId, ar: json.gameId },
      theme: json.theme || { accent: '#fbbf24', surface: '#0b1018', cardRadius: '10px' },
      mapSources: Array.isArray(json.mapSources) ? json.mapSources : [],
      secretDataFeeds: Array.isArray(json.secretDataFeeds) ? json.secretDataFeeds : [],
      markers: json.markers,
    };
  } catch {
    return null;
  }
}

export function mergePackageIntoMapConfig(
  mapConfig: ExploreMapConfig,
  pkg: GameMapPackage | null,
): ExploreMapConfig {
  if (!pkg || pkg.gameId !== mapConfig.gameId || !Array.isArray(pkg.mapSources) || pkg.mapSources.length === 0) {
    return mapConfig;
  }
  const extraBackups = packageMapSourcesToBackups(pkg.mapSources, mapConfig.gameId);
  const seen = new Set<string>(
    [mapConfig.sourceUrl, mapConfig.imageUrl]
      .filter((u): u is string => typeof u === 'string' && u.length > 0)
      .map((u) => normalizePortableAssetPath(u)),
  );
  const existingBackups = Array.isArray(mapConfig.backupSources) ? mapConfig.backupSources : [];
  existingBackups.forEach((b) => seen.add(normalizePortableAssetPath(b.sourceUrl)));
  const appended = extraBackups.filter((b) => !seen.has(b.sourceUrl));
  if (appended.length === 0) return mapConfig;
  return {
    ...mapConfig,
    backupSources: [...existingBackups, ...appended].slice(0, 6),
  };
}
