import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  X,
  ArrowUp,
  ArrowDown,
  Trash2,
  Edit3,
  Plus,
  Link2,
  Upload,
  Download,
  FileJson,
  Layers,
  Image as ImageIcon,
  Check,
  AlertCircle,
  LogIn,
  LogOut,
  Copy,
  Code2,
  FolderOpen,
  Lock,
  ShieldCheck,
  BarChart3,
  Megaphone,
  Pin,
  PinOff,
  Save,
  Eye,
  EyeOff,
  Sparkles,
  Newspaper,
  Github,
  KeyRound,
  RefreshCw,
  Send,
  Cloud,
  Database,
  MessageSquare,
  Clock,
  Compass,
  Bot,
  ExternalLink,
  Globe,
  Search,
  Cpu,
  Sliders,
  Wrench,
  Bug,
  Menu,
  ChevronDown,
  Activity,
} from 'lucide-react';
import {
  AdBannerMode,
  AdBannerPlacement,
  AdsConfig,
  AdSlotItem,
  CommunityMarkerRecord,
  DriveBackupFileEntry,
  ExploreMapConfig,
  GameDefinition,
  GameGenreCategory,
  GameNewsItem,
  GameQuestionRecord,
  GameThemePreset,
  GeminiSuggestionResult,
  GitHubSyncSettings,
  GitHubSyncStatusRecord,
  MapBackupSource,
  MediaCdnProvider,
  MediaCdnSettings,
  ModerationStatus,
  NewsCategory,
  OwnerPlatformGuardrails,
  PlatformLocale,
} from '../types';
import {
  authorizeGoogleDriveAccess,
  formatFirebaseAuthError,
  getInMemoryDriveAccessToken,
  isEmbeddedIframe,
} from '../firebase';
import {
  claimServerAdminPassword,
  fetchServerAdminStatus,
  loginWithServerAdminPasscode,
  type ServerAdminAuthStatus,
  type ServerAdminSession,
} from '../services/adminServerAuthService';
import { BACKEND_CONFIG, isOwnerAdminEmail } from '../config/backendConfig';
import { deletePlayerBugReport, loadPlayerBugReports, PlayerBugReport, resolvePlayerBugReport } from '../services/playerBugReportService';
import {
  formatNewsDate,
  getNewsCategoryLabel,
  isRtlLocale,
  pickLocalizedText,
} from '../i18n/platformI18n';
import { GAME_THEME_PRESET_OPTIONS, resolveGameTheme } from '../services/gameThemeService';
import { getMarkerVerificationStatus } from '../services/gameIsolation';
import {
  buildDataUrlFromChunks,
  classifyMapSourceUrl,
  computeNormalizedBounds,
  getExternalImageNaturalSize,
  MapSourceVerificationResult,
  PreparedUploadedImage,
  prepareUploadedMapImage,
  probeAndVerifyMapSource,
  sanitizeBackupSources,
  validateExternalMapUrl,
  validateIframeEmbedUrl,
  validateMarkerImageUrl,
} from '../services/mapImageService';
import {
  addCloudGameAnswer,
  buildMarkersExportJson,
  buildStaticGamesCatalogJson,
  buildStaticMapFileJson,
  BulkImportCategoryMode,
  BulkSecretsTreasuresImportResult,
  createExternalCustomMap,
  createUploadedCustomMap,
  deleteCustomGame,
  deleteCustomMap,
  parseAdSenseSnippet,
  parseBulkSecretsAndTreasuresJson,
  saveAdSlotsToCloud,
  saveCatalogGameOrder,
  saveCustomGame,
  saveNewsFeedToCloud,
  slugifyId,
} from '../services/platformCatalogService';
import {
  adminUpdateCommunityMarker,
  deleteOwnCommunityMarker,
  fetchAllCloudMarkersForAnalytics,
  importCommunityMarkersBatch,
  updateMarkerModerationCloud,
} from '../services/communityMarkersService';
import {
  addAnswerToLocalQuestion,
  adsConfigToSlotList,
  adSlotsToAdsConfig,
  buildSampleSecretsTreasuresJson,
  buildStaticNewsJson,
  clearBrowserMapCacheStorage,
  clearOwnerSecrets,
  computeGitHubSyncHealth,
  deleteLocalCustomGame,
  deleteLocalCustomMap,
  deleteVisitorMarker,
  fetchAllStaticAndLocalMapSnapshot,
  getStaticMapJsonPath,
  hideStaticMarker,
  importLocalGameSecretsBatch,
  importVisitorMarkersBatch,
  importVisitorRoutesBatch,
  isUploadedCustomMap,
  loadLastLocalMutationAtMs,
  loadLocalAutoDeletedCount,
  loadLocalGameSecrets,
  loadLocalNewsItems,
  loadOwnerGeminiKey,
  loadOwnerGitHubConfig,
  loadOwnerGitHubSyncStatus,
  loadOwnerGitHubToken,
  loadVisitorMarkers,
  markLocalCatalogMutation,
  mergeGameSecretGuides,
  mergeNewsItems,
  normalizeNewsItem,
  parseImportedMarkersCsv,
  purgeLocalUploadedMaps,
  resolveRelativeAssetUrl,
  sanitizeExploreMapConfig,
  saveLocalAdSlots,
  saveLocalCustomGame,
  saveLocalCustomMap,
  saveLocalNewsItems,
  saveOwnerGeminiKey,
  saveOwnerGitHubConfig,
  saveOwnerGitHubSyncStatus,
  saveOwnerGitHubToken,
  saveVisitorMarkers,
  setStaticMarkerPinnedOverride,
  updateVisitorMarker,
} from '../services/staticDataService';
import { clearProbeCache } from '../services/siteProbeService';
import { purgeDeletedMapsFromSessionAndSpots } from '../services/sessionResumeService';
import { saveScopedJson } from '../services/gameIsolation';
import {
  generateGameNewsWithGemini,
  suggestMarkersAndSourcesWithGemini,
} from '../services/geminiAdminService';
import {
  fetchShortNewsHeadlines,
  shortHeadlinesToGameNewsItems,
  validateAndNormalizeGitHubPat,
} from '../services/aiCuratorAndSync';
import {
  auditMarkersWithGemini,
  draftQuestionAnswerWithGemini,
  generateGamePortalWithGemini,
} from '../services/aiModeratorService';
import {
  AiAutopilotLogEntry,
  AiAutopilotSettings,
  clearAiAutopilotLog,
  getAutopilotScheduleInfo,
  hasAnyConfiguredAiKey,
  loadAiAutopilotLog,
  loadAiAutopilotSettings,
  probeServerAiConfigured,
  runFullSiteAutopilotCycle,
  saveAiAutopilotSettings,
} from '../services/aiAutopilotService';
import {
  resolveChannelKeyCandidates,
  StrictAgentChannel,
} from '../services/strictIsolatedAgentHub';
import {
  fetchGuardrailsFromFirestore,
  loadPlatformGuardrails,
  savePlatformGuardrails,
  syncGuardrailsWithFirestore,
} from '../services/platformGuardrailsService';
import {
  buildUnifiedMapPayload,
  discoverAndInjectNewSecrets,
} from '../services/autoMapSecretsInjector';
import {
  approveAndCloseSupervisorIssue,
  loadSupervisorIssues,
  supervisorInspectAndDispatch,
} from '../services/supervisorAgent';
import {
  buildAtlasDriveSnapshot,
  downloadDriveSnapshot,
  exportSnapshotToGoogleDrive,
  listDriveBackupSnapshots,
  loadOwnerMediaCdnSettings,
  saveOwnerMediaCdnSettings,
} from '../services/storageMeshService';
import {
  GitHubPublishResult,
  syncPlatformBundleToGitHub,
  testGitHubConnection,
} from '../services/githubSyncService';
import {
  loadOwnerSeoSiteUrl,
  resolveEffectiveSiteUrl,
  saveOwnerSeoSiteUrl,
} from '../services/seoService';
import { AdBannerBar } from './AdBannerBar';
import { AdminApiKeysPanel } from './AdminApiKeysPanel';
import { AiWorkspacePanel } from './AiWorkspacePanel';
import { AdminAccountSecurityPanel } from './AdminAccountSecurityPanel';
import { IsometricHqBlueprint } from './IsometricHqBlueprint';
import { SectionAiBar } from './SectionAiBar';
import { AutoCodingStudioPanel } from './AutoCodingStudioPanel';
import { KeyPoolAndErrorLogsPanel } from './KeyPoolAndErrorLogsPanel';
import { AgentMeetingRoomPanel, MeetingSeedInput } from './AgentMeetingRoomPanel';
import { AdminControlCenterPanel } from './AdminControlCenterPanel';
import { LiveAgentChatPanel } from './LiveAgentChatPanel';
import { AiMapArchitectPanel } from './AiMapArchitectPanel';
import { SmartProbePanel } from './SmartProbePanel';
import { AdminDataIsolationPanel } from './AdminDataIsolationPanel';
import { UnifiedTemplateGameImporterModal } from './UnifiedTemplateGameImporterModal';
import { RoyalOverviewDeck, Autonomous247AgentView } from './RoyalOperationsDeck';
import type { AutonomousSiteProbeReport, ProbeIssue } from '../services/siteProbeService';
import { markErrorResolved } from '../services/multiKeyPoolManager';
import { recordExternalAiActivity } from '../services/aiWorkspaceService';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  GlobalAppConfig,
  saveGlobalAppConfig,
} from '../services/appConfigService';
import { AccountRole, isEffectiveAdminSession } from '../services/userRoleService';

export type AdminModalTab =
  | 'controls'
  | 'data_isolation'
  | 'live_agent_chat'
  | 'smart_probe'
  | 'analytics'
  | 'live_blueprint'
  | 'auto_coding_studio'
  | 'key_pool_errors'
  | 'ai_workspace'
  | 'agents'
  | 'guardrails'
  | 'account_access'
  | 'maps'
  | 'games'
  | 'ads'
  | 'ai_news'
  | 'backup';

interface PlatformAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: AdminModalTab;
  initialGameId?: string;
  games: GameDefinition[];
  customMaps: ExploreMapConfig[];
  catalogOrder?: string[];
  activeGameId: string;
  activeMapId: string;
  activeExploreMap?: ExploreMapConfig | null;
  activeMapMarkers: CommunityMarkerRecord[];
  newsItems?: GameNewsItem[];
  onNewsItemsChange?: (nextLocalNews: GameNewsItem[]) => void;
  adsConfig: AdsConfig;
  adSlots?: AdSlotItem[];
  visitsCount?: number;
  onAdsConfigChange: (next: AdsConfig) => void;
  onAdSlotsChange?: (next: AdSlotItem[]) => void;
  lang: PlatformLocale;
  user: User | null;
  serverAdminSession?: ServerAdminSession | null;
  onServerAdminLogin?: (session: ServerAdminSession) => void;
  authError?: string | null;
  onClearAuthError?: () => void;
  onRequestSignIn: () => Promise<User | null>;
  onSignOut: () => Promise<void>;
  onSelectExploreMap: (gameId: string, mapId: string) => void;
  onOrderChanged: (newOrder: string[]) => void;
  onLocalCatalogChange?: () => void;
  questions?: GameQuestionRecord[];
  globalAppConfig?: GlobalAppConfig;
  onUpdateGlobalAppConfig?: (next: GlobalAppConfig) => Promise<void> | void;
  userRole?: AccountRole;
  onRunAiUpdateNow?: () => Promise<void> | void;
  aiUpdateBusy?: boolean;
}

const ACCENT_SWATCHES = ['#fbbf24', '#38bdf8', '#10b981', '#a855f7', '#ec4899', '#f97316'];

function analyzeBackupSourcesInput(
  rawText: string,
  defaultExternalKind: 'image_url' | 'xyz_tiles' | 'iframe_embed',
): {
  backups: MapBackupSource[];
  blockedLines: string[];
  invalidLines: string[];
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const candidates: Partial<MapBackupSource>[] = [];
  const blockedLines: string[] = [];
  const invalidLines: string[] = [];

  for (const line of lines) {
    let explicitKind: 'image_url' | 'xyz_tiles' | 'iframe_embed' | undefined;
    let rawTarget = line;
    const pipeIdx = line.indexOf('|');
    if (pipeIdx > 0) {
      const prefix = line.slice(0, pipeIdx).trim().toLowerCase();
      const rest = line.slice(pipeIdx + 1).trim();
      if (prefix === 'xyz_tiles' || prefix === 'image_url' || prefix === 'iframe_embed') {
        explicitKind = prefix;
        rawTarget = rest;
      }
    }

    const classified = classifyMapSourceUrl(rawTarget, explicitKind || defaultExternalKind);
    if (classified.blocked) {
      blockedLines.push(rawTarget);
      continue;
    }
    if (!classified.valid || !classified.normalized) {
      invalidLines.push(rawTarget);
      continue;
    }
    candidates.push({
      sourceType: explicitKind || classified.sourceType,
      sourceUrl: classified.normalized,
    });
  }

  return {
    backups: sanitizeBackupSources(candidates),
    blockedLines,
    invalidLines,
  };
}

function parseBackupSourcesInput(
  rawText: string,
  defaultExternalKind: 'image_url' | 'xyz_tiles' | 'iframe_embed',
): MapBackupSource[] {
  return analyzeBackupSourcesInput(rawText, defaultExternalKind).backups;
}

function parseDataFilesInput(rawText: string): string[] {
  return Array.from(
    new Set(
      rawText
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter(
          (s) =>
            s.length > 0 &&
            !s.includes('..') &&
            (/^https?:\/\//i.test(s) || s.startsWith('./')),
        ),
    ),
  ).slice(0, 8);
}

export const PlatformAdminModal: React.FC<PlatformAdminModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'controls',
  initialGameId,
  games,
  customMaps,
  catalogOrder = [],
  activeGameId,
  activeMapId,
  activeExploreMap = null,
  activeMapMarkers,
  newsItems = [],
  onNewsItemsChange,
  adsConfig,
  adSlots,
  visitsCount = 1,
  onAdsConfigChange,
  onAdSlotsChange,
  lang,
  user,
  serverAdminSession = null,
  onServerAdminLogin,
  authError = null,
  onClearAuthError,
  onRequestSignIn,
  onSignOut,
  onSelectExploreMap,
  onOrderChanged,
  onLocalCatalogChange,
  questions = [],
  globalAppConfig,
  onUpdateGlobalAppConfig,
  userRole = 'user',
  onRunAiUpdateNow,
  aiUpdateBusy = false,
}) => {
  const isAr = lang === 'ar';
  const isRtl = isRtlLocale(lang);
  const isOwner = isEffectiveAdminSession({
    user,
    userRole,
    serverAdminSession,
  });
  const effectiveGlobalConfig = globalAppConfig || DEFAULT_GLOBAL_APP_CONFIG;
  const handleGlobalConfigUpdate = async (nextConfig: GlobalAppConfig) => {
    if (onUpdateGlobalAppConfig) {
      await onUpdateGlobalAppConfig(nextConfig);
      return;
    }
    await saveGlobalAppConfig(nextConfig, user);
  };

  // ALL Hooks MUST live above `if (!isOpen) return null;` (fixes React Error #310)
  const [tab, setTab] = useState<AdminModalTab>(initialTab);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [navSearchQuery, setNavSearchQuery] = useState('');
  const [focusedAgentChannel, setFocusedAgentChannel] = useState<StrictAgentChannel | null>(null);
  const [meetingSeedInput, setMeetingSeedInput] = useState<MeetingSeedInput | null>(null);
  const [liveAgentChatProbe, setLiveAgentChatProbe] = useState<AutonomousSiteProbeReport | null>(
    null,
  );
  const [guardrailsCfg, setGuardrailsCfg] = useState<OwnerPlatformGuardrails>(() =>
    loadPlatformGuardrails(),
  );
  const [guardrailRuleTitle, setGuardrailRuleTitle] = useState('');
  const [guardrailRuleDesc, setGuardrailRuleDesc] = useState('');
  const [guardrailsSyncBusy, setGuardrailsSyncBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'map' | 'games' | 'news' | null>(null);
  const [previewTarget, setPreviewTarget] = useState<'map' | 'games' | 'news' | null>(null);

  // --- Owner Auth Gate State ---
  const [authGateBusy, setAuthGateBusy] = useState(false);
  const [authGateError, setAuthGateError] = useState<string | null>(null);
  const [authGateNotice, setAuthGateNotice] = useState<string | null>(null);
  const [serverAuthStatus, setServerAuthStatus] = useState<ServerAdminAuthStatus | null>(null);
  const [serverPasscodeInput, setServerPasscodeInput] = useState('');
  const [serverConfirmPasscodeInput, setServerConfirmPasscodeInput] = useState('');
  const [showServerPasscode, setShowServerPasscode] = useState(false);

  // --- Analytics & Moderation State ---
  const [cloudAnalyticsMarkers, setCloudAnalyticsMarkers] = useState<CommunityMarkerRecord[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [markerSearch, setMarkerSearch] = useState('');
  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);
  const [editMarkerTitle, setEditMarkerTitle] = useState('');
  const [editMarkerGuide, setEditMarkerGuide] = useState('');

  // --- Games Manager State ---
  const [editingGameId, setEditingGameId] = useState<string | undefined>(undefined);
  const [gameName, setGameName] = useState('');
  const [gameNameAr, setGameNameAr] = useState('');
  const [gameBadge, setGameBadge] = useState('');
  const [gameDesc, setGameDesc] = useState('');
  const [gameAccent, setGameAccent] = useState('#fbbf24');
  const [gameThemePreset, setGameThemePreset] = useState<GameThemePreset>('auto');
  const [gameGenre, setGameGenre] = useState<GameGenreCategory>('open_world');
  const [gameReleaseYear, setGameReleaseYear] = useState<string>('');
  const [aiGameTitleInput, setAiGameTitleInput] = useState('');

  // --- Maps Manager State ---
  const exploreGames = useMemo(
    () => games.filter((g) => g.mode === 'community_explore'),
    [games],
  );
  const [mapTargetGameId, setMapTargetGameId] = useState<string>(
    initialGameId && initialGameId !== 'arma_reforger'
      ? initialGameId
      : exploreGames[0]?.id || 'gta6',
  );
  const [mapMode, setMapMode] = useState<'external' | 'upload'>('external');
  const [externalKind, setExternalKind] = useState<'image_url' | 'xyz_tiles' | 'iframe_embed'>('image_url');
  const [mapName, setMapName] = useState('');
  const [mapNameAr, setMapNameAr] = useState('');
  const [mapDesc, setMapDesc] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [coordW, setCoordW] = useState(8000);
  const [coordH, setCoordH] = useState(8000);
  const [minZoom, setMinZoom] = useState(-3);
  const [maxNativeZoom, setMaxNativeZoom] = useState(5);
  const [maxZoom, setMaxZoom] = useState(7);
  const [tileSize, setTileSize] = useState(256);
  const [backupSourcesText, setBackupSourcesText] = useState('');
  const [extraDataFilesText, setExtraDataFilesText] = useState('');
  const [preparedUpload, setPreparedUpload] = useState<PreparedUploadedImage | null>(null);
  const [sourceVerifyBusy, setSourceVerifyBusy] = useState(false);
  const [sourceVerifyStatus, setSourceVerifyStatus] = useState<MapSourceVerificationResult | null>(null);
  const [backupVerifyReport, setBackupVerifyReport] = useState<
    Array<{ sourceType: string; ok: boolean; reasonAr: string; reasonEn: string }>
  >([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [quickBackupGameId, setQuickBackupGameId] = useState<string>(
    initialGameId && initialGameId !== 'arma_reforger'
      ? initialGameId
      : exploreGames[0]?.id || 'gta6',
  );
  const [quickBackupMapId, setQuickBackupMapId] = useState<string>('open_gta6');
  const [quickBackupUrl, setQuickBackupUrl] = useState<string>('');
  const [quickBackupLabel, setQuickBackupLabel] = useState<string>('');
  const [quickBackupBusy, setQuickBackupBusy] = useState<boolean>(false);
  const [unifiedImporterOpen, setUnifiedImporterOpen] = useState<boolean>(false);

  // --- Multi-Slot Ad Manager State ---
  const [draftAdSlots, setDraftAdSlots] = useState<AdSlotItem[]>(() =>
    adSlots || adsConfigToSlotList(adsConfig),
  );
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [draftAdForm, setDraftAdForm] = useState<AdSlotItem>({
    id: 'new',
    enabled: true,
    mode: 'banner',
    placement: 'bottom_strip',
    title: '',
    imageUrl: '',
    linkUrl: '',
    adClient: '',
    adSlot: '',
  });
  const [adSenseSnippet, setAdSenseSnippet] = useState('');

  // --- Bulk Secrets & Treasures JSON + CSV Importer State ---
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBulkImport, setPendingBulkImport] = useState<BulkSecretsTreasuresImportResult | null>(null);
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [importCategoryMode, setImportCategoryMode] = useState<BulkImportCategoryMode>('auto');
  const [importMergeMode, setImportMergeMode] = useState<'merge' | 'replace'>('merge');
  const [importTargetGameId, setImportTargetGameId] = useState<string>(
    activeGameId !== 'arma_reforger' ? activeGameId : exploreGames[0]?.id || 'gta6',
  );
  const [importTargetMapId, setImportTargetMapId] = useState<string>(
    activeGameId !== 'arma_reforger' && activeMapId
      ? activeMapId
      : exploreGames[0]?.maps?.[0]?.mapId || 'open_gta6',
  );
  const [lastImportedTarget, setLastImportedTarget] = useState<{
    gameId: string;
    mapId: string;
    markersCount: number;
    guidesCount: number;
    ghSynced?: boolean;
    ghError?: string;
  } | null>(null);

  // --- Gemini AI Assistant & News Feed State (Owner-Browser Key Only) ---
  const [geminiKeyInput, setGeminiKeyInput] = useState(() => loadOwnerGeminiKey());
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [aiTargetGameId, setAiTargetGameId] = useState<string>(
    activeGameId !== 'arma_reforger' ? activeGameId : exploreGames[0]?.id || 'gta6',
  );
  const [aiMapTargetId, setAiMapTargetId] = useState<string>(
    activeGameId !== 'arma_reforger' && activeMapId
      ? activeMapId
      : exploreGames[0]?.maps?.[0]?.mapId || 'open_gta6',
  );
  const [aiNewsPrompt, setAiNewsPrompt] = useState('');
  const [aiMarkerPrompt, setAiMarkerPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<GeminiSuggestionResult | null>(null);
  const [manualNewsGameId, setManualNewsGameId] = useState<string>('gta6');
  const [manualNewsCategory, setManualNewsCategory] = useState<NewsCategory>('update');
  const [manualNewsTitleAr, setManualNewsTitleAr] = useState('');
  const [manualNewsTitleEn, setManualNewsTitleEn] = useState('');
  const [manualNewsSummaryAr, setManualNewsSummaryAr] = useState('');
  const [manualNewsSummaryEn, setManualNewsSummaryEn] = useState('');
  const [manualNewsImageUrl, setManualNewsImageUrl] = useState('');
  const [manualNewsLinkUrl, setManualNewsLinkUrl] = useState('');
  const [manualNewsPinned, setManualNewsPinned] = useState(false);

  // --- Owner-Only GitHub Auto-Sync, Google Drive Backup & Media CDN State ---
  const [githubCfg, setGithubCfg] = useState<GitHubSyncSettings>(() => loadOwnerGitHubConfig());
  const [githubTokenInput, setGithubTokenInput] = useState(() => loadOwnerGitHubToken());
  const [seoSiteUrlInput, setSeoSiteUrlInput] = useState(
    () => loadOwnerSeoSiteUrl() || resolveEffectiveSiteUrl({ githubCfg: loadOwnerGitHubConfig() }),
  );
  const [showGitHubToken, setShowGitHubToken] = useState(false);
  const [githubSyncBusy, setGithubSyncBusy] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<GitHubPublishResult | null>(null);
  const [syncStatusRecord, setSyncStatusRecord] = useState<GitHubSyncStatusRecord | null>(() =>
    loadOwnerGitHubSyncStatus(),
  );
  const [lastMutationMs, setLastMutationMs] = useState<number>(() => loadLastLocalMutationAtMs());
  const [driveConnected, setDriveConnected] = useState(() => Boolean(getInMemoryDriveAccessToken()));
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFileEntry[]>([]);
  const [pendingDriveRestore, setPendingDriveRestore] = useState<DriveBackupFileEntry | null>(null);
  const [mediaCdnCfg, setMediaCdnCfg] = useState<MediaCdnSettings>(() => loadOwnerMediaCdnSettings());
  const [showMediaCdnKey, setShowMediaCdnKey] = useState(false);
  const [qaAiBusyId, setQaAiBusyId] = useState<string | null>(null);
  const [autopilotCfg, setAutopilotCfg] = useState<AiAutopilotSettings>(() =>
    loadAiAutopilotSettings(),
  );
  const [autopilotLog, setAutopilotLog] = useState<AiAutopilotLogEntry[]>(() =>
    loadAiAutopilotLog(),
  );
  const [autopilotBusy, setAutopilotBusy] = useState(false);
  const [playerBugReports, setPlayerBugReports] = useState<PlayerBugReport[]>(() => loadPlayerBugReports());
  const [aiConsoleInput, setAiConsoleInput] = useState('');
  const [aiConsoleReply, setAiConsoleReply] = useState<string | null>(null);
  const [aiConsoleBusy, setAiConsoleBusy] = useState(false);
  const [aiDetectedMapUrl, setAiDetectedMapUrl] = useState<{ url: string; gameId: string } | null>(null);

  const handleRunOwnerAiCommand = async (rawPrompt?: string) => {
    const cmd = (rawPrompt ?? aiConsoleInput).trim();
    if (!cmd || aiConsoleBusy) return;
    setAiConsoleBusy(true);
    setAiDetectedMapUrl(null);
    try {
      const lower = cmd.toLowerCase();
      const urlMatch = cmd.match(/https?:\/\/[^\s"'<>]+/i);
      const targetGame =
        lower.includes('rdr2') || lower.includes('ريد ديد')
          ? 'rdr2'
          : lower.includes('gta') || lower.includes('جي تي اي')
            ? 'gta6'
            : lower.includes('elden') || lower.includes('الدن')
              ? 'elden_ring'
              : activeGameId !== 'arma_reforger'
                ? activeGameId
                : 'rdr2';

      if (urlMatch) {
        const candidateUrl = urlMatch[0];
        const kind: 'image_url' | 'xyz_tiles' = candidateUrl.includes('{z}') ? 'xyz_tiles' : 'image_url';
        const check = await probeAndVerifyMapSource({
          sourceType: kind,
          sourceUrl: candidateUrl,
          resolveUrl: resolveRelativeAssetUrl,
        });
        if (check.ok && check.normalizedUrl) {
          setAiDetectedMapUrl({ url: check.normalizedUrl, gameId: targetGame });
          setAiConsoleReply(
            isAr
              ? `تم فحص الرابط بنجاح وهو صالح للعمل على خريطة (${targetGame}) ✓
الرابط: ${check.normalizedUrl}
اضغط الزر بالأسفل لفتحه وتطبيقه مباشرة في محرر الخرائط.`
              : `Verified map URL for (${targetGame}): ${check.normalizedUrl}`
          );
        } else {
          setAiConsoleReply(
            isAr
              ? `فحصت الرابط لكنه محظور أو لا يعيد صورة صالحة: ${check.reasonAr}`
              : `URL check failed: ${check.reasonEn}`
          );
        }
        return;
      }

      if (lower.includes('بلاغ') || lower.includes('مشاكل') || lower.includes('bug')) {
        const fresh = loadPlayerBugReports();
        setPlayerBugReports(fresh);
        const openCount = fresh.filter((r) => r.status === 'open').length;
        setAiConsoleReply(
          isAr
            ? `يوجد حالياً ${openCount} بلاغ(ات) مفتوحة من أصل ${fresh.length}. يمكنك مراجعتها وحلها في تبويب «المفتش الذكي & السجلات».`
            : `Found ${openCount} open bug report(s) out of ${fresh.length}. Open Smart Inspector & Logs to review.`
        );
        return;
      }
      if (lower.includes('24/7') || lower.includes('دورة') || lower.includes('تحديث')) {
        await handleRunFullAiAutopilot();
        setAiConsoleReply(isAr ? 'تم تنفيذ دورة 24/7 وتحديث البيانات بنجاح.' : 'Triggered 24/7 autopilot cycle.');
        return;
      }
      if (lower.includes('حالة') || lower.includes('status')) {
        const openBugs = loadPlayerBugReports().filter((r) => r.status === 'open').length;
        setAiConsoleReply(
          isAr
            ? `الحالة العامة: ${games.length} لعبة، ${newsItems.length} خبر، مفتاح Gemini: ${geminiKeyInput.trim() ? 'محفوظ ✓' : 'غير مدخل'}، بلاغات مفتوحة: ${openBugs}.`
            : `Status: ${games.length} games, ${newsItems.length} news, Gemini key: ${geminiKeyInput.trim() ? 'Saved' : 'Missing'}, open bugs: ${openBugs}.`
        );
        return;
      }

      const wantsWebSearch =
        lower.includes('ابحث') ||
        lower.includes('بحث') ||
        lower.includes('انترنت') ||
        lower.includes('خريطة') ||
        lower.includes('رابط') ||
        lower.includes('search') ||
        lower.includes('map') ||
        lower.includes('rdr2') ||
        lower.includes('ريد ديد');

      const key = geminiKeyInput.trim();
      const endpoint = key
        ? `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`
        : '/api/ai';
      const systemPrompt = wantsWebSearch
        ? `أنت المساعد الإداري الذكي لموقع Atlas GameNews. ابحث في الإنترنت عن مصادر خرائط مفتوحة المصدر أو مسموح بها (مثل Wikimedia Commons أو مستودعات GitHub المفتوحة أو خرائط غير محمية بحظر CORS) لطلب المالك التالي، واذكر الروابط المباشرة إن وجدت: ${cmd}`
        : `أنت المساعد الإداري الذكي لموقع Atlas GameNews (${games.length} ألعاب، ${newsItems.length} أخبار). أجب بإيجاز ووضوح على طلب المالك: ${cmd}`;

      const payload = key
        ? {
            contents: [{ parts: [{ text: systemPrompt }] }],
            ...(wantsWebSearch ? { tools: [{ google_search: {} }] } : {}),
          }
        : {
            prompt: systemPrompt,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        setAiConsoleReply(
          isAr
            ? `تعذر الاتصال بالذكاء الاصطناعي (${res.status}). تأكد من حفظ مفتاح Gemini API بالأعلى. ${errBody.slice(0, 100)}`
            : `AI error (${res.status}). Verify your Gemini API key above.`
        );
        return;
      }
      const data = await res.json();
      const text =
        data?.text ||
        data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('\n').trim() ||
        (isAr ? 'تم تنفيذ الطلب بنجاح.' : 'Command completed.');
      const groundingChunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const webLinks = groundingChunks
        .map((c: { web?: { title?: string; uri?: string } }) => c?.web?.uri ? `• ${c.web.title || 'مصدر'}: ${c.web.uri}` : '')
        .filter(Boolean)
        .slice(0, 5);
      const replyText = webLinks.length
        ? `${text}\n\n${isAr ? 'مصادر الإنترنت المكتشفة:' : 'Web Sources:'}\n${webLinks.join('\n')}`
        : String(text);
      const foundDirectImg = replyText.match(/https?:\/\/[^\s"'<>]+\.(?:png|jpg|jpeg|webp|json)/i);
      if (foundDirectImg) {
        setAiDetectedMapUrl({ url: foundDirectImg[0], gameId: targetGame });
      }
      setAiConsoleReply(replyText);
    } catch (err) {
      setAiConsoleReply(err instanceof Error ? err.message : 'AI command failed');
    } finally {
      setAiConsoleBusy(false);
    }
  };

  const patCheck = useMemo(
    () => validateAndNormalizeGitHubPat(githubTokenInput),
    [githubTokenInput],
  );

  const syncHealth = useMemo(
    () =>
      computeGitHubSyncHealth({
        syncStatus: syncStatusRecord,
        lastMutationMs,
        isSyncing: githubSyncBusy,
        hasToken: Boolean(patCheck.normalized),
      }),
    [syncStatusRecord, lastMutationMs, githubSyncBusy, patCheck.normalized],
  );

  const refreshLocalSyncClock = (markChanged = false) => {
    if (markChanged) {
      const ts = markLocalCatalogMutation();
      setLastMutationMs(ts);
    } else {
      setLastMutationMs(loadLastLocalMutationAtMs());
    }
  };

  const formatSyncDateTime = (tsMs: number | null | undefined): string => {
    if (!tsMs) return '';
    try {
      return new Intl.DateTimeFormat(isAr ? 'ar-EG' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(tsMs));
    } catch {
      return new Date(tsMs).toISOString().slice(0, 19).replace('T', ' ');
    }
  };

  // Sync modal props, draft ads, and owner vault secrets on open
  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setNavMenuOpen(false);
      setNavSearchQuery('');
      setFocusedAgentChannel(null);
      setNotice(null);
      setAuthGateError(null);
      setAuthGateNotice(null);
      setDraftAdSlots(adSlots || adsConfigToSlotList(adsConfig));
      setGeminiKeyInput(loadOwnerGeminiKey());
      setGithubCfg(loadOwnerGitHubConfig());
      setGithubTokenInput(loadOwnerGitHubToken());
      setSyncStatusRecord(loadOwnerGitHubSyncStatus());
      setLastMutationMs(loadLastLocalMutationAtMs());
      setMediaCdnCfg(loadOwnerMediaCdnSettings());
      setAutopilotCfg(loadAiAutopilotSettings());
      setAutopilotLog(loadAiAutopilotLog());
      setGuardrailsCfg(loadPlatformGuardrails());
      setDriveConnected(Boolean(getInMemoryDriveAccessToken()));
      setPendingDriveRestore(null);
      if (initialGameId && initialGameId !== 'arma_reforger') {
        setMapTargetGameId(initialGameId);
        setAiTargetGameId(initialGameId);
      }
      if (activeGameId !== 'arma_reforger') {
        setImportTargetGameId(activeGameId);
        setAiTargetGameId(activeGameId);
        if (activeMapId) {
          setImportTargetMapId(activeMapId);
          setAiMapTargetId(activeMapId);
        }
      }
    }
  }, [isOpen, initialTab, initialGameId, adsConfig, adSlots, activeGameId, activeMapId]);

  useEffect(() => {
    if (!isOpen || isOwner) return;
    let cancelled = false;
    void fetchServerAdminStatus().then((status) => {
      if (!cancelled) {
        setServerAuthStatus(status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isOwner]);

  // Fetch analytics markers when authenticated owner views Analytics
  useEffect(() => {
    if (!isOpen || !isOwner || tab !== 'analytics') return;
    let cancelled = false;
    setAnalyticsLoading(true);
    void fetchAllCloudMarkersForAnalytics()
      .then((list) => {
        if (!cancelled) setCloudAnalyticsMarkers(list);
      })
      .finally(() => {
        if (!cancelled) setAnalyticsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isOwner, tab]);

  const mapJsonText = useMemo(() => {
    if (activeGameId === 'arma_reforger' || !activeExploreMap) {
      return buildMarkersExportJson(activeGameId, activeMapId, activeMapMarkers);
    }
    return buildStaticMapFileJson(activeExploreMap, activeMapMarkers);
  }, [activeGameId, activeMapId, activeExploreMap, activeMapMarkers]);

  const gamesJsonText = useMemo(
    () => buildStaticGamesCatalogJson(games, catalogOrder, adSlotsToAdsConfig(draftAdSlots), draftAdSlots),
    [games, catalogOrder, draftAdSlots],
  );

  const newsJsonText = useMemo(() => buildStaticNewsJson(newsItems), [newsItems]);

  // Combined analytics dataset (deduped by id: cloud + active map static/local)
  const analyticsDataset = useMemo(() => {
    const byId = new Map<string, CommunityMarkerRecord>();
    cloudAnalyticsMarkers.forEach((m) => byId.set(m.id, m));
    activeMapMarkers.forEach((m) => byId.set(m.id, m));
    const all = Array.from(byId.values());
    const verifiedCount = all.filter(
      (m) => getMarkerVerificationStatus(m.confirmCount, m.rejectCount) === 'verified',
    ).length;
    const pinnedCount = all.filter((m) => m.pinned).length;
    const autoDeletedCount = loadLocalAutoDeletedCount();

    const mapCounts: Record<string, number> = {};
    all.forEach((m) => {
      const k = `${m.gameId} / ${m.mapId}`;
      mapCounts[k] = (mapCounts[k] || 0) + 1;
    });
    const topMaps = Object.entries(mapCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    return {
      all,
      total: all.length,
      verifiedCount,
      pinnedCount,
      autoDeletedCount,
      topMaps,
    };
  }, [cloudAnalyticsMarkers, activeMapMarkers]);

  const moderationList = useMemo(() => {
    const q = markerSearch.trim().toLowerCase();
    const list = activeMapMarkers.length > 0 ? activeMapMarkers : analyticsDataset.all;
    if (!q) return list;
    return list.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.mapId.toLowerCase().includes(q) ||
        m.gameId.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q),
    );
  }, [activeMapMarkers, analyticsDataset.all, markerSearch]);

  if (!isOpen) return null;

  // --- Owner Auth Gate Handler (Google Sign-In Primary) ---
  const handleOwnerGoogleSignIn = async () => {
    setAuthGateBusy(true);
    setAuthGateError(null);
    onClearAuthError?.();
    try {
      const signedIn = await onRequestSignIn();
      if (signedIn && !isOwnerAdminEmail(signedIn.email)) {
        setAuthGateError(
          isAr
            ? `الحساب (${signedIn.email || ''}) لا يملك صلاحية المالك — سجّل الدخول بحساب مصرح له أو استخدم كلمة مرور الخادم.`
            : `This Google account (${signedIn.email || ''}) does not have owner permissions — sign in with an authorized account or use Server Owner Passcode.`,
        );
      }
    } catch (err) {
      setAuthGateError(formatFirebaseAuthError(err, lang));
    } finally {
      setAuthGateBusy(false);
    }
  };

  // --- Server-Verified Owner Passcode / First-Run Setup Handler ---
  const handleServerPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPass = serverPasscodeInput.trim();
    if (cleanPass.length < 6) {
      setAuthGateError(
        isAr
          ? 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.'
          : 'Owner password must be at least 6 characters.',
      );
      return;
    }

    const isClaimMode = serverAuthStatus?.mode === 'needs_claim';
    if (isClaimMode && cleanPass !== serverConfirmPasscodeInput.trim()) {
      setAuthGateError(
        isAr ? 'كلمتا المرور غير متطابقتين.' : 'Password and confirmation do not match.',
      );
      return;
    }

    setAuthGateBusy(true);
    setAuthGateError(null);
    setAuthGateNotice(null);
    onClearAuthError?.();
    try {
      const session = isClaimMode
        ? await claimServerAdminPassword(cleanPass)
        : await loginWithServerAdminPasscode(cleanPass);
      setServerPasscodeInput('');
      setServerConfirmPasscodeInput('');
      onServerAdminLogin?.(session);
      setServerAuthStatus({ available: true, mode: 'passcode_ready', source: session.source });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      if (code === 'NEEDS_CLAIM') {
        setServerAuthStatus({ available: true, mode: 'needs_claim', source: 'unclaimed' });
      }
      setAuthGateError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر التحقق من كلمة مرور المالك.'
            : 'Could not verify owner password.',
      );
    } finally {
      setAuthGateBusy(false);
    }
  };

  // --- Marker Moderation Handlers ---
  const handleTogglePinMarker = async (m: CommunityMarkerRecord) => {
    setBusy(true);
    setNotice(null);
    const nextPinned = !m.pinned;
    try {
      if (m.sourceScope === 'cloud') {
        await adminUpdateCommunityMarker(m.id, { pinned: nextPinned });
        setCloudAnalyticsMarkers((prev) =>
          prev.map((item) => (item.id === m.id ? { ...item, pinned: nextPinned } : item)),
        );
      } else if (m.sourceScope === 'local') {
        updateVisitorMarker(m.gameId, m.mapId, m.id, { pinned: nextPinned });
        onLocalCatalogChange?.();
      } else {
        setStaticMarkerPinnedOverride(m.gameId, m.mapId, m.id, nextPinned);
        onLocalCatalogChange?.();
      }
      setNotice({
        type: 'ok',
        text: nextPinned
          ? isAr
            ? 'تم تثبيت العلامة بنجاح (محمية من الحذف التلقائي).'
            : 'Marker pinned (protected from auto-delete).'
          : isAr
          ? 'تم إلغاء تثبيت العلامة.'
          : 'Marker unpinned.',
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Pin update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMarkerEdit = async (m: CommunityMarkerRecord) => {
    if (editMarkerTitle.trim().length < 2) return;
    setBusy(true);
    setNotice(null);
    try {
      if (m.sourceScope === 'cloud') {
        await adminUpdateCommunityMarker(m.id, {
          title: editMarkerTitle.trim(),
          accessGuide: editMarkerGuide.trim(),
        });
        setCloudAnalyticsMarkers((prev) =>
          prev.map((item) =>
            item.id === m.id
              ? { ...item, title: editMarkerTitle.trim(), accessGuide: editMarkerGuide.trim() }
              : item,
          ),
        );
      } else if (m.sourceScope === 'local') {
        updateVisitorMarker(m.gameId, m.mapId, m.id, {
          title: editMarkerTitle.trim(),
          accessGuide: editMarkerGuide.trim(),
        });
        onLocalCatalogChange?.();
      }
      setEditingMarkerId(null);
      setNotice({ type: 'ok', text: isAr ? 'تم تحديث العلامة.' : 'Marker updated.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminDeleteMarker = async (m: CommunityMarkerRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      if (m.sourceScope === 'cloud') {
        await deleteOwnCommunityMarker(m.id);
        setCloudAnalyticsMarkers((prev) => prev.filter((item) => item.id !== m.id));
      } else if (m.sourceScope === 'local') {
        deleteVisitorMarker(m.gameId, m.mapId, m.id);
        onLocalCatalogChange?.();
      } else {
        hideStaticMarker(m.gameId, m.mapId, m.id);
        onLocalCatalogChange?.();
      }
      setNotice({ type: 'ok', text: isAr ? 'تم حذف العلامة.' : 'Marker removed.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSetMarkerModerationStatus = async (
    m: CommunityMarkerRecord,
    status: ModerationStatus,
    reason?: string,
  ) => {
    setBusy(true);
    setNotice(null);
    const cleanReason =
      reason ||
      (status === 'verified'
        ? isAr
          ? 'اعتماد يدوي من المشرف'
          : 'Approved by moderator'
        : isAr
        ? 'تم الرفض من المشرف'
        : 'Rejected by moderator');
    try {
      if (m.sourceScope === 'cloud') {
        await updateMarkerModerationCloud(m.id, {
          moderationStatus: status,
          moderationReason: cleanReason,
        });
        setCloudAnalyticsMarkers((prev) =>
          prev.map((item) =>
            item.id === m.id
              ? { ...item, moderationStatus: status, moderationReason: cleanReason }
              : item,
          ),
        );
      } else if (m.sourceScope === 'local') {
        updateVisitorMarker(m.gameId, m.mapId, m.id, {
          moderationStatus: status,
          moderationReason: cleanReason,
        });
        onLocalCatalogChange?.();
      }
      setNotice({
        type: 'ok',
        text:
          status === 'verified'
            ? isAr
              ? `تم اعتماد "${m.title}".`
              : `Approved "${m.title}".`
            : isAr
            ? `تم رفض "${m.title}".`
            : `Marked "${m.title}" as rejected.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Moderation update failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBatchGeminiAuditMarkers = async () => {
    const key = geminiKeyInput.trim() || undefined;
    const pending = moderationList.filter(
      (m) => m.sourceScope !== 'static' && m.moderationStatus === 'pending_review',
    );
    const targets = (
      pending.length > 0
        ? pending
        : moderationList.filter((m) => m.sourceScope !== 'static' && !m.localizedTitle)
    ).slice(0, 12);

    if (targets.length === 0) {
      setNotice({
        type: 'ok',
        text: isAr
          ? 'لا توجد علامات معلّقة أو غير مترجمة للمراجعة حالياً.'
          : 'No pending or unlocalized community markers need Gemini audit right now.',
      });
      return;
    }

    setAiBusy(true);
    setNotice(null);
    try {
      const targetGame = games.find((g) => g.id === targets[0].gameId);
      const results = await auditMarkersWithGemini({
        apiKey: key,
        gameName: targetGame?.name || targets[0].gameId,
        coordWidth: activeExploreMap?.coordWidth || 8000,
        coordHeight: activeExploreMap?.coordHeight || 8000,
        markers: targets,
      });

      let applied = 0;
      for (const res of results) {
        const orig = targets.find((item) => item.id === res.id);
        if (!orig) continue;
        if (orig.sourceScope === 'cloud') {
          await updateMarkerModerationCloud(orig.id, {
            moderationStatus: res.status,
            moderationReason: res.reason,
            category: res.category,
            localizedTitle: res.localizedTitle,
            localizedDescription: res.localizedDescription,
          });
        } else if (orig.sourceScope === 'local') {
          updateVisitorMarker(orig.gameId, orig.mapId, orig.id, {
            moderationStatus: res.status,
            moderationReason: res.reason,
            category: res.category,
            localizedTitle: res.localizedTitle,
            localizedDescription: res.localizedDescription,
          });
        }
        applied += 1;
      }

      if (targets.some((t) => t.sourceScope === 'local')) {
        onLocalCatalogChange?.();
      }
      if (targets.some((t) => t.sourceScope === 'cloud')) {
        const refreshed = await fetchAllCloudMarkersForAnalytics();
        setCloudAnalyticsMarkers(refreshed);
      }

      setNotice({
        type: 'ok',
        text: isAr
          ? `اكتملت مراجعة Gemini لـ ${applied} علامة مع ترجمة 5 لغات.`
          : `Gemini audited and translated ${applied} markers across 5 languages.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gemini batch audit failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  // --- Owner Secrets & GitHub Sync Handlers ---
  const triggerGitHubPublish = async (options: {
    manual: boolean;
    commitMessage?: string;
    overrides?: {
      games?: GameDefinition[];
      catalogOrder?: string[];
      adSlots?: AdSlotItem[];
      newsItems?: GameNewsItem[];
      changedMap?: {
        mapConfig: ExploreMapConfig;
        markers: CommunityMarkerRecord[];
        routes?: import('../types').ExplorationRoute[];
      } | null;
    };
  }): Promise<GitHubPublishResult | null> => {
    const tokenCheck = validateAndNormalizeGitHubPat(githubTokenInput);
    const token = tokenCheck.normalized;
    if (!options.manual && (!githubCfg.autoSyncOnSave || !token)) {
      return null;
    }
    if (!token) {
      setNotice({
        type: 'err',
        text: isAr
          ? 'أدخل رمز GitHub (PAT) واحفظه أولاً في تبويب النشر والمزامنة.'
          : 'Enter and save your GitHub Personal Access Token first in the GitHub Sync tab.',
      });
      return null;
    }
    if (!tokenCheck.valid) {
      setNotice({
        type: 'err',
        text: tokenCheck.error || (isAr ? 'صيغة رمز GitHub غير صالحة.' : 'GitHub PAT format invalid.'),
      });
      return null;
    }

    setGithubSyncBusy(true);
    try {
      const rawChangedMap =
        options.overrides?.changedMap !== undefined
          ? options.overrides.changedMap
          : activeGameId !== 'arma_reforger' && activeExploreMap && activeMapMarkers.length > 0
          ? { mapConfig: activeExploreMap, markers: activeMapMarkers }
          : null;
      const sanitizedChangedMapConfig = rawChangedMap?.mapConfig
        ? sanitizeExploreMapConfig(rawChangedMap.mapConfig)
        : null;
      const effectiveChangedMap =
        rawChangedMap && sanitizedChangedMapConfig
          ? { ...rawChangedMap, mapConfig: sanitizedChangedMapConfig }
          : null;

      const baseGames = options.overrides?.games ?? games;
      const gamesWithLocalSecrets = baseGames.map((g) => {
        if (g.mode === 'tactical_fcs') return g;
        const localSec = loadLocalGameSecrets(g.id);
        if (localSec.length === 0) return g;
        return {
          ...g,
          secrets: mergeGameSecretGuides(g.secrets, localSec),
        };
      });

      const res = await syncPlatformBundleToGitHub({
        settings: githubCfg,
        token,
        games: gamesWithLocalSecrets,
        catalogOrder: options.overrides?.catalogOrder ?? catalogOrder,
        adSlots: options.overrides?.adSlots ?? draftAdSlots,
        newsItems: options.overrides?.newsItems ?? newsItems,
        changedMap: effectiveChangedMap,
        commitMessage: options.commitMessage,
        siteUrl: seoSiteUrlInput,
      });
      setLastSyncResult(res);
      const completedAtMs = Math.max(Date.now(), loadLastLocalMutationAtMs());
      const persisted = saveOwnerGitHubSyncStatus({
        status: res.ok ? 'success' : 'error',
        triggerMode: options.manual ? 'manual' : 'auto',
        timestampMs: completedAtMs,
        commitSha: res.commitSha,
        commitUrl: res.commitUrl,
        filesCount: res.filesCount,
        commitMessage: options.commitMessage,
        repoFullName: `${githubCfg.owner.trim() || 'Jafar20gg'}/${githubCfg.repo.trim() || 'jafar29gggg'}`,
        branch: githubCfg.branch.trim() || 'main',
        ...(res.ok ? {} : { error: res.error || 'GitHub publish failed.' }),
      });
      setSyncStatusRecord(persisted);
      setLastMutationMs(loadLastLocalMutationAtMs());
      if (options.manual) {
        if (res.ok) {
          setNotice({
            type: 'ok',
            text: isAr
              ? `تم رفع ${res.filesCount} ملف بنجاح إلى GitHub (${res.commitSha?.slice(0, 7) || ''}).`
              : `Published ${res.filesCount} files to GitHub (${res.commitSha?.slice(0, 7) || ''}).`,
          });
        } else {
          setNotice({
            type: 'err',
            text: res.error || (isAr ? 'فشل الرفع إلى GitHub.' : 'GitHub publish failed.'),
          });
        }
      }
      return res;
    } finally {
      setGithubSyncBusy(false);
    }
  };

  const handleSaveGitHubVault = () => {
    const cleanedCfg: GitHubSyncSettings = {
      owner: githubCfg.owner.trim() || 'Jafar20gg',
      repo: githubCfg.repo.trim() || 'jafar29gggg',
      branch: githubCfg.branch.trim() || 'main',
      autoSyncOnSave: Boolean(githubCfg.autoSyncOnSave),
    };
    setGithubCfg(cleanedCfg);
    saveOwnerGitHubConfig(cleanedCfg);

    if (!githubTokenInput.trim()) {
      saveOwnerGitHubToken('');
      setGithubTokenInput('');
      setNotice({
        type: 'ok',
        text: isAr ? 'تم حفظ إعدادات المستودع ومسح رمز GitHub.' : 'Repo settings saved (GitHub PAT cleared).',
      });
      return;
    }

    const check = validateAndNormalizeGitHubPat(githubTokenInput);
    if (!check.valid) {
      setNotice({
        type: 'err',
        text:
          check.error ||
          (isAr ? 'صيغة رمز GitHub (PAT) غير صالحة.' : 'GitHub PAT format looks invalid.'),
      });
      return;
    }

    setGithubTokenInput(check.normalized);
    saveOwnerGitHubToken(check.normalized);
    setNotice({
      type: 'ok',
      text: check.wasNormalizedFromCaseTypo
        ? isAr
          ? 'تم تصحيح البادئة (Ghp_ → ghp_) وحفظ رمز GitHub محلياً في متصفحك بأمان.'
          : 'Normalized prefix typo (Ghp_ → ghp_) and saved GitHub PAT securely in your browser.'
        : isAr
        ? 'تم حفظ إعدادات ورمز GitHub محلياً في متصفحك فقط بأمان.'
        : 'GitHub repo settings & PAT saved securely in your browser only.',
    });
  };

  const handleTestGitHubConnection = async () => {
    const check = validateAndNormalizeGitHubPat(githubTokenInput);
    if (!check.valid) {
      setNotice({
        type: 'err',
        text: check.error || (isAr ? 'أدخل رمز GitHub صالح أولاً.' : 'Enter a valid GitHub PAT first.'),
      });
      return;
    }
    if (check.wasNormalizedFromCaseTypo) {
      setGithubTokenInput(check.normalized);
      saveOwnerGitHubToken(check.normalized);
    }
    setGithubSyncBusy(true);
    setNotice(null);
    try {
      const res = await testGitHubConnection(githubCfg, check.normalized);
      if (res.ok) {
        setNotice({
          type: 'ok',
          text: isAr
            ? `تم الاتصال بنجاح بالمستودع ${res.fullName} (صلاحية الدفع: ${res.canPush ? 'متاحة' : 'قراءة فقط'}).`
            : `Connected to ${res.fullName} (push access: ${res.canPush ? 'yes' : 'read-only'}).`,
        });
      } else {
        setNotice({
          type: 'err',
          text: res.error || (isAr ? 'تعذر الاتصال بـ GitHub.' : 'GitHub connection failed.'),
        });
      }
    } finally {
      setGithubSyncBusy(false);
    }
  };

  const handleSaveGeminiKey = () => {
    saveOwnerGeminiKey(geminiKeyInput);
    setNotice({
      type: 'ok',
      text: geminiKeyInput.trim()
        ? isAr
          ? 'تم حفظ مفتاح Gemini API في متصفح المالك فقط (لن يُكشف للزوار أو في الكود).'
          : 'Gemini API key saved strictly in your browser (never exposed in source code or to visitors).'
        : isAr
        ? 'تم مسح مفتاح Gemini API من المتصفح.'
        : 'Cleared Gemini API key from browser.',
    });
  };

  const handleClearVaultSecrets = () => {
    clearOwnerSecrets();
    setGeminiKeyInput('');
    setGithubTokenInput('');
    setNotice({
      type: 'ok',
      text: isAr
        ? 'تم مسح مفتاح Gemini ورمز GitHub من المتصفح.'
        : 'Cleared Gemini key and GitHub PAT from local browser.',
    });
  };

  // --- Games & Order Handlers ---
  const handleMoveGame = async (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= games.length) return;
    const ids = games.map((g) => g.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    onOrderChanged(ids);
    try {
      const res = await saveCatalogGameOrder(ids, user);
      refreshLocalSyncClock(true);
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: 'Reorder platform games catalog',
        overrides: { catalogOrder: ids },
      });
      setNotice({
        type: 'ok',
        text:
          (res.cloudSaved
            ? isAr
              ? 'تم حفظ الترتيب في السحابة للجميع.'
              : 'Game order saved to cloud for everyone.'
            : isAr
            ? 'تم تحديث الترتيب على جهازك.'
            : 'Game order updated.') +
          (ghRes?.ok
            ? isAr
              ? ' · تمت المزامنة مع GitHub'
              : ' · Synced to GitHub'
            : ghRes && !ghRes.ok
            ? ` · GitHub: ${ghRes.error}`
            : ''),
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update order.',
      });
    }
  };

  const handleSaveGameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameName.trim()) return;
    setBusy(true);
    setNotice(null);
    const parsedYear = gameReleaseYear.trim() ? Number(gameReleaseYear.trim()) : undefined;
    const validYear =
      parsedYear && Number.isFinite(parsedYear) && parsedYear >= 1995 && parsedYear <= 2035
        ? Math.round(parsedYear)
        : undefined;
    try {
      let savedId = editingGameId || slugifyId(gameName, 'game');
      const prevExisting = games.find((g) => g.id === savedId);
      const nextGameSnapshot: GameDefinition = {
        id: savedId,
        name: gameName.trim().slice(0, 80),
        nameAr: (gameNameAr || gameName).trim().slice(0, 80),
        shortName: gameName.trim().slice(0, 20),
        badgeText: (gameBadge || 'Explore').trim().slice(0, 24),
        description: gameDesc.trim().slice(0, 300),
        descriptionAr: gameDesc.trim().slice(0, 300),
        accentColor: gameAccent,
        themePreset: gameThemePreset,
        genre: gameGenre,
        ...(validYear ? { releaseYear: validYear } : {}),
        sortOrder: games.length,
        isBuiltIn: false,
        authorUid: user ? user.uid : 'local',
        mode: 'community_explore',
        storageNamespace: `game_${savedId}`,
        maps: prevExisting?.maps || [],
        ...(prevExisting?.secrets ? { secrets: prevExisting.secrets } : {}),
        ...(prevExisting?.settingsGuide ? { settingsGuide: prevExisting.settingsGuide } : {}),
      };

      if (user) {
        savedId = await saveCustomGame(
          {
            gameId: editingGameId,
            name: gameName,
            nameAr: gameNameAr || gameName,
            shortName: gameName.slice(0, 20),
            badgeText: gameBadge || 'Explore',
            description: gameDesc,
            descriptionAr: gameDesc,
            accentColor: gameAccent,
            themePreset: gameThemePreset,
            genre: gameGenre,
            ...(validYear ? { releaseYear: validYear } : {}),
            sortOrder: games.length,
          },
          user,
        );
        nextGameSnapshot.id = savedId;
        nextGameSnapshot.storageNamespace = `game_${savedId}`;
      } else {
        saveLocalCustomGame(nextGameSnapshot);
        onLocalCatalogChange?.();
      }

      const nextGamesList = games.some((g) => g.id === savedId)
        ? games.map((g) => (g.id === savedId ? { ...g, ...nextGameSnapshot } : g))
        : [...games, nextGameSnapshot];
      refreshLocalSyncClock(true);
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: `Save game: ${nextGameSnapshot.name}`,
        overrides: { games: nextGamesList },
      });

      setEditingGameId(undefined);
      setGameName('');
      setGameNameAr('');
      setGameBadge('');
      setGameDesc('');
      setGameThemePreset('auto');
      setGameGenre('open_world');
      setGameReleaseYear('');
      setMapTargetGameId(savedId);
      setNotice({
        type: 'ok',
        text:
          (isAr ? 'تم حفظ اللعبة بنجاح.' : 'Game saved successfully.') +
          (ghRes?.ok
            ? isAr
              ? ' · تم التحديث في GitHub'
              : ' · Synced to GitHub'
            : ghRes && !ghRes.ok
            ? ` · GitHub: ${ghRes.error}`
            : ''),
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save game.' });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateGamePortalWithAi = async () => {
    const title = aiGameTitleInput.trim();
    const key = geminiKeyInput.trim() || undefined;
    if (!title) return;

    setAiBusy(true);
    setNotice(null);
    try {
      const generated = await generateGamePortalWithGemini({
        apiKey: key,
        gameTitle: title,
      });
      const portalGame: GameDefinition = {
        ...generated.game,
        sortOrder: games.length,
        isBuiltIn: false,
        authorUid: user ? user.uid : 'local',
      };

      if (user) {
        const cloudGameId = await saveCustomGame(
          {
            name: portalGame.name,
            nameAr: portalGame.nameAr,
            shortName: portalGame.shortName,
            badgeText: portalGame.badgeText,
            description: portalGame.description || '',
            descriptionAr: portalGame.descriptionAr || '',
            accentColor: portalGame.accentColor || '#fbbf24',
            themePreset: portalGame.themePreset || 'auto',
            genre: portalGame.genre || 'open_world',
            sortOrder: games.length,
          },
          user,
        );
        portalGame.id = cloudGameId;
        portalGame.storageNamespace = `game_${cloudGameId}`;
        if (portalGame.maps?.[0]) {
          const starterMap = portalGame.maps[0];
          const cloudMapId = await createExternalCustomMap(
            {
              gameId: cloudGameId,
              name: starterMap.name,
              nameAr: starterMap.nameAr,
              description: starterMap.description,
              descriptionAr: starterMap.descriptionAr,
              sourceType: 'image_url',
              sourceUrl: starterMap.sourceUrl || starterMap.imageUrl,
              coordWidth: starterMap.coordWidth,
              coordHeight: starterMap.coordHeight,
              minZoom: -3,
              maxNativeZoom: 4,
              maxZoom: 6,
              tileSize: 256,
            },
            user,
          );
          starterMap.gameId = cloudGameId;
          starterMap.mapId = cloudMapId;
        }
      }

      saveLocalCustomGame(portalGame);
      if (portalGame.maps?.[0]) {
        saveLocalCustomMap(portalGame.maps[0]);
      }
      onLocalCatalogChange?.();

      const nextGamesList = [...games.filter((g) => g.id !== portalGame.id), portalGame];
      refreshLocalSyncClock(true);
      await triggerGitHubPublish({
        manual: false,
        commitMessage: `AI generate game portal: ${portalGame.name}`,
        overrides: { games: nextGamesList },
      });

      setAiGameTitleInput('');
      setMapTargetGameId(portalGame.id);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم توليد بوابة "${portalGame.name}" بالأسرار والإعدادات والخريطة بضغطة واحدة!`
          : `Generated "${portalGame.name}" portal with starter map, secrets, and optimization guide!`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI game portal generation failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleDeleteGame = async (gameId: string, isLocalOnly: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      if (isLocalOnly || !user) {
        deleteLocalCustomGame(gameId);
        onLocalCatalogChange?.();
      } else {
        await deleteCustomGame(gameId);
      }
      const nextGames = games.filter((g) => g.id !== gameId);
      refreshLocalSyncClock(true);
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: `Delete game: ${gameId}`,
        overrides: { games: nextGames },
      });
      setNotice({
        type: 'ok',
        text:
          (isAr ? 'تم حذف اللعبة.' : 'Game deleted.') +
          (ghRes?.ok ? (isAr ? ' · تم التحديث في GitHub' : ' · Synced to GitHub') : ''),
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  // --- Maps Handlers ---
  const handleDetectExternalDimensions = async () => {
    const check = validateExternalMapUrl(externalUrl, false);
    if (!check.valid) {
      setNotice({ type: 'err', text: check.error || 'Invalid URL or path' });
      return;
    }
    setBusy(true);
    const dims = await getExternalImageNaturalSize(resolveRelativeAssetUrl(check.normalized));
    setBusy(false);
    if (dims) {
      const norm = computeNormalizedBounds(dims.width, dims.height);
      setCoordW(norm.coordWidth);
      setCoordH(norm.coordHeight);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم ضبط الأبعاد تلقائياً (${dims.width}×${dims.height})`
          : `Auto-detected ${dims.width}×${dims.height} dimensions.`,
      });
    } else {
      setNotice({
        type: 'err',
        text: isAr
          ? 'تعذر قراءة أبعاد الصورة تلقائياً (CORS أو مسار غير متاح)، سيتم استخدام الأبعاد المدخلة.'
          : 'Could not read image size automatically; using manual dimensions.',
      });
    }
  };

  const handleUploadFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const prep = await prepareUploadedMapImage(file);
      setPreparedUpload(prep);
      if (!mapName) {
        setMapName(file.name.replace(/\.[^.]+$/, '').slice(0, 40));
      }
      setNotice({
        type: 'ok',
        text: isAr
          ? `جاهزة (${prep.naturalWidth}×${prep.naturalHeight} · ${(prep.byteLength / 1024).toFixed(0)} KB)`
          : `Ready (${prep.naturalWidth}×${prep.naturalHeight} · ${(prep.byteLength / 1024).toFixed(0)} KB)`,
      });
    } catch (err) {
      setPreparedUpload(null);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Image preparation failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyExternalMapSource = async () => {
    setSourceVerifyBusy(true);
    setSourceVerifyStatus(null);
    setBackupVerifyReport([]);
    setNotice(null);
    try {
      const result = await probeAndVerifyMapSource({
        sourceType: externalKind,
        sourceUrl: externalUrl,
        resolveUrl: resolveRelativeAssetUrl,
      });
      setSourceVerifyStatus(result);

      const backupAnalysis = analyzeBackupSourcesInput(backupSourcesText, externalKind);
      const backupResults: Array<{ sourceType: string; ok: boolean; reasonAr: string; reasonEn: string }> = [];
      for (const blocked of backupAnalysis.blockedLines) {
        backupResults.push({
          sourceType: 'blocked',
          ok: false,
          reasonAr: `مصدر مرفوض (يمنع التضمين): ${blocked}`,
          reasonEn: `Blocked embed portal rejected: ${blocked}`,
        });
      }
      for (const invalid of backupAnalysis.invalidLines) {
        backupResults.push({
          sourceType: 'invalid',
          ok: false,
          reasonAr: `رابط بديل غير صالح: ${invalid}`,
          reasonEn: `Invalid backup URL: ${invalid}`,
        });
      }
      for (const backup of backupAnalysis.backups) {
        const probeRes = await probeAndVerifyMapSource({
          sourceType: backup.sourceType,
          sourceUrl: backup.sourceUrl,
          resolveUrl: resolveRelativeAssetUrl,
        });
        backupResults.push({
          sourceType: backup.sourceType,
          ok: probeRes.ok,
          reasonAr: `[${backup.sourceType}] ${probeRes.reasonAr}`,
          reasonEn: `[${backup.sourceType}] ${probeRes.reasonEn}`,
        });
      }
      setBackupVerifyReport(backupResults);

      const workingBackupCount = backupResults.filter((b) => b.ok).length;
      if (result.ok) {
        if (result.dimensions && externalKind === 'image_url') {
          const norm = computeNormalizedBounds(result.dimensions.width, result.dimensions.height);
          setCoordW(norm.coordWidth);
          setCoordH(norm.coordHeight);
        }
        setNotice({
          type: 'ok',
          text:
            backupResults.length > 0
              ? isAr
                ? `${result.reasonAr} · البدائل الجاهزة: ${workingBackupCount}/${backupResults.length}`
                : `${result.reasonEn} · Ready backups: ${workingBackupCount}/${backupResults.length}`
              : isAr
                ? result.reasonAr
                : result.reasonEn,
        });
      } else {
        setNotice({
          type: 'err',
          text: isAr ? result.reasonAr : result.reasonEn,
        });
      }
    } finally {
      setSourceVerifyBusy(false);
    }
  };

  const handleSaveMapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapName.trim()) {
      setNotice({ type: 'err', text: isAr ? 'أدخل اسم الخريطة.' : 'Enter map name.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      let newMapId = '';
      let savedMapConfig: ExploreMapConfig;
      const backupAnalysis = analyzeBackupSourcesInput(backupSourcesText, externalKind);
      const parsedBackups = backupAnalysis.backups;
      const parsedDataFiles = parseDataFilesInput(extraDataFilesText);

      if (mapMode === 'external') {
        const verifyRes = await probeAndVerifyMapSource({
          sourceType: externalKind,
          sourceUrl: externalUrl,
          resolveUrl: resolveRelativeAssetUrl,
        });
        setSourceVerifyStatus(verifyRes);
        if (!verifyRes.ok || !verifyRes.normalizedUrl) {
          setNotice({
            type: 'err',
            text: isAr ? verifyRes.reasonAr : verifyRes.reasonEn,
          });
          setBusy(false);
          return;
        }
        const effectiveW =
          verifyRes.dimensions && externalKind === 'image_url'
            ? computeNormalizedBounds(verifyRes.dimensions.width, verifyRes.dimensions.height).coordWidth
            : coordW;
        const effectiveH =
          verifyRes.dimensions && externalKind === 'image_url'
            ? computeNormalizedBounds(verifyRes.dimensions.width, verifyRes.dimensions.height).coordHeight
            : coordH;

        if (user) {
          newMapId = await createExternalCustomMap(
            {
              gameId: mapTargetGameId,
              name: mapName,
              nameAr: mapNameAr || mapName,
              description: mapDesc,
              descriptionAr: mapDesc,
              sourceType: externalKind,
              sourceUrl: verifyRes.normalizedUrl,
              backupSources: parsedBackups,
              dataFiles: parsedDataFiles,
              coordWidth: effectiveW,
              coordHeight: effectiveH,
              minZoom,
              maxNativeZoom,
              maxZoom,
              tileSize,
            },
            user,
          );
        } else {
          newMapId = slugifyId(mapName, 'map');
        }

        savedMapConfig = {
          mapId: newMapId,
          gameId: mapTargetGameId,
          name: mapName.trim().slice(0, 80),
          nameAr: (mapNameAr || mapName).trim().slice(0, 80),
          dataFile: getStaticMapJsonPath(mapTargetGameId, newMapId),
          ...(parsedDataFiles.length > 0 ? { dataFiles: parsedDataFiles } : {}),
          description: mapDesc.trim().slice(0, 300),
          descriptionAr: mapDesc.trim().slice(0, 300),
          sourceType: externalKind,
          sourceUrl: verifyRes.normalizedUrl,
          imageUrl: verifyRes.normalizedUrl,
          ...(parsedBackups.length > 0 ? { backupSources: parsedBackups } : {}),
          coordWidth: Math.max(100, Math.min(10000, Math.round(effectiveW))),
          coordHeight: Math.max(100, Math.min(10000, Math.round(effectiveH))),
          minZoom,
          maxNativeZoom,
          maxZoom,
          tileSize,
          isCustom: true,
          authorUid: user ? user.uid : 'local',
          updatedAtMs: Date.now(),
        };

        if (!user) {
          saveLocalCustomMap(savedMapConfig);
          onLocalCatalogChange?.();
        }
      } else {
        if (!preparedUpload) {
          setNotice({ type: 'err', text: isAr ? 'اختر صورة خريطة من جهازك أولاً.' : 'Select a map image first.' });
          setBusy(false);
          return;
        }
        const uploadPreviewUrl = buildDataUrlFromChunks(
          preparedUpload.chunks,
          preparedUpload.mimeType,
        );
        const uploadCheck = await probeAndVerifyMapSource({
          sourceType: 'uploaded_image',
          sourceUrl: uploadPreviewUrl,
        });
        if (!uploadCheck.ok) {
          setNotice({
            type: 'err',
            text: isAr ? uploadCheck.reasonAr : uploadCheck.reasonEn,
          });
          setBusy(false);
          return;
        }
        if (user) {
          newMapId = await createUploadedCustomMap(
            {
              gameId: mapTargetGameId,
              name: mapName,
              nameAr: mapNameAr || mapName,
              description: mapDesc,
              descriptionAr: mapDesc,
              prepared: preparedUpload,
            },
            user,
          );
        } else {
          newMapId = slugifyId(mapName, 'upmap');
        }
        const dataUrl = buildDataUrlFromChunks(preparedUpload.chunks, preparedUpload.mimeType);
        savedMapConfig = {
          mapId: newMapId,
          gameId: mapTargetGameId,
          name: mapName.trim().slice(0, 80),
          nameAr: (mapNameAr || mapName).trim().slice(0, 80),
          dataFile: getStaticMapJsonPath(mapTargetGameId, newMapId),
          ...(parsedDataFiles.length > 0 ? { dataFiles: parsedDataFiles } : {}),
          description: mapDesc.trim().slice(0, 300),
          descriptionAr: mapDesc.trim().slice(0, 300),
          sourceType: 'uploaded_image',
          sourceUrl: dataUrl,
          imageUrl: dataUrl,
          ...(parsedBackups.length > 0 ? { backupSources: parsedBackups } : {}),
          coordWidth: preparedUpload.coordWidth,
          coordHeight: preparedUpload.coordHeight,
          minZoom: -4,
          maxNativeZoom: 3,
          maxZoom: 4,
          tileSize: 256,
          mimeType: preparedUpload.mimeType,
          isCustom: true,
          authorUid: user ? user.uid : 'local',
          updatedAtMs: Date.now(),
        };
        if (!user) {
          saveLocalCustomMap(savedMapConfig);
          onLocalCatalogChange?.();
        }
      }

      const nextGamesList = games.map((g) =>
        g.id === mapTargetGameId
          ? {
              ...g,
              maps: [...(g.maps || []).filter((m) => m.mapId !== savedMapConfig.mapId), savedMapConfig],
            }
          : g,
      );
      refreshLocalSyncClock(true);
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: `Add map ${savedMapConfig.name} (${savedMapConfig.gameId})`,
        overrides: {
          games: nextGamesList,
          changedMap:
            mapMode === 'external' ? { mapConfig: savedMapConfig, markers: [] } : null,
        },
      });

      setMapName('');
      setMapNameAr('');
      setMapDesc('');
      setExternalUrl('');
      setBackupSourcesText('');
      setSourceVerifyStatus(null);
      setBackupVerifyReport([]);
      setExtraDataFilesText('');
      setPreparedUpload(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onSelectExploreMap(mapTargetGameId, newMapId);
      const blockedNote =
        backupAnalysis.blockedLines.length > 0
          ? isAr
            ? ` (تم استبعاد ${backupAnalysis.blockedLines.length} مصدر بديل محظور)`
            : ` (skipped ${backupAnalysis.blockedLines.length} blocked backup source(s))`
          : '';
      setNotice({
        type: 'ok',
        text:
          (isAr ? 'تم حفظ الخريطة وفتحها بنجاح!' : 'Map saved and opened!') +
          blockedNote +
          (ghRes?.ok
            ? isAr
              ? ' · تم النشر إلى GitHub'
              : ' · Synced to GitHub'
            : ghRes && !ghRes.ok
            ? ` · GitHub: ${ghRes.error}`
            : ''),
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save map.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAttachQuickBackupSource = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = quickBackupUrl.trim();
    if (!rawUrl) {
      setNotice({ type: 'err', text: isAr ? 'أدخل رابط المصدر الاحتياطي أولاً.' : 'Enter backup source URL first.' });
      return;
    }
    const targetGame = exploreGames.find((g) => g.id === quickBackupGameId);
    const targetMap =
      targetGame?.maps?.find((m) => m.mapId === quickBackupMapId) || targetGame?.maps?.[0];
    if (!targetGame || !targetMap) {
      setNotice({ type: 'err', text: isAr ? 'تعذر العثور على الخريطة المستهدفة.' : 'Target map not found.' });
      return;
    }

    const classified = classifyMapSourceUrl(rawUrl, targetMap.sourceType === 'iframe_embed' ? 'iframe_embed' : undefined);
    if (!classified.valid || classified.blocked || !classified.normalized) {
      setNotice({
        type: 'err',
        text: classified.error || (isAr ? 'الرابط غير صالح أو محظور للتضمين.' : 'Invalid or blocked backup URL.'),
      });
      return;
    }

    setQuickBackupBusy(true);
    setNotice(null);
    try {
      const probeRes = await probeAndVerifyMapSource({
        sourceType: classified.sourceType,
        sourceUrl: classified.normalized,
        resolveUrl: resolveRelativeAssetUrl,
      });
      const candidateBackup: MapBackupSource = {
        sourceType: classified.sourceType,
        sourceUrl: classified.normalized,
        ...(quickBackupLabel.trim() ? { label: quickBackupLabel.trim().slice(0, 60) } : {}),
      };
      const nextBackups = sanitizeBackupSources(
        [candidateBackup, ...(targetMap.backupSources || [])],
        targetGame.id,
      );
      const updatedMap: ExploreMapConfig = {
        ...targetMap,
        backupSources: nextBackups,
        isCustom: true,
        authorUid: targetMap.authorUid || (user ? user.uid : 'local'),
        updatedAtMs: Date.now(),
      };
      saveLocalCustomMap(updatedMap);
      onLocalCatalogChange?.();
      refreshLocalSyncClock(true);

      const nextGamesList = games.map((g) =>
        g.id === targetGame.id
          ? {
              ...g,
              maps: (g.maps || []).map((m) => (m.mapId === updatedMap.mapId ? updatedMap : m)),
            }
          : g,
      );
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: `Add external backup source to ${targetGame.id}/${updatedMap.mapId}`,
        overrides: {
          games: nextGamesList,
          changedMap: { mapConfig: updatedMap, markers: [] },
        },
      });

      setQuickBackupUrl('');
      setQuickBackupLabel('');
      setNotice({
        type: 'ok',
        text:
          (isAr
            ? `تم ربط المصدر الاحتياطي التلقائي بـ ${targetMap.nameAr || targetMap.name} (${nextBackups.length} مصادر)`
            : `Attached automatic backup source to ${targetMap.name} (${nextBackups.length} total)`) +
          (!probeRes.ok
            ? isAr
              ? ' · تم الحفظ رغم بطء الفحص الأولي'
              : ' · saved despite slow pre-flight check'
            : '') +
          (ghRes?.ok ? (isAr ? ' · تم المزامنة مع GitHub' : ' · Synced to GitHub') : ''),
      });
    } finally {
      setQuickBackupBusy(false);
    }
  };

  const handleDeleteMap = async (m: ExploreMapConfig) => {
    setBusy(true);
    setNotice(null);
    try {
      deleteLocalCustomMap(m.mapId, m.gameId);
      purgeDeletedMapsFromSessionAndSpots([m.mapId], m.gameId);
      clearProbeCache();
      await clearBrowserMapCacheStorage();
      if (isUploadedCustomMap(m)) {
        setPreparedUpload(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
      if (user && m.authorUid !== 'local') {
        await deleteCustomMap(m.mapId);
      }
      onLocalCatalogChange?.();
      const nextGames = games.map((g) =>
        g.id === m.gameId
          ? { ...g, maps: (g.maps || []).filter((item) => item.mapId !== m.mapId) }
          : g,
      );
      refreshLocalSyncClock(true);
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: `Delete map ${m.gameId}/${m.mapId}`,
        overrides: { games: nextGames, changedMap: null },
      });
      setNotice({
        type: 'ok',
        text:
          (isAr ? 'تم حذف الخريطة وتنظيفها من الذاكرة والموقع.' : 'Map deleted from site & memory.') +
          (ghRes?.ok ? (isAr ? ' · تم التحديث في GitHub' : ' · Synced to GitHub') : ''),
      });
    } catch (err) {
      onLocalCatalogChange?.();
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeUploadedMapsAndMemory = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const uploadedTargets = customMaps.filter((m) => isUploadedCustomMap(m));
      const localRes = purgeLocalUploadedMaps();
      const allRemovedIds = Array.from(
        new Set([
          ...localRes.removedMapIds,
          ...uploadedTargets.map((m) => m.mapId).filter(Boolean),
        ]),
      );

      if (allRemovedIds.length > 0) {
        purgeDeletedMapsFromSessionAndSpots(allRemovedIds);
      }
      clearProbeCache();
      await clearBrowserMapCacheStorage();
      setPreparedUpload(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      let cloudDeleted = 0;
      let cloudError: string | null = null;
      if (user) {
        for (const m of uploadedTargets) {
          if (m.authorUid === 'local') continue;
          try {
            await deleteCustomMap(m.mapId);
            cloudDeleted += 1;
          } catch (err) {
            cloudError = err instanceof Error ? err.message : 'Cloud delete failed.';
          }
        }
      }

      onLocalCatalogChange?.();
      refreshLocalSyncClock(true);

      const removedIdSet = new Set(allRemovedIds);
      const nextGames = games.map((g) =>
        g.mode === 'tactical_fcs' || g.id === 'arma_reforger'
          ? g
          : {
              ...g,
              maps: (g.maps || []).filter(
                (item) => !isUploadedCustomMap(item) && !removedIdSet.has(item.mapId),
              ),
            },
      );
      if (allRemovedIds.length > 0) {
        await triggerGitHubPublish({
          manual: false,
          commitMessage: 'Purge uploaded custom maps from catalog',
          overrides: { games: nextGames, changedMap: null },
        });
      }

      if (cloudError) {
        setNotice({
          type: 'err',
          text: isAr
            ? `تم مسح الذاكرة المحلية (${localRes.removedCount}) لكن تعذّر حذف السحابة: ${cloudError}`
            : `Local memory cleared (${localRes.removedCount}), cloud delete failed: ${cloudError}`,
        });
      } else {
        const totalRemoved = Math.max(allRemovedIds.length, localRes.removedCount + cloudDeleted);
        setNotice({
          type: 'ok',
          text: isAr
            ? totalRemoved > 0
              ? `تم مسح ${totalRemoved} خريطة مرفوعة وتنظيف الذاكرة والملفات المؤقتة بالكامل.`
              : 'تم تنظيف ذاكرة الخرائط والملفات المؤقتة (لا توجد خرائط مرفوعة متبقية).'
            : totalRemoved > 0
              ? `Purged ${totalRemoved} uploaded map(s) and cleared browser/map memory.`
              : 'Cleared map memory and temporary caches (no uploaded maps remaining).',
        });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Purge failed.' });
    } finally {
      setBusy(false);
    }
  };

  // --- Multi-Slot Ads Manager Handlers ---
  const resetAdDraftForm = () => {
    setEditingAdId(null);
    setAdSenseSnippet('');
    setDraftAdForm({
      id: 'new',
      enabled: true,
      mode: 'banner',
      placement: 'bottom_strip',
      title: '',
      imageUrl: '',
      linkUrl: '',
      adClient: '',
      adSlot: '',
    });
  };

  const handleParseAdSenseSnippet = () => {
    const parsed = parseAdSenseSnippet(adSenseSnippet);
    if (!parsed) {
      setNotice({
        type: 'err',
        text: isAr
          ? 'لم يتم العثور على ca-pub أو data-ad-slot صالح داخل الكود.'
          : 'Could not extract valid ca-pub client ID and ad-slot digits from snippet.',
      });
      return;
    }
    setDraftAdForm((prev) => ({
      ...prev,
      mode: 'adsense',
      adClient: parsed.adClient,
      adSlot: parsed.adSlot,
    }));
    setNotice({
      type: 'ok',
      text: isAr
        ? `تم استخراج معرّفات AdSense بأمان (${parsed.adClient} / ${parsed.adSlot}).`
        : `Extracted AdSense IDs safely (${parsed.adClient} / ${parsed.adSlot}).`,
    });
  };

  const persistAdSlots = async (nextSlots: AdSlotItem[], okMsg: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const savedLocal = saveLocalAdSlots(nextSlots);
      setDraftAdSlots(savedLocal);
      onAdSlotsChange?.(savedLocal);
      const res = await saveAdSlotsToCloud(savedLocal, user);
      onAdsConfigChange(res.config);
      refreshLocalSyncClock(true);
      const ghRes = await triggerGitHubPublish({
        manual: false,
        commitMessage: 'Update platform ad slots in games.json',
        overrides: { adSlots: savedLocal },
      });
      setNotice({
        type: 'ok',
        text:
          (res.cloudSaved
            ? okMsg
            : isAr
            ? `${okMsg} (محلياً — صدّر games.json للنشر الثابت)`
            : `${okMsg} (Saved locally — export games.json to publish statically)`) +
          (ghRes?.ok ? (isAr ? ' · تم التحديث في GitHub' : ' · Synced to GitHub') : ''),
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save ad slots.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAdSlotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftAdForm.mode === 'banner' && draftAdForm.imageUrl.trim()) {
      const imgCheck = validateMarkerImageUrl(draftAdForm.imageUrl);
      if (!imgCheck.valid) {
        setNotice({ type: 'err', text: imgCheck.error || 'Invalid banner image URL.' });
        return;
      }
    }
    const targetId = editingAdId || `ad_${Date.now().toString(36)}`;
    const nextItem: AdSlotItem = {
      ...draftAdForm,
      id: targetId,
      updatedAtMs: Date.now(),
    };
    const nextSlots = editingAdId
      ? draftAdSlots.map((s) => (s.id === editingAdId ? nextItem : s))
      : [nextItem, ...draftAdSlots].slice(0, 12);

    await persistAdSlots(
      nextSlots,
      isAr ? 'تم حفظ الإعلان ونشره بنجاح!' : 'Ad slot saved and published!',
    );
    resetAdDraftForm();
  };

  const handleToggleAdEnabled = async (id: string) => {
    const nextSlots = draftAdSlots.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled, updatedAtMs: Date.now() } : s,
    );
    await persistAdSlots(
      nextSlots,
      isAr ? 'تم تحديث حالة الإعلان.' : 'Ad visibility updated.',
    );
  };

  const handleDeleteAdSlot = async (id: string) => {
    const nextSlots = draftAdSlots.filter((s) => s.id !== id);
    if (editingAdId === id) resetAdDraftForm();
    await persistAdSlots(
      nextSlots,
      isAr ? 'تم حذف الإعلان.' : 'Ad slot deleted.',
    );
  };

  // --- AI Assistant & Game News Handlers ---
  const persistNewsFeedUpdate = async (
    nextItems: GameNewsItem[],
    okText: string,
    commitMsg: string,
  ) => {
    const savedLocal = saveLocalNewsItems(nextItems);
    onNewsItemsChange?.(savedLocal);
    const mergedForPublish = mergeNewsItems(
      newsItems.filter((n) => n.sourceScope === 'static'),
      [],
      savedLocal,
    );
    let cloudSaved = false;
    try {
      const cloudRes = await saveNewsFeedToCloud(mergedForPublish, user);
      cloudSaved = cloudRes.cloudSaved;
    } catch {
      // keep local + GitHub fallback resilient
    }
    refreshLocalSyncClock(true);
    const ghRes = await triggerGitHubPublish({
      manual: false,
      commitMessage: commitMsg,
      overrides: { newsItems: mergedForPublish },
    });
    setNotice({
      type: 'ok',
      text:
        `${okText}${cloudSaved ? (isAr ? ' (السحابة ✓)' : ' (Cloud ✓)') : ''}` +
        (ghRes?.ok
          ? isAr
            ? ' · تم الرفع إلى GitHub'
            : ' · Synced to GitHub'
          : ghRes && !ghRes.ok
          ? ` · GitHub: ${ghRes.error}`
          : ''),
    });
  };

  const handleGenerateAiNews = async () => {
    const key = geminiKeyInput.trim() || undefined;
    const targetGame = games.find((g) => g.id === aiTargetGameId) || games[0];
    setAiBusy(true);
    setNotice(null);
    try {
      const generated = await generateGameNewsWithGemini({
        apiKey: key,
        gameId: targetGame?.id || 'gta6',
        gameName: targetGame?.name || 'GTA 6',
        topicPrompt: aiNewsPrompt,
        count: 2,
      });
      const existingLocal = loadLocalNewsItems();
      const combined = [...generated, ...existingLocal];
      await persistNewsFeedUpdate(
        combined,
        isAr
          ? `تم توليد ونشر ${generated.length} أخبار بـ 5 لغات عبر قسم الأخبار.`
          : `Generated & published ${generated.length} 5-language news items via News AI.`,
        `AI update: ${generated.length} news items for ${targetGame?.id || 'platform'}`,
      );
      setAiNewsPrompt('');
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gemini news generation failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleGenerateBriefHeadlines = async () => {
    const key = geminiKeyInput.trim();
    setAiBusy(true);
    setNotice(null);
    try {
      const headlines = await fetchShortNewsHeadlines(
        key,
        exploreGames.map((g) => g.id),
      );
      const converted = shortHeadlinesToGameNewsItems(headlines);
      const existingLocal = loadLocalNewsItems();
      const combined = [...converted, ...existingLocal];
      await persistNewsFeedUpdate(
        combined,
        isAr
          ? `تم توليد ${converted.length} عناوين مختصرة لشريط الأخبار.`
          : `Generated ${converted.length} compact headline-only items.`,
        `AI update: ${converted.length} brief headlines`,
      );
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Headline generation failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleAddManualNews = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualNewsTitleEn.trim() && !manualNewsTitleAr.trim()) {
      setNotice({
        type: 'err',
        text: isAr ? 'أدخل عنوان الخبر أولاً.' : 'Enter a news headline first.',
      });
      return;
    }
    const enTitle = (manualNewsTitleEn || manualNewsTitleAr).trim();
    const arTitle = (manualNewsTitleAr || manualNewsTitleEn).trim();
    const enSum = (manualNewsSummaryEn || manualNewsSummaryAr || enTitle).trim();
    const arSum = (manualNewsSummaryAr || manualNewsSummaryEn || arTitle).trim();

    const created = normalizeNewsItem({
      id: `news_${manualNewsGameId}_${Date.now().toString(36)}`,
      gameId: manualNewsGameId,
      category: manualNewsCategory,
      title: { en: enTitle, ar: arTitle },
      summary: { en: enSum, ar: arSum },
      imageUrl: manualNewsImageUrl.trim(),
      linkUrl: manualNewsLinkUrl.trim(),
      publishedAt: new Date().toISOString().slice(0, 10),
      pinned: manualNewsPinned,
      sourceScope: 'local',
    });
    if (!created) return;

    setAiBusy(true);
    try {
      const existingLocal = loadLocalNewsItems();
      await persistNewsFeedUpdate(
        [created, ...existingLocal],
        isAr ? 'تم نشر الخبر في شاشة البداية ومركز الألعاب.' : 'News published to Landing & Hub.',
        `Add game news: ${enTitle.slice(0, 40)}`,
      );
      setManualNewsTitleAr('');
      setManualNewsTitleEn('');
      setManualNewsSummaryAr('');
      setManualNewsSummaryEn('');
      setManualNewsImageUrl('');
      setManualNewsLinkUrl('');
      setManualNewsPinned(false);
    } finally {
      setAiBusy(false);
    }
  };

  const handleDeleteNewsItem = async (itemId: string) => {
    setAiBusy(true);
    try {
      const existingLocal = loadLocalNewsItems().filter((n) => n.id !== itemId);
      const remainingAll = newsItems.filter((n) => n.id !== itemId);
      const savedLocal = saveLocalNewsItems(existingLocal);
      onNewsItemsChange?.(savedLocal);
      await saveNewsFeedToCloud(remainingAll, user);
      refreshLocalSyncClock(true);
      await triggerGitHubPublish({
        manual: false,
        commitMessage: `Remove news item ${itemId}`,
        overrides: { newsItems: remainingAll },
      });
      setNotice({ type: 'ok', text: isAr ? 'تم حذف الخبر.' : 'News item deleted.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setAiBusy(false);
    }
  };

  const handleSuggestMarkersWithAi = async () => {
    const key = geminiKeyInput.trim() || undefined;
    const targetGame = exploreGames.find((g) => g.id === aiTargetGameId) || exploreGames[0];
    const targetMap =
      targetGame?.maps?.find((m) => m.mapId === aiMapTargetId) || targetGame?.maps?.[0];
    if (!targetGame || !targetMap) {
      setNotice({
        type: 'err',
        text: isAr ? 'اختر لعبة وخريطة صالحة أولاً.' : 'Select a valid game and map first.',
      });
      return;
    }

    setAiBusy(true);
    setNotice(null);
    try {
      const res = await suggestMarkersAndSourcesWithGemini({
        apiKey: key,
        gameId: targetGame.id,
        gameName: targetGame.name,
        mapId: targetMap.mapId,
        mapName: targetMap.name,
        coordWidth: targetMap.coordWidth,
        coordHeight: targetMap.coordHeight,
        promptHint: aiMarkerPrompt,
      });
      setAiSuggestion(res);
      setNotice({
        type: 'ok',
        text: isAr
          ? `اقترح Gemini ${res.suggestedMarkers?.length || 0} موقعاً و ${res.suggestedSources?.length || 0} مصدراً بديلاً.`
          : `Gemini suggested ${res.suggestedMarkers?.length || 0} spots & ${res.suggestedSources?.length || 0} backup sources.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI marker suggestion failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleImportAiSuggestedMarkers = async () => {
    const list = aiSuggestion?.suggestedMarkers;
    if (!list || list.length === 0) return;
    setAiBusy(true);
    setNotice(null);
    try {
      let count = 0;
      if (user) {
        count = await importCommunityMarkersBatch(aiTargetGameId, aiMapTargetId, list, user);
      } else {
        const added = importVisitorMarkersBatch(aiTargetGameId, aiMapTargetId, list, 'Gemini AI');
        count = added.length;
        onLocalCatalogChange?.();
      }
      const targetGameObj = exploreGames.find((g) => g.id === aiTargetGameId);
      const targetMapObj = targetGameObj?.maps?.find((m) => m.mapId === aiMapTargetId);
      refreshLocalSyncClock(true);
      if (targetMapObj) {
        const syncedMarkers =
          aiTargetGameId === activeGameId && aiMapTargetId === activeMapId
            ? [...activeMapMarkers]
            : loadVisitorMarkers(aiTargetGameId, aiMapTargetId);
        await triggerGitHubPublish({
          manual: false,
          commitMessage: `AI import ${count} markers for ${aiTargetGameId}/${aiMapTargetId}`,
          overrides: {
            changedMap: {
              mapConfig: targetMapObj,
              markers: syncedMarkers,
            },
          },
        });
      }
      setAiSuggestion(null);
      setAiMarkerPrompt('');
      setNotice({
        type: 'ok',
        text: isAr
          ? `تمت إضافة ${count} علامة مقترحة إلى (${aiTargetGameId} / ${aiMapTargetId}).`
          : `Imported ${count} AI-suggested markers to (${aiTargetGameId} / ${aiMapTargetId}).`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Import failed.' });
    } finally {
      setAiBusy(false);
    }
  };

  // --- Export & Import Handlers ---
  const downloadJsonText = (filename: string, jsonText: string, okText: string) => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setNotice({ type: 'ok', text: okText });
  };

  const copyJsonText = async (target: 'map' | 'games' | 'news', jsonText: string) => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 2000);
      setNotice({
        type: 'ok',
        text: isAr
          ? 'تم نسخ كود JSON إلى الحافظة — جاهز للصق في GitHub.'
          : 'JSON code copied to clipboard — ready to commit to GitHub.',
      });
    } catch {
      setNotice({
        type: 'err',
        text: isAr ? 'تعذر النسخ التلقائي، استخدم زر التحميل أو المعاينة.' : 'Clipboard copy blocked; use Download JSON.',
      });
    }
  };

  const handleExportActiveMapJson = () => {
    const filename = `${activeGameId}_${activeMapId}.json`;
    downloadJsonText(
      filename,
      mapJsonText,
      isAr
        ? `تم تصدير ${filename} (${activeMapMarkers.length} علامة). ارفعه إلى public/data/maps/`
        : `Downloaded ${filename} (${activeMapMarkers.length} markers). Place in public/data/maps/`,
    );
  };

  const handleExportGamesJson = () => {
    downloadJsonText(
      'games.json',
      gamesJsonText,
      isAr
        ? 'تم تصدير ملف games.json. ارفعه إلى public/data/games.json في GitHub.'
        : 'Downloaded games.json. Place in public/data/games.json on GitHub.',
    );
  };

  const handleExportNewsJson = () => {
    downloadJsonText(
      'news.json',
      newsJsonText,
      isAr
        ? 'تم تصدير ملف news.json. ارفعه إلى public/data/news.json في GitHub.'
        : 'Downloaded news.json. Place in public/data/news.json on GitHub.',
    );
  };

  const parseBulkImportPayload = (
    text: string,
    isCsv: boolean,
    opts?: { gameId?: string; mapId?: string; categoryMode?: BulkImportCategoryMode },
  ) => {
    const targetGid = opts?.gameId || importTargetGameId;
    const targetMid = opts?.mapId || importTargetMapId;
    const catMode = opts?.categoryMode || importCategoryMode;
    const targetGameObj = exploreGames.find((g) => g.id === targetGid);
    const targetMapObj = targetGameObj?.maps?.find((m) => m.mapId === targetMid);

    if (isCsv) {
      const csvRows = parseImportedMarkersCsv(text);
      const wrappedJson = JSON.stringify({
        gameId: targetGid,
        mapId: targetMid,
        markers: csvRows,
      });
      const structured = parseBulkSecretsAndTreasuresJson(wrappedJson, {
        defaultGameId: targetGid,
        defaultMapId: targetMid,
        coordWidth: targetMapObj?.coordWidth,
        coordHeight: targetMapObj?.coordHeight,
        categoryMode: catMode,
      });
      setPendingBulkImport(structured);
      return structured;
    }

    const structured = parseBulkSecretsAndTreasuresJson(text, {
      defaultGameId: targetGid,
      defaultMapId: targetMid,
      coordWidth: targetMapObj?.coordWidth,
      coordHeight: targetMapObj?.coordHeight,
      categoryMode: catMode,
    });

    if (structured.gameId !== targetGid && exploreGames.some((g) => g.id === structured.gameId)) {
      setImportTargetGameId(structured.gameId);
      const matchedGame = exploreGames.find((g) => g.id === structured.gameId);
      if (matchedGame?.maps?.some((m) => m.mapId === structured.mapId)) {
        setImportTargetMapId(structured.mapId);
      } else if (matchedGame?.maps?.[0]?.mapId) {
        setImportTargetMapId(matchedGame.maps[0].mapId);
      }
    } else if (structured.mapId !== targetMid && targetGameObj?.maps?.some((m) => m.mapId === structured.mapId)) {
      setImportTargetMapId(structured.mapId);
    }

    setPendingBulkImport(structured);
    return structured;
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const isCsv =
        lower.endsWith('.csv') || (!text.trim().startsWith('{') && !text.trim().startsWith('['));
      if (!isCsv) {
        setImportJsonText(text);
      }
      const parsed = parseBulkImportPayload(text, isCsv);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم تحليل ${parsed.breakdown.secretsCount} سر و ${parsed.breakdown.treasuresCount} كنز (${parsed.markers.length} علامة خريطة و ${parsed.secretGuides.length} بطاقة دليل) جاهزة للتطبيق على ${parsed.gameId}/${parsed.mapId}.`
          : `Parsed ${parsed.breakdown.secretsCount} secrets & ${parsed.breakdown.treasuresCount} treasures (${parsed.markers.length} map pins, ${parsed.secretGuides.length} guide cards) for ${parsed.gameId}/${parsed.mapId}.`,
      });
    } catch (err) {
      setPendingBulkImport(null);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Invalid JSON or CSV file.' });
    }
  };

  const handleParsePastedJson = () => {
    const trimmed = importJsonText.trim();
    if (!trimmed) {
      setPendingBulkImport(null);
      setNotice({
        type: 'err',
        text: isAr ? 'الرجاء لصق بيانات JSON أو رفع ملف أولاً.' : 'Please paste JSON data or select a file first.',
      });
      return;
    }
    try {
      const isCsv = !trimmed.startsWith('{') && !trimmed.startsWith('[');
      const parsed = parseBulkImportPayload(trimmed, isCsv);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم تجهيز ${parsed.breakdown.secretsCount} سر و ${parsed.breakdown.treasuresCount} كنز (${parsed.markers.length} علامة محلية).`
          : `Parsed ${parsed.breakdown.secretsCount} secrets & ${parsed.breakdown.treasuresCount} treasures (${parsed.markers.length} local pins ready).`,
      });
    } catch (err) {
      setPendingBulkImport(null);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Invalid JSON data.' });
    }
  };

  const handleLoadSampleBulkJson = () => {
    const gObj = exploreGames.find((g) => g.id === importTargetGameId);
    const mObj = gObj?.maps?.find((m) => m.mapId === importTargetMapId);
    const sample = buildSampleSecretsTreasuresJson(
      importTargetGameId,
      importTargetMapId,
      mObj?.coordWidth,
      mObj?.coordHeight,
    );
    setImportJsonText(sample);
    try {
      parseBulkImportPayload(sample, false);
      setNotice({
        type: 'ok',
        text: isAr
          ? 'تم تحميل نموذج JSON تجريبي للأسرار والكنوز — يمكنك تعديله أو تطبيقه مباشرة.'
          : 'Loaded sample Secrets & Treasures JSON schema — ready to customize or apply.',
      });
    } catch {
      // ignore
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBulkImport || !importTargetGameId || !importTargetMapId) return;
    const targetGid = pendingBulkImport.gameId || importTargetGameId;
    const targetMid = pendingBulkImport.mapId || importTargetMapId;
    if (targetGid === 'arma_reforger') {
      setNotice({
        type: 'err',
        text: isAr
          ? 'لا يمكن استيراد بيانات الخرائط الاستكشافية إلى عالم Arma Reforger المعزول.'
          : 'Arma Reforger tactical workspace is isolated and cannot be targeted.',
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const markersByMap = new Map<string, CommunityMarkerRecord[]>();
      pendingBulkImport.markers.forEach((mk) => {
        const mId = mk.mapId || targetMid;
        const list = markersByMap.get(mId) || [];
        list.push(mk);
        markersByMap.set(mId, list);
      });

      let generatedMarkersCount = 0;
      markersByMap.forEach((list, mId) => {
        const added = importVisitorMarkersBatch(targetGid, mId, list, 'Atlas Importer', {
          mode: importMergeMode,
        });
        generatedMarkersCount += added.length;
      });

      const guidesRes = importLocalGameSecretsBatch(
        targetGid,
        pendingBulkImport.secretGuides,
        importMergeMode,
      );

      let routesGenerated = 0;
      if (pendingBulkImport.routes.length > 0) {
        const savedRoutes = importVisitorRoutesBatch(
          targetGid,
          targetMid,
          pendingBulkImport.routes,
          importMergeMode,
        );
        routesGenerated = savedRoutes.length;
      }

      onLocalCatalogChange?.();
      refreshLocalSyncClock(true);

      const importGameObj = exploreGames.find((g) => g.id === targetGid);
      const importMapObj = importGameObj?.maps?.find((m) => m.mapId === targetMid);
      let ghRes: GitHubPublishResult | null = null;
      if (importMapObj) {
        const snapshot = await fetchAllStaticAndLocalMapSnapshot(importMapObj);
        ghRes = await triggerGitHubPublish({
          manual: false,
          commitMessage: `Bulk import ${generatedMarkersCount} secrets & treasures for ${targetGid}/${targetMid}`,
          overrides: {
            changedMap: {
              mapConfig: importMapObj,
              markers: snapshot.markers,
              routes: snapshot.routes,
            },
          },
        });
      }
      setLastImportedTarget({
        gameId: targetGid,
        mapId: targetMid,
        markersCount: generatedMarkersCount,
        guidesCount: guidesRes.guides.length,
        ...(ghRes ? { ghSynced: ghRes.ok, ...(ghRes.error ? { ghError: ghRes.error } : {}) } : {}),
      });
      setPendingBulkImport(null);
      setImportJsonText('');
      if (importInputRef.current) importInputRef.current.value = '';
      setNotice({
        type: 'ok',
        text:
          (isAr
            ? `تم توليد البيانات المحلية بنجاح في (${targetGid} / ${targetMid}): ${generatedMarkersCount} علامة خريطة، ${guidesRes.guides.length} بطاقة سر/كنز${routesGenerated > 0 ? `، و ${routesGenerated} مسار` : ''}.`
            : `Generated local map state for (${targetGid} / ${targetMid}): ${generatedMarkersCount} map pins, ${guidesRes.guides.length} secret/treasure guides${routesGenerated > 0 ? `, and ${routesGenerated} routes` : ''}.`) +
          (ghRes?.ok
            ? isAr
              ? ' · تمت المزامنة التلقائية مع GitHub ✓'
              : ' · Auto-synced to GitHub ✓'
            : ghRes && !ghRes.ok
            ? ` · GitHub: ${ghRes.error}`
            : ''),
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Import failed.' });
    } finally {
      setBusy(false);
    }
  };

  // --- Google Drive API v3 OAuth Backup & Restore Handlers (In-Memory Token Only) ---
  const handleConnectGoogleDrive = async () => {
    setDriveBusy(true);
    setNotice(null);
    try {
      const { accessToken: token } = await authorizeGoogleDriveAccess();
      setDriveConnected(true);
      const files = await listDriveBackupSnapshots(token);
      setDriveBackups(files);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم ربط Google Drive بنجاح (${files.length} نسخة احتياطية متوفرة).`
          : `Google Drive connected (${files.length} backup snapshots found).`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not authorize Google Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleRefreshDriveBackups = async () => {
    setDriveBusy(true);
    setNotice(null);
    try {
      const token =
        getInMemoryDriveAccessToken() || (await authorizeGoogleDriveAccess()).accessToken;
      setDriveConnected(true);
      const files = await listDriveBackupSnapshots(token);
      setDriveBackups(files);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم تحديث قائمة نسخ Drive (${files.length}).`
          : `Refreshed Google Drive backups (${files.length}).`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to list Drive backups.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleBackupToGoogleDrive = async () => {
    setDriveBusy(true);
    setNotice(null);
    try {
      const token =
        getInMemoryDriveAccessToken() || (await authorizeGoogleDriveAccess()).accessToken;
      setDriveConnected(true);
      const snapshot = buildAtlasDriveSnapshot({
        games,
        newsItems,
        markers: analyticsDataset.all,
        questions,
      });
      const uploaded = await exportSnapshotToGoogleDrive(token, snapshot);
      const files = await listDriveBackupSnapshots(token);
      setDriveBackups(files);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم رفع النسخة الاحتياطية إلى Google Drive: ${uploaded.name}`
          : `Saved snapshot to Google Drive: ${uploaded.name}`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Google Drive backup failed.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmDriveRestore = async () => {
    if (!pendingDriveRestore) return;
    setDriveBusy(true);
    setNotice(null);
    try {
      const token =
        getInMemoryDriveAccessToken() || (await authorizeGoogleDriveAccess()).accessToken;
      setDriveConnected(true);
      const snapshot = await downloadDriveSnapshot(token, pendingDriveRestore.id);

      let restoredGames = 0;
      for (const g of snapshot.games) {
        if (!g.isBuiltIn) {
          saveLocalCustomGame(g);
          restoredGames += 1;
        }
        if (Array.isArray(g.maps)) {
          for (const m of g.maps) {
            if (m.isCustom) {
              saveLocalCustomMap(m);
            }
          }
        }
      }

      if (snapshot.newsItems.length > 0) {
        saveLocalNewsItems(snapshot.newsItems);
        onNewsItemsChange?.(snapshot.newsItems);
      }

      const markersByScope = new Map<string, CommunityMarkerRecord[]>();
      for (const mk of snapshot.markers) {
        if (mk.sourceScope === 'static') continue;
        const key = `${mk.gameId}::${mk.mapId}`;
        const list = markersByScope.get(key) || [];
        list.push({ ...mk, sourceScope: 'local' });
        markersByScope.set(key, list);
      }
      markersByScope.forEach((list, scopeKey) => {
        const [gId, mId] = scopeKey.split('::');
        if (gId && mId) {
          const prevLocal = loadVisitorMarkers(gId, mId);
          const mergedById = new Map<string, CommunityMarkerRecord>();
          prevLocal.forEach((p) => mergedById.set(p.id, p));
          list.forEach((item) => mergedById.set(item.id, item));
          saveVisitorMarkers(gId, mId, Array.from(mergedById.values()));
        }
      });

      const questionsByGame = new Map<string, GameQuestionRecord[]>();
      for (const q of snapshot.questions) {
        const list = questionsByGame.get(q.gameId) || [];
        list.push(q);
        questionsByGame.set(q.gameId, list);
      }
      questionsByGame.forEach((qList, gId) => {
        saveScopedJson(gId, 'portal', 'questions', qList.slice(0, 80));
      });

      onLocalCatalogChange?.();
      setPendingDriveRestore(null);
      setNotice({
        type: 'ok',
        text: isAr
          ? `تم استرداد النسخة (${restoredGames} لعبة مخصصة، ${snapshot.markers.length} علامة، ${snapshot.newsItems.length} خبر).`
          : `Restored Drive snapshot (${restoredGames} custom games, ${snapshot.markers.length} markers, ${snapshot.newsItems.length} news).`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Drive snapshot restore failed.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  // --- Free Media CDN Settings Handler ---
  const handleSaveMediaCdn = () => {
    const saved = saveOwnerMediaCdnSettings(mediaCdnCfg);
    setMediaCdnCfg(saved);
    setNotice({
      type: 'ok',
      text:
        saved.provider === 'none'
          ? isAr
            ? 'سيتم ضغط صور الزوار تلقائياً بصيغة WebP محلياً دون مزود خارجي.'
            : 'Visitor images will compress cleanly to WebP locally without an external CDN.'
          : isAr
          ? `تم حفظ إعدادات مزوّد الصور (${saved.provider.toUpperCase()}) محلياً بأمان.`
          : `Saved ${saved.provider.toUpperCase()} media CDN settings in browser vault.`,
    });
  };

  // --- AI Full Autopilot Director Handlers ---
  const handleToggleAutopilotSetting = (patch: Partial<AiAutopilotSettings>) => {
    const next = saveAiAutopilotSettings({ ...autopilotCfg, ...patch });
    setAutopilotCfg(next);
  };

  const handleRunFullAiAutopilot = async () => {
    const key =
      geminiKeyInput.trim() ||
      resolveChannelKeyCandidates('supervisor')[0]?.apiKey ||
      resolveChannelKeyCandidates('auto_coding')[0]?.apiKey ||
      resolveChannelKeyCandidates('data_secrets')[0]?.apiKey ||
      '';
    const hasKeyOrServer = key || hasAnyConfiguredAiKey() || (await probeServerAiConfigured());
    if (!hasKeyOrServer) {
      setNotice({
        type: 'err',
        text: isAr
          ? 'أضف مفتاح API واحداً على الأقل في لوحة المفاتيح المعزولة أو في الحقل أعلاه لتشغيل الإدارة التلقائية الكاملة.'
          : 'Add at least one API key in the Isolated Key Hub or vault field first to run full AI Autopilot.',
      });
      return;
    }
    setAutopilotBusy(true);
    setNotice(null);
    try {
      const summary = await runFullSiteAutopilotCycle({
        games,
        activeGameId,
        activeExploreMap,
        activeMapMarkers,
        questions,
        newsItems,
        catalogOrder,
        adSlots: draftAdSlots,
        adsConfig,
        locale: lang,
        user,
        manual: true,
        ...(key ? { apiKeyOverride: key } : {}),
      });
      setAutopilotLog(loadAiAutopilotLog());
      onNewsItemsChange?.(loadLocalNewsItems());
      onLocalCatalogChange?.();
      setSyncStatusRecord(loadOwnerGitHubSyncStatus());
      setNotice({
        type: 'ok',
        text: isAr
          ? `اكتملت الدورة الذكية: ${summary.repliedCount} ردود، ${summary.auditedMarkersCount} علامة، ${summary.healedIssuesCount} إصلاحات، ${summary.addedNewsCount} أخبار، ${summary.supervisorProcessedCount} بلاغات${summary.syncedToGitHub ? ' + رفع تلقائي إلى GitHub' : ''}.`
          : `AI Autopilot finished: ${summary.repliedCount} Q&A replies, ${summary.auditedMarkersCount} verified markers, ${summary.healedIssuesCount} healed issues, ${summary.addedNewsCount} headlines, ${summary.supervisorProcessedCount} supervisor tasks${summary.syncedToGitHub ? ' + synced to GitHub' : ''}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI Autopilot run failed.',
      });
    } finally {
      setAutopilotBusy(false);
    }
  };

  // --- Section-Specific Embedded AI Quick Handlers ---
  const sectionPlatformSummary = `Games: ${games.length}, Active game: ${activeGameId}, Active map: ${activeMapId}, Pending markers: ${
    moderationList.filter((m) => m.moderationStatus === 'pending_review').length
  }, News: ${newsItems.length}, Questions: ${questions.length}`;

  const handleAnalyticsSupervisorCheck = async () => {
    setAiBusy(true);
    setNotice(null);
    try {
      const pendingCount = moderationList.filter(
        (m) => m.moderationStatus === 'pending_review',
      ).length;
      const report = await supervisorInspectAndDispatch({
        domain: pendingCount > 0 ? 'approvals' : 'key_failure',
        sourceChannelOrKey: 'analytics_supervisor_check',
        errorMessage: `فحص المشرف: ${pendingCount} علامات معلقة · ${loadSupervisorIssues().filter((i) => i.status !== 'resolved').length} بلاغات مفتوحة`,
        contextDetails: sectionPlatformSummary,
      });
      setNotice({
        type: 'ok',
        text: isAr
          ? `فحص المشرف: ${report.resolutionNote || report.dispatchInstruction}`
          : `Supervisor check: ${report.resolutionNote || report.dispatchInstruction}`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Supervisor check failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleMapsScanSecrets = async (overrideGameId?: string) => {
    const preferredId = overrideGameId || mapTargetGameId;
    const targetGame = exploreGames.find((g) => g.id === preferredId) || exploreGames[0];
    if (!targetGame || targetGame.id === 'arma_reforger') return;
    setAiBusy(true);
    setNotice(null);
    try {
      const targetMap = targetGame.maps?.[0] || null;
      const payload = buildUnifiedMapPayload({
        game: targetGame,
        mapConfig: targetMap,
        markers: targetGame.id === activeGameId ? activeMapMarkers : [],
        lang: lang === 'tr' ? 'en' : lang,
      });
      const res = await discoverAndInjectNewSecrets(payload, lang === 'tr' ? 'en' : lang);
      onLocalCatalogChange?.();
      const preview = res.newMarkers
        .slice(0, 4)
        .map((m) => (isAr ? m.title.ar || m.title.en : m.title.en || m.title.ar))
        .join(' · ');
      setNotice({
        type: 'ok',
        text:
          res.addedCount > 0
            ? isAr
              ? `قسم الأسرار (${targetGame.nameAr}): تمت إضافة ${res.addedCount} موقع سري جديد (${preview}).`
              : `Data & Secrets (${targetGame.name}): added ${res.addedCount} new secret location(s) (${preview}).`
            : isAr
              ? `تم فحص (${targetGame.nameAr})؛ لم يتم العثور على نقاط جديدة مختلفة حالياً.`
              : `Scanned (${targetGame.name}); no additional unique secret spots found right now.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Map secrets scan failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleMapsHealthSweep = async () => {
    const targetGame = exploreGames.find((g) => g.id === mapTargetGameId) || exploreGames[0];
    if (!targetGame || targetGame.id === 'arma_reforger') return;
    setAiBusy(true);
    setNotice(null);
    try {
      const report = await supervisorInspectAndDispatch({
        domain: 'secrets_maps',
        sourceChannelOrKey: `health_guard:${targetGame.id}`,
        errorMessage: `فحص سلامة مصادر الخرائط والبيانات للعبة ${targetGame.name}`,
        contextDetails: `Maps count: ${targetGame.maps?.length || 0}`,
      });
      setNotice({
        type: 'ok',
        text: isAr
          ? `حارس الأداء (${targetGame.nameAr}): ${report.resolutionNote || report.dispatchInstruction}`
          : `Health Guard (${targetGame.name}): ${report.resolutionNote || report.dispatchInstruction}`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Health Guard check failed.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  // --- Gemini AI Q&A Verified Answer Generator ---
  const handleAiAnswerQuestion = async (q: GameQuestionRecord) => {
    const key = geminiKeyInput.trim() || undefined;
    setQaAiBusyId(q.id);
    setNotice(null);
    try {
      const targetGame = games.find((g) => g.id === q.gameId);
      const answerText = await draftQuestionAnswerWithGemini({
        apiKey: key,
        gameName: targetGame?.name || q.gameId,
        question: q.question,
        locale: lang,
      });

      if (user && q.sourceScope === 'cloud') {
        await addCloudGameAnswer(q.id, answerText, user, {
          isVerified: true,
          isAiAssisted: true,
        });
      } else {
        addAnswerToLocalQuestion({
          gameId: q.gameId,
          questionId: q.id,
          text: answerText,
          authorName: isAr ? 'المساعد التكتيكي (Gemini)' : 'Atlas AI Moderator',
          authorUid: user?.uid || 'owner_ai',
          isVerified: true,
          isAiAssisted: true,
        });
        onLocalCatalogChange?.();
      }
      setNotice({
        type: 'ok',
        text: isAr
          ? 'تم توليد ونشر إجابة AI موثقة على سؤال اللاعب.'
          : 'Generated and published a verified AI answer to the player question.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not draft AI answer.',
      });
    } finally {
      setQaAiBusyId(null);
    }
  };

  // --- Guardrails & Identity Handlers (Local + Verified Owner Firestore Sync) ---
  const handleUpdateGuardrailsLocal = (patch: Partial<OwnerPlatformGuardrails>) => {
    const next = savePlatformGuardrails(patch);
    setGuardrailsCfg(next);
  };

  const handleAddGuardrailRule = (e: React.FormEvent) => {
    e.preventDefault();
    const title = guardrailRuleTitle.trim();
    const desc = guardrailRuleDesc.trim();
    if (!title || !desc) {
      setNotice({
        type: 'err',
        text: isAr ? 'أدخل عنوان القاعدة ووصفها أولاً.' : 'Enter rule title and description first.',
      });
      return;
    }
    const newId = `custom_${Date.now().toString(36)}`;
    const nextRules = [
      ...guardrailsCfg.rules,
      {
        id: newId,
        title,
        description: desc,
        enabled: true,
        locked: false,
      },
    ];
    const next = savePlatformGuardrails({ rules: nextRules });
    setGuardrailsCfg(next);
    setGuardrailRuleTitle('');
    setGuardrailRuleDesc('');
    setNotice({
      type: 'ok',
      text: isAr ? 'تمت إضافة القاعدة وحفظها فوراً.' : 'Custom guardrail rule added and saved.',
    });
  };

  const handleToggleGuardrailRule = (ruleId: string) => {
    const target = guardrailsCfg.rules.find((r) => r.id === ruleId);
    if (!target || target.locked) return;
    const nextRules = guardrailsCfg.rules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r,
    );
    const next = savePlatformGuardrails({ rules: nextRules });
    setGuardrailsCfg(next);
  };

  const handleDeleteGuardrailRule = (ruleId: string) => {
    const target = guardrailsCfg.rules.find((r) => r.id === ruleId);
    if (!target || target.locked) return;
    const nextRules = guardrailsCfg.rules.filter((r) => r.id !== ruleId);
    const next = savePlatformGuardrails({ rules: nextRules });
    setGuardrailsCfg(next);
  };

  const handleSyncGuardrailsCloud = async () => {
    if (!user || !user.emailVerified) {
      setNotice({
        type: 'err',
        text: isAr
          ? 'تتطلب المزامنة السحابية تسجيل دخول المالك ببريد موثّق.'
          : 'Cloud sync requires a verified owner login.',
      });
      return;
    }
    setGuardrailsSyncBusy(true);
    setNotice(null);
    try {
      const saved = savePlatformGuardrails(guardrailsCfg);
      setGuardrailsCfg(saved);
      const ok = await syncGuardrailsWithFirestore(saved, user);
      setNotice(
        ok
          ? {
              type: 'ok',
              text: isAr
                ? 'تم حفظ ومزامنة القواعد والهوية مع حساب المالك في Firestore.'
                : 'Guardrails & identity synced to owner Firestore.',
            }
          : {
              type: 'err',
              text: isAr ? 'تعذر التحقق من صلاحية المالك للمزامنة.' : 'Owner verification required.',
            },
      );
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Guardrails sync failed.',
      });
    } finally {
      setGuardrailsSyncBusy(false);
    }
  };

  const handleFetchGuardrailsCloud = async () => {
    setGuardrailsSyncBusy(true);
    setNotice(null);
    try {
      const latest = await fetchGuardrailsFromFirestore();
      setGuardrailsCfg(latest);
      setNotice({
        type: 'ok',
        text: isAr ? 'تم جلب أحدث قواعد وهوية المنصة من السحابة.' : 'Fetched latest guardrails from Firestore.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not fetch guardrails from Firestore.',
      });
    } finally {
      setGuardrailsSyncBusy(false);
    }
  };

  return (
    <>
    <div
      className="fixed inset-0 z-[1090] bg-slate-950/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-7xl max-h-[94vh] bg-[#0B1018] border border-amber-400/20 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Royal Operations Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 bg-[#0d1420] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0 shadow-inner">
              {isOwner ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-extrabold text-white truncate">
                {isAr
                  ? 'لوحة تحكم المالك | غرفة العمليات الملكية'
                  : 'Owner Control Room | Royal Operations'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {isOwner
                  ? `${user?.email || (isAr ? 'جلسة المالك الموثقة' : 'Verified Owner Session')} · ${isAr ? 'مفاتيح API محمية على الخادم' : 'Server-Protected API Keys'}`
                  : isAr
                  ? 'الوصول مقصور على مالك الموقع فقط'
                  : 'Restricted to verified platform owner only'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOwner && (
              <>
                <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-bold text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{isAr ? 'النظام يعمل بكفاءة 100%' : 'System 100% Operational'}</span>
                </div>
                <span className="hidden lg:inline-flex px-2.5 py-1.5 rounded-xl bg-[#0B1018] border border-amber-400/25 text-[11px] font-bold text-amber-300">
                  {isAr ? 'تم التحقق من الأمان' : 'Security Verified'}
                </span>
                <span
                  dir="ltr"
                  className="hidden sm:inline-flex px-2.5 py-1.5 rounded-xl bg-[#0B1018] border border-white/10 text-xs font-mono text-slate-300 tabular-nums"
                >
                  {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? 'تسجيل خروج' : 'Sign Out'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* OWNER AUTHENTICATION GATE */}
        {!isOwner ? (
          <div className="p-6 sm:p-10 overflow-y-auto flex-1 flex items-center justify-center">
            <div className="w-full max-w-md rounded-2xl bg-slate-900/80 border border-white/10 p-6 sm:p-7 space-y-5 shadow-2xl">
              <div className="space-y-2 text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto mb-2">
                  <Lock className="w-6 h-6" />
                </div>
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {isAr ? 'تسجيل دخول المالك' : 'Owner Admin Sign-In'}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isAr
                    ? 'سجّل الدخول بحساب Google المصرّح به أو بكلمة مرور المالك المعتمدة على الخادم.'
                    : 'Sign in with an authorized Google account or the server-verified owner password.'}
                </p>
              </div>

              {user && !isOwner && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200 space-y-2.5">
                  <p>
                    {isAr
                      ? `الحساب الحالي (${user.email}) لا يملك صلاحية الإدارة.`
                      : `Signed in as (${user.email}), which is not an authorized admin email.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                  >
                    {isAr ? 'تسجيل الخروج والتبديل' : 'Sign Out & Switch Account'}
                  </button>
                </div>
              )}

              {(authGateError || authError) && (
                <div
                  role="alert"
                  className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-xl px-3.5 py-2.5 space-y-2"
                >
                  <p>{authGateError || authError}</p>
                  {isEmbeddedIframe() && typeof window !== 'undefined' && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block underline text-amber-300 font-semibold"
                    >
                      {isAr ? 'فتح الصفحة في تبويب مستقل' : 'Open in a standalone tab'}
                    </a>
                  )}
                </div>
              )}

              {authGateNotice && (
                <p className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-900/50 rounded-xl px-3.5 py-2.5 text-center">
                  {authGateNotice}
                </p>
              )}

              <button
                type="button"
                disabled={authGateBusy}
                onClick={() => void handleOwnerGoogleSignIn()}
                data-testid="admin-google-signin-btn"
                className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/15 flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>
                  {isAr ? 'تسجيل الدخول عبر Google' : 'Sign In with Google'}
                </span>
              </button>

              {/* Secondary Option: Server-Verified Owner Passcode / First-Run Claim */}
              {serverAuthStatus?.available && (
                <form
                  onSubmit={(e) => void handleServerPasscodeSubmit(e)}
                  className="rounded-xl bg-slate-950/80 border border-white/15 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>
                        {serverAuthStatus.mode === 'needs_claim'
                          ? isAr
                            ? 'إعداد كلمة مرور المالك (بديل ثانوي)'
                            : 'Secondary Owner Password Setup'
                          : isAr
                            ? 'الدخول بكلمة مرور المالك (بديل ثانوي)'
                            : 'Secondary Owner Password Sign-In'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowServerPasscode((p) => !p)}
                      className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showServerPasscode ? (isAr ? 'إخفاء' : 'Hide') : isAr ? 'إظهار' : 'Show'}
                    </button>
                  </div>

                  {serverAuthStatus.mode === 'needs_claim' && (
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isAr
                        ? 'لم يتم تعيين كلمة مرور الخادم بعد. يمكنك تعيينها هنا كوسيلة دخول إضافية.'
                        : 'No server owner password is set yet. You can set one here as a backup sign-in.'}
                    </p>
                  )}

                  <div dir="ltr" className="relative">
                    <input
                      id="server-admin-passcode"
                      type={showServerPasscode ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete={
                        serverAuthStatus.mode === 'needs_claim' ? 'new-password' : 'current-password'
                      }
                      value={serverPasscodeInput}
                      onChange={(e) => setServerPasscodeInput(e.target.value)}
                      placeholder={
                        serverAuthStatus.mode === 'needs_claim'
                          ? isAr
                            ? 'كلمة المرور الجديدة (6 أحرف على الأقل)'
                            : 'New owner password (6+ chars)'
                          : isAr
                            ? 'أدخل كلمة مرور المالك'
                            : 'Enter owner password'
                      }
                      className="w-full min-h-[42px] pl-3.5 pr-11 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowServerPasscode((p) => !p)}
                      aria-label={isAr ? 'إظهار أو إخفاء كلمة المرور' : 'Toggle passcode visibility'}
                      className="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-white flex items-center cursor-pointer"
                    >
                      {showServerPasscode ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {serverAuthStatus.mode === 'needs_claim' && (
                    <input
                      id="server-admin-passcode-confirm"
                      type={showServerPasscode ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={serverConfirmPasscodeInput}
                      onChange={(e) => setServerConfirmPasscodeInput(e.target.value)}
                      placeholder={
                        isAr ? 'تأكيد كلمة المرور' : 'Confirm owner password'
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={authGateBusy}
                    data-testid="admin-server-passcode-btn"
                    className="w-full min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      {authGateBusy
                        ? isAr
                          ? 'جارٍ التحقق...'
                          : 'Verifying...'
                        : serverAuthStatus.mode === 'needs_claim'
                          ? isAr
                            ? 'حفظ كلمة المرور والدخول للإدارة'
                            : 'Save Password & Enter Admin'
                          : isAr
                            ? 'دخول كمسؤول'
                            : 'Unlock Admin Panel'}
                    </span>
                  </button>
                </form>
              )}

              <p className="text-[11px] text-center text-slate-500 leading-relaxed">
                {isAr
                  ? 'الوصول محصور بمالك المنصة عبر حساب Google أو كلمة مرور الخادم.'
                  : 'Restricted to the platform owner via Google Sign-In or Server Passcode.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Persistent Live GitHub Sync Status Indicator */}
            <div
              data-testid="admin-github-sync-indicator"
              className={`px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 ${
                syncHealth.state === 'synced'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                  : syncHealth.state === 'syncing'
                  ? 'bg-sky-500/10 border-sky-500/25 text-sky-200'
                  : syncHealth.state === 'error'
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                  : syncHealth.state === 'pending'
                  ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                  : 'bg-slate-900/80 border-white/10 text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    syncHealth.state === 'synced'
                      ? 'bg-emerald-400'
                      : syncHealth.state === 'syncing'
                      ? 'bg-sky-400 animate-pulse'
                      : syncHealth.state === 'error'
                      ? 'bg-rose-400'
                      : syncHealth.state === 'pending'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-500'
                  }`}
                />
                {syncHealth.state === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-sky-300 animate-spin shrink-0" />
                ) : syncHealth.state === 'synced' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : syncHealth.state === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                ) : syncHealth.state === 'pending' ? (
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                ) : (
                  <Github className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-bold">
                    {syncHealth.state === 'syncing'
                      ? isAr
                        ? 'جارٍ الرفع التلقائي إلى GitHub...'
                        : 'Pushing updates to GitHub...'
                      : syncHealth.state === 'synced'
                      ? isAr
                        ? 'المستودع متزامن مع أحدث التحديثات المحلية'
                        : 'GitHub synced with latest local updates'
                      : syncHealth.state === 'error'
                      ? isAr
                        ? 'فشل آخر رفع تلقائي إلى GitHub'
                        : 'Last GitHub push failed'
                      : syncHealth.state === 'pending'
                      ? isAr
                        ? 'توجد تحديثات محلية بانتظار الرفع إلى GitHub'
                        : 'Local updates pending GitHub push'
                      : isAr
                      ? 'المزامنة التلقائية مع GitHub غير مُعدّة بعد'
                      : 'GitHub auto-sync not configured yet'}
                  </span>

                  {syncStatusRecord?.timestampMs ? (
                    <span className="text-[11px] opacity-85 font-mono" dir="ltr">
                      {syncStatusRecord.triggerMode === 'auto'
                        ? isAr
                          ? 'Auto'
                          : 'Auto'
                        : isAr
                        ? 'Manual'
                        : 'Manual'}{' '}
                      · {formatSyncDateTime(syncStatusRecord.timestampMs)}
                      {syncStatusRecord.commitSha
                        ? ` · #${syncStatusRecord.commitSha.slice(0, 7)}`
                        : ''}
                    </span>
                  ) : null}

                  {syncHealth.state === 'error' && syncStatusRecord?.error && (
                    <span className="text-[11px] text-rose-300 truncate max-w-[260px]">
                      — {syncStatusRecord.error}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTab('backup');
                    setNavMenuOpen(false);
                    setNavSearchQuery('');
                    setNotice(null);
                  }}
                  className="min-h-[28px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white cursor-pointer"
                >
                  {isAr ? 'التفاصيل' : 'Sync Log'}
                </button>
                {(syncHealth.state === 'pending' || syncHealth.state === 'error') &&
                  githubTokenInput.trim() && (
                    <button
                      type="button"
                      disabled={githubSyncBusy}
                      onClick={() => void triggerGitHubPublish({ manual: true })}
                      className="min-h-[28px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${githubSyncBusy ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {syncHealth.state === 'error'
                          ? isAr
                            ? 'إعادة المحاولة'
                            : 'Retry Push'
                          : isAr
                          ? 'رفع الآن'
                          : 'Push Now'}
                      </span>
                    </button>
                  )}
              </div>
            </div>

            {/* Royal Desktop Sidebar + Mobile Collapsible Auto-Closing Section Drawer + Body */}
            {(() => {
              const adminNavItems: Array<{
                id: AdminModalTab;
                label: string;
                Icon: React.ComponentType<{ className?: string }>;
              }> = [
                { id: 'controls', label: isAr ? 'لوحة التحكم والمولّد' : 'Command & AI Generator', Icon: Sliders },
                { id: 'ai_news', label: isAr ? 'أتمتة 24/7 والأخبار' : '24/7 AI & News', Icon: Sparkles },
                { id: 'maps', label: isAr ? 'إدارة الألعاب والخرائط' : 'Games & Maps', Icon: Layers },
                { id: 'smart_probe', label: isAr ? 'المفتش الذكي & السجلات' : 'Smart Inspector & Logs', Icon: Activity },
                { id: 'backup', label: isAr ? 'نشر GitHub و JSON' : 'GitHub Sync & JSON', Icon: Github },
              ];
              const activeNavItem =
                adminNavItems.find((item) => item.id === tab) || adminNavItems[0];
              const ActiveTabIcon = activeNavItem.Icon;
              const q = navSearchQuery.trim().toLowerCase();
              const filteredNavItems = q
                ? adminNavItems.filter(
                    (item) =>
                      item.label.toLowerCase().includes(q) ||
                      item.id.toLowerCase().includes(q),
                  )
                : adminNavItems;

              const selectAdminTab = (nextId: AdminModalTab) => {
                setTab(nextId);
                if (nextId !== 'agents') setFocusedAgentChannel(null);
                setNotice(null);
                setNavMenuOpen(false);
                setNavSearchQuery('');
              };

              return (
                <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                  {/* Desktop Sticky Royal Sidebar */}
                  <aside className="hidden lg:flex lg:flex-col w-60 xl:w-64 shrink-0 border-e border-white/10 bg-[#0d1420] overflow-y-auto p-3 space-y-1">
                    <div className="px-3 py-2 mb-1 border-b border-white/10 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold text-amber-300 tracking-wide">
                        {isAr ? 'غرفة التحكم الملكية' : 'ADMIN CONTROL'}
                      </span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    </div>
                    {adminNavItems.map((t) => {
                      const isSelected = tab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => selectAdminTab(t.id)}
                          className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer border ${
                            isSelected
                              ? 'bg-amber-400/15 text-amber-300 border-amber-400/40 shadow-sm'
                              : 'bg-transparent text-slate-300 border-transparent hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          <t.Icon
                            className={`w-4 h-4 shrink-0 ${
                              isSelected ? 'text-amber-300' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{t.label}</span>
                        </button>
                      );
                    })}
                  </aside>

                  {/* Main Column (Mobile Nav Drawer + Notice + Scrollable Body) */}
                  <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
                    <div className="lg:hidden relative px-4 py-2.5 border-b border-white/10 bg-[#0d131d] shrink-0">
                      <div className="flex items-center justify-between gap-2.5">
                        <button
                          type="button"
                          data-testid="admin-nav-drawer-toggle"
                          aria-expanded={navMenuOpen}
                          aria-controls="admin-sections-drawer"
                          onClick={() => setNavMenuOpen((prev) => !prev)}
                          className={`min-h-[44px] flex-1 px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                            navMenuOpen
                              ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                              : 'bg-[#101826] hover:bg-slate-800 text-white border-white/15'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            {navMenuOpen ? (
                              <X className="w-4 h-4 shrink-0" />
                            ) : (
                              <Menu className="w-4 h-4 text-amber-300 shrink-0" />
                            )}
                            <span className="whitespace-nowrap shrink-0">
                              {isAr ? 'أقسام لوحة المالك' : 'Owner Sections'}
                            </span>
                            <span aria-hidden="true" className="opacity-45 shrink-0">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                              <ActiveTabIcon className="w-3.5 h-3.5 shrink-0 opacity-85" />
                              <span className="truncate">{activeNavItem.label}</span>
                            </span>
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                              navMenuOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {navMenuOpen && (
                          <button
                            type="button"
                            data-testid="admin-nav-drawer-close"
                            onClick={() => setNavMenuOpen(false)}
                            className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {isAr ? 'إخفاء' : 'Hide'}
                          </button>
                        )}
                      </div>

                      {navMenuOpen && (
                        <div
                          id="admin-sections-drawer"
                          data-testid="admin-sections-drawer"
                          className="absolute inset-x-0 top-full z-40 bg-[#0B1018]/98 backdrop-blur-md border-b border-amber-400/20 shadow-2xl p-3 space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                              <input
                                type="text"
                                value={navSearchQuery}
                                onChange={(e) => setNavSearchQuery(e.target.value)}
                                placeholder={
                                  isAr ? 'بحث سريع في الأقسام...' : 'Filter sections...'
                                }
                                className="w-full min-h-[40px] ps-9 pe-3 rounded-xl bg-[#101826] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setNavMenuOpen(false);
                                setNavSearchQuery('');
                              }}
                              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isAr ? 'إغلاق القائمة' : 'Close Menu'}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[54vh] overflow-y-auto pe-0.5">
                            {filteredNavItems.map((t) => {
                              const isSelected = tab === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  data-testid={`admin-nav-option-${t.id}`}
                                  onClick={() => selectAdminTab(t.id)}
                                  className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                                    isSelected
                                      ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                                      : 'bg-[#101826] text-slate-200 border-white/10 hover:bg-slate-800'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <t.Icon className="w-4 h-4 shrink-0" />
                                    <span className="truncate">{t.label}</span>
                                  </span>
                                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                            {filteredNavItems.length === 0 && (
                              <div className="col-span-full py-4 text-center text-xs text-slate-400">
                                {isAr
                                  ? 'لا يوجد قسم مطابق لبحثك.'
                                  : 'No matching section found.'}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {notice && (
                      <div className="px-4 sm:px-6 pt-3 shrink-0">
                        <div
                          className={`rounded-xl px-3.5 py-2.5 border text-xs flex items-center gap-2 ${
                            notice.type === 'ok'
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                          }`}
                        >
                          {notice.type === 'ok' ? (
                            <Check className="w-4 h-4 shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{notice.text}</span>
                        </div>
                      </div>
                    )}

                    {/* Body */}
                    <div
                      className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6"
                      onClick={() => {
                        if (navMenuOpen) setNavMenuOpen(false);
                      }}
                    >
                      {/* TAB: ROYAL COMMAND CENTER, SINGLE-INPUT GENERATOR & SWITCHBOARD */}
                      {tab === 'controls' && (
                        <div className="space-y-6">
                          {/* Quick Owner Gemini API Key Bar */}
                          <div className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-amber-300">
                                <KeyRound className="w-4 h-4 shrink-0" />
                                <h3 className="text-xs sm:text-sm font-bold text-white">
                                  {isAr ? 'مفتاح الذكاء الاصطناعي (Gemini API Key)' : 'Gemini AI API Key'}
                                </h3>
                              </div>
                              <span className={`text-[11px] font-semibold ${geminiKeyInput.trim() ? 'text-emerald-300' : 'text-amber-300'}`}>
                                {geminiKeyInput.trim()
                                  ? (isAr ? 'المفتاح محفوظ وجاهز ✓' : 'Key saved & ready ✓')
                                  : (isAr ? 'أدخل المفتاح لتشغيل التوليد والاستخراج' : 'Enter key to enable AI generation')}
                              </span>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <div className="relative flex-1">
                                <input
                                  type={showGeminiKey ? 'text' : 'password'}
                                  dir="ltr"
                                  value={geminiKeyInput}
                                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                                  placeholder="AIzaSy..."
                                  className="w-full min-h-[40px] pl-3 pr-10 rounded-xl bg-slate-950 border border-white/15 text-white text-xs font-mono"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowGeminiKey((v) => !v)}
                                  aria-label={showGeminiKey ? 'Hide key' : 'Show key'}
                                  className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-white cursor-pointer"
                                >
                                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={handleSaveGeminiKey}
                                className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {isAr ? 'حفظ المفتاح محلياً' : 'Save Key Locally'}
                              </button>
                            </div>
                          </div>

                          {/* Interactive Owner AI Command Console */}
                          <div className="rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/10 via-slate-900/80 to-indigo-500/10 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-cyan-300">
                                <Bot className="w-4 h-4 shrink-0" />
                                <h3 className="text-xs sm:text-sm font-bold text-white">
                                  {isAr ? 'غرفة قيادة الذكاء الاصطناعي التفاعلية' : 'Interactive AI Command Console'}
                                </h3>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleRunOwnerAiCommand(isAr ? 'حالة الموقع' : 'site status')}
                                  disabled={aiConsoleBusy}
                                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 cursor-pointer disabled:opacity-50"
                                >
                                  {isAr ? 'فحص الحالة' : 'Check Status'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRunOwnerAiCommand(isAr ? 'فحص البلاغات' : 'check bugs')}
                                  disabled={aiConsoleBusy}
                                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 cursor-pointer disabled:opacity-50"
                                >
                                  {isAr ? 'بلاغات اللاعبين' : 'Player Bugs'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRunOwnerAiCommand(
                                      isAr
                                        ? 'ابحث في الإنترنت عن خريطة RDR2 مفتوحة المصدر ومسموح بها'
                                        : 'Search internet for permitted open-source RDR2 map URL'
                                    )
                                  }
                                  disabled={aiConsoleBusy}
                                  className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-[11px] text-amber-200 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {isAr ? 'بحث بالإنترنت عن خريطة RDR2' : 'Web Search RDR2 Map'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRunOwnerAiCommand(isAr ? 'تشغيل دورة 24/7' : 'run 24/7 cycle')}
                                  disabled={aiConsoleBusy}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/30 text-[11px] text-cyan-200 font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {isAr ? 'تشغيل 24/7 الآن' : 'Run 24/7 Now'}
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={aiConsoleInput}
                                onChange={(e) => setAiConsoleInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleRunOwnerAiCommand();
                                  }
                                }}
                                placeholder={isAr ? 'اكتب أمراً أو سؤالاً للذكاء الاصطناعي (مثال: اقترح خبر جديد أو افحص البلاغات)...' : 'Ask AI or issue a command...'}
                                className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-950/90 border border-white/15 text-white text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleRunOwnerAiCommand()}
                                disabled={aiConsoleBusy || !aiConsoleInput.trim()}
                                className="min-h-[40px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3.5 h-3.5" />
                                {aiConsoleBusy ? (isAr ? 'جاري التنفيذ...' : 'Running...') : (isAr ? 'إرسال الأمر' : 'Send')}
                              </button>
                            </div>
                            {aiConsoleReply && (
                              <div className="rounded-xl bg-slate-950/80 border border-cyan-400/20 p-3 text-xs text-slate-100 leading-relaxed whitespace-pre-wrap space-y-2">
                                <div>{aiConsoleReply}</div>
                                {aiDetectedMapUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMapTargetGameId(aiDetectedMapUrl.gameId);
                                      setMapMode('external');
                                      setExternalKind(aiDetectedMapUrl.url.includes('{z}') ? 'xyz_tiles' : 'image_url');
                                      setExternalUrl(aiDetectedMapUrl.url);
                                      setMapName(`${aiDetectedMapUrl.gameId.toUpperCase()} Verified Map`);
                                      setMapNameAr(`خريطة ${aiDetectedMapUrl.gameId} المعتمدة`);
                                      setTab('games');
                                      setNotice({
                                        type: 'ok',
                                        text: isAr
                                          ? 'تم تجهيز الرابط في تبويب «إدارة الألعاب والخرائط» — اضغط حفظ لإضافته فوراً.'
                                          : 'Map URL loaded into Games & Maps tab — click Save to apply.',
                                      });
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                                  >
                                    {isAr
                                      ? `تطبيق الرابط على خريطة (${aiDetectedMapUrl.gameId})`
                                      : `Apply URL to (${aiDetectedMapUrl.gameId})`}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <RoyalOverviewDeck
                            lang={lang}
                            games={games}
                            activeMapMarkers={activeMapMarkers}
                            user={user}
                            catalogOrder={catalogOrder}
                            adSlots={adSlots}
                            adsConfig={adsConfig}
                            newsItems={newsItems}
                            onNotice={setNotice}
                            onCatalogUpdated={() => onLocalCatalogChange?.()}
                            onSelectExploreMap={(gId, mId) => {
                              onSelectExploreMap(gId, mId);
                              onClose();
                            }}
                            onOpenAiAutopilotTab={() => {
                              setTab('ai_news');
                              setNavMenuOpen(false);
                            }}
                          />
                          <AdminControlCenterPanel
                            lang={lang}
                            config={effectiveGlobalConfig}
                            onUpdateConfig={handleGlobalConfigUpdate}
                            games={games}
                            activeGameId={activeGameId}
                            user={user}
                            userRole={userRole}
                            isOwner={isOwner}
                            onNotice={setNotice}
                            onRunAiUpdateNow={onRunAiUpdateNow}
                            aiUpdateBusy={aiUpdateBusy}
                            onScanActiveSecrets={() =>
                              handleMapsScanSecrets(
                                activeGameId !== 'arma_reforger' ? activeGameId : undefined,
                              )
                            }
                            scanSecretsBusy={aiBusy}
                          />
                        </div>
                      )}

              {/* TAB: 24/7 LIVE MULTI-AGENT CHAT ROOM */}
              {tab === 'live_agent_chat' && (
                <LiveAgentChatPanel
                  lang={lang}
                  user={user}
                  games={games}
                  customMaps={customMaps}
                  newsItems={newsItems}
                  initialProbeReport={liveAgentChatProbe}
                  onHandoffToMeeting={(seed) => {
                    setMeetingSeedInput(seed);
                    setTab('key_pool_errors');
                    setNavMenuOpen(false);
                    setNotice(null);
                  }}
                />
              )}

              {/* TAB: REAL AUTONOMOUS SMART PROBE */}
              {tab === 'smart_probe' && (
                <div className="space-y-6">
                <SmartProbePanel
                  lang={lang}
                  games={games}
                  customMaps={customMaps}
                  newsItems={newsItems}
                  onSendReportToChat={(report) => {
                    setLiveAgentChatProbe(report);
                    setTab('live_agent_chat');
                    setNavMenuOpen(false);
                    setNotice(null);
                  }}
                  onEscalateIssueToMeeting={(issue: ProbeIssue) => {
                    setMeetingSeedInput({
                      id: issue.id,
                      topic: `[${issue.gameId || 'platform'}] ${isAr ? issue.titleAr : issue.titleEn}: ${issue.detailAr}`,
                      mode: 'problem',
                      codeContext: issue.detailAr,
                      affectedFilePath:
                        issue.suggestedFile ||
                        (issue.gameId ? `src/data/games.ts (${issue.gameId})` : undefined),
                      participants: [
                        'supervisor',
                        'health_guard',
                        'data_secrets',
                        'news_publish',
                        'auto_coding',
                      ],
                    });
                    setTab('key_pool_errors');
                    setNavMenuOpen(false);
                    setNotice(null);
                  }}
                />

                {/* Player Bug Reports & AI Triage Queue */}
                <div className="rounded-2xl border border-rose-400/25 bg-rose-500/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-rose-300">
                      <Bug className="w-4 h-4 shrink-0" />
                      <h3 className="text-sm font-bold text-white">
                        {isAr ? 'بلاغات اللاعبين وتحليل الذكاء الاصطناعي' : 'Player Bug Reports & AI Triage'}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 text-[11px] font-bold">
                        {playerBugReports.filter((r) => r.status === 'open').length} {isAr ? 'مفتوح' : 'open'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPlayerBugReports(loadPlayerBugReports())}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {isAr ? 'تحديث البلاغات' : 'Refresh'}
                    </button>
                  </div>

                  {playerBugReports.length === 0 ? (
                    <div className="rounded-xl bg-slate-950/60 border border-white/10 p-4 text-xs text-slate-400 text-center">
                      {isAr ? 'لا توجد بلاغات مسجلة من اللاعبين حالياً.' : 'No player bug reports yet.'}
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[360px] overflow-y-auto pe-1">
                      {playerBugReports.map((rep) => (
                        <div
                          key={rep.id}
                          className={`rounded-xl border p-3 space-y-2 ${
                            rep.status === 'resolved'
                              ? 'border-emerald-500/20 bg-emerald-500/5 opacity-75'
                              : 'border-white/10 bg-slate-950/80'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span
                                className={`px-2 py-0.5 rounded-md font-bold ${
                                  rep.aiTriage.severity === 'high'
                                    ? 'bg-rose-500/25 text-rose-200'
                                    : rep.aiTriage.severity === 'medium'
                                      ? 'bg-amber-500/25 text-amber-200'
                                      : 'bg-sky-500/25 text-sky-200'
                                }`}
                              >
                                {rep.aiTriage.severity.toUpperCase()}
                              </span>
                              <span className="text-slate-300 font-semibold">{rep.gameId || 'general'}</span>
                              <span className="text-slate-500">({rep.route})</span>
                              <span className="text-slate-500">{new Date(rep.createdAtIso).toLocaleString()}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {rep.status !== 'resolved' && (
                                <button
                                  type="button"
                                  onClick={() => setPlayerBugReports(resolvePlayerBugReport(rep.id))}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  {isAr ? 'تم الإصلاح' : 'Resolve'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPlayerBugReports(deletePlayerBugReport(rep.id))}
                                className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                                aria-label="Delete report"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-white font-medium">{rep.message}</p>
                          <div className="rounded-lg bg-white/5 p-2 text-[11px] text-slate-300 space-y-1">
                            <div>
                              <span className="text-cyan-300 font-bold">{isAr ? 'تحليل AI: ' : 'AI Triage: '}</span>
                              {rep.aiTriage.summary}
                            </div>
                            <div>
                              <span className="text-amber-300 font-bold">{isAr ? 'المكان المشتبه: ' : 'Suspected Area: '}</span>
                              {rep.aiTriage.suspectedArea}
                            </div>
                            <div>
                              <span className="text-emerald-300 font-bold">{isAr ? 'الحل المقترح: ' : 'Suggested Fix: '}</span>
                              {rep.aiTriage.suggestedFix}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                </div>
              )}

              {/* TAB: LIVE 2.5D / 3D HQ BLUEPRINT */}
              {tab === 'live_blueprint' && (
                <IsometricHqBlueprint
                  lang={lang}
                  platformSummary={`Games (${games.length}): ${games
                    .slice(0, 12)
                    .map((g) => g.id)
                    .join(', ')} | News items: ${newsItems.length}`}
                  onJumpToAgentKeys={(channel) => {
                    setFocusedAgentChannel(channel);
                    setTab('agents');
                    setNotice(null);
                  }}
                  onJumpToWorkspace={() => {
                    setTab('ai_workspace');
                    setNotice(null);
                  }}
                  onJumpToGuardrails={() => {
                    setTab('guardrails');
                    setNotice(null);
                  }}
                />
              )}

              {/* TAB: LIVE AUTO-CODING & SELF-HEALING STUDIO */}
              {tab === 'auto_coding_studio' && (
                <AutoCodingStudioPanel
                  lang={lang}
                  platformSummary={`Games (${games.length}): ${games
                    .slice(0, 12)
                    .map((g) => g.id)
                    .join(', ')} | News items: ${newsItems.length}`}
                  onOpen3DRooms={() => {
                    setTab('live_blueprint');
                    setNotice(null);
                  }}
                  onNotice={setNotice}
                />
              )}

              {/* TAB: MULTI-KEY POOL, SEO READINESS, ERROR LOGS & MEETING ROOM */}
              {tab === 'key_pool_errors' && (
                <div className="space-y-6">
                  <KeyPoolAndErrorLogsPanel
                    lang={lang}
                    games={games}
                    newsItems={newsItems}
                    onEscalateErrorToMeeting={(errItem) => {
                      setMeetingSeedInput({
                        id: errItem.id,
                        topic: `${errItem.source}: ${errItem.message}`,
                        mode: 'problem',
                        codeContext: errItem.codeExcerpt || errItem.fileName,
                        affectedFilePath: errItem.fileName,
                        participants: [
                          'supervisor',
                          'auto_coding',
                          'health_guard',
                          'data_secrets',
                          'news_publish',
                        ],
                      });
                    }}
                  />
                  <AgentMeetingRoomPanel
                    seedInput={meetingSeedInput}
                    onApproveAndClose={(result, seedId) => {
                      if (seedId) {
                        markErrorResolved(seedId);
                        approveAndCloseSupervisorIssue(seedId, result.bottomLine.summary);
                      }
                      recordExternalAiActivity({
                        agentChannel: 'supervisor',
                        summary: isAr
                          ? `اعتماد الزبدة: ${result.bottomLine.summary.slice(0, 90)}`
                          : `Approved Bottom Line: ${result.bottomLine.summary.slice(0, 90)}`,
                        content: result.bottomLine.actionPlan.join('\n'),
                        status: 'completed',
                      });
                      setMeetingSeedInput(null);
                      setNotice({
                        type: 'ok',
                        text: isAr
                          ? 'تم اعتماد الحل من غرفة الاجتماعات وتعليم البلاغ كمحلول.'
                          : 'Approved meeting solution and marked log resolved.',
                      });
                    }}
                  />
                </div>
              )}

              {/* TAB: AI-MANAGED WORKSPACE & CONVERSATION LOG */}
              {tab === 'ai_workspace' && (
                <AiWorkspacePanel
                  lang={lang}
                  user={user}
                  games={games}
                  newsItems={newsItems}
                  onNotice={setNotice}
                />
              )}

              {/* TAB: ACCOUNT, PASSWORD, EMAIL & AUTHORIZED PEOPLE */}
              {tab === 'account_access' && (
                <AdminAccountSecurityPanel
                  lang={lang}
                  user={user}
                  serverAdminSession={serverAdminSession}
                  onNotice={setNotice}
                />
              )}

              {/* TAB: DEDICATED AI SECTIONS, KEYS & SUPERVISOR */}
              {tab === 'agents' && (
                <AdminApiKeysPanel
                  lang={lang}
                  user={user}
                  games={games}
                  catalogOrder={catalogOrder}
                  adSlots={draftAdSlots}
                  adsConfig={adsConfig}
                  newsItems={newsItems}
                  focusedChannel={focusedAgentChannel}
                  onNewsItemsChange={onNewsItemsChange}
                  onCatalogMutated={() => {
                    onLocalCatalogChange?.();
                    setSyncStatusRecord(loadOwnerGitHubSyncStatus());
                  }}
                  onNotice={setNotice}
                />
              )}

              {/* TAB: PLATFORM GUARDRAILS & IDENTITY */}
              {tab === 'guardrails' && (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>
                            {isAr
                              ? 'هوية المنصة والنطاقات المحمية (Guardrails)'
                              : 'Platform Identity & Protected Domains'}
                          </span>
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {isAr
                            ? 'يُحقن هذا التعريف تلقائياً في توجيهات جميع الوكلاء والأقسام.'
                            : 'Automatically injected into every AI agent and specialist channel prompt.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={guardrailsSyncBusy}
                          onClick={() => void handleFetchGuardrailsCloud()}
                          className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${guardrailsSyncBusy ? 'animate-spin' : ''}`} />
                          <span>{isAr ? 'جلب من السحابة' : 'Fetch Cloud'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={guardrailsSyncBusy || !user?.emailVerified}
                          onClick={() => void handleSyncGuardrailsCloud()}
                          className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>{isAr ? 'مزامنة Firestore' : 'Sync to Firestore'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">
                          {isAr ? 'اسم المنصة (العربية)' : 'Platform Name (AR)'}
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={guardrailsCfg.platformNameAr}
                          onChange={(e) =>
                            handleUpdateGuardrailsLocal({ platformNameAr: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">
                          {isAr ? 'اسم المنصة (English)' : 'Platform Name (EN)'}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={120}
                          value={guardrailsCfg.platformNameEn}
                          onChange={(e) =>
                            handleUpdateGuardrailsLocal({ platformNameEn: e.target.value })
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">
                          {isAr ? 'رسالة المنصة (العربية)' : 'Platform Mission (AR)'}
                        </label>
                        <textarea
                          rows={2}
                          maxLength={320}
                          value={guardrailsCfg.platformMissionAr}
                          onChange={(e) =>
                            handleUpdateGuardrailsLocal({ platformMissionAr: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">
                          {isAr ? 'رسالة المنصة (English)' : 'Platform Mission (EN)'}
                        </label>
                        <textarea
                          rows={2}
                          dir="ltr"
                          maxLength={320}
                          value={guardrailsCfg.platformMissionEn}
                          onChange={(e) =>
                            handleUpdateGuardrailsLocal({ platformMissionEn: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-400">
                        {isAr ? 'النطاقات المحمية:' : 'Protected Domains:'}
                      </span>
                      {guardrailsCfg.protectedDomains.map((domain) => (
                        <span
                          key={domain}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono"
                        >
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>{domain}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5 space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      {isAr
                        ? `قواعد ومحظورات التشغيل الصارمة (${guardrailsCfg.rules.length})`
                        : `Strict Operational Guardrails (${guardrailsCfg.rules.length})`}
                    </h3>

                    <div className="space-y-2.5">
                      {guardrailsCfg.rules.map((rule) => (
                        <div
                          key={rule.id}
                          className="rounded-xl bg-slate-950/80 border border-white/10 p-3.5 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs sm:text-sm font-bold text-white">
                                {rule.title}
                              </span>
                              {rule.locked && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[10px] font-bold">
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>{isAr ? 'محمية' : 'Locked'}</span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 leading-relaxed">
                              {rule.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={rule.enabled}
                                disabled={rule.locked}
                                onChange={() => handleToggleGuardrailRule(rule.id)}
                                className="rounded accent-amber-400 disabled:opacity-60"
                              />
                              <span>
                                {rule.enabled
                                  ? isAr
                                    ? 'مفعّلة'
                                    : 'Active'
                                  : isAr
                                    ? 'معطّلة'
                                    : 'Off'}
                              </span>
                            </label>
                            {!rule.locked && (
                              <button
                                type="button"
                                onClick={() => handleDeleteGuardrailRule(rule.id)}
                                aria-label={isAr ? 'حذف القاعدة' : 'Delete rule'}
                                className="min-w-[34px] min-h-[34px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <form
                      onSubmit={handleAddGuardrailRule}
                      className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-2.5"
                    >
                      <input
                        type="text"
                        maxLength={120}
                        value={guardrailRuleTitle}
                        onChange={(e) => setGuardrailRuleTitle(e.target.value)}
                        placeholder={isAr ? 'عنوان قاعدة صارمة جديدة...' : 'New guardrail title...'}
                        className="sm:col-span-4 min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <input
                        type="text"
                        maxLength={400}
                        value={guardrailRuleDesc}
                        onChange={(e) => setGuardrailRuleDesc(e.target.value)}
                        placeholder={isAr ? 'وصف القاعدة أو القيد المطلوب...' : 'Rule constraint description...'}
                        className="sm:col-span-6 min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 min-h-[42px] px-4 rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isAr ? 'إضافة قاعدة' : 'Add Rule'}</span>
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* TAB 1: ANALYTICS & MARKER MODERATION */}
              {tab === 'analytics' && (
                <div className="space-y-6">
                  <SectionAiBar
                    channel="supervisor"
                    lang={lang}
                    compact
                    platformSummary={sectionPlatformSummary}
                    quickActionLabel={isAr ? 'فحص المشرف الآن' : 'Run Supervisor Check'}
                    quickActionBusy={aiBusy}
                    onQuickAction={handleAnalyticsSupervisorCheck}
                    promptPlaceholder={
                      isAr
                        ? 'اسأل المشرف العام عن حالة الموافقات أو البلاغات أو المفاتيح...'
                        : 'Ask Supervisor about approvals, moderation issues, or channel keys...'
                    }
                    onNotice={setNotice}
                  />

                  {/* KPI Stat Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5 text-sky-400" />
                        <span>{isAr ? 'إجمالي الزيارات' : 'Total Visits'}</span>
                      </div>
                      <div className="text-2xl font-bold text-sky-300 font-mono tabular-nums">
                        {visitsCount}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-400">
                        {isAr ? 'إجمالي العلامات' : 'Total Markers'}
                      </div>
                      <div className="text-2xl font-bold text-white font-mono tabular-nums">
                        {analyticsLoading ? '...' : analyticsDataset.total}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-400">
                        {isAr ? 'العلامات المؤكدة (5+)' : 'Verified (5+)'}
                      </div>
                      <div className="text-2xl font-bold text-emerald-400 font-mono tabular-nums">
                        {analyticsDataset.verifiedCount}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 space-y-1">
                      <div className="text-[11px] font-semibold text-slate-400">
                        {isAr ? 'المحذوفة تلقائياً (-3)' : 'Auto-Deleted (-3)'}
                      </div>
                      <div className="text-2xl font-bold text-rose-400 font-mono tabular-nums">
                        {analyticsDataset.autoDeletedCount}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 space-y-1 col-span-2 lg:col-span-1">
                      <div className="text-[11px] font-semibold text-slate-400">
                        {isAr ? 'أكثر الخرائط نشاطاً' : 'Most Active Map'}
                      </div>
                      <div className="text-sm font-bold text-amber-300 truncate pt-1">
                        {analyticsDataset.topMaps[0]
                          ? `${analyticsDataset.topMaps[0][0]} (${analyticsDataset.topMaps[0][1]})`
                          : '—'}
                      </div>
                    </div>
                  </div>

                  {/* Markers Moderation List */}
                  <div className="rounded-2xl bg-slate-900/50 border border-white/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          {isAr
                            ? `إدارة علامات الخريطة وتدقيق الذكاء الاصطناعي (${moderationList.length})`
                            : `Marker Moderation & AI Audit (${moderationList.length})`}
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          {isAr
                            ? 'مراجعة واعتماد العلامات المعلقة وترجمتها بـ Gemini أو تثبيتها وحمايتها من الحذف التلقائي'
                            : 'Approve/reject queued spots, run Gemini 5-language audit, or pin spots against auto-delete'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          disabled={aiBusy || busy}
                          onClick={() => void handleBatchGeminiAuditMarkers()}
                          className="min-h-[38px] px-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {aiBusy
                              ? isAr
                                ? 'جارٍ تدقيق Gemini...'
                                : 'Auditing...'
                              : isAr
                              ? `تدقيق Gemini (${moderationList.filter((x) => x.sourceScope !== 'static' && x.moderationStatus === 'pending_review').length} معلّق)`
                              : `Gemini Audit (${moderationList.filter((x) => x.sourceScope !== 'static' && x.moderationStatus === 'pending_review').length} pending)`}
                          </span>
                        </button>
                        <input
                          type="search"
                          value={markerSearch}
                          onChange={(e) => setMarkerSearch(e.target.value)}
                          placeholder={isAr ? 'بحث في العلامات...' : 'Filter markers...'}
                          className="min-h-[38px] px-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-white flex-1 sm:w-48"
                        />
                      </div>
                    </div>

                    {moderationList.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        {isAr ? 'لا توجد علامات مطابقة حالياً.' : 'No matching markers found.'}
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[340px] overflow-y-auto pe-1">
                        {moderationList.slice(0, 60).map((m) => {
                          const isEditing = editingMarkerId === m.id;
                          return (
                            <div
                              key={m.id}
                              className="rounded-xl bg-slate-950/75 border border-white/10 p-3 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs sm:text-sm font-bold text-white truncate">
                                      {m.title}
                                    </span>
                                    {m.pinned && (
                                      <span className="text-[11px] font-bold text-sky-400">
                                        {isAr ? '· مثبت' : '· Pinned'}
                                      </span>
                                    )}
                                    {m.moderationStatus && (
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                          m.moderationStatus === 'verified'
                                            ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                                            : m.moderationStatus === 'rejected'
                                            ? 'bg-rose-500/15 border-rose-400/30 text-rose-300'
                                            : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
                                        }`}
                                      >
                                        {m.moderationStatus === 'verified'
                                          ? isAr
                                            ? 'معتمد'
                                            : 'Verified'
                                          : m.moderationStatus === 'rejected'
                                          ? isAr
                                            ? 'مرفوض'
                                            : 'Rejected'
                                          : isAr
                                          ? 'قيد المراجعة'
                                          : 'Pending Review'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                    {m.gameId}/{m.mapId} · ✅ {m.confirmCount} · ❌ {m.rejectCount} · {m.authorName}
                                  </div>
                                  {m.moderationReason && (
                                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                      {m.moderationReason}
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {m.sourceScope !== 'static' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busy || m.moderationStatus === 'verified'}
                                        onClick={() => void handleSetMarkerModerationStatus(m, 'verified')}
                                        title={isAr ? 'اعتماد العلامة' : 'Approve marker'}
                                        className="min-w-[34px] min-h-[34px] rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 flex items-center justify-center cursor-pointer disabled:opacity-40"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy || m.moderationStatus === 'rejected'}
                                        onClick={() => void handleSetMarkerModerationStatus(m, 'rejected')}
                                        title={isAr ? 'رفض العلامة' : 'Reject marker'}
                                        className="min-w-[34px] min-h-[34px] rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 flex items-center justify-center cursor-pointer disabled:opacity-40"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleTogglePinMarker(m)}
                                    title={m.pinned ? (isAr ? 'إلغاء التثبيت' : 'Unpin') : isAr ? 'تثبيت' : 'Pin'}
                                    className={`min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center cursor-pointer ${
                                      m.pinned
                                        ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                                        : 'bg-white/5 hover:bg-white/10 text-slate-300'
                                    }`}
                                  >
                                    {m.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                                  </button>

                                  {m.sourceScope !== 'static' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isEditing) {
                                          setEditingMarkerId(null);
                                        } else {
                                          setEditingMarkerId(m.id);
                                          setEditMarkerTitle(m.title);
                                          setEditMarkerGuide(m.accessGuide || '');
                                        }
                                      }}
                                      title={isAr ? 'تعديل' : 'Edit'}
                                      className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 text-amber-300 flex items-center justify-center cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleAdminDeleteMarker(m)}
                                    title={isAr ? 'حذف' : 'Delete'}
                                    className="min-w-[34px] min-h-[34px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {isEditing && (
                                <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    maxLength={100}
                                    value={editMarkerTitle}
                                    onChange={(e) => setEditMarkerTitle(e.target.value)}
                                    className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                                  />
                                  <div className="flex gap-1.5">
                                    <input
                                      type="text"
                                      maxLength={500}
                                      value={editMarkerGuide}
                                      onChange={(e) => setEditMarkerGuide(e.target.value)}
                                      placeholder={isAr ? 'طريقة الوصول...' : 'Access guide...'}
                                      className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                                    />
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSaveMarkerEdit(m)}
                                      className="min-h-[38px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                                    >
                                      {isAr ? 'حفظ' : 'Save'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: MAPS & MULTI-SOURCE UPLOADER */}
              {tab === 'maps' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <SectionAiBar
                      channel="data_secrets"
                      lang={lang}
                      compact
                      platformSummary={sectionPlatformSummary}
                      games={exploreGames}
                      targetGameId={mapTargetGameId}
                      onDataMutated={onLocalCatalogChange}
                      quickActionLabel={isAr ? 'جلب أسرار للخريطة' : 'Scan Map Secrets'}
                      quickActionBusy={aiBusy}
                      onQuickAction={() => handleMapsScanSecrets(mapTargetGameId)}
                      promptPlaceholder={
                        isAr
                          ? 'اطلب جلب بيانات أماكن سرية أو كنوز للعبة المختارة...'
                          : 'Request secret locations or treasures for the selected game...'
                      }
                      onNotice={setNotice}
                    />
                    <SectionAiBar
                      channel="health_guard"
                      lang={lang}
                      compact
                      platformSummary={sectionPlatformSummary}
                      quickActionLabel={isAr ? 'فحص صحة المصادر' : 'Check Map Health'}
                      quickActionBusy={aiBusy}
                      onQuickAction={handleMapsHealthSweep}
                      promptPlaceholder={
                        isAr
                          ? 'اسأل حارس الأداء عن جودة الروابط أو منع التكرار...'
                          : 'Ask Health Guard about map source health or duplicate prevention...'
                      }
                      onNotice={setNotice}
                    />
                  </div>
                  <div className="rounded-2xl bg-slate-900/70 border border-amber-400/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {isAr
                          ? 'إضافة لعبة عبر القالب الموحد (مسار next)'
                          : 'Add Game via Unified Template (next profile)'}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {isAr
                          ? 'أدخل config.json و markers.geojson مباشرة مع فحص تلقائي وحماية كاملة لمسار stable.'
                          : 'Import standardized config.json + markers.geojson with automatic schema validation while keeping stable safe.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="open-unified-importer-maps"
                      onClick={() => setUnifiedImporterOpen(true)}
                      className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>
                        {isAr ? 'إضافة لعبة عبر القالب الموحد' : 'Add Game via Unified Template'}
                      </span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={handleSaveMapSubmit}
                    className="lg:col-span-7 space-y-4 bg-slate-900/50 border border-white/10 rounded-2xl p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr ? 'إضافة خريطة جديدة' : 'Add High-Res Map'}
                      </h3>
                      <div className="flex gap-1 bg-slate-950 p-1 rounded-xl border border-white/10">
                        <button
                          type="button"
                          onClick={() => setMapMode('external')}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                            mapMode === 'external' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                          }`}
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{isAr ? 'رابط خارجي' : 'External URL'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMapMode('upload')}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                            mapMode === 'upload' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{isAr ? 'رفع من الجهاز' : 'Upload File'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'اللعبة المستهدفة' : 'Target Game'}
                        </label>
                        <select
                          value={mapTargetGameId}
                          onChange={(e) => setMapTargetGameId(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                        >
                          {exploreGames.map((g) => (
                            <option key={g.id} value={g.id}>
                              {isAr ? g.nameAr : g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'اسم الخريطة' : 'Map Name'}
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={mapName}
                          onChange={(e) => setMapName(e.target.value)}
                          placeholder={isAr ? 'مثال: Vice Beach' : 'e.g., West Elizabeth'}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'الاسم بالعربية (اختياري)' : 'Arabic Name (optional)'}
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={mapNameAr}
                          onChange={(e) => setMapNameAr(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'وصف مختصر (اختياري)' : 'Description (optional)'}
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={mapDesc}
                          onChange={(e) => setMapDesc(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                        />
                      </div>
                    </div>

                    {mapMode === 'external' ? (
                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setExternalKind('image_url')}
                            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                              externalKind === 'image_url'
                                ? 'bg-white text-slate-950 border-white'
                                : 'bg-slate-950 text-slate-300 border-white/10'
                            }`}
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>{isAr ? 'رابط صورة' : 'Image URL'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setExternalKind('xyz_tiles')}
                            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                              externalKind === 'xyz_tiles'
                                ? 'bg-white text-slate-950 border-white'
                                : 'bg-slate-950 text-slate-300 border-white/10'
                            }`}
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>{isAr ? 'بلاطات XYZ' : 'XYZ Tiles'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setExternalKind('iframe_embed')}
                            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                              externalKind === 'iframe_embed'
                                ? 'bg-white text-slate-950 border-white'
                                : 'bg-slate-950 text-slate-300 border-white/10'
                            }`}
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>{isAr ? 'تضمين Iframe آمن' : 'Iframe Embed'}</span>
                          </button>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label className="text-xs font-semibold text-slate-300">
                              {externalKind === 'xyz_tiles'
                                ? isAr
                                  ? 'مسار البلاطات المحلي أو CDN'
                                  : 'Local XYZ Path or CDN URL'
                                : externalKind === 'iframe_embed'
                                ? isAr
                                  ? 'رابط تضمين HTTPS مباشر (غير محظور بـ X-Frame-Options)'
                                  : 'Direct HTTPS Embed URL (must allow framing)'
                                : isAr
                                ? 'رابط الصورة المباشر أو مسار نسبي'
                                : 'Direct Image URL or Relative Path'}
                            </label>
                            {externalKind === 'xyz_tiles' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const cleanMapSlug =
                                    mapName
                                      .toLowerCase()
                                      .trim()
                                      .replace(/[^a-z0-9_-]+/g, '_')
                                      .replace(/^_+|_+$/g, '') || 'custom_map';
                                  setExternalUrl(`./maps/${mapTargetGameId}/${cleanMapSlug}/{z}/{x}/{y}.png`);
                                }}
                                className="text-[11px] font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                              >
                                <FolderOpen className="w-3 h-3" />
                                <span>{isAr ? 'قالب ./maps/ المحلي' : 'Use ./maps/ template'}</span>
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              required
                              value={externalUrl}
                              onChange={(e) => {
                                setExternalUrl(e.target.value);
                                if (sourceVerifyStatus) setSourceVerifyStatus(null);
                              }}
                              dir="ltr"
                              placeholder={externalKind === 'iframe_embed' ? 'https://...' : './assets/maps/...'}
                              className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm font-mono"
                            />
                            <button
                              type="button"
                              disabled={busy || sourceVerifyBusy || !externalUrl.trim()}
                              onClick={() => void handleVerifyExternalMapSource()}
                              className="min-h-[44px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-bold text-amber-200 shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              {sourceVerifyBusy
                                ? isAr
                                  ? 'جارٍ الفحص...'
                                  : 'Testing...'
                                : isAr
                                  ? 'اختبار المصدر'
                                  : 'Test Source'}
                            </button>
                            {externalKind === 'image_url' && (
                              <button
                                type="button"
                                disabled={busy || sourceVerifyBusy}
                                onClick={() => void handleDetectExternalDimensions()}
                                className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 shrink-0 cursor-pointer"
                              >
                                {isAr ? 'ضبط الأبعاد' : 'Auto Fit'}
                              </button>
                            )}
                          </div>
                          {sourceVerifyStatus && (
                            <p
                              className={`mt-1.5 text-[11px] font-semibold ${
                                sourceVerifyStatus.ok ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {isAr ? sourceVerifyStatus.reasonAr : sourceVerifyStatus.reasonEn}
                            </p>
                          )}
                        </div>

                        {externalKind === 'xyz_tiles' ? (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">Min Zoom</label>
                              <input
                                type="number"
                                value={minZoom}
                                onChange={(e) => setMinZoom(Number(e.target.value))}
                                className="w-full min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-white text-xs font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">Native Zoom</label>
                              <input
                                type="number"
                                value={maxNativeZoom}
                                onChange={(e) => setMaxNativeZoom(Number(e.target.value))}
                                className="w-full min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-white text-xs font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">Max Zoom</label>
                              <input
                                type="number"
                                value={maxZoom}
                                onChange={(e) => setMaxZoom(Number(e.target.value))}
                                className="w-full min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-white text-xs font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">Tile px</label>
                              <input
                                type="number"
                                value={tileSize}
                                onChange={(e) => setTileSize(Number(e.target.value))}
                                className="w-full min-h-[40px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-white text-xs font-mono tabular-nums"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">
                                {isAr ? 'العرض الافتراضي (X)' : 'Width (X)'}
                              </label>
                              <input
                                type="number"
                                min={100}
                                max={10000}
                                value={coordW}
                                onChange={(e) => setCoordW(Number(e.target.value))}
                                className="w-full min-h-[40px] px-3 rounded-lg bg-slate-950 border border-white/10 text-white text-xs font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">
                                {isAr ? 'الارتفاع الافتراضي (Z)' : 'Height (Z)'}
                              </label>
                              <input
                                type="number"
                                min={100}
                                max={10000}
                                value={coordH}
                                onChange={(e) => setCoordH(Number(e.target.value))}
                                className="w-full min-h-[40px] px-3 rounded-lg bg-slate-950 border border-white/10 text-white text-xs font-mono tabular-nums"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3 pt-1">
                        <label className="block border border-dashed border-white/20 hover:border-amber-400/60 rounded-2xl p-5 text-center cursor-pointer bg-slate-950/60 transition-colors">
                          <Upload className="w-6 h-6 text-amber-400 mx-auto mb-2" />
                          <div className="text-xs font-bold text-white">
                            {isAr
                              ? 'اضغط لاختيار صورة خريطة (PNG / JPG / WebP)'
                              : 'Choose map image file (PNG / JPG / WebP)'}
                          </div>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => void handleUploadFilePick(e)}
                            className="hidden"
                          />
                        </label>

                        {preparedUpload && (
                          <div className="rounded-xl bg-slate-950 border border-emerald-500/30 p-3 text-xs text-slate-200 flex items-center justify-between tabular-nums">
                            <span>
                              {preparedUpload.naturalWidth}×{preparedUpload.naturalHeight}px
                            </span>
                            <span className="text-emerald-400 font-mono">
                              {(preparedUpload.byteLength / 1024).toFixed(0)} KB · {preparedUpload.chunks.length} chunks
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-3 pt-1 border-t border-white/10">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr
                            ? 'مصادر احتياطية متعددة الأنواع (تلقائي الصمت — صور، بلاطات XYZ، أو تضمين مباشر، سطر لكل رابط)'
                            : 'Multi-Source Failover Backups (mix image URLs, XYZ {z}/{x}/{y}, or iframe embeds — silent to players)'}
                        </label>
                        <textarea
                          rows={3}
                          dir="ltr"
                          value={backupSourcesText}
                          onChange={(e) => {
                            setBackupSourcesText(e.target.value);
                            if (backupVerifyReport.length > 0) setBackupVerifyReport([]);
                          }}
                          placeholder={'https://cdn.example.com/map_backup.jpg\nhttps://tiles.example.com/gta6/{z}/{x}/{y}.png\nhttps://embed-map.example.com/atlas'}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono resize-none"
                        />
                        {backupVerifyReport.length > 0 && (
                          <div className="mt-1.5 space-y-1">
                            {backupVerifyReport.map((entry, idx) => (
                              <p
                                key={`${entry.sourceType}-${idx}`}
                                className={`text-[11px] font-semibold ${
                                  entry.ok ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                {isAr ? entry.reasonAr : entry.reasonEn}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr
                            ? 'مصادر JSON إضافية للعلامات والإحداثيات (تُدمج دون تكرار — اختياري)'
                            : 'Extra Marker JSON Feeds (merged & deduped silently — optional)'}
                        </label>
                        <textarea
                          rows={2}
                          dir="ltr"
                          value={extraDataFilesText}
                          onChange={(e) => setExtraDataFilesText(e.target.value)}
                          placeholder="./data/maps/gta6_extra.json"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono resize-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {busy
                        ? isAr
                          ? 'جارٍ الحفظ السحابي...'
                          : 'Saving to cloud...'
                        : isAr
                        ? 'حفظ الخريطة ونشرها للجميع'
                        : 'Publish Map to Cloud'}
                    </button>
                  </form>

                  <div className="lg:col-span-5 space-y-3">
                    <form
                      onSubmit={(e) => void handleAttachQuickBackupSource(e)}
                      className="rounded-2xl border border-amber-400/25 bg-slate-900/65 p-3.5 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isAr
                            ? 'إضافة مصدر خارجي احتياطي تلقائي'
                            : 'Add Automatic External Backup Source'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={quickBackupGameId}
                          onChange={(e) => {
                            const nextGameId = e.target.value;
                            setQuickBackupGameId(nextGameId);
                            const gObj = exploreGames.find((g) => g.id === nextGameId);
                            setQuickBackupMapId(gObj?.maps?.[0]?.mapId || 'main');
                          }}
                          className="min-h-[38px] px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        >
                          {exploreGames.map((g) => (
                            <option key={g.id} value={g.id}>
                              {isAr ? g.nameAr : g.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={quickBackupMapId}
                          onChange={(e) => setQuickBackupMapId(e.target.value)}
                          className="min-h-[38px] px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        >
                          {(exploreGames.find((g) => g.id === quickBackupGameId)?.maps || []).map((m) => (
                            <option key={m.mapId} value={m.mapId}>
                              {isAr ? m.nameAr || m.name : m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="url"
                        dir="ltr"
                        required
                        value={quickBackupUrl}
                        onChange={(e) => setQuickBackupUrl(e.target.value)}
                        placeholder="https://backup-map.example.org/?embed=1"
                        className="w-full min-h-[38px] px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs font-mono text-white"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={60}
                          value={quickBackupLabel}
                          onChange={(e) => setQuickBackupLabel(e.target.value)}
                          placeholder={isAr ? 'وصف قصير للمصدر (اختياري)' : 'Label (optional)'}
                          className="flex-1 min-h-[36px] px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
                        />
                        <button
                          type="submit"
                          disabled={quickBackupBusy || !quickBackupUrl.trim()}
                          className="min-h-[36px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {quickBackupBusy
                            ? isAr
                              ? 'جارٍ الربط...'
                              : 'Linking...'
                            : isAr
                              ? 'ربط تلقائي'
                              : 'Attach Backup'}
                        </button>
                      </div>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr ? `الخرائط المضافة (${customMaps.length})` : `Custom Maps (${customMaps.length})`}
                      </h3>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePurgeUploadedMapsAndMemory()}
                        className="min-h-[34px] px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-rose-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {isAr ? 'مسح الخرائط المرفوعة والذاكرة' : 'Purge Uploaded & Memory'}
                        </span>
                      </button>
                    </div>
                    {customMaps.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-5 text-xs text-slate-400 text-center">
                        {isAr ? 'لم تُضف خرائط مخصصة بعد.' : 'No custom maps yet.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {customMaps.map((m) => (
                          <div
                            key={`${m.gameId}:${m.mapId}`}
                            className="rounded-2xl border border-white/10 bg-slate-900/55 p-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold text-white truncate">
                                {isAr ? m.nameAr : m.name}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {m.gameId} · {m.sourceType}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectExploreMap(m.gameId, m.mapId);
                                  onClose();
                                }}
                                className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
                              >
                                {isAr ? 'فتح' : 'Open'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteMap(m)}
                                aria-label={isAr ? 'حذف الخريطة' : 'Delete map'}
                                className="min-w-[38px] min-h-[38px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  </div>
                </div>
              )}

              {/* TAB 3: GAMES & ORDER MANAGER */}
              {tab === 'games' && (
                <div className="space-y-5">
                  <SectionAiBar
                    channel="data_secrets"
                    lang={lang}
                    compact
                    platformSummary={sectionPlatformSummary}
                    games={exploreGames}
                    targetGameId={aiTargetGameId}
                    onDataMutated={onLocalCatalogChange}
                    quickActionLabel={isAr ? 'جلب أسرار ومعلومات' : 'Fetch Secrets Info'}
                    quickActionBusy={aiBusy}
                    onQuickAction={() => handleMapsScanSecrets(aiTargetGameId)}
                    promptPlaceholder={
                      isAr
                        ? 'اكتب مثلاً: جلب بيانات معلومات أماكن سرية للعبة...'
                        : 'e.g. Fetch secret locations info for a game...'
                    }
                    onNotice={setNotice}
                  />
                  {/* 1-Click Gemini Game Portal Generator */}
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-500/5 p-4 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                    <div className="flex-1 space-y-1">
                      <label className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {isAr
                            ? 'توليد بوابة لعبة جديدة تلقائياً بـ Gemini (خريطة + أسرار + إعدادات)'
                            : '1-Click Gemini Game Portal Generator (Map + Secrets + Settings)'}
                        </span>
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={aiGameTitleInput}
                        onChange={(e) => setAiGameTitleInput(e.target.value)}
                        placeholder={isAr ? 'اكتب اسم أي لعبة مثل: Cyberpunk 2077 أو GTA San Andreas' : 'Enter any game title e.g. Cyberpunk 2077 or GTA IV'}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={aiBusy || !aiGameTitleInput.trim()}
                      onClick={() => void handleGenerateGamePortalWithAi()}
                      className="min-h-[42px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {aiBusy
                          ? isAr
                            ? 'جارٍ الإنشاء...'
                            : 'Generating...'
                          : isAr
                          ? 'توليد وإضافة فورية'
                          : 'Generate & Add Game'}
                      </span>
                    </button>
                  </div>

                  <AiMapArchitectPanel
                    lang={lang}
                    games={exploreGames}
                    geminiApiKey={geminiKeyInput}
                    defaultGameId={mapTargetGameId}
                    onNotice={setNotice}
                    onApplyVerifiedMap={({ gameId, sourceType, sourceUrl, coordWidth: cw, coordHeight: ch }) => {
                      setMapTargetGameId(gameId);
                      setMapMode('external');
                      setExternalKind(sourceType === 'xyz_tiles' || sourceType === 'iframe_embed' || sourceType === 'maplibre_vector' ? sourceType : 'image_url');
                      setExternalUrl(sourceUrl);
                      if (cw) setCoordW(cw);
                      if (ch) setCoordH(ch);
                      setMapName(`${gameId.toUpperCase()} AI Architect Map`);
                      setMapNameAr(`خريطة ${gameId} المعتمدة بالذكاء الاصطناعي`);
                      setNotice({
                        type: 'ok',
                        text: isAr
                          ? 'تم استيراد الرابط المفحوص إلى محرر الخرائط بالأسفل — اضغط حفظ لتفعيله فوراً.'
                          : 'Verified map loaded into editor below — click Save to activate.',
                      });
                    }}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <form
                      onSubmit={handleSaveGameSubmit}
                      className="lg:col-span-6 space-y-4 bg-slate-900/50 border border-white/10 rounded-2xl p-4"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">
                          {editingGameId
                            ? isAr
                              ? 'تعديل اللعبة'
                              : 'Edit Custom Game'
                            : isAr
                            ? 'إضافة لعبة جديدة'
                            : 'Add New Game'}
                        </h3>
                        {editingGameId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGameId(undefined);
                              setGameName('');
                              setGameNameAr('');
                              setGameBadge('');
                              setGameDesc('');
                              setGameThemePreset('auto');
                              setGameGenre('open_world');
                              setGameReleaseYear('');
                            }}
                            className="text-xs text-slate-400 hover:text-white cursor-pointer"
                          >
                            {isAr ? 'إلغاء التعديل' : 'Cancel Edit'}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'اسم اللعبة (English)' : 'Game Name (EN)'}
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={gameName}
                            onChange={(e) => setGameName(e.target.value)}
                            placeholder="Red Dead Redemption 2"
                            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'اسم اللعبة (العربية)' : 'Game Name (AR)'}
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={gameNameAr}
                            onChange={(e) => setGameNameAr(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'تصنيف اللعبة' : 'Game Genre'}
                          </label>
                          <select
                            value={gameGenre}
                            onChange={(e) => setGameGenre(e.target.value as GameGenreCategory)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                          >
                            <option value="open_world">{isAr ? 'عالم مفتوح' : 'Open World'}</option>
                            <option value="action_rpg">{isAr ? 'أكشن RPG' : 'Action RPG'}</option>
                            <option value="survival_classic">{isAr ? 'بقاء وكلاسيكيات' : 'Survival & Classic'}</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'سنة الإصدار (اختياري)' : 'Release Year (Optional)'}
                          </label>
                          <input
                            type="number"
                            min={1995}
                            max={2035}
                            value={gameReleaseYear}
                            onChange={(e) => setGameReleaseYear(e.target.value)}
                            placeholder="2025"
                            dir="ltr"
                            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-sm font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'اختصار / شارة جانبية' : 'Short Tag'}
                          </label>
                          <input
                            type="text"
                            maxLength={24}
                            value={gameBadge}
                            onChange={(e) => setGameBadge(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'اللون المميز' : 'Accent Color'}
                          </label>
                          <div className="flex items-center gap-2 min-h-[44px]">
                            {ACCENT_SWATCHES.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setGameAccent(hex)}
                                className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                                  gameAccent === hex ? 'border-white scale-110' : 'border-transparent'
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'وصف مختصر' : 'Description'}
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={gameDesc}
                          onChange={(e) => setGameDesc(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-base sm:text-sm"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'قالب الهوية البصرية للعبة' : 'Game Visual Theme Preset'}
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {GAME_THEME_PRESET_OPTIONS.map((opt) => {
                            const selected = gameThemePreset === opt.id;
                            const preview = resolveGameTheme({
                              id: 'preview',
                              mode: 'community_explore',
                              accentColor: gameAccent,
                              themePreset: opt.id,
                            });
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setGameThemePreset(opt.id)}
                                style={{
                                  borderRadius: preview.radiusControl,
                                  borderColor: selected ? preview.accent : 'rgba(255,255,255,0.1)',
                                }}
                                className={`min-h-[40px] px-3 py-1.5 border text-start text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                  selected ? 'bg-slate-900 text-white' : 'bg-slate-950/75 text-slate-300 hover:bg-slate-900'
                                }`}
                              >
                                <span className="truncate">{isAr ? opt.labelAr : opt.labelEn}</span>
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: preview.accent }}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[44px] rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {editingGameId
                            ? isAr
                              ? 'تحديث اللعبة'
                              : 'Update Game'
                            : isAr
                            ? 'إضافة اللعبة سحابياً'
                            : 'Create Cloud Game'}
                        </span>
                      </button>
                    </form>

                  <div className="lg:col-span-6 space-y-2.5">
                    <h3 className="text-sm font-bold text-white">
                      {isAr ? 'ترتيب الألعاب في المنصة' : 'Platform Game Order'}
                    </h3>
                    {games.map((g, idx) => {
                      const isLocalGame = g.authorUid === 'local';
                      const canManage = !g.isBuiltIn;
                      return (
                        <div
                          key={g.id}
                          className="rounded-2xl border border-white/10 bg-slate-900/55 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-2.5 h-8 rounded-full shrink-0"
                              style={{ backgroundColor: g.accentColor || '#38bdf8' }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold text-white truncate">
                                {isAr ? g.nameAr : g.name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {g.isBuiltIn ? (isAr ? 'أساسية' : 'Built-in') : isLocalGame ? (isAr ? 'محلية' : 'Local') : isAr ? 'مخصصة' : 'Custom'} · #{idx + 1}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMoveGame(idx, -1)}
                              aria-label="Move up"
                              className="min-w-[38px] min-h-[38px] rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === games.length - 1}
                              onClick={() => void handleMoveGame(idx, 1)}
                              aria-label="Move down"
                              className="min-w-[38px] min-h-[38px] rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingGameId(g.id);
                                    setGameName(g.name);
                                    setGameNameAr(g.nameAr);
                                    setGameBadge(g.badgeText);
                                    setGameDesc(g.description || '');
                                    setGameAccent(g.accentColor || '#fbbf24');
                                    setGameThemePreset(g.themePreset || 'auto');
                                    setGameGenre(g.genre || 'open_world');
                                    setGameReleaseYear(g.releaseYear ? String(g.releaseYear) : '');
                                  }}
                                  aria-label="Edit game"
                                  className="min-w-[38px] min-h-[38px] rounded-lg bg-white/5 hover:bg-white/15 text-sky-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteGame(g.id, isLocalGame)}
                                  aria-label="Delete game"
                                  className="min-w-[38px] min-h-[38px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  </div>
                </div>
              )}

              {/* TAB 4: MULTI-SLOT AD & ADSENSE MANAGER */}
              {tab === 'ads' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={(e) => void handleSaveAdSlotSubmit(e)}
                    className="lg:col-span-7 rounded-2xl bg-slate-900/55 border border-white/10 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          {editingAdId
                            ? isAr
                              ? 'تعديل الإعلان المحدد'
                              : 'Edit Ad Slot'
                            : isAr
                            ? 'إضافة مساحة إعلانية جديدة'
                            : 'Create New Ad Slot'}
                        </h3>
                        <p className="text-xs text-slate-400">
                          {isAr
                            ? 'تظهر الإعلانات بشكل أنيق خارج مساحة الخريطة ولا تغطيها أبداً.'
                            : 'Ads render cleanly outside the map canvas across Landing, Top/Bottom strips, or Hub.'}
                        </p>
                      </div>
                      {editingAdId && (
                        <button
                          type="button"
                          onClick={resetAdDraftForm}
                          className="text-xs text-slate-400 hover:text-white cursor-pointer"
                        >
                          {isAr ? 'إلغاء التعديل' : 'Cancel Edit'}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                          {isAr ? 'نوع الإعلان' : 'Ad Format'}
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {(['banner', 'adsense'] as AdBannerMode[]).map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setDraftAdForm((p) => ({ ...p, mode }))}
                              className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                                draftAdForm.mode === mode
                                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                                  : 'bg-slate-950 text-slate-300 border-white/10'
                              }`}
                            >
                              {mode === 'banner'
                                ? isAr
                                  ? 'بانر صورة + رابط'
                                  : 'Custom Banner'
                                : 'Google AdSense'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                          {isAr ? 'مكان العرض' : 'Placement'}
                        </label>
                        <select
                          value={draftAdForm.placement}
                          onChange={(e) =>
                            setDraftAdForm((p) => ({
                              ...p,
                              placement: e.target.value as AdBannerPlacement,
                            }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                        >
                          <option value="landing">
                            {isAr ? 'واجهة البداية (Landing Page)' : 'Landing Page Banner'}
                          </option>
                          <option value="bottom_strip">
                            {isAr ? 'شريط سفلي نحيف (قابل للإغلاق)' : 'Slim Bottom Strip'}
                          </option>
                          <option value="top_strip">
                            {isAr ? 'شريط علوي تحت الرأس' : 'Top Strip Below Header'}
                          </option>
                          <option value="game_hub">
                            {isAr ? 'داخل قائمة مركز الألعاب' : 'Inside Game Hub Modal'}
                          </option>
                        </select>
                      </div>
                    </div>

                    {draftAdForm.mode === 'banner' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'نص / عنوان الإعلان' : 'Banner Title'}
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={draftAdForm.title}
                            onChange={(e) =>
                              setDraftAdForm((p) => ({ ...p, title: e.target.value }))
                            }
                            placeholder={isAr ? 'عرض خاص أو رعاية...' : 'Sponsored offer...'}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'رابط صورة البانر' : 'Banner Image URL'}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={draftAdForm.imageUrl}
                            onChange={(e) =>
                              setDraftAdForm((p) => ({ ...p, imageUrl: e.target.value }))
                            }
                            placeholder="https://... or ./assets/..."
                            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr ? 'الرابط عند النقر' : 'Target Link URL'}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={draftAdForm.linkUrl}
                            onChange={(e) =>
                              setDraftAdForm((p) => ({ ...p, linkUrl: e.target.value }))
                            }
                            placeholder="https://..."
                            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-300 block mb-1">
                            {isAr
                              ? 'لصق كود AdSense لاستخراج المعرّفات بأمان'
                              : 'Paste AdSense Snippet to Extract IDs Safely'}
                          </label>
                          <div className="flex gap-2">
                            <textarea
                              rows={2}
                              dir="ltr"
                              value={adSenseSnippet}
                              onChange={(e) => setAdSenseSnippet(e.target.value)}
                              placeholder='<ins class="adsbygoogle" data-ad-client="ca-pub-..." data-ad-slot="1234567890"></ins>'
                              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono resize-none"
                            />
                            <button
                              type="button"
                              onClick={handleParseAdSenseSnippet}
                              className="px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 shrink-0 cursor-pointer"
                            >
                              {isAr ? 'استخراج' : 'Parse'}
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-slate-300 block mb-1">
                              Publisher ID (`ca-pub-...`)
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              value={draftAdForm.adClient}
                              onChange={(e) =>
                                setDraftAdForm((p) => ({ ...p, adClient: e.target.value.trim() }))
                              }
                              placeholder="ca-pub-0000000000000000"
                              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-slate-300 block mb-1">
                              Ad Slot ID
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              value={draftAdForm.adSlot}
                              onChange={(e) =>
                                setDraftAdForm((p) => ({ ...p, adSlot: e.target.value.trim() }))
                              }
                              placeholder="1234567890"
                              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Live Ad Preview */}
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[11px] font-semibold text-slate-400 block">
                        {isAr ? 'معاينة الإعلان:' : 'Live Preview:'}
                      </span>
                      <div className="rounded-xl overflow-hidden border border-white/10 bg-slate-950">
                        <AdBannerBar
                          ads={[{ ...draftAdForm, enabled: true }]}
                          variant={draftAdForm.placement}
                          lang={lang}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {busy
                          ? isAr
                            ? 'جارٍ الحفظ...'
                            : 'Saving...'
                          : editingAdId
                          ? isAr
                            ? 'تحديث الإعلان ونشره'
                            : 'Update & Publish Ad'
                          : isAr
                          ? 'إضافة الإعلان وتفعيله'
                          : 'Add & Publish Ad Slot'}
                      </span>
                    </button>
                  </form>

                  {/* Configured Ad Slots List */}
                  <div className="lg:col-span-5 space-y-3">
                    <h3 className="text-sm font-bold text-white">
                      {isAr ? `الإعلانات النشطة والمجدولة (${draftAdSlots.length})` : `Configured Ad Slots (${draftAdSlots.length})`}
                    </h3>
                    {draftAdSlots.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-5 text-xs text-slate-400 text-center">
                        {isAr ? 'لا توجد إعلانات مضافة بعد.' : 'No ad slots created yet.'}
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pe-1">
                        {draftAdSlots.map((slot) => (
                          <div
                            key={slot.id}
                            className="rounded-2xl border border-white/10 bg-slate-900/65 p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-bold text-white truncate">
                                  {slot.title || (slot.mode === 'adsense' ? `AdSense ${slot.adSlot}` : isAr ? 'بانر إعلاني' : 'Banner Ad')}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono">
                                  {slot.placement} · {slot.mode}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleToggleAdEnabled(slot.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                  slot.enabled
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {slot.enabled ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'متوقف' : 'Off'}
                              </button>
                            </div>
                            <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-white/5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAdId(slot.id);
                                  setDraftAdForm(slot);
                                }}
                                className="min-h-[34px] px-3 rounded-lg bg-white/5 hover:bg-white/15 text-sky-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{isAr ? 'تعديل' : 'Edit'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAdSlot(slot.id)}
                                className="min-h-[34px] px-3 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{isAr ? 'حذف' : 'Delete'}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: GEMINI AI ASSISTANT & GAME NEWS/EVENTS */}
              {tab === 'ai_news' && (
                <div className="space-y-6">
                  <Autonomous247AgentView
                    lang={lang}
                    autopilotCfg={autopilotCfg}
                    autopilotBusy={autopilotBusy}
                    onToggleAutopilotSetting={handleToggleAutopilotSetting}
                    onRunFullAiAutopilot={handleRunFullAiAutopilot}
                    onNotice={setNotice}
                    onCatalogUpdated={() => onLocalCatalogChange?.()}
                  />
                  {/* Direct Quick-Link to Specialist AI Sections & Per-Section Keys */}
                  <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                        <KeyRound className="w-4 h-4 shrink-0" />
                        <span>
                          {isAr
                            ? 'الأقسام الاختصاصية الخمسة ومفاتيح كل قسم وجدول بلاغات المشرف'
                            : '5 Specialist AI Sections, Per-Section Keys & Supervisor Reports'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">
                        {isAr
                          ? 'تم نقل جميع بطاقات الأقسام الخمسة وخانات مفاتيحها مباشرة إلى تبويب «الأقسام والمفاتيح» لسهولة الوصول.'
                          : 'All 5 specialist AI section cards and key inputs live directly in the "AI Sections & Keys" tab.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('agents');
                        setNotice(null);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>{isAr ? 'فتح الأقسام والمفاتيح الآن' : 'Open AI Sections & Keys'}</span>
                    </button>
                  </div>

                  {/* Owner Gemini Key Vault */}
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-amber-300">
                        <KeyRound className="w-4 h-4 shrink-0" />
                        <h3 className="text-sm font-bold text-white">
                          {isAr ? 'مفتاح Google Gemini API (متصفح المالك فقط)' : 'Google Gemini API Key (Owner Browser Only)'}
                        </h3>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-300">
                        {isAr ? 'لا يُخزّن في الكود ولا يظهر للزوار' : 'Never committed to source or exposed publicly'}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showGeminiKey ? 'text' : 'password'}
                          dir="ltr"
                          value={geminiKeyInput}
                          onChange={(e) => setGeminiKeyInput(e.target.value)}
                          placeholder="AIzaSy..."
                          className="w-full min-h-[42px] ps-3 pe-10 rounded-xl bg-slate-950 border border-white/15 text-white text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGeminiKey((v) => !v)}
                          aria-label={showGeminiKey ? 'Hide key' : 'Show key'}
                          className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleSaveGeminiKey}
                        className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isAr ? 'حفظ المفتاح محلياً' : 'Save Key Locally'}
                      </button>
                    </div>
                  </div>

                  {/* AI Full Autopilot Director Control Center (6-Hour Schedule + Immediate GitHub Push) */}
                  <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/5 p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            {isAr
                              ? 'التشغيل التلقائي الكامل (كل 6 ساعات + رفع فوري لـ GitHub)'
                              : 'Full AI Autopilot Center (Every 6 Hours + Instant GitHub Push)'}
                          </h3>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {(() => {
                              const sched = getAutopilotScheduleInfo();
                              const lastTxt = sched.lastSweepMs
                                ? new Date(sched.lastSweepMs).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : isAr
                                ? 'لم يُشغّل بعد'
                                : 'Not run yet';
                              return isAr
                                ? `يجلب الأماكن السرية والأخبار المختصرة ويفحص بلاغات المشرف ويرد على الأسئلة ويرفع لـ GitHub · آخر تشغيل: ${lastTxt}`
                                : `Curates secrets & brief news, resolves supervisor issues, auto-replies Q&A, and pushes to GitHub · Last run: ${lastTxt}`;
                            })()}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={autopilotBusy}
                        onClick={() => void handleRunFullAiAutopilot()}
                        data-testid="run-full-autopilot-btn"
                        className="min-h-[38px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${autopilotBusy ? 'animate-spin' : ''}`} />
                        <span>
                          {autopilotBusy
                            ? isAr
                              ? 'جارٍ التحديث بالذكاء الاصطناعي...'
                              : 'Refreshing with AI...'
                            : isAr
                            ? 'تحديث الآن بالذكاء الاصطناعي'
                            : 'Refresh Now with AI'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {(
                        [
                          ['enabled', isAr ? 'تفعيل الجدول التلقائي كل 6 ساعات' : 'Enable 6-Hour Auto-Pilot'],
                          ['autoReplyQa', isAr ? 'رد تلقائي على أسئلة اللاعبين' : 'Auto-Reply Player Questions'],
                          ['autoHealMapIssues', isAr ? 'حل مشاكل الخرائط والمصادر تلقائياً' : 'Auto-Heal Map & Feed Failures'],
                          ['autoVerifyMarkers', isAr ? 'تدقيق وترجمة علامات اللاعبين تلقائياً' : 'Auto-Verify & Translate Markers'],
                          ['autoRefreshNews', isAr ? 'تحديث موجز الأخبار تلقائياً' : 'Auto-Refresh Brief Headlines'],
                          ['autoSyncRepairsToGitHub', isAr ? 'رفع التحديثات تلقائياً إلى GitHub' : 'Auto-Push Updates to GitHub'],
                        ] as const
                      ).map(([field, labelText]) => (
                        <label
                          key={field}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950/75 border border-white/10 text-xs text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={autopilotCfg[field]}
                            onChange={(e) => handleToggleAutopilotSetting({ [field]: e.target.checked })}
                            className="rounded accent-emerald-400"
                          />
                          <span>{labelText}</span>
                        </label>
                      ))}
                    </div>

                    {autopilotLog.length > 0 && (
                      <div className="rounded-xl bg-slate-950/85 border border-white/10 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-300">
                            {isAr
                              ? `سجل القرارات التلقائية (${autopilotLog.length})`
                              : `AI Director Autonomous Log (${autopilotLog.length})`}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearAiAutopilotLog();
                              setAutopilotLog([]);
                            }}
                            className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                          >
                            {isAr ? 'مسح السجل' : 'Clear'}
                          </button>
                        </div>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pe-1">
                          {autopilotLog.slice(0, 12).map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between gap-2 text-[11px] border-t border-white/5 pt-1.5"
                            >
                              <span
                                className={
                                  entry.resolvedAutomatically ? 'text-emerald-300' : 'text-amber-300'
                                }
                              >
                                {isAr ? entry.summaryAr : entry.summaryEn}
                              </span>
                              <span className="text-slate-500 font-mono tabular-nums shrink-0">
                                {new Date(entry.timestampMs).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* News Generator & Q&A Moderation */}

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* AI News Generator + Manual News Form */}
                    <div className="lg:col-span-6 space-y-5">
                      <SectionAiBar
                        channel="news_publish"
                        lang={lang}
                        compact
                        platformSummary={sectionPlatformSummary}
                        quickActionLabel={isAr ? 'تحديث 6 عناوين' : 'Refresh 6 Headlines'}
                        quickActionBusy={aiBusy}
                        onQuickAction={handleGenerateBriefHeadlines}
                        promptPlaceholder={
                          isAr
                            ? 'اطلب صياغة عناوين مختصرة للأخبار أو الأحداث...'
                            : 'Ask News AI to draft concise 1-line headlines...'
                        }
                        onNotice={setNotice}
                      />

                      <div className="rounded-2xl border border-white/10 bg-slate-900/55 p-4 space-y-3">
                        <div className="flex items-center gap-2 text-white">
                          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                          <h3 className="text-sm font-bold">
                            {isAr ? 'توليد أخبار وأحداث بـ 5 لغات عبر الذكاء الاصطناعي' : 'AI 5-Language News & Events Generator'}
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-slate-300 block mb-1">
                              {isAr ? 'اللعبة' : 'Target Game'}
                            </label>
                            <select
                              value={aiTargetGameId}
                              onChange={(e) => {
                                const gid = e.target.value;
                                setAiTargetGameId(gid);
                                const gObj = exploreGames.find((g) => g.id === gid);
                                if (gObj?.maps?.[0]?.mapId) {
                                  setAiMapTargetId(gObj.maps[0].mapId);
                                }
                              }}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                            >
                              {games.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {isAr ? g.nameAr : g.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-slate-300 block mb-1">
                              {isAr ? 'تركيز الخبر أو الحدث' : 'Topic / Event Focus'}
                            </label>
                            <input
                              type="text"
                              value={aiNewsPrompt}
                              onChange={(e) => setAiNewsPrompt(e.target.value)}
                              placeholder={isAr ? 'مثال: مواقع الكنوز الجديدة وتحديث الخريطة' : 'e.g., Weekend treasure hunt & new secrets'}
                              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={aiBusy}
                            onClick={() => void handleGenerateAiNews()}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            <Sparkles className="w-4 h-4 shrink-0" />
                            <span>
                              {aiBusy
                                ? isAr
                                  ? 'جارٍ التوليد والترجمة...'
                                  : 'Generating 5-lang news...'
                                : isAr
                                ? 'توليد ونشر أخبار AI'
                                : 'Generate & Publish AI News'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={aiBusy}
                            onClick={() => void handleGenerateBriefHeadlines()}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 font-bold text-xs flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            <Newspaper className="w-4 h-4 shrink-0" />
                            <span>
                              {isAr ? 'تحديث 6 عناوين شريط الأخبار' : 'Generate 6 Brief Headlines'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Manual News Form */}
                      <form
                        onSubmit={(e) => void handleAddManualNews(e)}
                        className="rounded-2xl border border-white/10 bg-slate-900/55 p-4 space-y-3"
                      >
                        <div className="flex items-center gap-2 text-white">
                          <Newspaper className="w-4 h-4 text-sky-400 shrink-0" />
                          <h3 className="text-sm font-bold">
                            {isAr ? 'إضافة خبر أو حدث يدوياً' : 'Publish Manual News / Event'}
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <select
                            value={manualNewsGameId}
                            onChange={(e) => setManualNewsGameId(e.target.value)}
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          >
                            {games.map((g) => (
                              <option key={g.id} value={g.id}>
                                {isAr ? g.nameAr : g.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={manualNewsCategory}
                            onChange={(e) => setManualNewsCategory(e.target.value as NewsCategory)}
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          >
                            {(['update', 'event', 'promo', 'secret', 'guide'] as NewsCategory[]).map((c) => (
                              <option key={c} value={c}>
                                {getNewsCategoryLabel(c, lang)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={manualNewsTitleAr}
                            onChange={(e) => setManualNewsTitleAr(e.target.value)}
                            placeholder={isAr ? 'العنوان بالعربية' : 'Title (Arabic)'}
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={manualNewsTitleEn}
                            onChange={(e) => setManualNewsTitleEn(e.target.value)}
                            placeholder="Title (English)"
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <textarea
                            rows={2}
                            value={manualNewsSummaryAr}
                            onChange={(e) => setManualNewsSummaryAr(e.target.value)}
                            placeholder={isAr ? 'ملخص الخبر بالعربية' : 'Summary (Arabic)'}
                            className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs resize-none"
                          />
                          <textarea
                            rows={2}
                            dir="ltr"
                            value={manualNewsSummaryEn}
                            onChange={(e) => setManualNewsSummaryEn(e.target.value)}
                            placeholder="Summary (English)"
                            className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs resize-none"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            dir="ltr"
                            value={manualNewsImageUrl}
                            onChange={(e) => setManualNewsImageUrl(e.target.value)}
                            placeholder="Image URL (optional)"
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={manualNewsLinkUrl}
                            onChange={(e) => setManualNewsLinkUrl(e.target.value)}
                            placeholder="External link https://... (optional)"
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-1">
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={manualNewsPinned}
                              onChange={(e) => setManualNewsPinned(e.target.checked)}
                              className="rounded"
                            />
                            <span>{isAr ? 'تثبيت في المقدمة' : 'Pin to top'}</span>
                          </label>
                          <button
                            type="submit"
                            disabled={aiBusy}
                            className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5 shrink-0" />
                            <span>{isAr ? 'نشر الخبر' : 'Publish News'}</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* AI Marker & Backup Source Suggestions + Published News List */}
                    <div className="lg:col-span-6 space-y-5">
                      <div className="rounded-2xl border border-white/10 bg-slate-900/55 p-4 space-y-3">
                        <h3 className="text-sm font-bold text-white">
                          {isAr ? 'مساعد Gemini لاقتراح العلامات والمصادر البديلة' : 'AI Marker & Backup Source Suggester'}
                        </h3>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <select
                            value={aiTargetGameId}
                            onChange={(e) => {
                              const gid = e.target.value;
                              setAiTargetGameId(gid);
                              const gObj = exploreGames.find((g) => g.id === gid);
                              setAiMapTargetId(gObj?.maps?.[0]?.mapId || '');
                            }}
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          >
                            {exploreGames.map((g) => (
                              <option key={g.id} value={g.id}>
                                {isAr ? g.nameAr : g.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={aiMapTargetId}
                            onChange={(e) => setAiMapTargetId(e.target.value)}
                            className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          >
                            {(exploreGames.find((g) => g.id === aiTargetGameId)?.maps || []).map((m) => (
                              <option key={m.mapId} value={m.mapId}>
                                {isAr ? m.nameAr : m.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={aiMarkerPrompt}
                            onChange={(e) => setAiMarkerPrompt(e.target.value)}
                            placeholder={isAr ? 'مثال: اقترح 4 كنوز وأسرار مع إحداثيات...' : 'e.g., Suggest 4 hidden secrets & access guides...'}
                            className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          />
                          <button
                            type="button"
                            disabled={aiBusy}
                            onClick={() => void handleSuggestMarkersWithAi()}
                            className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                          >
                            {isAr ? 'اقتراح' : 'Suggest'}
                          </button>
                        </div>

                        {aiSuggestion && (
                          <div className="rounded-xl bg-slate-950/90 border border-sky-400/30 p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-sky-300">
                                {isAr
                                  ? `تم تجهيز ${aiSuggestion.suggestedMarkers?.length || 0} علامة`
                                  : `Prepared ${aiSuggestion.suggestedMarkers?.length || 0} markers`}
                              </span>
                              <button
                                type="button"
                                disabled={aiBusy || !(aiSuggestion.suggestedMarkers?.length)}
                                onClick={() => void handleImportAiSuggestedMarkers()}
                                className="min-h-[34px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer"
                              >
                                {isAr ? 'اعتماد وإضافة للخريطة' : 'Approve & Import'}
                              </button>
                            </div>
                            <div className="space-y-1.5 max-h-40 overflow-y-auto">
                              {(aiSuggestion.suggestedMarkers || []).map((sm, idx) => (
                                <div key={`${sm.title}_${idx}`} className="text-[11px] text-slate-300 border-t border-white/5 pt-1.5">
                                  <span className="font-bold text-white">{sm.title}</span>
                                  <span className="text-slate-400 font-mono"> ({sm.x}, {sm.z}) · {sm.category}</span>
                                  {sm.description && <p className="text-slate-400">{sm.description}</p>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Active News Feed List */}
                      <div className="rounded-2xl border border-white/10 bg-slate-900/55 p-4 space-y-3">
                        <h3 className="text-sm font-bold text-white">
                          {isAr ? `الأخبار المنشورة (${newsItems.length})` : `Published News (${newsItems.length})`}
                        </h3>
                        {newsItems.length === 0 ? (
                          <p className="text-xs text-slate-400">{isAr ? 'لا توجد أخبار حالياً.' : 'No news items yet.'}</p>
                        ) : (
                          <div className="space-y-2 max-h-[260px] overflow-y-auto pe-1">
                            {newsItems.map((n) => (
                              <div
                                key={n.id}
                                className="rounded-xl bg-slate-950/80 border border-white/10 p-3 flex items-start justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white truncate">
                                    {pickLocalizedText(n.title, lang, n.title.en)}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {n.gameId} · {getNewsCategoryLabel(n.category, lang)} · {formatNewsDate(n.publishedAt, lang)}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={aiBusy}
                                  onClick={() => void handleDeleteNewsItem(n.id)}
                                  aria-label={isAr ? 'حذف الخبر' : 'Delete news'}
                                  className="min-w-[34px] min-h-[34px] rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Community Q&A AI Answer Generator */}
                      <div className="rounded-2xl border border-sky-400/20 bg-sky-500/5 p-4 space-y-3">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-4 h-4 text-sky-300 shrink-0" />
                          <h3 className="text-sm font-bold text-white">
                            {isAr ? `إجابات الاستفسارات بالذكاء الاصطناعي (${questions.length})` : `Q&A AI Answer Generator (${questions.length})`}
                          </h3>
                        </div>
                        <SectionAiBar
                          channel="auto_coding"
                          lang={lang}
                          compact
                          platformSummary={sectionPlatformSummary}
                          promptPlaceholder={
                            isAr
                              ? 'وجّه وكيل الردود والبرمجة لصياغة ردود أو أوامر خاصة بالأسئلة...'
                              : 'Instruct Auto-Coding & Q&A AI directly...'
                          }
                          onNotice={setNotice}
                        />
                        {questions.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            {isAr
                              ? 'لا توجد استفسارات نشطة في اللعبة المحددة حالياً.'
                              : 'No player questions in the currently active game portal yet.'}
                          </p>
                        ) : (
                          <div className="space-y-2 max-h-[240px] overflow-y-auto pe-1">
                            {questions.slice(0, 10).map((q) => (
                              <div
                                key={q.id}
                                className="rounded-xl bg-slate-950/80 border border-white/10 p-3 space-y-2"
                              >
                                <div className="text-xs font-semibold text-white">
                                  {q.question}
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] text-slate-400">
                                    {q.authorName} · {q.answers.length} {isAr ? 'إجابات' : 'answers'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={qaAiBusyId === q.id || aiBusy}
                                    onClick={() => void handleAiAnswerQuestion(q)}
                                    className="min-h-[32px] px-3 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/35 text-sky-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <Sparkles className="w-3 h-3" />
                                    <span>
                                      {qaAiBusyId === q.id
                                        ? isAr
                                          ? 'جارٍ التوليد...'
                                          : 'Drafting...'
                                        : isAr
                                        ? 'توليد ونشر إجابة AI'
                                        : 'Draft & Publish AI Answer'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 6: GITHUB AUTO-SYNC, STATIC EXPORT, COPY CODE & CSV/JSON IMPORT */}
              {tab === 'backup' && (
                <div className="space-y-5">
                  {/* Live GitHub REST API Sync Panel */}
                  <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/5 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Github className="w-5 h-5 text-emerald-300 shrink-0" />
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            {isAr ? 'المزامنة والرفع التلقائي إلى GitHub Pages' : 'Live GitHub Auto-Sync & Publish'}
                          </h3>
                          <p className="text-[11px] text-slate-400">
                            {isAr
                              ? 'يُحفظ الرمز (PAT) في متصفحك فقط ويرفع تحديثات games.json و news.json والخريطة النشطة بضغطة واحدة أو تلقائياً عند الحفظ.'
                              : 'Your PAT stays strictly in your browser localStorage and pushes games.json, news.json & active map JSON atomically.'}
                          </p>
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs font-bold text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={githubCfg.autoSyncOnSave}
                          onChange={(e) => {
                            const nextCfg = { ...githubCfg, autoSyncOnSave: e.target.checked };
                            setGithubCfg(nextCfg);
                            saveOwnerGitHubConfig(nextCfg);
                          }}
                          className="rounded"
                        />
                        <span>{isAr ? 'مزامنة فورية تلقائية عند الحفظ' : 'Auto-sync immediately on save'}</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">Owner</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={githubCfg.owner}
                          onChange={(e) => setGithubCfg((p) => ({ ...p, owner: e.target.value }))}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">Repository</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={githubCfg.repo}
                          onChange={(e) => setGithubCfg((p) => ({ ...p, repo: e.target.value }))}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">Branch</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={githubCfg.branch}
                          onChange={(e) => setGithubCfg((p) => ({ ...p, branch: e.target.value }))}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400 block mb-1">GitHub PAT (Browser Vault)</label>
                        <div className="relative">
                          <input
                            type={showGitHubToken ? 'text' : 'password'}
                            dir="ltr"
                            value={githubTokenInput}
                            onChange={(e) => setGithubTokenInput(e.target.value)}
                            placeholder="ghp_..."
                            className="w-full min-h-[40px] ps-3 pe-9 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowGitHubToken((v) => !v)}
                            className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-white cursor-pointer"
                          >
                            {showGitHubToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        {githubTokenInput.trim() && (patCheck.wasNormalizedFromCaseTypo || !patCheck.valid) && (
                          <p className="mt-1 text-[10px] text-amber-300">
                            {patCheck.wasNormalizedFromCaseTypo
                              ? isAr
                                ? 'سيتم تصحيح البادئة (Ghp_ → ghp_) تلقائياً عند الحفظ.'
                                : 'Prefix typo (Ghp_ → ghp_) will auto-normalize on Save.'
                              : patCheck.error}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveGitHubVault}
                        className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        {isAr ? 'حفظ الإعدادات محلياً' : 'Save Settings Locally'}
                      </button>
                      <button
                        type="button"
                        disabled={githubSyncBusy}
                        onClick={() => void handleTestGitHubConnection()}
                        className="min-h-[40px] px-4 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        {isAr ? 'اختبار الاتصال' : 'Test Connection'}
                      </button>
                      <button
                        type="button"
                        disabled={githubSyncBusy}
                        onClick={() => void triggerGitHubPublish({ manual: true })}
                        className="min-h-[40px] px-5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${githubSyncBusy ? 'animate-spin' : ''}`} />
                        <span>{isAr ? 'نشر الكل إلى GitHub الآن' : 'Publish All to GitHub Now'}</span>
                      </button>
                      {(geminiKeyInput || githubTokenInput) && (
                        <button
                          type="button"
                          onClick={handleClearVaultSecrets}
                          className="min-h-[40px] px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          {isAr ? 'مسح المفاتيح من المتصفح' : 'Clear Browser Secrets'}
                        </button>
                      )}
                    </div>

                    {/* Detailed Last Push & Local Sync State Card */}
                    <div
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        syncHealth.state === 'synced'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : syncHealth.state === 'error'
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                          : syncHealth.state === 'pending'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                          : 'bg-slate-950/60 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-bold">
                          {syncHealth.state === 'synced' ? (
                            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                          ) : syncHealth.state === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-amber-300 shrink-0" />
                          )}
                          <span>
                            {syncHealth.state === 'synced'
                              ? isAr
                                ? 'حالة المستودع: متزامن بالكامل مع آخر التحديثات المحلية'
                                : 'Repository Status: Synced with latest local updates'
                              : syncHealth.state === 'error'
                              ? isAr
                                ? 'حالة المستودع: فشل آخر رفع إلى GitHub'
                                : 'Repository Status: Last push to GitHub failed'
                              : syncHealth.state === 'pending'
                              ? isAr
                                ? 'حالة المستودع: توجد تعديلات محلية لم تُرفع بعد'
                                : 'Repository Status: Unpushed local changes pending'
                              : isAr
                              ? 'حالة المستودع: بانتظار أول عملية رفع'
                              : 'Repository Status: Waiting for first push'}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono opacity-85" dir="ltr">
                          {githubCfg.owner}/{githubCfg.repo} @ {githubCfg.branch}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] opacity-90">
                        {syncStatusRecord?.timestampMs ? (
                          <span>
                            {isAr ? 'آخر محاولة رفع:' : 'Last push:'}{' '}
                            <strong className="font-mono" dir="ltr">
                              {formatSyncDateTime(syncStatusRecord.timestampMs)}
                            </strong>{' '}
                            (
                            {syncStatusRecord.triggerMode === 'auto'
                              ? isAr
                                ? 'تلقائي'
                                : 'Automatic'
                              : isAr
                              ? 'يدوي'
                              : 'Manual'}
                            )
                          </span>
                        ) : (
                          <span>
                            {isAr ? 'لم يتم تسجيل أي عملية رفع بعد.' : 'No GitHub push recorded yet.'}
                          </span>
                        )}

                        {lastMutationMs > 0 && (
                          <span>
                            {isAr ? 'آخر تعديل محلي:' : 'Last local edit:'}{' '}
                            <strong className="font-mono" dir="ltr">
                              {formatSyncDateTime(lastMutationMs)}
                            </strong>
                          </span>
                        )}

                        {syncStatusRecord?.status === 'success' && syncStatusRecord.commitUrl && (
                          <a
                            href={syncStatusRecord.commitUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-mono text-emerald-300"
                            dir="ltr"
                          >
                            Commit {syncStatusRecord.commitSha?.slice(0, 7)} (
                            {syncStatusRecord.filesCount ?? 0} files)
                          </a>
                        )}

                        {lastSyncResult?.ok &&
                          lastSyncResult.commitUrl &&
                          lastSyncResult.commitUrl !== syncStatusRecord?.commitUrl && (
                            <a
                              href={lastSyncResult.commitUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline font-mono text-emerald-300"
                              dir="ltr"
                            >
                              Commit {lastSyncResult.commitSha?.slice(0, 7)} (
                              {lastSyncResult.filesCount} files)
                            </a>
                          )}
                      </div>

                      {syncStatusRecord?.status === 'error' && syncStatusRecord.error && (
                        <p className="text-[11px] text-rose-300 font-mono">
                          {syncStatusRecord.error}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Free Vercel Hosting & Google Search Console Indexing Guide */}
                  {(() => {
                    const effectiveSiteBase = resolveEffectiveSiteUrl({
                      customUrl: seoSiteUrlInput,
                      githubCfg,
                    });
                    const sitemapFullUrl = `${effectiveSiteBase}/sitemap.xml`;
                    const robotsFullUrl = `${effectiveSiteBase}/robots.txt`;
                    const indexedUrlCount = games.length * 2 + 3;
                    return (
                      <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/5 p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <Globe className="w-5 h-5 text-indigo-300 shrink-0" />
                            <div>
                              <h3 className="text-sm font-bold text-white">
                                {isAr
                                  ? 'النشر المجاني على Vercel وأرشفة Google Search Console'
                                  : 'Free Vercel Deployment & Google Search Console Indexing'}
                              </h3>
                              <p className="text-[11px] text-slate-400">
                                {isAr
                                  ? 'يتم توليد robots.txt و sitemap.xml تلقائياً عند كل بناء وعند كل رفع لبيانات الألعاب أو الأسرار أو الأخبار إلى GitHub ($0 مجاناً بالكامل).'
                                  : 'robots.txt & sitemap.xml regenerate automatically on every build and every GitHub game/secret/news push ($0 free tier).'}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 tabular-nums">
                            {indexedUrlCount} {isAr ? 'رابط في Sitemap' : 'Sitemap URLs'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                          <div className="lg:col-span-2 space-y-1">
                            <label className="text-[11px] text-slate-400 block">
                              {isAr ? 'رابط الدومين المنشور (Vercel / Custom Domain)' : 'Published Domain URL (Vercel / GitHub Pages)'}
                            </label>
                            <div className="flex flex-wrap sm:flex-nowrap gap-2">
                              <input
                                type="url"
                                dir="ltr"
                                value={seoSiteUrlInput}
                                onChange={(e) => setSeoSiteUrlInput(e.target.value)}
                                placeholder="https://your-project.vercel.app"
                                className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const saved = saveOwnerSeoSiteUrl(seoSiteUrlInput);
                                  const resolved = saved || resolveEffectiveSiteUrl({ githubCfg });
                                  setSeoSiteUrlInput(resolved);
                                  setNotice({
                                    type: 'ok',
                                    text: isAr
                                      ? `تم حفظ رابط الدومين لتوليد Sitemap: ${resolved}`
                                      : `Saved site URL for Sitemap generation: ${resolved}`,
                                  });
                                }}
                                className="min-h-[38px] px-3.5 rounded-xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                {isAr ? 'حفظ الدومين' : 'Save URL'}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-end gap-2">
                            <a
                              href="https://vercel.com/dashboard"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span>{isAr ? 'حالة النشر (Vercel)' : 'Vercel Status'}</span>
                            </a>
                            <a
                              href="https://search.google.com/search-console"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-h-[38px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Search className="w-3.5 h-3.5 shrink-0" />
                              <span>Search Console</span>
                            </a>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/75 border border-white/10 px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-[10px] text-slate-400">Sitemap XML</div>
                              <div className="font-mono text-sky-300 truncate" dir="ltr">
                                {sitemapFullUrl}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(sitemapFullUrl);
                                  setNotice({
                                    type: 'ok',
                                    text: isAr ? 'تم نسخ رابط sitemap.xml بنجاح.' : 'Copied sitemap.xml URL.',
                                  });
                                }}
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                                title={isAr ? 'نسخ' : 'Copy'}
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={sitemapFullUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg hover:bg-white/10 text-sky-300"
                                title={isAr ? 'فتح Sitemap' : 'Open Sitemap'}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/75 border border-white/10 px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-[10px] text-slate-400">Robots TXT</div>
                              <div className="font-mono text-emerald-300 truncate" dir="ltr">
                                {robotsFullUrl}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(robotsFullUrl);
                                  setNotice({
                                    type: 'ok',
                                    text: isAr ? 'تم نسخ رابط robots.txt بنجاح.' : 'Copied robots.txt URL.',
                                  });
                                }}
                                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                                title={isAr ? 'نسخ' : 'Copy'}
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <a
                                href={robotsFullUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-300"
                                title={isAr ? 'فتح Robots' : 'Open Robots'}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3.5 space-y-1.5 text-xs text-slate-300">
                          <div className="font-bold text-white">
                            {isAr ? 'الخطوات السريعة للفحص والأرشفة:' : 'Quick Verification & Indexing Steps:'}
                          </div>
                          <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                            <li>
                              {isAr
                                ? 'اربط المستودع على Vercel (خطة Hobby المجانية) بإعداد Build: npm run build و Output: dist — وسيتم النشر تلقائياً فور كل رفع من هذه اللوحة.'
                                : 'Connect the GitHub repo to Vercel (free Hobby plan) with Build: npm run build and Output: dist — every push triggers an instant build.'}
                            </li>
                            <li>
                              {isAr
                                ? 'انسخ رابط الدومين الفعلي من Vercel وضعه أعلاه واضغط «حفظ الدومين»، ثم اضغط «نشر الكل إلى GitHub الآن» لتحديث sitemap.xml و robots.txt بالرابط الصحيح.'
                                : 'Paste your Vercel domain above, click Save URL, and publish to GitHub so sitemap.xml and robots.txt reference your live domain.'}
                            </li>
                            <li>
                              {isAr
                                ? 'تحقق من فتح /robots.txt و /sitemap.xml مباشرة من الأزرار أعلاه قبل الإرسال.'
                                : 'Click the Open links above to verify /robots.txt and /sitemap.xml return valid content.'}
                            </li>
                            <li>
                              {isAr
                                ? 'ادخل إلى Google Search Console ← أضف رابط الموقع (URL Prefix) ← أرسل رابط sitemap.xml ليتم فهرسة الصفحة الرئيسية وجميع صفحات الألعاب تلقائياً.'
                                : 'Open Google Search Console -> Add Property (URL Prefix) -> Submit sitemap.xml so home and all game URLs are indexed automatically.'}
                            </li>
                          </ol>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Multi-Storage Mesh: Google Drive OAuth Backup & Free Media CDN */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Google Drive Backup & Restore */}
                    <div className="rounded-2xl border border-sky-400/25 bg-sky-500/5 p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Cloud className="w-5 h-5 text-sky-300 shrink-0" />
                          <div>
                            <h3 className="text-sm font-bold text-white">
                              {isAr ? 'النسخ الاحتياطي والاسترداد عبر Google Drive' : 'Google Drive Backup & Restore (OAuth)'}
                            </h3>
                            <p className="text-[11px] text-slate-400">
                              {isAr
                                ? 'يُخزن الأرشيف في مجلد GameAtlas_Backups الخاص بك ولا يُحفظ رمز الوصول على القرص.'
                                : 'Archives full games, news, markers & Q&A to GameAtlas_Backups; OAuth token stays strictly in memory.'}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-1 rounded-md border shrink-0 ${
                            driveConnected
                              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                              : 'bg-white/5 border-white/10 text-slate-400'
                          }`}
                        >
                          {driveConnected ? (isAr ? 'متصل' : 'Connected') : isAr ? 'غير متصل' : 'Not Connected'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={driveBusy}
                          onClick={() => void handleConnectGoogleDrive()}
                          className="min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {driveConnected
                            ? isAr
                              ? 'تجديد جلسة Drive'
                              : 'Reconnect Drive'
                            : isAr
                            ? 'ربط Google Drive'
                            : 'Connect Google Drive'}
                        </button>
                        <button
                          type="button"
                          disabled={driveBusy}
                          onClick={() => void handleBackupToGoogleDrive()}
                          className="min-h-[38px] px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{isAr ? 'نسخ احتياطي الآن إلى Drive' : 'Backup Now to Drive'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={driveBusy}
                          onClick={() => void handleRefreshDriveBackups()}
                          className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${driveBusy ? 'animate-spin' : ''}`} />
                          <span>{isAr ? 'تحديث القائمة' : 'Refresh'}</span>
                        </button>
                      </div>

                      {pendingDriveRestore && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 space-y-2">
                          <p className="text-xs text-amber-200 font-semibold">
                            {isAr
                              ? `تأكيد استرداد النسخة "${pendingDriveRestore.name}"؟ سيتم دمج الألعاب والعلامات والأخبار محلياً.`
                              : `Confirm restore of "${pendingDriveRestore.name}"? This merges custom games, markers, news & Q&A locally.`}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => void handleConfirmDriveRestore()}
                              className="min-h-[34px] px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {isAr ? 'نعم، استرداد الآن' : 'Confirm Restore'}
                            </button>
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => setPendingDriveRestore(null)}
                              className="min-h-[34px] px-3 rounded-lg bg-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      )}

                      {driveBackups.length > 0 && (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto pe-1">
                          {driveBackups.map((f) => (
                            <div
                              key={f.id}
                              className="rounded-xl bg-slate-950/75 border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-mono text-white truncate" dir="ltr">
                                  {f.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {Math.max(1, Math.round(f.sizeBytes / 1024))} KB · {f.modifiedTime ? f.modifiedTime.slice(0, 16).replace('T', ' ') : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={driveBusy}
                                onClick={() => setPendingDriveRestore(f)}
                                className="min-h-[32px] px-3 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/30 text-sky-200 text-[11px] font-bold shrink-0 cursor-pointer"
                              >
                                {isAr ? 'استرداد' : 'Restore'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Free Media CDN Router (ImgBB / Cloudinary) */}
                    <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/5 p-5 space-y-4">
                      <div className="flex items-center gap-2.5">
                        <Database className="w-5 h-5 text-indigo-300 shrink-0" />
                        <div>
                          <h3 className="text-sm font-bold text-white">
                            {isAr ? 'تخزين الصور الخارجي المجاني (WebP CDN)' : 'Free Image CDN Storage (ImgBB / Cloudinary)'}
                          </h3>
                          <p className="text-[11px] text-slate-400">
                            {isAr
                              ? 'تُضغط صور الزوار تلقائياً إلى WebP وتُرفع بصمت إلى المزود المختار أو محلياً دون إثقال GitHub.'
                              : 'Compresses player uploads to WebP and uploads silently to ImgBB/Cloudinary with automatic local fallback.'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="text-[11px] text-slate-400 block mb-1">
                            {isAr ? 'مزوّد تخزين الصور' : 'Media CDN Provider'}
                          </label>
                          <select
                            value={mediaCdnCfg.provider}
                            onChange={(e) =>
                              setMediaCdnCfg((p) => ({
                                ...p,
                                provider: e.target.value as MediaCdnProvider,
                              }))
                            }
                            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                          >
                            <option value="none">{isAr ? 'ضغط WebP مضغوط محلي فقط (افتراضي)' : 'Compact Local WebP Fallback Only (Default)'}</option>
                            <option value="imgbb">ImgBB Free API</option>
                            <option value="cloudinary">Cloudinary Unsigned Upload</option>
                          </select>
                        </div>

                        {mediaCdnCfg.provider === 'imgbb' && (
                          <div>
                            <label className="text-[11px] text-slate-400 block mb-1">ImgBB API Key (Browser Vault)</label>
                            <div className="relative">
                              <input
                                type={showMediaCdnKey ? 'text' : 'password'}
                                dir="ltr"
                                value={mediaCdnCfg.imgbbApiKey}
                                onChange={(e) =>
                                  setMediaCdnCfg((p) => ({ ...p, imgbbApiKey: e.target.value }))
                                }
                                placeholder="32-char ImgBB key..."
                                className="w-full min-h-[40px] ps-3 pe-9 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => setShowMediaCdnKey((v) => !v)}
                                className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-white cursor-pointer"
                              >
                                {showMediaCdnKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                        )}

                        {mediaCdnCfg.provider === 'cloudinary' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">Cloud Name</label>
                              <input
                                type="text"
                                dir="ltr"
                                value={mediaCdnCfg.cloudinaryCloudName}
                                onChange={(e) =>
                                  setMediaCdnCfg((p) => ({ ...p, cloudinaryCloudName: e.target.value }))
                                }
                                placeholder="my-cloud"
                                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] text-slate-400 block mb-1">Unsigned Upload Preset</label>
                              <input
                                type="text"
                                dir="ltr"
                                value={mediaCdnCfg.cloudinaryUploadPreset}
                                onChange={(e) =>
                                  setMediaCdnCfg((p) => ({ ...p, cloudinaryUploadPreset: e.target.value }))
                                }
                                placeholder="atlas_unsigned"
                                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                              />
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={handleSaveMediaCdn}
                          className="min-h-[38px] px-4 rounded-xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{isAr ? 'حفظ إعدادات مزوّد الصور' : 'Save Media CDN Settings'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-5 space-y-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5 text-white">
                          <FileJson className="w-5 h-5 text-amber-400 shrink-0" />
                          <h3 className="text-sm font-bold">
                            {isAr ? 'ملف الخريطة الكامل للرفع على GitHub' : 'Active Map Static JSON'}
                          </h3>
                        </div>
                        <p className="text-[11px] font-mono text-slate-400" dir="ltr">
                          public/data/maps/{activeGameId}_{activeMapId}.json
                        </p>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {activeGameId === 'arma_reforger'
                          ? isAr
                            ? 'اختر أي خريطة استكشافية لتصدير ملفها.'
                            : 'Select an exploration map (e.g. GTA 6) to export its standalone static map JSON.'
                          : isAr
                          ? `يتضمن إعدادات الخريطة وكل العلامات الحالية (${activeMapMarkers.length}).`
                          : `Contains full map config and ${activeMapMarkers.length} merged markers.`}
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={activeGameId === 'arma_reforger'}
                          onClick={handleExportActiveMapJson}
                          className="min-h-[44px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>{isAr ? 'تصدير الخريطة' : 'Export Map JSON'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={activeGameId === 'arma_reforger'}
                          onClick={() => void copyJsonText('map', mapJsonText)}
                          className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        >
                          {copiedTarget === 'map' ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                          <span>{copiedTarget === 'map' ? (isAr ? 'تم النسخ!' : 'Copied!') : isAr ? 'نسخ الكود' : 'Copy Code'}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPreviewTarget((v) => (v === 'map' ? null : 'map'))}
                        className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{previewTarget === 'map' ? (isAr ? 'إخفاء المعاينة' : 'Hide preview') : isAr ? 'معاينة الكود' : 'Preview JSON'}</span>
                      </button>

                      {previewTarget === 'map' && (
                        <pre dir="ltr" className="max-h-48 overflow-auto rounded-xl bg-slate-950 border border-white/10 p-3 text-[11px] font-mono text-slate-200">
                          {mapJsonText}
                        </pre>
                      )}
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-5 space-y-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5 text-white">
                          <FileJson className="w-5 h-5 text-sky-400 shrink-0" />
                          <h3 className="text-sm font-bold">
                            {isAr ? 'ملف فهرس الألعاب والإعلانات (games.json)' : 'Master Catalog (games.json)'}
                          </h3>
                        </div>
                        <p className="text-[11px] font-mono text-slate-400" dir="ltr">
                          public/data/games.json
                        </p>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {isAr
                          ? `يتضمن الألعاب (${games.length})، ترتيبها، الخرائط، و (${draftAdSlots.length}) مساحة إعلانية.`
                          : `Includes ${games.length} games, ordering, maps, and ${draftAdSlots.length} configured ad slots.`}
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleExportGamesJson}
                          className="min-h-[44px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>{isAr ? 'تصدير games.json' : 'Export games.json'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyJsonText('games', gamesJsonText)}
                          className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedTarget === 'games' ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                          <span>{copiedTarget === 'games' ? (isAr ? 'تم النسخ!' : 'Copied!') : isAr ? 'نسخ الكود' : 'Copy Code'}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPreviewTarget((v) => (v === 'games' ? null : 'games'))}
                        className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{previewTarget === 'games' ? (isAr ? 'إخفاء المعاينة' : 'Hide preview') : isAr ? 'معاينة الكود' : 'Preview JSON'}</span>
                      </button>

                      {previewTarget === 'games' && (
                        <pre dir="ltr" className="max-h-48 overflow-auto rounded-xl bg-slate-950 border border-white/10 p-3 text-[11px] font-mono text-slate-200">
                          {gamesJsonText}
                        </pre>
                      )}
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-slate-900/50 p-5 space-y-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5 text-white">
                          <Newspaper className="w-5 h-5 text-emerald-400 shrink-0" />
                          <h3 className="text-sm font-bold">
                            {isAr ? 'ملف أخبار وأحداث المنصة (news.json)' : 'News Feed (news.json)'}
                          </h3>
                        </div>
                        <p className="text-[11px] font-mono text-slate-400" dir="ltr">
                          public/data/news.json
                        </p>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {isAr
                          ? `يتضمن (${newsItems.length}) خبر وحدث بـ 5 لغات جاهزة للعرض الفوري.`
                          : `Includes ${newsItems.length} multilingual news & event entries.`}
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleExportNewsJson}
                          className="min-h-[44px] px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>{isAr ? 'تصدير news.json' : 'Export news.json'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyJsonText('news', newsJsonText)}
                          className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedTarget === 'news' ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                          <span>{copiedTarget === 'news' ? (isAr ? 'تم النسخ!' : 'Copied!') : isAr ? 'نسخ الكود' : 'Copy Code'}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPreviewTarget((v) => (v === 'news' ? null : 'news'))}
                        className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{previewTarget === 'news' ? (isAr ? 'إخفاء المعاينة' : 'Hide preview') : isAr ? 'معاينة الكود' : 'Preview JSON'}</span>
                      </button>

                      {previewTarget === 'news' && (
                        <pre dir="ltr" className="max-h-48 overflow-auto rounded-xl bg-slate-950 border border-white/10 p-3 text-[11px] font-mono text-slate-200">
                          {newsJsonText}
                        </pre>
                      )}
                    </div>
                  </div>

                  {/* Bulk Secrets & Treasures JSON (+ CSV) Importer generating Local Map & Guide State */}
                  <div className="rounded-2xl border border-amber-400/25 bg-slate-900/60 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 text-white">
                        <Upload className="w-5 h-5 text-amber-400 shrink-0" />
                        <div>
                          <h3 className="text-sm font-bold">
                            {isAr
                              ? 'مستورد JSON المجمع للأسرار والكنوز (توليد حالة الخريطة والدليل محلياً)'
                              : 'Bulk Secrets & Treasures JSON Importer (Local Map State Generator)'}
                          </h3>
                          <p className="text-[11px] text-slate-400">
                            {isAr
                              ? 'يقرأ ملفات أو نصوص JSON (secrets / treasures / markers / routes) ويولّد العلامات والأدلة ومسارات الاستكشاف محلياً لكل لعبة باستثناء Arma Reforger.'
                              : 'Parses uploaded JSON game bundles (secrets, treasures, markers, routes) and generates local map markers, secret guides, and routes per game.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleLoadSampleBulkJson}
                        className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{isAr ? 'تحميل نموذج JSON' : 'Load Sample Schema'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'اللعبة المستهدفة' : 'Target Game'}
                        </label>
                        <select
                          value={importTargetGameId}
                          onChange={(e) => {
                            const gid = e.target.value;
                            setImportTargetGameId(gid);
                            const gObj = exploreGames.find((g) => g.id === gid);
                            setImportTargetMapId(gObj?.maps?.[0]?.mapId || '');
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                        >
                          {exploreGames.map((g) => (
                            <option key={g.id} value={g.id}>
                              {isAr ? g.nameAr : g.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'الخريطة المستهدفة' : 'Target Map'}
                        </label>
                        <select
                          value={importTargetMapId}
                          onChange={(e) => setImportTargetMapId(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                        >
                          {(exploreGames.find((g) => g.id === importTargetGameId)?.maps || []).map((m) => (
                            <option key={m.mapId} value={m.mapId}>
                              {isAr ? m.nameAr : m.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'تصنيف العناصر' : 'Category Rule'}
                        </label>
                        <select
                          value={importCategoryMode}
                          onChange={(e) => {
                            const nextMode = e.target.value as BulkImportCategoryMode;
                            setImportCategoryMode(nextMode);
                            if (importJsonText.trim()) {
                              try {
                                parseBulkImportPayload(importJsonText, false, { categoryMode: nextMode });
                              } catch {
                                // ignore until parsed manually
                              }
                            }
                          }}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                        >
                          <option value="auto">
                            {isAr ? 'كشف تلقائي (أسرار + كنوز + مركبات)' : 'Auto-detect (Secrets & Treasures)'}
                          </option>
                          <option value="secret">{isAr ? 'تحويل الكل إلى أسرار (Secrets)' : 'Force All as Secrets'}</option>
                          <option value="treasure">{isAr ? 'تحويل الكل إلى كنوز (Treasures)' : 'Force All as Treasures'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          {isAr ? 'وضع التحديث المحلي' : 'Local Write Mode'}
                        </label>
                        <select
                          value={importMergeMode}
                          onChange={(e) => setImportMergeMode(e.target.value as 'merge' | 'replace')}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/10 text-white text-xs sm:text-sm"
                        >
                          <option value="merge">
                            {isAr ? 'دمج ومنع التكرار (آمن)' : 'Merge & Deduplicate (Safe)'}
                          </option>
                          <option value="replace">
                            {isAr ? 'استبدال الدفعة المحلية للخريطة' : 'Replace Local Map Batch'}
                          </option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <textarea
                        dir="ltr"
                        rows={5}
                        value={importJsonText}
                        onChange={(e) => setImportJsonText(e.target.value)}
                        placeholder={
                          isAr
                            ? 'الصق كود JSON هنا (مثلاً { "secrets": [...], "treasures": [...] }) أو اختر ملف .json من الأسفل...'
                            : 'Paste JSON here (e.g. { "secrets": [...], "treasures": [...] } or markers array) or upload a file below...'
                        }
                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-amber-400"
                      />

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <label className="flex-1 border border-dashed border-white/20 hover:border-amber-400/50 rounded-xl p-3 text-center cursor-pointer text-xs text-slate-200 font-semibold">
                          {isAr ? 'اختر ملف .JSON أو .CSV من جهازك' : 'Upload .json or .csv File'}
                          <input
                            ref={importInputRef}
                            type="file"
                            accept=".json,.csv,application/json,text/csv"
                            onChange={(e) => void handleSelectImportFile(e)}
                            className="hidden"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={handleParsePastedJson}
                          disabled={!importJsonText.trim()}
                          className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold text-xs cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          {isAr ? 'تحليل ومعاينة JSON' : 'Parse & Preview JSON'}
                        </button>
                      </div>
                    </div>

                    {pendingBulkImport && (
                      <div className="rounded-xl border border-emerald-500/30 bg-slate-950/90 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-emerald-300">
                            {isAr
                              ? `معاينة جاهزة لـ ${pendingBulkImport.gameId} / ${pendingBulkImport.mapId}`
                              : `Parsed Preview for ${pendingBulkImport.gameId} / ${pendingBulkImport.mapId}`}
                          </div>
                          <button
                            type="button"
                            onClick={() => setPendingBulkImport(null)}
                            className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                          >
                            {isAr ? 'إلغاء المعاينة' : 'Clear preview'}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-center">
                          <div className="rounded-lg bg-amber-500/10 border border-amber-400/20 px-2.5 py-2">
                            <div className="text-base font-bold text-amber-300 tabular-nums">
                              {pendingBulkImport.breakdown.secretsCount}
                            </div>
                            <div className="text-[10px] text-slate-400">{isAr ? 'أسرار' : 'Secrets'}</div>
                          </div>
                          <div className="rounded-lg bg-emerald-500/10 border border-emerald-400/20 px-2.5 py-2">
                            <div className="text-base font-bold text-emerald-300 tabular-nums">
                              {pendingBulkImport.breakdown.treasuresCount}
                            </div>
                            <div className="text-[10px] text-slate-400">{isAr ? 'كنوز' : 'Treasures'}</div>
                          </div>
                          <div className="rounded-lg bg-sky-500/10 border border-sky-400/20 px-2.5 py-2">
                            <div className="text-base font-bold text-sky-300 tabular-nums">
                              {pendingBulkImport.breakdown.mysteriesCount + pendingBulkImport.breakdown.vehiclesCount + pendingBulkImport.breakdown.poiCount}
                            </div>
                            <div className="text-[10px] text-slate-400">{isAr ? 'مركبات وألغاز' : 'Vehicles / Other'}</div>
                          </div>
                          <div className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-2">
                            <div className="text-base font-bold text-white tabular-nums">
                              {pendingBulkImport.markers.length}
                            </div>
                            <div className="text-[10px] text-slate-400">{isAr ? 'علامات الخريطة' : 'Map Pins'}</div>
                          </div>
                          <div className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-2">
                            <div className="text-base font-bold text-white tabular-nums">
                              {pendingBulkImport.secretGuides.length}
                            </div>
                            <div className="text-[10px] text-slate-400">{isAr ? 'بطاقات الدليل' : 'Guide Cards'}</div>
                          </div>
                          <div className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-2">
                            <div className="text-base font-bold text-slate-300 tabular-nums">
                              {pendingBulkImport.routes.length}
                            </div>
                            <div className="text-[10px] text-slate-400">{isAr ? 'مسارات' : 'Routes'}</div>
                          </div>
                        </div>

                        <div className="max-h-44 overflow-y-auto divide-y divide-white/5 rounded-lg border border-white/10 bg-slate-900/50">
                          {pendingBulkImport.secretGuides.slice(0, 6).map((item) => (
                            <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">
                                  {isAr ? item.titleAr || item.title : item.title}
                                </div>
                                {(item.description || item.unlockSteps) && (
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {isAr
                                      ? item.descriptionAr || item.description || item.unlockStepsAr
                                      : item.description || item.unlockSteps}
                                  </div>
                                )}
                              </div>
                              <div className="shrink-0 text-end">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    item.category === 'treasure'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                  }`}
                                >
                                  {item.category}
                                </span>
                                <div className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
                                  X:{Math.round(item.x)} · Z:{Math.round(item.z)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={busy || !importTargetGameId || !importTargetMapId}
                          onClick={() => void handleConfirmImport()}
                          className="w-full min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                        >
                          <Check className="w-4 h-4 shrink-0" />
                          <span>
                            {isAr
                              ? `توليد وحفظ ${pendingBulkImport.markers.length} علامة و ${pendingBulkImport.secretGuides.length} دليل في الحالة المحلية`
                              : `Generate & Apply ${pendingBulkImport.markers.length} Pins + ${pendingBulkImport.secretGuides.length} Guides to Local State`}
                          </span>
                        </button>
                      </div>
                    )}

                    {lastImportedTarget && !pendingBulkImport && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-emerald-200 space-y-0.5">
                          <div className="font-bold">
                            {isAr
                              ? `تم تحديث (${lastImportedTarget.gameId} / ${lastImportedTarget.mapId}): ${lastImportedTarget.markersCount} علامة و ${lastImportedTarget.guidesCount} دليل.`
                              : `Applied to (${lastImportedTarget.gameId} / ${lastImportedTarget.mapId}): ${lastImportedTarget.markersCount} pins & ${lastImportedTarget.guidesCount} guides.`}
                          </div>
                          {lastImportedTarget.ghSynced && (
                            <div className="text-[11px] text-emerald-300">
                              {isAr ? 'تمت المزامنة الآلية مع GitHub ✓' : 'Auto-pushed to GitHub ✓'}
                            </div>
                          )}
                          {lastImportedTarget.ghError && (
                            <div className="text-[11px] text-amber-300">
                              GitHub: {lastImportedTarget.ghError}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectExploreMap(lastImportedTarget.gameId, lastImportedTarget.mapId);
                            onClose();
                          }}
                          className="min-h-[38px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                        >
                          <Compass className="w-3.5 h-3.5 shrink-0" />
                          <span>{isAr ? 'الانتقال إلى الخريطة الآن' : 'Jump to Map Now'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'data_isolation' && (
                <AdminDataIsolationPanel
                  lang={lang}
                  games={games}
                  adsConfig={adsConfig}
                  adSlots={adSlots}
                  onNotice={setNotice}
                  onProfileOrBackupApplied={() => {
                    onLocalCatalogChange?.();
                  }}
                />
              )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </div>

    </div>

    <UnifiedTemplateGameImporterModal
      isOpen={unifiedImporterOpen}
      onClose={() => setUnifiedImporterOpen(false)}
      lang={lang}
      existingGameIds={games.map((g) => g.id)}
      onNotice={setNotice}
      onImported={() => {
        onLocalCatalogChange?.();
      }}
      onDeleted={() => {
        onLocalCatalogChange?.();
      }}
    />
    </>
  );
};
