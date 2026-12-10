import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ACTIVE_GAME_STORAGE_KEY,
  ARMA_STORAGE_PREFIX,
  canonicalizeMapForGame,
  DEFAULT_GAME_ID,
  getMarkerVerificationStatus,
  getScopedStorageKey,
  loadActiveGameId,
  loadFoundMarkerIds,
  loadScopedJson,
  mergeGameMapsWithoutDuplicates,
  normalizeGameSlug,
  saveActiveGameId,
  saveScopedJson,
  shouldAutoDeleteMarker,
  toggleFoundMarkerId,
} from './gameIsolation';
import { StorageService } from './storageService';
import { grantStorage } from './storageConsent';
import { COMMUNITY_CATEGORIES, GAMES_REGISTRY } from '../data/games';
import {
  computeNormalizedBounds,
  isGoogleRedirectUrl,
  probeIframeSource,
  resolveBestMapSourceWithFallback,
  sanitizeBackupSources,
  sanitizeInternalOrDirectUrl,
  unwrapGoogleRedirectUrl,
  validateExternalMapUrl,
  validateIframeEmbedUrl,
  validateMarkerImageUrl,
} from './mapImageService';
import {
  checkBrowserSubmissionRateLimit,
  evaluateMarkerSubmissionRules,
} from './aiModeratorService';
import {
  buildAtlasDriveSnapshot,
  DEFAULT_MEDIA_CDN_SETTINGS,
  loadOwnerMediaCdnSettings,
  saveOwnerMediaCdnSettings,
} from './storageMeshService';
import {
  buildMarkersExportJson,
  buildStaticGamesCatalogJson,
  buildStaticMapFileJson,
  parseAdSenseSnippet,
  parseBulkSecretsAndTreasuresJson,
  parseImportedMarkersJson,
} from './platformCatalogService';
import {
  GameMapPackage,
  importAndMergeGameSecrets,
  resolveWorkingMapSource,
  secretMarkerToCommunityMarker,
  secretMarkerToSecretGuide,
} from './silentMapImporter';
import {
  autoPushToGitHub,
  autoVerifyPlayerMarker,
  shortHeadlinesToGameNewsItems,
  validateAndNormalizeGitHubPat,
} from './aiCuratorAndSync';
import { generateContentWithResilientRetry } from './geminiAdminService';
import {
  AUTOPILOT_6H_INTERVAL_MS,
  autoHealMapFailureWithGemini,
  autoReplyToQuestionWithGemini,
  buildAutoSortedGameOrder,
  canRunBackgroundAutopilotSweep,
  clearAiAutopilotLog,
  getAutopilotScheduleInfo,
  isAiAutopilotReady,
  loadAiAutopilotLog,
  loadAiAutopilotSettings,
  markBackgroundAutopilotSweepNow,
  runAutonomousGamesAndRanking,
  saveAiAutopilotSettings,
} from './aiAutopilotService';
import {
  buildGuardrailsSystemPromptBlock,
  loadPlatformGuardrails,
  savePlatformGuardrails,
} from './platformGuardrailsService';
import {
  agentKeyManager,
  callGeminiWithAgentFallback,
  maskApiKey,
} from './agentKeyManager';
import {
  clearIsolatedKeysLocal,
  decryptKeysFromVault,
  encryptKeysForVault,
  getIsolatedKeys,
  resolveChannelKeyCandidates,
  saveIsolatedKeys,
} from './strictIsolatedAgentHub';
import {
  clearResolvedSupervisorIssues,
  loadSupervisorIssues,
  resolveTargetChannel,
  saveSupervisorIssues,
  updateSupervisorIssueStatus,
} from './supervisorAgent';
import {
  approveMeetingRoomSolution,
  deleteMeetingRoomSession,
  loadMeetingRoomHistory,
  normalizeMeetingSession,
} from './aiMeetingRoom';
import {
  escalateIncidentToMeetingRoom,
  pickAgentsForDomain,
} from './supervisorMeetingBridge';
import { autoImportCompleteGame } from './autonomousSiteController';
import {
  clearSectionLogs,
  createCustomAiSection,
  deleteCustomAiSection,
  getAllAiSections,
  loadSectionLogs,
  sendSectionChatCommand,
  updateCustomAiSection,
} from './aiSectionWorkspaceService';
import {
  addAnswerToLocalQuestion,
  addVisitorMarker,
  addVisitorQuestion,
  addVisitorRoute,
  addVisitorTip,
  adsConfigToSlotList,
  buildSampleSecretsTreasuresJson,
  buildStaticNewsJson,
  computeExplorerLeaderboard,
  computeGitHubSyncHealth,
  fetchMultiSourceMapFeeds,
  generateMathCaptcha,
  getStaticMapJsonPath,
  importLocalGameSecretsBatch,
  importVisitorMarkersBatch,
  importVisitorRoutesBatch,
  loadLastLocalMutationAtMs,
  loadLocalAdSlots,
  loadLocalGameQuestions,
  loadLocalGameSecrets,
  loadOwnerGeminiKey,
  loadOwnerGitHubSyncStatus,
  loadOwnerGitHubToken,
  loadVisitorMarkers,
  loadVisitorRoutes,
  loadVisitorTips,
  loadVisitorVotes,
  markLocalCatalogMutation,
  mergeExplorationRoutes,
  mergeGameQuestions,
  mergeGameSecretGuides,
  mergeMapMarkers,
  mergeNewsItems,
  normalizeNewsItem,
  parseImportedMarkersCsv,
  resetPlatformMultiGameData,
  resolveRelativeAssetUrl,
  sanitizeDirectLinkUrl,
  saveLocalAdSlots,
  saveOwnerGeminiKey,
  saveOwnerGitHubSyncStatus,
  saveOwnerGitHubToken,
  toggleVisitorVote,
} from './staticDataService';
import {
  getCategoryLabel,
  getNewsCategoryLabel,
  getPlatformText,
  isRtlLocale,
  loadPlatformLocale,
  normalizeBriefHeadline,
  pickLocalizedText,
  PLATFORM_LOCALES,
  savePlatformLocale,
  syncDocumentLocale,
} from '../i18n';
import {
  buildPlatformPublishFiles,
  publishRepoFilesAtomically,
} from './githubSyncService';
import {
  DEFAULT_EXPLORE_QUICK_UI,
  getThemeCssVariables,
  loadExploreQuickUi,
  resetExploreQuickUi,
  resolveGameTheme,
  saveExploreQuickUi,
} from './gameThemeService';
import {
  DEFAULT_CIRCUIT_CONFIG,
  FailoverSwitchEvent,
  getCircuitRecord,
  isSourceAllowedByCircuit,
  recordProviderFailure,
  recordProviderSuccess,
  resetAllCircuitBreakers,
  subscribeCircuitFailover,
} from './multiSourceService';
import {
  importGameDataFromUrl,
  loadSavedImportUrls,
  removeSavedImportUrlForGame,
  saveImportUrlForGame,
  unwrapAndSanitizeUrl,
} from './urlAutoImporter';
import { formatFirebaseAuthError } from '../firebase';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('Multi-Game Strict Isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAllCircuitBreakers();
  });

  it('defaults active game to arma_reforger and remembers last selected game', () => {
    const validIds = GAMES_REGISTRY.map((g) => g.id);
    expect(loadActiveGameId(validIds)).toBe(DEFAULT_GAME_ID);
    expect(loadActiveGameId(validIds)).toBe('arma_reforger');

    saveActiveGameId('gta6');
    expect(localStorage.getItem(ACTIVE_GAME_STORAGE_KEY)).toBe('gta6');
    expect(loadActiveGameId(validIds)).toBe('gta6');

    // Invalid stored value safely falls back to arma_reforger
    localStorage.setItem(ACTIVE_GAME_STORAGE_KEY, 'unknown_game');
    expect(loadActiveGameId(validIds)).toBe('arma_reforger');
  });

  it('generates distinct scoped storage keys per gameId + mapId without touching arma_reforger_fcs_*', () => {
    const k1 = getScopedStorageKey('gta6', 'leonida', 'filters');
    const k2 = getScopedStorageKey('gta6', 'vice_city', 'filters');
    const k3 = getScopedStorageKey('future_game', 'leonida', 'filters');

    expect(k1).toBe('game_gta6_map_leonida_filters_v1');
    expect(k2).toBe('game_gta6_map_vice_city_filters_v1');
    expect(k3).toBe('game_future_game_map_leonida_filters_v1');
    expect(k1.startsWith(ARMA_STORAGE_PREFIX)).toBe(false);
    expect(new Set([k1, k2, k3]).size).toBe(3);
  });

  it('preserves Arma Reforger settings and markers when GTA 6 scoped data is written', () => {
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-m1',
        name: 'Everon OP',
        x: 4200,
        z: 5100,
        color: '#38bdf8',
        category: 'observation',
        createdAt: 1700000000000,
      },
    ]);

    saveScopedJson('gta6', 'leonida', 'filters', { category: 'treasure', status: 'verified' });
    saveScopedJson('future_game', 'map_two', 'filters', { category: 'secret', status: 'all' });

    const armaMarkers = StorageService.loadMarkers();
    expect(armaMarkers).toHaveLength(1);
    expect(armaMarkers[0].id).toBe('arma-m1');
    expect(armaMarkers[0].x).toBe(4200);

    expect(loadScopedJson('gta6', 'leonida', 'filters', null)).toEqual({
      category: 'treasure',
      status: 'verified',
    });
    expect(loadScopedJson('future_game', 'map_two', 'filters', null)).toEqual({
      category: 'secret',
      status: 'all',
    });
  });

  it('computes player verification status badges and auto-delete thresholds accurately', () => {
    expect(getMarkerVerificationStatus(0, 0)).toBe('pending');
    expect(getMarkerVerificationStatus(4, 0)).toBe('pending');
    expect(getMarkerVerificationStatus(5, 0)).toBe('verified');
    expect(getMarkerVerificationStatus(5, 2)).toBe('verified'); // 5/7 = 71.4% >= 70%
    expect(getMarkerVerificationStatus(5, 3)).toBe('pending');  // 5/8 = 62.5% < 70%
    expect(getMarkerVerificationStatus(2, 2)).toBe('disputed');
    expect(getMarkerVerificationStatus(0, 2)).toBe('disputed');

    expect(shouldAutoDeleteMarker(0, 2)).toBe(false);
    expect(shouldAutoDeleteMarker(0, 3)).toBe(true);
    expect(shouldAutoDeleteMarker(1, 3)).toBe(false); // net -2, not -3
    expect(shouldAutoDeleteMarker(1, 4)).toBe(true);  // net -3
    expect(shouldAutoDeleteMarker(0, 5, true)).toBe(false); // pinned markers protected
  });

  it('includes GTA 6 Leonida map config with exact aspect ratio and zero mortar tools', () => {
    const gta6 = GAMES_REGISTRY.find((g) => g.id === 'gta6');
    expect(gta6).toBeDefined();
    expect(gta6?.mode).toBe('community_explore');
    expect(gta6?.maps?.[0].mapId).toBe('leonida');
    expect(gta6?.maps?.[0].coordWidth).toBe(5775);
    expect(gta6?.maps?.[0].coordHeight).toBe(7900);
  });

  it('validates external and relative map URLs safely while enforcing XYZ tile placeholders', () => {
    expect(validateExternalMapUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateExternalMapUrl('data:image/png;base64,abc').valid).toBe(false);
    expect(validateExternalMapUrl('../secret/map.png').valid).toBe(false);
    expect(validateExternalMapUrl('https://cdn.example.com/map-4k.jpg').valid).toBe(true);
    expect(validateExternalMapUrl('./assets/leonida_map_web.jpg').valid).toBe(true);
    expect(validateExternalMapUrl('./maps/gta6/leonida/{z}/{x}/{y}.png', true).valid).toBe(true);
    expect(validateExternalMapUrl('./maps/gta6/leonida/0/0/0.png', true).valid).toBe(false);
    expect(validateExternalMapUrl('https://cdn.example.com/tiles/0/0/0.png', true).valid).toBe(false);
    expect(validateExternalMapUrl('https://cdn.example.com/tiles/{z}/{x}/{y}.webp', true).valid).toBe(true);
  });

  it('resolves relative asset URLs and static map JSON paths consistently', () => {
    expect(getStaticMapJsonPath('gta6', 'leonida')).toBe('./data/maps/gta6_leonida.json');
    expect(getStaticMapJsonPath('gta6', 'leonida', './data/maps/custom.json')).toBe('./data/maps/custom.json');
    expect(resolveRelativeAssetUrl('./data/games.json')).toMatch(/data\/games\.json$/);
    expect(resolveRelativeAssetUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png');
  });

  it('stores visitor markers and votes per (gameId, mapId) in LocalStorage without colliding with Arma', () => {
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-keep',
        name: 'Arland Mortar',
        x: 1200,
        z: 3400,
        color: '#38bdf8',
        category: 'observation',
        createdAt: 1700000000000,
      },
    ]);

    const added = addVisitorMarker({
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Hidden Crate',
      description: 'Under the pier',
      accessGuide: 'Swim from east dock',
      imageUrl: 'https://cdn.example.com/crate.jpg',
      category: 'treasure',
      x: 1500,
      z: 2200,
    });

    expect(loadVisitorMarkers('gta6', 'leonida')).toHaveLength(1);
    expect(loadVisitorMarkers('gta6', 'vice_city')).toHaveLength(0);

    // Single-vote lock per visitor per marker
    const voteRes = toggleVisitorVote('gta6', 'leonida', added.id, 'confirm');
    expect(voteRes.nextVote).toBe('confirm');
    expect(voteRes.locked).toBe(false);
    const secondVote = toggleVisitorVote('gta6', 'leonida', added.id, 'reject');
    expect(secondVote.locked).toBe(true);
    expect(secondVote.nextVote).toBe('confirm');
    expect(loadVisitorVotes('gta6', 'leonida')[added.id]).toBe('confirm');

    const tip = addVisitorTip({
      gameId: 'gta6',
      mapId: 'leonida',
      markerId: added.id,
      text: 'Bring a flashlight inside the tunnel',
      authorName: 'Scout',
    });
    expect(tip.text).toContain('flashlight');
    expect(loadVisitorTips('gta6', 'leonida', added.id)).toHaveLength(1);

    const merged = mergeMapMarkers([], [], loadVisitorMarkers('gta6', 'leonida'), loadVisitorVotes('gta6', 'leonida'));
    expect(merged).toHaveLength(1);
    expect(merged[0].confirmCount).toBe(1);
    expect(merged[0].accessGuide).toBe('Swim from east dock');

    // Auto-delete at net -3 during merge
    const doomed = addVisitorMarker({
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Fake Glitch',
      description: 'Spam spot',
      category: 'secret',
      x: 100,
      z: 100,
    });
    const afterSpamVote = mergeMapMarkers(
      [],
      [],
      [{ ...doomed, confirmCount: 0, rejectCount: 2 }],
      { [doomed.id]: 'reject' },
    );
    expect(afterSpamVote.some((m) => m.id === doomed.id)).toBe(false);

    // Arma Reforger tactical data untouched
    expect(StorageService.loadMarkers()).toHaveLength(1);
    expect(StorageService.loadMarkers()[0].id).toBe('arma-keep');
  });

  it('auto-normalizes uploaded map bounds while preserving exact aspect ratio', () => {
    const portrait = computeNormalizedBounds(2888, 3950, 7900);
    expect(portrait.coordHeight).toBe(7900);
    expect(portrait.coordWidth).toBe(5776);

    const landscape = computeNormalizedBounds(4000, 2000, 8000);
    expect(landscape.coordWidth).toBe(8000);
    expect(landscape.coordHeight).toBe(4000);
  });

  it('exports and imports community markers JSON and builds GitHub Pages catalog/map files', () => {
    const sampleMarker = {
      id: 'm1',
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Secret Bunker',
      description: 'North bridge underpass',
      accessGuide: 'Enter via broken grate on the north bank',
      imageUrl: 'https://cdn.example.com/bunker.jpg',
      pinned: true,
      category: 'secret' as const,
      x: 1200,
      z: 4500,
      authorUid: 'u1',
      authorName: 'Explorer',
      confirmCount: 5,
      rejectCount: 0,
      createdAtMs: 1700000000000,
      updatedAtMs: 1700000000000,
    };

    const json = buildMarkersExportJson('gta6', 'leonida', [sampleMarker]);

    const parsed = parseImportedMarkersJson(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      title: 'Secret Bunker',
      description: 'North bridge underpass',
      accessGuide: 'Enter via broken grate on the north bank',
      imageUrl: 'https://cdn.example.com/bunker.jpg',
      pinned: true,
      category: 'secret',
      x: 1200,
      z: 4500,
    });

    const gta6 = GAMES_REGISTRY.find((g) => g.id === 'gta6')!;
    const catalogJson = JSON.parse(
      buildStaticGamesCatalogJson(GAMES_REGISTRY, ['arma_reforger', 'gta6'], {
        enabled: true,
        mode: 'adsense',
        placement: 'bottom_strip',
        title: 'Sponsor',
        imageUrl: '',
        linkUrl: '',
        adClient: 'ca-pub-1234567890123456',
        adSlot: '9876543210',
      }),
    );
    expect(catalogJson.schemaVersion).toBe(1);
    expect(catalogJson.gameOrder).toEqual(['arma_reforger', 'gta6']);
    expect(catalogJson.adsConfig.enabled).toBe(true);
    expect(catalogJson.adsConfig.adClient).toBe('ca-pub-1234567890123456');
    const exportedGta6 = catalogJson.games.find((g: { id: string }) => g.id === 'gta6');
    expect(exportedGta6.maps[0].dataFile).toBe('./data/maps/gta6_leonida.json');

    const mapJson = JSON.parse(buildStaticMapFileJson(gta6.maps![0], [sampleMarker]));
    expect(mapJson.schemaVersion).toBe(1);
    expect(mapJson.gameId).toBe('gta6');
    expect(mapJson.mapId).toBe('leonida');
    expect(mapJson.markers).toHaveLength(1);
    expect(mapJson.markers[0].sourceScope).toBe('static');
    expect(mapJson.markers[0].accessGuide).toBe('Enter via broken grate on the north bank');
    expect(mapJson.markers[0].pinned).toBe(true);
  });

  it('validates marker preview images, math captcha, and AdSense snippets safely', () => {
    expect(validateMarkerImageUrl('').valid).toBe(true);
    expect(validateMarkerImageUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateMarkerImageUrl('data:text/html;base64,PHNjcmlwdD4=').valid).toBe(false);
    expect(validateMarkerImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==').valid).toBe(true);
    expect(validateMarkerImageUrl('https://cdn.example.com/preview.webp').valid).toBe(true);

    const captcha = generateMathCaptcha();
    expect(captcha.prompt).toContain('=');
    expect(Number.isInteger(captcha.answer)).toBe(true);

    const parsedAd = parseAdSenseSnippet(
      '<ins class="adsbygoogle" data-ad-client="ca-pub-1234567890123456" data-ad-slot="1122334455"></ins>',
    );
    expect(parsedAd).toEqual({
      adClient: 'ca-pub-1234567890123456',
      adSlot: '1122334455',
    });
    expect(parseAdSenseSnippet('<script>alert(1)</script>')).toBeNull();
  });

  it('parses RFC-4180 CSV markers with quoted commas, clamps coordinates, and rejects invalid CSV', () => {
    const csv = [
      'title,category,x,z,description,accessGuide,imageUrl,pinned',
      '"Hidden Vault, North",treasure,1450.5,3200.25,"Under the bridge, enter quietly","Swim east",https://cdn.example.com/v.jpg,true',
      'Out of Bounds Spot,secret,15000,-200,Clamped coords,,./assets/previews/vice_city.jpg,false',
    ].join('\n');

    const rows = parseImportedMarkersCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      title: 'Hidden Vault, North',
      category: 'treasure',
      x: 1450.5,
      z: 3200.25,
      description: 'Under the bridge, enter quietly',
      accessGuide: 'Swim east',
      imageUrl: 'https://cdn.example.com/v.jpg',
      pinned: true,
    });
    expect(rows[1].x).toBe(10000);
    expect(rows[1].z).toBe(0);

    // Headerless fallback
    const headerless = parseImportedMarkersCsv('Secret Garage,rare_vehicle,2100,4300,Behind warehouse');
    expect(headerless).toHaveLength(1);
    expect(headerless[0].category).toBe('rare_vehicle');

    expect(() => parseImportedMarkersCsv('')).toThrow();
    expect(() => parseImportedMarkersCsv('title,category,x,z\nA,secret,bad,100')).toThrow();
  });

  it('validates HTTPS iframe embed URLs and blocks loopback or private network addresses', () => {
    expect(validateIframeEmbedUrl('https://mapgenie.io/red-dead-redemption-2/maps/world?embed=light').valid).toBe(true);
    expect(validateIframeEmbedUrl('http://mapgenie.io/elden-ring/maps/the-lands-between').valid).toBe(false);
    expect(validateIframeEmbedUrl('https://localhost:3000/map').valid).toBe(false);
    expect(validateIframeEmbedUrl('https://127.0.0.1/internal').valid).toBe(false);
    expect(validateIframeEmbedUrl('https://192.168.1.50/admin').valid).toBe(false);
    expect(validateIframeEmbedUrl('javascript:alert(1)').valid).toBe(false);
  });

  it('stores and merges scoped exploration routes per (gameId, mapId) without affecting Arma', () => {
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-route-safe',
        name: 'Everon Battery',
        x: 3100,
        z: 4200,
        color: '#38bdf8',
        category: 'friendly',
        createdAt: 1700000000000,
      },
    ]);

    const r1 = addVisitorRoute({
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Leonida Treasure Loop',
      description: 'Fast 4-spot loop',
      markerIds: ['m1', 'm2', 'm3', 'm4', 'm2'],
      authorName: 'ScoutOne',
    });
    expect(r1.markerIds).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(loadVisitorRoutes('gta6', 'leonida')).toHaveLength(1);
    expect(loadVisitorRoutes('rdr2', 'world')).toHaveLength(0);

    const merged = mergeExplorationRoutes(
      [{ ...r1, id: 'rt_static', title: 'Static Loop', sourceScope: 'static' }],
      [{ ...r1, id: 'rt_cloud', title: 'Cloud Loop', sourceScope: 'cloud' }],
      loadVisitorRoutes('gta6', 'leonida'),
    );
    expect(merged).toHaveLength(3);
    expect(StorageService.loadMarkers()).toHaveLength(1);
  });

  it('computes Explorer Points leaderboard (+10 verified, +2 active, +1 per tip)', () => {
    const board = computeExplorerLeaderboard([
      {
        id: 'm1',
        gameId: 'gta6',
        mapId: 'leonida',
        title: 'Spot 1',
        description: '',
        category: 'treasure',
        x: 100,
        z: 100,
        authorUid: 'u_alpha',
        authorName: 'Alpha',
        confirmCount: 5,
        rejectCount: 0,
        tipsCount: 2,
        createdAtMs: 100,
        updatedAtMs: 100,
      },
      {
        id: 'm2',
        gameId: 'gta6',
        mapId: 'leonida',
        title: 'Spot 2',
        description: '',
        category: 'secret',
        x: 200,
        z: 200,
        authorUid: 'u_beta',
        authorName: 'Beta',
        confirmCount: 2,
        rejectCount: 0,
        tipsCount: 1,
        createdAtMs: 100,
        updatedAtMs: 100,
      },
    ]);

    expect(board[0].authorName).toBe('Alpha');
    expect(board[0].points).toBe(12); // 10 verified + 2 tips
    expect(board[0].verifiedCount).toBe(1);
    expect(board[1].authorName).toBe('Beta');
    expect(board[1].points).toBe(3); // 2 active + 1 tip
  });

  it('supports multi-slot Ads CRUD persistence across placements', () => {
    const saved = saveLocalAdSlots([
      {
        id: 'slot_landing',
        enabled: true,
        mode: 'banner',
        placement: 'landing',
        title: 'Landing Sponsor',
        imageUrl: 'https://cdn.example.com/b1.jpg',
        linkUrl: 'https://example.com/1',
        adClient: '',
        adSlot: '',
      },
      {
        id: 'slot_hub',
        enabled: true,
        mode: 'adsense',
        placement: 'game_hub',
        title: 'Hub Ad',
        imageUrl: '',
        linkUrl: '',
        adClient: 'ca-pub-1234567890123456',
        adSlot: '4455667788',
      },
    ]);

    expect(saved).toHaveLength(2);
    const loaded = loadLocalAdSlots();
    expect(loaded).toHaveLength(2);
    expect(loaded[0].placement).toBe('landing');
    expect(loaded[1].placement).toBe('game_hub');

    const roundTrip = adsConfigToSlotList({
      enabled: true,
      mode: 'banner',
      placement: 'bottom_strip',
      title: 'Legacy',
      imageUrl: 'https://cdn.example.com/legacy.jpg',
      linkUrl: '',
      adClient: '',
      adSlot: '',
    });
    expect(roundTrip).toHaveLength(1);
    expect(roundTrip[0].placement).toBe('bottom_strip');
  });

  it('verifies 16-game built-in registry, genres/guides coverage, and 6-region GTA 6 Leonida seed data', () => {
    expect(GAMES_REGISTRY.length).toBeGreaterThanOrEqual(16);
    expect(GAMES_REGISTRY[0].id).toBe('arma_reforger');
    expect(GAMES_REGISTRY[0].mode).toBe('tactical_fcs');

    const genres = new Set(GAMES_REGISTRY.map((g) => g.genre));
    expect(genres.has('open_world')).toBe(true);
    expect(genres.has('action_rpg')).toBe(true);
    expect(genres.has('survival_classic')).toBe(true);

    const exploreBuiltIns = GAMES_REGISTRY.filter((g) => g.mode === 'community_explore');
    expect(exploreBuiltIns.length).toBeGreaterThanOrEqual(15);
    for (const game of exploreBuiltIns) {
      expect(game.maps?.length || 0).toBeGreaterThanOrEqual(1);
      expect(game.secrets?.length || 0).toBeGreaterThanOrEqual(1);
      expect(game.settingsGuide?.length || 0).toBeGreaterThanOrEqual(1);
    }

    const leonidaJsonPath = path.resolve(process.cwd(), 'public/data/maps/gta6_leonida.json');
    const raw = JSON.parse(fs.readFileSync(leonidaJsonPath, 'utf-8'));
    expect(raw.markers.length).toBeGreaterThanOrEqual(6);
    expect(raw.routes.length).toBeGreaterThanOrEqual(1);
    const combinedText = raw.markers.map((m: { title: string; description: string }) => `${m.title} ${m.description}`).join(' ');
    for (const region of ['Vice City', 'Leonida Keys', 'Grassrivers', 'Port Gellhorn', 'Ambrosia', 'Kalaga']) {
      expect(combinedText).toContain(region);
    }
  });

  it('supports full 6-language i18n (ar, en, fr, es, tr, ru), RTL detection, and localized news lookup', () => {
    expect(PLATFORM_LOCALES.map((l) => l.code)).toEqual(['ar', 'en', 'fr', 'es', 'tr', 'ru']);
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('fr')).toBe(false);
    expect(isRtlLocale('tr')).toBe(false);
    expect(isRtlLocale('ru')).toBe(false);

    for (const loc of ['ar', 'en', 'fr', 'es', 'tr', 'ru'] as const) {
      savePlatformLocale(loc);
      expect(loadPlatformLocale()).toBe(loc);
      const strings = getPlatformText(loc);
      expect(strings.newsSectionTitle.length).toBeGreaterThan(4);
      expect(getCategoryLabel('treasure', loc).length).toBeGreaterThan(2);
      expect(getCategoryLabel('weapon', loc).length).toBeGreaterThan(2);
      expect(getNewsCategoryLabel('event', loc).length).toBeGreaterThan(2);
    }

    expect(
      pickLocalizedText({ en: 'English Title', ar: 'عنوان عربي', tr: 'Türkçe Başlık', ru: 'Русский заголовок' }, 'ru'),
    ).toBe('Русский заголовок');
    expect(
      pickLocalizedText({ en: 'English Title', ar: 'عنوان عربي' }, 'es'),
    ).toBe('English Title');
  });

  it('sanitizes multi-source backups, silently fails over to valid backup, and dedupes multi-JSON feeds', async () => {
    const backups = sanitizeBackupSources([
      { sourceType: 'image_url', sourceUrl: 'javascript:alert(1)' },
      { sourceType: 'iframe_embed', sourceUrl: 'http://insecure.example.com' },
      { sourceType: 'image_url', sourceUrl: 'https://cdn.example.com/primary_mirror.jpg' },
      { sourceType: 'image_url', sourceUrl: 'https://cdn.example.com/primary_mirror.jpg' },
      { sourceType: 'xyz_tiles', sourceUrl: './maps/gta6/leonida/{z}/{x}/{y}.png' },
    ]);
    expect(backups).toHaveLength(2);
    expect(backups[0].sourceType).toBe('image_url');
    expect(backups[1].sourceType).toBe('xyz_tiles');

    // Silent fallback when primary fails image load and backup succeeds
    const origImage = globalThis.Image;
    class MockProbeImage {
      referrerPolicy = '';
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(val: string) {
        setTimeout(() => {
          if (val.includes('broken')) {
            this.naturalWidth = 0;
            this.onerror?.();
          } else {
            this.naturalWidth = 2048;
            this.onload?.();
          }
        }, 0);
      }
    }
    globalThis.Image = MockProbeImage as unknown as typeof Image;

    try {
      const resolved = await resolveBestMapSourceWithFallback(
        {
          gameId: 'gta6',
          mapId: 'leonida',
          name: 'Leonida',
          nameAr: 'ليونيدا',
          sourceType: 'image_url',
          imageUrl: 'https://broken.example.com/map.jpg',
          sourceUrl: 'https://broken.example.com/map.jpg',
          backupSources: [
            { sourceType: 'image_url', sourceUrl: './assets/leonida_map_web.jpg' },
          ],
          coordWidth: 5775,
          coordHeight: 7900,
          description: '',
          descriptionAr: '',
        },
        resolveRelativeAssetUrl,
      );
      expect(resolved).not.toBeNull();
      expect(resolved?.usedBackupIndex).toBe(0);
      expect(resolved?.sourceUrl).toMatch(/leonida_map_web\.jpg$/);
    } finally {
      globalThis.Image = origImage;
    }

    // Multi-JSON feed fetch & duplicate ID/coord removal
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('feed2')) {
        return new Response(
          JSON.stringify({
            schemaVersion: 1,
            gameId: 'gta6',
            mapId: 'leonida',
            markers: [
              { id: 'm_dup', title: 'Secret Vault', category: 'treasure', x: 500, z: 600, description: '', authorUid: 'a', authorName: 'A', confirmCount: 1, rejectCount: 0, createdAtMs: 1, updatedAtMs: 1 },
              { id: 'm_new', title: 'Coral Cave', category: 'secret', x: 900, z: 1200, description: 'Underwater', authorUid: 'b', authorName: 'B', confirmCount: 2, rejectCount: 0, createdAtMs: 2, updatedAtMs: 2 },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          schemaVersion: 1,
          gameId: 'gta6',
          mapId: 'leonida',
          markers: [
            { id: 'm_dup', title: 'Secret Vault', category: 'treasure', x: 500, z: 600, description: '', authorUid: 'a', authorName: 'A', confirmCount: 1, rejectCount: 0, createdAtMs: 1, updatedAtMs: 1 },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const multi = await fetchMultiSourceMapFeeds(
        'gta6',
        'leonida',
        './data/maps/gta6_leonida.json',
        ['https://cdn.example.com/feed2.json'],
      );
      expect(multi.loadedFeedsCount).toBe(2);
      expect(multi.markers.map((m) => m.id)).toEqual(['m_dup', 'm_new']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('keeps owner Gemini key and GitHub PAT strictly in owner vault outside public exports and resets', async () => {
    saveOwnerGeminiKey('AIzaSyTestOwnerSecret123');
    saveOwnerGitHubToken('ghp_TestOwnerPatSecret456');

    const newsItem = normalizeNewsItem({
      id: 'n1',
      gameId: 'gta6',
      category: 'event',
      title: { en: 'Leonida Weekend', ar: 'فعالية ليونيدا' },
      summary: { en: 'Double secrets hunt', ar: 'بحث مضاعف عن الأسرار' },
      publishedAt: '2026-12-05',
      pinned: true,
    });
    expect(newsItem).not.toBeNull();
    const mergedNews = mergeNewsItems(newsItem ? [newsItem] : [], [], []);
    expect(mergedNews).toHaveLength(1);

    const staticNewsJson = buildStaticNewsJson(mergedNews);
    const staticCatalogJson = buildStaticGamesCatalogJson(GAMES_REGISTRY, ['arma_reforger', 'gta6']);
    expect(staticNewsJson).not.toContain('AIzaSyTestOwnerSecret123');
    expect(staticCatalogJson).not.toContain('ghp_TestOwnerPatSecret456');

    // Public reset clears visitor/game keys without erasing owner secrets vault
    resetPlatformMultiGameData();
    expect(loadOwnerGeminiKey()).toBe('AIzaSyTestOwnerSecret123');
    expect(loadOwnerGitHubToken()).toBe('ghp_TestOwnerPatSecret456');

    // Verify shipped static news.json contains all 5 languages
    const shippedNewsPath = path.resolve(process.cwd(), 'public/data/news.json');
    const shippedNews = JSON.parse(fs.readFileSync(shippedNewsPath, 'utf-8'));
    expect(shippedNews.items.length).toBeGreaterThanOrEqual(4);
    expect(shippedNews.items[0].title.fr).toBeTruthy();
    expect(shippedNews.items[0].title.es).toBeTruthy();
    expect(shippedNews.items[0].title.tr).toBeTruthy();

    // Verify atomic GitHub publish payload construction and mocked Git Data API sequence
    const files = buildPlatformPublishFiles({
      games: GAMES_REGISTRY,
      catalogOrder: ['arma_reforger', 'gta6', 'rdr2', 'elden_ring'],
      newsItems: mergedNews,
    });
    expect(files.map((f) => f.path)).toEqual(['public/data/games.json', 'public/data/news.json']);

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const s = String(url);
      if (s.includes('/git/ref/heads/')) return new Response(JSON.stringify({ object: { sha: 'commit_base' } }), { status: 200 });
      if (s.includes('/git/commits/commit_base')) return new Response(JSON.stringify({ tree: { sha: 'tree_base' } }), { status: 200 });
      if (s.includes('/git/blobs')) return new Response(JSON.stringify({ sha: 'blob_sha' }), { status: 200 });
      if (s.includes('/git/trees')) return new Response(JSON.stringify({ sha: 'tree_new' }), { status: 200 });
      if (s.includes('/git/commits') && init?.method === 'POST') return new Response(JSON.stringify({ sha: 'commit_new_sha', html_url: 'https://github.com/Jafar20gg/GTA6/commit/commit_new_sha' }), { status: 200 });
      return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 });
    }) as typeof fetch;

    try {
      const pubRes = await publishRepoFilesAtomically(
        { owner: 'Jafar20gg', repo: 'GTA6', branch: 'main', autoSyncOnSave: true },
        'ghp_mock_token',
        files,
        'Test atomic publish',
      );
      expect(pubRes.ok).toBe(true);
      expect(pubRes.commitSha).toBe('commit_new_sha');
      expect(pubRes.filesCount).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('resolves distinct per-game visual theme tokens and isolates Explore quick UI state from Arma FCS keys', () => {
    const arma = GAMES_REGISTRY.find((g) => g.id === 'arma_reforger')!;
    const gta6 = GAMES_REGISTRY.find((g) => g.id === 'gta6')!;
    const rdr2 = GAMES_REGISTRY.find((g) => g.id === 'rdr2')!;
    const elden = GAMES_REGISTRY.find((g) => g.id === 'elden_ring')!;

    const armaTheme = resolveGameTheme(arma);
    expect(armaTheme.preset).toBe('arma_tactical');
    expect(armaTheme.accent.toLowerCase()).toBe('#38bdf8');
    expect(armaTheme.radiusCard).toBe('4px');
    expect(armaTheme.isTacticalGrid).toBe(true);

    const gtaTheme = resolveGameTheme(gta6);
    expect(gtaTheme.preset).toBe('gta_vice');
    expect(gtaTheme.accent.toLowerCase()).toBe('#fbbf24');
    expect(gtaTheme.radiusCard).toBe('10px');

    const rdrTheme = resolveGameTheme(rdr2);
    expect(rdrTheme.preset).toBe('rdr_frontier');
    expect(rdrTheme.accent.toLowerCase()).toBe('#ef4444');
    expect(rdrTheme.isDoubleFrame).toBe(true);

    const eldenTheme = resolveGameTheme(elden);
    expect(eldenTheme.preset).toBe('elden_gold');
    expect(eldenTheme.accent.toLowerCase()).toBe('#eab308');
    expect(eldenTheme.radiusCard).toBe('6px');

    const autoCustom = resolveGameTheme({
      id: 'cyberpunk',
      mode: 'community_explore',
      accentColor: '#22d3ee',
      themePreset: 'auto',
    });
    expect(autoCustom.preset).toBe('auto');
    expect(autoCustom.accent).toBe('#22d3ee');
    const cssVars = getThemeCssVariables(autoCustom) as Record<string, string>;
    expect(cssVars['--game-accent']).toBe('#22d3ee');

    // Quick UI settings must remain strictly isolated per non-Arma game and never touch Arma FCS keys
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-quick-safe',
        name: 'Everon OP',
        x: 1111,
        z: 2222,
        color: '#38bdf8',
        category: 'observation',
        createdAt: 1700000000000,
      },
    ]);

    saveExploreQuickUi('gta6', {
      ...DEFAULT_EXPLORE_QUICK_UI,
      showTopBar: false,
      menuButtonPosition: 'bottom-left',
      menuButtonSize: 'lg',
    });

    const loadedGta = loadExploreQuickUi('gta6');
    expect(loadedGta.showTopBar).toBe(false);
    expect(loadedGta.menuButtonPosition).toBe('bottom-left');
    expect(loadedGta.menuButtonSize).toBe('lg');

    // Different game uses default settings
    const loadedRdr = loadExploreQuickUi('rdr2');
    expect(loadedRdr).toEqual(DEFAULT_EXPLORE_QUICK_UI);

    // Confirm scoped storage key does not collide with arma_reforger_fcs_*
    const storedKey = getScopedStorageKey('gta6', 'shell', 'quick_ui');
    expect(storedKey.startsWith(ARMA_STORAGE_PREFIX)).toBe(false);
    expect(localStorage.getItem(storedKey)).toBeTruthy();

    resetExploreQuickUi('gta6');
    expect(loadExploreQuickUi('gta6')).toEqual(DEFAULT_EXPLORE_QUICK_UI);
    expect(StorageService.loadMarkers()).toHaveLength(1);
    expect(StorageService.loadMarkers()[0].id).toBe('arma-quick-safe');
  });

  it('rejects HTTP 404 iframe embeds and fails over silently to local interactive backup', async () => {
    const origFetch = globalThis.fetch;
    const origImage = globalThis.Image;

    globalThis.fetch = vi.fn(async () => new Response('Not Found', { status: 404 })) as typeof fetch;

    class MockOkImage {
      referrerPolicy = '';
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        setTimeout(() => {
          this.naturalWidth = 4096;
          this.onload?.();
        }, 0);
      }
    }
    globalThis.Image = MockOkImage as unknown as typeof Image;

    try {
      const iframeOk = await probeIframeSource('https://mapgenie.io/red-dead-redemption-2/maps/world');
      expect(iframeOk).toBe(false);

      const resolved = await resolveBestMapSourceWithFallback(
        {
          gameId: 'rdr2',
          mapId: 'world',
          name: 'RDR2 World',
          nameAr: 'خريطة RDR2',
          sourceType: 'iframe_embed',
          sourceUrl: 'https://mapgenie.io/red-dead-redemption-2/maps/world',
          imageUrl: 'https://mapgenie.io/red-dead-redemption-2/maps/world',
          backupSources: [
            { sourceType: 'image_url', sourceUrl: './assets/maps/rdr2_world.jpg' },
          ],
          coordWidth: 8000,
          coordHeight: 6000,
          description: '',
          descriptionAr: '',
        },
        resolveRelativeAssetUrl,
      );
      expect(resolved).not.toBeNull();
      expect(resolved?.sourceType).toBe('image_url');
      expect(resolved?.usedBackupIndex).toBe(0);
      expect(resolved?.sourceUrl).toMatch(/rdr2_world\.jpg$/);
    } finally {
      globalThis.fetch = origFetch;
      globalThis.Image = origImage;
    }
  });

  it('enforces hybrid AI rule moderator (bounds, spam, duplicates, rate limit), storage mesh snapshot, and Q&A hub', () => {
    const mapCfg = { coordWidth: 8000, coordHeight: 6000 };
    const existing = [
      {
        id: 'mk_1',
        gameId: 'rdr2',
        mapId: 'world',
        title: 'Limphany Gold Bar',
        description: 'Under the sheriff desk',
        category: 'treasure' as const,
        x: 3200,
        z: 2800,
        authorUid: 'u1',
        authorName: 'Arthur',
        confirmCount: 4,
        rejectCount: 0,
        createdAtMs: 100,
        updatedAtMs: 100,
      },
    ];

    expect(
      evaluateMarkerSubmissionRules(
        { title: 'Out of Bounds', description: 'Invalid spot', x: 9500, z: 100, category: 'secret' },
        existing,
        mapCfg,
      ).decision,
    ).toBe('rejected');

    expect(
      evaluateMarkerSubmissionRules(
        { title: 'Free Coins', description: 'Join https://t.me/spam now', x: 1000, z: 1000, category: 'secret' },
        existing,
        mapCfg,
      ).decision,
    ).toBe('rejected');

    expect(
      evaluateMarkerSubmissionRules(
        { title: 'Limphany Gold Bar', description: 'Sheriff desk gold', x: 3220, z: 2810, category: 'treasure' },
        existing,
        mapCfg,
      ).decision,
    ).toBe('rejected');

    expect(
      evaluateMarkerSubmissionRules(
        { title: 'Border Edge Clue', description: 'Check behind the rocks', x: 40, z: 3000, category: 'mystery' },
        existing,
        mapCfg,
      ).decision,
    ).toBe('pending_review');

    expect(
      evaluateMarkerSubmissionRules(
        { title: 'Mount Shann Sundial', description: 'Panoramic stone circle on summit ridge', x: 1800, z: 2200, category: 'mystery' },
        existing,
        mapCfg,
      ).decision,
    ).toBe('verified');

    // Rate limiter allows 4 in window and rejects 5th
    expect(checkBrowserSubmissionRateLimit(4, 60_000).allowed).toBe(true);
    expect(checkBrowserSubmissionRateLimit(4, 60_000).allowed).toBe(true);
    expect(checkBrowserSubmissionRateLimit(4, 60_000).allowed).toBe(true);
    expect(checkBrowserSubmissionRateLimit(4, 60_000).allowed).toBe(true);
    expect(checkBrowserSubmissionRateLimit(4, 60_000).allowed).toBe(false);

    // Scoped Q&A Hub stays isolated per game
    const q = addVisitorQuestion({ gameId: 'elden_ring', question: 'Where is the somber smithing stone bell bearing 1?' });
    const updatedQ = addAnswerToLocalQuestion({
      gameId: 'elden_ring',
      questionId: q.id,
      text: 'Inside Raya Lucaria Crystal Tunnel in Liurnia.',
      isVerified: false,
    });
    expect(loadLocalGameQuestions('elden_ring')).toHaveLength(1);
    expect(loadLocalGameQuestions('gta6')).toHaveLength(0);
    const mergedQ = mergeGameQuestions([], [], updatedQ);
    expect(mergedQ[0].answers).toHaveLength(1);

    // Media CDN & Google Drive Snapshot builder
    saveOwnerMediaCdnSettings({
      ...DEFAULT_MEDIA_CDN_SETTINGS,
      provider: 'imgbb',
      imgbbApiKey: 'test_imgbb_key',
    });
    expect(loadOwnerMediaCdnSettings().provider).toBe('imgbb');

    const snapshot = buildAtlasDriveSnapshot({
      games: GAMES_REGISTRY,
      newsItems: [],
      markers: existing,
      questions: mergedQ,
    });
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.games.length).toBeGreaterThanOrEqual(16);
    expect(snapshot.markers).toHaveLength(1);
    expect(snapshot.questions).toHaveLength(1);
  });

  it('transitions circuit breaker states (CLOSED -> OPEN -> HALF_OPEN -> CLOSED) and emits failover toast events', async () => {
    resetAllCircuitBreakers();
    const brokenUrl = 'https://broken-primary.example.com/map.jpg';
    const backupUrl = './assets/leonida_map_web.jpg';
    const events: FailoverSwitchEvent[] = [];
    const unsub = subscribeCircuitFailover((evt) => events.push(evt));

    const cfg = { ...DEFAULT_CIRCUIT_CONFIG, failureThreshold: 2, cooldownMs: 5000 };
    const t0 = 1_000_000;

    expect(getCircuitRecord(brokenUrl, t0, cfg).state).toBe('CLOSED');
    expect(isSourceAllowedByCircuit(brokenUrl, t0, cfg)).toBe(true);

    const f1 = recordProviderFailure(brokenUrl, t0, cfg);
    expect(f1.tripped).toBe(false);
    expect(f1.record.state).toBe('CLOSED');

    const f2 = recordProviderFailure(brokenUrl, t0 + 100, cfg);
    expect(f2.tripped).toBe(true);
    expect(f2.record.state).toBe('OPEN');
    expect(isSourceAllowedByCircuit(brokenUrl, t0 + 500, cfg)).toBe(false);

    // After cooldown elapsed, source enters HALF_OPEN and is allowed to probe
    expect(getCircuitRecord(brokenUrl, t0 + 5200, cfg).state).toBe('HALF_OPEN');
    expect(isSourceAllowedByCircuit(brokenUrl, t0 + 5200, cfg)).toBe(true);

    // Recovery on success returns state to CLOSED
    const rec = recordProviderSuccess(brokenUrl);
    expect(rec.state).toBe('CLOSED');
    expect(rec.failureCount).toBe(0);

    // Silent failover skips OPEN source and switches to healthy backup emitting event
    const now = Date.now();
    recordProviderFailure(brokenUrl, now, DEFAULT_CIRCUIT_CONFIG);
    recordProviderFailure(brokenUrl, now + 10, DEFAULT_CIRCUIT_CONFIG);
    expect(isSourceAllowedByCircuit(brokenUrl, now + 20, DEFAULT_CIRCUIT_CONFIG)).toBe(false);

    const probedUrls: string[] = [];
    const origImage = globalThis.Image;
    class MockBackupImage {
      referrerPolicy = '';
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(val: string) {
        probedUrls.push(val);
        setTimeout(() => {
          if (val.includes('broken-primary')) {
            this.onerror?.();
          } else {
            this.naturalWidth = 2048;
            this.onload?.();
          }
        }, 0);
      }
    }
    globalThis.Image = MockBackupImage as unknown as typeof Image;

    try {
      const resolved = await resolveBestMapSourceWithFallback(
        {
          gameId: 'gta6',
          mapId: 'leonida',
          name: 'Leonida',
          nameAr: 'ليونيدا',
          sourceType: 'image_url',
          imageUrl: brokenUrl,
          sourceUrl: brokenUrl,
          backupSources: [{ sourceType: 'image_url', sourceUrl: backupUrl, label: 'Healthy Mirror' }],
          coordWidth: 5775,
          coordHeight: 7900,
          description: '',
          descriptionAr: '',
        },
        resolveRelativeAssetUrl,
      );
      expect(probedUrls).not.toContain(brokenUrl);
      expect(resolved?.usedBackupIndex).toBe(0);
      expect(resolved?.sourceUrl).toMatch(/leonida_map_web\.jpg$/);
      expect(events.length).toBeGreaterThanOrEqual(1);
      expect(events[0].toLabel).toBe('Healthy Mirror');
    } finally {
      globalThis.Image = origImage;
      unsub();
      resetAllCircuitBreakers();
    }
  });

  it('ships complete curated data packs, >=3 backupSources, and custom item visuals for all 15 non-Arma worlds with zero outbound player redirects', () => {
    const arma = GAMES_REGISTRY.find((g) => g.id === 'arma_reforger');
    expect(arma?.mode).toBe('tactical_fcs');
    expect(arma?.storageNamespace).toBe('arma_reforger_fcs');

    const exploreGames = GAMES_REGISTRY.filter((g) => g.mode === 'community_explore');
    expect(exploreGames).toHaveLength(15);

    for (const game of exploreGames) {
      expect((game.secrets || []).length).toBeGreaterThanOrEqual(3);
      for (const secret of game.secrets || []) {
        expect(secret.imageUrl).toBeTruthy();
        expect(secret.unlockSteps.length).toBeGreaterThan(5);
      }
      for (const map of game.maps || []) {
        expect((map.backupSources || []).length).toBeGreaterThanOrEqual(3);
        expect(map.dataFile).toBeTruthy();
        const jsonRel = String(map.dataFile).replace(/^\.\//, 'public/');
        const absPath = path.resolve(process.cwd(), jsonRel);
        expect(fs.existsSync(absPath)).toBe(true);
        const parsed = JSON.parse(fs.readFileSync(absPath, 'utf-8'));
        expect(Array.isArray(parsed.markers)).toBe(true);
        expect(parsed.markers.length).toBeGreaterThanOrEqual(3);
        for (const mk of parsed.markers) {
          expect(mk.imageUrl).toBeTruthy();
          expect(mk.accessGuide).toBeTruthy();
        }
      }
    }

    // Verify changedMaps multi-map GitHub publish deduplicates files cleanly
    const gta6Map = exploreGames.find((g) => g.id === 'gta6')!.maps![0];
    const cyberMap = exploreGames.find((g) => g.id === 'cyberpunk2077')!.maps![0];
    const publishFiles = buildPlatformPublishFiles({
      games: GAMES_REGISTRY,
      catalogOrder: GAMES_REGISTRY.map((g) => g.id),
      newsItems: [],
      changedMap: { mapConfig: gta6Map, markers: [] },
      changedMaps: [
        { mapConfig: gta6Map, markers: [] },
        { mapConfig: cyberMap, markers: [] },
      ],
    });
    expect(publishFiles.map((f) => f.path)).toEqual([
      'public/data/games.json',
      'public/data/news.json',
      'public/data/maps/gta6_leonida.json',
      'public/data/maps/cyberpunk2077_night_city.json',
    ]);

    // Verify player-facing UI components contain zero outbound target="_blank" redirects
    for (const rel of [
      'src/components/NewsFeedSection.tsx',
      'src/components/NewsHeadlinesTicker.tsx',
      'src/components/IframeMapWorkspace.tsx',
      'src/components/AdBannerBar.tsx',
    ]) {
      const code = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
      expect(code).not.toContain('target="_blank"');
    }
  });

  it('tracks GitHub push status, timestamps, and pending local edits accurately', () => {
    // 1. Initial unconfigured state with no token and no local edits
    expect(loadOwnerGitHubSyncStatus()).toBeNull();
    expect(
      computeGitHubSyncHealth({
        syncStatus: null,
        lastMutationMs: 0,
        isSyncing: false,
        hasToken: false,
      }),
    ).toEqual({
      state: 'unconfigured',
      hasUnsyncedChanges: false,
      lastPushMs: null,
      lastSuccessMs: null,
    });

    // 2. Local edit occurs before push -> pending state
    const tMut1 = markLocalCatalogMutation(1_700_000_001_000);
    expect(loadLastLocalMutationAtMs()).toBe(tMut1);
    expect(
      computeGitHubSyncHealth({
        syncStatus: null,
        lastMutationMs: tMut1,
        isSyncing: false,
        hasToken: true,
      }).state,
    ).toBe('pending');

    // 3. Auto push succeeds after local edit -> synced state with commit metadata
    const savedOk = saveOwnerGitHubSyncStatus({
      status: 'success',
      triggerMode: 'auto',
      timestampMs: 1_700_000_005_000,
      commitSha: 'abc1234deadbeef',
      commitUrl: 'https://github.com/Jafar20gg/GTA6/commit/abc1234deadbeef',
      filesCount: 3,
      repoFullName: 'Jafar20gg/GTA6',
      branch: 'main',
    });
    expect(loadOwnerGitHubSyncStatus()?.commitSha).toBe('abc1234deadbeef');
    expect(
      computeGitHubSyncHealth({
        syncStatus: savedOk,
        lastMutationMs: tMut1,
        isSyncing: false,
        hasToken: true,
      }),
    ).toEqual({
      state: 'synced',
      hasUnsyncedChanges: false,
      lastPushMs: 1_700_000_005_000,
      lastSuccessMs: 1_700_000_005_000,
    });

    // 4. Subsequent local edit marks repo as pending push again
    const tMut2 = markLocalCatalogMutation(1_700_000_010_000);
    expect(
      computeGitHubSyncHealth({
        syncStatus: loadOwnerGitHubSyncStatus(),
        lastMutationMs: tMut2,
        isSyncing: false,
        hasToken: true,
      }),
    ).toEqual({
      state: 'pending',
      hasUnsyncedChanges: true,
      lastPushMs: 1_700_000_005_000,
      lastSuccessMs: 1_700_000_005_000,
    });

    // 5. Failed push records error & preserves lastSuccessTimestampMs
    const savedErr = saveOwnerGitHubSyncStatus({
      status: 'error',
      triggerMode: 'auto',
      timestampMs: 1_700_000_012_000,
      error: 'GitHub authentication failed (401).',
      repoFullName: 'Jafar20gg/GTA6',
      branch: 'main',
    });
    expect(savedErr.lastSuccessTimestampMs).toBe(1_700_000_005_000);
    expect(
      computeGitHubSyncHealth({
        syncStatus: savedErr,
        lastMutationMs: tMut2,
        isSyncing: false,
        hasToken: true,
      }),
    ).toEqual({
      state: 'error',
      hasUnsyncedChanges: true,
      lastPushMs: 1_700_000_012_000,
      lastSuccessMs: 1_700_000_005_000,
    });

    // 6. Active push takes precedence with syncing state
    expect(
      computeGitHubSyncHealth({
        syncStatus: savedErr,
        lastMutationMs: tMut2,
        isSyncing: true,
        hasToken: true,
      }).state,
    ).toBe('syncing');
  });

  it('parses bulk Secrets & Treasures JSON bundles, generates local map/guide/route state, dedupes, and protects Arma isolation', () => {
    const bundleJson = JSON.stringify({
      gameId: 'gta6',
      mapId: 'leonida',
      secrets: [
        {
          name: 'Secret Keys Tunnel',
          titleAr: 'نفق المفاتيح السري',
          coords: { x: 2450, y: 3180 },
          whatsHere: 'Subterranean smuggling tunnel beneath the marina.',
          unlockSteps: 'Enter storm drain behind Pier 4.',
          imageUrl: './assets/items/item_secret_bunker.jpg',
          difficulty: 'hard',
          verified: true,
        },
        {
          title: 'Malicious Script Image Secret',
          x: 100,
          z: 100,
          imageUrl: 'javascript:alert(1)',
          description: 'Safe description kept, unsafe image stripped.',
        },
      ],
      treasures: [
        {
          title: 'Cartel Gold Vault',
          titleAr: 'خزنة ذهب الكارتل',
          type: 'gold_vault',
          xPct: 50,
          zPct: 25,
          description: 'Four gold ingots and rare blueprint.',
          howToGet: 'Crack keypad using code from lighthouse desk.',
          imageUrl: 'https://cdn.example.com/vault.jpg',
        },
      ],
      vehicles: [
        {
          title: 'Prototype Vice Supercar',
          position: [4100, 5200],
          description: 'Spawns near midnight outside Ocean View garage.',
        },
      ],
      routes: [
        {
          title: 'Southern Treasures Loop',
          description: 'Covers tunnel and cartel vault.',
          markerIds: ['m1', 'm2'],
        },
      ],
    });

    const parsed = parseBulkSecretsAndTreasuresJson(bundleJson, {
      defaultGameId: 'gta6',
      defaultMapId: 'leonida',
      coordWidth: 8000,
      coordHeight: 6000,
      nowMs: 1_700_000_000_000,
    });

    expect(parsed.gameId).toBe('gta6');
    expect(parsed.mapId).toBe('leonida');
    expect(parsed.breakdown.secretsCount).toBe(2);
    expect(parsed.breakdown.treasuresCount).toBe(1);
    expect(parsed.breakdown.vehiclesCount).toBe(1);
    expect(parsed.breakdown.routesCount).toBe(1);
    expect(parsed.markers).toHaveLength(4);
    expect(parsed.secretGuides).toHaveLength(4);
    expect(parsed.routes).toHaveLength(1);

    // Percent coordinates normalized accurately against 8000x6000
    const vaultMarker = parsed.markers.find((m) => m.title === 'Cartel Gold Vault')!;
    expect(vaultMarker.category).toBe('treasure');
    expect(vaultMarker.x).toBe(4000);
    expect(vaultMarker.z).toBe(1500);
    expect(vaultMarker.accessGuide).toContain('lighthouse');

    // Unsafe image stripped while keeping valid item
    const strippedMarker = parsed.markers.find((m) => m.title === 'Malicious Script Image Secret')!;
    expect(strippedMarker.imageUrl).toBeUndefined();

    // Generate local state structures and ensure repeat imports deduplicate cleanly
    grantStorage();
    importVisitorMarkersBatch('gta6', 'leonida', parsed.markers, 'Atlas Importer', { mode: 'merge' });
    importVisitorMarkersBatch('gta6', 'leonida', parsed.markers, 'Atlas Importer', { mode: 'merge' });
    expect(loadVisitorMarkers('gta6', 'leonida')).toHaveLength(4);

    const secImport1 = importLocalGameSecretsBatch('gta6', parsed.secretGuides, 'merge');
    expect(secImport1.addedCount).toBe(4);
    const secImport2 = importLocalGameSecretsBatch('gta6', parsed.secretGuides, 'merge');
    expect(secImport2.addedCount).toBe(0);
    expect(secImport2.updatedCount).toBe(4);
    expect(loadLocalGameSecrets('gta6')).toHaveLength(4);

    const mergedGuides = mergeGameSecretGuides(
      GAMES_REGISTRY.find((g) => g.id === 'gta6')?.secrets,
      loadLocalGameSecrets('gta6'),
    );
    expect(mergedGuides.some((s) => s.title === 'Cartel Gold Vault')).toBe(true);

    importVisitorRoutesBatch('gta6', 'leonida', parsed.routes, 'merge');
    expect(loadVisitorRoutes('gta6', 'leonida')).toHaveLength(1);

    // Sample template parses cleanly without errors
    const sample = buildSampleSecretsTreasuresJson('rdr2', 'frontier', 6000, 6000);
    const sampleParsed = parseBulkSecretsAndTreasuresJson(sample, {
      defaultGameId: 'rdr2',
      defaultMapId: 'frontier',
    });
    expect(sampleParsed.breakdown.secretsCount).toBe(1);
    expect(sampleParsed.breakdown.treasuresCount).toBe(1);

    // Arma Reforger isolation guard
    expect(() =>
      parseBulkSecretsAndTreasuresJson(JSON.stringify({ gameId: 'arma_reforger', secrets: [{ title: 'Test', x: 1, z: 1 }] }), {
        defaultGameId: 'gta6',
        defaultMapId: 'leonida',
      }),
    ).toThrow(/isolated/i);
    expect(importLocalGameSecretsBatch('arma_reforger', parsed.secretGuides)).toEqual({
      guides: [],
      addedCount: 0,
      updatedCount: 0,
    });
    expect(importVisitorMarkersBatch('arma_reforger', 'everon', parsed.markers)).toEqual([]);
  });

  it('silently resolves working map sources, dedupes secretDataFeeds, normalizes GitHub PATs, and validates all unified GameMapPackage JSON packs', async () => {
    resetAllCircuitBreakers();

    // 1. Silent map source failover via silentMapImporter
    const origImage = globalThis.Image;
    class FailingPrimaryImage {
      referrerPolicy = '';
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(val: string) {
        setTimeout(() => {
          if (val.includes('broken-xyz')) {
            this.onerror?.();
          } else {
            this.naturalWidth = 1024;
            this.onload?.();
          }
        }, 0);
      }
    }
    globalThis.Image = FailingPrimaryImage as unknown as typeof Image;

    try {
      const winner = await resolveWorkingMapSource(
        [
          {
            id: 'broken-primary',
            type: 'xyz_tiles',
            url: 'https://broken-xyz.example.com/{z}/{x}/{y}.webp',
            bounds: [[0, 0], [8000, 8000]],
          },
          {
            id: 'local-hd-fallback',
            type: 'image_overlay',
            url: './assets/leonida_map_web.jpg',
            bounds: [[0, 0], [8000, 8000]],
          },
        ],
        { gameId: 'gta6', mapId: 'leonida', timeoutMs: 300 },
      );
      expect(winner?.id).toBe('local-hd-fallback');
    } finally {
      globalThis.Image = origImage;
      resetAllCircuitBreakers();
    }

    // 2. importAndMergeGameSecrets merges inline + external feeds without duplicate IDs or coordinates
    const origFetch = globalThis.fetch;
    const gtaPkgPath = path.resolve(process.cwd(), 'public/data/games/gta6.json');
    const gtaPkg = JSON.parse(fs.readFileSync(gtaPkgPath, 'utf-8')) as GameMapPackage;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const rawUrl = String(input);
      if (rawUrl.includes('gta6-secrets.json')) {
        return new Response(
          fs.readFileSync(path.resolve(process.cwd(), 'public/data/secrets/gta6-secrets.json'), 'utf-8'),
          { status: 200 },
        );
      }
      if (rawUrl.includes('gta6-vehicles.json')) {
        return new Response(
          fs.readFileSync(path.resolve(process.cwd(), 'public/data/secrets/gta6-vehicles.json'), 'utf-8'),
          { status: 200 },
        );
      }
      if (rawUrl.includes('gta6-treasures.json')) {
        return new Response(
          fs.readFileSync(path.resolve(process.cwd(), 'public/data/secrets/gta6-treasures.json'), 'utf-8'),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const mergedSecrets = await importAndMergeGameSecrets(gtaPkg);
      expect(mergedSecrets.length).toBeGreaterThanOrEqual(7);
      const firstConverted = secretMarkerToCommunityMarker(mergedSecrets[0], 'gta6', 'leonida');
      expect(firstConverted.z).toBe(mergedSecrets[0].y);
      expect(firstConverted.localizedTitle?.ar).toBeTruthy();
      const firstGuide = secretMarkerToSecretGuide(mergedSecrets[0], 'leonida');
      expect(firstGuide.x).toBe(mergedSecrets[0].x);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 3. PAT format normalizer catches uppercase `Ghp_` typo safely without hardcoding tokens
    const patTypo = validateAndNormalizeGitHubPat('Ghp_exampleTokenValueForTesting123456 ');
    expect(patTypo.valid).toBe(true);
    expect(patTypo.wasNormalizedFromCaseTypo).toBe(true);
    expect(patTypo.normalized.startsWith('ghp_')).toBe(true);
    expect(validateAndNormalizeGitHubPat('ghp_bad token spaces').valid).toBe(false);

    // 4. Duplicate proximity rejection (< 25u same category) + headline-only conversion (no outbound linkUrl)
    const dupCheck = await autoVerifyPlayerMarker(
      '',
      gtaPkg.markers[0],
      gtaPkg.markers,
    );
    expect(dupCheck.approved).toBe(false);
    expect(dupCheck.reason).toContain('Duplicate');

    const headlineNews = shortHeadlinesToGameNewsItems([
      {
        id: 'hl_1',
        gameId: 'gta6',
        headlineAr: 'مخبأ جديد في المستنقعات',
        headlineEn: 'New Swamp Vault Spotted',
        publishedAt: '2026-12-07',
        category: 'secret_found',
      },
    ]);
    expect(headlineNews).toHaveLength(1);
    expect(headlineNews[0].linkUrl).toBeFalsy();

    // 5. Atomic autoPushToGitHub commit sequence
    const fetchCalls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      fetchCalls.push(urlStr);
      if (urlStr.includes('/git/ref/heads/')) {
        return new Response(JSON.stringify({ object: { sha: 'commit_base' } }), { status: 200 });
      }
      if (urlStr.includes('/git/commits/commit_base')) {
        return new Response(JSON.stringify({ tree: { sha: 'tree_base' } }), { status: 200 });
      }
      if (urlStr.includes('/git/blobs')) {
        return new Response(JSON.stringify({ sha: 'blob_1' }), { status: 200 });
      }
      if (urlStr.includes('/git/trees')) {
        return new Response(JSON.stringify({ sha: 'tree_next' }), { status: 200 });
      }
      if (urlStr.endsWith('/git/commits')) {
        return new Response(
          JSON.stringify({ sha: 'commit_next', html_url: 'https://github.com/Jafar20gg/GTA6/commit/commit_next' }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    try {
      const pushRes = await autoPushToGitHub({
        owner: 'Jafar20gg',
        repo: 'GTA6',
        branch: 'main',
        token: 'Ghp_exampleTokenValueForTesting123456',
        filePath: 'public/data/games/gta6.json',
        content: JSON.stringify(gtaPkg),
        commitMessage: 'Sync GTA 6 unified pack',
      });
      expect(pushRes.ok).toBe(true);
      expect(pushRes.commitSha).toBe('commit_next');
      expect(fetchCalls.length).toBe(6);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 6. Verify bulk importer parses GameMapPackage directly (localized title/desc objects + y->z + specialty)
    const pkgBulk = parseBulkSecretsAndTreasuresJson(JSON.stringify(gtaPkg), {
      defaultGameId: 'gta6',
      defaultMapId: 'leonida',
    });
    expect(pkgBulk.markers).toHaveLength(3);
    expect(pkgBulk.markers[0].localizedTitle?.ar).toBe('مختبر المستنقع السري');
    expect(pkgBulk.markers[0].accessGuide).toContain('ليونيدا');

    // 7. Verify all unified game JSON packs exist with valid local ./assets paths and zero Arma file
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/data/games/arma_reforger.json'))).toBe(false);
    for (const packName of ['gta6.json', 'rdr2.json', 'elden_ring.json', 'cyberpunk2077.json']) {
      const fullPath = path.resolve(process.cwd(), 'public/data/games', packName);
      expect(fs.existsSync(fullPath)).toBe(true);
      const pack = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as GameMapPackage;
      expect(pack.mapSources.length).toBeGreaterThanOrEqual(2);
      expect(pack.markers.length).toBeGreaterThanOrEqual(2);
      for (const src of pack.mapSources) {
        if (src.url.startsWith('./assets/')) {
          expect(fs.existsSync(path.resolve(process.cwd(), src.url.replace(/^\.\//, 'public/')))).toBe(true);
        }
      }
      for (const mk of pack.markers) {
        if (mk.imageUrl && mk.imageUrl.startsWith('./assets/')) {
          expect(fs.existsSync(path.resolve(process.cwd(), mk.imageUrl.replace(/^\.\//, 'public/')))).toBe(true);
        }
      }
    }
  });

  it('retries Gemini 503 UNAVAILABLE spikes and fails over silently to gemini-3.5-flash-lite', async () => {
    const calledModels: string[] = [];
    const mockAi = {
      models: {
        generateContent: vi.fn(async (req: { model: string }) => {
          calledModels.push(req.model);
          if (req.model === 'gemini-4-hydrogen') {
            throw new Error(
              '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}',
            );
          }
          return { text: '{"ok":true}' };
        }),
      },
    } as unknown as Parameters<typeof generateContentWithResilientRetry>[0];

    const res = await generateContentWithResilientRetry(mockAi, {
      contents: 'test prompt',
    });
    expect(res.text).toBe('{"ok":true}');
    expect(calledModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
    ]);

    const alwaysDownAi = {
      models: {
        generateContent: vi.fn(async () => {
          throw new Error('503 UNAVAILABLE');
        }),
      },
    } as unknown as Parameters<typeof generateContentWithResilientRetry>[0];

    await expect(
      generateContentWithResilientRetry(alwaysDownAi, { contents: 'test prompt' }),
    ).rejects.toThrow(/503/);
  });

  it('persists AI Autopilot settings, isolates Arma Reforger, and self-heals map marker issues', async () => {
    clearAiAutopilotLog();
    saveOwnerGeminiKey('AIzaSyTestAutopilotKey123456');
    const saved = saveAiAutopilotSettings({
      enabled: true,
      autoReplyQa: true,
      autoHealMapIssues: true,
      autoVerifyMarkers: true,
      autoRefreshNews: false,
      autoSyncRepairsToGitHub: false,
    });
    expect(saved.enabled).toBe(true);
    expect(loadAiAutopilotSettings().autoRefreshNews).toBe(false);
    expect(isAiAutopilotReady('autoReplyQa')).toBe(true);
    expect(isAiAutopilotReady('autoRefreshNews')).toBe(false);

    // Arma Reforger must remain isolated from community autopilot
    const armaHeal = await autoHealMapFailureWithGemini({
      event: {
        resourceKind: 'map',
        gameId: 'arma_reforger',
        mapId: 'everon',
        fromUrl: 'https://bad.example.com/a.jpg',
        toUrl: './assets/everon.jpg',
        usedBackupIndex: 0,
        circuitTripped: true,
        timestampMs: Date.now(),
      },
    });
    expect(armaHeal.healed).toBe(false);

    const armaReply = await autoReplyToQuestionWithGemini({
      question: {
        id: 'q_arma',
        gameId: 'arma_reforger',
        question: 'Test?',
        authorUid: 'u1',
        authorName: 'User',
        answers: [],
        helpfulCount: 0,
        createdAtMs: 1,
        updatedAtMs: 1,
        sourceScope: 'local',
      },
      gameName: 'Arma Reforger',
      locale: 'en',
    });
    expect(armaReply.ok).toBe(false);

    // Self-heal out-of-bounds & duplicate markers on non-Arma map without calling live Gemini
    addVisitorMarker({
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Out Of Bounds Spot',
      description: 'Test clamp',
      category: 'secret',
      x: 9999,
      z: 500,
    });
    addVisitorMarker({
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Dup Spot',
      description: 'First',
      category: 'treasure',
      x: 400,
      z: 400,
    });
    addVisitorMarker({
      gameId: 'gta6',
      mapId: 'leonida',
      title: 'Dup Spot',
      description: 'Second duplicate',
      category: 'treasure',
      x: 400,
      z: 400,
    });

    const healRes = await autoHealMapFailureWithGemini({
      event: {
        resourceKind: 'map',
        gameId: 'gta6',
        mapId: 'leonida',
        fromUrl: 'https://broken.example.com/leonida.jpg',
        toUrl: './assets/leonida_map_web.jpg',
        usedBackupIndex: 0,
        circuitTripped: true,
        timestampMs: Date.now(),
      },
      mapConfig: {
        gameId: 'gta6',
        mapId: 'leonida',
        name: 'Leonida',
        nameAr: 'ليونيدا',
        sourceType: 'image_url',
        imageUrl: './assets/leonida_map_web.jpg',
        coordWidth: 8000,
        coordHeight: 8000,
        description: '',
        descriptionAr: '',
      },
      apiKeyOverride: '',
    });
    expect(healRes.healed).toBe(true);
    expect(healRes.repairedMarkersCount).toBe(2);
    const repairedList = loadVisitorMarkers('gta6', 'leonida');
    expect(repairedList.find((m) => m.title === 'Out Of Bounds Spot')?.x).toBe(8000);
    expect(repairedList.filter((m) => m.title === 'Dup Spot')).toHaveLength(1);
    expect(loadAiAutopilotLog().some((e) => e.kind === 'map_heal')).toBe(true);
  });

  it('enforces strict channel isolation, AES-GCM vault encryption, 6h autopilot schedule, supervisor triage, and Arma Reforger protection', async () => {
    clearIsolatedKeysLocal();
    saveSupervisorIssues([]);

    saveIsolatedKeys([
      {
        id: 'k_sup_1',
        accountName: 'Supervisor Key 1',
        apiKey: 'AIzaSySupervisorSecret111',
        channel: 'supervisor',
        active: true,
        requestsCount: 2,
      },
      {
        id: 'k_news_1',
        accountName: 'News Key 1',
        apiKey: 'AIzaSyNewsSecret222222',
        channel: 'news_publish',
        active: true,
        requestsCount: 0,
      },
      {
        id: 'k_news_paused',
        accountName: 'Paused News',
        apiKey: 'AIzaSyNewsPaused333333',
        channel: 'news_publish',
        active: false,
        requestsCount: 0,
      },
    ]);

    expect(getIsolatedKeys()).toHaveLength(3);
    // Strict channel isolation: news_publish only returns active news_publish keys; data_secrets gets nothing
    const newsCandidates = resolveChannelKeyCandidates('news_publish');
    expect(newsCandidates).toHaveLength(1);
    expect(newsCandidates[0].accountName).toBe('News Key 1');
    expect(resolveChannelKeyCandidates('data_secrets')).toHaveLength(0);

    // AES-GCM encryption round-trip for Firestore Owner Vault
    const envelope = await encryptKeysForVault(getIsolatedKeys(), 'MySecretPass123');
    expect(envelope.algorithm).toBe('AES-GCM');
    expect(envelope.ciphertext).not.toContain('AIzaSySupervisorSecret111');
    const decrypted = await decryptKeysFromVault(envelope, 'MySecretPass123');
    expect(decrypted).toHaveLength(3);
    expect(decrypted[0].apiKey).toBe('AIzaSySupervisorSecret111');
    await expect(decryptKeysFromVault(envelope, 'WrongPassphrase')).rejects.toThrow();

    // 6-hour autopilot schedule verification
    expect(AUTOPILOT_6H_INTERVAL_MS).toBe(6 * 60 * 60 * 1000);
    const now = Date.now();
    markBackgroundAutopilotSweepNow(now);
    expect(canRunBackgroundAutopilotSweep(AUTOPILOT_6H_INTERVAL_MS)).toBe(false);
    expect(getAutopilotScheduleInfo().intervalHours).toBe(6);

    // Supervisor triage target channel mapping & status updates
    expect(resolveTargetChannel('news')).toBe('news_publish');
    expect(resolveTargetChannel('secrets_maps')).toBe('data_secrets');
    expect(resolveTargetChannel('coding_bug')).toBe('auto_coding');
    expect(resolveTargetChannel('key_failure')).toBe('health_guard');

    saveSupervisorIssues([
      {
        id: 'iss_1',
        domain: 'news',
        sourceChannelOrKey: 'news_publish',
        errorMessage: 'HTTP 429',
        verifiedBySupervisor: true,
        assignedTargetChannel: 'news_publish',
        dispatchInstruction: 'Rotate news key',
        status: 'dispatched',
        createdAt: new Date().toISOString(),
      },
    ]);
    updateSupervisorIssueStatus('iss_1', 'resolved', 'Switched to backup');
    expect(loadSupervisorIssues()[0].status).toBe('resolved');
    expect(clearResolvedSupervisorIssues()).toHaveLength(0);

    // Arma Reforger must never be modified or auto-imported
    await expect(autoImportCompleteGame({ gameTitle: 'Arma Reforger' })).rejects.toThrow(
      /Arma Reforger/i,
    );
  });

  it('unwraps or blocks Google redirect URLs, defaults locale to Arabic, and prevents mid-word headline clipping', () => {
    // 1. Default locale is Arabic ('ar') when no saved preference exists
    localStorage.clear();
    expect(loadPlatformLocale()).toBe('ar');

    // 2. Clean word-boundary headline truncation without mid-word slice
    const arabicHeadline =
      'قبو سري جديد في مستنقعات ليونيدا يخبئ سيارة خارقة نادرة جداً للاعبين المستكشفين';
    const briefAr = normalizeBriefHeadline(arabicHeadline, 52);
    expect(briefAr.length).toBeLessThanOrEqual(52);
    expect(briefAr.endsWith('…')).toBe(true);
    // Ensure last word before ellipsis isn't cut in the middle
    const withoutEllipsis = briefAr.slice(0, -1);
    expect(arabicHeadline.startsWith(`${withoutEllipsis} `)).toBe(true);

    // 3. Google redirect wrapper unwrapping & dangerous target blocking
    const googleWrappedValid =
      'https://www.google.com/url?sa=E&q=https%3A%2F%2Fmapgenie.io%2Fgta-6';
    expect(isGoogleRedirectUrl(googleWrappedValid)).toBe(true);
    const unwrappedValid = unwrapGoogleRedirectUrl(googleWrappedValid);
    expect(unwrappedValid.wasRedirectWrapper).toBe(true);
    expect(unwrappedValid.url).toBe('https://mapgenie.io/gta-6');

    const sanitizedValid = sanitizeInternalOrDirectUrl(googleWrappedValid);
    expect(sanitizedValid.valid).toBe(true);
    expect(sanitizedValid.normalized).toBe('https://mapgenie.io/gta-6');

    const googleWrappedEmpty = 'https://www.google.com/url?sa=E&q=';
    expect(sanitizeInternalOrDirectUrl(googleWrappedEmpty).valid).toBe(false);
    expect(validateIframeEmbedUrl(googleWrappedEmpty).valid).toBe(false);

    const googleWrappedXss = 'https://www.google.com/url?sa=E&q=javascript:alert(1)';
    expect(sanitizeDirectLinkUrl(googleWrappedXss)).toBe('');

    const googleWrappedPrivateIp = 'https://www.google.com/url?q=https://127.0.0.1/secret';
    expect(sanitizeDirectLinkUrl(googleWrappedPrivateIp)).toBe('');
  });

  it('creates custom AI-managed sections with dedicated key isolation, live conversation/work logs, and Arma Reforger protection', async () => {
    clearIsolatedKeysLocal();
    localStorage.clear();

    // Seed a built-in supervisor key to ensure custom section keys remain strictly isolated
    saveIsolatedKeys([
      {
        id: 'sup_seed_1',
        accountName: 'Supervisor Key',
        apiKey: 'AIzaSyBuiltInSupervisorKey999',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
      },
    ]);

    const created = await createCustomAiSection({
      titleAr: 'قسم المركبات النادرة',
      titleEn: 'Rare Vehicles AI',
      jobDescription: 'شغلته إضافة ومراجعة المركبات النادرة في الخرائط مع وصف واضح.',
      accentTone: 'teal',
      canExecuteSiteTasks: true,
      initialAccountName: 'Vehicles AI #1',
      initialApiKey: 'AIzaSyCustomVehiclesKey12345',
    });

    expect(created.initialKeySaved).toBe(true);
    expect(created.section.sectionId.startsWith('custom_')).toBe(true);
    expect(created.section.isBuiltIn).toBe(false);

    // 1. Both 5 built-in sections and new custom section appear in getAllAiSections
    const allSections = getAllAiSections('ar');
    expect(allSections).toHaveLength(6);
    expect(allSections.some((s) => s.sectionId === created.section.sectionId)).toBe(true);

    // 2. Key isolation: custom section resolves only its own key; data_secrets stays empty
    const customCandidates = resolveChannelKeyCandidates(created.section.sectionId);
    expect(customCandidates).toHaveLength(1);
    expect(customCandidates[0].apiKey).toBe('AIzaSyCustomVehiclesKey12345');
    expect(resolveChannelKeyCandidates('data_secrets')).toHaveLength(0);

    // 3. Initial work log entry recorded immediately on section creation
    const initLogs = loadSectionLogs(created.section.sectionId);
    expect(initLogs).toHaveLength(1);
    expect(initLogs[0].role).toBe('work_step');
    expect(initLogs[0].message).toContain('المركبات النادرة');

    // 4. Editing custom section updates title & jobDescription cleanly
    const updated = await updateCustomAiSection(created.section.sectionId, {
      jobDescription: 'شغلته متابعة المركبات النادرة وتحديث إحداثيات GTA 6 فقط.',
    });
    expect(updated?.jobDescription).toContain('GTA 6');

    // 5. Mock Gemini via sendSectionChatCommand and confirm steps + action execution + Arma Reforger block
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        replyAr: 'تمت إضافة سيارة نادرة إلى خريطة GTA 6 وتجاهل Arma Reforger.',
                        workSteps: ['تحليل طلب المركبات النادرة', 'تثبيت الإحداثيات في GTA 6'],
                        actionType: 'add_markers',
                        markersToAdd: [
                          {
                            gameId: 'arma_reforger',
                            category: 'rare_vehicle',
                            titleAr: 'Blocked Arma Spot',
                            titleEn: 'Blocked Arma Spot',
                          },
                          {
                            gameId: 'gta6',
                            category: 'rare_vehicle',
                            titleAr: 'سيارة فائقة مخفية',
                            titleEn: 'Hidden Supercar',
                            x: 4200,
                            y: 4100,
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    try {
      const chatRes = await sendSectionChatCommand({
        sectionId: created.section.sectionId,
        message: 'أضف سيارة فائقة مخفية إلى خريطة GTA 6',
        games: GAMES_REGISTRY,
        catalogOrder: GAMES_REGISTRY.map((g) => g.id),
        newsItems: [],
      });
      expect(chatRes.reply).toContain('GTA 6');

      const logsAfter = loadSectionLogs(created.section.sectionId);
      expect(logsAfter.some((l) => l.role === 'owner')).toBe(true);
      expect(logsAfter.some((l) => l.role === 'work_step')).toBe(true);
      expect(logsAfter.some((l) => l.role === 'action_result' && l.message.includes('1'))).toBe(true);
      expect(logsAfter.some((l) => l.role === 'ai_reply')).toBe(true);

      // Verify Arma Reforger received zero injected markers while GTA 6 received 1
      expect(loadVisitorMarkers('arma_reforger', 'everon')).toHaveLength(0);
      expect(
        loadVisitorMarkers('gta6', 'leonida').some((m) => m.title === 'Hidden Supercar' || m.title === 'سيارة فائقة مخفية'),
      ).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 6. Core sections cannot be deleted, while custom sections + their logs & keys delete cleanly
    await expect(deleteCustomAiSection('supervisor')).rejects.toThrow();
    await clearSectionLogs(created.section.sectionId);
    expect(loadSectionLogs(created.section.sectionId)).toHaveLength(0);
    await deleteCustomAiSection(created.section.sectionId, { removeKeys: true });
    expect(getAllAiSections('ar')).toHaveLength(5);
    expect(resolveChannelKeyCandidates(created.section.sectionId)).toHaveLength(0);
  });

  it('sanitizes/imports URLs with SSRF protection, deduplication, Arma isolation, and clear Firebase Auth error diagnostics', async () => {
    clearIsolatedKeysLocal();
    localStorage.clear();

    // 1. URL sanitizer unwraps Google redirects & blocks SSRF/XSS vectors
    expect(
      unwrapAndSanitizeUrl('https://www.google.com/url?sa=E&q=https%3A%2F%2Fmapgenie.io%2Fgta-6'),
    ).toBe('https://mapgenie.io/gta-6');
    expect(unwrapAndSanitizeUrl('http://localhost:3000/admin')).toBeNull();
    expect(unwrapAndSanitizeUrl('https://127.0.0.1/secret')).toBeNull();
    expect(unwrapAndSanitizeUrl('https://192.168.1.10/router')).toBeNull();
    expect(unwrapAndSanitizeUrl('javascript:alert(1)')).toBeNull();

    // 2. Firebase Auth diagnostics cover unauthorized domain, popup blocked, popup closed
    const unauth = formatFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'ar');
    expect(unauth.cancelled).toBe(false);
    expect(unauth.message).toContain('Authorized domains');

    const blocked = formatFirebaseAuthError({ code: 'auth/popup-blocked' }, 'en');
    expect(blocked.cancelled).toBe(false);
    expect(blocked.message.toLowerCase()).toContain('popup');

    const closed = formatFirebaseAuthError({ code: 'auth/popup-closed-by-user' }, 'ar');
    expect(closed.cancelled).toBe(true);

    // 3. Arma Reforger strictly blocked from URL Auto-Importer
    await expect(
      importGameDataFromUrl({
        sourceUrl: 'https://example.com/arma',
        mode: 'both',
        gameMap: { gameId: 'arma_reforger', gameTitle: 'Arma Reforger', mapId: 'everon', markers: [], sources: [] },
      }),
    ).rejects.toThrow(/Arma Reforger/i);

    // 4. URL Auto-Importer saves markers, secret guides, valid map source, and deduplicates on re-run
    saveIsolatedKeys([
      {
        id: 'key_sec_1',
        accountName: 'Data Secrets Key',
        apiKey: 'AIzaSyDataSecretsTestKey123',
        channel: 'data_secrets',
        active: true,
        requestsCount: 0,
      },
    ]);

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('mapgenie.io')) {
        return new Response('<html><body><h1>Leonida Secret Vaults</h1></body></html>', { status: 200 });
      }
      if (s.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        secrets: [
                          {
                            id: 'gta6-url-1',
                            category: 'treasure',
                            x: 1500,
                            y: 2600,
                            title: { ar: 'خزنة ليونيدا السرية', en: 'Leonida Secret Vault' },
                            description: { ar: 'تحت الجسر الجنوبي', en: 'Under the south bridge' },
                          },
                        ],
                        mapSources: [
                          {
                            id: 'src-1',
                            name: 'Leonida HD Mirror',
                            type: 'image_url',
                            urlTemplate: 'https://cdn.example.com/leonida_hd.webp',
                          },
                          {
                            id: 'src-bad',
                            name: 'Bad XSS',
                            type: 'image_url',
                            urlTemplate: 'javascript:alert(1)',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    try {
      const gta6 = GAMES_REGISTRY.find((g) => g.id === 'gta6')!;
      const gta6Map = gta6.maps![0];
      const firstRun = await importGameDataFromUrl({
        sourceUrl: 'https://mapgenie.io/gta-6/maps/leonida',
        mode: 'both',
        gameMap: { gameId: 'gta6', gameTitle: 'GTA 6', mapId: 'leonida', markers: [], sources: [] },
        baseMapConfig: gta6Map,
        gameDef: gta6,
      });

      expect(firstRun.addedSecrets).toBe(1);
      expect(firstRun.addedSources).toBe(1);
      expect(loadVisitorMarkers('gta6', 'leonida').some((m) => m.x === 1500)).toBe(true);
      expect(loadLocalGameSecrets('gta6').some((s) => s.title.includes('Leonida'))).toBe(true);

      // Re-run with same payload must deduplicate cleanly (0 added)
      const secondRun = await importGameDataFromUrl({
        sourceUrl: 'https://mapgenie.io/gta-6/maps/leonida',
        mode: 'both',
        gameMap: firstRun.updatedMap,
        baseMapConfig: gta6Map,
        gameDef: gta6,
      });
      expect(secondRun.addedSecrets).toBe(0);
      expect(secondRun.addedSources).toBe(0);

      // Saved recurring URLs per game CRUD
      saveImportUrlForGame('gta6', firstRun.cleanUrl, 'both');
      expect(loadSavedImportUrls('gta6').gta6).toHaveLength(1);
      removeSavedImportUrlForGame('gta6', firstRun.cleanUrl);
      expect(loadSavedImportUrls('gta6').gta6).toHaveLength(0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('runs bounded AI Meeting Room sessions, bridges Supervisor incidents, and closes linked bugs on approval', async () => {
    saveIsolatedKeys([
      {
        id: 'key_sup_m',
        accountName: 'Supervisor Key',
        apiKey: 'AIzaSySupMeetingTest12345',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
      },
      {
        id: 'key_code_m',
        accountName: 'Coding Key',
        apiKey: 'AIzaSyCodeMeetingTest12345',
        channel: 'auto_coding',
        active: true,
        requestsCount: 0,
      },
      {
        id: 'key_health_m',
        accountName: 'Health Key',
        apiKey: 'AIzaSyHealthMeetingTest12345',
        channel: 'health_guard',
        active: true,
        requestsCount: 0,
      },
    ]);

    expect(pickAgentsForDomain('coding_bug')).toEqual(['supervisor', 'auto_coding', 'health_guard']);
    expect(pickAgentsForDomain('secrets_maps')).toEqual(['supervisor', 'data_secrets', 'auto_coding']);
    expect(pickAgentsForDomain('news')).toEqual(['supervisor', 'news_publish', 'health_guard']);

    saveSupervisorIssues([
      {
        id: 'issue_meet_1',
        domain: 'coding_bug',
        sourceChannelOrKey: 'CustomPasswordReset',
        errorMessage: 'Reset link fails when oobCode is consumed early.',
        verifiedBySupervisor: true,
        assignedTargetChannel: 'auto_coding',
        dispatchInstruction: 'Verify oobCode on mount without calling confirmPasswordReset.',
        status: 'dispatched',
        createdAt: new Date().toISOString(),
      },
    ]);

    const origFetch = globalThis.fetch;
    let callCount = 0;
    globalThis.fetch = vi.fn(async () => {
      callCount += 1;
      // Final synthesis turn returns JSON Bottom Line; prior turns return plain text commentary
      const isFinalTurn = callCount >= 4;
      const text = isFinalTurn
        ? JSON.stringify({
            summary: 'استخدم verifyPasswordResetCode عند الفتح ولا تستهلك الرمز إلا عند ضغط الزر.',
            rootCauseOrOpportunity: 'الاستهلاك التلقائي عند التحميل يتعارض مع فاحصات البريد.',
            actionPlan: [
              'استدعاء verifyPasswordResetCode داخل useEffect للتحقق فقط.',
              'استدعاء confirmPasswordReset حصراً داخل onSubmit.',
            ],
            recommendedCodeOrPatch: 'await confirmPasswordReset(oobCode, newPassword);',
          })
        : `تحليل الجولة ${callCount}: المشكلة محددة في تدفق التحقق الآمن.`;

      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const linkedIssue = loadSupervisorIssues()[0];
      const session = await escalateIncidentToMeetingRoom({ issue: linkedIssue });

      expect(session.mode).toBe('problem');
      expect(session.linkedIncidentId).toBe('issue_meet_1');
      expect(session.transcript.length).toBe(3); // supervisor + auto_coding + health_guard
      expect(session.bottomLine.actionPlan.length).toBe(2);
      expect(session.bottomLine.recommendedCodeOrPatch).toContain('confirmPasswordReset');
      expect(loadMeetingRoomHistory().some((m) => m.id === session.id)).toBe(true);

      const approval = await approveMeetingRoomSolution({ meetingId: session.id });
      expect(approval.session?.status).toBe('approved');
      expect(approval.closedIncident).toBe(true);

      const updatedIssue = loadSupervisorIssues().find((i) => i.id === 'issue_meet_1');
      expect(updatedIssue?.status).toBe('resolved');
      expect(updatedIssue?.resolutionNote).toContain('verifyPasswordResetCode');

      const afterDelete = await deleteMeetingRoomSession(session.id);
      expect(afterDelete.some((m) => m.id === session.id)).toBe(false);

      const normalized = normalizeMeetingSession({
        id: 'bad id!@#',
        topic: 'Test topic',
        participants: ['supervisor'],
      });
      expect(normalized.id).toMatch(/^[a-zA-Z0-9_-]+$/);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('tracks Found markers per-game/per-map strictly isolating Arma Reforger & formats email auth errors', () => {
    const first = toggleFoundMarkerId('gta6', 'leonida', 'mk_secret_1');
    expect(first.isFound).toBe(true);
    expect(loadFoundMarkerIds('gta6', 'leonida')).toEqual(['mk_secret_1']);
    expect(loadFoundMarkerIds('rdr2', 'new_austin')).toEqual([]);

    const second = toggleFoundMarkerId('gta6', 'leonida', 'mk_secret_1');
    expect(second.isFound).toBe(false);
    expect(loadFoundMarkerIds('gta6', 'leonida')).toEqual([]);

    // Strict Arma Reforger isolation
    const armaToggle = toggleFoundMarkerId('arma_reforger', 'everon', 'mk_arma');
    expect(armaToggle.foundIds).toEqual([]);
    expect(loadFoundMarkerIds('arma_reforger', 'everon')).toEqual([]);

    // Auth error formatting for Email/Password & Password Reset
    expect(formatFirebaseAuthError({ code: 'auth/invalid-credential' }, 'ar').message).toContain('البريد الإلكتروني');
    expect(formatFirebaseAuthError({ code: 'auth/weak-password' }, 'en').message).toContain('8 characters');
    expect(formatFirebaseAuthError({ code: 'auth/expired-action-code' }, 'en').message).toContain('expired');
  });

  it('unifies GTA6 maps into Leonida without duplicates, masks API keys to last 4 chars, blocks google redirect links in news, and isolates Arma during auto-sorting', async () => {
    // 1. Slug normalization & GTA6 -> Leonida deduplication
    expect(normalizeGameSlug('gta-6')).toBe('gta6');
    expect(normalizeGameSlug('GTA6')).toBe('gta6');
    expect(normalizeGameSlug('grand theft auto vi')).toBe('gta6');
    expect(normalizeGameSlug('arma-reforger')).toBe('arma_reforger');

    const dupGtaMaps = mergeGameMapsWithoutDuplicates(
      [
        canonicalizeMapForGame({
          gameId: 'gta-6',
          mapId: 'leonida',
          name: 'Leonida',
          nameAr: 'ليونيدا',
          description: 'Leonida map',
          descriptionAr: 'خريطة ليونيدا',
          imageUrl: './assets/maps/urban_grid.jpg',
          coordWidth: 8000,
          coordHeight: 8000,
        }),
      ],
      [
        canonicalizeMapForGame({
          gameId: 'GTA6',
          mapId: 'gta6_world',
          name: 'Leonida Full Map',
          nameAr: 'ليونيدا',
          description: 'Leonida full map mirror',
          descriptionAr: 'نسخة خريطة ليونيدا',
          imageUrl: 'https://cdn.example.com/leonida_alt.jpg',
          coordWidth: 8000,
          coordHeight: 8000,
        }),
      ],
    );
    expect(dupGtaMaps).toHaveLength(1);
    expect(dupGtaMaps[0].gameId).toBe('gta6');
    expect(dupGtaMaps[0].mapId).toBe('leonida');
    expect(dupGtaMaps[0].imageUrl).toBe('https://cdn.example.com/leonida_alt.jpg');

    // 2. Last-4 API key masking & env fallback tier + silent 429 switch
    expect(maskApiKey('AIzaSyExampleKey1234qGPA')).toBe('••••qGPA');
    expect(maskApiKey('abc')).toBe('••••');

    clearIsolatedKeysLocal();
    const prevEnvKey = process.env.VITE_GEMINI_API_KEY;
    process.env.VITE_GEMINI_API_KEY = 'AIzaSyEnvFallbackTest9999';
    try {
      const envCandidates = agentKeyManager.resolveCandidates('data_secrets');
      expect(envCandidates.some((c) => c.id === 'env_gemini_key')).toBe(true);
    } finally {
      if (prevEnvKey === undefined) {
        delete process.env.VITE_GEMINI_API_KEY;
      } else {
        process.env.VITE_GEMINI_API_KEY = prevEnvKey;
      }
    }

    // Silent 429 failover inside agentKeyManager
    saveIsolatedKeys([
      {
        id: 'fail_k1',
        accountName: 'Primary 429 Key',
        apiKey: 'AIzaSyPrimaryRateLimit1111',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
      },
      {
        id: 'ok_k2',
        accountName: 'Backup Healthy Key',
        apiKey: 'AIzaSyBackupHealthy2222',
        channel: 'supervisor',
        active: true,
        requestsCount: 5,
      },
    ]);

    const origFetch = globalThis.fetch;
    let attempt = 0;
    globalThis.fetch = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: { message: '429 quota exceeded' } }), { status: 429 });
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Resolved via silent backup' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;
    try {
      const res = await callGeminiWithAgentFallback('supervisor', 'Quick status check', { jsonOutput: false });
      expect(res.result).toBe('Resolved via silent backup');
      expect(res.accountUsed).toBe('Backup Healthy Key');
    } finally {
      globalThis.fetch = origFetch;
      clearIsolatedKeysLocal();
    }

    // 3. News items strip google.com/url redirects
    const cleanNews = normalizeNewsItem({
      id: 'news_redirect_test',
      gameId: 'gta6',
      category: 'update',
      publishedAt: '2026-12-09T00:00:00Z',
      title: { ar: 'تحديث الخريطة', en: 'Map update' },
      summary: { ar: 'تفاصيل', en: 'Details' },
      linkUrl: 'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fleak',
      imageUrl: 'https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fimg.jpg',
    });
    expect(cleanNews?.linkUrl).toBeUndefined();
    expect(cleanNews?.imageUrl).toBeUndefined();

    // 4. 6h auto-sort preserves arma_reforger locked slot and routes github_sync -> auto_coding
    expect(resolveTargetChannel('github_sync')).toBe('auto_coding');
    const sorted = buildAutoSortedGameOrder(GAMES_REGISTRY, [
      'arma_reforger',
      'cs2',
      'gta6',
    ]);
    expect(sorted.order[0]).toBe('arma_reforger');
  });

  it('supports OP.GG weapon category, document lang/dir syncing, guardrails persistence, and Arma isolation during autonomous ranking', () => {
    expect(COMMUNITY_CATEGORIES.map((c) => c.id)).toContain('weapon');

    syncDocumentLocale('ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    syncDocumentLocale('ru');
    expect(document.documentElement.lang).toBe('ru');
    expect(document.documentElement.dir).toBe('ltr');

    const initialGuardrails = loadPlatformGuardrails();
    expect(initialGuardrails.protectedDomains).toContain('arma_reforger');
    const savedGuardrails = savePlatformGuardrails({
      platformNameEn: 'Atlas HQ Test Edition',
      protectedDomains: ['custom_domain'],
    });
    expect(savedGuardrails.platformNameEn).toBe('Atlas HQ Test Edition');
    expect(savedGuardrails.protectedDomains).toContain('arma_reforger');
    expect(savedGuardrails.protectedDomains).toContain('custom_domain');

    const promptBlock = buildGuardrailsSystemPromptBlock();
    expect(promptBlock).toContain('Atlas HQ Test Edition');
    expect(promptBlock).toContain('arma_reforger');

    const rankingRes = runAutonomousGamesAndRanking(GAMES_REGISTRY, ['arma_reforger', 'gta6']);
    expect(rankingRes.order[0]).toBe('arma_reforger');
    const arma = GAMES_REGISTRY.find((g) => g.id === 'arma_reforger');
    expect(arma?.mode).toBe('tactical_fcs');
  });
});



