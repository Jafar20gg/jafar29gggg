import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySafe3DAndTerrain,
  buildUnifiedGameMapStyleSpec,
  buildUnifiedMarkersGeoJson,
  gameRectCoordsToLngLat,
  lngLatToGameRectCoords,
  loadUnifiedMapStyleMode,
  normalizeUnifiedStyleMode,
  saveUnifiedMapStyleMode,
  UNIFIED_3_STYLE_OPTIONS,
  UNIFIED_STYLE_STORAGE_KEY,
} from './unifiedMapLibreEngine';
import {
  applyNextPhase2StyleEnhancements,
  normalizeNextGta6StyleMode,
} from './gta6MapLibreService';

function setupMemoryStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
  Object.defineProperty(window, 'localStorage', { value: mockStorage, configurable: true });
  return store;
}

describe('Phase 2 Unified MapLibre Engine (next profile only)', () => {
  beforeEach(() => {
    setupMemoryStorage();
  });

  it('provides exactly 3 unified styles and normalizes legacy style IDs cleanly', () => {
    expect(UNIFIED_3_STYLE_OPTIONS.map((o) => o.id)).toEqual(['normal', 'night', 'satellite']);
    expect(UNIFIED_3_STYLE_OPTIONS.map((o) => o.ar)).toEqual([
      'عادي',
      'ليلي تكتيكي',
      'قمر صناعي 3D',
    ]);

    expect(normalizeUnifiedStyleMode('terrain')).toBe('satellite');
    expect(normalizeUnifiedStyleMode('day')).toBe('normal');
    expect(normalizeUnifiedStyleMode('night')).toBe('night');
    expect(normalizeNextGta6StyleMode('terrain')).toBe('satellite');
    expect(normalizeNextGta6StyleMode('normal')).toBe('normal');

    expect(loadUnifiedMapStyleMode()).toBe('night');
    saveUnifiedMapStyleMode('satellite');
    expect(localStorage.getItem(UNIFIED_STYLE_STORAGE_KEY)).toBe('satellite');
    expect(loadUnifiedMapStyleMode()).toBe('satellite');
    saveUnifiedMapStyleMode('normal');
    expect(loadUnifiedMapStyleMode()).toBe('normal');
  });

  it('guards 3D Terrain & Buildings safely via getSource/getLayer checks (Safe Fallback)', () => {
    const setTerrainMock = vi.fn();
    const setLightMock = vi.fn();
    const setLayoutMock = vi.fn();

    // Case 1: Game without DEM or 3D building layers (safe fallback, zero errors)
    const noDemRes = applySafe3DAndTerrain(
      {
        getSource: () => undefined,
        getLayer: () => undefined,
        setLayoutProperty: setLayoutMock,
        setLight: setLightMock,
        setTerrain: setTerrainMock,
        getTerrain: () => null,
      },
      {
        enable3D: true,
        demSourceId: 'terrain-dem',
        buildingsLayerId: 'buildings-3d',
        lightMode: 'satellite',
      },
    );

    expect(noDemRes.terrainApplied).toBe(false);
    expect(noDemRes.buildingsExtruded).toBe(false);
    expect(noDemRes.lightApplied).toBe(true);
    expect(setTerrainMock).not.toHaveBeenCalled();
    expect(setLightMock).toHaveBeenCalledTimes(1);

    // Case 2: Game WITH DEM source & buildings-3d layer
    const withDemRes = applySafe3DAndTerrain(
      {
        getSource: (id) => (id === 'terrain-dem' ? ({ type: 'raster-dem' } as never) : undefined),
        getLayer: (id) => (id === 'buildings-3d' ? ({ id } as never) : undefined),
        setLayoutProperty: setLayoutMock,
        setLight: setLightMock,
        setTerrain: setTerrainMock,
        getTerrain: () => null,
      },
      {
        enable3D: true,
        demSourceId: 'terrain-dem',
        buildingsLayerId: 'buildings-3d',
        lightMode: 'satellite',
      },
    );

    expect(withDemRes.terrainApplied).toBe(true);
    expect(withDemRes.buildingsExtruded).toBe(true);
    expect(setTerrainMock).toHaveBeenCalledWith({ source: 'terrain-dem', exaggeration: 1.35 });
    expect(setLayoutMock).toHaveBeenCalledWith('buildings-3d', 'visibility', 'visible');
  });

  it('enhances GTA 6 styles for Phase 2 next without mutating public/data/stable/*', () => {
    const nightRaw = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'gta6', 'style-night.json'), 'utf8'),
    ) as Record<string, unknown>;

    const enhanced = applyNextPhase2StyleEnhancements(nightRaw, 'satellite') as {
      metadata?: Record<string, unknown>;
      layers?: Array<{ id: string; type: string; minzoom?: number; layout?: Record<string, unknown> }>;
    };

    expect(enhanced.metadata?.profile).toBe('next');
    expect(enhanced.metadata?.theme).toBe('satellite');
    const interstate = enhanced.layers?.find((l) => l.id === 'routes-shields-interstate');
    const regional = enhanced.layers?.find((l) => l.id === 'routes-shields-regional');
    const buildings3d = enhanced.layers?.find((l) => l.id === 'buildings-3d');

    expect(interstate?.minzoom).toBeGreaterThanOrEqual(7.2);
    expect(regional?.minzoom).toBeGreaterThanOrEqual(8.2);
    expect(interstate?.layout?.['text-allow-overlap']).toBe(false);
    expect(interstate?.layout?.['icon-allow-overlap']).toBe(false);
    expect(buildings3d?.type).toBe('fill-extrusion');
  });

  it('converts rectangular game coordinates to Mercator LngLat and back accurately (North-up CRS.Simple)', () => {
    const northPt = gameRectCoordsToLngLat(2210, 5120, 8000, 6000);
    const southPt = gameRectCoordsToLngLat(2210, 900, 8000, 6000);

    // Higher z must sit further North (higher latitude) matching Leaflet CRS.Simple [[0,0],[H,W]]
    expect(northPt[1]).toBeGreaterThan(southPt[1]);

    const roundTrip = lngLatToGameRectCoords(northPt[0], northPt[1], 8000, 6000);
    expect(Math.abs(roundTrip.x - 2210)).toBeLessThanOrEqual(0.2);
    expect(Math.abs(roundTrip.z - 5120)).toBeLessThanOrEqual(0.2);
  });

  it('builds unified MapLibre v8 specs with clustering & 3 visual styles for non-GTA6 games', () => {
    const center = gameRectCoordsToLngLat(4000, 3000, 8000, 6000);
    const satStyle = buildUnifiedGameMapStyleSpec({
      mode: 'satellite',
      imageUrl: './assets/maps/rdr2_world.jpg',
      coordWidth: 8000,
      coordHeight: 6000,
      centerLngLat: center,
      zoom: 2.9,
      accentColor: '#fbbf24',
    });

    expect(satStyle.version).toBe(8);
    expect(satStyle.light?.anchor).toBe('map');
    const locSource = satStyle.sources.locations as { cluster?: boolean; clusterRadius?: number };
    expect(locSource.cluster).toBe(true);
    expect(locSource.clusterRadius).toBe(48);
    expect(satStyle.sources['world-raster']).toBeTruthy();

    const geo = buildUnifiedMarkersGeoJson(
      [
        {
          id: 'rdr2_test_1',
          gameId: 'rdr2',
          mapId: 'world',
          title: 'Limpany Gold',
          description: 'Gold bar',
          category: 'treasure',
          x: 3820,
          z: 3100,
          authorUid: 'next_unified_schema',
          authorName: 'World',
          confirmCount: 5,
          rejectCount: 0,
          createdAtMs: 1,
          updatedAtMs: 1,
          sourceScope: 'static',
        },
      ],
      8000,
      6000,
      { isAr: true },
    );
    expect(geo.features).toHaveLength(1);
    expect(geo.features[0].properties.isSecret).toBe(1);
  });

  it('wires UnifiedNextMapLibreWorkspace across explore games in next mode while preserving stable & Arma Reforger isolation', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src', 'App.tsx'), 'utf8');
    const unifiedSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'UnifiedNextMapLibreWorkspace.tsx'),
      'utf8',
    );

    expect(appSrc).toContain('UnifiedNextMapLibreWorkspace');
    expect(appSrc).toContain('useDataProfile');
    expect(appSrc).toContain('onFallbackToStable');
    expect(appSrc).toContain('ArmaReforgerWorkspace');

    expect(unifiedSrc).toContain('dragRotate: true');
    expect(unifiedSrc).toContain('touchPitch: true');
    expect(unifiedSrc).toContain('applySafe3DAndTerrain');
    expect(unifiedSrc).toContain('map.setStyle');
    expect(unifiedSrc).toContain("map.on('style.load'");
    expect(unifiedSrc).toContain('h-[44px] px-2.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap no-scrollbar');
    expect(unifiedSrc).toContain('unified-webgl2-fallback');
  });
});
