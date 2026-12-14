import { beforeEach, describe, expect, it } from 'vitest';
import { GAMES_REGISTRY } from '../data/games';
import { ARMA_STORAGE_PREFIX } from './gameIsolation';
import { grantStorage } from './storageConsent';
import { StorageService } from './storageService';
import {
  BOOKMARKED_SPOTS_STORAGE_KEY,
  buildGlobalSearchCatalog,
  buildLocationShareUrl,
  isSpotBookmarked,
  LAST_SESSION_STORAGE_KEY,
  loadBookmarkedSpots,
  loadCanvasViewportSnapshot,
  loadLastSessionSnapshot,
  loadMapViewportSnapshot,
  loadRecentSpots,
  RECENT_SPOTS_STORAGE_KEY,
  recordRecentSpot,
  saveCanvasViewportSnapshot,
  saveLastSessionSnapshot,
  saveMapViewportSnapshot,
  toggleBookmarkSpot,
} from './sessionResumeService';

describe('Session & Map Viewport Resume Service', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists last active workspace, game, map, tab, and focusMode for instant reopen', () => {
    expect(loadLastSessionSnapshot()).toBeNull();

    const saved = saveLastSessionSnapshot({
      mode: 'workspace',
      gameId: 'gta6',
      mapId: 'leonida',
      portalTab: 'maps',
      focusMode: true,
    });

    expect(saved).not.toBeNull();
    expect(localStorage.getItem(LAST_SESSION_STORAGE_KEY)).toBeTruthy();

    const restored = loadLastSessionSnapshot();
    expect(restored?.mode).toBe('workspace');
    expect(restored?.gameId).toBe('gta6');
    expect(restored?.mapId).toBe('open_gta6');
    expect(restored?.portalTab).toBe('maps');
    expect(restored?.focusMode).toBe(true);

    const shareUrl = buildLocationShareUrl({
      gameId: 'gta6',
      mapId: 'open_gta6',
      markerId: 'ogta6_101',
      x: 403.8,
      z: 496.1,
    });
    expect(shareUrl).toContain('game=gta6');
    expect(shareUrl).toContain('map=open_gta6');
    expect(shareUrl).toContain('marker=ogta6_101');
  });

  it('restores exact per-(gameId, mapId) Leaflet & Canvas camera state while leaving Arma FCS storage untouched', () => {
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-camera-guard',
        name: 'Everon OP',
        x: 4100,
        z: 5200,
        color: '#38bdf8',
        category: 'observation',
        createdAt: 1700000000000,
      },
    ]);

    saveMapViewportSnapshot('gta6', 'leonida', {
      centerX: 2888.45,
      centerZ: 4120.75,
      zoom: 1.5,
      selectedMarkerId: 'gta6_vice_beach_vault',
    });

    saveCanvasViewportSnapshot('rdr2', 'world', {
      zoomScale: 1.85,
      panX: -120,
      panY: 84,
      selectedCategory: 'treasure',
      activeMarkerId: 'rdr2_gold_1',
    });

    const gtaVp = loadMapViewportSnapshot('gta6', 'leonida');
    expect(gtaVp?.centerX).toBe(2888.45);
    expect(gtaVp?.centerZ).toBe(4120.75);
    expect(gtaVp?.zoom).toBe(1.5);
    expect(gtaVp?.selectedMarkerId).toBe('gta6_vice_beach_vault');

    // Arma Reforger viewport is intentionally excluded from community map viewport snapshots
    expect(loadMapViewportSnapshot('arma_reforger', 'everon')).toBeNull();

    const canvasVp = loadCanvasViewportSnapshot('rdr2', 'world');
    expect(canvasVp?.zoomScale).toBe(1.85);
    expect(canvasVp?.panX).toBe(-120);
    expect(canvasVp?.panY).toBe(84);
    expect(canvasVp?.selectedCategory).toBe('treasure');
    expect(canvasVp?.activeMarkerId).toBe('rdr2_gold_1');

    // Confirm Arma Reforger storage remains strictly isolated
    expect(StorageService.loadMarkers()).toHaveLength(1);
    expect(StorageService.loadMarkers()[0].id).toBe('arma-camera-guard');
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i) || '';
      if (k === LAST_SESSION_STORAGE_KEY) {
        expect(k.startsWith(ARMA_STORAGE_PREFIX)).toBe(false);
      }
    }
  });

  it('records recently visited spots and toggles bookmarks without duplicates', () => {
    const spotA = {
      gameId: 'gta6',
      gameName: 'GTA 6',
      gameNameAr: 'جراند ثفت أوتو 6',
      mapId: 'leonida',
      markerId: 'sec_vice_1',
      title: 'Vice Beach Vault',
      category: 'treasure',
      x: 3120,
      z: 4980,
      accentColor: '#fbbf24',
    };

    recordRecentSpot(spotA);
    recordRecentSpot(spotA);

    const recent = loadRecentSpots();
    expect(recent).toHaveLength(1);
    expect(recent[0].markerId).toBe('sec_vice_1');
    expect(localStorage.getItem(RECENT_SPOTS_STORAGE_KEY)).toBeTruthy();

    expect(isSpotBookmarked('gta6', 'leonida', 'sec_vice_1')).toBe(false);
    const added = toggleBookmarkSpot(spotA);
    expect(added.bookmarked).toBe(true);
    expect(isSpotBookmarked('gta6', 'leonida', 'sec_vice_1')).toBe(true);
    expect(loadBookmarkedSpots()).toHaveLength(1);
    expect(localStorage.getItem(BOOKMARKED_SPOTS_STORAGE_KEY)).toBeTruthy();

    const removed = toggleBookmarkSpot(spotA);
    expect(removed.bookmarked).toBe(false);
    expect(loadBookmarkedSpots()).toHaveLength(0);
  });

  it('indexes all games and secrets into unified cross-game global search catalog', () => {
    const catalog = buildGlobalSearchCatalog({
      games: GAMES_REGISTRY,
      activeGameId: 'gta6',
      activeExploreMarkers: [],
      armaSearchItems: [
        {
          id: 'arma_montignac',
          title: 'Montignac FOB',
          subtitle: 'Everon · 4800 / 7100',
          x: 4800,
          z: 7100,
          kind: 'poi',
        },
      ],
      lang: 'ar',
    });

    expect(catalog.some((e) => e.gameId === 'arma_reforger' && e.id === 'arma_montignac')).toBe(true);
    expect(catalog.some((e) => e.gameId === 'gta6' && e.kind === 'game_hub')).toBe(true);
    expect(catalog.some((e) => e.gameId === 'gta6' && e.kind === 'community_marker')).toBe(true);
    expect(catalog.some((e) => e.gameId === 'elden_ring' && e.kind === 'community_marker')).toBe(true);
  });
});
