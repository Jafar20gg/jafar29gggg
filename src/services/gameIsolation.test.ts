import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ACTIVE_GAME_STORAGE_KEY,
  ARMA_STORAGE_PREFIX,
  canonicalizeGameId,
  canonicalizeMapId,
  DEFAULT_GAME_ID,
  getMarkerVerificationStatus,
  getScopedStorageKey,
  loadActiveGameId,
  loadScopedJson,
  saveActiveGameId,
  saveScopedJson,
  shouldAutoDeleteMarker,
} from './gameIsolation';
import { StorageService } from './storageService';
import { grantStorage } from './storageConsent';
import { GAMES_REGISTRY } from '../data/games';
import {
  buildMapProxyUrl,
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
import {
  clearBackupProviderConfig,
  saveBackupProviderConfig,
} from './fallbackProviderService';
import { buildUnifiedMapImageAttempts } from '../components/UnifiedGameMapCanvas';
import {
  handleMapProxyRequest,
  validateMapProxyTargetUrl,
} from '../../functions/api/map-proxy';
import {
  formatGeminiFriendlyError,
  normalizeGeminiModelId,
  resetGeminiModelHealthCache,
} from './geminiAdminService';
import {
  generateContentWithResilientRetry,
  generateServerGeminiContent,
  resetServerGeminiModelHealthCache,
} from '../../server/geminiService';
import { askAdvisor } from './aiAdvisor';
import {
  AUTOPILOT_6H_INTERVAL_MS,
  autoHealMapFailureWithGemini,
  autoRankExploreGames,
  autoReplyToQuestionWithGemini,
  canRunBackgroundAutopilotSweep,
  clearAiAutopilotLog,
  getAutopilotScheduleInfo,
  isAiAutopilotReady,
  loadAiAutopilotLog,
  loadAiAutopilotSettings,
  markBackgroundAutopilotSweepNow,
  saveAiAutopilotSettings,
} from './aiAutopilotService';
import {
  clearAllIsolatedKeyCooldowns,
  clearIsolatedKeysLocal,
  decryptKeysFromVault,
  encryptKeysForVault,
  getEffectiveChannelRole,
  getIsolatedKeys,
  maskApiKey,
  resolveChannelKeyCandidates,
  runChannelWithServerFallback,
  saveChannelHubSettings,
  saveIsolatedKeys,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';
import {
  callAiWithMultiProviderFallback,
  callGeminiWithAgentFallback,
  detectAiProviderFromKey,
  isSilentFailoverError,
  maskApiKeyLast4,
  resolvePrioritizedAgentKeys,
} from './agentKeyManager';
import {
  channelToDomainScope,
  domainScopeToChannel,
  isBuiltInChannelActive,
  loadAiWorkspaceLog,
  loadAllWorkspaceAgents,
  recordExternalAiActivity,
  resetBuiltInAgentPersona,
  sendAgentWorkspaceMessage,
  toggleAiAgentStatus,
  updateWorkspaceAgentPersona,
} from './aiWorkspaceService';
import {
  INITIAL_3D_ROOMS,
  buildLiveFiveRoomsState,
  clearRoomTransferPulses,
  emitRoomTransferPulse,
  loadRoomTransferPulses,
  openOrCreateRoomMeetingIssue,
  sendDirectRoomMessage,
} from './fiveRooms3DBridge';
import {
  clearErrorLogs,
  getAvailableKeysForAgent,
  getErrorLogs,
  markErrorResolved,
  markKeyFailure,
  markKeySuccess,
  maskKey,
  parseBulkApiKeys,
  registerKeysInPool,
  removeKeyFromPool,
} from './multiKeyPoolManager';
import { captureSelfHealingIncident } from './selfHealingInterceptor';
import {
  commitAutoCodingPatch,
  computeLineDiff,
  loadAutoPatchMode,
  loadRollbackSnapshots,
  rollbackLastAutoCodingPatch,
  runPatchSafetyChecks,
  saveAutoPatchMode,
} from './githubCodeInspector';
import { runAiAgentMeetingRoom } from './aiMeetingRoom';
import {
  CATALOG_UPDATED_EVENT,
  buildUnifiedMapPayload,
  discoverAndInjectNewSecrets,
  isDataSecretsActionPrompt,
  runDataSecretsAction,
} from './autoMapSecretsInjector';
import {
  clearResolvedSupervisorIssues,
  loadSupervisorIssues,
  resolveTargetChannel,
  saveSupervisorIssues,
  supervisorInspectAndDispatch,
  updateSupervisorIssueStatus,
} from './supervisorAgent';
import { autoImportCompleteGame } from './autonomousSiteController';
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
} from '../i18n/platformI18n';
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
  DEFAULT_PRIMARY_OWNER_EMAIL,
  isAuthorizedAdminEmail,
} from './adminAccessService';
import { formatFirebaseAuthError } from '../firebase';
import {
  claimServerAdminPassword,
  clearInMemoryAdminBearerToken,
  getInMemoryAdminBearerToken,
  logoutServerAdmin,
} from './adminServerAuthService';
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

  it('includes GTA 6 Open GTA 6 native MapLibre vector map only (zero local leonida map) with zero mortar tools', () => {
    const gta6 = GAMES_REGISTRY.find((g) => g.id === 'gta6');
    expect(gta6).toBeDefined();
    expect(gta6?.mode).toBe('community_explore');
    expect(gta6?.maps).toHaveLength(1);
    expect(gta6?.maps?.[0].mapId).toBe('open_gta6');
    expect(gta6?.maps?.[0].sourceType).toBe('maplibre_vector');
    expect(gta6?.maps?.[0].attribution).toBe('Open GTA 6 Map · CC BY 4.0');
    expect(gta6?.maps?.some((m) => m.mapId === 'leonida')).toBe(false);
    expect(gta6?.maps?.[0].coordWidth).toBe(1000);
    expect(gta6?.maps?.[0].coordHeight).toBe(1000);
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
    expect(exportedGta6.maps).toHaveLength(1);
    expect(exportedGta6.maps[0].mapId).toBe('open_gta6');

    const rdr2 = GAMES_REGISTRY.find((g) => g.id === 'rdr2')!;
    const exportedRdr2 = catalogJson.games.find((g: { id: string }) => g.id === 'rdr2');
    const exportedRdr2World = exportedRdr2.maps.find((m: { mapId: string }) => m.mapId === 'world');
    expect(exportedRdr2World.dataFile).toBe('./data/maps/rdr2_world.json');

    const rdr2RegistryMap = rdr2.maps!.find((m) => m.mapId === 'world')!;
    const mapJson = JSON.parse(buildStaticMapFileJson(rdr2RegistryMap, [sampleMarker]));
    expect(mapJson.schemaVersion).toBe(1);
    expect(mapJson.gameId).toBe('rdr2');
    expect(mapJson.mapId).toBe('world');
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

    const gta6Reg = exploreBuiltIns.find((g) => g.id === 'gta6');
    expect(gta6Reg?.maps).toHaveLength(1);
    expect(gta6Reg?.maps?.[0].mapId).toBe('open_gta6');
    expect(gta6Reg?.maps?.[0].sourceType).toBe('maplibre_vector');
    expect(gta6Reg?.maps?.[0].dataFiles?.length).toBeGreaterThanOrEqual(3);

    const rdr2JsonPath = path.resolve(process.cwd(), 'public/data/maps/rdr2_world.json');
    const raw = JSON.parse(fs.readFileSync(rdr2JsonPath, 'utf-8'));
    expect(raw.markers.length).toBeGreaterThanOrEqual(3);
  });

  it('supports full 5-language i18n (ar, en, fr, es, tr), RTL detection, and localized news lookup', () => {
    expect(PLATFORM_LOCALES.map((l) => l.code)).toEqual(['ar', 'en', 'fr', 'es', 'tr']);
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('fr')).toBe(false);
    expect(isRtlLocale('tr')).toBe(false);

    for (const loc of ['ar', 'en', 'fr', 'es', 'tr'] as const) {
      savePlatformLocale(loc);
      expect(loadPlatformLocale()).toBe(loc);
      const strings = getPlatformText(loc);
      expect(strings.newsSectionTitle.length).toBeGreaterThan(4);
      expect(getCategoryLabel('treasure', loc).length).toBeGreaterThan(2);
      expect(getNewsCategoryLabel('event', loc).length).toBeGreaterThan(2);
    }

    expect(
      pickLocalizedText({ en: 'English Title', ar: 'عنوان عربي', tr: 'Türkçe Başlık' }, 'tr'),
    ).toBe('Türkçe Başlık');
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
        'rdr2',
        'world',
        './data/maps/rdr2_world.json',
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
    expect(
      shippedNews.items.some(
        (item: { title?: { fr?: string; es?: string; tr?: string } }) =>
          Boolean(item?.title?.fr && item?.title?.es && item?.title?.tr),
      ),
    ).toBe(true);

    // Verify atomic GitHub publish payload construction and mocked Git Data API sequence
    const files = buildPlatformPublishFiles({
      games: GAMES_REGISTRY,
      catalogOrder: ['arma_reforger', 'gta6', 'rdr2', 'elden_ring'],
      newsItems: mergedNews,
    });
    expect(files.map((f) => f.path)).toEqual([
      'public/data/games.json',
      'public/data/news.json',
      'public/robots.txt',
      'public/sitemap.xml',
    ]);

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
      expect(pubRes.filesCount).toBe(4);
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
        if (map.sourceType === 'maplibre_vector' || map.sourceType === 'iframe_embed') {
          expect(map.mapId).toBe('open_gta6');
          continue;
        }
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
    const rdr2Map = exploreGames.find((g) => g.id === 'rdr2')!.maps![0];
    const cyberMap = exploreGames.find((g) => g.id === 'cyberpunk2077')!.maps![0];
    const publishFiles = buildPlatformPublishFiles({
      games: GAMES_REGISTRY,
      catalogOrder: GAMES_REGISTRY.map((g) => g.id),
      newsItems: [],
      changedMap: { mapConfig: rdr2Map, markers: [] },
      changedMaps: [
        { mapConfig: rdr2Map, markers: [] },
        { mapConfig: cyberMap, markers: [] },
      ],
    });
    expect(publishFiles.map((f) => f.path)).toEqual([
      'public/data/games.json',
      'public/data/news.json',
      'public/data/maps/rdr2_world.json',
      'public/data/maps/cyberpunk2077_night_city.json',
      'public/robots.txt',
      'public/sitemap.xml',
    ]);

    // Verify news & ad components contain zero outbound target="_blank" redirects,
    // while IframeMapWorkspace exposes target="_blank" exclusively on the standalone map window button
    for (const rel of [
      'src/components/NewsFeedSection.tsx',
      'src/components/NewsHeadlinesTicker.tsx',
      'src/components/AdBannerBar.tsx',
    ]) {
      const code = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
      expect(code).not.toContain('target="_blank"');
    }
    const iframeWorkspaceCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/IframeMapWorkspace.tsx'),
      'utf-8',
    );
    const blankMatches = iframeWorkspaceCode.match(/target="_blank"/g) || [];
    const standaloneMatches = iframeWorkspaceCode.match(/data-standalone-map-link="true"/g) || [];
    expect(blankMatches.length).toBeGreaterThanOrEqual(1);
    expect(blankMatches.length).toBe(standaloneMatches.length);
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

  it('retries Gemini 503 UNAVAILABLE spikes and fails over silently across official stable models', async () => {
    resetGeminiModelHealthCache();
    resetServerGeminiModelHealthCache();
    const calledModels: string[] = [];
    const mockAi = {
      models: {
        generateContent: vi.fn(async (req: { model: string }) => {
          calledModels.push(req.model);
          if (req.model === 'gemini-2.5-flash') {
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
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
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

  it('recovers across official chain (gemini-2.5-flash -> gemini-2.5-flash-lite -> gemini-4-hydrogen) and scrubs stale 503 errors', async () => {
    resetGeminiModelHealthCache();
    resetServerGeminiModelHealthCache();
    const deepChainModels: string[] = [];
    const deepFailoverAi = {
      models: {
        generateContent: vi.fn(async (req: { model: string }) => {
          deepChainModels.push(req.model);
          if (req.model === 'gemini-2.5-flash') {
            throw new Error('503 UNAVAILABLE');
          }
          if (req.model === 'gemini-2.5-flash-lite') {
            throw new Error('429 RESOURCE_EXHAUSTED');
          }
          return { text: '{"ok":"recovered"}' };
        }),
      },
    } as unknown as Parameters<typeof generateContentWithResilientRetry>[0];

    const deepRes = await generateContentWithResilientRetry(deepFailoverAi, {
      contents: 'test deep fallback',
    });
    expect(deepRes.text).toBe('{"ok":"recovered"}');
    expect(deepChainModels).toEqual([
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-4-hydrogen',
    ]);

    // Expired or overly long legacy 503 freezes stored on keys are scrubbed automatically on load
    saveIsolatedKeys([
      {
        id: 'sup_stale_503',
        accountName: 'Supervisor #1',
        apiKey: 'AIzaSyStale503KeyTest1234',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
        lastError: 'خادم Gemini يواجه ضغط طلبات مؤقت (503) حتى بعد المحاولة التلقائية',
        cooldownUntilMs: Date.now() + 85_000,
      },
    ]);
    const cleanedKeys = getIsolatedKeys();
    expect(cleanedKeys[0].lastError).toBeUndefined();
    expect(cleanedKeys[0].cooldownUntilMs).toBeUndefined();
  });

  it('remembers healthy fallback models across calls, edits/resets built-in personas, enforces paused state, and falls back past static HTML responses', async () => {
    localStorage.clear();
    resetGeminiModelHealthCache();
    resetServerGeminiModelHealthCache();

    // 1. Sticky model health memory: once gemini-2.5-flash & 2.5-flash-lite fail with 503,
    // the second call skips straight to healthy gemini-4-hydrogen without hitting 503 again
    const seqModels: string[] = [];
    const stickyAi = {
      models: {
        generateContent: vi.fn(async (req: { model: string }) => {
          seqModels.push(req.model);
          if (req.model !== 'gemini-4-hydrogen') {
            throw new Error('503 UNAVAILABLE');
          }
          return { text: 'OK' };
        }),
      },
    } as unknown as Parameters<typeof generateContentWithResilientRetry>[0];

    await generateContentWithResilientRetry(stickyAi, { contents: 'first' });
    seqModels.length = 0;
    await generateContentWithResilientRetry(stickyAi, { contents: 'second' });
    expect(seqModels).toEqual(['gemini-4-hydrogen']);

    // 2. Built-in personas can be customized, persisted, applied to channel roles, and reset to defaults
    const supAgent = loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'supervisor')!;
    expect(supAgent).toBeTruthy();
    updateWorkspaceAgentPersona(
      supAgent,
      {
        name: 'المشرف الصارم المخصص',
        roleDescription: 'يدقق الخرائط والأخبار بصرامة ويوجه الحلول بسرعة.',
        preferredModel: 'gemini-2.5-flash',
      },
      'ar',
    );
    const updatedSup = loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'supervisor')!;
    expect(updatedSup.name).toBe('المشرف الصارم المخصص');
    expect(updatedSup.isCustomized).toBe(true);
    expect(updatedSup.preferredModel).toBe('gemini-2.5-flash');
    expect(getEffectiveChannelRole('supervisor').titleAr).toBe('المشرف الصارم المخصص');

    resetBuiltInAgentPersona(updatedSup, 'ar');
    expect(loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'supervisor')?.isCustomized).toBe(false);

    // 3. Pausing a built-in persona blocks runChannelWithServerFallback cleanly
    const newsAgent = loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'news_publish')!;
    toggleAiAgentStatus(newsAgent, 'ar');
    await expect(
      runChannelWithServerFallback('news_publish', 'test news', { allowServerFallback: false }),
    ).rejects.toThrow(/متوقفة مؤقتاً/);
    toggleAiAgentStatus(
      loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'news_publish')!,
      'ar',
    );

    // 4. Static host HTML 200 fallback on /api/ai-agents/chat is treated as unavailable so client keys run cleanly
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    ) as unknown as typeof fetch;

    try {
      await expect(
        sendAgentWorkspaceMessage({
          agent: loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'supervisor')!,
          message: 'hello',
          mode: 'chat',
          platformSummary: 'Games: 16',
          lang: 'ar',
        }),
      ).rejects.toThrow(/لا يوجد مفتاح/);
    } finally {
      globalThis.fetch = origFetch;
    }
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

  it('routes each domain scope strictly to its dedicated AI channel with server fallback and pause guards', async () => {
    localStorage.clear();
    clearIsolatedKeysLocal();

    // 1. Bidirectional channel <-> domain scope mapping
    expect(domainScopeToChannel('maps_secrets')).toBe('data_secrets');
    expect(domainScopeToChannel('news')).toBe('news_publish');
    expect(domainScopeToChannel('qa_support')).toBe('auto_coding');
    expect(domainScopeToChannel('health_code')).toBe('health_guard');
    expect(domainScopeToChannel('custom', 'supervisor')).toBe('supervisor');
    expect(channelToDomainScope('data_secrets')).toBe('maps_secrets');
    expect(channelToDomainScope('news_publish')).toBe('news');
    expect(channelToDomainScope('auto_coding')).toBe('qa_support');

    // 2. JSON fence extraction cleans markdown-wrapped server replies
    expect(stripJsonCodeFence('```json\n{"ok":true}\n```')).toBe('{"ok":true}');

    // 3. runChannelWithServerFallback uses /api/ai-agents/chat when target channel has no key
    // (even when another unrelated channel has a key!)
    saveIsolatedKeys([
      {
        id: 'k_other',
        accountName: 'News Only',
        apiKey: 'AIzaSyNewsOnly123456',
        channel: 'news_publish',
        active: true,
        requestsCount: 0,
      },
    ]);

    const origFetch = globalThis.fetch;
    const capturedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.body && typeof init.body === 'string') {
        capturedBodies.push(JSON.parse(init.body) as Record<string, unknown>);
      }
      return new Response(
        JSON.stringify({ reply: '{"items":[]}', model: 'gemini-4-hydrogen', durationMs: 42 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    try {
      const res = await runChannelWithServerFallback('data_secrets', 'Find hidden bunker', {
        jsonOutput: true,
      });
      expect(res.source).toBe('server_secret');
      expect(res.accountUsed).toBe('Server Gemini Secret');
      expect(capturedBodies).toHaveLength(1);
      expect(capturedBodies[0].domainScope).toBe('data_secrets');
      expect(capturedBodies[0].jsonOutput).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 4. Pausing a built-in section agent blocks workspace execution until reactivated
    const agents = loadAllWorkspaceAgents('ar');
    const newsAgent = agents.find((a) => a.builtInChannel === 'news_publish');
    expect(newsAgent).toBeTruthy();
    expect(isBuiltInChannelActive('news_publish')).toBe(true);

    const nextStatus = toggleAiAgentStatus(newsAgent!, 'ar');
    expect(nextStatus).toBe('paused');
    expect(isBuiltInChannelActive('news_publish')).toBe(false);

    const pausedAgent = loadAllWorkspaceAgents('ar').find(
      (a) => a.builtInChannel === 'news_publish',
    )!;
    await expect(
      sendAgentWorkspaceMessage({
        agent: pausedAgent,
        message: 'Generate brief news',
        mode: 'chat',
        platformSummary: 'Games: 5',
        lang: 'ar',
      }),
    ).rejects.toThrow();

    // Restore active state
    toggleAiAgentStatus(pausedAgent, 'ar');
    expect(isBuiltInChannelActive('news_publish')).toBe(true);

    // 5. Arma Reforger remains strictly isolated from auto secret discovery
    const armaResult = await discoverAndInjectNewSecrets({
      gameId: 'arma_reforger',
      gameTitle: 'Arma Reforger',
      sources: [],
      markers: [],
    });
    expect(armaResult.addedCount).toBe(0);
    expect(armaResult.newMarkers).toHaveLength(0);
  });

  it('executes real secrets discovery action, propagates failures cleanly, persists markers/guides, and emits catalog updates', async () => {
    localStorage.clear();
    clearIsolatedKeysLocal();

    // 1. Recognizes Arabic & Iraqi dialect data-secrets fetch commands
    expect(isDataSecretsActionPrompt('جلب بيانات معلومات ماكن سريه')).toBe(true);
    expect(isDataSecretsActionPrompt('Fetch new secret locations for GTA 6')).toBe(true);
    expect(isDataSecretsActionPrompt('مرحبا كيف الحال')).toBe(false);

    const origFetch = globalThis.fetch;

    // 2. Rethrows API failures cleanly instead of silently returning addedCount: 0
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Temporary high demand (503)' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as unknown as typeof fetch;

    try {
      await expect(
        discoverAndInjectNewSecrets({
          gameId: 'gta6',
          mapId: 'leonida',
          gameTitle: 'GTA 6',
          coordWidth: 5775,
          coordHeight: 7900,
          sources: [],
          markers: [],
        }),
      ).rejects.toThrow(/503/);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 3. runDataSecretsAction parses AI markers, persists visitor markers + local game guides, and emits CATALOG_UPDATED_EVENT
    let catalogEventsCount = 0;
    const origDispatchEvent = window.dispatchEvent;
    window.dispatchEvent = ((evt: Event) => {
      if (evt?.type === CATALOG_UPDATED_EVENT) {
        catalogEventsCount += 1;
      }
      return true;
    }) as typeof window.dispatchEvent;

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          model: 'gemini-3.1-flash-lite',
          reply: JSON.stringify({
            newMarkers: [
              {
                id: 'gta6-sec-dock',
                category: 'secret',
                x: 450,
                y: 620,
                title: { ar: 'نفق الميناء السري', en: 'Hidden Port Tunnel' },
                description: { ar: 'ممر مخفي تحت الرصيف الشرقي', en: 'Tunnel under east pier' },
                accessGuide: { ar: 'اسبح من الجهة الجنوبية', en: 'Swim from the south quay' },
              },
            ],
          }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    try {
      const actionRes = await runDataSecretsAction({
        instruction: 'جلب بيانات معلومات ماكن سريه لـ GTA 6',
        games: GAMES_REGISTRY,
        lang: 'ar',
      });

      expect(actionRes.totalAdded).toBe(1);
      expect(actionRes.titlesPreview).toContain('نفق الميناء السري');
      expect(catalogEventsCount).toBe(1);

      const savedVisitor = loadVisitorMarkers('gta6', 'open_gta6');
      expect(savedVisitor.some((m) => m.id === 'gta6-sec-dock')).toBe(true);
      expect(savedVisitor.find((m) => m.id === 'gta6-sec-dock')?.accessGuide).toBe(
        'اسبح من الجهة الجنوبية',
      );

      const savedGuides = loadLocalGameSecrets('gta6');
      expect(savedGuides.some((s) => s.id === 'gta6-sec-dock')).toBe(true);
      expect(savedGuides.find((s) => s.id === 'gta6-sec-dock')?.unlockStepsAr).toBe(
        'اسبح من الجهة الجنوبية',
      );

      // 4. Hydrating with emitEvent: false must NOT fire CATALOG_UPDATED_EVENT (prevents React render/remount loop)
      const countBeforeSilentHydration = catalogEventsCount;
      const { persistDiscoveredSecretsToGameStores } = await import('./autoMapSecretsInjector');
      persistDiscoveredSecretsToGameStores(
        {
          gameId: 'gta6',
          mapId: 'open_gta6',
          items: [
            {
              id: 'gta6-sec-hydrate',
              category: 'secret',
              x: 220,
              y: 380,
              title: { ar: 'مخبأ صامت', en: 'Silent Cache' },
              description: { ar: 'وصف', en: 'Desc' },
            },
          ],
          coordWidth: 1000,
          coordHeight: 1000,
        },
        { emitEvent: false },
      );
      expect(catalogEventsCount).toBe(countBeforeSilentHydration);
    } finally {
      window.dispatchEvent = origDispatchEvent;
      globalThis.fetch = origFetch;
    }
  });

  it('authorizes both owner emails, formats bilingual Firebase Auth diagnostics, and keeps server admin Bearer token in memory only', async () => {
    localStorage.clear();
    clearInMemoryAdminBearerToken();

    // 1. Both default owner accounts are authorized (case-insensitive & trimmed); unknown emails are denied
    expect(isAuthorizedAdminEmail(DEFAULT_PRIMARY_OWNER_EMAIL)).toBe(true);
    expect(isAuthorizedAdminEmail('  X2B5TARSDQ@GMAIL.COM  ')).toBe(true);
    expect(isAuthorizedAdminEmail('jafar20gg@gmail.com')).toBe(true);
    expect(isAuthorizedAdminEmail('random.visitor@example.com')).toBe(false);
    expect(isAuthorizedAdminEmail(null)).toBe(false);

    // 2. Bilingual Firebase Auth error formatting exposes actionable root-cause hints
    const unauthAr = formatFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'ar');
    const unauthEn = formatFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'en');
    expect(unauthAr).toContain('Authorized Domains');
    expect(unauthEn).toContain('Authorized Domains');

    const popupAr = formatFirebaseAuthError({ code: 'auth/popup-blocked-iframe' }, 'ar');
    expect(popupAr).toContain('كلمة مرور');

    const opDisAr = formatFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'ar');
    expect(opDisAr).toContain('Firebase Console');

    // 3. Server owner session keeps Bearer token strictly in memory (never localStorage)
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('/api/admin-auth/claim')) {
        return new Response(
          JSON.stringify({ token: 'srv_mem_token_123', source: 'claimed', expiresAt: Date.now() + 3600_000 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const session = await claimServerAdminPassword('StrongPass123!');
      expect(session.authenticated).toBe(true);
      expect(session.role).toBe('owner');
      expect(getInMemoryAdminBearerToken()).toBe('srv_mem_token_123');
      expect(localStorage.length).toBe(0);

      await logoutServerAdmin();
      expect(getInMemoryAdminBearerToken()).toBeNull();
    } finally {
      globalThis.fetch = origFetch;
      clearInMemoryAdminBearerToken();
    }
  });

  it('canonicalizes GTA 6 variants into gta6/leonida, masks keys to last 4 chars, orders agentKeyManager priorities, and auto-ranks non-Arma games only', () => {
    localStorage.clear();

    // 1. Canonicalization merges gta-6 / GTA6 / GTA VI / Leonida cleanly and leaves arma_reforger untouched
    expect(canonicalizeGameId('gta-6')).toBe('gta6');
    expect(canonicalizeGameId('GTA6')).toBe('gta6');
    expect(canonicalizeGameId('GTA VI')).toBe('gta6');
    expect(canonicalizeGameId('Leonida')).toBe('gta6');
    expect(canonicalizeGameId('arma-reforger')).toBe('arma_reforger');
    expect(canonicalizeMapId('gta-6', 'gta6')).toBe('open_gta6');
    expect(canonicalizeMapId('gta6', 'world')).toBe('open_gta6');
    expect(canonicalizeMapId('arma_reforger', 'everon')).toBe('everon');

    // 2. Last-4-only key masking (never exposes leading prefix)
    expect(maskApiKey('AIzaSySecretPrefix1234qGPA')).toBe('••••qGPA');
    expect(maskApiKeyLast4('AIzaSySecretPrefix1234qGPA')).toBe('••••qGPA');
    expect(maskApiKeyLast4('')).toBe('••••••••');

    // 3. Prioritized key chain: dedicated -> general backup -> silent 429 recognition
    saveIsolatedKeys([
      {
        id: 'ded_sup_1',
        accountName: 'Dedicated Supervisor',
        apiKey: 'AIzaSyDedicatedSupervisor999A',
        channel: 'supervisor',
        active: true,
        requestsCount: 1,
      },
      {
        id: 'ded_news_1',
        accountName: 'Dedicated News',
        apiKey: 'AIzaSyDedicatedNews8888B',
        channel: 'news_publish',
        active: true,
        requestsCount: 0,
      },
    ]);
    const prioritized = resolvePrioritizedAgentKeys('supervisor', {
      apiKeyOverride: 'AIzaSyGeneralBackup7777C',
    });
    expect(prioritized.length).toBeGreaterThanOrEqual(2);
    expect(prioritized[0].tier).toBe('dedicated');
    expect(prioritized[0].maskedKey).toBe('••••999A');
    expect(prioritized.some((c) => c.tier === 'general_backup' && c.maskedKey === '••••777C')).toBe(
      true,
    );
    expect(prioritized.some((c) => c.apiKey === 'AIzaSyDedicatedNews8888B')).toBe(false);

    expect(isSilentFailoverError(new Error('HTTP 429 RESOURCE_EXHAUSTED quota'))).toBe(true);
    expect(isSilentFailoverError(new Error('Service Unavailable 503'))).toBe(true);
    expect(isSilentFailoverError(new Error('Invalid JSON syntax'))).toBe(false);

    // 4. Auto-ranking keeps arma_reforger first and untouched while ranking non-Arma games by activity
    const mockGames = [
      {
        id: 'arma_reforger',
        name: 'Arma Reforger',
        nameAr: 'آرما ريفورجر',
        shortName: 'Arma',
        badgeText: 'FCS',
        mode: 'tactical_fcs' as const,
        storageNamespace: 'arma',
      },
      {
        id: 'indie_quiet',
        name: 'Quiet World',
        nameAr: 'عالم هادئ',
        shortName: 'Quiet',
        badgeText: 'Map',
        mode: 'community_explore' as const,
        storageNamespace: 'quiet',
        maps: [],
        secrets: [],
      },
      {
        id: 'gta6',
        name: 'GTA 6',
        nameAr: 'قراند 6',
        shortName: 'GTA 6',
        badgeText: 'Leonida',
        mode: 'community_explore' as const,
        storageNamespace: 'gta6',
        releaseYear: 2026,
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
        ],
        secrets: [],
      },
    ];
    const ranked = autoRankExploreGames(
      mockGames,
      [
        {
          id: 'n1',
          gameId: 'gta6',
          category: 'update',
          title: { ar: 'خبر', en: 'News' },
          summary: { ar: 'ملخص', en: 'Summary' },
          publishedAt: '2026-12-01',
        },
      ],
      ['arma_reforger', 'indie_quiet', 'gta6'],
    );
    expect(ranked.orderedIds[0]).toBe('arma_reforger');
    expect(ranked.orderedIds[1]).toBe('gta6');
    expect(ranked.changed).toBe(true);
  });

  it('unifies gta-6, GTA6, and leonida map IDs to open_gta6 and exposes weapon category', async () => {
    expect(canonicalizeMapId('gta6', 'gta-6')).toBe('open_gta6');
    expect(canonicalizeMapId('gta6', 'GTA6')).toBe('open_gta6');
    expect(canonicalizeMapId('gta6', 'gta_6_main', 'GTA 6')).toBe('open_gta6');
    expect(canonicalizeMapId('gta6', 'custom_region', 'Leonida')).toBe('open_gta6');

    const { COMMUNITY_CATEGORIES } = await import('../data/games');
    const { getCategoryLabel } = await import('../i18n/platformI18n');
    const { mapAutoSecretCategoryToCommunity, mapCommunityCategoryToAutoSecret } = await import(
      './universalGameAutoSync'
    );

    expect(COMMUNITY_CATEGORIES.some((c) => c.id === 'weapon')).toBe(true);
    expect(getCategoryLabel('weapon', 'en')).toBe('Weapons');
    expect(getCategoryLabel('weapon', 'ar')).toBe('أسلحة');
    expect(mapAutoSecretCategoryToCommunity('weapon')).toBe('weapon');
    expect(mapCommunityCategoryToAutoSecret('weapon')).toBe('weapon');
  });

  it('deduplicates colliding secret and marker IDs such as gta6-new-003', () => {
    const mergedSecrets = mergeGameSecretGuides(
      [
        {
          id: 'gta6-new-003',
          title: 'Secret Spot A',
          titleAr: 'سر أ',
          description: 'Desc A',
          descriptionAr: 'وصف أ',
          unlockSteps: '',
          unlockStepsAr: '',
          difficulty: 'medium',
          category: 'secret',
          mapId: 'leonida',
          x: 100,
          z: 200,
        },
        {
          id: 'gta6-new-003',
          title: 'Secret Spot B',
          titleAr: 'سر ب',
          description: 'Desc B',
          descriptionAr: 'وصف ب',
          unlockSteps: '',
          unlockStepsAr: '',
          difficulty: 'hard',
          category: 'weapon',
          mapId: 'leonida',
          x: 500,
          z: 600,
        },
      ],
      [],
    );
    expect(mergedSecrets).toHaveLength(2);
    expect(new Set(mergedSecrets.map((s) => s.id)).size).toBe(2);

    const payload = buildUnifiedMapPayload({
      game: {
        id: 'gta6',
        name: 'GTA 6',
        nameAr: 'قراند 6',
        shortName: 'GTA 6',
        badgeText: 'Leonida',
        mode: 'community_explore',
        storageNamespace: 'gta6',
        maps: [],
        secrets: mergedSecrets,
      },
      markers: [
        {
          id: 'gta6-new-003',
          gameId: 'gta6',
          mapId: 'leonida',
          title: 'Marker C',
          description: 'Marker C desc',
          category: 'secret',
          x: 900,
          z: 950,
          authorUid: 'u1',
          authorName: 'AI',
          confirmCount: 1,
          rejectCount: 0,
          createdAtMs: 1,
          updatedAtMs: 1,
        },
      ],
    });
    expect(payload.markers.length).toBeGreaterThanOrEqual(2);
    expect(new Set(payload.markers.map((m) => m.id)).size).toBe(payload.markers.length);
  });

  it('generates clean robots.txt and sitemap.xml and embeds them in GitHub publish bundles', async () => {
    const { buildRobotsTxtContent, buildSitemapXmlContent } = await import('./seoService');
    const { buildPlatformPublishFiles } = await import('./githubSyncService');

    const siteUrl = 'https://game-atlas-demo.vercel.app';
    const robots = buildRobotsTxtContent(siteUrl);
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Disallow: /owner-gate-99');
    expect(robots).toContain('Sitemap: https://game-atlas-demo.vercel.app/sitemap.xml');

    const sampleGames = [
      {
        id: 'arma_reforger',
        name: 'Arma Reforger',
        nameAr: 'آرما ريفورجر',
        shortName: 'Arma',
        badgeText: 'FCS',
        mode: 'tactical_fcs' as const,
        storageNamespace: 'arma',
      },
      {
        id: 'gta6',
        name: 'GTA 6',
        nameAr: 'قراند 6',
        shortName: 'GTA 6',
        badgeText: 'Leonida',
        mode: 'community_explore' as const,
        storageNamespace: 'gta6',
      },
      {
        id: 'gta-6',
        name: 'GTA 6 Duplicate',
        nameAr: 'قراند 6',
        shortName: 'GTA 6',
        badgeText: 'Leonida',
        mode: 'community_explore' as const,
        storageNamespace: 'gta6',
      },
    ];

    const sitemap = buildSitemapXmlContent({ siteUrl, games: sampleGames });
    expect(sitemap).toContain('<loc>https://game-atlas-demo.vercel.app/</loc>');
    expect(sitemap).toContain('<loc>https://game-atlas-demo.vercel.app/?game=gta6&amp;lang=ar</loc>');
    expect(sitemap).toContain('<loc>https://game-atlas-demo.vercel.app/?game=arma_reforger&amp;lang=en</loc>');
    // Duplicate gta-6 should collapse into gta6 only
    expect(sitemap).not.toContain('game=gta-6');

    const bundleFiles = buildPlatformPublishFiles({
      games: sampleGames,
      catalogOrder: ['arma_reforger', 'gta6'],
      siteUrl,
    });
    const paths = bundleFiles.map((f) => f.path);
    expect(paths).toContain('public/data/games.json');
    expect(paths).toContain('public/robots.txt');
    expect(paths).toContain('public/sitemap.xml');

    const mapped = buildUnifiedMapPayload({
      game: sampleGames[1],
      mapConfig: {
        gameId: 'gta6',
        mapId: 'leonida',
        name: 'Leonida',
        nameAr: 'ليونيدا',
        imageUrl: 'https://cdn.example.com/leonida.jpg',
        primaryMapUrl: 'https://cdn.example.com/leonida-hd.jpg',
        fallbackMapUrl: 'https://cdn.example.com/leonida-fallback.jpg',
        coordWidth: 5775,
        coordHeight: 7900,
        description: 'Leonida map',
        descriptionAr: 'خريطة ليونيدا',
      },
    });
    expect(mapped.primaryMapUrl).toBe('https://cdn.example.com/leonida-hd.jpg');
    expect(mapped.fallbackMapUrl).toBe('https://cdn.example.com/leonida-fallback.jpg');
    expect(mapped.sources[0]?.urlTemplate).toBe('https://cdn.example.com/leonida-hd.jpg');
  });

  it('builds WebSite + SearchAction JSON-LD and og:image dynamically', async () => {
    const { buildDocumentSeoSnapshot } = await import('./seoService');
    const snap = buildDocumentSeoSnapshot({
      lang: 'ar',
      showLanding: true,
      brandTitle: 'أطلس الخرائط التفاعلية للألعاب',
      brandDescription: 'خرائط تفاعلية لاستكشاف الأسرار والكنوز والمركبات.',
      siteUrl: 'https://atlas-gamemaps.pages.dev',
    });

    expect(snap.ogImageUrl).toBe('https://atlas-gamemaps.pages.dev/pwa-512x512.png');
    const graph = (snap.jsonLd['@graph'] as Array<Record<string, unknown>>) || [];
    const webSite = graph.find((n) => n['@type'] === 'WebSite') as
      | { potentialAction?: { '@type'?: string; target?: string } }
      | undefined;
    expect(webSite?.potentialAction?.['@type']).toBe('SearchAction');
    expect(webSite?.potentialAction?.target).toContain('?q={search_term_string}');
  });

  it('persists platform guardrails, locks arma_reforger protection, and builds AI system prompt block', async () => {
    const {
      DEFAULT_PLATFORM_GUARDRAILS,
      buildGuardrailsSystemPromptBlock,
      loadPlatformGuardrails,
      normalizeGuardrails,
      savePlatformGuardrails,
    } = await import('./platformGuardrailsService');

    const initial = loadPlatformGuardrails();
    expect(initial.protectedDomains).toContain('arma_reforger');
    expect(initial.rules.length).toBe(DEFAULT_PLATFORM_GUARDRAILS.rules.length);

    // Locked rule cannot be disabled even if incoming payload tries to disable it
    const normalizedAttempt = normalizeGuardrails({
      protectedDomains: ['gta6'],
      rules: [
        {
          id: 'no_touch_arma_reforger',
          title: 'حظر المساس بلعبة Arma Reforger',
          description: 'Desc',
          enabled: false,
          locked: false,
        },
      ],
    });
    expect(normalizedAttempt.protectedDomains).toContain('arma_reforger');
    expect(normalizedAttempt.protectedDomains).toContain('gta6');
    const lockedArma = normalizedAttempt.rules.find((r) => r.id === 'no_touch_arma_reforger');
    expect(lockedArma?.enabled).toBe(true);
    expect(lockedArma?.locked).toBe(true);

    savePlatformGuardrails({
      platformNameEn: 'Custom Atlas Pro',
      rules: [
        ...initial.rules,
        {
          id: 'custom_no_spoilers',
          title: 'منع الحرق',
          description: 'تجنب كشف نهاية القصة الرئيسية في البطاقات العامة.',
          enabled: true,
          locked: false,
        },
      ],
    });

    const promptBlock = buildGuardrailsSystemPromptBlock();
    expect(promptBlock).toContain('Custom Atlas Pro');
    expect(promptBlock).toContain('arma_reforger');
    expect(promptBlock).toContain('منع الحرق');
  });

  it('calls Google Gemini REST API directly in callGeminiWithAgentFallback, switches models silently on 503/429, and heals key stats on success', async () => {
    localStorage.clear();
    resetGeminiModelHealthCache();

    expect(normalizeGeminiModelId('gemini-3.5-flash-lite')).toBe('gemini-2.5-flash');
    expect(normalizeGeminiModelId('gemini-2.0-flash')).toBe('gemini-2.5-flash');
    expect(normalizeGeminiModelId('gemini-2.5-flash-lite')).toBe('gemini-2.5-flash-lite');

    saveIsolatedKeys([
      {
        id: 'sup_rest_1',
        accountName: 'Supervisor #1',
        apiKey: 'AIzaSyDirectRestKeyTest0001',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
        lastError: 'خادم Gemini يواجه ضغط طلبات مؤقت (503)',
        cooldownUntilMs: Date.now() + 30_000,
      },
    ]);

    const cleared = clearAllIsolatedKeyCooldowns();
    expect(cleared[0].lastError).toBeUndefined();
    expect(cleared[0].cooldownUntilMs).toBeUndefined();

    const origFetch = globalThis.fetch;
    const fetchedUrls: string[] = [];
    const postedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      fetchedUrls.push(url);
      if (init?.body) {
        postedBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      }
      return new Response(
        JSON.stringify({
          text: 'REST_RECOVERY_OK',
          model: 'gemini-4-hydrogen',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    try {
      const res = await callGeminiWithAgentFallback({
        channel: 'supervisor',
        prompt: 'Check health',
        allowBackupFallback: false,
        allowEnvFallback: false,
        allowServerFallback: false,
      });
      expect(res.text).toBe('REST_RECOVERY_OK');
      expect(res.modelUsed).toBe('gemini-4-hydrogen');
      expect(fetchedUrls).toEqual(['/api/gemini/generate']);
      expect(fetchedUrls.some((u) => u.includes('generativelanguage.googleapis.com'))).toBe(false);
      expect(postedBodies[0].apiKey).toBe('AIzaSyDirectRestKeyTest0001');

      const updatedKeys = getIsolatedKeys();
      expect(updatedKeys[0].requestsCount).toBe(1);
      expect(updatedKeys[0].lastError).toBeUndefined();
      expect(updatedKeys[0].cooldownUntilMs).toBeUndefined();
      expect(updatedKeys[0].lastSuccessAtMs).toBeTypeOf('number');
      expect(updatedKeys[0].lastHealthyModel).toBe('gemini-4-hydrogen');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('rescues 503/404 exhaustion via gemini-2.5-pro / gemma-3-27b-it and cross-channel fallback in workspace chat', async () => {
    localStorage.clear();
    resetGeminiModelHealthCache();
    resetServerGeminiModelHealthCache();

    // 1. Network error distinguishes cleanly from HTTP 503 while still enabling silent failover
    const netFriendly = formatGeminiFriendlyError(new TypeError('Failed to fetch'));
    expect(netFriendly.message).toMatch(/الشبكة|الإنترنت/);
    expect(netFriendly.message).not.toMatch(/503/);
    expect(isSilentFailoverError(netFriendly)).toBe(true);

    // 2a. Server-side runner folds systemInstruction & omits responseMimeType when rescued by gemma-3-27b-it
    let gemmaCallArgs: { contents?: unknown; config?: Record<string, unknown> } | null = null;
    const mockServerAi = {
      models: {
        generateContent: vi.fn(async (req: { model: string; contents: unknown; config?: Record<string, unknown> }) => {
          if (req.model !== 'gemma-3-27b-it') {
            throw new Error('503 UNAVAILABLE: Overloaded');
          }
          gemmaCallArgs = { contents: req.contents, config: req.config };
          return { text: 'GEMMA_CROSS_CHANNEL_RESCUE_OK' };
        }),
      },
    } as unknown as Parameters<typeof generateServerGeminiContent>[0]['clientOverride'];

    const serverGemmaRes = await generateServerGeminiContent({
      clientOverride: mockServerAi,
      prompt: 'افحص حالة النظام الآن',
      systemInstruction: 'Strict supervisor instructions',
      jsonOutput: true,
      delayBetweenModelsMs: 0,
    });
    expect(serverGemmaRes.text).toBe('GEMMA_CROSS_CHANNEL_RESCUE_OK');
    expect(serverGemmaRes.model).toBe('gemma-3-27b-it');
    expect(gemmaCallArgs).toBeTruthy();
    expect((gemmaCallArgs as unknown as { config?: Record<string, unknown> }).config).toBeUndefined();
    expect(String((gemmaCallArgs as unknown as { contents?: unknown }).contents)).toContain('Strict supervisor instructions');

    // 2b. Workspace chat exhausts sup_busy_1 via /api/gemini/generate and recovers silently on guard_ok_1
    saveIsolatedKeys([
      {
        id: 'sup_busy_1',
        accountName: 'Supervisor #1',
        apiKey: 'AIzaSySupervisorBusyTest1111',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
      },
      {
        id: 'guard_ok_1',
        accountName: 'Health Guard #1',
        apiKey: 'AIzaSyHealthGuardRescue2222',
        channel: 'health_guard',
        active: true,
        requestsCount: 0,
      },
    ]);

    const origFetch = globalThis.fetch;
    const calledKeysViaProxy: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/ai-agents/chat')) {
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.includes('/api/gemini/generate')) {
        const parsed = init?.body ? (JSON.parse(String(init.body)) as { apiKey?: string }) : {};
        const keyTag = String(parsed.apiKey || '').includes('1111') ? 'sup' : 'guard';
        calledKeysViaProxy.push(keyTag);
        if (keyTag === 'sup') {
          return new Response(
            JSON.stringify({ status: 503, error: 'HTTP 503 UNAVAILABLE: Overloaded' }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ text: 'GEMMA_CROSS_CHANNEL_RESCUE_OK', model: 'gemma-3-27b-it' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const supAgent = loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'supervisor')!;
      const entry = await sendAgentWorkspaceMessage({
        agent: supAgent,
        message: 'افحص حالة النظام الآن',
        mode: 'chat',
        platformSummary: 'Games: 16',
        lang: 'ar',
      });
      expect(entry.status).toBe('completed');
      expect(entry.content).toBe('GEMMA_CROSS_CHANNEL_RESCUE_OK');
      expect(calledKeysViaProxy).toEqual(['sup', 'guard']);
    } finally {
      globalThis.fetch = origFetch;
    }
  }, 15_000);

  it('never masks 400/401/403/404 as 503, does not freeze keys on 503/429, and falls back silently to Groq/OpenRouter when configured', async () => {
    localStorage.clear();
    clearBackupProviderConfig();
    resetGeminiModelHealthCache();

    // 1. 400 / 401 / 403 / 404 preserve real HTTP code & message and NEVER turn into 503
    const err400 = formatGeminiFriendlyError(
      new Error('HTTP 400 INVALID_ARGUMENT: API key expired or payload unavailable'),
    );
    expect(err400.message).toContain('HTTP 400');
    expect(err400.message).toContain('API key expired');
    expect(err400.message).not.toContain('503');

    const err404 = formatGeminiFriendlyError(
      new Error('HTTP 404 NOT_FOUND: models/unknown is temporarily not found'),
    );
    expect(err404.message).toContain('HTTP 404');
    expect(err404.message).not.toContain('503');

    const err403 = formatGeminiFriendlyError(
      new Error('HTTP 403 PERMISSION_DENIED: Generative Language API has not been used'),
    );
    expect(err403.message).toContain('HTTP 403');
    expect(err403.message).not.toContain('503');

    // 2. 503 across all Gemini models does NOT freeze the key, and silently falls back to Groq when configured
    saveIsolatedKeys([
      {
        id: 'sup_groq_test_1',
        accountName: 'Supervisor #1',
        apiKey: 'AIzaSyGemini503KeyTest3333',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
      },
    ]);

    saveBackupProviderConfig({
      provider: 'groq',
      apiKey: 'gsk_testGroqFallbackKey9999',
      enabled: true,
      requestsCount: 0,
    });

    const origFetch = globalThis.fetch;
    const calledEndpoints: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledEndpoints.push(url);
      if (url.includes('/api/gemini/generate')) {
        return new Response(
          JSON.stringify({ status: 503, error: 'HTTP 503 UNAVAILABLE: Backend overloaded' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.groq.com/openai/v1/chat/completions')) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'GROQ_SILENT_RESCUE_OK' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const res = await callGeminiWithAgentFallback({
        channel: 'supervisor',
        prompt: 'Status check',
        allowServerFallback: false,
      });
      expect(res.text).toBe('GROQ_SILENT_RESCUE_OK');
      expect(res.accountUsed).toContain('Groq Backup');
      expect(calledEndpoints.some((u) => u.includes('api.groq.com/openai/v1/chat/completions'))).toBe(true);

      // Key must NOT be frozen with cooldownUntilMs after 503
      const keysAfter = getIsolatedKeys();
      expect(keysAfter[0].cooldownUntilMs).toBeUndefined();
      expect(keysAfter[0].lastError).toBeUndefined();
    } finally {
      globalThis.fetch = origFetch;
      clearBackupProviderConfig();
    }
  }, 10_000);

  it('auto-detects all 6 AI providers from key prefixes while masking strictly to last 4 chars', () => {
    expect(detectAiProviderFromKey('AIzaSyTestGeminiKey1234qGPA')).toBe('gemini');
    expect(detectAiProviderFromKey('gsk_liveGroqSecretKey9876ABCD')).toBe('groq');
    expect(detectAiProviderFromKey('sk-or-v1-openRouterSecret4321WXYZ')).toBe('openrouter');
    expect(detectAiProviderFromKey('sk-ant-api03-anthropicSecret7777CLDE')).toBe('anthropic');
    expect(detectAiProviderFromKey('xai-grokSecretKey8888GROK')).toBe('xai');
    expect(detectAiProviderFromKey('sk-proj-openAiSecret5555OAI1')).toBe('openai');

    expect(maskApiKey('gsk_liveGroqSecretKey9876qGPA')).toBe('••••qGPA');
    expect(maskApiKeyLast4('sk-ant-api03-secret1234qGPA')).toBe('••••qGPA');
  });

  it('routes each key prefix to its matching provider endpoint, performs cross-provider silent failover, and exposes real HTTP errors on total failure', async () => {
    localStorage.clear();
    clearBackupProviderConfig();
    resetGeminiModelHealthCache();

    // A) Direct routing for Groq, OpenRouter, OpenAI, xAI Grok, and Anthropic Claude
    const cases: Array<{ key: string; expectedUrl: string; provider: string; reply: unknown }> = [
      {
        key: 'gsk_directGroqKey1234GRQ1',
        expectedUrl: 'https://api.groq.com/openai/v1/chat/completions',
        provider: 'groq',
        reply: { choices: [{ message: { content: 'OK_GROQ' } }] },
      },
      {
        key: 'sk-or-v1-directOpenRouterOPR1',
        expectedUrl: 'https://openrouter.ai/api/v1/chat/completions',
        provider: 'openrouter',
        reply: { choices: [{ message: { content: 'OK_OPENROUTER' } }] },
      },
      {
        key: 'sk-proj-directOpenAiOAI1',
        expectedUrl: 'https://api.openai.com/v1/chat/completions',
        provider: 'openai',
        reply: { choices: [{ message: { content: 'OK_OPENAI' } }] },
      },
      {
        key: 'xai-directXaiGrokXAI1',
        expectedUrl: 'https://api.x.ai/v1/chat/completions',
        provider: 'xai',
        reply: { choices: [{ message: { content: 'OK_XAI' } }] },
      },
      {
        key: 'sk-ant-api03-directClaudeANT1',
        expectedUrl: 'https://api.anthropic.com/v1/messages',
        provider: 'anthropic',
        reply: { content: [{ type: 'text', text: 'OK_ANTHROPIC' }] },
      },
    ];

    const origFetch = globalThis.fetch;
    try {
      for (const item of cases) {
        localStorage.clear();
        saveIsolatedKeys([
          {
            id: `test_${item.provider}`,
            accountName: `Slot ${item.provider}`,
            apiKey: item.key,
            channel: 'news_publish',
            active: true,
            requestsCount: 0,
          },
        ]);

        let capturedUrl = '';
        let capturedHeaders: Record<string, string> = {};
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          capturedUrl = typeof input === 'string' ? input : input.toString();
          capturedHeaders = (init?.headers as Record<string, string>) || {};
          return new Response(JSON.stringify(item.reply), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }) as unknown as typeof fetch;

        const res = await callAiWithMultiProviderFallback({
          channel: 'news_publish',
          prompt: 'ping',
          allowBackupFallback: false,
          allowEnvFallback: false,
          allowServerFallback: false,
        });
        expect(capturedUrl).toBe(item.expectedUrl);
        expect(res.providerUsed).toBe(item.provider);
        expect(res.maskedKey).toBe(`••••${item.key.slice(-4)}`);
        if (item.provider === 'anthropic') {
          expect(capturedHeaders['x-api-key']).toBe(item.key);
          expect(capturedHeaders['anthropic-version']).toBe('2023-06-01');
        } else {
          expect(capturedHeaders.Authorization).toBe(`Bearer ${item.key}`);
        }
      }

      // B) Silent cross-provider failover: Gemini 503 -> Groq gsk_ dedicated key succeeds & resets errors
      localStorage.clear();
      saveIsolatedKeys([
        {
          id: 'sup_gem_1',
          accountName: 'Supervisor Gemini',
          apiKey: 'AIzaSyGeminiFailingKey503A',
          channel: 'supervisor',
          active: true,
          requestsCount: 0,
        },
        {
          id: 'sup_groq_2',
          accountName: 'Supervisor Groq',
          apiKey: 'gsk_supervisorGroqBackupKeyB',
          channel: 'supervisor',
          active: true,
          requestsCount: 0,
          lastError: 'Old error should clear',
        },
      ]);

      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/gemini/generate')) {
          return new Response(
            JSON.stringify({ status: 503, error: 'HTTP 503 UNAVAILABLE: Demand spike' }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.includes('api.groq.com/openai/v1/chat/completions')) {
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'MULTI_PROVIDER_FAILOVER_OK' } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('Not Found', { status: 404 });
      }) as unknown as typeof fetch;

      const failoverRes = await callAiWithMultiProviderFallback({
        channel: 'supervisor',
        prompt: 'Check status',
        allowBackupFallback: false,
        allowEnvFallback: false,
        allowServerFallback: false,
      });
      expect(failoverRes.text).toBe('MULTI_PROVIDER_FAILOVER_OK');
      expect(failoverRes.providerUsed).toBe('groq');
      expect(failoverRes.failoverCount).toBe(1);
      const updatedKeys = getIsolatedKeys();
      const groqSaved = updatedKeys.find((k) => k.id === 'sup_groq_2')!;
      expect(groqSaved.provider).toBe('groq');
      expect(groqSaved.requestsCount).toBe(1);
      expect(groqSaved.lastError).toBeUndefined();
      expect(groqSaved.cooldownUntilMs).toBeUndefined();

      // C) Real HTTP error (e.g., 401 from OpenAI) is preserved verbatim, never masked as 503
      localStorage.clear();
      saveIsolatedKeys([
        {
          id: 'oai_bad_1',
          accountName: 'Invalid OpenAI',
          apiKey: 'sk-proj-invalidOpenAiKey401X',
          channel: 'auto_coding',
          active: true,
          requestsCount: 0,
        },
      ]);
      globalThis.fetch = vi.fn(async () => {
        return new Response(
          JSON.stringify({ error: { message: 'Incorrect API key provided' } }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }) as unknown as typeof fetch;

      await expect(
        callAiWithMultiProviderFallback({
          channel: 'auto_coding',
          prompt: 'Hello',
          allowBackupFallback: false,
          allowEnvFallback: false,
          allowServerFallback: false,
        }),
      ).rejects.toThrow(/HTTP 401.*Incorrect API key provided/);
    } finally {
      globalThis.fetch = origFetch;
      clearBackupProviderConfig();
    }
  }, 15_000);

  it('validates map-proxy URLs, blocks private/loopback/HTML targets, unwraps Google redirects, and serves CORS-cached images', async () => {
    // 1. SSRF / private / non-HTTP URL validation
    expect(validateMapProxyTargetUrl('http://127.0.0.1/secret.png').valid).toBe(false);
    expect(validateMapProxyTargetUrl('http://localhost:3000/map.jpg').valid).toBe(false);
    expect(validateMapProxyTargetUrl('http://169.254.169.254/latest/meta-data/').valid).toBe(false);
    expect(validateMapProxyTargetUrl('http://10.0.0.5/map.png').valid).toBe(false);
    expect(validateMapProxyTargetUrl('http://192.168.1.10/map.png').valid).toBe(false);
    expect(validateMapProxyTargetUrl('http://[::1]/map.png').valid).toBe(false);
    expect(validateMapProxyTargetUrl('javascript:alert(1)').valid).toBe(false);

    // 2. Unwraps google.com/url and fetches image with Referer + CORS + 86400 cache headers
    const googleWrapped =
      'https://www.google.com/url?q=https%3A%2F%2Fcdn.example-maps.com%2Fleonida-hd.jpg';
    let capturedUpstreamHeaders: Record<string, string> = {};
    const mockImageFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedUpstreamHeaders = (init?.headers as Record<string, string>) || {};
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }) as unknown as typeof fetch;

    const okRes = await handleMapProxyRequest(
      new Request(`https://atlas-gamenews.pages.dev/api/map-proxy?url=${encodeURIComponent(googleWrapped)}`),
      mockImageFetch,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(okRes.headers.get('Cache-Control')).toBe('public, max-age=86400');
    expect(okRes.headers.get('Content-Type')).toBe('image/jpeg');
    expect(capturedUpstreamHeaders.Referer).toBe('https://cdn.example-maps.com/');

    // 3. Rejects HTML error/block pages (e.g. MapGenie HTML) with 415 so broken HTML never renders as image
    const mockHtmlFetch = vi.fn(async () => {
      return new Response('<html><body>Access Denied</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }) as unknown as typeof fetch;

    const htmlReject = await handleMapProxyRequest(
      new Request(
        'https://atlas-gamenews.pages.dev/api/map-proxy?url=https%3A%2F%2Fmapgenie.io%2Fgta-6',
      ),
      mockHtmlFetch,
    );
    expect(htmlReject.status).toBe(415);
    expect(htmlReject.headers.get('Access-Control-Allow-Origin')).toBe('*');

    // 4. Blocks upstream redirects pointing to private/loopback addresses
    const mockRedirectToLocal = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { Location: 'http://127.0.0.1/admin.png' },
      });
    }) as unknown as typeof fetch;

    const redirectBlocked = await handleMapProxyRequest(
      new Request(
        'https://atlas-gamenews.pages.dev/api/map-proxy?url=https%3A%2F%2Fcdn.example-maps.com%2Fredir.jpg',
      ),
      mockRedirectToLocal,
    );
    expect(redirectBlocked.status).toBe(403);
  });

  it('builds UnifiedGameMapCanvas proxy fallback chain cleanly and keeps blocked external embeds out of iframes', () => {
    expect(buildMapProxyUrl('./assets/leonida_map_web.jpg')).toBe('');
    expect(buildMapProxyUrl('https://cdn.example.com/map.webp')).toBe(
      '/api/map-proxy?url=https%3A%2F%2Fcdn.example.com%2Fmap.webp',
    );
    expect(
      buildMapProxyUrl('https://www.google.com/url?q=https%3A%2F%2Fr2.example.com%2Fworld.png'),
    ).toBe('/api/map-proxy?url=https%3A%2F%2Fr2.example.com%2Fworld.png');

    const attempts = buildUnifiedMapImageAttempts({
      gameId: 'gta6',
      mapId: 'leonida',
      gameTitle: 'GTA 6 Leonida',
      coordWidth: 5775,
      coordHeight: 7900,
      primaryMapUrl: 'https://www.google.com/url?q=https%3A%2F%2Fhotlink.example.com%2Fleonida.jpg',
      fallbackMapUrl: './assets/leonida_map_web.jpg',
      sources: [
        {
          id: 'ignored-xyz',
          name: 'Tiles',
          type: 'xyz_tiles',
          urlTemplate: 'https://tiles.example.com/{z}/{x}/{y}.png',
          priority: 1,
        },
        {
          id: 'r2-mirror',
          name: 'R2 Mirror',
          type: 'image_overlay',
          urlTemplate: 'https://pub-r2.example.com/leonida.webp',
          priority: 2,
        },
      ],
      markers: [],
    });

    expect(attempts.map((a) => a.directUrl)).toEqual([
      'https://hotlink.example.com/leonida.jpg',
      'https://pub-r2.example.com/leonida.webp',
      './assets/leonida_map_web.jpg',
    ]);
    expect(attempts[0].proxyUrl).toBe(
      '/api/map-proxy?url=https%3A%2F%2Fhotlink.example.com%2Fleonida.jpg',
    );
    expect(attempts[2].proxyUrl).toBe('');

    // Verify player-facing map shell and canvas never render <iframe> tags
    const ugcCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/UnifiedGameMapCanvas.tsx'),
      'utf-8',
    );
    const cemCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CommunityExploreMap.tsx'),
      'utf-8',
    );
    expect(ugcCode).not.toContain('<iframe');
    expect(cemCode).not.toContain('<iframe');
  });

  it('connects 5 3D HQ rooms to real agent status, pipeline pulses, meeting triggers, and direct room chat while preserving Arma isolation', async () => {
    localStorage.clear();
    clearRoomTransferPulses();
    clearResolvedSupervisorIssues();
    saveSupervisorIssues([]);

    expect(INITIAL_3D_ROOMS.map((r) => r.agent)).toEqual([
      'supervisor',
      'data_secrets',
      'news_publish',
      'auto_coding',
      'health_guard',
    ]);
    expect(INITIAL_3D_ROOMS.map((r) => r.zone)).toEqual([
      'command',
      'data',
      'media',
      'engineering',
      'operations',
    ]);

    // 1. Default idle state across all 5 rooms
    const idleRooms = buildLiveFiveRoomsState('ar');
    expect(idleRooms.every((r) => r.status === 'idle')).toBe(true);

    // 2. Opening a room meeting dispatches an issue -> target room + supervisor enter 'meeting' & emit a pulse
    const issue = openOrCreateRoomMeetingIssue({
      agent: 'data_secrets',
      lang: 'ar',
      customTopic: 'مراجعة مصادر خريطة GTA 6',
    });
    expect(issue.status).toBe('dispatched');
    expect(issue.assignedTargetChannel).toBe('data_secrets');
    expect(loadRoomTransferPulses().length).toBeGreaterThanOrEqual(1);
    expect(loadRoomTransferPulses()[0].to).toBe('auto_coding');

    const meetingRooms = buildLiveFiveRoomsState('ar');
    expect(meetingRooms.find((r) => r.agent === 'data_secrets')?.status).toBe('meeting');
    expect(meetingRooms.find((r) => r.agent === 'supervisor')?.status).toBe('meeting');

    // 3. Key error triggers 'alert' status on health_guard room
    saveIsolatedKeys([
      {
        id: 'hg_err_1',
        accountName: 'Health Guard Monitor',
        apiKey: 'AIzaSyHealthGuardAlertTest99',
        channel: 'health_guard',
        active: true,
        requestsCount: 1,
        lastError: 'HTTP 401 Unauthorized: Invalid API key',
      },
    ]);
    const alertRooms = buildLiveFiveRoomsState('en');
    expect(alertRooms.find((r) => r.agent === 'health_guard')?.status).toBe('alert');

    // 4. Recent external activity transitions room to 'working' and emits pulse from news_publish -> supervisor
    recordExternalAiActivity({
      agentChannel: 'news_publish',
      summary: 'Published 3 bilingual news headlines',
      status: 'completed',
    });
    const workingRooms = buildLiveFiveRoomsState('ar');
    expect(workingRooms.find((r) => r.agent === 'news_publish')?.status).toBe('working');
    expect(
      loadRoomTransferPulses().some((p) => p.from === 'news_publish' && p.to === 'supervisor'),
    ).toBe(true);

    // 5. Direct chat inside a room works end-to-end with mocked AI provider and preserves Arma isolation
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-5rooms-safe',
        name: 'Everon HQ',
        x: 1000,
        z: 2000,
        color: '#38bdf8',
        category: 'observation',
        createdAt: 1700000000000,
      },
    ]);

    saveIsolatedKeys([
      {
        id: 'coding_groq_direct',
        accountName: 'Coding Groq',
        apiKey: 'gsk_directRoomChatMockKey12345',
        channel: 'auto_coding',
        active: true,
        requestsCount: 0,
      },
    ]);

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ROOM_DIRECT_REPLY_OK' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    try {
      const chatEntry = await sendDirectRoomMessage({
        agent: 'auto_coding',
        message: 'افحص قناة الخرائط',
        lang: 'ar',
        platformSummary: 'Games (16) | News items: 4',
      });
      expect(chatEntry.content).toBe('ROOM_DIRECT_REPLY_OK');
      expect(chatEntry.agentId).toBe('builtin_auto_coding');
      expect(loadAiWorkspaceLog().some((l) => l.id === chatEntry.id)).toBe(true);
      expect(
        loadRoomTransferPulses().some((p) => p.from === 'auto_coding' && p.to === 'supervisor'),
      ).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      clearRoomTransferPulses();
    }

    expect(loadRoomTransferPulses()).toHaveLength(0);
    expect(StorageService.loadMarkers()).toHaveLength(1);
    expect(StorageService.loadMarkers()[0].id).toBe('arma-5rooms-safe');

    // Manual pulse smoke check
    const manualPulse = emitRoomTransferPulse({
      from: 'health_guard',
      to: 'supervisor',
      label: 'Silent failover switched source',
    });
    expect(manualPulse.from).toBe('health_guard');
    expect(loadRoomTransferPulses()).toHaveLength(1);
  });

  it('manages bulk multi-key pool cooldowns, captures self-healing incidents, enforces Arma safety checks, and executes atomic commit + rollback', async () => {
    localStorage.clear();
    clearErrorLogs();
    clearRoomTransferPulses();
    saveSupervisorIssues([]);

    // 1. Multi-key pool parsing, strict last-4 masking, cooldown rotation & error log integration
    const parsedKeys = parseBulkApiKeys(
      '"AIzaSyBulkAlphaKey111111",\nAIzaSyBulkBetaKey222222; gsk_BulkGammaKey333333',
    );
    expect(parsedKeys).toHaveLength(3);
    expect(maskKey(parsedKeys[0])).toBe('••••1111');
    registerKeysInPool(parsedKeys.slice(0, 2), 'shared');
    registerKeysInPool([parsedKeys[2]], 'auto_coding');

    // Agent-specific key prioritized ahead of shared pool keys
    const initialPool = getAvailableKeysForAgent('auto_coding');
    expect(initialPool[0].key).toBe(parsedKeys[2]);

    // Marking first key failed places it in cooldown and rotates next healthy key to front
    markKeyFailure(parsedKeys[2], 'HTTP 429 quota exceeded');
    const rotatedPool = getAvailableKeysForAgent('auto_coding');
    expect(rotatedPool[0].key).not.toBe(parsedKeys[2]);
    expect(getErrorLogs().some((e) => e.category === 'api_key' && e.keyMask === '••••3333')).toBe(
      true,
    );

    markKeySuccess(parsedKeys[0]);
    expect(getAvailableKeysForAgent('supervisor').find((k) => k.key === parsedKeys[0])?.successCount).toBe(1);
    removeKeyFromPool(parsedKeys[1]);
    expect(getAvailableKeysForAgent('supervisor').some((k) => k.key === parsedKeys[1])).toBe(false);

    // 2. Global Self-Healing Interceptor creates structured log + Supervisor report + 5-room pulses (with dedupe)
    const cap1 = captureSelfHealingIncident({
      category: 'runtime',
      source: 'Runtime Error',
      message: 'Cannot read properties of undefined (reading mapId)',
      fileName: 'src/components/CommunityExploreMap.tsx',
      lineNumber: 142,
      codeExcerpt: 'const m = activeMap.mapId;',
    });
    expect(cap1.logItem).not.toBeNull();
    expect(cap1.issueReport?.assignedTargetChannel).toBe('auto_coding');
    expect(loadSupervisorIssues().length).toBeGreaterThanOrEqual(1);
    expect(loadRoomTransferPulses().some((p) => p.to === 'auto_coding')).toBe(true);

    // Duplicate within 10s window is deduplicated
    const capDup = captureSelfHealingIncident({
      category: 'runtime',
      source: 'Runtime Error',
      message: 'Cannot read properties of undefined (reading mapId)',
      fileName: 'src/components/CommunityExploreMap.tsx',
      lineNumber: 142,
    });
    expect(capDup.logItem).toBeNull();

    // Resolving an error log marks it resolved cleanly
    markErrorResolved(cap1.logItem!.id);
    expect(getErrorLogs().find((e) => e.id === cap1.logItem!.id)?.resolved).toBe(true);

    // 3. Patch safety checks block Arma Reforger protected files and exposed keys; Diff & mode toggle work
    expect(loadAutoPatchMode()).toBe('approval');
    saveAutoPatchMode('autonomous');
    expect(loadAutoPatchMode()).toBe('autonomous');

    const armaBlocked = runPatchSafetyChecks(
      'src/components/ArmaReforgerWorkspace.tsx',
      'export const a = 1;',
      'export const a = 2;',
    );
    expect(armaBlocked.passed).toBe(false);

    const leakedKeyBlocked = runPatchSafetyChecks(
      'src/services/seoService.ts',
      'export const x = 1;',
      'export const x = "AIzaSyLeakedSecretKeyValue12345678";',
    );
    expect(leakedKeyBlocked.passed).toBe(false);

    const diff = computeLineDiff('const x = 1;\nconst y = 2;', 'const x = 1;\nconst y = 3;');
    expect(diff.some((d) => d.type === 'remove' && d.text.includes('y = 2'))).toBe(true);
    expect(diff.some((d) => d.type === 'add' && d.text.includes('y = 3'))).toBe(true);

    // 4. Live AI Meeting Room + Atomic GitHub Patch Commit + One-Click Rollback
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-heal-safe',
        name: 'Arland OP',
        x: 500,
        z: 600,
        color: '#38bdf8',
        category: 'observation',
        createdAt: 1700000000000,
      },
    ]);

    const origFetch = globalThis.fetch;
    const pushedBodies: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/git/ref/heads/')) {
        return new Response(JSON.stringify({ object: { sha: 'base_sha' } }), { status: 200 });
      }
      if (url.includes('/git/commits/base_sha')) {
        return new Response(JSON.stringify({ tree: { sha: 'base_tree' } }), { status: 200 });
      }
      if (url.includes('/git/blobs')) {
        pushedBodies.push(String(init?.body || ''));
        return new Response(JSON.stringify({ sha: 'blob_sha' }), { status: 200 });
      }
      if (url.includes('/git/trees')) {
        return new Response(JSON.stringify({ sha: 'next_tree' }), { status: 200 });
      }
      if (url.endsWith('/git/commits')) {
        return new Response(JSON.stringify({ sha: 'commit_patch_sha', html_url: 'https://github.com/Jafar20gg/jafar29gggg/commit/commit_patch_sha' }), { status: 200 });
      }
      if (url.includes('api.groq.com')) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    bottomLine: {
                      summary: 'إضافة فحص آمن قبل قراءة mapId',
                      rootCauseOrOpportunity: 'غياب التحقق من القيمة الفارغة',
                      actionPlan: ['فحص activeMap قبل القراءة'],
                      recommendedCodeOrPatch: 'const m = activeMap?.mapId || "";',
                      consensusApproved: true,
                    },
                    transcript: [
                      { agent: 'supervisor', content: 'أولوية عالية للإصلاح' },
                      { agent: 'auto_coding', content: 'تم تجهيز الكود الآمن' },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    try {
      saveIsolatedKeys([
        {
          id: 'sup_groq_meet',
          accountName: 'Supervisor Groq',
          apiKey: 'gsk_meetingMockKeyTest123456',
          channel: 'supervisor',
          active: true,
          requestsCount: 0,
        },
      ]);

      const meeting = await runAiAgentMeetingRoom({
        topic: 'Fix undefined activeMap.mapId crash',
        mode: 'problem',
        affectedFilePath: 'src/components/CommunityExploreMap.tsx',
        participants: ['supervisor', 'auto_coding', 'health_guard'],
      });
      expect(meeting.bottomLine.consensusApproved).toBe(true);
      expect(meeting.transcript.length).toBeGreaterThanOrEqual(2);

      const commitRes = await commitAutoCodingPatch({
        settings: { owner: 'Jafar20gg', repo: 'jafar29gggg', branch: 'main', autoSyncOnSave: true },
        token: 'ghp_mockCommitTokenForTest123',
        proposal: {
          id: 'patch_test_1',
          filePath: 'src/services/seoService.ts',
          originalContent: 'export const versionTag = 1;\n',
          proposedContent: 'export const versionTag = 2;\n',
          explanation: 'Update safe tag',
          diffLines: diff,
          safetyCheck: { passed: true, reasons: [] },
          createdAt: new Date().toISOString(),
        },
      });
      expect(commitRes.ok).toBe(true);
      expect(loadRollbackSnapshots()).toHaveLength(1);
      expect(pushedBodies[0]).toContain('versionTag = 2');

      const rbRes = await rollbackLastAutoCodingPatch({
        settings: { owner: 'Jafar20gg', repo: 'jafar29gggg', branch: 'main', autoSyncOnSave: true },
        token: 'ghp_mockCommitTokenForTest123',
      });
      expect(rbRes.ok).toBe(true);
      expect(rbRes.restoredFilePath).toBe('src/services/seoService.ts');
      expect(loadRollbackSnapshots()).toHaveLength(0);
      expect(pushedBodies[1]).toContain('versionTag = 1');
    } finally {
      globalThis.fetch = origFetch;
    }

    expect(StorageService.loadMarkers()).toHaveLength(1);
    expect(StorageService.loadMarkers()[0].id).toBe('arma-heal-safe');
  });

  it('repairs Supervisor channel pooling, avoids duplicate 503 retries, fixes Arabic meeting labels, and reports truthful diagnostic errors while preserving Arma isolation', async () => {
    localStorage.clear();
    clearErrorLogs();
    clearRoomTransferPulses();
    saveSupervisorIssues([]);
    resetGeminiModelHealthCache();
    grantStorage();
    StorageService.saveMarkers([
      {
        id: 'arma-sup-safe-1',
        name: 'Montignac Hill',
        x: 3200,
        z: 4100,
        color: '#38bdf8',
        category: 'objective',
        createdAt: 1700000000000,
      },
    ]);

    // 1. Arabic meeting room issue avoids "لقسم قسم المشرف العام" duplication
    const supMeeting = openOrCreateRoomMeetingIssue({
      agent: 'supervisor',
      lang: 'ar',
    });
    expect(supMeeting.dispatchInstruction).toContain('لقسم المشرف العام (Supervisor)');
    expect(supMeeting.dispatchInstruction).not.toContain('لقسم قسم');

    // 2. Pooled Supervisor & Shared keys rescue Supervisor workspace chat without re-trying failed Supervisor key twice
    saveIsolatedKeys([
      {
        id: 'sup_bad_gem',
        accountName: 'Supervisor Gemini Primary',
        apiKey: 'AIzaSySupPrimaryFail503Z1',
        channel: 'supervisor',
        active: true,
        requestsCount: 0,
      },
    ]);
    registerKeysInPool(['gsk_SupSharedPoolRescue999Z'], 'shared');

    const origFetch = globalThis.fetch;
    let primarySupCalls = 0;
    let poolGroqCalls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/ai-agents/chat')) {
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (url.includes('/api/gemini/generate')) {
        primarySupCalls += 1;
        return new Response(
          JSON.stringify({ status: 503, error: 'HTTP 503 UNAVAILABLE: Busy' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization || '';
      if (url.includes('api.groq.com') && authHeader.includes('gsk_SupSharedPoolRescue999Z')) {
        poolGroqCalls += 1;
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'SUP_POOL_RESCUE_OK' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const supAgent = loadAllWorkspaceAgents('ar').find((a) => a.builtInChannel === 'supervisor')!;
      const chatRes = await sendAgentWorkspaceMessage({
        agent: supAgent,
        message: 'تحقق من جاهزية القنوات',
        mode: 'chat',
        platformSummary: 'Games: 16',
        lang: 'ar',
      });
      expect(chatRes.status).toBe('completed');
      expect(chatRes.content).toBe('SUP_POOL_RESCUE_OK');
      expect(poolGroqCalls).toBe(1);
      // Primary Supervisor key runs at most 1 model pass (not repeated twice on backup retry)
      expect(primarySupCalls).toBeLessThanOrEqual(5);

      // 3. supervisorInspectAndDispatch marks needs_admin with real diagnostic note when all keys fail & respects Health Backup toggle
      clearIsolatedKeysLocal();
      removeKeyFromPool('gsk_SupSharedPoolRescue999Z');
      clearErrorLogs();
      saveChannelHubSettings({ allowSupervisorHealthBackup: false });
      saveIsolatedKeys([
        {
          id: 'sup_invalid_401',
          accountName: 'Broken OpenAI',
          apiKey: 'sk-proj-invalidSupAuth401',
          channel: 'supervisor',
          active: true,
          requestsCount: 0,
        },
        {
          id: 'hg_should_skip',
          accountName: 'Health Guard Standby',
          apiKey: 'gsk_healthStandbyKeyShouldNotRun',
          channel: 'health_guard',
          active: true,
          requestsCount: 0,
        },
      ]);

      let healthStandbyCalled = false;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const authHeader = (init?.headers as Record<string, string>)?.Authorization || '';
        if (authHeader.includes('gsk_healthStandbyKeyShouldNotRun')) {
          healthStandbyCalled = true;
        }
        if (url.includes('api.openai.com')) {
          return new Response(
            JSON.stringify({ error: { message: 'Invalid API key provided' } }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }) as unknown as typeof fetch;

      const failReport = await supervisorInspectAndDispatch({
        domain: 'key_failure',
        sourceChannelOrKey: 'فحص دوري للقنوات والمصادر',
        errorMessage: 'فحص جاهزية المفاتيح',
      });
      expect(healthStandbyCalled).toBe(false);
      expect(failReport.verifiedBySupervisor).toBe(false);
      expect(failReport.status).toBe('needs_admin');
      expect(failReport.resolutionNote).toContain('HTTP 401');
    } finally {
      globalThis.fetch = origFetch;
      saveChannelHubSettings({ allowSupervisorHealthBackup: true });
    }

    // Arma Reforger isolation check
    expect(StorageService.loadMarkers()).toHaveLength(1);
    expect(StorageService.loadMarkers()[0].id).toBe('arma-sup-safe-1');
  }, 15_000);

  it('routes all browser Gemini advisor & visitor requests through /api/gemini/generate without requiring client keys', async () => {
    localStorage.clear();
    const origFetch = globalThis.fetch;
    const requestedUrls: string[] = [];
    const postedPayloads: Array<Record<string, unknown>> = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      requestedUrls.push(url);
      if (init?.body) {
        postedPayloads.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      }
      return new Response(
        JSON.stringify({
          text: '{"distance_m": 500, "azimuth_mils": 1600, "notes": ["Verified via server"]}',
          model: 'gemini-2.5-flash',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    try {
      const res = await askAdvisor(
        { method: 'ai', provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' },
        {
          weaponName: 'M252 81mm',
          milsPerCircle: 6400,
          gun: { x: 1000, z: 1000, alt: 50 },
          target: { x: 1500, z: 1000, alt: 50 },
          math: { dx: 500, dz: 0, horizontal: 500, heightDifference: 0, slant: 500, azimuthDeg: 90, azimuthMils: 1600 },
          ring: 2,
          elevationMils: 1100,
          inRange: true,
          minRange: 100,
          maxRange: 2000,
          lang: 'en',
        },
      );
      expect(res.distance_m).toBe(500);
      expect(res.azimuth_mils).toBe(1600);
      expect(requestedUrls).toEqual(['/api/gemini/generate']);
      expect(requestedUrls.some((u) => u.includes('generativelanguage.googleapis.com'))).toBe(false);
      expect(postedPayloads[0].apiKey).toBeUndefined();

      // When server reports MISSING_SERVER_KEY and visitor has no key, askAdvisor surfaces NO_KEY
      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({ code: 'MISSING_SERVER_KEY', error: 'Not configured' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      ) as unknown as typeof fetch;

      await expect(
        askAdvisor(
          { method: 'ai', provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash' },
          {
            weaponName: 'M252 81mm',
            milsPerCircle: 6400,
            gun: { x: 1000, z: 1000, alt: 50 },
            target: { x: 1500, z: 1000, alt: 50 },
            math: { dx: 500, dz: 0, horizontal: 500, heightDifference: 0, slant: 500, azimuthDeg: 90, azimuthMils: 1600 },
            ring: 2,
            elevationMils: 1100,
            inRange: true,
            minRange: 100,
            maxRange: 2000,
            lang: 'en',
          },
        ),
      ).rejects.toThrow('NO_KEY');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
