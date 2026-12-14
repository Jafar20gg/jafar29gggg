import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CommunityMarkerRecord, ExploreMapConfig, GameDefinition } from '../types';
import {
  isBlockedExternalEmbedSite,
  probeAndVerifyMapSource,
  sanitizeBackupSources,
} from './mapImageService';
import {
  isBrokenOrBlockedExploreMap,
  isValidCommunityMarker,
  isValidGameSecretGuide,
  loadLocalCustomMaps,
  loadLocalGameSecrets,
  loadVisitorMarkers,
  pruneBrokenExploreMapsAndSecrets,
  sanitizeExploreMapConfig,
  saveLocalGameSecrets,
  saveVisitorMarkers,
} from './staticDataService';
import { buildPlatformPublishFiles } from './githubSyncService';
import { buildStaticGamesCatalogJson } from './platformCatalogService';
import { autoImportGameFromUrl } from './autonomousSiteController';
import {
  AUTOPILOT_6H_INTERVAL_MS,
  loadAiAutopilotLog,
  runFullSiteAutopilotCycle,
  saveAiAutopilotSettings,
} from './aiAutopilotService';

function makeMarker(overrides: Partial<CommunityMarkerRecord>): CommunityMarkerRecord {
  const now = 1700000000000;
  return {
    id: 'm_default',
    gameId: 'gta6',
    mapId: 'leonida',
    title: 'Default Marker',
    description: 'Description',
    category: 'secret',
    x: 1000,
    z: 1000,
    authorUid: 'visitor_test',
    authorName: 'Tester',
    confirmCount: 0,
    rejectCount: 0,
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  };
}

describe('Map Source Verification, Broken Map Cleanup & AI Self-Healing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('rejects blocked embed portals (including gtadb.org) while preserving valid Leonida and Arma Reforger configs', () => {
    expect(isBlockedExternalEmbedSite('https://map.gtadb.org/')).toBe(true);
    expect(isBlockedExternalEmbedSite('https://mapgenie.io/gta-6')).toBe(true);
    expect(isBlockedExternalEmbedSite('https://jeanropke.github.io/GTAVIMap/')).toBe(true);
    expect(isBlockedExternalEmbedSite('https://www.ign.com/maps/gta-6/leonida')).toBe(true);
    expect(isBlockedExternalEmbedSite('./assets/maps/leonida_world.jpg')).toBe(false);

    const brokenGtadbMap: ExploreMapConfig = {
      gameId: 'gta6',
      mapId: 'https_map_gtadb_org_eldsk',
      name: 'https://map.gtadb.org/',
      nameAr: 'خريطة خارجية',
      description: 'Blocked portal',
      descriptionAr: 'بوابة محظورة',
      sourceType: 'iframe_embed',
      sourceUrl: 'https://map.gtadb.org/',
      imageUrl: 'https://map.gtadb.org/',
      coordWidth: 8192,
      coordHeight: 8192,
    };
    expect(isBrokenOrBlockedExploreMap(brokenGtadbMap)).toBe(true);
    expect(sanitizeExploreMapConfig(brokenGtadbMap)).toBeNull();

    const validLeonidaMap: ExploreMapConfig = {
      gameId: 'gta6',
      mapId: 'leonida',
      name: 'State of Leonida',
      nameAr: 'خريطة ليونيدا',
      description: 'State of Leonida exploration atlas',
      descriptionAr: 'خريطة استكشاف ليونيدا',
      sourceType: 'image_url',
      sourceUrl: './assets/maps/leonida_world.jpg',
      imageUrl: './assets/maps/leonida_world.jpg',
      backupSources: [
        { sourceType: 'iframe_embed', sourceUrl: 'https://map.gtadb.org/', label: 'Bad Portal' },
        { sourceType: 'image_url', sourceUrl: './assets/maps/urban_grid.jpg', label: 'Local Mirror' },
      ],
      coordWidth: 5775,
      coordHeight: 7900,
    };
    expect(isBrokenOrBlockedExploreMap(validLeonidaMap)).toBe(false);
    const cleanedLeonida = sanitizeExploreMapConfig(validLeonidaMap);
    expect(cleanedLeonida).not.toBeNull();
    expect(cleanedLeonida?.backupSources).toHaveLength(1);
    expect(cleanedLeonida?.backupSources?.[0].sourceUrl).toBe('./assets/maps/urban_grid.jpg');

    const armaMap: ExploreMapConfig = {
      gameId: 'arma_reforger',
      mapId: 'everon',
      name: 'Everon',
      nameAr: 'إيفرون',
      description: 'Everon Island',
      descriptionAr: 'جزيرة إيفرون',
      sourceType: 'image_url',
      sourceUrl: './assets/maps/everon.jpg',
      imageUrl: './assets/maps/everon.jpg',
      coordWidth: 12800,
      coordHeight: 12800,
    };
    expect(isBrokenOrBlockedExploreMap(armaMap)).toBe(false);
    expect(sanitizeExploreMapConfig(armaMap)?.mapId).toBe('everon');
  });

  it('prunes broken maps, bad backup sources, and malformed secrets/markers across catalog builders while keeping arma_reforger untouched', () => {
    const sampleGames: GameDefinition[] = [
      {
        id: 'arma_reforger',
        name: 'Arma Reforger',
        nameAr: 'آرما ريفورجر',
        shortName: 'Arma Reforger',
        badgeText: 'Tactical FCS',
        mode: 'tactical_fcs',
        storageNamespace: 'arma_reforger',
        isBuiltIn: true,
        sortOrder: 0,
        maps: [
          {
            gameId: 'arma_reforger',
            mapId: 'everon',
            name: 'Everon',
            nameAr: 'إيفرون',
            description: 'Everon Island',
            descriptionAr: 'جزيرة إيفرون',
            sourceType: 'image_url',
            sourceUrl: './assets/maps/everon.jpg',
            imageUrl: './assets/maps/everon.jpg',
            coordWidth: 12800,
            coordHeight: 12800,
          },
        ],
      },
      {
        id: 'gta6',
        name: 'GTA 6',
        nameAr: 'جراند 6',
        shortName: 'GTA 6',
        badgeText: 'Leonida',
        mode: 'community_explore',
        storageNamespace: 'game_gta6',
        isBuiltIn: true,
        sortOrder: 1,
        maps: [
          {
            gameId: 'gta6',
            mapId: 'leonida',
            name: 'Leonida',
            nameAr: 'ليونيدا',
            description: 'Leonida map',
            descriptionAr: 'خريطة ليونيدا',
            sourceType: 'image_url',
            sourceUrl: './assets/maps/leonida_world.jpg',
            imageUrl: './assets/maps/leonida_world.jpg',
            backupSources: [
              { sourceType: 'iframe_embed', sourceUrl: 'https://www.ign.com/maps/gta-6/leonida' },
              { sourceType: 'image_url', sourceUrl: './assets/maps/urban_grid.jpg' },
            ],
            coordWidth: 5775,
            coordHeight: 7900,
          },
          {
            gameId: 'gta6',
            mapId: 'https_map_gtadb_org_eldsk',
            name: 'https://map.gtadb.org/',
            nameAr: 'خريطة مكسورة',
            description: 'Broken portal',
            descriptionAr: 'بوابة معطلة',
            sourceType: 'iframe_embed',
            sourceUrl: 'https://map.gtadb.org/',
            imageUrl: 'https://map.gtadb.org/',
            coordWidth: 8192,
            coordHeight: 8192,
          },
        ],
        secrets: [
          {
            id: 'sec_valid',
            title: 'Vault',
            titleAr: 'قبو سري',
            description: 'Hidden vault',
            descriptionAr: 'قبو مخفي',
            unlockSteps: 'Dive in',
            unlockStepsAr: 'ادخل بحذر',
            difficulty: 'medium',
            category: 'secret',
            mapId: 'leonida',
            x: 1200,
            z: 2400,
            verified: true,
          },
          {
            id: 'sec_bad_title',
            title: '',
            titleAr: 'x',
            description: '',
            descriptionAr: '',
            unlockSteps: '',
            unlockStepsAr: '',
            difficulty: 'easy',
            category: 'secret',
            mapId: 'leonida',
            x: 100,
            z: 100,
          },
          {
            id: 'sec_bad_coords',
            title: 'Out of Bounds',
            titleAr: 'خارج الخريطة',
            description: 'Invalid',
            descriptionAr: 'غير صالح',
            unlockSteps: 'No',
            unlockStepsAr: 'لا',
            difficulty: 'hard',
            category: 'treasure',
            mapId: 'leonida',
            x: 99999,
            z: 500,
          },
        ],
      },
    ];

    const pruned = pruneBrokenExploreMapsAndSecrets(sampleGames[1]);
    expect(pruned.maps).toHaveLength(1);
    expect(pruned.maps?.[0].mapId).toBe('leonida');
    expect(pruned.secrets).toHaveLength(1);
    expect(pruned.secrets?.[0].id).toBe('sec_valid');

    expect(isValidGameSecretGuide(pruned.secrets?.[0])).toBe(true);
    expect(
      isValidCommunityMarker(
        makeMarker({
          id: 'm1',
          title: 'X',
          description: 'Too short',
          x: 500,
          z: 500,
        }),
        5775,
        7900,
      ),
    ).toBe(false);

    const staticCatalogRaw = buildStaticGamesCatalogJson(sampleGames, ['arma_reforger', 'gta6']);
    const staticCatalog = JSON.parse(staticCatalogRaw) as { games: GameDefinition[] };
    const serializedGta6 = staticCatalog.games.find((g) => g.id === 'gta6')!;
    expect(serializedGta6.maps).toHaveLength(1);
    expect(serializedGta6.secrets).toHaveLength(1);

    const files = buildPlatformPublishFiles({
      games: sampleGames,
      catalogOrder: ['arma_reforger', 'gta6'],
      changedMaps: [
        {
          mapConfig: sampleGames[1].maps![1],
          markers: [],
        },
      ],
    });
    expect(files.some((f) => f.path.includes('https_map_gtadb_org_eldsk'))).toBe(false);
    expect(sanitizeBackupSources([{ sourceType: 'iframe_embed', sourceUrl: 'https://map.gtadb.org/' }])).toHaveLength(0);
  });

  it('probes map sources live before accepting uploads/external links and rejects HTML pages or dead images', async () => {
    const blockedRes = await probeAndVerifyMapSource({
      sourceType: 'iframe_embed',
      sourceUrl: 'https://map.gtadb.org/',
    });
    expect(blockedRes.ok).toBe(false);

    const htmlAsImgRes = await probeAndVerifyMapSource({
      sourceType: 'image_url',
      sourceUrl: 'https://example.com/maps/world.html',
    });
    expect(htmlAsImgRes.ok).toBe(false);

    const origImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      referrerPolicy = '';
      naturalWidth = 0;
      naturalHeight = 0;
      set src(value: string) {
        queueMicrotask(() => {
          if (value.includes('working-map.jpg') || value.includes('/0/0/0.png')) {
            this.naturalWidth = 4096;
            this.naturalHeight = 4096;
            this.onload?.();
          } else {
            this.naturalWidth = 0;
            this.naturalHeight = 0;
            this.onerror?.();
          }
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const okImg = await probeAndVerifyMapSource({
        sourceType: 'image_url',
        sourceUrl: 'https://cdn.example.com/maps/working-map.jpg',
      });
      expect(okImg.ok).toBe(true);
      expect(okImg.dimensions).toEqual({ width: 4096, height: 4096 });

      const deadImg = await probeAndVerifyMapSource({
        sourceType: 'image_url',
        sourceUrl: 'https://cdn.example.com/maps/missing-404.jpg',
      });
      expect(deadImg.ok).toBe(false);

      const okXyz = await probeAndVerifyMapSource({
        sourceType: 'xyz_tiles',
        sourceUrl: 'https://tiles.example.com/{z}/{x}/{y}.png',
      });
      expect(okXyz.ok).toBe(true);
    } finally {
      globalThis.Image = origImage;
    }

    await expect(
      autoImportGameFromUrl({
        url: 'https://map.gtadb.org/',
        skipGitHubPush: true,
      }),
    ).rejects.toThrow();

    localStorage.setItem(
      'custom_explore_maps_v1',
      JSON.stringify([
        {
          gameId: 'gta6',
          mapId: 'https_map_gtadb_org_eldsk',
          name: 'https://map.gtadb.org/',
          nameAr: 'خريطة مكسورة',
          description: 'Broken portal',
          descriptionAr: 'بوابة معطلة',
          sourceType: 'iframe_embed',
          sourceUrl: 'https://map.gtadb.org/',
          imageUrl: 'https://map.gtadb.org/',
          coordWidth: 8192,
          coordHeight: 8192,
        },
      ]),
    );
    expect(loadLocalCustomMaps()).toHaveLength(0);
  });

  it('auto-heals broken active map sources, invalid markers, and malformed secrets in AI Autopilot cycle', async () => {
    saveAiAutopilotSettings({
      enabled: true,
      autoReplyQa: false,
      autoVerifyMarkers: false,
      autoHealMapIssues: true,
      autoRefreshNews: false,
      autoSyncRepairsToGitHub: false,
    });

    saveVisitorMarkers('gta6', 'open_gta6', [
      makeMarker({
        id: 'm_good',
        mapId: 'open_gta6',
        title: 'Secret Docks',
        description: 'Hidden dock',
        x: 1400,
        z: 2200,
      }),
      makeMarker({
        id: 'm_bad',
        mapId: 'open_gta6',
        title: 'x',
        description: 'Broken short title',
        x: 999999,
        z: 2200,
      }),
    ]);
    saveLocalGameSecrets('gta6', [
      {
        id: 's_bad',
        title: '',
        titleAr: 'a',
        description: '',
        descriptionAr: '',
        unlockSteps: '',
        unlockStepsAr: '',
        difficulty: 'easy',
        category: 'secret',
        mapId: 'open_gta6',
        x: -100,
        z: 0,
      },
    ]);

    const origImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      referrerPolicy = '';
      naturalWidth = 0;
      naturalHeight = 0;
      set src(value: string) {
        queueMicrotask(() => {
          if (value.includes('healthy-backup.jpg') || value.includes('urban_grid.jpg')) {
            this.naturalWidth = 4096;
            this.naturalHeight = 4096;
            this.onload?.();
          } else {
            this.naturalWidth = 0;
            this.naturalHeight = 0;
            this.onerror?.();
          }
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const brokenPrimaryMap: ExploreMapConfig = {
        gameId: 'gta6',
        mapId: 'open_gta6',
        name: 'Open GTA 6 Map',
        nameAr: 'خريطة GTA 6',
        description: 'Open GTA 6 Map',
        descriptionAr: 'خريطة GTA 6',
        sourceType: 'image_url',
        sourceUrl: 'https://dead-host.example.com/broken.jpg',
        imageUrl: 'https://dead-host.example.com/broken.jpg',
        backupSources: [
          { sourceType: 'image_url', sourceUrl: 'https://cdn.example.com/healthy-backup.jpg', label: 'Healthy Mirror' },
        ],
        coordWidth: 5775,
        coordHeight: 7900,
      };

      const summary = await runFullSiteAutopilotCycle({
        games: [
          {
            id: 'gta6',
            name: 'GTA 6',
            nameAr: 'جراند 6',
            shortName: 'GTA 6',
            badgeText: 'Leonida',
            mode: 'community_explore',
            genre: 'open_world',
            storageNamespace: 'game_gta6',
            maps: [brokenPrimaryMap],
          },
        ],
        activeGameId: 'gta6',
        activeExploreMap: brokenPrimaryMap,
        activeMapMarkers: [],
        questions: [],
        newsItems: [],
        catalogOrder: ['arma_reforger', 'gta6'],
        adSlots: [],
        locale: 'ar',
        manual: true,
        apiKeyOverride: 'AIzaSyDummyKeyForHealTest12345',
      });

      expect(AUTOPILOT_6H_INTERVAL_MS).toBe(6 * 60 * 60 * 1000);
      expect(summary.healedIssuesCount).toBeGreaterThanOrEqual(3);
      expect(loadVisitorMarkers('gta6', 'open_gta6').map((m) => m.id)).toEqual(['m_good']);
      expect(loadLocalGameSecrets('gta6')).toHaveLength(0);

      const healedMaps = loadLocalCustomMaps();
      const healedGta6 = healedMaps.find((m) => m.gameId === 'gta6' && m.mapId === 'open_gta6');
      expect(healedGta6?.sourceUrl).toBe('https://cdn.example.com/healthy-backup.jpg');
      expect(loadAiAutopilotLog().some((entry) => entry.kind === 'map_heal')).toBe(true);
    } finally {
      globalThis.Image = origImage;
    }
  });

  it('verifies public/data/games.json and public/data/maps/* contain zero broken embed portals and every referenced local asset exists', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const catalogRaw = fs.readFileSync(path.join(publicDir, 'data', 'games.json'), 'utf8');
    const catalog = JSON.parse(catalogRaw) as { games: GameDefinition[] };

    expect(catalogRaw).not.toMatch(/gtadb\.org|mapgenie\.io|jeanropke\.github\.io/i);

    for (const game of catalog.games) {
      if (game.id === 'arma_reforger') continue;
      for (const m of game.maps || []) {
        expect(isBrokenOrBlockedExploreMap(m)).toBe(false);
        if (m.mapId === 'open_gta6') {
          expect(m.sourceType).toBe('iframe_embed');
          expect(m.sourceUrl).toMatch(/^https:\/\/fbritoferreira\.github\.io\/gta6\//);
        } else {
          expect(m.sourceType).not.toBe('iframe_embed');
        }
        if (m.sourceUrl?.startsWith('./')) {
          const assetDiskPath = path.join(publicDir, m.sourceUrl.replace(/^\.\//, ''));
          expect(fs.existsSync(assetDiskPath)).toBe(true);
        }
        if (m.dataFile?.startsWith('./')) {
          const mapJsonPath = path.join(publicDir, m.dataFile.replace(/^\.\//, ''));
          expect(fs.existsSync(mapJsonPath)).toBe(true);
        }
      }
      for (const s of game.secrets || []) {
        expect(isValidGameSecretGuide(s)).toBe(true);
      }
    }
  });
});
