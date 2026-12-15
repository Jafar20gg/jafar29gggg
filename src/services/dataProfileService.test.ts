import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES_REGISTRY } from '../data/games';
import {
  ACTIVE_DATA_PROFILE_KEY,
  clearProfileFallbackEvents,
  exportOwnerIsolationBackupJson,
  getActiveDataProfile,
  getDataProfileLabelAr,
  importOwnerIsolationBackupJson,
  loadProfileFallbackEvents,
  loadUnifiedNextConfigSafely,
  loadUnifiedNextMarkersSafely,
  resolveProfileAssetCandidates,
  setActiveDataProfile,
  validateNextGameConfig,
  validateNextMarkersGeoJson,
} from './dataProfileService';
import { fetchMultiSourceMapFeeds, loadVisitorMarkers, saveVisitorMarkers } from './staticDataService';
import { loadLocalGlobalAppConfig, saveLocalGlobalAppConfig, DEFAULT_GLOBAL_APP_CONFIG } from './appConfigService';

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

describe('Phase 1 Data Isolation & Unified Profile Manager', () => {
  beforeEach(() => {
    setupMemoryStorage();
    clearProfileFallbackEvents();
  });

  it('defaults strictly to stable profile and switches cleanly via DataProfileManager', () => {
    expect(getActiveDataProfile()).toBe('stable');
    expect(getDataProfileLabelAr('stable')).toBe('البيانات السابقة المستقرة');

    const updated = setActiveDataProfile('next');
    expect(updated).toBe('next');
    expect(localStorage.getItem(ACTIVE_DATA_PROFILE_KEY)).toBe('next');
    expect(getActiveDataProfile()).toBe('next');
    expect(getDataProfileLabelAr('next')).toBe('البيانات الجديدة');

    setActiveDataProfile('stable');
    expect(getActiveDataProfile()).toBe('stable');
  });

  it('preserves protected stable snapshot and validates unified config.json & markers.geojson for all 16 games in next/', () => {
    const stableDir = path.resolve(process.cwd(), 'public', 'data', 'stable');
    const nextDir = path.resolve(process.cwd(), 'public', 'data', 'next');

    expect(fs.existsSync(path.join(stableDir, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(stableDir, 'games.json'))).toBe(true);
    expect(fs.existsSync(path.join(stableDir, 'news.json'))).toBe(true);
    expect(fs.existsSync(path.join(stableDir, 'gta6', 'surface.json'))).toBe(true);

    expect(fs.existsSync(path.join(nextDir, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(nextDir, 'verified-sources.json'))).toBe(true);

    expect(GAMES_REGISTRY).toHaveLength(16);

    for (const game of GAMES_REGISTRY) {
      const cfgPath = path.join(nextDir, game.id, 'config.json');
      const markersPath = path.join(nextDir, game.id, 'markers.geojson');
      expect(fs.existsSync(cfgPath)).toBe(true);
      expect(fs.existsSync(markersPath)).toBe(true);

      const cfgRaw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      const markersRaw = JSON.parse(fs.readFileSync(markersPath, 'utf8'));

      const cfgValidation = validateNextGameConfig(cfgRaw);
      const markersValidation = validateNextMarkersGeoJson(markersRaw);

      expect(cfgValidation.valid, `${game.id}/config.json: ${cfgValidation.errors.join(', ')}`).toBe(true);
      expect(markersValidation.valid, `${game.id}/markers.geojson: ${markersValidation.errors.join(', ')}`).toBe(true);
      expect(markersRaw.features.length).toBeGreaterThan(0);
    }
  });

  it('resolves asset paths cleanly for stable without breaking legacy fallback paths', () => {
    expect(resolveProfileAssetCandidates('./data/games.json', 'stable')).toEqual([
      './data/stable/games.json',
      './data/games.json',
    ]);
    expect(resolveProfileAssetCandidates('./data/maps/rdr2_world.json', 'next')).toEqual([
      './data/next/maps/rdr2_world.json',
      './data/stable/maps/rdr2_world.json',
      './data/maps/rdr2_world.json',
    ]);
  });

  it('performs silent Safe Fallback from next to stable on HTTP failure or malformed GeoJSON', async () => {
    setActiveDataProfile('next');
    const origFetch = globalThis.fetch;

    const stableRdr2 = fs.readFileSync(
      path.resolve(process.cwd(), 'public', 'data', 'stable', 'maps', 'rdr2_world.json'),
      'utf8',
    );

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/data/next/rdr2/config.json')) {
        return new Response(JSON.stringify({ broken: true }), { status: 200 });
      }
      if (url.includes('/data/next/rdr2/markers.geojson')) {
        return new Response('Internal error', { status: 500 });
      }
      if (url.includes('/data/stable/maps/rdr2_world.json') || url.includes('/data/maps/rdr2_world.json')) {
        return new Response(stableRdr2, { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const cfgRes = await loadUnifiedNextConfigSafely('rdr2');
      expect(cfgRes.ok).toBe(false);
      if (!cfgRes.ok) {
        expect(cfgRes.fallbackToStable).toBe(true);
      }

      const mkRes = await loadUnifiedNextMarkersSafely('rdr2', 'world');
      expect(mkRes.ok).toBe(false);
      if (!mkRes.ok) {
        expect(mkRes.fallbackToStable).toBe(true);
      }

      // Calling fetchMultiSourceMapFeeds while `next` fails must transparently return `stable` data without throwing
      const feed = await fetchMultiSourceMapFeeds('rdr2', 'world', './data/maps/rdr2_world.json');
      expect(feed.markers.length).toBeGreaterThan(0);

      const fallbacks = loadProfileFallbackEvents();
      expect(fallbacks.length).toBeGreaterThanOrEqual(2);
      expect(fallbacks[0].fallbackTarget).toBe('stable');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('exports and imports Owner JSON backup (profile + platform settings + next data + local community markers) while protecting Arma storage', () => {
    localStorage.setItem('arma_reforger_fcs_state_v1', JSON.stringify({ locked: true }));
    setActiveDataProfile('next');
    saveLocalGlobalAppConfig({
      ...DEFAULT_GLOBAL_APP_CONFIG,
      topSearchBarEnabled: false,
    });
    saveVisitorMarkers('rdr2', 'world', [
      {
        id: 'loc_test_backup_1',
        gameId: 'rdr2',
        mapId: 'world',
        title: 'Test Secret Camp',
        description: 'Camp near river',
        category: 'secret',
        x: 4100,
        z: 2900,
        authorUid: 'owner_test',
        authorName: 'Owner',
        confirmCount: 3,
        rejectCount: 0,
        createdAtMs: 1765000000000,
        updatedAtMs: 1765000000000,
        sourceScope: 'local',
      },
    ]);

    const backup = exportOwnerIsolationBackupJson();
    expect(backup.activeProfile).toBe('next');
    expect(backup.platformSettings.globalAppConfig.topSearchBarEnabled).toBe(false);
    expect(Object.keys(backup.localCommunityMarkers).some((k) => k.includes('arma_reforger_fcs'))).toBe(false);

    // Clear and restore from JSON
    localStorage.clear();
    localStorage.setItem('arma_reforger_fcs_state_v1', JSON.stringify({ untouched: 1 }));

    const res = importOwnerIsolationBackupJson(JSON.stringify(backup));
    expect(res.ok).toBe(true);
    expect(res.activeProfile).toBe('next');
    expect(getActiveDataProfile()).toBe('next');
    expect(loadLocalGlobalAppConfig().topSearchBarEnabled).toBe(false);
    const restoredMarkers = loadVisitorMarkers('rdr2', 'world');
    expect(restoredMarkers.some((m) => m.id === 'loc_test_backup_1')).toBe(true);
    expect(JSON.parse(localStorage.getItem('arma_reforger_fcs_state_v1') || '{}')).toEqual({ untouched: 1 });
  });

  it('includes required Version & Isolation UI controls in Owner Panel', () => {
    const adminSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'PlatformAdminModal.tsx'),
      'utf8',
    );
    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'AdminDataIsolationPanel.tsx'),
      'utf8',
    );

    expect(adminSrc).toContain('إدارة النسخ والعزل');
    expect(adminSrc).toContain('AdminDataIsolationPanel');
    expect(panelSrc).toContain('تعمل الآن على: البيانات السابقة المستقرة');
    expect(panelSrc).toContain('تعمل الآن على: البيانات الجديدة');
    expect(panelSrc).toContain('تشغيل البيانات السابقة (المستقرة)');
    expect(panelSrc).toContain('تشغيل البيانات الجديدة (التجريبية)');
    expect(panelSrc).toContain('تصدير نسخة احتياطية JSON');
    expect(panelSrc).toContain('استيراد نسخة احتياطية');
  });
});
