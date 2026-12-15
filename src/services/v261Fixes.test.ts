import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isFirestoreCloudEnabled } from '../firebase';
import { GAMES_REGISTRY } from '../data/games';
import { canonicalizeMapId } from './gameIsolation';
import {
  fetchOpenGta6LiveBundle,
  normalizeOpenGta6Bundle,
  OPEN_GTA6_CACHE_KEY,
  queryOpenGta6SearchEntries,
} from './openGta6MapService';
import { buildGlobalSearchCatalog } from './sessionResumeService';
import { GameDefinition, GameNewsItem } from '../types';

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

describe('v2.6.1 Audit Fixes & Open GTA 6 Integration', () => {
  beforeEach(() => {
    setupMemoryStorage();
  });

  it('guards Firestore cloud mode off when no Firestore database is provisioned', () => {
    expect(isFirestoreCloudEnabled()).toBe(false);
  });

  it('completes Arabic game names for all 5 audited titles in both registry and games.json', () => {
    const targetIds = ['gta6', 'rdr2', 'elden_ring', 'witcher3', 'zelda_totk'];
    const publicJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'games.json'), 'utf8'),
    ) as { games: GameDefinition[] };

    for (const id of targetIds) {
      const regGame = GAMES_REGISTRY.find((g) => g.id === id);
      const jsonGame = publicJson.games.find((g) => g.id === id);
      expect(regGame?.nameAr?.trim()).toBeTruthy();
      expect(regGame?.nameAr?.trim()).not.toBe(regGame?.name.trim());
      expect(jsonGame?.nameAr?.trim()).toBeTruthy();
      expect(jsonGame?.nameAr?.trim()).not.toBe(jsonGame?.name.trim());
    }
  });

  it('routes all GTA 6 map aliases to open_gta6 (100% external) while keeping Arma Reforger strictly isolated', () => {
    expect(canonicalizeMapId('gta6', 'open_gta6')).toBe('open_gta6');
    expect(canonicalizeMapId('gta6', 'leonida')).toBe('open_gta6');
    expect(canonicalizeMapId('arma_reforger', 'everon')).toBe('everon');
    expect(canonicalizeMapId('arma_reforger', 'arland')).toBe('arland');
    expect(canonicalizeMapId('arma_reforger', 'kolguyev')).toBe('kolguyev');
  });

  it('parses Open GTA 6 CORS feeds, extracts secrets, caches compact bundle, and serves search entries', async () => {
    const categories = {
      groups: ['Secrets & Collectibles', 'Services'],
      kinds: [
        { key: 'secret', name: 'Hidden Secret', group: 'Secrets & Collectibles' },
        { key: 'safehouse', name: 'Safehouse', group: 'Services' },
      ],
    };
    const districts = [
      { name: 'Vice City', x: 520, y: 480 },
      { name: 'Leonida Keys', x: 310, y: 840 },
    ];
    const locations = [
      {
        id: '101',
        kind: 'secret',
        name: 'Ocean View Subterranean Vault',
        description: 'Hidden cartel stash under Ocean View boardwalk.',
        area: 'Vice City',
        region: 'Vice-Dale',
        x: 521.5,
        y: 482.2,
        screenshot: 'images/vault.jpg',
      },
      {
        id: '101', // duplicate id should be deduped
        kind: 'secret',
        name: 'Duplicate Vault',
        x: 521.5,
        y: 482.2,
      },
      {
        id: '102',
        kind: 'safehouse',
        name: 'Keys Waterfront Marina',
        description: 'Dockside escape safehouse.',
        area: 'Leonida Keys',
        region: 'Keys',
        x: 312,
        y: 841,
      },
    ];

    const built = normalizeOpenGta6Bundle({ categories, districts, locations });
    expect(built.totalLocations).toBe(2);
    expect(built.secretsCount).toBe(1);
    expect(built.secretGuides).toHaveLength(1);
    expect(built.secretGuides[0].mapId).toBe('open_gta6');
    expect(built.districtsCount).toBe(2);

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('categories.json')) {
        return new Response(JSON.stringify(categories), { status: 200 });
      }
      if (url.includes('districts.json')) {
        return new Response(JSON.stringify(districts), { status: 200 });
      }
      if (url.includes('locations.json')) {
        return new Response(JSON.stringify(locations), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const fetched = await fetchOpenGta6LiveBundle({ forceRefresh: true });
      expect(fetched?.totalLocations).toBe(2);
      expect(localStorage.getItem(OPEN_GTA6_CACHE_KEY)).toBeTruthy();

      const results = queryOpenGta6SearchEntries('Ocean View', 'ar', fetched);
      expect(results).toHaveLength(1);
      expect(results[0].kind).toBe('community_marker');
      expect(results[0].mapId).toBe('open_gta6');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('supports bilingual searchKeywords so English queries like Saint Denis match in Arabic mode', () => {
    const entries = buildGlobalSearchCatalog({
      games: GAMES_REGISTRY,
      activeGameId: 'rdr2',
      activeExploreMarkers: [],
      armaSearchItems: [],
      lang: 'ar',
    });
    const matches = entries.filter(
      (e) =>
        e.title.toLowerCase().includes('saint denis') ||
        Boolean(e.searchKeywords?.includes('saint denis')),
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches.some((m) => m.gameId === 'rdr2')).toBe(true);
  });

  it('ensures public/data/news.json has distinct summaries (never identical to title)', () => {
    const newsFile = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'news.json'), 'utf8'),
    ) as { items: GameNewsItem[] };

    expect(newsFile.items.length).toBeGreaterThan(5);
    for (const item of newsFile.items) {
      expect(item.summary.en.trim()).not.toBe(item.title.en.trim());
      expect(item.summary.ar.trim()).not.toBe(item.title.ar.trim());
    }
  });

  it('uses Cairo Arabic font stack in Arma TacticalMap & CompassRose and strips owner gate leaks', () => {
    const compassSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'CompassRose.tsx'),
      'utf8',
    );
    const tacticalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'TacticalMap.tsx'),
      'utf8',
    );
    const adminSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'PlatformAdminModal.tsx'),
      'utf8',
    );

    expect(compassSrc).toContain("'Cairo'");
    expect(tacticalSrc).toContain("'Cairo'");
    expect(tacticalSrc).toContain('document.fonts');

    expect(adminSrc).not.toContain('adminEmailInput');
    expect(adminSrc).not.toContain('signInAdminWithEmail');
    expect(adminSrc).not.toContain('#owner-gate-99');
    expect(adminSrc).not.toContain('#owner-panel-99');
  });

  it('enforces v2.6.3 native MapLibre GTA 6 workspace, Night/Day & Districts toggles, CC BY 4.0 attribution, coordinate round-trip, and version bump', () => {
    const mapLibreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'OpenGta6MapLibreWorkspace.tsx'),
      'utf8',
    );
    const appSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'App.tsx'),
      'utf8',
    );
    const landingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'LandingPage.tsx'),
      'utf8',
    );
    const portalTabsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'GamePortalTabs.tsx'),
      'utf8',
    );
    const gta6DataDir = path.resolve(process.cwd(), 'public', 'data', 'gta6');

    expect(mapLibreSrc).toContain("from 'maplibre-gl'");
    expect(mapLibreSrc).toContain("import 'maplibre-gl/dist/maplibre-gl.css'");
    expect(mapLibreSrc).not.toContain('<iframe');
    expect(mapLibreSrc).toContain('Open GTA 6 Map · CC BY 4.0');
    expect(mapLibreSrc).toContain('نسخ رابط الموقع بالإحداثيات');
    expect(mapLibreSrc).toContain('flyTo');
    expect(appSrc).toContain('<OpenGta6MapLibreWorkspace');
    expect(portalTabsSrc).toContain('نسخ رابط الموقع');
    expect(landingSrc).toContain('v2.7.0');

    // Legacy Leonida assets must stay deleted
    expect(fs.existsSync(path.resolve(process.cwd(), 'public', 'assets', 'leonida_map_web.jpg'))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), 'public', 'data', 'maps', 'gta6_leonida.json'))).toBe(false);

    // All required local Open GTA 6 datasets & styles exist
    for (const fileName of [
      'style-night.json',
      'style-day.json',
      'land.json',
      'surface.json',
      'roads.json',
      'rails.json',
      'routes.json',
      'districts.json',
      'locations.json',
      'places.json',
      'categories.json',
    ]) {
      expect(fs.existsSync(path.join(gta6DataDir, fileName))).toBe(true);
    }

    const nightStyle = JSON.parse(
      fs.readFileSync(path.join(gta6DataDir, 'style-night.json'), 'utf8'),
    ) as {
      version: number;
      zoom: number;
      metadata?: { initialView?: { zoom: number; x: number; y: number } };
      layers: unknown[];
    };
    expect(nightStyle.version).toBe(8);
    expect(nightStyle.layers.length).toBeGreaterThan(5);
    expect(nightStyle.metadata?.initialView).toEqual({
      zoom: -0.39,
      x: 403.8,
      y: 496.1,
    });
  });

  it('round-trips Open GTA 6 coordinates through MapLibre WGS84 projection and probes SEO online state with GET fallback', async () => {
    const {
      gameCoordsToLngLat,
      lngLatToGameCoords,
      OPEN_GTA6_INITIAL_VIEW,
    } = await import('./gta6MapLibreService');
    const { runAutonomousSiteProbe, clearProbeCache } = await import('./siteProbeService');

    const [lng, lat] = gameCoordsToLngLat(
      OPEN_GTA6_INITIAL_VIEW.x,
      OPEN_GTA6_INITIAL_VIEW.y,
    );
    const back = lngLatToGameCoords(lng, lat);
    expect(Math.abs(back.x - OPEN_GTA6_INITIAL_VIEW.x)).toBeLessThan(0.05);
    expect(Math.abs(back.y - OPEN_GTA6_INITIAL_VIEW.y)).toBeLessThan(0.05);

    clearProbeCache();
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 405 });
      }
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    try {
      const report = await runAutonomousSiteProbe({
        games: GAMES_REGISTRY.filter((g) => g.id === 'arma_reforger'),
        forceRefresh: true,
      });
      expect(report.homepageAudit?.online).toBe(true);
      expect(report.homepageAudit?.robotsTxtOk).toBe(true);
      expect(report.homepageAudit?.sitemapXmlOk).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      clearProbeCache();
    }
  });

  it('supports v2.6.3 GTA 6 WebGL2 fallback, MapLibre clustering, district filtering, local found progress tracking, and Arma silent auto-save', async () => {
    const {
      detectWebGL2Support,
      resolvePinDistrict,
      buildLocationsGeoJson,
      loadGta6FoundPinIds,
      toggleGta6FoundPinId,
      loadGta6HideFound,
      saveGta6HideFound,
      GTA6_FOUND_PINS_STORAGE_KEY,
      GTA6_HIDE_FOUND_STORAGE_KEY,
    } = await import('./gta6MapLibreService');
    const { StorageService } = await import('./storageService');
    const { getStorageConsent, isStorageAllowed } = await import('./storageConsent');

    // 1. WebGL2 detection handles unsupported environments cleanly
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        return { getContext: () => null } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    }) as typeof document.createElement);
    expect(detectWebGL2Support()).toBe(false);
    vi.restoreAllMocks();

    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      if (tagName === 'canvas') {
        return { getContext: (type: string) => (type === 'webgl2' ? {} : null) } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    }) as typeof document.createElement);
    expect(detectWebGL2Support()).toBe(true);
    vi.restoreAllMocks();

    // 2. District resolution & GeoJSON filtering (activeDistrict + hideFound)
    const districtsJson = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'gta6', 'districts.json'), 'utf8'),
    ) as Array<{ name: string; rings: number[][][]; center?: [number, number] }>;
    const viceCity = districtsJson.find((d) => d.name === 'Vice City');
    const viceBeach = districtsJson.find((d) => d.name === 'Vice Beach');
    expect(viceCity?.rings?.length).toBeGreaterThan(0);
    expect(viceBeach?.rings?.length).toBeGreaterThan(0);

    const parsedDistricts = districtsJson.map((d) => ({
      name: d.name,
      x: d.center?.[0] ?? d.rings[0][0][0],
      y: d.center?.[1] ?? d.rings[0][0][1],
      rings: d.rings,
    }));

    expect(
      resolvePinDistrict(500, 500, 'Washington Beach, Vice Beach', 'vice', parsedDistricts),
    ).toBe('Vice Beach');
    expect(
      resolvePinDistrict(100, 500, '', 'gellhorn', parsedDistricts),
    ).toBe('Port Gellhorn');

    // 3. Isolated localStorage persistence for GTA 6 found pins & hide-found toggle
    expect(loadGta6FoundPinIds()).toEqual([]);
    const updatedFound = toggleGta6FoundPinId('secret-1');
    expect(updatedFound).toEqual(['secret-1']);
    expect(localStorage.getItem(GTA6_FOUND_PINS_STORAGE_KEY)).toContain('secret-1');

    saveGta6HideFound(true);
    expect(loadGta6HideFound()).toBe(true);
    expect(localStorage.getItem(GTA6_HIDE_FOUND_STORAGE_KEY)).toBe('1');

    const samplePins = [
      {
        id: 'secret-1',
        title: 'Vice Beach Secret',
        kind: 'easteregg',
        kindName: 'Easter Egg',
        group: 'Secrets and easter eggs',
        communityCategory: 'secret' as const,
        district: 'Vice Beach',
        area: 'Vice Beach',
        region: 'vice',
        description: 'Hidden spot',
        accessGuide: 'Boardwalk',
        screenshot: '',
        color: '#b5e48c',
        icon: '🥚',
        x: 600,
        y: 500,
        isSecret: 1 as const,
        isCommunity: 0 as const,
        authorName: 'Open GTA 6 Map',
        confirmCount: 1,
        rejectCount: 0,
      },
      {
        id: 'secret-2',
        title: 'Vice City Secret',
        kind: 'easteregg',
        kindName: 'Easter Egg',
        group: 'Secrets and easter eggs',
        communityCategory: 'secret' as const,
        district: 'Vice City',
        area: 'Vice City',
        region: 'vice',
        description: 'Another spot',
        accessGuide: 'Downtown',
        screenshot: '',
        color: '#b5e48c',
        icon: '🥚',
        x: 520,
        y: 480,
        isSecret: 1 as const,
        isCommunity: 0 as const,
        authorName: 'Open GTA 6 Map',
        confirmCount: 1,
        rejectCount: 0,
      },
    ];

    const filteredGeo = buildLocationsGeoJson(samplePins, {
      activeDistrict: 'Vice Beach',
      hideFound: false,
      foundPinIds: new Set(updatedFound),
    });
    expect(filteredGeo.features).toHaveLength(1);
    expect(filteredGeo.features[0].properties.id).toBe('secret-1');

    const hiddenGeo = buildLocationsGeoJson(samplePins, {
      activeDistrict: 'all',
      hideFound: true,
      foundPinIds: new Set(updatedFound),
    });
    expect(hiddenGeo.features).toHaveLength(1);
    expect(hiddenGeo.features[0].properties.id).toBe('secret-2');

    // 4. Clustering config in style-night.json & style-day.json + UI hooks
    for (const styleFile of ['style-night.json', 'style-day.json']) {
      const styleJson = JSON.parse(
        fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'gta6', styleFile), 'utf8'),
      ) as {
        sources: { locations: { cluster?: boolean; clusterMaxZoom?: number; clusterRadius?: number; clusterMinPoints?: number } };
      };
      expect(styleJson.sources.locations.cluster).toBe(true);
      expect(styleJson.sources.locations.clusterMaxZoom).toBe(8);
      expect(styleJson.sources.locations.clusterRadius).toBe(50);
      expect(styleJson.sources.locations.clusterMinPoints).toBe(2);
    }

    const mapLibreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'OpenGta6MapLibreWorkspace.tsx'),
      'utf8',
    );
    expect(mapLibreSrc).toContain('gta6-webgl2-fallback');
    expect(mapLibreSrc).toContain('easeTo');
    expect(mapLibreSrc).toContain('gta6-district-select');
    expect(mapLibreSrc).toContain('تم العثور عليه');

    // 5. Arma Reforger silent auto-save without bottom StorageConsentBanner
    const armaSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'ArmaReforgerWorkspace.tsx'),
      'utf8',
    );
    expect(armaSrc).not.toContain('StorageConsentBanner');
    expect(getStorageConsent()).toBe('granted');
    expect(isStorageAllowed()).toBe(true);

    StorageService.saveMissionState({
      terrainId: 'everon',
      activeLayer: 'topo',
      weaponId: 'm252',
      ammoId: 'm821',
      charge: 2,
      gunPos: { x: 4500, z: 5100, alt: 120 },
      targetPos: { x: 5300, z: 5900, alt: 85 },
    });
    const savedMission = StorageService.loadMissionState();
    expect(savedMission?.terrainId).toBe('everon');
    expect(savedMission?.gunPos).toEqual({ x: 4500, z: 5100, alt: 120 });
    expect(savedMission?.targetPos).toEqual({ x: 5300, z: 5900, alt: 85 });
    expect(localStorage.getItem(GTA6_FOUND_PINS_STORAGE_KEY)).toContain('secret-1');
  });

  it('supports 4-mode GTA 6 MapLibre style switcher (normal/night/terrain/satellite), 3D building extrusions, preserves camera pitch/bearing on style.load, hides shields at overview zoom, and uses single-row mobile bar', async () => {
    const {
      loadGta6MapStyleMode,
      saveGta6MapStyleMode,
      GTA6_MAP_STYLE_STORAGE_KEY,
      convertRoutesToGeoJson,
      convertDistrictLabelsToGeoJson,
      convertSurfaceToGeoJson,
      buildTerrainSatelliteStyle,
      buildSatelliteStyle,
      getLightSpecForMode,
    } = await import('./gta6MapLibreService');

    // 1. Persists 4-mode style selection in localStorage
    expect(loadGta6MapStyleMode()).toBe('night');
    saveGta6MapStyleMode('terrain');
    expect(loadGta6MapStyleMode()).toBe('terrain');
    saveGta6MapStyleMode('satellite');
    expect(loadGta6MapStyleMode()).toBe('satellite');
    expect(localStorage.getItem(GTA6_MAP_STYLE_STORAGE_KEY)).toBe('satellite');
    saveGta6MapStyleMode('normal');
    expect(loadGta6MapStyleMode()).toBe('normal');

    // 2. Validates all 4 styles with 3D buildings fill-extrusion + light + non-overlapping symbol layers
    const gta6Dir = path.resolve(process.cwd(), 'public', 'data', 'gta6');
    expect(fs.existsSync(path.join(gta6Dir, 'style-terrain.json'))).toBe(true);
    expect(fs.existsSync(path.join(gta6Dir, 'style-satellite.json'))).toBe(true);

    for (const styleFile of [
      'style-night.json',
      'style-day.json',
      'style-terrain.json',
      'style-satellite.json',
    ]) {
      const styleJson = JSON.parse(
        fs.readFileSync(path.join(gta6Dir, styleFile), 'utf8'),
      ) as {
        version: number;
        light?: { anchor?: string; intensity?: number };
        sources: Record<string, { cluster?: boolean; type?: string }>;
        layers: Array<{
          id: string;
          type: string;
          source?: string;
          minzoom?: number;
          layout?: Record<string, unknown>;
          paint?: Record<string, unknown>;
        }>;
      };
      expect(styleJson.version).toBe(8);
      expect(styleJson.light?.anchor).toBe('map');
      expect(styleJson.light?.intensity).toBeGreaterThan(0.3);
      expect(styleJson.sources.locations?.cluster).toBe(true);
      expect(styleJson.sources['district-labels']?.type).toBe('geojson');
      expect(styleJson.sources.routes?.type).toBe('geojson');

      const buildings3DLayer = styleJson.layers.find((l) => l.id === 'buildings-3d');
      expect(buildings3DLayer?.type).toBe('fill-extrusion');
      expect(buildings3DLayer?.source).toBe('surface');
      expect(buildings3DLayer?.paint?.['fill-extrusion-height']).toBeTruthy();

      const districtLabelsLayer = styleJson.layers.find((l) => l.id === 'districts-labels');
      const interstateLayer = styleJson.layers.find((l) => l.id === 'routes-shields-interstate');
      const regionalLayer = styleJson.layers.find((l) => l.id === 'routes-shields-regional');

      expect(districtLabelsLayer?.type).toBe('symbol');
      expect(districtLabelsLayer?.minzoom).toBeGreaterThanOrEqual(3);
      expect(districtLabelsLayer?.layout?.['text-allow-overlap']).toBe(false);

      expect(interstateLayer?.type).toBe('symbol');
      expect(interstateLayer?.minzoom).toBeGreaterThanOrEqual(5);
      expect(interstateLayer?.layout?.['text-allow-overlap']).toBe(false);
      expect(interstateLayer?.layout?.['icon-allow-overlap']).toBe(false);

      expect(regionalLayer?.type).toBe('symbol');
      expect(regionalLayer?.minzoom).toBeGreaterThanOrEqual(6);
      expect(regionalLayer?.layout?.['text-allow-overlap']).toBe(false);
    }

    // 3. Converts surface.json (2,634 building polygons) with graduated 3D extrusion heights
    const surfaceRaw = JSON.parse(
      fs.readFileSync(path.join(gta6Dir, 'surface.json'), 'utf8'),
    );
    const surfaceGeo = convertSurfaceToGeoJson(surfaceRaw);
    const buildingFeatures = surfaceGeo.features.filter(
      (f) => f.properties?.layer === 'building',
    );
    expect(buildingFeatures.length).toBe(2634);
    const heights = new Set(
      buildingFeatures.map((f) => Number((f.properties as { height?: number })?.height || 0)),
    );
    expect(heights.size).toBeGreaterThan(20);
    for (const f of buildingFeatures.slice(0, 50)) {
      const h = Number((f.properties as { height?: number })?.height || 0);
      expect(h).toBeGreaterThanOrEqual(1800);
      expect(h).toBeLessThanOrEqual(18000);
    }

    // 4. Converts routes, district labels, and fallback terrain/satellite styles cleanly
    const routesRaw = JSON.parse(
      fs.readFileSync(path.join(gta6Dir, 'routes.json'), 'utf8'),
    ) as Array<{ ref: string; kind: string; x: number; y: number }>;
    const routesGeo = convertRoutesToGeoJson(routesRaw);
    expect(routesGeo.type).toBe('FeatureCollection');
    expect(routesGeo.features.length).toBe(routesRaw.length);

    const districtsRaw = JSON.parse(
      fs.readFileSync(path.join(gta6Dir, 'districts.json'), 'utf8'),
    ) as Array<{ name: string; rings: number[][][]; center?: [number, number] }>;
    const districtLabelsGeo = convertDistrictLabelsToGeoJson(
      districtsRaw.map((d) => ({
        name: d.name,
        x: d.center?.[0] ?? d.rings[0][0][0],
        y: d.center?.[1] ?? d.rings[0][0][1],
        rings: d.rings,
      })),
    );
    expect(districtLabelsGeo.features.length).toBe(districtsRaw.length);

    const nightRaw = JSON.parse(
      fs.readFileSync(path.join(gta6Dir, 'style-night.json'), 'utf8'),
    );
    const builtTerrain = buildTerrainSatelliteStyle(nightRaw);
    expect(builtTerrain.name).toContain('Terrain');
    const builtSatellite = buildSatelliteStyle(nightRaw);
    expect(builtSatellite.name).toContain('Satellite');
    expect(getLightSpecForMode('satellite').intensity).toBeGreaterThan(0.5);

    // 5. Verifies 3D + 4-mode UI hooks in OpenGta6MapLibreWorkspace.tsx
    const mapLibreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'OpenGta6MapLibreWorkspace.tsx'),
      'utf8',
    );
    expect(mapLibreSrc).toContain('map.setStyle');
    expect(mapLibreSrc).toContain("map.on('style.load'");
    expect(mapLibreSrc).toContain('map.setLight(');
    expect(mapLibreSrc).toContain('dragRotate: true');
    expect(mapLibreSrc).toContain('touchPitch: true');
    expect(mapLibreSrc).toContain('gta6-3d-toggle-btn');
    expect(mapLibreSrc).toContain('gta6-layers-picker-btn');
    expect(mapLibreSrc).toContain('gta6-layers-picker-popover');
    expect(mapLibreSrc).toContain('gta6-style-card-${opt.id}');
    expect(mapLibreSrc).toContain('عادي');
    expect(mapLibreSrc).toContain('ليلي تكتيكي');
    expect(mapLibreSrc).toContain('تضاريس');
    expect(mapLibreSrc).toContain('قمر صناعي');
    expect(mapLibreSrc).toContain('gta6-search-toggle');
    expect(mapLibreSrc).toContain('gta6-search-dropdown');
    expect(mapLibreSrc).toContain('flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap no-scrollbar');
  });
});


