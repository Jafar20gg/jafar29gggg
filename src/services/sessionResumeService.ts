import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  GameDefinition,
  LocalizedTextMap,
  PlatformLocale,
  PlatformSearchResult,
  TerrainId,
} from '../types';
import { CURATED_GAME_PORTALS } from '../data/gameCatalogGuides';
import { CATEGORY_META_BY_ID } from '../data/games';
import { getCategoryLabel, pickLocalizedText } from '../i18n/platformI18n';
import {
  canonicalizeGameId,
  canonicalizeMapId,
  loadScopedJson,
  saveScopedJson,
} from './gameIsolation';
import { loadVisitorMarkers } from './staticDataService';

export type ResumePortalTab = 'maps' | 'secrets' | 'settings' | 'news' | 'qa';

export interface LastSessionSnapshot {
  version: 1;
  mode: 'landing' | 'workspace';
  gameId: string;
  mapId: string;
  portalTab: ResumePortalTab;
  armaTerrainId?: TerrainId;
  focusMode?: boolean;
  updatedAtMs: number;
}

export interface MapViewportSnapshot {
  centerX: number;
  centerZ: number;
  zoom: number;
  selectedMarkerId?: string;
  updatedAtMs: number;
}

export interface CanvasViewportSnapshot {
  zoomScale: number;
  panX: number;
  panY: number;
  selectedCategory?: string;
  activeMarkerId?: string;
  updatedAtMs: number;
}

export interface RecentSpotEntry {
  id: string;
  gameId: string;
  gameName: string;
  gameNameAr: string;
  mapId: string;
  markerId: string;
  title: string;
  localizedTitle?: LocalizedTextMap;
  category: CommunityMarkerCategory | string;
  x: number;
  z: number;
  accentColor: string;
  visitedAtMs: number;
  bookmarked?: boolean;
}

export interface GlobalSearchEntry extends Omit<PlatformSearchResult, 'kind'> {
  kind: PlatformSearchResult['kind'] | 'game_hub';
  gameId: string;
  gameName: string;
  gameNameAr: string;
  mapId?: string;
  accentColor: string;
  targetTab?: ResumePortalTab;
  searchKeywords?: string;
}

export interface UrlSessionParams {
  gameId?: string;
  mapId?: string;
  tab?: ResumePortalTab;
  lang?: PlatformLocale;
  markerId?: string;
  x?: number;
  z?: number;
  zoom?: number;
}

export const LAST_SESSION_STORAGE_KEY = 'multigame_last_session_v1';
export const RECENT_SPOTS_STORAGE_KEY = 'atlas_recent_spots_v1';
export const BOOKMARKED_SPOTS_STORAGE_KEY = 'atlas_bookmarked_spots_v1';
export const SPOTS_UPDATED_EVENT = 'atlas:spots-updated';

const VALID_TABS: readonly ResumePortalTab[] = ['maps', 'secrets', 'settings', 'news', 'qa'];

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function getSafeSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch {
    return null;
  }
  return null;
}

function emitSpotsUpdated(): void {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent(SPOTS_UPDATED_EVENT));
    }
  } catch {
    // ignore outside browser
  }
}

export function loadLastSessionSnapshot(): LastSessionSnapshot | null {
  try {
    const raw =
      getSafeStorage()?.getItem(LAST_SESSION_STORAGE_KEY) ||
      getSafeSessionStorage()?.getItem(LAST_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastSessionSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    const mode = parsed.mode === 'workspace' ? 'workspace' : 'landing';
    const gameId = typeof parsed.gameId === 'string' && parsed.gameId.trim() ? canonicalizeGameId(parsed.gameId) : '';
    if (!gameId) return null;
    const rawMap = typeof parsed.mapId === 'string' ? parsed.mapId.trim() : '';
    const mapId = rawMap ? canonicalizeMapId(gameId, rawMap) : '';
    const portalTab = VALID_TABS.includes(parsed.portalTab as ResumePortalTab)
      ? (parsed.portalTab as ResumePortalTab)
      : 'maps';
    const armaTerrainId =
      parsed.armaTerrainId === 'arland' || parsed.armaTerrainId === 'kolguyev'
        ? parsed.armaTerrainId
        : 'everon';
    return {
      version: 1,
      mode,
      gameId,
      mapId,
      portalTab,
      armaTerrainId,
      focusMode: parsed.focusMode === true,
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveLastSessionSnapshot(
  patch: Partial<Omit<LastSessionSnapshot, 'version'>>,
): LastSessionSnapshot | null {
  try {
    const current = loadLastSessionSnapshot();
    const nextGameId = canonicalizeGameId(patch.gameId || current?.gameId || 'gta6');
    const rawMap = patch.mapId !== undefined ? patch.mapId : current?.mapId || '';
    const next: LastSessionSnapshot = {
      version: 1,
      mode: patch.mode ?? current?.mode ?? 'workspace',
      gameId: nextGameId,
      mapId: rawMap ? canonicalizeMapId(nextGameId, rawMap) : '',
      portalTab: VALID_TABS.includes(patch.portalTab as ResumePortalTab)
        ? (patch.portalTab as ResumePortalTab)
        : current?.portalTab || 'maps',
      armaTerrainId: patch.armaTerrainId ?? current?.armaTerrainId ?? 'everon',
      focusMode: patch.focusMode ?? current?.focusMode ?? false,
      updatedAtMs: Date.now(),
    };
    const serialized = JSON.stringify(next);
    getSafeStorage()?.setItem(LAST_SESSION_STORAGE_KEY, serialized);
    getSafeSessionStorage()?.setItem(LAST_SESSION_STORAGE_KEY, serialized);
    return next;
  } catch {
    return null;
  }
}

export function readUrlSessionParams(): UrlSessionParams {
  try {
    if (typeof window === 'undefined' || !window.location) return {};
    const params = new URLSearchParams(window.location.search);
    const rawLang = (params.get('lang') || '').trim().toLowerCase();
    const lang: PlatformLocale | undefined =
      rawLang === 'ar' || rawLang === 'en' || rawLang === 'fr' || rawLang === 'es' || rawLang === 'tr'
        ? rawLang
        : undefined;

    const rawGame = (params.get('game') || params.get('q') || '').trim();
    const normalizedQuery = rawGame.toLowerCase();
    const gameId = rawGame
      ? normalizedQuery.includes('arma') || normalizedQuery.includes('everon') || normalizedQuery.includes('arland')
        ? 'arma_reforger'
        : normalizedQuery.includes('leonida') || normalizedQuery.includes('gta 6') || normalizedQuery.includes('gta6')
          ? 'gta6'
          : canonicalizeGameId(rawGame)
      : undefined;

    const rawMap = (params.get('map') || '').trim();
    const mapId = rawMap && gameId ? canonicalizeMapId(gameId, rawMap) : rawMap || undefined;

    const rawTab = (params.get('tab') || '').trim().toLowerCase();
    const tab = VALID_TABS.includes(rawTab as ResumePortalTab)
      ? (rawTab as ResumePortalTab)
      : undefined;

    const xNum = Number(params.get('x'));
    const zNum = Number(params.get('z'));
    const zoomNum = Number(params.get('zoom'));
    const markerId = (params.get('marker') || '').trim() || undefined;

    return {
      gameId,
      mapId,
      tab,
      lang,
      markerId,
      x: params.has('x') && Number.isFinite(xNum) ? xNum : undefined,
      z: params.has('z') && Number.isFinite(zNum) ? zNum : undefined,
      zoom: params.has('zoom') && Number.isFinite(zoomNum) ? zoomNum : undefined,
    };
  } catch {
    return {};
  }
}

export function buildLocationShareUrl(opts: {
  gameId: string;
  mapId?: string;
  x: number;
  z: number;
  markerId?: string;
  lang?: PlatformLocale;
}): string {
  const params = new URLSearchParams();
  params.set('game', opts.gameId);
  if (opts.mapId) params.set('map', opts.mapId);
  if (Number.isFinite(opts.x)) params.set('x', String(Math.round(opts.x)));
  if (Number.isFinite(opts.z)) params.set('z', String(Math.round(opts.z)));
  if (opts.markerId) params.set('marker', opts.markerId);
  if (opts.lang) params.set('lang', opts.lang);
  const query = `?${params.toString()}`;
  try {
    if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
      return `${window.location.origin}${window.location.pathname}${query}`;
    }
  } catch {
    // ignore outside browser
  }
  return query;
}

export function syncSessionToUrl(opts: {
  inWorkspace: boolean;
  gameId?: string;
  mapId?: string;
  tab?: ResumePortalTab;
  centerX?: number;
  centerZ?: number;
  zoom?: number;
}): void {
  try {
    if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) {
      return;
    }
    const url = new URL(window.location.href);
    // Preserve password reset & owner admin entry links intact
    if (url.searchParams.get('mode') === 'resetPassword') return;

    if (!opts.inWorkspace || !opts.gameId) {
      url.searchParams.delete('game');
      url.searchParams.delete('map');
      url.searchParams.delete('tab');
      url.searchParams.delete('x');
      url.searchParams.delete('z');
      url.searchParams.delete('zoom');
    } else {
      url.searchParams.set('game', opts.gameId);
      if (opts.mapId) url.searchParams.set('map', opts.mapId);
      else url.searchParams.delete('map');

      if (opts.tab && opts.tab !== 'maps') url.searchParams.set('tab', opts.tab);
      else url.searchParams.delete('tab');

      if (typeof opts.centerX === 'number' && Number.isFinite(opts.centerX)) {
        url.searchParams.set('x', String(Math.round(opts.centerX)));
      }
      if (typeof opts.centerZ === 'number' && Number.isFinite(opts.centerZ)) {
        url.searchParams.set('z', String(Math.round(opts.centerZ)));
      }
      if (typeof opts.zoom === 'number' && Number.isFinite(opts.zoom)) {
        url.searchParams.set('zoom', opts.zoom.toFixed(2).replace(/\.?0+$/, ''));
      }
    }

    const nextRel = `${url.pathname}${url.search}${url.hash}`;
    const currentRel = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextRel !== currentRel) {
      window.history.replaceState(null, '', nextRel);
    }
  } catch {
    // ignore history errors
  }
}

/**
 * Isolated per-(gameId, mapId) viewport camera restoration.
 * Note: Never touches `arma_reforger_fcs_*` keys.
 */
export function loadMapViewportSnapshot(
  gameId: string,
  mapId: string,
): MapViewportSnapshot | null {
  if (!gameId || !mapId || gameId === 'arma_reforger') return null;
  const saved = loadScopedJson<MapViewportSnapshot | null>(gameId, mapId, 'viewport_resume', null);
  if (
    !saved ||
    typeof saved.centerX !== 'number' ||
    !Number.isFinite(saved.centerX) ||
    typeof saved.centerZ !== 'number' ||
    !Number.isFinite(saved.centerZ) ||
    typeof saved.zoom !== 'number' ||
    !Number.isFinite(saved.zoom)
  ) {
    return null;
  }
  return saved;
}

export function saveMapViewportSnapshot(
  gameId: string,
  mapId: string,
  snapshot: Omit<MapViewportSnapshot, 'updatedAtMs'>,
): void {
  if (!gameId || !mapId || gameId === 'arma_reforger') return;
  if (
    !Number.isFinite(snapshot.centerX) ||
    !Number.isFinite(snapshot.centerZ) ||
    !Number.isFinite(snapshot.zoom)
  ) {
    return;
  }
  saveScopedJson<MapViewportSnapshot>(gameId, mapId, 'viewport_resume', {
    centerX: Math.round(snapshot.centerX * 100) / 100,
    centerZ: Math.round(snapshot.centerZ * 100) / 100,
    zoom: Math.round(snapshot.zoom * 100) / 100,
    ...(snapshot.selectedMarkerId ? { selectedMarkerId: snapshot.selectedMarkerId } : {}),
    updatedAtMs: Date.now(),
  });
}

export function loadCanvasViewportSnapshot(
  gameId: string,
  mapId: string,
): CanvasViewportSnapshot | null {
  if (!gameId || gameId === 'arma_reforger') return null;
  const saved = loadScopedJson<CanvasViewportSnapshot | null>(
    gameId,
    mapId || 'main',
    'canvas_viewport_resume',
    null,
  );
  if (!saved || typeof saved.zoomScale !== 'number' || !Number.isFinite(saved.zoomScale)) {
    return null;
  }
  return saved;
}

export function saveCanvasViewportSnapshot(
  gameId: string,
  mapId: string,
  snapshot: Omit<CanvasViewportSnapshot, 'updatedAtMs'>,
): void {
  if (!gameId || gameId === 'arma_reforger') return;
  saveScopedJson<CanvasViewportSnapshot>(gameId, mapId || 'main', 'canvas_viewport_resume', {
    zoomScale: Math.max(1, Math.min(3.2, snapshot.zoomScale)),
    panX: Number.isFinite(snapshot.panX) ? Math.round(snapshot.panX) : 0,
    panY: Number.isFinite(snapshot.panY) ? Math.round(snapshot.panY) : 0,
    ...(snapshot.selectedCategory ? { selectedCategory: snapshot.selectedCategory } : {}),
    ...(snapshot.activeMarkerId ? { activeMarkerId: snapshot.activeMarkerId } : {}),
    updatedAtMs: Date.now(),
  });
}

function makeSpotKey(gameId: string, mapId: string, markerId: string): string {
  return `${canonicalizeGameId(gameId)}::${mapId || 'main'}::${markerId}`;
}

export function loadRecentSpots(): RecentSpotEntry[] {
  try {
    const raw = getSafeStorage()?.getItem(RECENT_SPOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadBookmarkedSpots(): RecentSpotEntry[] {
  try {
    const raw = getSafeStorage()?.getItem(BOOKMARKED_SPOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isSpotBookmarked(gameId: string, mapId: string, markerId: string): boolean {
  const target = makeSpotKey(gameId, mapId, markerId);
  return loadBookmarkedSpots().some((s) => makeSpotKey(s.gameId, s.mapId, s.markerId) === target);
}

export function recordRecentSpot(
  spot: Omit<RecentSpotEntry, 'id' | 'visitedAtMs'>,
): RecentSpotEntry[] {
  const key = makeSpotKey(spot.gameId, spot.mapId, spot.markerId);
  const entry: RecentSpotEntry = {
    ...spot,
    id: key,
    visitedAtMs: Date.now(),
  };
  const current = loadRecentSpots().filter(
    (s) => makeSpotKey(s.gameId, s.mapId, s.markerId) !== key,
  );
  const next = [entry, ...current].slice(0, 18);
  try {
    getSafeStorage()?.setItem(RECENT_SPOTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  emitSpotsUpdated();
  return next;
}

export function toggleBookmarkSpot(
  spot: Omit<RecentSpotEntry, 'id' | 'visitedAtMs'>,
): { bookmarked: boolean; list: RecentSpotEntry[] } {
  const key = makeSpotKey(spot.gameId, spot.mapId, spot.markerId);
  const current = loadBookmarkedSpots();
  const exists = current.some((s) => makeSpotKey(s.gameId, s.mapId, s.markerId) === key);
  const next = exists
    ? current.filter((s) => makeSpotKey(s.gameId, s.mapId, s.markerId) !== key)
    : [{ ...spot, id: key, visitedAtMs: Date.now(), bookmarked: true }, ...current].slice(0, 32);
  try {
    getSafeStorage()?.setItem(BOOKMARKED_SPOTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  emitSpotsUpdated();
  return { bookmarked: !exists, list: next };
}

export function purgeDeletedMapsFromSessionAndSpots(
  removedMapIds: string[],
  gameId?: string,
): void {
  const uniqueIds = Array.from(new Set(removedMapIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const idSet = new Set(uniqueIds);
  const canonTarget = gameId ? canonicalizeGameId(gameId) : null;
  const storage = getSafeStorage();
  const session = getSafeSessionStorage();
  let updatedSpots = false;

  if (storage) {
    try {
      const nextRecent = loadRecentSpots().filter(
        (s) =>
          s.gameId === 'arma_reforger' ||
          !(idSet.has(s.mapId) && (!canonTarget || canonicalizeGameId(s.gameId) === canonTarget)),
      );
      if (nextRecent.length !== loadRecentSpots().length) {
        storage.setItem(RECENT_SPOTS_STORAGE_KEY, JSON.stringify(nextRecent));
        updatedSpots = true;
      }
    } catch {
      // ignore storage errors
    }

    try {
      const prevBookmarks = loadBookmarkedSpots();
      const nextBookmarks = prevBookmarks.filter(
        (s) =>
          s.gameId === 'arma_reforger' ||
          !(idSet.has(s.mapId) && (!canonTarget || canonicalizeGameId(s.gameId) === canonTarget)),
      );
      if (nextBookmarks.length !== prevBookmarks.length) {
        storage.setItem(BOOKMARKED_SPOTS_STORAGE_KEY, JSON.stringify(nextBookmarks));
        updatedSpots = true;
      }
    } catch {
      // ignore storage errors
    }

    try {
      const lastRaw = storage.getItem(LAST_SESSION_STORAGE_KEY);
      if (lastRaw) {
        const parsed = JSON.parse(lastRaw) as Partial<LastSessionSnapshot>;
        if (
          parsed &&
          parsed.gameId !== 'arma_reforger' &&
          typeof parsed.mapId === 'string' &&
          idSet.has(parsed.mapId) &&
          (!canonTarget || canonicalizeGameId(String(parsed.gameId || '')) === canonTarget)
        ) {
          const updated = JSON.stringify({ ...parsed, mapId: '', updatedAtMs: Date.now() });
          storage.setItem(LAST_SESSION_STORAGE_KEY, updated);
          session?.setItem(LAST_SESSION_STORAGE_KEY, updated);
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  if (updatedSpots) {
    emitSpotsUpdated();
  }
}

export function buildGlobalSearchCatalog(params: {
  games: GameDefinition[];
  activeGameId: string;
  activeExploreMarkers: CommunityMarkerRecord[];
  armaSearchItems: PlatformSearchResult[];
  extraExploreEntries?: GlobalSearchEntry[];
  lang: PlatformLocale;
}): GlobalSearchEntry[] {
  const {
    games,
    activeGameId,
    activeExploreMarkers,
    armaSearchItems,
    extraExploreEntries,
    lang,
  } = params;
  const entries: GlobalSearchEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (e: GlobalSearchEntry) => {
    const key = `${e.gameId}::${e.kind}::${e.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(e);
  };

  // 1. Active Arma POIs when available
  const armaGame = games.find((g) => g.id === 'arma_reforger');
  for (const item of armaSearchItems) {
    pushEntry({
      ...item,
      gameId: 'arma_reforger',
      gameName: armaGame?.name || 'Arma Reforger',
      gameNameAr: armaGame?.nameAr || 'أرما ريفورجر',
      accentColor: armaGame?.accentColor || '#38bdf8',
      targetTab: 'maps',
      searchKeywords: `${item.title} ${item.subtitle} arma reforger`.toLowerCase(),
    });
  }

  // 2. Active game markers right away
  const activeGame = games.find((g) => g.id === activeGameId);
  if (activeGame && activeGame.mode !== 'tactical_fcs') {
    for (const m of activeExploreMarkers) {
      const catLabel = getCategoryLabel(m.category, lang);
      const kw = [
        m.title,
        m.localizedTitle?.en,
        m.localizedTitle?.ar,
        m.description,
        m.localizedDescription?.en,
        m.localizedDescription?.ar,
        m.accessGuide,
        activeGame.name,
        activeGame.nameAr,
        activeGame.shortName,
        catLabel,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      pushEntry({
        id: m.id,
        gameId: activeGame.id,
        gameName: activeGame.name,
        gameNameAr: activeGame.nameAr,
        mapId: m.mapId,
        title: pickLocalizedText(m.localizedTitle as LocalizedTextMap | undefined, lang, m.title),
        subtitle: `${lang === 'ar' ? activeGame.nameAr : activeGame.name} · ${catLabel}`,
        x: m.x,
        z: m.z,
        kind: 'community_marker',
        category: m.category,
        accentColor: activeGame.accentColor || '#fbbf24',
        targetTab: 'maps',
        searchKeywords: kw,
      });
    }
  }

  // 2b. Active profile (next) indexed GeoJSON markers across all exploration games
  if (extraExploreEntries && extraExploreEntries.length > 0) {
    for (const entry of extraExploreEntries) {
      if (entry.gameId === 'arma_reforger') continue;
      pushEntry(entry);
    }
  }

  // 3. All games + their curated secrets + visitor markers across the entire platform
  for (const g of games) {
    const accent = g.accentColor || (g.mode === 'tactical_fcs' ? '#38bdf8' : '#fbbf24');
    const primaryMapId = g.maps?.[0]?.mapId || 'main';
    pushEntry({
      id: `game_${g.id}`,
      gameId: g.id,
      gameName: g.name,
      gameNameAr: g.nameAr,
      mapId: primaryMapId,
      title: lang === 'ar' ? g.nameAr : g.name,
      subtitle: `${g.shortName} · ${lang === 'ar' ? 'خريطة تفاعلية' : 'Interactive Atlas'}`,
      x: g.maps?.[0]?.coordWidth ? Math.round(g.maps[0].coordWidth / 2) : 500,
      z: g.maps?.[0]?.coordHeight ? Math.round(g.maps[0].coordHeight / 2) : 500,
      kind: 'game_hub',
      accentColor: accent,
      targetTab: 'maps',
      searchKeywords: `${g.id} ${g.name} ${g.nameAr} ${g.shortName} ${g.badgeText || ''} ${g.description} ${g.descriptionAr}`.toLowerCase(),
    });

    if (g.mode === 'tactical_fcs') continue;

    const bundleSecrets = g.secrets?.length ? g.secrets : CURATED_GAME_PORTALS[g.id]?.secrets || [];
    for (const s of bundleSecrets) {
      const catColor = CATEGORY_META_BY_ID[s.category]?.color || accent;
      const kw = [
        s.title,
        s.titleAr,
        s.description,
        s.descriptionAr,
        s.unlockSteps,
        s.unlockStepsAr,
        g.name,
        g.nameAr,
        g.shortName,
        s.category,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      pushEntry({
        id: s.id,
        gameId: g.id,
        gameName: g.name,
        gameNameAr: g.nameAr,
        mapId: s.mapId || primaryMapId,
        title: lang === 'ar' ? s.titleAr || s.title : s.title || s.titleAr,
        subtitle: `${lang === 'ar' ? g.nameAr : g.name} · ${getCategoryLabel(s.category, lang)}`,
        x: s.x,
        z: s.z,
        kind: 'community_marker',
        category: s.category,
        accentColor: catColor,
        targetTab: 'maps',
        searchKeywords: kw,
      });
    }

    for (const mapCfg of g.maps || []) {
      const localList = loadVisitorMarkers(g.id, mapCfg.mapId);
      for (const vm of localList) {
        const kw = [
          vm.title,
          vm.localizedTitle?.en,
          vm.localizedTitle?.ar,
          vm.description,
          vm.localizedDescription?.en,
          vm.localizedDescription?.ar,
          vm.accessGuide,
          g.name,
          g.nameAr,
          mapCfg.name,
          mapCfg.nameAr,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        pushEntry({
          id: vm.id,
          gameId: g.id,
          gameName: g.name,
          gameNameAr: g.nameAr,
          mapId: vm.mapId || mapCfg.mapId,
          title: pickLocalizedText(vm.localizedTitle as LocalizedTextMap | undefined, lang, vm.title),
          subtitle: `${lang === 'ar' ? g.nameAr : g.name} · ${getCategoryLabel(vm.category, lang)}`,
          x: vm.x,
          z: vm.z,
          kind: 'community_marker',
          category: vm.category,
          accentColor: accent,
          targetTab: 'maps',
          searchKeywords: kw,
        });
      }
    }
  }

  return entries;
}
