import { ExploreMapConfig, GameId, MapBackupSource, MarkerVerificationStatus } from '../types';

export const ACTIVE_GAME_STORAGE_KEY = 'multigame_active_game_v1';
export const DEFAULT_GAME_ID: GameId = 'arma_reforger';

/** Existing Arma Reforger storage prefix — never modified or overwritten by multi-game additions. */
export const ARMA_STORAGE_PREFIX = 'arma_reforger_fcs_';

function sanitizeSlug(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return cleaned.length > 0 ? cleaned.slice(0, 40) : 'default';
}

/**
 * Generates an isolated LocalStorage key scoped strictly to (gameId, mapId, feature).
 * Guarantees future games and maps can never collide with Arma Reforger keys (`arma_reforger_fcs_*`)
 * or with one another.
 */
export function getScopedStorageKey(gameId: string, mapId: string, featureKey: string): string {
  const safeGame = sanitizeSlug(gameId);
  const safeMap = sanitizeSlug(mapId);
  const safeFeature = sanitizeSlug(featureKey);
  return `game_${safeGame}_map_${safeMap}_${safeFeature}_v1`;
}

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

export function loadActiveGameId(validGameIds: readonly string[]): GameId {
  try {
    const storage = getStorage();
    if (!storage) return DEFAULT_GAME_ID;
    const stored = storage.getItem(ACTIVE_GAME_STORAGE_KEY);
    if (stored && validGameIds.includes(stored)) {
      return stored as GameId;
    }
  } catch {
    // ignore storage read errors
  }
  return DEFAULT_GAME_ID;
}

export function saveActiveGameId(gameId: GameId): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.setItem(ACTIVE_GAME_STORAGE_KEY, gameId);
  } catch {
    // ignore storage write errors
  }
}

export function loadScopedJson<T>(gameId: string, mapId: string, featureKey: string, fallback: T): T {
  try {
    const storage = getStorage();
    if (!storage) return fallback;
    const raw = storage.getItem(getScopedStorageKey(gameId, mapId, featureKey));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveScopedJson<T>(gameId: string, mapId: string, featureKey: string, value: T): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    storage.setItem(getScopedStorageKey(gameId, mapId, featureKey), JSON.stringify(value));
  } catch {
    // ignore storage write errors
  }
}

/**
 * Computes community trust status from player confirmation and false-report counts.
 * - Verified: >= 5 confirm votes AND >= 70% acceptance ratio.
 * - Disputed: >= 2 reject votes and rejects >= confirms (before reaching auto-delete threshold).
 * - Pending: initial state ("قيد التحقق").
 */
export function getMarkerVerificationStatus(
  confirmCount: number,
  rejectCount: number,
): MarkerVerificationStatus {
  const confirms = Number.isFinite(confirmCount) ? Math.max(0, confirmCount) : 0;
  const rejects = Number.isFinite(rejectCount) ? Math.max(0, rejectCount) : 0;
  const total = confirms + rejects;

  if (confirms >= 5 && total > 0 && confirms * 10 >= total * 7) {
    return 'verified';
  }
  if (rejects >= 2 && rejects >= confirms) {
    return 'disputed';
  }
  return 'pending';
}

/**
 * Returns true when a marker reaches >= 3 false votes with a net score <= -3
 * (confirmCount - rejectCount <= -3), triggering automatic removal.
 */
export function shouldAutoDeleteMarker(
  confirmCount: number,
  rejectCount: number,
  pinned?: boolean,
): boolean {
  if (pinned) return false;
  const confirms = Number.isFinite(confirmCount) ? Math.max(0, confirmCount) : 0;
  const rejects = Number.isFinite(rejectCount) ? Math.max(0, rejectCount) : 0;
  return rejects >= 3 && confirms - rejects <= -3;
}

/**
 * Loads the player's locally marked "Found" marker IDs strictly scoped to (gameId, mapId).
 * Strictly isolated from `arma_reforger` (`tactical_fcs`).
 */
export function loadFoundMarkerIds(gameId: string, mapId: string): string[] {
  if (!gameId || gameId === 'arma_reforger' || !mapId) return [];
  const raw = loadScopedJson<unknown>(gameId, mapId, 'found_markers', []);
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)),
  ).slice(0, 500);
}

/**
 * Toggles a marker ID inside the player's local "Found" tracker for (gameId, mapId).
 */
export function toggleFoundMarkerId(
  gameId: string,
  mapId: string,
  markerId: string,
): { foundIds: string[]; isFound: boolean } {
  if (!gameId || gameId === 'arma_reforger' || !mapId || !markerId) {
    return { foundIds: [], isFound: false };
  }
  const current = loadFoundMarkerIds(gameId, mapId);
  const exists = current.includes(markerId);
  const next = exists
    ? current.filter((id) => id !== markerId)
    : [markerId, ...current].slice(0, 500);
  saveScopedJson(gameId, mapId, 'found_markers', next);
  return { foundIds: next, isFound: !exists };
}

/**
 * Normalizes game identifiers so aliases like `gta-6`, `GTA6`, `gta_6`
 * unify deterministically into canonical `gta6` while preserving `arma_reforger` isolation.
 */
export function normalizeGameSlug(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!cleaned) return 'default';
  if (
    cleaned === 'arma_reforger' ||
    cleaned === 'arma-reforger' ||
    cleaned === 'armareforger'
  ) {
    return 'arma_reforger';
  }
  if (
    cleaned === 'gta6' ||
    cleaned === 'gta-6' ||
    cleaned === 'gta_6' ||
    cleaned === 'grand_theft_auto_6' ||
    cleaned === 'grand-theft-auto-6' ||
    cleaned === 'grand_theft_auto_vi'
  ) {
    return 'gta6';
  }
  return cleaned.slice(0, 40);
}

const GENERIC_PLACEHOLDER_MAP_ASSETS = new Set([
  './assets/maps/urban_grid.jpg',
  'assets/maps/urban_grid.jpg',
  './assets/maps/medieval_continent.jpg',
  'assets/maps/medieval_continent.jpg',
]);

function isGenericPlaceholderAsset(url: string | undefined): boolean {
  const clean = (url || '').trim().replace(/^\/+/, '').replace(/^\.\//, '');
  return !clean || GENERIC_PLACEHOLDER_MAP_ASSETS.has(clean) || GENERIC_PLACEHOLDER_MAP_ASSETS.has(`./${clean}`);
}

function mergeUniqueBackupSources(
  primaryList?: MapBackupSource[],
  secondaryList?: MapBackupSource[],
): MapBackupSource[] {
  const seen = new Set<string>();
  const out: MapBackupSource[] = [];
  for (const item of [...(primaryList || []), ...(secondaryList || [])]) {
    if (!item || typeof item.sourceUrl !== 'string') continue;
    const url = item.sourceUrl.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ ...item, sourceUrl: url });
  }
  return out.slice(0, 8);
}

/**
 * Collapses duplicate/legacy GTA 6 map entries (`gta-6`, `GTA6`, `gta6_world`, `world`, `leonida`)
 * into the single canonical `gta6` / `leonida` ("Leonida" / "ليونيدا") map.
 */
export function canonicalizeMapForGame(map: ExploreMapConfig): ExploreMapConfig {
  const gameId = normalizeGameSlug(map.gameId || '');
  if (gameId !== 'gta6') {
    return {
      ...map,
      gameId,
      mapId: String(map.mapId || 'world').trim().slice(0, 40) || 'world',
    };
  }

  const rawMapId = String(map.mapId || '').toLowerCase().trim();
  const rawNames = `${map.name || ''} ${map.nameAr || ''}`.toLowerCase();
  const isLeonidaOrLegacyGta6 =
    rawMapId === 'leonida' ||
    rawMapId === 'gta6' ||
    rawMapId === 'gta-6' ||
    rawMapId === 'gta_6' ||
    rawMapId === 'world' ||
    rawMapId === 'default' ||
    rawMapId === 'gta6_world' ||
    rawMapId === 'gta6_leonida' ||
    rawMapId.startsWith('gta6_') ||
    rawMapId.startsWith('gta-6') ||
    rawNames.includes('leonida') ||
    rawNames.includes('ليونيدا') ||
    rawNames.includes('gta 6') ||
    rawNames.includes('gta6') ||
    rawNames.includes('gta-6');

  if (!isLeonidaOrLegacyGta6) {
    return {
      ...map,
      gameId: 'gta6',
    };
  }

  const dataFiles = Array.from(
    new Set(
      [
        './data/maps/gta6_leonida.json',
        ...(map.dataFile ? [map.dataFile] : []),
        ...(Array.isArray(map.dataFiles) ? map.dataFiles : []),
      ].filter((x) => typeof x === 'string' && x.trim().length > 0),
    ),
  ).slice(0, 8);

  return {
    ...map,
    gameId: 'gta6',
    mapId: 'leonida',
    name: 'Leonida',
    nameAr: 'ليونيدا',
    dataFile: './data/maps/gta6_leonida.json',
    dataFiles,
  };
}

/**
 * Merges exploration maps for one or more games without creating duplicates for the same game
 * (collapsing normalized `gameId:mapId` collisions and same-game duplicate map names).
 */
export function mergeGameMapsWithoutDuplicates(
  existingMaps: ExploreMapConfig[],
  incomingMaps: ExploreMapConfig[],
): ExploreMapConfig[] {
  const result: ExploreMapConfig[] = [];

  const absorb = (rawMap: ExploreMapConfig) => {
    const candidate = canonicalizeMapForGame(rawMap);
    const candName = (candidate.name || '').trim().toLowerCase();
    const existingIdx = result.findIndex((existing) => {
      if (existing.gameId !== candidate.gameId) return false;
      if (existing.mapId.toLowerCase() === candidate.mapId.toLowerCase()) return true;
      const exName = (existing.name || '').trim().toLowerCase();
      return Boolean(candName && exName && candName === exName);
    });

    if (existingIdx < 0) {
      result.push(candidate);
      return;
    }

    const prev = result[existingIdx];
    const prevUrl = prev.sourceUrl || prev.imageUrl;
    const candUrl = candidate.sourceUrl || candidate.imageUrl;
    const preferPrevSource =
      !isGenericPlaceholderAsset(prevUrl) &&
      isGenericPlaceholderAsset(candUrl);

    const primaryUrl = preferPrevSource
      ? prevUrl
      : candUrl || prevUrl;
    const secondaryUrl = preferPrevSource ? candUrl : prevUrl;

    const mergedBackups = mergeUniqueBackupSources(
      prev.backupSources,
      [
        ...(candidate.backupSources || []),
        ...(secondaryUrl &&
        secondaryUrl !== primaryUrl &&
        !isGenericPlaceholderAsset(secondaryUrl)
          ? [{ sourceType: 'image_url' as const, sourceUrl: secondaryUrl, label: candidate.name || 'Mirror' }]
          : []),
      ],
    );
    const mergedDataFiles = Array.from(
      new Set([
        ...(prev.dataFile ? [prev.dataFile] : []),
        ...(Array.isArray(prev.dataFiles) ? prev.dataFiles : []),
        ...(candidate.dataFile ? [candidate.dataFile] : []),
        ...(Array.isArray(candidate.dataFiles) ? candidate.dataFiles : []),
      ]),
    ).slice(0, 8);

    result[existingIdx] = {
      ...prev,
      ...candidate,
      sourceUrl: primaryUrl,
      imageUrl: primaryUrl,
      ...(mergedBackups.length > 0 ? { backupSources: mergedBackups } : {}),
      ...(mergedDataFiles.length > 0
        ? { dataFile: prev.dataFile || candidate.dataFile || mergedDataFiles[0], dataFiles: mergedDataFiles }
        : {}),
      updatedAtMs: Math.max(prev.updatedAtMs || 0, candidate.updatedAtMs || 0) || candidate.updatedAtMs || prev.updatedAtMs,
    };
  };

  existingMaps.forEach(absorb);
  incomingMaps.forEach(absorb);
  return result;
}

