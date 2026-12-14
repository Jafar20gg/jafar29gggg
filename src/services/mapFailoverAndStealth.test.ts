import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ExploreMapConfig, GameDefinition } from '../types';
import { GAMES_REGISTRY } from '../data/games';
import {
  buildOrderedRuntimeMapCandidates,
  classifyMapSourceUrl,
  getDefaultSameGameMapAsset,
  isCrossGameLeakageUrl,
  isStaticGitHubPagesHost,
  probeIframeSource,
  resolveBestMapSourceWithFallback,
  sanitizeVisitorMapTitle,
} from './mapImageService';
import { resetAllCircuitBreakers } from './multiSourceService';
import { buildStaticGamesCatalogJson } from './platformCatalogService';
import { mergePackageIntoMapConfig, packageMapSourcesToBackups } from './silentMapImporter';
import { buildStaticNewsJson } from './staticDataService';
import { runFullSiteAutopilotCycle, saveAiAutopilotSettings } from './aiAutopilotService';
import { saveOwnerGitHubConfig, saveOwnerGitHubToken } from './staticDataService';

function normalizePublicAssetRelPath(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/^\.\//, '')
    .replace(/^\//, '');
}

function collectMapRefs(map: ExploreMapConfig): string[] {
  const refs: string[] = [];
  if (map.imageUrl) refs.push(map.imageUrl);
  if (map.sourceUrl) refs.push(map.sourceUrl);
  if (map.fallbackMapUrl) refs.push(map.fallbackMapUrl);
  for (const backup of map.backupSources || []) {
    if (backup?.sourceUrl) refs.push(backup.sourceUrl);
  }
  return refs;
}

describe('Map Same-Game Isolation, Heterogeneous Multi-Source Failover & Visitor Stealth', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAllCircuitBreakers();
    vi.restoreAllMocks();
  });

  it('prevents cross-game map leakage and thumbnail fallbacks across GAMES_REGISTRY, games.json, and all maps/*.json', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const gamesJsonPath = path.join(publicDir, 'data', 'games.json');
    const gamesJson = JSON.parse(fs.readFileSync(gamesJsonPath, 'utf-8')) as {
      games: GameDefinition[];
    };

    const assertNoWrongGameOrThumb = (gameId: string, map: ExploreMapConfig, sourceLabel: string) => {
      const refs = collectMapRefs(map);
      for (const ref of refs) {
        const lower = ref.toLowerCase();
        expect(lower, `${sourceLabel} must never reference item thumbnails`).not.toContain('assets/items/');
        expect(lower, `${sourceLabel} must never reference preview thumbnails`).not.toContain('assets/previews/');
        if (gameId !== 'elden_ring') {
          expect(lower, `${sourceLabel} leaked elden map`).not.toContain('elden_lands_between');
          expect(lower, `${sourceLabel} leaked shadow realm map`).not.toContain('elden_shadow_realm');
        }
        if (gameId !== 'rdr2') {
          expect(lower, `${sourceLabel} leaked rdr2 map`).not.toContain('rdr2_world');
        }
        expect(lower, `${sourceLabel} leaked deleted gta6 leonida asset`).not.toContain('leonida_map_web');
        expect(lower, `${sourceLabel} leaked deleted gta6 leonida map`).not.toContain('gta6_leonida');

        // Verify local static assets exist on disk
        if (!/^https?:\/\//i.test(ref) && !ref.includes('{z}')) {
          const diskPath = path.join(publicDir, normalizePublicAssetRelPath(ref));
          expect(fs.existsSync(diskPath), `${sourceLabel} missing static asset: ${diskPath}`).toBe(true);
        }
      }
    };

    for (const game of GAMES_REGISTRY) {
      if (game.mode === 'tactical_fcs') {
        expect(game.id).toBe('arma_reforger');
        continue;
      }
      expect(game.maps && game.maps.length > 0, `Registry game ${game.id} must have maps`).toBe(true);
      for (const map of game.maps || []) {
        assertNoWrongGameOrThumb(game.id, map, `GAMES_REGISTRY:${game.id}/${map.mapId}`);
      }
    }

    for (const game of gamesJson.games) {
      if (game.mode === 'tactical_fcs') continue;
      for (const map of game.maps || []) {
        assertNoWrongGameOrThumb(game.id, map, `games.json:${game.id}/${map.mapId}`);
        if (map.dataFile) {
          const mapJsonPath = path.join(publicDir, normalizePublicAssetRelPath(map.dataFile));
          expect(fs.existsSync(mapJsonPath), `Missing map JSON file ${mapJsonPath}`).toBe(true);
          const pkg = JSON.parse(fs.readFileSync(mapJsonPath, 'utf-8')) as {
            mapConfig?: ExploreMapConfig;
          };
          if (pkg.mapConfig) {
            assertNoWrongGameOrThumb(game.id, pkg.mapConfig, `mapJson:${map.dataFile}`);
            expect(pkg.mapConfig.sourceUrl).toBe(map.sourceUrl);
            expect(pkg.mapConfig.imageUrl).toBe(map.imageUrl);
          }
        }
      }
    }
  });

  it('auto-classifies mixed source URLs accurately and rejects blocked portals', () => {
    const xyz = classifyMapSourceUrl('https://tiles.example.org/hyrule/{z}/{x}/{y}.png');
    expect(xyz.valid).toBe(true);
    expect(xyz.sourceType).toBe('xyz_tiles');

    const img = classifyMapSourceUrl('https://cdn.example.org/maps/night_city.webp');
    expect(img.valid).toBe(true);
    expect(img.sourceType).toBe('image_url');

    const localSvg = classifyMapSourceUrl('./assets/maps/zelda_hyrule.svg');
    expect(localSvg.valid).toBe(true);
    expect(localSvg.sourceType).toBe('image_url');

    const embed = classifyMapSourceUrl('https://atlas.example.org/viewer/map.html?layer=1');
    expect(embed.valid).toBe(true);
    expect(embed.sourceType).toBe('iframe_embed');

    for (const blockedUrl of [
      'https://mapgenie.io/gta-6/maps/leonida',
      'https://map.gtadb.org/',
      'https://jeanropke.github.io/RDR2CollectorsMap/',
      'https://www.ign.com/maps/elden-ring/lands-between',
    ]) {
      const res = classifyMapSourceUrl(blockedUrl);
      expect(res.valid).toBe(false);
      expect(res.blocked).toBe(true);
    }
  });

  it('strips source domains, hostnames, and URLs from visitor-facing map titles', () => {
    expect(sanitizeVisitorMapTitle('https://cdn.example.com/maps/hyrule.jpg', 'Hyrule')).toBe('Hyrule');
    expect(sanitizeVisitorMapTitle('map.example.org', 'Night City')).toBe('Night City');
    expect(sanitizeVisitorMapTitle('www.gamerguides.com/zelda', 'Hyrule')).toBe('Hyrule');
    expect(sanitizeVisitorMapTitle('Hyrule Surface (https://cdn.example.com/map)', 'Hyrule')).toBe('Hyrule Surface');
    expect(sanitizeVisitorMapTitle('Tamriel', 'World Map')).toBe('Tamriel');
  });

  it('orders runtime failover candidates deterministically across mixed source types and fails over when primary dies', async () => {
    const mapCfg: ExploreMapConfig = {
      gameId: 'cyberpunk2077',
      mapId: 'night_city',
      name: 'Night City',
      nameAr: 'نايت سيتي',
      description: 'Night City interactive map',
      descriptionAr: 'خريطة نايت سيتي التفاعلية',
      sourceType: 'xyz_tiles',
      sourceUrl: 'https://down-cdn.example.com/nc/{z}/{x}/{y}.png',
      imageUrl: 'https://down-cdn.example.com/nc/{z}/{x}/{y}.png',
      backupSources: [
        { sourceType: 'iframe_embed', sourceUrl: 'https://mapgenie.io/cyberpunk-2077/maps/night-city' },
        { sourceType: 'xyz_tiles', sourceUrl: 'https://backup-tiles.example.com/nc/{z}/{x}/{y}.png' },
        { sourceType: 'image_url', sourceUrl: './assets/maps/cyberpunk_night_city.svg' },
      ],
      coordWidth: 8000,
      coordHeight: 8000,
    };

    const resolveUrl = (raw: string) => raw;
    const ordered = buildOrderedRuntimeMapCandidates(mapCfg, resolveUrl, mapCfg.sourceUrl, 'open_world');
    expect(ordered.map((c) => c.sourceType)).toEqual(['xyz_tiles', 'xyz_tiles', 'image_url']);
    expect(ordered.some((c) => c.resolvedUrl.includes('mapgenie.io'))).toBe(false);
    expect(ordered[ordered.length - 1].resolvedUrl).toBe(
      getDefaultSameGameMapAsset('cyberpunk2077', 'night_city', 'open_world'),
    );

    const origImage = globalThis.Image;
    class FailoverMockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      referrerPolicy = '';
      naturalWidth = 0;
      naturalHeight = 0;
      set src(val: string) {
        setTimeout(() => {
          if (val.includes('down-cdn.example.com')) {
            this.onerror?.();
          } else {
            this.naturalWidth = 2048;
            this.naturalHeight = 2048;
            this.onload?.();
          }
        }, 0);
      }
    }
    vi.stubGlobal('Image', FailoverMockImage as unknown as typeof Image);
    try {
      const winner = await resolveBestMapSourceWithFallback(mapCfg, resolveUrl, mapCfg.sourceUrl, {
        allowIframeEmbed: false,
        activeGameGenre: 'open_world',
      });
      expect(winner).not.toBeNull();
      expect(winner?.sourceType).toBe('xyz_tiles');
      expect(winner?.sourceUrl).toBe('https://backup-tiles.example.com/nc/{z}/{x}/{y}.png');
      expect(winner?.usedBackupIndex).toBe(0);
    } finally {
      vi.stubGlobal('Image', origImage);
    }
  });

  it('rejects iframe sources that report blocked X-Frame-Options via /api/map-probe', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/map-probe')) {
        return new Response(
          JSON.stringify({ ok: true, embeddable: false, reason: 'X-Frame-Options: SAMEORIGIN' }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost:3000', hostname: 'localhost' },
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const allowed = await probeIframeSource('https://some-site.example.org/map');
      expect(allowed).toBe(false);
      expect(fetchMock).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects cross-game leaks & preview/item thumbnails in silentMapImporter and preserves feedCategory & portable ./assets paths', () => {
    expect(isCrossGameLeakageUrl('zelda_totk', './assets/maps/elden_lands_between.jpg')).toBe(true);
    expect(isCrossGameLeakageUrl('zelda_totk', './assets/previews/hero_maps.jpg')).toBe(true);
    expect(isCrossGameLeakageUrl('zelda_totk', './assets/maps/zelda_hyrule.svg')).toBe(false);

    const backups = packageMapSourcesToBackups(
      [
        { id: 'bad_portal', type: 'image_overlay', url: 'https://map.gtadb.org/', bounds: [[0, 0], [8000, 8000]] },
        { id: 'bad_thumb', type: 'image_overlay', url: './assets/previews/hero_maps.jpg', bounds: [[0, 0], [8000, 8000]] },
        { id: 'cross_leak', type: 'image_overlay', url: './assets/maps/rdr2_world.jpg', bounds: [[0, 0], [8000, 8000]] },
        { id: 'valid_svg', type: 'image_overlay', url: '/assets/maps/zelda_hyrule.svg', bounds: [[0, 0], [8000, 8000]] },
      ],
      'zelda_totk',
    );
    expect(backups).toHaveLength(1);
    expect(backups[0].sourceUrl).toBe('./assets/maps/zelda_hyrule.svg');

    const baseMap: ExploreMapConfig = {
      gameId: 'zelda_totk',
      mapId: 'hyrule',
      name: 'Hyrule',
      nameAr: 'هايرول',
      description: 'Hyrule',
      descriptionAr: 'هايرول',
      sourceType: 'image_url',
      sourceUrl: '/assets/maps/zelda_hyrule.svg',
      imageUrl: '/assets/maps/zelda_hyrule.svg',
      coordWidth: 8000,
      coordHeight: 8000,
    };
    const mergedPkg = mergePackageIntoMapConfig(baseMap, {
      gameId: 'zelda_totk',
      title: { en: 'Zelda', ar: 'زيلدا' },
      theme: { accent: '#fbbf24', surface: '#0b1018', cardRadius: '10px' },
      mapSources: [
        { id: 'leak', type: 'image_overlay', url: './assets/maps/elden_lands_between.jpg', bounds: [[0, 0], [8000, 8000]] },
        { id: 'topo', type: 'image_overlay', url: './assets/maps/zelda_hyrule_topo.svg', bounds: [[0, 0], [8000, 8000]] },
      ],
      secretDataFeeds: [],
      markers: [],
    });
    expect(mergedPkg.backupSources?.map((b) => b.sourceUrl)).toEqual(['./assets/maps/zelda_hyrule_topo.svg']);

    const serializedCatalog = buildStaticGamesCatalogJson(GAMES_REGISTRY, ['gta6', 'arma_reforger']);
    const parsedCatalog = JSON.parse(serializedCatalog) as { games: GameDefinition[] };
    for (const game of parsedCatalog.games) {
      if (game.mode === 'tactical_fcs') continue;
      for (const m of game.maps || []) {
        expect(Boolean(m.sourceUrl?.startsWith('/assets/'))).toBe(false);
        expect(Boolean(m.imageUrl?.startsWith('/assets/'))).toBe(false);
      }
    }

    const serializedNews = JSON.parse(
      buildStaticNewsJson([
        {
          id: 'n1',
          gameId: 'general',
          category: 'update',
          feedCategory: 'fixes',
          title: { en: 'Patch Fix', ar: 'إصلاح التحديث' },
          summary: { en: 'Fixes stability', ar: 'يصلح الاستقرار' },
          publishedAt: '2026-12-12',
          pinned: true,
        },
      ]),
    ) as { items: Array<{ feedCategory?: string }> };
    expect(serializedNews.items[0].feedCategory).toBe('fixes');
  });

  it('prevents AI Autopilot from overwriting static map markers with empty arrays when triggered with empty activeMapMarkers', async () => {
    saveAiAutopilotSettings({
      enabled: true,
      autoReplyQa: false,
      autoVerifyMarkers: false,
      autoHealMapIssues: true,
      autoRefreshNews: false,
      autoSyncRepairsToGitHub: true,
    });
    saveOwnerGitHubConfig({
      owner: 'Jafar20gg',
      repo: 'jafar29gggg',
      branch: 'main',
      autoSyncOnSave: true,
    });
    saveOwnerGitHubToken('ghp_1234567890abcdefghijklmnop123456');

    const staticCyberRaw = fs.readFileSync(
      path.resolve(process.cwd(), 'public', 'data', 'maps', 'cyberpunk2077_night_city.json'),
      'utf8',
    );
    const staticCyber = JSON.parse(staticCyberRaw) as {
      mapConfig: ExploreMapConfig;
      markers: Array<Record<string, unknown>>;
    };
    expect(staticCyber.markers.length).toBeGreaterThanOrEqual(3);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('data/maps/cyberpunk2077_night_city.json')) {
        return new Response(staticCyberRaw, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('data/games/cyberpunk2077.json')) {
        return new Response(null, { status: 404 });
      }
      if (url.includes('api.github.com')) {
        if (init?.method === 'POST' || init?.method === 'PATCH') {
          return new Response(JSON.stringify({ sha: 'abc1234567', html_url: 'https://github.com/test/commit/abc' }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ object: { sha: 'base123' }, tree: { sha: 'tree123' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    const origImage = globalThis.Image;
    class GoodImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      referrerPolicy = '';
      naturalWidth = 2048;
      naturalHeight = 2048;
      set src(_val: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal('Image', GoodImage as unknown as typeof Image);
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
      location: { origin: 'https://jafar20gg.github.io', hostname: 'jafar20gg.github.io' },
    });

    try {
      expect(isStaticGitHubPagesHost()).toBe(true);
      await runFullSiteAutopilotCycle({
        games: GAMES_REGISTRY,
        activeGameId: 'cyberpunk2077',
        activeExploreMap: staticCyber.mapConfig,
        activeMapMarkers: [], // simulates LandingPage background trigger before map mount
        questions: [],
        newsItems: [
          {
            id: 'n_today',
            gameId: 'cyberpunk2077',
            category: 'update',
            title: { en: 'Update', ar: 'تحديث' },
            summary: { en: 'Summary', ar: 'ملخص' },
            publishedAt: new Date().toISOString().slice(0, 10),
          },
        ],
        catalogOrder: GAMES_REGISTRY.map((g) => g.id),
        adSlots: [],
        locale: 'ar',
        manual: false,
      });

      const blobBodies = fetchMock.mock.calls
        .filter((call) => String(call[0]).includes('/git/blobs'))
        .map((call) => String(call[1]?.body || ''));
      for (const body of blobBodies) {
        expect(body).not.toContain('"markers": []');
      }
    } finally {
      vi.stubGlobal('Image', origImage);
      vi.unstubAllGlobals();
    }
  });
});
