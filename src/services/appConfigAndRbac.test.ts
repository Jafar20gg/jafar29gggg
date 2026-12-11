import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  filterGamesForVisitor,
  isGameVisibleToVisitor,
  isMapVisibleToVisitor,
  makeMapToggleKey,
  sanitizeGlobalAppConfig,
} from './appConfigService';
import {
  isEffectiveAdminSession,
  isRegularSignedInUser,
  resolveInitialRoleForEmail,
} from './userRoleService';
import { findCorruptNonArmaStorageKeys } from './adminDiagnosticsService';
import { applyAiPatchToGlobalConfig } from './adminAiAssistantService';
import type { GameDefinition } from '../types';

describe('appConfigService — Clean Default Map UI & Switchboard', () => {
  it('defaults to clean uncluttered visitor map (all overlays and AI tools OFF)', () => {
    expect(DEFAULT_GLOBAL_APP_CONFIG.aiToolsEnabled).toBe(false);
    expect(DEFAULT_GLOBAL_APP_CONFIG.filterBarEnabled).toBe(false);
    expect(DEFAULT_GLOBAL_APP_CONFIG.routesAndLayersEnabled).toBe(false);
    expect(DEFAULT_GLOBAL_APP_CONFIG.mapQuickMenuEnabled).toBe(false);
    expect(DEFAULT_GLOBAL_APP_CONFIG.bottomQuickDockEnabled).toBe(false);
    expect(DEFAULT_GLOBAL_APP_CONFIG.topSearchBarEnabled).toBe(true);
    expect(DEFAULT_GLOBAL_APP_CONFIG.sections.secretsTab).toBe(true);
    expect(DEFAULT_GLOBAL_APP_CONFIG.sections.newsTab).toBe(true);
  });

  it('sanitizes malformed payloads and enforces blueprint bounds', () => {
    const cfg = sanitizeGlobalAppConfig({
      aiToolsEnabled: 'yes',
      filterBarEnabled: true,
      disabledGameIds: ['gta6', 'gta6', '', 123],
      disabledMapKeys: ['gta6:leonida', 'invalid_without_colon'],
      sections: { secretsTab: false },
    });

    expect(cfg.aiToolsEnabled).toBe(false);
    expect(cfg.filterBarEnabled).toBe(true);
    expect(cfg.disabledGameIds).toEqual(['gta6']);
    expect(cfg.disabledMapKeys).toEqual(['gta6:leonida']);
    expect(cfg.sections.secretsTab).toBe(false);
    expect(cfg.sections.newsTab).toBe(true);
  });

  it('filters disabled games and individual maps for visitors without mutating Arma', () => {
    const sampleGames: GameDefinition[] = [
      {
        id: 'arma_reforger',
        name: 'Arma Reforger',
        nameAr: 'أرما ريفورجر',
        shortName: 'Arma',
        badgeText: 'FCS',
        mode: 'tactical_fcs',
        storageNamespace: 'arma_reforger_fcs',
      },
      {
        id: 'gta6',
        name: 'GTA 6',
        nameAr: 'GTA 6',
        shortName: 'GTA6',
        badgeText: 'Explore',
        mode: 'community_explore',
        storageNamespace: 'game_gta6',
        maps: [
          {
            gameId: 'gta6',
            mapId: 'leonida',
            name: 'Leonida',
            nameAr: 'ليونيدا',
            imageUrl: './assets/maps/urban_grid.jpg',
            coordWidth: 8000,
            coordHeight: 8000,
            description: '',
            descriptionAr: '',
          },
          {
            gameId: 'gta6',
            mapId: 'vice_keys',
            name: 'Vice Keys',
            nameAr: 'مفاتيح فايس',
            imageUrl: './assets/maps/urban_grid.jpg',
            coordWidth: 8000,
            coordHeight: 8000,
            description: '',
            descriptionAr: '',
          },
        ],
      },
      {
        id: 'rdr2',
        name: 'RDR 2',
        nameAr: 'ريد ديد 2',
        shortName: 'RDR2',
        badgeText: 'Explore',
        mode: 'community_explore',
        storageNamespace: 'game_rdr2',
      },
    ];

    const cfg = sanitizeGlobalAppConfig({
      disabledGameIds: ['rdr2'],
      disabledMapKeys: [makeMapToggleKey('gta6', 'vice_keys')],
    });

    expect(isGameVisibleToVisitor('arma_reforger', cfg)).toBe(true);
    expect(isGameVisibleToVisitor('rdr2', cfg)).toBe(false);
    expect(isMapVisibleToVisitor('gta6', 'leonida', cfg)).toBe(true);
    expect(isMapVisibleToVisitor('gta6', 'vice_keys', cfg)).toBe(false);

    const visible = filterGamesForVisitor(sampleGames, cfg);
    expect(visible.map((g) => g.id)).toEqual(['arma_reforger', 'gta6']);
    expect(visible.find((g) => g.id === 'gta6')?.maps?.map((m) => m.mapId)).toEqual(['leonida']);
  });
});

describe('userRoleService — RBAC Separation', () => {
  it('assigns admin to bootstrapped owner emails including kamxn87dk@gmail.com and user to others', () => {
    expect(resolveInitialRoleForEmail('kamxn87dk@gmail.com')).toBe('admin');
    expect(resolveInitialRoleForEmail('jafar20gg@gmail.com')).toBe('admin');
    expect(resolveInitialRoleForEmail('regular.visitor@example.com')).toBe('user');
  });

  it('hides admin access when a signed-in user has role "user"', () => {
    const fakeRegularUser = {
      uid: 'u123',
      email: 'regular.visitor@example.com',
      emailVerified: true,
    } as never;

    expect(
      isEffectiveAdminSession({ user: fakeRegularUser, userRole: 'user', serverAdminSession: null }),
    ).toBe(false);
    expect(
      isRegularSignedInUser({ user: fakeRegularUser, userRole: 'user', serverAdminSession: null }),
    ).toBe(true);
  });

  it('allows admin access when Firestore userRole is "admin" or owner email matches', () => {
    const promotedUser = {
      uid: 'u456',
      email: 'promoted.mod@example.com',
      emailVerified: true,
    } as never;

    expect(
      isEffectiveAdminSession({ user: promotedUser, userRole: 'admin', serverAdminSession: null }),
    ).toBe(true);
    expect(
      isRegularSignedInUser({ user: promotedUser, userRole: 'admin', serverAdminSession: null }),
    ).toBe(false);
  });
});

describe('adminDiagnosticsService & adminAiAssistantService', () => {
  it('detects corrupt non-Arma cache entries while strictly skipping arma_reforger_fcs_* keys', () => {
    const data: Record<string, string> = {
      arma_reforger_fcs_settings: '{broken json inside arma should be ignored',
      atlas_global_app_config_v1: '{corrupt json',
      visitor_markers_gta6: '{"ok":true}',
    };
    const keys = Object.keys(data);
    const mockStorage = {
      get length() {
        return keys.length;
      },
      key: (i: number) => keys[i] ?? null,
      getItem: (k: string) => data[k] ?? null,
    } as unknown as Storage;

    expect(findCorruptNonArmaStorageKeys(mockStorage)).toEqual(['atlas_global_app_config_v1']);
  });

  it('applies Admin AI config patches cleanly', () => {
    const patched = applyAiPatchToGlobalConfig(
      { ...DEFAULT_GLOBAL_APP_CONFIG, filterBarEnabled: true, mapQuickMenuEnabled: true },
      {
        cleanMapPreset: true,
        sections: { qaTab: false },
        disableGameIds: ['rdr2'],
      },
    );
    expect(patched.filterBarEnabled).toBe(false);
    expect(patched.mapQuickMenuEnabled).toBe(false);
    expect(patched.sections.qaTab).toBe(false);
    expect(patched.disabledGameIds).toEqual(['rdr2']);
  });
});
