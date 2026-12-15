import { BACKEND_CONFIG } from '../config/backendConfig';
import {
  AdBannerPlacement,
  AdsConfig,
  AdSlotItem,
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExplorationRoute,
  ExplorerLeaderboardEntry,
  ExploreMapConfig,
  GameDefinition,
  GameNewsItem,
  GameQuestionRecord,
  GameSecretGuide,
  GitHubSyncHealth,
  GitHubSyncSettings,
  GitHubSyncStatusRecord,
  LocalizedTextMap,
  MarkerTipRecord,
  NewsCategory,
  StaticGamesCatalogFile,
  StaticMapFile,
  StaticNewsFile,
  VoteChoice,
} from '../types';
import {
  canonicalizeGameId,
  canonicalizeMapId,
  getMarkerVerificationStatus,
  loadScopedJson,
  saveScopedJson,
  shouldAutoDeleteMarker,
} from './gameIsolation';
import {
  DEFAULT_CIRCUIT_CONFIG,
  emitCircuitFailover,
  fetchWithCircuitBreaker,
  isSourceAllowedByCircuit,
  recordProviderFailure,
  recordProviderSuccess,
  resetAllCircuitBreakers,
} from './multiSourceService';
import {
  clearResolvedMapBlobCache,
  isBlockedExternalEmbedSite,
  isCrossGameLeakageUrl,
  isGoogleRedirectUrl,
  normalizePortableAssetPath,
  sanitizeBackupSources,
  sanitizeInternalOrDirectUrl,
  validateExternalMapUrl,
  validateIframeEmbedUrl,
} from './mapImageService';
import { normalizeFeedNewsCategory, sanitizeNewsHeadline } from './multiGameNewsFeed';
import {
  fetchGameMapPackage,
  importAndMergeGameSecrets,
  secretMarkerToCommunityMarker,
} from './silentMapImporter';
import { readMeshCache, writeMeshCache } from './storageMeshService';
import {
  getActiveDataProfile,
  loadUnifiedNextMarkersSafely,
  resolveProfileAssetCandidates,
} from './dataProfileService';

const LOCAL_CUSTOM_GAMES_KEY = 'multigame_local_custom_games_v1';
const LOCAL_CUSTOM_MAPS_KEY = 'multigame_local_custom_maps_v1';
const LOCAL_VISITOR_ID_KEY = 'multigame_visitor_uid_v1';
const LOCAL_COOLDOWN_KEY = 'multigame_marker_cooldown_ts_v1';
const LOCAL_AUTO_DELETED_COUNT_KEY = 'multigame_auto_deleted_count_v1';
const LOCAL_VISITS_COUNT_KEY = 'multigame_visits_count_v1';
const SESSION_VISIT_RECORDED_KEY = 'multigame_session_visit_v1';
const LOCAL_ADS_CONFIG_KEY = 'multigame_ads_config_v1';
const LOCAL_ADS_LIST_KEY = 'multigame_ads_slots_v1';

export const DEFAULT_ADS_CONFIG: AdsConfig = {
  enabled: false,
  mode: 'banner',
  placement: 'bottom_strip',
  title: '',
  imageUrl: '',
  linkUrl: '',
  adClient: '',
  adSlot: '',
  ads: [],
};

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function getSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getOrCreateVisitorUid(): string {
  const storage = getStorage();
  if (!storage) return `visitor_${Math.random().toString(36).slice(2, 10)}`;
  const existing = storage.getItem(LOCAL_VISITOR_ID_KEY);
  if (existing && existing.length >= 6) return existing;
  const created = `visitor_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  storage.setItem(LOCAL_VISITOR_ID_KEY, created);
  return created;
}

/**
 * Resolves relative paths (`./data/...`, `./maps/...`, `./assets/...`) against Vite's BASE_URL
 * so assets work identically on root domains and GitHub Pages project subpaths.
 */
export function resolveRelativeAssetUrl(pathOrUrl: string): string {
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return '';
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

export async function fetchStaticGamesCatalog(): Promise<StaticGamesCatalogFile | null> {
  if (typeof fetch !== 'function') {
    return readMeshCache<StaticGamesCatalogFile>('static_games_catalog');
  }
  const activeProfile = getActiveDataProfile();
  const priorityUrls = Array.from(
    new Set([
      ...resolveProfileAssetCandidates(BACKEND_CONFIG.staticCatalogPath, activeProfile),
      './data/stable/games.json',
      './data/games.json',
    ]),
  );
  const res = await fetchWithCircuitBreaker<StaticGamesCatalogFile>({
    priorityUrls,
    fetcher: async (path, signal) => {
      const r = await fetch(resolveRelativeAssetUrl(path), { cache: 'no-cache', signal });
      if (!r.ok) return null;
      const json = (await r.json()) as Partial<StaticGamesCatalogFile>;
      if (!json || !Array.isArray(json.games)) return null;
      return {
        schemaVersion: 1,
        gameOrder: Array.isArray(json.gameOrder)
          ? json.gameOrder.filter((x): x is string => typeof x === 'string')
          : [],
        games: json.games,
        ...(json.adsConfig ? { adsConfig: json.adsConfig } : {}),
        ...(Array.isArray(json.ads) ? { ads: normalizeAdSlots(json.ads) } : {}),
      };
    },
  });
  if (res?.data) {
    void writeMeshCache('static_games_catalog', res.data);
    return res.data;
  }
  return readMeshCache<StaticGamesCatalogFile>('static_games_catalog');
}

export function getStaticMapJsonPath(gameId: string, mapId: string, dataFile?: string): string {
  if (dataFile && dataFile.trim().length > 0) {
    return dataFile.trim();
  }
  const safeGame = gameId.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const safeMap = mapId.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return `${BACKEND_CONFIG.staticMapsDir}/${safeGame}_${safeMap}.json`;
}

export async function fetchStaticMapFile(
  gameId: string,
  mapId: string,
  dataFile?: string,
  signal?: AbortSignal,
): Promise<StaticMapFile | null> {
  if (typeof fetch !== 'function') return null;
  const activeProfile = getActiveDataProfile();
  const basePath = getStaticMapJsonPath(gameId, mapId, dataFile);
  const candidatePaths = Array.from(
    new Set([
      ...resolveProfileAssetCandidates(basePath, activeProfile),
      basePath,
    ]),
  );

  for (const candidatePath of candidatePaths) {
    try {
      const res = await fetch(resolveRelativeAssetUrl(candidatePath), { cache: 'no-cache', signal });
      if (!res.ok) continue;
      const json = (await res.json()) as Partial<StaticMapFile>;
      if (!json || !Array.isArray(json.markers)) continue;
      return {
        schemaVersion: 1,
        gameId: String(json.gameId || gameId),
        mapId: String(json.mapId || mapId),
        mapConfig: json.mapConfig as ExploreMapConfig,
        markers: json.markers.map((m) => ({
          ...m,
          sourceScope: 'static' as const,
        })),
        ...(Array.isArray(json.routes)
          ? {
              routes: json.routes.map((r) => ({
                ...r,
                gameId: String(r.gameId || gameId),
                mapId: String(r.mapId || mapId),
                sourceScope: 'static' as const,
              })),
            }
          : {}),
      };
    } catch {
      // try next Safe Fallback candidate silently
    }
  }
  return null;
}

export async function fetchMultiSourceMapFeeds(
  gameId: string,
  mapId: string,
  dataFile?: string,
  dataFiles?: string[],
): Promise<{ markers: CommunityMarkerRecord[]; routes: ExplorationRoute[]; loadedFeedsCount: number }> {
  const defaultPath = getStaticMapJsonPath(gameId, mapId);
  const primaryPath = getStaticMapJsonPath(gameId, mapId, dataFile);
  const feedPaths = Array.from(
    new Set(
      [primaryPath, ...(Array.isArray(dataFiles) ? dataFiles : []), defaultPath]
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter(
          (p) =>
            p.length > 0 &&
            !p.includes('..') &&
            !p.includes('fbritoferreira.github.io/gta6/data/') &&
            !p.includes('/data/gta6/') &&
            !p.includes('gta6_leonida.json'),
        ),
    ),
  ).slice(0, 8);

  const markerById = new Map<string, CommunityMarkerRecord>();
  const markerCoordKeySet = new Set<string>();
  const routeById = new Map<string, ExplorationRoute>();
  let loadedFeedsCount = 0;

  let primaryFailed = false;
  let primaryTripped = false;
  let emittedSwitch = false;

  // If `next` profile is active, load unified `next/<gameId>/markers.geojson` with silent Safe Fallback to `stable`
  if (getActiveDataProfile() === 'next' && gameId) {
    try {
      const nextResult = await loadUnifiedNextMarkersSafely(gameId, mapId);
      if (nextResult.ok && nextResult.markers.length > 0) {
        loadedFeedsCount += 1;
        nextResult.markers.forEach((m) => {
          if (!m || typeof m.id !== 'string' || typeof m.title !== 'string') return;
          if (markerById.has(m.id)) return;
          const coordKey = `${m.title.trim().toLowerCase()}|${Math.round(Number(m.x) || 0)}|${Math.round(Number(m.z) || 0)}`;
          if (markerCoordKeySet.has(coordKey)) return;
          markerById.set(m.id, m);
          markerCoordKeySet.add(coordKey);
        });
      }
    } catch {
      // Safe Fallback to stable feeds below
    }
  }

  for (let i = 0; i < feedPaths.length; i += 1) {
    const feedPath = feedPaths[i];
    if (!isSourceAllowedByCircuit(feedPath, Date.now(), DEFAULT_CIRCUIT_CONFIG)) {
      if (i === 0) primaryFailed = true;
      continue;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), DEFAULT_CIRCUIT_CONFIG.probeTimeoutMs)
      : null;

    let data: StaticMapFile | null = null;
    try {
      data = await fetchStaticMapFile(
        gameId,
        mapId,
        feedPath,
        controller ? controller.signal : undefined,
      );
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (!data) {
      const failInfo = recordProviderFailure(feedPath, Date.now(), DEFAULT_CIRCUIT_CONFIG);
      if (i === 0) {
        primaryFailed = true;
        if (failInfo.tripped) primaryTripped = true;
      }
      continue;
    }

    recordProviderSuccess(feedPath);
    loadedFeedsCount += 1;

    if (primaryFailed && !emittedSwitch && i > 0) {
      emittedSwitch = true;
      emitCircuitFailover({
        resourceKind: 'data',
        gameId,
        mapId,
        fromUrl: feedPaths[0],
        toUrl: feedPath,
        usedBackupIndex: i - 1,
        circuitTripped: primaryTripped,
        timestampMs: Date.now(),
      });
    }

    data.markers.forEach((m) => {
      if (!m || typeof m.id !== 'string' || typeof m.title !== 'string') return;
      if (markerById.has(m.id)) return;
      const coordKey = `${m.title.trim().toLowerCase()}|${Math.round(Number(m.x) || 0)}|${Math.round(Number(m.z) || 0)}`;
      if (markerCoordKeySet.has(coordKey)) return;
      markerById.set(m.id, { ...m, gameId, mapId, sourceScope: 'static' });
      markerCoordKeySet.add(coordKey);
    });
    (data.routes || []).forEach((r) => {
      if (!r || typeof r.id !== 'string' || routeById.has(r.id)) return;
      routeById.set(r.id, { ...r, gameId, mapId, sourceScope: 'static' });
    });
  }

  // Merge unified GameMapPackage (`./data/games/<gameId>.json` + its `secretDataFeeds`) silently
  if (gameId && gameId !== 'arma_reforger') {
    try {
      const pkg = await fetchGameMapPackage(gameId);
      if (pkg) {
        const pkgSecrets = await importAndMergeGameSecrets(pkg);
        pkgSecrets.forEach((sec, idx) => {
          const converted = secretMarkerToCommunityMarker(sec, gameId, mapId, idx);
          const coordKey = `${converted.title.trim().toLowerCase()}|${Math.round(converted.x)}|${Math.round(converted.z)}`;
          if (!markerById.has(converted.id) && !markerCoordKeySet.has(coordKey)) {
            markerById.set(converted.id, converted);
            markerCoordKeySet.add(coordKey);
          }
        });
        loadedFeedsCount += 1;
      }
    } catch {
      // non-blocking package feed fallback
    }
  }

  const output = {
    markers: Array.from(markerById.values()),
    routes: Array.from(routeById.values()),
    loadedFeedsCount,
  };
  const cacheKey = `map_feeds_${gameId}_${mapId}`;
  if (loadedFeedsCount > 0) {
    void writeMeshCache(cacheKey, output);
    return output;
  }
  const cached = await readMeshCache<{
    markers: CommunityMarkerRecord[];
    routes: ExplorationRoute[];
    loadedFeedsCount: number;
  }>(cacheKey);
  return cached || output;
}

/**
 * Loads combined static + visitor markers and routes for publishing to GitHub
 * so bulk local imports never overwrite or drop static markers on commit.
 */
export async function fetchAllStaticAndLocalMapSnapshot(
  mapConfig: ExploreMapConfig,
): Promise<{ markers: CommunityMarkerRecord[]; routes: ExplorationRoute[] }> {
  const feed = await fetchMultiSourceMapFeeds(
    mapConfig.gameId,
    mapConfig.mapId,
    mapConfig.dataFile,
    mapConfig.dataFiles,
  );
  const visitorMarkers = loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId);
  const visitorVotes = loadVisitorVotes(mapConfig.gameId, mapConfig.mapId);
  const hiddenIds = loadHiddenStaticMarkerIds(mapConfig.gameId, mapConfig.mapId);
  const pinnedOverrides = loadPinnedStaticMarkerOverrides(mapConfig.gameId, mapConfig.mapId);

  const mergedMarkers = mergeMapMarkers(
    feed.markers,
    [],
    visitorMarkers,
    visitorVotes,
    hiddenIds,
    pinnedOverrides,
  );
  const mergedRoutes = mergeExplorationRoutes(
    feed.routes,
    [],
    loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId),
  );
  return { markers: mergedMarkers, routes: mergedRoutes };
}

// --- Session Visit Counter ---

export function loadLocalVisitsCount(): number {
  try {
    const storage = getStorage();
    if (!storage) return 0;
    const n = Number(storage.getItem(LOCAL_VISITS_COUNT_KEY) || 0);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function recordLocalVisitIfNewSession(): { count: number; isNewSession: boolean } {
  const current = loadLocalVisitsCount();
  try {
    const sess = getSessionStorage();
    if (sess && sess.getItem(SESSION_VISIT_RECORDED_KEY) === '1') {
      return { count: Math.max(1, current), isNewSession: false };
    }
    const next = current + 1;
    const storage = getStorage();
    if (storage) {
      storage.setItem(LOCAL_VISITS_COUNT_KEY, String(next));
    }
    if (sess) {
      sess.setItem(SESSION_VISIT_RECORDED_KEY, '1');
    }
    return { count: next, isNewSession: true };
  } catch {
    return { count: Math.max(1, current), isNewSession: false };
  }
}

// --- Anti-Spam Cooldown & Lightweight Captcha ---

export interface MathCaptchaChallenge {
  prompt: string;
  answer: number;
}

export function generateMathCaptcha(): MathCaptchaChallenge {
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 7) + 1;
  const useAdd = Math.random() >= 0.4;
  if (useAdd) {
    return { prompt: `${a} + ${b} = ?`, answer: a + b };
  }
  const high = Math.max(a, b) + 1;
  const low = Math.min(a, b);
  return { prompt: `${high} - ${low} = ?`, answer: high - low };
}

export function getMarkerCooldownRemainingMs(now = Date.now()): number {
  try {
    const storage = getStorage();
    if (!storage) return 0;
    const raw = storage.getItem(LOCAL_COOLDOWN_KEY);
    const lastTs = raw ? Number(raw) : 0;
    if (!Number.isFinite(lastTs) || lastTs <= 0) return 0;
    const elapsed = now - lastTs;
    return Math.max(0, BACKEND_CONFIG.antiSpam.markerCooldownMs - elapsed);
  } catch {
    return 0;
  }
}

export function markMarkerSubmittedNow(now = Date.now()): void {
  try {
    const storage = getStorage();
    if (storage) {
      storage.setItem(LOCAL_COOLDOWN_KEY, String(now));
    }
  } catch {
    // ignore storage errors
  }
}

// --- Auto-Deleted Stats & Hidden Static Marker Registry ---

export function loadLocalAutoDeletedCount(): number {
  try {
    const storage = getStorage();
    if (!storage) return 0;
    const n = Number(storage.getItem(LOCAL_AUTO_DELETED_COUNT_KEY) || 0);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function incrementLocalAutoDeletedCount(delta = 1): number {
  const next = loadLocalAutoDeletedCount() + Math.max(1, delta);
  try {
    const storage = getStorage();
    if (storage) {
      storage.setItem(LOCAL_AUTO_DELETED_COUNT_KEY, String(next));
    }
  } catch {
    // ignore
  }
  return next;
}

export function loadHiddenStaticMarkerIds(gameId: string, mapId: string): string[] {
  const ids = loadScopedJson<string[]>(gameId, mapId, 'hidden_static_markers', []);
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
}

export function hideStaticMarker(gameId: string, mapId: string, markerId: string): string[] {
  const current = loadHiddenStaticMarkerIds(gameId, mapId);
  if (current.includes(markerId)) return current;
  const next = [...current, markerId];
  saveScopedJson(gameId, mapId, 'hidden_static_markers', next);
  markLocalCatalogMutation();
  return next;
}

export function loadPinnedStaticMarkerOverrides(gameId: string, mapId: string): Record<string, boolean> {
  const rec = loadScopedJson<Record<string, boolean>>(gameId, mapId, 'pinned_overrides', {});
  return rec && typeof rec === 'object' ? rec : {};
}

export function setStaticMarkerPinnedOverride(
  gameId: string,
  mapId: string,
  markerId: string,
  pinned: boolean,
): void {
  const current = loadPinnedStaticMarkerOverrides(gameId, mapId);
  saveScopedJson(gameId, mapId, 'pinned_overrides', { ...current, [markerId]: pinned });
  markLocalCatalogMutation();
}

// --- LocalStorage Visitor Markers & Votes (strictly scoped by gameId + mapId) ---

export function loadVisitorMarkers(gameId: string, mapId: string): CommunityMarkerRecord[] {
  const list = loadScopedJson<CommunityMarkerRecord[]>(gameId, mapId, 'visitor_markers', []);
  return Array.isArray(list)
    ? list.map((m) => ({ ...m, sourceScope: 'local' as const }))
    : [];
}

export function saveVisitorMarkers(
  gameId: string,
  mapId: string,
  markers: CommunityMarkerRecord[],
): void {
  saveScopedJson(gameId, mapId, 'visitor_markers', markers);
  markLocalCatalogMutation();
}

export function addVisitorMarker(
  input: {
    gameId: string;
    mapId: string;
    title: string;
    description: string;
    accessGuide?: string;
    imageUrl?: string;
    pinned?: boolean;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
    authorName?: string;
    authorUid?: string;
    moderationStatus?: CommunityMarkerRecord['moderationStatus'];
    moderationReason?: string;
  },
): CommunityMarkerRecord {
  const uid = input.authorUid || getOrCreateVisitorUid();
  const now = Date.now();
  const record: CommunityMarkerRecord = {
    id: `loc_${input.gameId}_${now}_${Math.random().toString(36).slice(2, 7)}`,
    gameId: input.gameId,
    mapId: input.mapId,
    title: input.title.trim().slice(0, 100),
    description: input.description.trim().slice(0, 600),
    accessGuide: (input.accessGuide || '').trim().slice(0, 500),
    imageUrl: (input.imageUrl || '').trim().slice(0, 120000),
    pinned: Boolean(input.pinned),
    tipsCount: 0,
    category: input.category,
    x: Math.round(Math.max(0, Math.min(10000, input.x)) * 100) / 100,
    z: Math.round(Math.max(0, Math.min(10000, input.z)) * 100) / 100,
    authorUid: uid,
    authorName: (input.authorName || 'Visitor').trim().slice(0, 80) || 'Visitor',
    confirmCount: 0,
    rejectCount: 0,
    ...(input.moderationStatus ? { moderationStatus: input.moderationStatus } : {}),
    ...(input.moderationReason ? { moderationReason: input.moderationReason.slice(0, 200) } : {}),
    createdAtMs: now,
    updatedAtMs: now,
    sourceScope: 'local',
  };

  const existing = loadVisitorMarkers(input.gameId, input.mapId);
  saveVisitorMarkers(input.gameId, input.mapId, [record, ...existing]);
  return record;
}

export function updateVisitorMarker(
  gameId: string,
  mapId: string,
  markerId: string,
  patch: Partial<
    Pick<
      CommunityMarkerRecord,
      | 'title'
      | 'description'
      | 'accessGuide'
      | 'imageUrl'
      | 'pinned'
      | 'category'
      | 'tipsCount'
      | 'moderationStatus'
      | 'moderationReason'
      | 'localizedTitle'
      | 'localizedDescription'
    >
  >,
): CommunityMarkerRecord[] {
  const existing = loadVisitorMarkers(gameId, mapId);
  const next = existing.map((m) =>
    m.id === markerId
      ? {
          ...m,
          ...patch,
          updatedAtMs: Date.now(),
        }
      : m,
  );
  saveVisitorMarkers(gameId, mapId, next);
  return next;
}

export function importVisitorMarkersBatch(
  gameId: string,
  mapId: string,
  items: Array<{
    id?: string;
    title: string;
    description: string;
    accessGuide?: string;
    imageUrl?: string;
    pinned?: boolean;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
    authorName?: string;
    confirmCount?: number;
    rejectCount?: number;
    moderationStatus?: CommunityMarkerRecord['moderationStatus'];
    localizedTitle?: CommunityMarkerRecord['localizedTitle'];
    localizedDescription?: CommunityMarkerRecord['localizedDescription'];
  }>,
  authorName = 'Imported',
  options?: { mode?: 'merge' | 'replace' },
): CommunityMarkerRecord[] {
  if (gameId === 'arma_reforger') return [];
  const uid = getOrCreateVisitorUid();
  const now = Date.now();
  const seenBatchIds = new Set<string>();
  const created: CommunityMarkerRecord[] = items.slice(0, 300).map((item, idx) => {
    const rawId =
      item.id && /^[a-zA-Z0-9_-]{3,64}$/.test(item.id)
        ? item.id
        : `loc_${gameId}_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    let uniqueId = rawId;
    let suffix = 1;
    while (seenBatchIds.has(uniqueId)) {
      uniqueId = `${rawId}_${suffix++}`;
    }
    seenBatchIds.add(uniqueId);
    return {
      id: uniqueId,
      gameId,
      mapId,
      title: item.title.trim().slice(0, 100),
      description: item.description.trim().slice(0, 600),
      accessGuide: (item.accessGuide || '').trim().slice(0, 500),
      imageUrl: (item.imageUrl || '').trim().slice(0, 120000),
      pinned: Boolean(item.pinned),
      tipsCount: 0,
      category: item.category,
      x: Math.round(Math.max(0, Math.min(10000, item.x)) * 100) / 100,
      z: Math.round(Math.max(0, Math.min(10000, item.z)) * 100) / 100,
      authorUid: uid,
      authorName: (item.authorName || authorName || 'Imported').trim().slice(0, 80) || 'Imported',
      confirmCount: typeof item.confirmCount === 'number' ? Math.max(0, item.confirmCount) : 0,
      rejectCount: typeof item.rejectCount === 'number' ? Math.max(0, item.rejectCount) : 0,
      ...(item.moderationStatus ? { moderationStatus: item.moderationStatus } : {}),
      ...(item.localizedTitle ? { localizedTitle: item.localizedTitle } : {}),
      ...(item.localizedDescription ? { localizedDescription: item.localizedDescription } : {}),
      createdAtMs: now - idx,
      updatedAtMs: now,
      sourceScope: 'local',
    };
  });

  if (options?.mode === 'replace') {
    saveVisitorMarkers(gameId, mapId, created);
    return created;
  }

  const existing = loadVisitorMarkers(gameId, mapId);
  const coordKey = (m: Pick<CommunityMarkerRecord, 'title' | 'x' | 'z'>) =>
    `${m.title.trim().toLowerCase()}|${Math.round(m.x)}|${Math.round(m.z)}`;

  const incomingIds = new Set(created.map((m) => m.id));
  const incomingCoords = new Set(created.map(coordKey));
  const retainedExisting = existing.filter(
    (m) => !incomingIds.has(m.id) && !incomingCoords.has(coordKey(m)),
  );

  saveVisitorMarkers(gameId, mapId, [...created, ...retainedExisting].slice(0, 500));
  return created;
}

export function deleteVisitorMarker(gameId: string, mapId: string, markerId: string): void {
  const existing = loadVisitorMarkers(gameId, mapId);
  saveVisitorMarkers(
    gameId,
    mapId,
    existing.filter((m) => m.id !== markerId),
  );
}

export function loadVisitorVotes(gameId: string, mapId: string): Record<string, VoteChoice> {
  const votes = loadScopedJson<Record<string, VoteChoice>>(gameId, mapId, 'visitor_votes', {});
  return votes && typeof votes === 'object' ? votes : {};
}

export function toggleVisitorVote(
  gameId: string,
  mapId: string,
  markerId: string,
  choice: VoteChoice,
): {
  nextVote: VoteChoice | null;
  allVotes: Record<string, VoteChoice>;
  prevVote: VoteChoice | null;
  locked?: boolean;
} {
  const current = loadVisitorVotes(gameId, mapId);
  const prevVote = current[markerId] || null;
  // Anti-bot duplicate vote protection: each visitor can vote once per marker
  if (prevVote) {
    return { nextVote: prevVote, allVotes: current, prevVote, locked: true };
  }
  const updated = { ...current, [markerId]: choice };
  saveScopedJson(gameId, mapId, 'visitor_votes', updated);
  return { nextVote: choice, allVotes: updated, prevVote: null, locked: false };
}

// --- Marker Short Tips / Comments (strictly scoped by gameId + mapId) ---

export function loadVisitorTips(
  gameId: string,
  mapId: string,
  markerId: string,
): MarkerTipRecord[] {
  const all = loadScopedJson<Record<string, MarkerTipRecord[]>>(gameId, mapId, 'marker_tips', {});
  const list = all && Array.isArray(all[markerId]) ? all[markerId] : [];
  return list.slice().sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function addVisitorTip(input: {
  gameId: string;
  mapId: string;
  markerId: string;
  text: string;
  authorName?: string;
  authorUid?: string;
}): MarkerTipRecord {
  const all = loadScopedJson<Record<string, MarkerTipRecord[]>>(
    input.gameId,
    input.mapId,
    'marker_tips',
    {},
  );
  const existing = Array.isArray(all[input.markerId]) ? all[input.markerId] : [];
  const tip: MarkerTipRecord = {
    id: `tip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    markerId: input.markerId,
    gameId: input.gameId,
    mapId: input.mapId,
    authorUid: input.authorUid || getOrCreateVisitorUid(),
    authorName: (input.authorName || 'Explorer').trim().slice(0, 60) || 'Explorer',
    text: input.text.trim().slice(0, 280),
    createdAtMs: Date.now(),
    sourceScope: 'local',
  };
  saveScopedJson(input.gameId, input.mapId, 'marker_tips', {
    ...all,
    [input.markerId]: [tip, ...existing].slice(0, 50),
  });
  return tip;
}

// --- Scoped Exploration Routes (3-5 linked spots per route) ---

export function loadVisitorRoutes(gameId: string, mapId: string): ExplorationRoute[] {
  const list = loadScopedJson<ExplorationRoute[]>(gameId, mapId, 'routes', []);
  return Array.isArray(list)
    ? list.map((r) => ({ ...r, sourceScope: 'local' as const }))
    : [];
}

export function saveVisitorRoutes(
  gameId: string,
  mapId: string,
  routes: ExplorationRoute[],
): void {
  if (gameId === 'arma_reforger') return;
  saveScopedJson(gameId, mapId, 'routes', routes.slice(0, 50));
  markLocalCatalogMutation();
}

export function importVisitorRoutesBatch(
  gameId: string,
  mapId: string,
  routes: ExplorationRoute[],
  mode: 'merge' | 'replace' = 'merge',
): ExplorationRoute[] {
  if (gameId === 'arma_reforger' || routes.length === 0) return [];
  const normalized: ExplorationRoute[] = routes.slice(0, 40).map((r) => ({
    ...r,
    gameId,
    mapId: r.mapId || mapId,
    sourceScope: 'local',
  }));
  if (mode === 'replace') {
    saveVisitorRoutes(gameId, mapId, normalized);
    return normalized;
  }
  const existing = loadVisitorRoutes(gameId, mapId);
  const byId = new Map<string, ExplorationRoute>();
  existing.forEach((r) => byId.set(r.id, r));
  normalized.forEach((r) => byId.set(r.id, r));
  const merged = Array.from(byId.values()).slice(0, 50);
  saveVisitorRoutes(gameId, mapId, merged);
  return merged;
}

export function addVisitorRoute(input: {
  gameId: string;
  mapId: string;
  title: string;
  description: string;
  markerIds: string[];
  authorName?: string;
  authorUid?: string;
}): ExplorationRoute {
  const uniqueIds = Array.from(new Set(input.markerIds)).slice(0, 5);
  const now = Date.now();
  const route: ExplorationRoute = {
    id: `rt_${input.gameId}_${now}_${Math.random().toString(36).slice(2, 6)}`,
    gameId: input.gameId,
    mapId: input.mapId,
    title: input.title.trim().slice(0, 90),
    description: input.description.trim().slice(0, 280),
    markerIds: uniqueIds,
    authorUid: input.authorUid || getOrCreateVisitorUid(),
    authorName: (input.authorName || 'Explorer').trim().slice(0, 60) || 'Explorer',
    createdAtMs: now,
    sourceScope: 'local',
  };
  const existing = loadVisitorRoutes(input.gameId, input.mapId);
  saveVisitorRoutes(input.gameId, input.mapId, [route, ...existing]);
  return route;
}

export function deleteVisitorRoute(gameId: string, mapId: string, routeId: string): void {
  const existing = loadVisitorRoutes(gameId, mapId);
  saveVisitorRoutes(
    gameId,
    mapId,
    existing.filter((r) => r.id !== routeId),
  );
}

export function mergeExplorationRoutes(
  staticRoutes: ExplorationRoute[],
  cloudRoutes: ExplorationRoute[],
  visitorRoutes: ExplorationRoute[],
): ExplorationRoute[] {
  const byId = new Map<string, ExplorationRoute>();
  staticRoutes.forEach((r) => byId.set(r.id, { ...r, sourceScope: 'static' }));
  cloudRoutes.forEach((r) => byId.set(r.id, { ...r, sourceScope: 'cloud' }));
  visitorRoutes.forEach((r) => {
    if (!byId.has(r.id)) byId.set(r.id, { ...r, sourceScope: 'local' });
  });
  return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
}

// --- Explorer Points Gamification ---

export function computeExplorerLeaderboard(
  markers: CommunityMarkerRecord[],
): ExplorerLeaderboardEntry[] {
  const byAuthor = new Map<string, ExplorerLeaderboardEntry>();

  markers.forEach((m) => {
    const key = m.authorUid || m.authorName || 'explorer';
    const current = byAuthor.get(key) || {
      authorKey: key,
      authorName: m.authorName || 'Explorer',
      points: 0,
      verifiedCount: 0,
      markersCount: 0,
    };
    const isVerified = getMarkerVerificationStatus(m.confirmCount, m.rejectCount) === 'verified';
    const markerPts = (isVerified ? 10 : 2) + Math.min(5, Math.max(0, m.tipsCount || 0));
    current.points += markerPts;
    current.markersCount += 1;
    if (isVerified) current.verifiedCount += 1;
    byAuthor.set(key, current);
  });

  return Array.from(byAuthor.values()).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    return b.verifiedCount - a.verifiedCount;
  });
}

/**
 * Merges base static markers, cloud/Supabase markers, and local visitor markers
 * without duplicate IDs, applies local visitor votes, enforces auto-deletion at -3 net,
 * and sorts pinned markers first.
 */
export function mergeMapMarkers(
  staticMarkers: CommunityMarkerRecord[],
  cloudMarkers: CommunityMarkerRecord[],
  visitorMarkers: CommunityMarkerRecord[],
  visitorVotes: Record<string, VoteChoice>,
  hiddenIds: readonly string[] = [],
  pinnedOverrides: Record<string, boolean> = {},
): CommunityMarkerRecord[] {
  const hiddenSet = new Set(hiddenIds);
  const byId = new Map<string, CommunityMarkerRecord>();
  const coordKey = (m: Pick<CommunityMarkerRecord, 'title' | 'x' | 'z'>) =>
    `${m.title.trim().toLowerCase()}|${Math.round(m.x)}|${Math.round(m.z)}`;
  const seenCoords = new Set<string>();

  staticMarkers.forEach((m) => {
    if (!hiddenSet.has(m.id)) {
      byId.set(m.id, {
        ...m,
        sourceScope: 'static',
        pinned: pinnedOverrides[m.id] ?? m.pinned,
      });
      seenCoords.add(coordKey(m));
    }
  });

  cloudMarkers.forEach((m) => {
    if (!hiddenSet.has(m.id)) {
      byId.set(m.id, {
        ...m,
        sourceScope: m.sourceScope || 'cloud',
      });
      seenCoords.add(coordKey(m));
    }
  });

  visitorMarkers.forEach((m) => {
    if (!hiddenSet.has(m.id) && !byId.has(m.id) && !seenCoords.has(coordKey(m))) {
      byId.set(m.id, {
        ...m,
        sourceScope: 'local',
        pinned: pinnedOverrides[m.id] ?? m.pinned,
      });
      seenCoords.add(coordKey(m));
    }
  });

  const merged = Array.from(byId.values())
    .map((m) => {
      if (m.sourceScope === 'cloud') return m;
      const localVote = visitorVotes[m.id];
      if (!localVote) return m;
      return {
        ...m,
        confirmCount: m.confirmCount + (localVote === 'confirm' ? 1 : 0),
        rejectCount: m.rejectCount + (localVote === 'reject' ? 1 : 0),
      };
    })
    .filter((m) => !shouldAutoDeleteMarker(m.confirmCount, m.rejectCount, m.pinned));

  merged.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    return b.createdAtMs - a.createdAtMs;
  });
  return merged;
}

// --- RFC-4180 CSV Marker Importer ---

const ALLOWED_CSV_CATEGORIES: readonly CommunityMarkerCategory[] = [
  'secret',
  'treasure',
  'mystery',
  'rare_vehicle',
  'weapon',
  'container_poi',
];

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      // handled on \n or standalone
      if (text[i + 1] !== '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      }
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

export function parseImportedMarkersCsv(rawText: string): Array<{
  title: string;
  description: string;
  accessGuide?: string;
  imageUrl?: string;
  pinned?: boolean;
  category: CommunityMarkerCategory;
  x: number;
  z: number;
}> {
  const cleanedText = rawText.replace(/^\uFEFF/, '');
  const rows = parseCsvRows(cleanedText);
  if (rows.length === 0) {
    throw new Error('CSV file is empty.');
  }

  const firstLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader =
    firstLower.includes('title') ||
    firstLower.includes('x') ||
    firstLower.includes('z') ||
    firstLower.includes('category');

  const headerMap: Record<string, number> = hasHeader
    ? Object.fromEntries(firstLower.map((h, i) => [h, i]))
    : {
        title: 0,
        category: 1,
        x: 2,
        z: 3,
        description: 4,
        accessguide: 5,
        imageurl: 6,
      };

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const titleIdx = headerMap.title ?? 0;
  const catIdx = headerMap.category ?? 1;
  const xIdx = headerMap.x ?? 2;
  const zIdx = headerMap.z ?? 3;
  const descIdx = headerMap.description ?? 4;
  const guideIdx = headerMap.accessguide ?? headerMap.access_guide ?? headerMap.guide ?? 5;
  const imgIdx = headerMap.imageurl ?? headerMap.image_url ?? headerMap.image ?? 6;
  const pinnedIdx = headerMap.pinned ?? 7;

  const out: Array<{
    title: string;
    description: string;
    accessGuide?: string;
    imageUrl?: string;
    pinned?: boolean;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
  }> = [];

  for (const cols of dataRows.slice(0, 150)) {
    const title = (cols[titleIdx] || '').trim().slice(0, 100);
    const x = Number(cols[xIdx]);
    const z = Number(cols[zIdx]);
    if (title.length < 2 || !Number.isFinite(x) || !Number.isFinite(z)) continue;

    const rawCat = (cols[catIdx] || '').trim().toLowerCase() as CommunityMarkerCategory;
    const category: CommunityMarkerCategory = ALLOWED_CSV_CATEGORIES.includes(rawCat)
      ? rawCat
      : 'secret';

    const accessGuide = (cols[guideIdx] || '').trim().slice(0, 500);
    const imageUrl = (cols[imgIdx] || '').trim().slice(0, 120000);
    const pinnedRaw = (cols[pinnedIdx] || '').trim().toLowerCase();

    out.push({
      title,
      description: (cols[descIdx] || '').trim().slice(0, 600),
      ...(accessGuide ? { accessGuide } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(pinnedRaw === 'true' || pinnedRaw === '1' || pinnedRaw === 'yes' ? { pinned: true } : {}),
      category,
      x: Math.round(Math.max(0, Math.min(10000, x)) * 100) / 100,
      z: Math.round(Math.max(0, Math.min(10000, z)) * 100) / 100,
    });
  }

  if (out.length === 0) {
    throw new Error('No valid CSV rows found. Expected columns: title, category, x, z, description.');
  }
  return out;
}

// --- Multi-Slot Ads Configuration (LocalStorage + Static Catalog fallback) ---

function sanitizePlacement(val: unknown): AdBannerPlacement {
  if (val === 'landing' || val === 'top_strip' || val === 'game_hub' || val === 'bottom_strip') {
    return val;
  }
  return 'bottom_strip';
}

export function sanitizeDirectLinkUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/google\.com\/url/i.test(trimmed)) return '';
  const checked = sanitizeInternalOrDirectUrl(trimmed, { allowHttp: true, allowRelative: false });
  return checked.valid ? checked.normalized.slice(0, 1000) : '';
}

export function normalizeAdSlotItem(raw: Partial<AdSlotItem>, fallbackIdx = 0): AdSlotItem {
  return {
    id:
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim().slice(0, 40)
        : `ad_${Date.now().toString(36)}_${fallbackIdx}`,
    enabled: Boolean(raw.enabled),
    mode: raw.mode === 'adsense' ? 'adsense' : 'banner',
    placement: sanitizePlacement(raw.placement),
    title: typeof raw.title === 'string' ? raw.title.slice(0, 120) : '',
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl.slice(0, 1000) : '',
    linkUrl: sanitizeDirectLinkUrl(raw.linkUrl),
    adClient: typeof raw.adClient === 'string' ? raw.adClient.slice(0, 40) : '',
    adSlot: typeof raw.adSlot === 'string' ? raw.adSlot.slice(0, 40) : '',
    updatedAtMs: Number(raw.updatedAtMs) || 0,
  };
}

export function normalizeAdSlots(list: unknown): AdSlotItem[] {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 12)
    .filter((item): item is Partial<AdSlotItem> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => normalizeAdSlotItem(item, idx));
}

export function adsConfigToSlotList(config: Partial<AdsConfig>): AdSlotItem[] {
  if (Array.isArray(config.ads) && config.ads.length > 0) {
    return normalizeAdSlots(config.ads);
  }
  const hasMeaningfulLegacy =
    Boolean(config.enabled) ||
    Boolean(config.title) ||
    Boolean(config.imageUrl) ||
    Boolean(config.adClient);
  if (!hasMeaningfulLegacy) return [];
  return [
    normalizeAdSlotItem({
      id: 'ad_primary',
      enabled: Boolean(config.enabled),
      mode: config.mode,
      placement: config.placement,
      title: config.title,
      imageUrl: config.imageUrl,
      linkUrl: config.linkUrl,
      adClient: config.adClient,
      adSlot: config.adSlot,
      updatedAtMs: config.updatedAtMs,
    }),
  ];
}

export function adSlotsToAdsConfig(slots: AdSlotItem[]): AdsConfig {
  const firstActive = slots.find((s) => s.enabled) || slots[0];
  if (!firstActive) {
    return {
      ...DEFAULT_ADS_CONFIG,
      ads: [],
      updatedAtMs: Date.now(),
    };
  }
  return {
    enabled: firstActive.enabled,
    mode: firstActive.mode,
    placement: firstActive.placement,
    title: firstActive.title,
    imageUrl: firstActive.imageUrl,
    linkUrl: firstActive.linkUrl,
    adClient: firstActive.adClient,
    adSlot: firstActive.adSlot,
    ads: slots.slice(0, 12),
    updatedAtMs: Date.now(),
  };
}

export function loadLocalAdSlots(): AdSlotItem[] {
  try {
    const storage = getStorage();
    if (!storage) return [];
    const listRaw = storage.getItem(LOCAL_ADS_LIST_KEY);
    if (listRaw) {
      return normalizeAdSlots(JSON.parse(listRaw));
    }
    const legacyRaw = storage.getItem(LOCAL_ADS_CONFIG_KEY);
    if (!legacyRaw) return [];
    const legacy = JSON.parse(legacyRaw) as Partial<AdsConfig>;
    return adsConfigToSlotList(legacy);
  } catch {
    return [];
  }
}

export function saveLocalAdSlots(slots: AdSlotItem[]): AdSlotItem[] {
  const normalized = normalizeAdSlots(slots).map((s) => ({
    ...s,
    updatedAtMs: s.updatedAtMs || Date.now(),
  }));
  try {
    const storage = getStorage();
    if (storage) {
      storage.setItem(LOCAL_ADS_LIST_KEY, JSON.stringify(normalized));
      storage.setItem(LOCAL_ADS_CONFIG_KEY, JSON.stringify(adSlotsToAdsConfig(normalized)));
    }
    markLocalCatalogMutation();
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function loadLocalAdsConfig(): AdsConfig {
  const slots = loadLocalAdSlots();
  if (slots.length > 0) {
    return adSlotsToAdsConfig(slots);
  }
  try {
    const storage = getStorage();
    if (!storage) return { ...DEFAULT_ADS_CONFIG };
    const raw = storage.getItem(LOCAL_ADS_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_ADS_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AdsConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      mode: parsed.mode === 'adsense' ? 'adsense' : 'banner',
      placement: sanitizePlacement(parsed.placement),
      title: typeof parsed.title === 'string' ? parsed.title.slice(0, 120) : '',
      imageUrl: typeof parsed.imageUrl === 'string' ? parsed.imageUrl.slice(0, 1000) : '',
      linkUrl: sanitizeDirectLinkUrl(parsed.linkUrl),
      adClient: typeof parsed.adClient === 'string' ? parsed.adClient.slice(0, 40) : '',
      adSlot: typeof parsed.adSlot === 'string' ? parsed.adSlot.slice(0, 40) : '',
      ads: Array.isArray(parsed.ads) ? normalizeAdSlots(parsed.ads) : [],
      updatedAtMs: Number(parsed.updatedAtMs) || 0,
    };
  } catch {
    return { ...DEFAULT_ADS_CONFIG };
  }
}

export function saveLocalAdsConfig(config: AdsConfig): AdsConfig {
  const slots = adsConfigToSlotList(config);
  const savedSlots = saveLocalAdSlots(slots);
  return {
    ...config,
    ads: savedSlots,
    updatedAtMs: Date.now(),
  };
}

// --- Safe Platform Data Reset (preserves GitHub Pages SPA recovery) ---

export function resetPlatformMultiGameData(): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && (k.startsWith('multigame_') || k.startsWith('game_'))) {
        keys.push(k);
      }
    }
    keys.forEach((k) => storage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

// --- LocalStorage Custom Games & Maps (for browser curation & static GitHub Pages export) ---

export function loadLocalCustomGames(): GameDefinition[] {
  try {
    const storage = getStorage();
    if (!storage) return [];
    const raw = storage.getItem(LOCAL_CUSTOM_GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byId = new Map<string, GameDefinition>();
    for (const g of parsed as GameDefinition[]) {
      if (!g || g.mode === 'tactical_fcs' || canonicalizeGameId(g.id) === 'arma_reforger') continue;
      const canonId = canonicalizeGameId(g.id || g.name);
      const existing = byId.get(canonId);
      byId.set(canonId, existing ? { ...existing, ...g, id: canonId } : { ...g, id: canonId });
    }
    return Array.from(byId.values());
  } catch {
    return [];
  }
}

export function saveLocalCustomGame(game: GameDefinition): GameDefinition[] {
  const canonId = canonicalizeGameId(game.id || game.name);
  if (canonId === 'arma_reforger' || game.mode === 'tactical_fcs') {
    return loadLocalCustomGames();
  }
  const normalizedGame: GameDefinition = {
    ...game,
    id: canonId,
    storageNamespace: game.storageNamespace || `game_${canonId}`,
  };
  const current = loadLocalCustomGames();
  const idx = current.findIndex((g) => g.id === canonId);
  const next =
    idx >= 0 ? current.map((g, i) => (i === idx ? normalizedGame : g)) : [...current, normalizedGame];
  const storage = getStorage();
  if (storage) {
    storage.setItem(LOCAL_CUSTOM_GAMES_KEY, JSON.stringify(next));
  }
  markLocalCatalogMutation();
  return next;
}

export function deleteLocalCustomGame(gameId: string): GameDefinition[] {
  const canonId = canonicalizeGameId(gameId);
  if (canonId === 'arma_reforger') return loadLocalCustomGames();
  const next = loadLocalCustomGames().filter((g) => g.id !== canonId && g.id !== gameId);
  const storage = getStorage();
  if (storage) {
    storage.setItem(LOCAL_CUSTOM_GAMES_KEY, JSON.stringify(next));
  }
  markLocalCatalogMutation();
  return next;
}

export function isBrokenOrBlockedExploreMap(mapConfig: ExploreMapConfig | null | undefined): boolean {
  if (!mapConfig || typeof mapConfig !== 'object') return true;
  if (canonicalizeGameId(mapConfig.gameId) === 'arma_reforger') return false;

  const rawMapId = String(mapConfig.mapId || '').trim().toLowerCase();
  const rawName = String(mapConfig.name || '').trim();
  if (rawMapId.startsWith('https_map_') || rawMapId.startsWith('http_map_') || /^https?:\/\//i.test(rawName)) {
    return true;
  }

  const primaryUrl = String(mapConfig.sourceUrl || mapConfig.imageUrl || '').trim();
  if (mapConfig.sourceType === 'uploaded_image') {
    if (!primaryUrl && !(Number(mapConfig.chunkCount) > 0)) return true;
    return false;
  }

  if (!primaryUrl || isGoogleRedirectUrl(primaryUrl) || isBlockedExternalEmbedSite(primaryUrl)) {
    return true;
  }
  if (primaryUrl.includes('leonida_map_web') || primaryUrl.includes('gta6_leonida')) {
    return true;
  }
  if (isCrossGameLeakageUrl(canonicalizeGameId(mapConfig.gameId), primaryUrl)) {
    return true;
  }

  if (mapConfig.sourceType === 'maplibre_vector') {
    return !validateExternalMapUrl(primaryUrl, false).valid;
  }

  if (mapConfig.sourceType === 'iframe_embed') {
    if (!validateIframeEmbedUrl(primaryUrl).valid) return true;
    return false;
  }

  return !validateExternalMapUrl(primaryUrl, mapConfig.sourceType === 'xyz_tiles').valid;
}

export function sanitizeExploreMapConfig(mapConfig: ExploreMapConfig | null | undefined): ExploreMapConfig | null {
  if (!mapConfig || isBrokenOrBlockedExploreMap(mapConfig)) return null;
  const cleanBackups = sanitizeBackupSources(mapConfig.backupSources || [], mapConfig.gameId);
  const { backupSources: _prevBackups, ...rest } = mapConfig;
  const normalizedSourceUrl = normalizePortableAssetPath(rest.sourceUrl || rest.imageUrl);
  const normalizedImageUrl = normalizePortableAssetPath(rest.imageUrl || normalizedSourceUrl);
  const normalizedFallback = rest.fallbackMapUrl
    ? normalizePortableAssetPath(rest.fallbackMapUrl)
    : undefined;
  const normalizedDataFile = rest.dataFile
    ? normalizePortableAssetPath(rest.dataFile)
    : undefined;
  const normalizedDataFiles = Array.isArray(rest.dataFiles)
    ? rest.dataFiles.map((d) => normalizePortableAssetPath(d)).filter(Boolean)
    : undefined;
  return {
    ...rest,
    ...(normalizedSourceUrl ? { sourceUrl: normalizedSourceUrl } : {}),
    ...(normalizedImageUrl ? { imageUrl: normalizedImageUrl } : {}),
    ...(normalizedFallback ? { fallbackMapUrl: normalizedFallback } : {}),
    ...(normalizedDataFile ? { dataFile: normalizedDataFile } : {}),
    ...(normalizedDataFiles && normalizedDataFiles.length > 0 ? { dataFiles: normalizedDataFiles } : {}),
    ...(cleanBackups.length > 0 ? { backupSources: cleanBackups } : {}),
  };
}

export function isValidGameSecretGuide(secret: GameSecretGuide | null | undefined): boolean {
  if (!secret || typeof secret !== 'object') return false;
  const title = String(secret.title || '').trim();
  const titleAr = String(secret.titleAr || '').trim();
  if (title.length < 2 && titleAr.length < 2) return false;
  if (secret.x !== undefined && (!Number.isFinite(Number(secret.x)) || Number(secret.x) < 0 || Number(secret.x) > 10000)) {
    return false;
  }
  if (secret.z !== undefined && (!Number.isFinite(Number(secret.z)) || Number(secret.z) < 0 || Number(secret.z) > 10000)) {
    return false;
  }
  if (typeof secret.imageUrl === 'string' && secret.imageUrl.trim()) {
    const img = secret.imageUrl.trim();
    if (
      img.includes('..') ||
      /^(javascript|vbscript|file):/i.test(img) ||
      isGoogleRedirectUrl(img) ||
      isBlockedExternalEmbedSite(img)
    ) {
      return false;
    }
  }
  return true;
}

export function isValidCommunityMarker(
  marker: CommunityMarkerRecord | null | undefined,
  coordWidth = 10000,
  coordHeight = 10000,
): boolean {
  if (!marker || typeof marker !== 'object') return false;
  const title = String(marker.title || '').trim();
  const arTitle = String(marker.localizedTitle?.ar || '').trim();
  if (title.length < 2 && arTitle.length < 2) return false;
  const x = Number(marker.x);
  const z = Number(marker.z);
  const maxW = Math.max(100, coordWidth);
  const maxH = Math.max(100, coordHeight);
  if (!Number.isFinite(x) || !Number.isFinite(z) || x < 0 || x > maxW || z < 0 || z > maxH) {
    return false;
  }
  if (typeof marker.imageUrl === 'string' && marker.imageUrl.trim()) {
    const img = marker.imageUrl.trim();
    if (
      img.includes('..') ||
      /^(javascript|vbscript|file):/i.test(img) ||
      isGoogleRedirectUrl(img) ||
      isBlockedExternalEmbedSite(img)
    ) {
      return false;
    }
  }
  return true;
}

export function pruneBrokenExploreMapsAndSecrets(game: GameDefinition): GameDefinition {
  if (!game || game.mode === 'tactical_fcs' || canonicalizeGameId(game.id) === 'arma_reforger') {
    return game;
  }
  const cleanMaps = Array.isArray(game.maps)
    ? game.maps
        .map((m) => sanitizeExploreMapConfig(m))
        .filter((m): m is ExploreMapConfig => Boolean(m))
    : undefined;
  const cleanSecrets = Array.isArray(game.secrets)
    ? game.secrets.filter((s) => isValidGameSecretGuide(s))
    : undefined;
  return {
    ...game,
    ...(cleanMaps !== undefined ? { maps: cleanMaps } : {}),
    ...(cleanSecrets !== undefined ? { secrets: cleanSecrets } : {}),
  };
}

export function loadLocalCustomMaps(): ExploreMapConfig[] {
  try {
    const storage = getStorage();
    if (!storage) return [];
    const raw = storage.getItem(LOCAL_CUSTOM_MAPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const byKey = new Map<string, ExploreMapConfig>();
    for (const m of parsed as ExploreMapConfig[]) {
      if (!m) continue;
      const canonGame = canonicalizeGameId(m.gameId);
      if (canonGame === 'arma_reforger') continue;
      const canonMap = canonicalizeMapId(canonGame, m.mapId, m.name);
      const key = `${canonGame}:${canonMap}`;
      const existing = byKey.get(key);
      const normalizedEntry: ExploreMapConfig = {
        ...(existing || {}),
        ...m,
        gameId: canonGame,
        mapId: canonMap,
      };
      const sanitized = sanitizeExploreMapConfig(normalizedEntry);
      if (sanitized) {
        byKey.set(key, sanitized);
      }
    }
    return Array.from(byKey.values());
  } catch {
    return [];
  }
}

export function saveLocalCustomMap(mapConfig: ExploreMapConfig): ExploreMapConfig[] {
  const canonGame = canonicalizeGameId(mapConfig.gameId);
  if (canonGame === 'arma_reforger') return loadLocalCustomMaps();
  const canonMap = canonicalizeMapId(canonGame, mapConfig.mapId, mapConfig.name);
  const normalizedMap = sanitizeExploreMapConfig({
    ...mapConfig,
    gameId: canonGame,
    mapId: canonMap,
  });
  if (!normalizedMap) {
    return loadLocalCustomMaps();
  }
  const current = loadLocalCustomMaps();
  const idx = current.findIndex((m) => m.mapId === canonMap && m.gameId === canonGame);
  const next =
    idx >= 0 ? current.map((m, i) => (i === idx ? normalizedMap : m)) : [...current, normalizedMap];
  const storage = getStorage();
  if (storage) {
    storage.setItem(LOCAL_CUSTOM_MAPS_KEY, JSON.stringify(next));
  }
  markLocalCatalogMutation();
  return next;
}

const ONE_TIME_UPLOADED_MAP_PURGE_KEY = 'atlas_purged_uploaded_maps_v2026_12_13_v1';

export function isUploadedCustomMap(mapConfig: Partial<ExploreMapConfig> | null | undefined): boolean {
  if (!mapConfig || typeof mapConfig !== 'object') return false;
  if (canonicalizeGameId(String(mapConfig.gameId || '')) === 'arma_reforger') return false;
  if (mapConfig.sourceType === 'uploaded_image') return true;
  const src = String(mapConfig.sourceUrl || '').trim();
  const img = String(mapConfig.imageUrl || '').trim();
  return /^data:image\//i.test(src) || /^data:image\//i.test(img);
}

export function clearScopedMapMemoryKeys(mapIds: string[], targetGameId?: string): void {
  const uniqueIds = Array.from(new Set(mapIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const storage = getStorage();
  const session = getSessionStorage();
  const idSet = new Set(uniqueIds);
  const canonTargetGame = targetGameId ? canonicalizeGameId(targetGameId) : null;

  if (storage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (!k || !k.startsWith('game_') || k.startsWith('game_arma_reforger_')) continue;

        if (k.endsWith('_map_shell_active_map_v1')) {
          if (canonTargetGame && !k.startsWith(`game_${canonTargetGame}_map_`)) continue;
          try {
            const rawVal = storage.getItem(k);
            const activeVal = rawVal ? (JSON.parse(rawVal) as unknown) : '';
            if (typeof activeVal === 'string' && idSet.has(activeVal)) {
              keysToRemove.push(k);
            }
          } catch {
            // ignore parse error
          }
          continue;
        }

        for (const mapId of uniqueIds) {
          const safeMap = mapId.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40);
          if (!safeMap) continue;
          const prefix = canonTargetGame
            ? `game_${canonTargetGame}_map_${safeMap}_`
            : `_map_${safeMap}_`;
          if (canonTargetGame ? k.startsWith(prefix) : k.includes(prefix)) {
            keysToRemove.push(k);
            break;
          }
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
    } catch {
      // ignore storage errors
    }

    // Clear stale active map pointer in last-session snapshot if it matches deleted maps
    try {
      const lastRaw = storage.getItem('multigame_last_session_v1');
      if (lastRaw) {
        const parsed = JSON.parse(lastRaw) as { gameId?: string; mapId?: string };
        if (
          parsed &&
          parsed.gameId !== 'arma_reforger' &&
          typeof parsed.mapId === 'string' &&
          idSet.has(parsed.mapId) &&
          (!canonTargetGame || canonicalizeGameId(String(parsed.gameId || '')) === canonTargetGame)
        ) {
          const updated = JSON.stringify({ ...parsed, mapId: '', updatedAtMs: Date.now() });
          storage.setItem('multigame_last_session_v1', updated);
          session?.setItem('multigame_last_session_v1', updated);
        }
      }
    } catch {
      // ignore session cleanup errors
    }
  }
}

export async function clearBrowserMapCacheStorage(): Promise<void> {
  try {
    if (typeof caches !== 'undefined' && typeof caches.delete === 'function') {
      await caches.delete('atlas-map-assets');
    }
  } catch {
    // ignore CacheStorage errors
  }
}

export function deleteLocalCustomMap(mapId: string, gameId?: string): ExploreMapConfig[] {
  const canonTargetGame = gameId ? canonicalizeGameId(gameId) : null;
  const next = loadLocalCustomMaps().filter((m) =>
    canonTargetGame ? !(m.mapId === mapId && m.gameId === canonTargetGame) : m.mapId !== mapId,
  );
  const storage = getStorage();
  if (storage) {
    storage.setItem(LOCAL_CUSTOM_MAPS_KEY, JSON.stringify(next));
  }
  clearScopedMapMemoryKeys([mapId], gameId);
  clearResolvedMapBlobCache([mapId]);
  resetAllCircuitBreakers();
  markLocalCatalogMutation();
  return next;
}

export function purgeLocalUploadedMaps(): { removedCount: number; removedMapIds: string[] } {
  const storage = getStorage();
  const removedIds = new Set<string>();

  if (storage) {
    // 1. Clean multigame_local_custom_maps_v1 directly from raw JSON so even malformed uploaded_image items are removed
    try {
      const rawMaps = storage.getItem(LOCAL_CUSTOM_MAPS_KEY);
      if (rawMaps) {
        const parsed = JSON.parse(rawMaps);
        if (Array.isArray(parsed)) {
          const keptMaps: ExploreMapConfig[] = [];
          for (const item of parsed as ExploreMapConfig[]) {
            if (isUploadedCustomMap(item)) {
              if (item?.mapId) removedIds.add(String(item.mapId));
              continue;
            }
            if (item && Array.isArray(item.backupSources)) {
              const cleanBackups = item.backupSources.filter(
                (b) => b && !/^data:image\//i.test(String(b.sourceUrl || '').trim()),
              );
              keptMaps.push({
                ...item,
                backupSources: cleanBackups,
              });
            } else if (item) {
              keptMaps.push(item);
            }
          }
          if (keptMaps.length !== parsed.length || removedIds.size > 0) {
            storage.setItem(LOCAL_CUSTOM_MAPS_KEY, JSON.stringify(keptMaps));
          }
        }
      }
    } catch {
      // ignore storage errors
    }

    // 2. Strip any uploaded_image maps nested inside multigame_local_custom_games_v1 (non-Arma only)
    try {
      const rawGames = storage.getItem(LOCAL_CUSTOM_GAMES_KEY);
      if (rawGames) {
        const parsedGames = JSON.parse(rawGames);
        if (Array.isArray(parsedGames)) {
          let gamesChanged = false;
          const cleanedGames = (parsedGames as GameDefinition[]).map((g) => {
            if (!g || g.mode === 'tactical_fcs' || canonicalizeGameId(g.id) === 'arma_reforger') {
              return g;
            }
            if (!Array.isArray(g.maps) || g.maps.length === 0) return g;
            const kept = g.maps.filter((m) => {
              if (isUploadedCustomMap(m)) {
                if (m?.mapId) removedIds.add(String(m.mapId));
                gamesChanged = true;
                return false;
              }
              return true;
            });
            return kept.length === g.maps.length ? g : { ...g, maps: kept };
          });
          if (gamesChanged) {
            storage.setItem(LOCAL_CUSTOM_GAMES_KEY, JSON.stringify(cleanedGames));
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  const removedMapIds = Array.from(removedIds);
  if (removedMapIds.length > 0) {
    clearScopedMapMemoryKeys(removedMapIds);
    markLocalCatalogMutation();
  }
  clearResolvedMapBlobCache(removedMapIds.length > 0 ? removedMapIds : undefined);
  resetAllCircuitBreakers();

  return {
    removedCount: removedMapIds.length,
    removedMapIds,
  };
}

export function runOneTimeUploadedMapPurgeIfNeeded(): {
  ran: boolean;
  removedCount: number;
  removedMapIds: string[];
} {
  const storage = getStorage();
  if (!storage) return { ran: false, removedCount: 0, removedMapIds: [] };
  try {
    if (storage.getItem(ONE_TIME_UPLOADED_MAP_PURGE_KEY) === '1') {
      return { ran: false, removedCount: 0, removedMapIds: [] };
    }
  } catch {
    return { ran: false, removedCount: 0, removedMapIds: [] };
  }

  const res = purgeLocalUploadedMaps();
  void clearBrowserMapCacheStorage();
  try {
    storage.setItem(ONE_TIME_UPLOADED_MAP_PURGE_KEY, '1');
  } catch {
    // ignore storage errors
  }
  return {
    ran: true,
    ...res,
  };
}

// --- Game News & Events Feed (Static JSON + Local + Cloud merge) ---

const LOCAL_NEWS_ITEMS_KEY = 'multigame_news_items_v1';
const OWNER_GEMINI_KEY_STORAGE = 'owner_secret_gemini_key_v1';
const OWNER_GITHUB_CONFIG_STORAGE = 'owner_secret_github_sync_v1';
const OWNER_GITHUB_PAT_STORAGE = 'owner_secret_github_pat_v1';
const OWNER_GITHUB_LAST_SYNC_STORAGE = 'owner_github_last_sync_v1';
const OWNER_LOCAL_MUTATION_TS_STORAGE = 'owner_local_mutation_ts_v1';

const VALID_NEWS_CATEGORIES: readonly NewsCategory[] = [
  'update',
  'event',
  'promo',
  'secret',
  'guide',
];

function normalizeLocalizedMap(raw: unknown, fallbackStr = ''): LocalizedTextMap {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const cleanText = (val: unknown) =>
    typeof val === 'string' && val.trim()
      ? sanitizeNewsHeadline(val).slice(0, 500)
      : '';
  const en = cleanText(obj.en) || sanitizeNewsHeadline(fallbackStr).slice(0, 500);
  const ar = cleanText(obj.ar) || en;
  const out: LocalizedTextMap = { en, ar };
  const fr = cleanText(obj.fr);
  const es = cleanText(obj.es);
  const tr = cleanText(obj.tr);
  const ru = cleanText(obj.ru);
  if (fr) out.fr = fr;
  if (es) out.es = es;
  if (tr) out.tr = tr;
  if (ru) out.ru = ru;
  return out;
}

export function normalizeNewsItem(raw: Partial<GameNewsItem>, idx = 0): GameNewsItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = normalizeLocalizedMap(raw.title);
  const summary = normalizeLocalizedMap(raw.summary);
  if (!title.en && !title.ar) return null;

  const category: NewsCategory = VALID_NEWS_CATEGORIES.includes(raw.category as NewsCategory)
    ? (raw.category as NewsCategory)
    : 'update';

  const imgCheck =
    typeof raw.imageUrl === 'string' && raw.imageUrl.trim()
      ? sanitizeInternalOrDirectUrl(raw.imageUrl, { allowHttp: true, allowRelative: true })
      : null;
  const safeImageUrl = imgCheck?.valid ? imgCheck.normalized.slice(0, 1000) : '';
  const safeLinkUrl = sanitizeDirectLinkUrl(raw.linkUrl);

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 60)
        : `news_${Date.now().toString(36)}_${idx}`,
    gameId: typeof raw.gameId === 'string' && raw.gameId.trim() ? raw.gameId.trim().slice(0, 40) : 'gta6',
    category,
    ...(raw.feedCategory ? { feedCategory: normalizeFeedNewsCategory(raw.feedCategory) } : {}),
    title,
    summary,
    ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
    ...(safeLinkUrl ? { linkUrl: safeLinkUrl } : {}),
    publishedAt:
      typeof raw.publishedAt === 'string' && raw.publishedAt.trim()
        ? raw.publishedAt.trim().slice(0, 40)
        : new Date().toISOString().slice(0, 10),
    ...(raw.pinned ? { pinned: true } : {}),
    ...(raw.aiGenerated ? { aiGenerated: true } : {}),
    ...(raw.sourceScope ? { sourceScope: raw.sourceScope } : {}),
  };
}

export async function fetchStaticNewsFeed(): Promise<GameNewsItem[]> {
  if (typeof fetch !== 'function') {
    return (await readMeshCache<GameNewsItem[]>('static_news_feed')) || [];
  }
  const res = await fetchWithCircuitBreaker<GameNewsItem[]>({
    priorityUrls: ['./data/news.json'],
    fetcher: async (path, signal) => {
      const r = await fetch(resolveRelativeAssetUrl(path), { cache: 'no-cache', signal });
      if (!r.ok) return null;
      const json = (await r.json()) as Partial<StaticNewsFile>;
      if (!json || !Array.isArray(json.items)) return null;
      return json.items
        .map((item, idx) => normalizeNewsItem({ ...item, sourceScope: 'static' }, idx))
        .filter((x): x is GameNewsItem => Boolean(x));
    },
  });
  if (res?.data) {
    void writeMeshCache('static_news_feed', res.data);
    return res.data;
  }
  return (await readMeshCache<GameNewsItem[]>('static_news_feed')) || [];
}

export function loadLocalNewsItems(): GameNewsItem[] {
  try {
    const storage = getStorage();
    if (!storage) return [];
    const raw = storage.getItem(LOCAL_NEWS_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item, idx) => normalizeNewsItem({ ...item, sourceScope: 'local' }, idx))
      .filter((x): x is GameNewsItem => Boolean(x));
  } catch {
    return [];
  }
}

export function saveLocalNewsItems(items: GameNewsItem[]): GameNewsItem[] {
  const normalized = items
    .slice(0, 40)
    .map((item, idx) => normalizeNewsItem(item, idx))
    .filter((x): x is GameNewsItem => Boolean(x));
  try {
    const storage = getStorage();
    if (storage) {
      storage.setItem(LOCAL_NEWS_ITEMS_KEY, JSON.stringify(normalized));
    }
    markLocalCatalogMutation();
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function mergeNewsItems(
  staticItems: GameNewsItem[],
  cloudItems: GameNewsItem[],
  localItems: GameNewsItem[],
): GameNewsItem[] {
  const byId = new Map<string, GameNewsItem>();
  staticItems.forEach((n) => byId.set(n.id, { ...n, sourceScope: 'static' }));
  cloudItems.forEach((n) => byId.set(n.id, { ...n, sourceScope: 'cloud' }));
  localItems.forEach((n) => byId.set(n.id, { ...n, sourceScope: 'local' }));

  return Array.from(byId.values()).sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
  });
}

export function buildStaticNewsJson(items: GameNewsItem[]): string {
  const payload: StaticNewsFile = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    items: items.slice(0, 40).map((item) => ({
      id: item.id,
      gameId: item.gameId,
      category: item.category,
      ...(item.feedCategory ? { feedCategory: normalizeFeedNewsCategory(item.feedCategory) } : {}),
      title: item.title,
      summary: item.summary,
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      ...(item.linkUrl ? { linkUrl: item.linkUrl } : {}),
      publishedAt: item.publishedAt,
      ...(item.pinned ? { pinned: true } : {}),
      ...(item.aiGenerated ? { aiGenerated: true } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

// --- Owner-Only Local Browser Secret Vault (Never included in public exports or resets) ---

export function loadOwnerGeminiKey(): string {
  try {
    return getStorage()?.getItem(OWNER_GEMINI_KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function saveOwnerGeminiKey(apiKey: string): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    const trimmed = apiKey.trim();
    if (!trimmed) {
      storage.removeItem(OWNER_GEMINI_KEY_STORAGE);
    } else {
      storage.setItem(OWNER_GEMINI_KEY_STORAGE, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

export const DEFAULT_GITHUB_SYNC_SETTINGS: GitHubSyncSettings = {
  owner: 'Jafar20gg',
  repo: 'jafar29gggg',
  branch: 'main',
  autoSyncOnSave: true,
};

export function loadOwnerGitHubConfig(): GitHubSyncSettings {
  try {
    const raw = getStorage()?.getItem(OWNER_GITHUB_CONFIG_STORAGE);
    if (!raw) return { ...DEFAULT_GITHUB_SYNC_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GitHubSyncSettings>;
    return {
      owner: typeof parsed.owner === 'string' && parsed.owner.trim() ? parsed.owner.trim() : DEFAULT_GITHUB_SYNC_SETTINGS.owner,
      repo: typeof parsed.repo === 'string' && parsed.repo.trim() ? parsed.repo.trim() : DEFAULT_GITHUB_SYNC_SETTINGS.repo,
      branch: typeof parsed.branch === 'string' && parsed.branch.trim() ? parsed.branch.trim() : DEFAULT_GITHUB_SYNC_SETTINGS.branch,
      autoSyncOnSave: parsed.autoSyncOnSave !== false,
    };
  } catch {
    return { ...DEFAULT_GITHUB_SYNC_SETTINGS };
  }
}

export function saveOwnerGitHubConfig(cfg: GitHubSyncSettings): void {
  try {
    getStorage()?.setItem(OWNER_GITHUB_CONFIG_STORAGE, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function loadOwnerGitHubToken(): string {
  try {
    return getStorage()?.getItem(OWNER_GITHUB_PAT_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function saveOwnerGitHubToken(token: string): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    const trimmed = token.trim();
    if (!trimmed) {
      storage.removeItem(OWNER_GITHUB_PAT_STORAGE);
    } else {
      storage.setItem(OWNER_GITHUB_PAT_STORAGE, trimmed);
    }
  } catch {
    // ignore
  }
}

export function clearOwnerSecrets(): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.removeItem(OWNER_GEMINI_KEY_STORAGE);
    storage.removeItem(OWNER_GITHUB_PAT_STORAGE);
  } catch {
    // ignore
  }
}

export function loadLastLocalMutationAtMs(): number {
  try {
    const raw = getStorage()?.getItem(OWNER_LOCAL_MUTATION_TS_STORAGE);
    const ts = raw ? Number(raw) : 0;
    return Number.isFinite(ts) && ts > 0 ? ts : 0;
  } catch {
    return 0;
  }
}

export function markLocalCatalogMutation(now = Date.now()): number {
  try {
    const storage = getStorage();
    if (storage) {
      const prev = loadLastLocalMutationAtMs();
      const next = Math.max(now, prev);
      storage.setItem(OWNER_LOCAL_MUTATION_TS_STORAGE, String(next));
      return next;
    }
  } catch {
    // ignore storage errors
  }
  return now;
}

export function loadOwnerGitHubSyncStatus(): GitHubSyncStatusRecord | null {
  try {
    const raw = getStorage()?.getItem(OWNER_GITHUB_LAST_SYNC_STORAGE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GitHubSyncStatusRecord>;
    if (!parsed || typeof parsed !== 'object') return null;
    const status =
      parsed.status === 'success' || parsed.status === 'error' ? parsed.status : 'idle';
    const triggerMode = parsed.triggerMode === 'manual' ? 'manual' : 'auto';
    const timestampMs = Number(parsed.timestampMs) || 0;
    if (!timestampMs && status === 'idle') return null;
    return {
      status,
      triggerMode,
      timestampMs,
      ...(Number(parsed.lastSuccessTimestampMs) > 0
        ? { lastSuccessTimestampMs: Number(parsed.lastSuccessTimestampMs) }
        : {}),
      ...(typeof parsed.commitSha === 'string' && parsed.commitSha
        ? { commitSha: parsed.commitSha.slice(0, 64) }
        : {}),
      ...(typeof parsed.commitUrl === 'string' && parsed.commitUrl
        ? { commitUrl: parsed.commitUrl.slice(0, 300) }
        : {}),
      ...(typeof parsed.filesCount === 'number'
        ? { filesCount: Math.max(0, parsed.filesCount) }
        : {}),
      ...(typeof parsed.commitMessage === 'string' && parsed.commitMessage
        ? { commitMessage: parsed.commitMessage.slice(0, 140) }
        : {}),
      ...(typeof parsed.repoFullName === 'string' && parsed.repoFullName
        ? { repoFullName: parsed.repoFullName.slice(0, 120) }
        : {}),
      ...(typeof parsed.branch === 'string' && parsed.branch
        ? { branch: parsed.branch.slice(0, 80) }
        : {}),
      ...(typeof parsed.error === 'string' && parsed.error
        ? { error: parsed.error.slice(0, 260) }
        : {}),
    };
  } catch {
    return null;
  }
}

export function saveOwnerGitHubSyncStatus(
  record: GitHubSyncStatusRecord,
): GitHubSyncStatusRecord {
  const prev = loadOwnerGitHubSyncStatus();
  const lastSuccessTimestampMs =
    record.status === 'success'
      ? record.timestampMs
      : record.lastSuccessTimestampMs || prev?.lastSuccessTimestampMs || (prev?.status === 'success' ? prev.timestampMs : undefined);

  const sanitized: GitHubSyncStatusRecord = {
    status: record.status,
    triggerMode: record.triggerMode,
    timestampMs: record.timestampMs,
    ...(lastSuccessTimestampMs ? { lastSuccessTimestampMs } : {}),
    ...(record.commitSha ? { commitSha: record.commitSha.slice(0, 64) } : {}),
    ...(record.commitUrl ? { commitUrl: record.commitUrl.slice(0, 300) } : {}),
    ...(typeof record.filesCount === 'number' ? { filesCount: record.filesCount } : {}),
    ...(record.commitMessage ? { commitMessage: record.commitMessage.slice(0, 140) } : {}),
    ...(record.repoFullName ? { repoFullName: record.repoFullName.slice(0, 120) } : {}),
    ...(record.branch ? { branch: record.branch.slice(0, 80) } : {}),
    ...(record.error ? { error: record.error.slice(0, 260) } : {}),
  };

  try {
    getStorage()?.setItem(OWNER_GITHUB_LAST_SYNC_STORAGE, JSON.stringify(sanitized));
  } catch {
    // ignore storage errors
  }
  return sanitized;
}

export function computeGitHubSyncHealth(params: {
  syncStatus: GitHubSyncStatusRecord | null;
  lastMutationMs: number;
  isSyncing: boolean;
  hasToken: boolean;
}): GitHubSyncHealth {
  const lastSuccessMs =
    params.syncStatus?.lastSuccessTimestampMs ||
    (params.syncStatus?.status === 'success' ? params.syncStatus.timestampMs : null) ||
    null;
  const lastPushMs = params.syncStatus?.timestampMs || null;
  const hasUnsyncedChanges =
    params.lastMutationMs > 0 && (!lastSuccessMs || params.lastMutationMs > lastSuccessMs);

  if (params.isSyncing) {
    return {
      state: 'syncing',
      hasUnsyncedChanges,
      lastPushMs,
      lastSuccessMs,
    };
  }

  if (params.syncStatus?.status === 'error') {
    return {
      state: 'error',
      hasUnsyncedChanges: true,
      lastPushMs,
      lastSuccessMs,
    };
  }

  if (params.syncStatus?.status === 'success') {
    return {
      state: hasUnsyncedChanges ? 'pending' : 'synced',
      hasUnsyncedChanges,
      lastPushMs,
      lastSuccessMs,
    };
  }

  if (hasUnsyncedChanges) {
    return {
      state: 'pending',
      hasUnsyncedChanges: true,
      lastPushMs,
      lastSuccessMs,
    };
  }

  return {
    state: params.hasToken ? 'pending' : 'unconfigured',
    hasUnsyncedChanges: false,
    lastPushMs,
    lastSuccessMs,
  };
}

// --- Scoped Community Q&A Hub Persistence (Isolated per Game) ---

export function loadLocalGameQuestions(gameId: string): GameQuestionRecord[] {
  const list = loadScopedJson<GameQuestionRecord[]>(gameId, 'portal', 'questions', []);
  return Array.isArray(list) ? list : [];
}

export function addVisitorQuestion(params: {
  gameId: string;
  question: string;
  authorName?: string;
  authorUid?: string;
}): GameQuestionRecord {
  const existing = loadLocalGameQuestions(params.gameId);
  const now = Date.now();
  const entry: GameQuestionRecord = {
    id: `q_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    gameId: params.gameId,
    question: params.question.trim().slice(0, 320),
    authorUid: params.authorUid || getOrCreateVisitorUid(),
    authorName: (params.authorName || '').trim().slice(0, 40) || 'Explorer',
    answers: [],
    helpfulCount: 0,
    createdAtMs: now,
    updatedAtMs: now,
    sourceScope: 'local',
  };
  saveScopedJson(params.gameId, 'portal', 'questions', [entry, ...existing].slice(0, 80));
  return entry;
}

export function addAnswerToLocalQuestion(params: {
  gameId: string;
  questionId: string;
  text: string;
  authorName?: string;
  authorUid?: string;
  isVerified?: boolean;
  isAiAssisted?: boolean;
}): GameQuestionRecord[] {
  const existing = loadLocalGameQuestions(params.gameId);
  const now = Date.now();
  const next = existing.map((q) => {
    if (q.id !== params.questionId) return q;
    return {
      ...q,
      updatedAtMs: now,
      answers: [
        ...q.answers,
        {
          id: `ans_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          text: params.text.trim().slice(0, 900),
          authorUid: params.authorUid || getOrCreateVisitorUid(),
          authorName: (params.authorName || '').trim().slice(0, 40) || 'Explorer',
          isVerified: Boolean(params.isVerified),
          isAiAssisted: Boolean(params.isAiAssisted),
          createdAtMs: now,
        },
      ],
    };
  });
  saveScopedJson(params.gameId, 'portal', 'questions', next);
  return next;
}

export function mergeGameQuestions(
  staticQuestions: GameQuestionRecord[],
  cloudQuestions: GameQuestionRecord[],
  localQuestions: GameQuestionRecord[],
): GameQuestionRecord[] {
  const map = new Map<string, GameQuestionRecord>();
  staticQuestions.forEach((q) => map.set(q.id, { ...q, sourceScope: 'static' }));
  cloudQuestions.forEach((q) => map.set(q.id, { ...q, sourceScope: 'cloud' }));
  localQuestions.forEach((q) => {
    const prev = map.get(q.id);
    if (!prev) {
      map.set(q.id, { ...q, sourceScope: 'local' });
    } else if (q.answers.length > prev.answers.length) {
      map.set(q.id, { ...prev, answers: q.answers, updatedAtMs: Math.max(prev.updatedAtMs, q.updatedAtMs) });
    }
  });
  return Array.from(map.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

// --- Scoped Local Secrets & Treasures Guides Persistence (Isolated per non-Arma Game) ---

function dedupeSecretGuidesUnique(list: GameSecretGuide[]): GameSecretGuide[] {
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();
  const out: GameSecretGuide[] = [];
  let seq = 1;
  for (const s of list) {
    if (!s || typeof s.id !== 'string' || typeof s.title !== 'string') continue;
    const dedupKey = secretGuideDedupKey(s);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    let uniqueId = s.id.trim() || `sec_${seq++}`;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${s.id}_${seq++}`;
    }
    seenIds.add(uniqueId);
    out.push(uniqueId === s.id ? s : { ...s, id: uniqueId });
  }
  return out;
}

export function loadLocalGameSecrets(gameId: string): GameSecretGuide[] {
  if (!gameId || gameId === 'arma_reforger') return [];
  const list = loadScopedJson<GameSecretGuide[]>(gameId, 'portal', 'secrets', []);
  return Array.isArray(list) ? dedupeSecretGuidesUnique(list) : [];
}

export function saveLocalGameSecrets(gameId: string, guides: GameSecretGuide[]): GameSecretGuide[] {
  if (!gameId || gameId === 'arma_reforger') return [];
  const trimmed = dedupeSecretGuidesUnique(guides).slice(0, 300);
  saveScopedJson(gameId, 'portal', 'secrets', trimmed);
  markLocalCatalogMutation();
  return trimmed;
}

function secretGuideDedupKey(g: Pick<GameSecretGuide, 'mapId' | 'title' | 'x' | 'z'>): string {
  return `${(g.mapId || '').toLowerCase()}|${g.title.trim().toLowerCase()}|${Math.round(g.x || 0)}|${Math.round(g.z || 0)}`;
}

export function importLocalGameSecretsBatch(
  gameId: string,
  guides: GameSecretGuide[],
  mode: 'merge' | 'replace' = 'merge',
): { guides: GameSecretGuide[]; addedCount: number; updatedCount: number } {
  if (!gameId || gameId === 'arma_reforger') {
    return { guides: [], addedCount: 0, updatedCount: 0 };
  }
  const incoming = dedupeSecretGuidesUnique(guides).slice(0, 300);
  if (mode === 'replace') {
    const saved = saveLocalGameSecrets(gameId, incoming);
    return { guides: saved, addedCount: saved.length, updatedCount: 0 };
  }

  const existing = loadLocalGameSecrets(gameId);
  const existingIds = new Set(existing.map((g) => g.id));
  const existingKeys = new Set(existing.map(secretGuideDedupKey));
  let addedCount = 0;
  let updatedCount = 0;

  incoming.forEach((g) => {
    if (existingIds.has(g.id) || existingKeys.has(secretGuideDedupKey(g))) {
      updatedCount += 1;
    } else {
      addedCount += 1;
    }
  });

  const incomingIds = new Set(incoming.map((g) => g.id));
  const incomingKeys = new Set(incoming.map(secretGuideDedupKey));
  const retained = existing.filter(
    (g) => !incomingIds.has(g.id) && !incomingKeys.has(secretGuideDedupKey(g)),
  );
  const saved = saveLocalGameSecrets(gameId, [...incoming, ...retained]);
  return { guides: saved, addedCount, updatedCount };
}

export function mergeGameSecretGuides(
  baseSecrets: GameSecretGuide[] | undefined,
  localSecrets: GameSecretGuide[],
): GameSecretGuide[] {
  const base = Array.isArray(baseSecrets) ? baseSecrets : [];
  if (localSecrets.length === 0) return dedupeSecretGuidesUnique(base);

  const localIds = new Set(localSecrets.map((s) => s.id));
  const localKeys = new Set(localSecrets.map(secretGuideDedupKey));
  const retainedBase = base.filter(
    (s) => !localIds.has(s.id) && !localKeys.has(secretGuideDedupKey(s)),
  );
  return dedupeSecretGuidesUnique([...localSecrets, ...retainedBase]);
}

export function buildSampleSecretsTreasuresJson(
  gameId: string,
  mapId: string,
  coordWidth = 8000,
  coordHeight = 8000,
): string {
  const safeGame = gameId === 'arma_reforger' ? 'gta6' : gameId || 'gta6';
  const safeMap = mapId || 'open_gta6';
  const cx = Math.round(coordWidth * 0.45);
  const cz = Math.round(coordHeight * 0.4);
  const tx = Math.round(coordWidth * 0.62);
  const tz = Math.round(coordHeight * 0.58);

  return JSON.stringify(
    {
      gameId: safeGame,
      mapId: safeMap,
      secrets: [
        {
          title: 'Submerged Bunker Hatch',
          titleAr: 'فتحة المخبأ المغمور',
          category: 'secret',
          x: cx,
          z: cz,
          difficulty: 'hard',
          description: 'Hidden vault hatch behind coral reef with rare blueprint crate.',
          descriptionAr: 'فتحة مخبأ سري خلف الشعاب المرجانية تحتوي على صندوق مخططات نادر.',
          accessGuide: 'Dive at low tide near the rusted buoy and interact with the hatch wheel.',
          unlockStepsAr: 'اغطس عند الجزر قرب العوامة الصدئة وتفاعل مع صمام الفتحة.',
          imageUrl: './assets/items/item_secret_bunker.jpg',
          verified: true,
        },
      ],
      treasures: [
        {
          title: 'Sunken Cartel Gold Chest',
          titleAr: 'صندوق ذهب الكارتل الغارق',
          category: 'treasure',
          x: tx,
          z: tz,
          difficulty: 'medium',
          description: 'Three gold bars plus encrypted ledger inside wrecked smuggling boat.',
          descriptionAr: 'ثلاث سبائك ذهبية وسجل مشفر داخل قارب تهريب غارق.',
          accessGuide: 'Cut the padlock on the cabin hatch using bolt cutters.',
          unlockStepsAr: 'اقطع القفل الموجود على باب المقصورة باستخدام قاطع الحديد.',
          imageUrl: './assets/items/item_treasure_vault.jpg',
          verified: true,
        },
      ],
    },
    null,
    2,
  );
}



