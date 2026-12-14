import type {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  GameSecretGuide,
  PlatformLocale,
} from '../types';
import { isRtlLocale } from '../i18n/platformI18n';
import type { GlobalSearchEntry } from './sessionResumeService';

export const OPEN_GTA6_BASE_URL = 'https://fbritoferreira.github.io/gta6';
export const OPEN_GTA6_LOCAL_BASE_URL = './data/gta6';
export const OPEN_GTA6_EMBED_URL =
  'https://fbritoferreira.github.io/gta6/?embed=1&view=-0.39/403.8/496.1';
export const OPEN_GTA6_DIRECT_URL =
  'https://fbritoferreira.github.io/gta6/?view=-0.39%2F403.8%2F496.1';
export const OPEN_GTA6_CATEGORIES_URL = `${OPEN_GTA6_BASE_URL}/data/categories.json`;
export const OPEN_GTA6_DISTRICTS_URL = `${OPEN_GTA6_BASE_URL}/data/districts.json`;
export const OPEN_GTA6_LOCATIONS_URL = `${OPEN_GTA6_BASE_URL}/data/locations.json`;
export const OPEN_GTA6_PLACES_URL = `${OPEN_GTA6_BASE_URL}/data/places.json`;
export const OPEN_GTA6_LOCAL_CATEGORIES_URL = `${OPEN_GTA6_LOCAL_BASE_URL}/categories.json`;
export const OPEN_GTA6_LOCAL_DISTRICTS_URL = `${OPEN_GTA6_LOCAL_BASE_URL}/districts.json`;
export const OPEN_GTA6_LOCAL_LOCATIONS_URL = `${OPEN_GTA6_LOCAL_BASE_URL}/locations.json`;
export const OPEN_GTA6_LOCAL_PLACES_URL = `${OPEN_GTA6_LOCAL_BASE_URL}/places.json`;

export const OPEN_GTA6_ATTRIBUTION_EN = 'Open GTA 6 Map · CC BY 4.0';
export const OPEN_GTA6_ATTRIBUTION_AR = 'Open GTA 6 Map · CC BY 4.0';

// Strictly non-Arma GTA6 scoped cache key
export const OPEN_GTA6_CACHE_KEY = 'game_gta6_open_gta6_bundle_v1';
export const OPEN_GTA6_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const OPEN_GTA6_UPDATED_EVENT = 'atlas-open-gta6-updated';

export interface OpenGta6KindMeta {
  key: string;
  name: string;
  colour?: string;
  icon?: string;
  group?: string;
  pinnable?: boolean;
}

export interface OpenGta6CategoriesFile {
  groups?: string[];
  kinds?: OpenGta6KindMeta[];
}

export interface OpenGta6DistrictItem {
  name: string;
  x?: number;
  y?: number;
  rings?: number[][][];
}

export interface OpenGta6RawLocation {
  id?: string | number;
  kind?: string;
  x?: number;
  y?: number;
  name?: string;
  type?: string;
  description?: string;
  screenshot?: string;
  area?: string;
  region?: string;
  confidence?: string;
  source_urls?: string[];
  edition?: string;
}

export interface OpenGta6CompactLocation {
  id: string;
  t: string; // display title
  k: string; // kind key
  kn: string; // human kind label
  g?: string; // category group
  col?: string; // hex colour
  ico?: string; // glyph icon
  a: string; // area/district
  r: string; // region
  d: string; // short description
  x: number;
  y: number;
  c: CommunityMarkerCategory;
  s: 0 | 1; // 1 = easteregg / secret highlight
  img?: string;
}

export interface OpenGta6LiveBundle {
  schemaVersion: 1;
  fetchedAtMs: number;
  sourceName: string;
  attribution: string;
  totalLocations: number;
  secretsCount: number;
  districtsCount: number;
  categoriesCount: number;
  districts: Array<{ name: string; x: number; y: number }>;
  markers: CommunityMarkerRecord[];
  secretGuides: GameSecretGuide[];
  searchIndex: OpenGta6CompactLocation[];
}

let memoryBundle: OpenGta6LiveBundle | null = null;
let inFlightSyncPromise: Promise<OpenGta6LiveBundle | null> | null = null;

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function getOpenGta6Attribution(lang: PlatformLocale): string {
  return isRtlLocale(lang) ? OPEN_GTA6_ATTRIBUTION_AR : OPEN_GTA6_ATTRIBUTION_EN;
}

export function resolveOpenGta6ScreenshotUrl(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const rel = clean.replace(/^\/+/, '').replace(/^\.\//, '');
  return `${OPEN_GTA6_BASE_URL}/${rel}`;
}

export function mapOpenGta6KindToCategory(
  kindRaw?: string,
  groupRaw?: string,
  typeRaw?: string,
): CommunityMarkerCategory {
  const haystack = `${kindRaw || ''} ${groupRaw || ''} ${typeRaw || ''}`.toLowerCase();
  if (
    haystack.includes('vehicle') ||
    haystack.includes('car') ||
    haystack.includes('boat') ||
    haystack.includes('plane') ||
    haystack.includes('heli') ||
    haystack.includes('bike') ||
    haystack.includes('garage') ||
    haystack.includes('dealership')
  ) {
    return 'rare_vehicle';
  }
  if (
    haystack.includes('weapon') ||
    haystack.includes('gun') ||
    haystack.includes('rifle') ||
    haystack.includes('ammo') ||
    haystack.includes('ammunition') ||
    haystack.includes('pawn')
  ) {
    return 'weapon';
  }
  if (
    haystack.includes('mystery') ||
    haystack.includes('ufo') ||
    haystack.includes('ghost') ||
    haystack.includes('anomaly') ||
    haystack.includes('easter') ||
    haystack.includes('cult')
  ) {
    return 'mystery';
  }
  if (
    haystack.includes('collectible') ||
    haystack.includes('stash') ||
    haystack.includes('vault') ||
    haystack.includes('treasure') ||
    haystack.includes('cash') ||
    haystack.includes('safe') ||
    haystack.includes('flamingo') ||
    haystack.includes('card') ||
    haystack.includes('gold')
  ) {
    return 'treasure';
  }
  if (
    haystack.includes('crime') ||
    haystack.includes('secret') ||
    haystack.includes('heist') ||
    haystack.includes('scoop') ||
    haystack.includes('bunker')
  ) {
    return 'secret';
  }
  return 'container_poi';
}

function isExplicitEasterEggOrSecret(
  loc: OpenGta6RawLocation,
  kindMeta?: OpenGta6KindMeta,
): boolean {
  const kind = (loc.kind || '').trim().toLowerCase();
  if (kind === 'easteregg' || kind === 'secret') return true;
  const metaName = (kindMeta?.name || '').toLowerCase();
  if (metaName.includes('easter egg') || metaName.includes('secrets and easter')) return true;
  return false;
}

function isCollectibleOrSecretLocation(
  loc: OpenGta6RawLocation,
  kindMeta?: OpenGta6KindMeta,
): boolean {
  if (isExplicitEasterEggOrSecret(loc, kindMeta)) return true;
  const group = (kindMeta?.group || '').toLowerCase();
  if (group === 'collectibles') return true;
  const text = `${loc.kind || ''} ${kindMeta?.name || ''} ${loc.type || ''} ${loc.name || ''}`.toLowerCase();
  return (
    group === 'crime' ||
    /\b(collectible|secret|easter|treasure|stash|vault|heist|flamingo|mystery|ufo|bunker|hidden)\b/.test(
      text,
    )
  );
}

function normalizeTitleKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .trim();
}

function clampCoord(val: unknown, fallback = 500): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(1000, n)) * 100) / 100;
}

function findNearestDistrict(
  x: number,
  y: number,
  districts: Array<{ name: string; x: number; y: number }>,
): string {
  if (districts.length === 0) return '';
  let best = districts[0];
  let bestDist = Infinity;
  for (const d of districts) {
    const dist = (d.x - x) * (d.x - x) + (d.y - y) * (d.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return bestDist <= 180 * 180 ? best.name : '';
}

export function normalizeOpenGta6Bundle(
  raw: {
    categories?: OpenGta6CategoriesFile | null;
    districts?: OpenGta6DistrictItem[] | null;
    locations?: OpenGta6RawLocation[] | null;
    places?: OpenGta6RawLocation[] | null;
  },
  opts?: {
    fetchedAtMs?: number;
    existingSecretTitles?: string[];
  },
): OpenGta6LiveBundle {
  const fetchedAtMs = opts?.fetchedAtMs ?? Date.now();
  const kinds = Array.isArray(raw.categories?.kinds) ? raw.categories!.kinds! : [];
  const kindMap = new Map<string, OpenGta6KindMeta>();
  for (const k of kinds) {
    if (k && typeof k.key === 'string' && k.key.trim()) {
      kindMap.set(k.key.trim().toLowerCase(), k);
    }
  }

  const rawDistricts = Array.isArray(raw.districts) ? raw.districts : [];
  const districts: Array<{ name: string; x: number; y: number }> = [];
  const seenDistrictNames = new Set<string>();
  for (const d of rawDistricts) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    if (!name || seenDistrictNames.has(name.toLowerCase())) continue;
    seenDistrictNames.add(name.toLowerCase());
    districts.push({
      name,
      x: clampCoord(d.x, 500),
      y: clampCoord(d.y, 500),
    });
  }

  const existingTitleSet = new Set(
    (opts?.existingSecretTitles || []).map(normalizeTitleKey).filter(Boolean),
  );

  const rawLocations = [
    ...(Array.isArray(raw.locations) ? raw.locations : []),
    ...(Array.isArray(raw.places) ? raw.places : []),
  ];
  const seenIds = new Set<string>();
  const seenSpotKeys = new Set<string>();

  const searchIndex: OpenGta6CompactLocation[] = [];
  const explicitSecrets: OpenGta6CompactLocation[] = [];
  const collectibleItems: OpenGta6CompactLocation[] = [];

  for (let i = 0; i < rawLocations.length; i++) {
    const loc = rawLocations[i];
    if (!loc || typeof loc !== 'object') continue;
    const rawId =
      loc.id !== undefined && loc.id !== null && String(loc.id).trim()
        ? String(loc.id).trim()
        : `ogta6_${i}`;
    const kindKey = typeof loc.kind === 'string' ? loc.kind.trim().toLowerCase() : 'poi';
    const meta = kindMap.get(kindKey);
    const kindLabel = (meta?.name || loc.type || kindKey || 'Location').trim();
    const rawName = (loc.name || '').trim();
    const area =
      (loc.area || '').trim() ||
      findNearestDistrict(clampCoord(loc.x, 500), clampCoord(loc.y, 500), districts);
    const region = (loc.region || '').trim() || 'Leonida';
    const title = rawName || (area ? `${kindLabel} — ${area}` : kindLabel);
    const x = clampCoord(loc.x, 500);
    const y = clampCoord(loc.y, 500);

    const idKey = `ogta6_${rawId}`;
    const spotKey = `${normalizeTitleKey(title)}@${Math.round(x * 10)}:${Math.round(y * 10)}`;
    if (seenIds.has(idKey) || seenSpotKeys.has(spotKey)) continue;
    seenIds.add(idKey);
    seenSpotKeys.add(spotKey);

    const explicitSecret = isExplicitEasterEggOrSecret(loc, meta);
    const category: CommunityMarkerCategory = explicitSecret
      ? 'secret'
      : mapOpenGta6KindToCategory(kindKey, meta?.group, loc.type);
    const isCollectible = isCollectibleOrSecretLocation(loc, meta);
    const isSecret: 0 | 1 = explicitSecret || (explicitSecrets.length === 0 && isCollectible) ? 1 : 0;
    const shortDesc = (loc.description || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const imgUrl = resolveOpenGta6ScreenshotUrl(loc.screenshot);

    const compact: OpenGta6CompactLocation = {
      id: idKey,
      t: title.slice(0, 100),
      k: kindKey.slice(0, 40),
      kn: kindLabel.slice(0, 48),
      ...(meta?.group ? { g: meta.group } : {}),
      ...(meta?.colour ? { col: meta.colour } : {}),
      ...(meta?.icon ? { ico: meta.icon } : {}),
      a: area.slice(0, 60),
      r: region.slice(0, 60),
      d: shortDesc,
      x,
      y,
      c: category,
      s: explicitSecret ? 1 : isSecret,
      ...(imgUrl ? { img: imgUrl } : {}),
    };

    searchIndex.push(compact);
    if (explicitSecret) {
      explicitSecrets.push(compact);
    } else if (isCollectible) {
      collectibleItems.push(compact);
    }
  }

  const secretPool = explicitSecrets.length > 0 ? explicitSecrets : collectibleItems;
  const highlighted =
    secretPool.length > 0 ? secretPool.slice(0, 260) : searchIndex.slice(0, 180);

  const markers: CommunityMarkerRecord[] = highlighted.map((item) => {
    const locationContext = [item.a, item.r].filter(Boolean).join(' · ');
    const fullDesc =
      item.d ||
      (locationContext
        ? `${item.kn} in ${locationContext} (${OPEN_GTA6_ATTRIBUTION_EN}).`
        : `${item.kn} (${OPEN_GTA6_ATTRIBUTION_EN}).`);
    return {
      id: item.id,
      gameId: 'gta6',
      mapId: 'open_gta6',
      title: item.t,
      description: fullDesc,
      accessGuide: locationContext
        ? `${item.kn} · ${locationContext} (${Math.round(item.x)}, ${Math.round(item.y)})`
        : `${item.kn} · (${Math.round(item.x)}, ${Math.round(item.y)})`,
      imageUrl: item.img || '',
      pinned: false,
      category: item.c,
      x: item.x,
      z: item.y,
      authorUid: 'open_gta6_map',
      authorName: OPEN_GTA6_ATTRIBUTION_EN,
      confirmCount: 5,
      rejectCount: 0,
      createdAtMs: fetchedAtMs,
      updatedAtMs: fetchedAtMs,
      sourceScope: 'static',
    };
  });

  const secretGuides: GameSecretGuide[] = [];
  const usedGuideTitles = new Set<string>(existingTitleSet);
  for (const item of highlighted) {
    const key = normalizeTitleKey(item.t);
    if (!key || usedGuideTitles.has(key)) continue;
    usedGuideTitles.add(key);

    const locTextEn = [item.a, item.r].filter(Boolean).join(', ') || 'Leonida';
    const descEn =
      item.d || `${item.kn} point of interest mapped in ${locTextEn} (${OPEN_GTA6_ATTRIBUTION_EN}).`;
    const descAr = item.d
      ? `${item.d} (${item.kn} — ${locTextEn})`
      : `نقطة ${item.kn} موثقة في منطقة ${locTextEn} ضمن خريطة Open GTA 6 التفاعلية.`;

    secretGuides.push({
      id: `secret_${item.id}`,
      title: item.t,
      titleAr: item.a ? `${item.t} · ${item.a}` : item.t,
      description: descEn,
      descriptionAr: descAr,
      unlockSteps: `Inspect ${item.t} on Open GTA 6 Map at (${item.x}, ${item.y}) in ${locTextEn}.`,
      unlockStepsAr: `عاين موقع ${item.t} على خريطة Open GTA 6 التفاعلية عند (${item.x}, ${item.y}) في ${locTextEn}.`,
      imageUrl: item.img || './assets/items/item_treasure_vault.jpg',
      difficulty: item.c === 'secret' || item.c === 'mystery' ? 'medium' : 'easy',
      category: item.c,
      mapId: 'open_gta6',
      x: item.x,
      z: item.y,
      verified: true,
    });
    if (secretGuides.length >= 250) break;
  }

  return {
    schemaVersion: 1,
    fetchedAtMs,
    sourceName: 'Open GTA 6 Map',
    attribution: OPEN_GTA6_ATTRIBUTION_EN,
    totalLocations: searchIndex.length,
    secretsCount: secretPool.length || secretGuides.length,
    districtsCount: districts.length,
    categoriesCount: kinds.length,
    districts,
    markers,
    secretGuides,
    searchIndex,
  };
}

export function loadCachedOpenGta6Bundle(): OpenGta6LiveBundle | null {
  if (memoryBundle) return memoryBundle;
  try {
    const storage = getSafeStorage();
    const raw = storage?.getItem(OPEN_GTA6_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OpenGta6LiveBundle>;
    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      !Array.isArray(parsed.markers) ||
      !Array.isArray(parsed.secretGuides) ||
      !Array.isArray(parsed.searchIndex)
    ) {
      return null;
    }
    const normalized: OpenGta6LiveBundle = {
      schemaVersion: 1,
      fetchedAtMs: Number(parsed.fetchedAtMs) || Date.now(),
      sourceName: parsed.sourceName || 'Open GTA 6 Map',
      attribution: parsed.attribution || OPEN_GTA6_ATTRIBUTION_EN,
      totalLocations: Number(parsed.totalLocations) || parsed.searchIndex.length,
      secretsCount: Number(parsed.secretsCount) || parsed.secretGuides.length,
      districtsCount: Number(parsed.districtsCount) || 0,
      categoriesCount: Number(parsed.categoriesCount) || 0,
      districts: Array.isArray(parsed.districts) ? parsed.districts : [],
      markers: parsed.markers,
      secretGuides: parsed.secretGuides,
      searchIndex: parsed.searchIndex,
    };
    memoryBundle = normalized;
    return normalized;
  } catch {
    return null;
  }
}

export function saveCachedOpenGta6Bundle(bundle: OpenGta6LiveBundle): void {
  memoryBundle = bundle;
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(OPEN_GTA6_CACHE_KEY, JSON.stringify(bundle));
    } catch {
      try {
        const trimmed: OpenGta6LiveBundle = {
          ...bundle,
          searchIndex: [
            ...bundle.searchIndex.filter((x) => x.s === 1),
            ...bundle.searchIndex.filter((x) => x.s === 0),
          ].slice(0, 2500),
        };
        storage.setItem(OPEN_GTA6_CACHE_KEY, JSON.stringify(trimmed));
      } catch {
        // Ignore storage quota restrictions; memory bundle remains active
      }
    }
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(OPEN_GTA6_UPDATED_EVENT, { detail: bundle }));
  }
}

export function clearCachedOpenGta6Bundle(): void {
  memoryBundle = null;
  try {
    getSafeStorage()?.removeItem(OPEN_GTA6_CACHE_KEY);
  } catch {
    // ignore
  }
}

export async function fetchOpenGta6LiveBundle(opts?: {
  forceRefresh?: boolean;
  timeoutMs?: number;
  existingSecretTitles?: string[];
}): Promise<OpenGta6LiveBundle | null> {
  const cached = loadCachedOpenGta6Bundle();
  if (
    !opts?.forceRefresh &&
    cached &&
    cached.totalLocations > 0 &&
    Date.now() - cached.fetchedAtMs < OPEN_GTA6_CACHE_TTL_MS
  ) {
    return cached;
  }

  if (inFlightSyncPromise && !opts?.forceRefresh) {
    return inFlightSyncPromise;
  }

  if (typeof fetch !== 'function') {
    return cached;
  }

  const run = async (): Promise<OpenGta6LiveBundle | null> => {
    const timeoutMs = opts?.timeoutMs ?? 15_000;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const fetchJson = async <T,>(url: string, mode: RequestMode = 'same-origin'): Promise<T | null> => {
        try {
          const res = await fetch(url, {
            method: 'GET',
            mode,
            cache: 'no-cache',
            ...(controller ? { signal: controller.signal } : {}),
          });
          if (!res.ok) return null;
          return (await res.json()) as T;
        } catch {
          return null;
        }
      };

      const fetchSet = async (
        urls: { categories: string; districts: string; locations: string; places: string },
        mode: RequestMode,
      ) => {
        const [categories, districts, locations, places] = await Promise.all([
          fetchJson<OpenGta6CategoriesFile>(urls.categories, mode),
          fetchJson<OpenGta6DistrictItem[]>(urls.districts, mode),
          fetchJson<OpenGta6RawLocation[]>(urls.locations, mode),
          fetchJson<OpenGta6RawLocation[]>(urls.places, mode),
        ]);
        return { categories, districts, locations, places };
      };

      // Local-first bundled dataset in public/data/gta6/
      let rawSet = await fetchSet(
        {
          categories: OPEN_GTA6_LOCAL_CATEGORIES_URL,
          districts: OPEN_GTA6_LOCAL_DISTRICTS_URL,
          locations: OPEN_GTA6_LOCAL_LOCATIONS_URL,
          places: OPEN_GTA6_LOCAL_PLACES_URL,
        },
        'same-origin',
      );

      if (!Array.isArray(rawSet.locations) || rawSet.locations.length === 0) {
        rawSet = await fetchSet(
          {
            categories: OPEN_GTA6_CATEGORIES_URL,
            districts: OPEN_GTA6_DISTRICTS_URL,
            locations: OPEN_GTA6_LOCATIONS_URL,
            places: OPEN_GTA6_PLACES_URL,
          },
          'cors',
        );
      }

      if (!Array.isArray(rawSet.locations) || rawSet.locations.length === 0) {
        return cached;
      }

      const bundle = normalizeOpenGta6Bundle(rawSet, {
        fetchedAtMs: Date.now(),
        existingSecretTitles: opts?.existingSecretTitles,
      });
      saveCachedOpenGta6Bundle(bundle);
      return bundle;
    } catch {
      return cached;
    } finally {
      if (timer) clearTimeout(timer);
      inFlightSyncPromise = null;
    }
  };

  inFlightSyncPromise = run();
  return inFlightSyncPromise;
}

export function queryOpenGta6SearchEntries(
  queryText: string,
  lang: PlatformLocale,
  bundle: OpenGta6LiveBundle | null = loadCachedOpenGta6Bundle(),
  limit = 16,
  options?: { allowEmptyQuery?: boolean },
): GlobalSearchEntry[] {
  if (!bundle || bundle.searchIndex.length === 0) return [];
  const q = queryText.trim().toLowerCase();
  if (!q && !options?.allowEmptyQuery) return [];
  const isRtl = isRtlLocale(lang);
  const matches: OpenGta6CompactLocation[] = [];

  if (!q) {
    for (let i = 0; i < bundle.searchIndex.length; i++) {
      if (bundle.searchIndex[i].s === 1) {
        matches.push(bundle.searchIndex[i]);
        if (matches.length >= limit) break;
      }
    }
    if (matches.length < limit) {
      for (let i = 0; i < bundle.searchIndex.length; i++) {
        if (bundle.searchIndex[i].s === 0) {
          matches.push(bundle.searchIndex[i]);
          if (matches.length >= limit) break;
        }
      }
    }
  } else {
    for (let i = 0; i < bundle.searchIndex.length; i++) {
      const item = bundle.searchIndex[i];
      const hay = `${item.t} ${item.kn} ${item.a} ${item.r} ${item.d} ${item.k}`.toLowerCase();
      if (hay.includes(q)) {
        matches.push(item);
        if (matches.length >= limit) break;
      }
    }
  }

  return matches.map((item) => {
    const locationPart = [item.a, item.r].filter(Boolean).join(' · ') || 'Leonida';
    return {
      id: `ogta6_search:${item.id}`,
      gameId: 'gta6',
      gameName: 'GTA 6',
      gameNameAr: 'جراند ثفت أوتو 6 · GTA 6',
      accentColor: '#fbbf24',
      mapId: 'open_gta6',
      kind: 'community_marker',
      title: item.t,
      subtitle: isRtl
        ? `${item.kn} · ${locationPart}`
        : `Open GTA 6 · ${item.kn} · ${locationPart}`,
      searchKeywords: `${item.t} ${item.kn} ${item.a} ${item.r} ${item.d} ${item.k} open gta 6 gta6`.toLowerCase(),
      category: item.c,
      x: item.x,
      z: item.y,
    };
  });
}

export function subscribeOpenGta6Bundle(
  onUpdate: (bundle: OpenGta6LiveBundle) => void,
): () => void {
  const existing = loadCachedOpenGta6Bundle();
  if (existing) {
    onUpdate(existing);
  }
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  const handler = (ev: Event) => {
    const customEv = ev as CustomEvent<OpenGta6LiveBundle>;
    if (customEv.detail) {
      onUpdate(customEv.detail);
    }
  };
  window.addEventListener(OPEN_GTA6_UPDATED_EVENT, handler);
  return () => window.removeEventListener(OPEN_GTA6_UPDATED_EVENT, handler);
}
