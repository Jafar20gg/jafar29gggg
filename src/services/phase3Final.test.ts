import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES_REGISTRY } from '../data/games';
import {
  buildSampleUnifiedTemplateBundle,
  convertNextConfigToGameDefinition,
  countMissingNextArabicFields,
  deleteCustomUnifiedNextGame,
  fetchExternalUnifiedTemplateJson,
  getActiveDataProfile,
  importOwnerIsolationBackupJson,
  invalidateNextSearchCache,
  listCustomUnifiedNextGames,
  loadNextProfileSearchEntries,
  runNextTemplatesAudit,
  saveCustomUnifiedNextGame,
  setActiveDataProfile,
  UnifiedNextGameConfig,
  UnifiedNextMarkersGeoJson,
  validateNextGameConfig,
  validateNextMarkersGeoJson,
  validateUnifiedTemplateBundle,
} from './dataProfileService';
import { buildGlobalSearchCatalog } from './sessionResumeService';
import { runAutonomousSiteProbe, clearProbeCache } from './siteProbeService';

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

describe('Phase 3 Final (v2.7.0) — Unified next Profile, Importer, Search & Isolation', () => {
  beforeEach(() => {
    setupMemoryStorage();
    invalidateNextSearchCache();
    clearProbeCache();
  });

  it('defaults to stable profile on clean load while keeping stable files intact', () => {
    expect(getActiveDataProfile()).toBe('stable');
    const stableGamesPath = path.resolve(process.cwd(), 'public', 'data', 'stable', 'games.json');
    const stableNewsPath = path.resolve(process.cwd(), 'public', 'data', 'stable', 'news.json');
    expect(fs.existsSync(stableGamesPath)).toBe(true);
    expect(fs.existsSync(stableNewsPath)).toBe(true);
  });

  it('validates all 16 public/data/next game datasets with 100% Arabic localization and verified open-source counts', () => {
    const nextRoot = path.resolve(process.cwd(), 'public', 'data', 'next');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(nextRoot, 'manifest.json'), 'utf8'),
    ) as {
      gamesCount: number;
      games: Array<{ id: string; markersCount: number }>;
    };

    expect(manifest.gamesCount).toBe(16);
    expect(manifest.games).toHaveLength(16);

    const expectedCounts: Record<string, number> = {
      arma_reforger: 54,
      gta6: 497,
      rdr2: 23,
      cyberpunk2077: 24,
      gtav: 23,
      zelda_totk: 20,
      witcher3: 18,
    };

    for (const item of manifest.games) {
      const cfg = JSON.parse(
        fs.readFileSync(path.join(nextRoot, item.id, 'config.json'), 'utf8'),
      ) as UnifiedNextGameConfig;
      const geo = JSON.parse(
        fs.readFileSync(path.join(nextRoot, item.id, 'markers.geojson'), 'utf8'),
      ) as UnifiedNextMarkersGeoJson;

      expect(validateNextGameConfig(cfg).valid).toBe(true);
      expect(validateNextMarkersGeoJson(geo).valid).toBe(true);
      expect(geo.features).toHaveLength(item.markersCount);

      if (expectedCounts[item.id] !== undefined) {
        expect(geo.features.length).toBe(expectedCounts[item.id]);
      }

      const arAudit = countMissingNextArabicFields(geo);
      expect(arAudit.missingCount).toBe(0);
      expect(arAudit.nonArabicTitleCount).toBe(0);
    }
  });

  it('validates Unified Template bundles strictly (rejects Arma override, unsafe URLs, duplicate IDs) and isolates saves to next', async () => {
    const sample = buildSampleUnifiedTemplateBundle({
      id: 'horizon_zero_dawn',
      nameAr: 'هورايزن زيرو دون',
      nameEn: 'Horizon Zero Dawn',
    });

    // Valid bundle passes cleanly
    const okRes = validateUnifiedTemplateBundle({
      configRaw: sample.config,
      markersRaw: sample.markers,
      existingGameIds: GAMES_REGISTRY.map((g) => g.id),
    });
    expect(okRes.valid).toBe(true);
    expect(okRes.isDuplicateGameId).toBe(false);
    expect(okRes.missingArabicCount).toBe(0);

    // Reject arma_reforger override
    const armaAttempt = validateUnifiedTemplateBundle({
      configRaw: { ...sample.config, id: 'arma_reforger' },
      markersRaw: sample.markers,
    });
    expect(armaAttempt.valid).toBe(false);

    // Reject javascript: asset URL
    const unsafeAttempt = validateUnifiedTemplateBundle({
      configRaw: {
        ...sample.config,
        styles: [{ id: 'xss', imageUrl: 'javascript:alert(1)' }],
      },
      markersRaw: sample.markers,
    });
    expect(unsafeAttempt.valid).toBe(false);

    // Reject duplicate marker IDs
    const dupMarkerAttempt = validateUnifiedTemplateBundle({
      configRaw: sample.config,
      markersRaw: {
        ...sample.markers,
        features: [sample.markers.features[0], sample.markers.features[0]],
      },
    });
    expect(dupMarkerAttempt.valid).toBe(false);

    // Reject Google redirect URL in external fetcher
    const redirCheck = await fetchExternalUnifiedTemplateJson(
      'https://www.google.com/url?q=https://example.com/config.json',
    );
    expect(redirCheck.ok).toBe(false);

    // Save custom game into next overrides without modifying default active profile ('stable')
    const saved = saveCustomUnifiedNextGame(sample);
    expect(getActiveDataProfile()).toBe('stable');
    expect(listCustomUnifiedNextGames().map((c) => c.id)).toContain('horizon_zero_dawn');

    const converted = convertNextConfigToGameDefinition(saved.config);
    expect(converted.id).toBe('horizon_zero_dawn');
    expect(converted.maps?.[0]?.nameAr).toBe('هورايزن زيرو دون');

    const auditEntries = await runNextTemplatesAudit([converted]);
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0].configOk).toBe(true);
    expect(auditEntries[0].markersOk).toBe(true);
    expect(auditEntries[0].isCustomOverride).toBe(true);
    expect(auditEntries[0].missingArabicCount).toBe(0);

    deleteCustomUnifiedNextGame('horizon_zero_dawn');
    expect(listCustomUnifiedNextGames()).toHaveLength(0);
  });

  it('indexes active next profile GeoJSON markers in Quick Search (⌘K) with bilingual keywords', async () => {
    const sample = buildSampleUnifiedTemplateBundle({
      id: 'death_stranding',
      nameAr: 'ديث ستراندنغ',
      nameEn: 'Death Stranding',
    });
    saveCustomUnifiedNextGame(sample);
    const customGame = convertNextConfigToGameDefinition(sample.config);

    // When fetch reads local next files from disk during test
    const nextRoot = path.resolve(process.cwd(), 'public', 'data', 'next');
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const match = url.match(/data\/next\/([^/]+)\/(config\.json|markers\.geojson)/);
      if (match) {
        const filePath = path.join(nextRoot, match[1], match[2]);
        if (fs.existsSync(filePath)) {
          return new Response(fs.readFileSync(filePath, 'utf8'), { status: 200 });
        }
      }
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    try {
      const entries = await loadNextProfileSearchEntries([...GAMES_REGISTRY, customGame], 'ar');
      // Custom game marker indexed
      expect(entries.some((e) => e.gameId === 'death_stranding' && e.id === 'death_stranding_central_vault')).toBe(true);
      // Enriched RDR2 open-source fast-travel station indexed with bilingual English & Arabic keywords
      const saintDenisNext = entries.filter(
        (e) => e.gameId === 'rdr2' && e.searchKeywords?.includes('saint denis'),
      );
      expect(saintDenisNext.length).toBeGreaterThanOrEqual(1);

      // Catalog excludes extra next markers in stable mode, includes them when passed in next mode
      const stableCatalog = buildGlobalSearchCatalog({
        games: GAMES_REGISTRY,
        activeGameId: 'rdr2',
        activeExploreMarkers: [],
        armaSearchItems: [],
        lang: 'ar',
      });
      expect(stableCatalog.some((e) => e.id === 'death_stranding_central_vault')).toBe(false);

      const nextCatalog = buildGlobalSearchCatalog({
        games: [...GAMES_REGISTRY, customGame],
        activeGameId: 'rdr2',
        activeExploreMarkers: [],
        armaSearchItems: [],
        extraExploreEntries: entries,
        lang: 'ar',
      });
      expect(nextCatalog.some((e) => e.id === 'death_stranding_central_vault')).toBe(true);

      // Smart Probe inspects next templates & passes Arabic audit when next is active
      setActiveDataProfile('next');
      const probeReport = await runAutonomousSiteProbe({
        games: [GAMES_REGISTRY.find((g) => g.id === 'rdr2')!],
        forceRefresh: true,
      });
      expect(probeReport.issues.some((i) => i.id === 'missing_next_tr_rdr2')).toBe(false);
    } finally {
      globalThis.fetch = origFetch;
      setActiveDataProfile('stable');
    }
  });

  it('exposes Unified Template importer in both Isolation and Maps admin views and preserves Arma FCS keys on backup restore', () => {
    const isolationSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'AdminDataIsolationPanel.tsx'),
      'utf8',
    );
    const adminModalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'PlatformAdminModal.tsx'),
      'utf8',
    );
    const landingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'LandingPage.tsx'),
      'utf8',
    );

    expect(isolationSrc).toContain('open-unified-importer-isolation');
    expect(adminModalSrc).toContain('open-unified-importer-maps');
    expect(landingSrc).toContain('v2.7.0');

    // Verify Arma Reforger storage keys stay untouched by backup imports
    localStorage.setItem('arma_reforger_fcs_mission_v1', 'keep-me');
    const restoreRes = importOwnerIsolationBackupJson(
      JSON.stringify({
        schemaVersion: 1,
        appName: 'AtlasInteractiveMaps',
        exportedAtIso: new Date().toISOString(),
        activeProfile: 'stable',
        platformSettings: {},
        nextData: { configsByGame: {}, markersByGame: {}, updatedAtMs: 0 },
        localCommunityMarkers: {
          arma_reforger_fcs_mission_v1: 'overwrite-attempt',
        },
      }),
    );
    expect(restoreRes.ok).toBe(true);
    expect(localStorage.getItem('arma_reforger_fcs_mission_v1')).toBe('keep-me');
  });
});
