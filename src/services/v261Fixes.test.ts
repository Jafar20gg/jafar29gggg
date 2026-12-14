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

  it('enforces v2.6.2 native MapLibre GTA 6 workspace, Night/Day & Districts toggles, CC BY 4.0 attribution, coordinate round-trip, and version bump', () => {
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
    expect(landingSrc).toContain('v2.6.2');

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
});
