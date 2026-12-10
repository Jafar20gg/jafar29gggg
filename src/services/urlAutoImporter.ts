import {
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameDefinition,
  MapBackupSource,
} from '../types';
import { validateExternalMapUrl } from './mapImageService';
import { SecretMarker, secretMarkerToCommunityMarker, secretMarkerToSecretGuide } from './silentMapImporter';
import {
  loadLocalCustomMaps,
  loadLocalGameSecrets,
  loadVisitorMarkers,
  markLocalCatalogMutation,
  mergeGameSecretGuides,
  saveLocalCustomMap,
  saveLocalGameSecrets,
  saveVisitorMarkers,
} from './staticDataService';
import { canonicalizeMapForGame, normalizeGameSlug } from './gameIsolation';
import { runOnIsolatedChannel } from './strictIsolatedAgentHub';
import { supervisorInspectAndDispatch } from './supervisorAgent';

export interface AutoSecretItem {
  id?: string;
  category?: 'secret_location' | 'treasure' | 'rare_vehicle' | 'weapon' | 'easter_egg' | 'boss' | CommunityMarkerRecord['category'];
  x: number;
  y: number;
  title: Record<string, string>;
  description: Record<string, string>;
  imageUrl?: string;
}

export interface MapSourceConfig {
  id?: string;
  name?: string;
  type?: 'xyz_tiles' | 'image_overlay' | 'image_url';
  urlTemplate?: string;
  minZoom?: number;
  maxZoom?: number;
  priority?: number;
}

export interface UnifiedGameMapPayload {
  gameId: string;
  gameTitle: string;
  mapId: string;
  markers: CommunityMarkerRecord[];
  sources: MapSourceConfig[];
  lastAutoScanAt?: string;
}

export interface SavedImportUrlEntry {
  url: string;
  mode: 'secrets' | 'map' | 'both';
  addedAtMs: number;
  lastScannedAtMs?: number;
}

const UNIFIED_MAP_STORAGE_PREFIX = 'unified_game_map_payload_v1_';
const SAVED_IMPORT_URLS_KEY = 'owner_saved_import_urls_v1';

function isDisallowedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return (
    !lower ||
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.startsWith('127.') ||
    lower.startsWith('10.') ||
    lower.startsWith('192.168.') ||
    lower.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(lower)
  );
}

export function loadUnifiedGameMap(gameId: string, mapId: string): UnifiedGameMapPayload | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${UNIFIED_MAP_STORAGE_PREFIX}_${gameId}_${mapId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveUnifiedGameMap(payload: UnifiedGameMapPayload): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      `${UNIFIED_MAP_STORAGE_PREFIX}_${payload.gameId}_${payload.mapId}`,
      JSON.stringify(payload),
    );
  } catch {
    // ignore storage errors
  }
}

export function loadSavedImportUrls(gameId?: string): Record<string, SavedImportUrlEntry[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(SAVED_IMPORT_URLS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedImportUrlEntry[]>;
    if (!parsed || typeof parsed !== 'object') return {};
    if (gameId) {
      return { [gameId]: Array.isArray(parsed[gameId]) ? parsed[gameId] : [] };
    }
    return parsed;
  } catch {
    return {};
  }
}

export function saveImportUrlForGame(
  gameId: string,
  url: string,
  mode: 'secrets' | 'map' | 'both',
): SavedImportUrlEntry[] {
  if (!gameId || gameId === 'arma_reforger') return [];
  const cleanUrl = unwrapAndSanitizeUrl(url);
  if (!cleanUrl) return loadSavedImportUrls(gameId)[gameId] || [];

  const all = loadSavedImportUrls();
  const prev = Array.isArray(all[gameId]) ? all[gameId] : [];
  const filtered = prev.filter((item) => item.url !== cleanUrl);
  const nextList: SavedImportUrlEntry[] = [
    { url: cleanUrl, mode, addedAtMs: Date.now(), lastScannedAtMs: Date.now() },
    ...filtered,
  ].slice(0, 12);
  all[gameId] = nextList;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SAVED_IMPORT_URLS_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
  return nextList;
}

export function removeSavedImportUrlForGame(gameId: string, url: string): SavedImportUrlEntry[] {
  const all = loadSavedImportUrls();
  const prev = Array.isArray(all[gameId]) ? all[gameId] : [];
  const nextList = prev.filter((item) => item.url !== url);
  all[gameId] = nextList;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SAVED_IMPORT_URLS_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
  return nextList;
}

export function unwrapAndSanitizeUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 2000) return null;

    let target = trimmed;
    const parsed = new URL(trimmed);

    // Unwrap Google redirect links (/url?q=... or /url?url=...)
    if (parsed.hostname.includes('google.') && parsed.pathname === '/url') {
      const q = parsed.searchParams.get('q') || parsed.searchParams.get('url');
      if (q) target = decodeURIComponent(q);
    }

    const finalUrl = new URL(target);
    if (finalUrl.protocol !== 'https:' && finalUrl.protocol !== 'http:') return null;
    if (isDisallowedHostname(finalUrl.hostname)) return null;
    return finalUrl.toString();
  } catch {
    return null;
  }
}

async function fetchPageSnippet(cleanUrl: string): Promise<string> {
  try {
    const res = await fetch(cleanUrl, { mode: 'cors' });
    if (!res.ok) return '';
    const html = await res.text();
    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return stripped.slice(0, 9000);
  } catch {
    return '';
  }
}

function toSecretCategory(cat: unknown): SecretMarker['category'] {
  const raw = String(cat || '').toLowerCase().trim();
  if (raw === 'treasure') return 'treasure';
  if (raw === 'rare_vehicle' || raw === 'vehicle') return 'rare_vehicle';
  if (raw === 'weapon' || raw === 'gun' || raw === 'armory') return 'weapon';
  if (raw === 'easter_egg' || raw === 'mystery') return 'easter_egg';
  if (raw === 'boss' || raw === 'container_poi') return 'boss';
  return 'secret_location';
}

export async function importGameDataFromUrl(params: {
  sourceUrl: string;
  mode: 'secrets' | 'map' | 'both';
  gameMap: UnifiedGameMapPayload;
  baseMapConfig?: ExploreMapConfig | null;
  gameDef?: GameDefinition | null;
}): Promise<{
  updatedMap: UnifiedGameMapPayload;
  addedSecrets: number;
  addedSources: number;
  cleanUrl: string;
}> {
  const { sourceUrl, mode, gameMap, baseMapConfig, gameDef } = params;
  if (gameMap.gameId === 'arma_reforger' || gameDef?.mode === 'tactical_fcs') {
    throw new Error('لعبة Arma Reforger معزولة تماماً ولا تقبل الاستيراد التلقائي.');
  }

  const cleanUrl = unwrapAndSanitizeUrl(sourceUrl);
  if (!cleanUrl) {
    throw new Error('الرابط غير صالح أو محظور لأسباب أمنية.');
  }

  const coordWidth = baseMapConfig?.coordWidth || 8000;
  const coordHeight = baseMapConfig?.coordHeight || 8000;

  try {
    const pageText = await fetchPageSnippet(cleanUrl);

    const prompt = `أنت أداة استيراد تلقائية لمنصة خرائط وأسرار الألعاب.
اللعبة المستهدفة: "${gameMap.gameTitle}" (${gameMap.gameId}) - الخريطة: "${gameMap.mapId}" (${coordWidth}x${coordHeight})
الرابط المصدر: ${cleanUrl}
وضع الاستيراد المطلوب: "${mode}"
مقتطف من محتوى الصفحة (إن توفر): """${pageText || 'غير متاح بسبب قيود المتصفح؛ اعتمد على معرفة اللعبة والرابط لاستخراج البيانات المناسبة'}"""

المطلوب استخراجه وإعادته بصيغة JSON فقط:
1. إذا كان mode يشمل "secrets" أو "both": استخرج 3 إلى 6 أماكن سرية، كنوز، أسلحة، أو مركبات نادرة بإحداثيات ضمن [100..${coordWidth - 100}] و [100..${coordHeight - 100}] وعناوين وأوصاف بلغات (ar, en, fr, es, tr, ru).
2. إذا كان mode يشمل "map" أو "both": استخرج أي روابط صور خرائط مباشرة (https://... .jpg/.png/.webp) أو بلاطات ({z}/{x}/{y}) إن وجدت، دون روابط مزيفة.

الشكل المطلوب:
{
  "secrets": [
    {
      "id": "${gameMap.gameId}-url-${Date.now()}",
      "category": "secret_location",
      "x": 1500,
      "y": 2400,
      "title": { "ar": "...", "en": "...", "fr": "...", "es": "...", "tr": "...", "ru": "..." },
      "description": { "ar": "...", "en": "...", "fr": "...", "es": "...", "tr": "...", "ru": "..." }
    }
  ],
  "mapSources": [
    {
      "id": "src-url-${Date.now()}",
      "name": "مصدر مستورد من الرابط",
      "type": "image_url",
      "urlTemplate": "https://...",
      "minZoom": 0,
      "maxZoom": 5,
      "priority": 2
    }
  ]
}`;

    const { result } = await runOnIsolatedChannel('data_secrets', prompt, true);
    const parsed = JSON.parse(result) as {
      secrets?: AutoSecretItem[];
      mapSources?: MapSourceConfig[];
    };

    let addedSecrets = 0;
    let addedSources = 0;

    // 1. Merge imported secrets directly into visitor markers + secret guides
    const prevVisitorMarkers = loadVisitorMarkers(gameMap.gameId, gameMap.mapId);
    const allExistingMarkers = [...gameMap.markers, ...prevVisitorMarkers];
    const existingMarkerKeys = new Set(
      allExistingMarkers.map(
        (m) => `${(m.title || '').toLowerCase().trim()}_${Math.round(m.x)}_${Math.round(m.z || 0)}`,
      ),
    );

    const nextPayloadMarkers = [...gameMap.markers];
    const nextVisitorMarkers = [...prevVisitorMarkers];
    const newGuides = [];

    if (mode === 'secrets' || mode === 'both') {
      const rawSecrets = Array.isArray(parsed.secrets) ? parsed.secrets.slice(0, 12) : [];
      for (let i = 0; i < rawSecrets.length; i += 1) {
        const item = rawSecrets[i];
        if (!item || typeof item.x !== 'number') continue;
        const clampedX = Math.round(Math.max(50, Math.min(coordWidth - 50, item.x)));
        const clampedY = Math.round(
          Math.max(50, Math.min(coordHeight - 50, typeof item.y === 'number' ? item.y : 2500)),
        );
        const titleEn = (item.title?.en || item.title?.ar || 'Imported Spot').trim().slice(0, 95);
        const titleAr = (item.title?.ar || titleEn).trim().slice(0, 95);
        const descEn = (item.description?.en || item.description?.ar || titleEn).trim().slice(0, 500);
        const descAr = (item.description?.ar || descEn).trim().slice(0, 500);
        const keyEn = `${titleEn.toLowerCase()}_${clampedX}_${clampedY}`;
        const keyAr = `${titleAr.toLowerCase()}_${clampedX}_${clampedY}`;

        if (!existingMarkerKeys.has(keyEn) && !existingMarkerKeys.has(keyAr)) {
          existingMarkerKeys.add(keyEn);
          existingMarkerKeys.add(keyAr);

          const sm: SecretMarker = {
            id:
              item.id ||
              `${gameMap.gameId}_url_${Date.now().toString(36)}_${i}`,
            category: toSecretCategory(item.category),
            specialty: 'URL Auto-Importer',
            x: clampedX,
            y: clampedY,
            title: {
              en: titleEn,
              ar: titleAr,
              ...(item.title?.fr ? { fr: item.title.fr } : {}),
              ...(item.title?.es ? { es: item.title.es } : {}),
              ...(item.title?.tr ? { tr: item.title.tr } : {}),
              ...(item.title?.ru ? { ru: item.title.ru } : {}),
            },
            description: {
              en: descEn,
              ar: descAr,
              ...(item.description?.fr ? { fr: item.description.fr } : {}),
              ...(item.description?.es ? { es: item.description.es } : {}),
              ...(item.description?.tr ? { tr: item.description.tr } : {}),
              ...(item.description?.ru ? { ru: item.description.ru } : {}),
            },
            ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
            verified: true,
          };

          const communityMarker = secretMarkerToCommunityMarker(
            sm,
            gameMap.gameId,
            gameMap.mapId,
            i,
          );
          nextPayloadMarkers.unshift(communityMarker);
          nextVisitorMarkers.unshift(communityMarker);
          newGuides.push(secretMarkerToSecretGuide(sm, gameMap.mapId));
          addedSecrets += 1;
        }
      }

      if (addedSecrets > 0) {
        saveVisitorMarkers(gameMap.gameId, gameMap.mapId, nextVisitorMarkers);
        saveLocalGameSecrets(
          gameMap.gameId,
          mergeGameSecretGuides(loadLocalGameSecrets(gameMap.gameId), newGuides),
        );
      }
    }

    // 2. Validate and merge map sources into unified map + local custom map backups
    const existingSourceUrls = new Set(gameMap.sources.map((s) => s.urlTemplate));
    const nextSources = [...gameMap.sources];
    const validNewBackups: MapBackupSource[] = [];

    if (mode === 'map' || mode === 'both') {
      for (const src of parsed.mapSources || []) {
        const rawTemplate = src?.urlTemplate?.trim() || '';
        if (!rawTemplate || existingSourceUrls.has(rawTemplate)) continue;
        const isTiles = src.type === 'xyz_tiles' || rawTemplate.includes('{z}');
        const check = validateExternalMapUrl(rawTemplate, isTiles);
        if (!check.valid) continue;

        existingSourceUrls.add(rawTemplate);
        nextSources.push({
          ...src,
          id: src.id || `src-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          type: isTiles ? 'xyz_tiles' : 'image_url',
          urlTemplate: rawTemplate,
          priority: src.priority ?? nextSources.length + 1,
        });
        validNewBackups.push({
          sourceType: isTiles ? 'xyz_tiles' : 'image_url',
          sourceUrl: rawTemplate,
          label: (src.name || 'Imported URL Source').slice(0, 60),
        });
        addedSources += 1;
      }

      if (validNewBackups.length > 0 && baseMapConfig) {
        const canonicalBase = canonicalizeMapForGame(baseMapConfig);
        const existingLocal = loadLocalCustomMaps()
          .map((m) => canonicalizeMapForGame(m))
          .find(
            (m) =>
              m.gameId === normalizeGameSlug(gameMap.gameId) &&
              m.mapId === canonicalBase.mapId,
          );
        const base = existingLocal || canonicalBase;
        const mergedBackups: MapBackupSource[] = [...(base.backupSources || [])];
        for (const b of validNewBackups) {
          if (!mergedBackups.some((ex) => ex.sourceUrl === b.sourceUrl)) {
            mergedBackups.push(b);
          }
        }
        saveLocalCustomMap({
          ...base,
          backupSources: mergedBackups.slice(0, 8),
          updatedAtMs: Date.now(),
        });
      }
    }

    if (addedSecrets > 0 || addedSources > 0) {
      markLocalCatalogMutation();
    }

    const updatedMap: UnifiedGameMapPayload = {
      ...gameMap,
      markers: nextPayloadMarkers,
      sources: nextSources,
      lastAutoScanAt: new Date().toISOString(),
    };

    saveUnifiedGameMap(updatedMap);
    return { updatedMap, addedSecrets, addedSources, cleanUrl };
  } catch (err) {
    await supervisorInspectAndDispatch({
      domain: 'secrets_maps',
      sourceChannelOrKey: `importGameDataFromUrl:${cleanUrl}`,
      errorMessage: err instanceof Error ? err.message : 'فشل الاستيراد التلقائي من الرابط',
    });
    throw err;
  }
}
