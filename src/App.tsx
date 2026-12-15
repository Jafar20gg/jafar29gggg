import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Plus } from 'lucide-react';
import {
  auth,
  consumeFirebaseRedirectResult,
  formatFirebaseAuthError,
  getFirebaseAuthErrorCode,
  isFirestoreCloudEnabled,
  REDIRECT_STARTED_CODE,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  fetchOpenGta6LiveBundle,
  loadCachedOpenGta6Bundle,
  subscribeOpenGta6Bundle,
  type OpenGta6LiveBundle,
} from './services/openGta6MapService';
import {
  logoutServerAdmin,
  type ServerAdminSession,
} from './services/adminServerAuthService';
import { CATEGORY_META_BY_ID, GAMES_REGISTRY } from './data/games';
import { CURATED_GAME_PORTALS } from './data/gameCatalogGuides';
import { TERRAINS } from './data/maps';
import { isOwnerAdminEmail, resolveActiveBackendProvider } from './config/backendConfig';
import {
  getCategoryLabel,
  getPlatformText,
  isRtlLocale,
  loadPlatformLocale,
  pickLocalizedText,
  savePlatformLocale,
} from './i18n/platformI18n';
import {
  ACTIVE_GAME_STORAGE_KEY,
  canonicalizeGameId,
  canonicalizeMapId,
  DEFAULT_GAME_ID,
  loadActiveGameId,
  loadScopedJson,
  saveActiveGameId,
  saveScopedJson,
} from './services/gameIsolation';
import {
  DEFAULT_EXPLORE_QUICK_UI,
  getThemeCssVariables,
  loadExploreQuickUi,
  resetExploreQuickUi,
  resolveGameTheme,
  saveExploreQuickUi,
} from './services/gameThemeService';
import { StorageService } from './services/storageService';
import {
  addCloudGameAnswer,
  createCloudGameQuestion,
  incrementCloudVisitCount,
  loadLocalGameOrder,
  saveNewsFeedToCloud,
  subscribeToAdsConfig,
  subscribeToCatalogOrder,
  subscribeToCustomGames,
  subscribeToCustomMaps,
  subscribeToGameQuestions,
  subscribeToNewsFeed,
  subscribeToPlatformStats,
  upvoteCloudGameQuestion,
} from './services/platformCatalogService';
import {
  addAnswerToLocalQuestion,
  addVisitorQuestion,
  adsConfigToSlotList,
  DEFAULT_ADS_CONFIG,
  fetchStaticGamesCatalog,
  fetchStaticNewsFeed,
  getOrCreateVisitorUid,
  loadLocalAdSlots,
  loadLocalAdsConfig,
  loadLocalCustomGames,
  loadLocalCustomMaps,
  loadLocalGameQuestions,
  loadLocalGameSecrets,
  loadLocalNewsItems,
  loadOwnerGitHubConfig,
  loadOwnerGitHubToken,
  mergeGameQuestions,
  mergeGameSecretGuides,
  mergeNewsItems,
  pruneBrokenExploreMapsAndSecrets,
  recordLocalVisitIfNewSession,
  resetPlatformMultiGameData,
  runOneTimeUploadedMapPurgeIfNeeded,
  sanitizeExploreMapConfig,
  saveLocalAdSlots,
  saveLocalAdsConfig,
  saveLocalNewsItems,
} from './services/staticDataService';
import { clearProbeCache } from './services/siteProbeService';
import { subscribeCircuitFailover } from './services/multiSourceService';
import { generateGameNewsWithGemini } from './services/geminiAdminService';
import { draftQuestionAnswerWithGemini } from './services/aiModeratorService';
import {
  autoHealMapFailureWithGemini,
  autoReplyToQuestionWithGemini,
  isAiAutopilotReady,
  probeServerAiConfigured,
  runFullSiteAutopilotCycle,
} from './services/aiAutopilotService';
import {
  autoImportGameFromUrl,
  pushCatalogBundleAndPackagesToGitHub,
} from './services/autonomousSiteController';
import { syncDocumentSeoTags } from './services/seoService';
import { validateAndNormalizeGitHubPat } from './services/aiCuratorAndSync';
import { loadLocalGameImportanceBoosts } from './services/autoMapSecretsInjector';
import { TerrainId } from './types';
import {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerRecord,
  ExploreMapConfig,
  ExploreQuickUiSettings,
  GameDefinition,
  GameId,
  GameNewsItem,
  GameQuestionRecord,
  PlatformLocale,
  PlatformSearchResult,
} from './types';
import { GlassTopBar } from './components/GlassTopBar';
import { GameHubModal } from './components/GameHubModal';
import {
  GameNewsTabView,
  GamePortalTabBar,
  GamePortalTabId,
  GameQaTabView,
  SecretsTabView,
  SettingsGuideTabView,
} from './components/GamePortalTabs';
import { AdminModalTab, PlatformAdminModal } from './components/PlatformAdminModal';
import {
  convertNextConfigToGameDefinition,
  DATA_PROFILE_UPDATED_EVENT,
  listCustomUnifiedNextGames,
  loadNextProfileSearchEntries,
  useDataProfile,
} from './services/dataProfileService';
import { ArmaReforgerWorkspace } from './components/ArmaReforgerWorkspace';
import { CommunityExploreMap, ExploreFocusRequest } from './components/CommunityExploreMap';
import { IframeMapWorkspace } from './components/IframeMapWorkspace';
import { OpenGta6MapLibreWorkspace } from './components/OpenGta6MapLibreWorkspace';
import { UnifiedNextMapLibreWorkspace } from './components/UnifiedNextMapLibreWorkspace';
import { SpatialQuickDock } from './components/SpatialQuickDock';
import {
  getDefaultSameGameMapAsset,
  isBlockedExternalEmbedSite,
  normalizePortableAssetPath,
  sanitizeBackupSources,
  sanitizeVisitorMapTitle,
} from './services/mapImageService';
import {
  buildGlobalSearchCatalog,
  GlobalSearchEntry,
  loadLastSessionSnapshot,
  loadMapViewportSnapshot,
  purgeDeletedMapsFromSessionAndSpots,
  readUrlSessionParams,
  saveLastSessionSnapshot,
  syncSessionToUrl,
} from './services/sessionResumeService';
import { UnifiedGameMapCanvas } from './components/UnifiedGameMapCanvas';
import {
  buildUnifiedMapPayload,
  CATALOG_UPDATED_EVENT,
  discoverAndInjectNewSecrets,
  persistDiscoveredSecretsToGameStores,
  saveUnifiedGameMap,
} from './services/autoMapSecretsInjector';
import { LandingPage } from './components/LandingPage';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary';
import { AdBannerBar } from './components/AdBannerBar';
import { OfflineIndicator } from './components/PWAStatusBar';
import { CustomPasswordReset } from './components/CustomPasswordReset';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  filterGamesForVisitor,
  GlobalAppConfig,
  saveGlobalAppConfig,
  subscribeGlobalAppConfig,
} from './services/appConfigService';
import {
  AccountRole,
  isEffectiveAdminSession,
  isRegularSignedInUser,
  subscribeMyUserRole,
} from './services/userRoleService';

export const OWNER_SECRET_HASH = '#owner-panel-99';
export const OWNER_ALT_SECRET_HASH = '#owner-gate-99';

function hasOwnerAdminEntryInLocation(): boolean {
  try {
    const hash = window.location.hash.toLowerCase();
    if (
      hash === OWNER_SECRET_HASH ||
      hash.startsWith(`${OWNER_SECRET_HASH}/`) ||
      hash === OWNER_ALT_SECRET_HASH ||
      hash.startsWith(`${OWNER_ALT_SECRET_HASH}/`)
    ) {
      return true;
    }
    const params = new URLSearchParams(window.location.search);
    const adminParam = (params.get('admin') || '').trim().toLowerCase();
    const panelParam = (params.get('panel') || '').trim().toLowerCase();
    const ownerParam = (params.get('owner') || '').trim().toLowerCase();
    if (
      adminParam === '1' ||
      adminParam === 'true' ||
      adminParam === 'owner' ||
      panelParam === 'owner' ||
      panelParam === 'owner-panel-99' ||
      panelParam === 'owner-gate-99' ||
      ownerParam === '1' ||
      ownerParam === '99'
    ) {
      return true;
    }
    const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (
      cleanPath === '/admin' ||
      cleanPath === '/owner-panel-99' ||
      cleanPath === '/owner-gate-99'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function stripOwnerAdminEntryFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    const lowerHash = url.hash.toLowerCase();
    if (
      lowerHash.startsWith(OWNER_SECRET_HASH) ||
      lowerHash.startsWith(OWNER_ALT_SECRET_HASH)
    ) {
      url.hash = '';
      changed = true;
    }
    for (const key of ['admin', 'panel', 'owner']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    const cleanPath = url.pathname.replace(/\/+$/, '').toLowerCase();
    if (
      cleanPath === '/admin' ||
      cleanPath === '/owner-panel-99' ||
      cleanPath === '/owner-gate-99'
    ) {
      url.pathname = '/';
      changed = true;
    }
    if (changed) {
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // ignore history errors
  }
}

export default function App() {
  const initialBuiltinIds = useMemo(() => GAMES_REGISTRY.map((g) => g.id), []);
  useMemo(() => {
    const res = runOneTimeUploadedMapPurgeIfNeeded();
    if (res.ran) {
      clearProbeCache();
      if (res.removedMapIds.length > 0) {
        purgeDeletedMapsFromSessionAndSpots(res.removedMapIds);
      }
    }
    return res;
  }, []);
  const initialDeepLink = useMemo(() => readUrlSessionParams(), []);
  const initialSession = useMemo(() => loadLastSessionSnapshot(), []);

  const [showLanding, setShowLanding] = useState<boolean>(() => {
    if (hasOwnerAdminEntryInLocation()) return false;
    if (initialDeepLink.gameId) return false;
    if (initialSession?.mode === 'workspace' && initialSession.gameId) return false;
    return true;
  });
  const [activeGameId, setActiveGameId] = useState<GameId>(
    () =>
      initialDeepLink.gameId ||
      initialSession?.gameId ||
      loadActiveGameId(initialBuiltinIds),
  );
  const [activeArmaTerrainId, setActiveArmaTerrainId] = useState<TerrainId>(
    () => initialSession?.armaTerrainId || 'everon',
  );
  const [selectedMapByGame, setSelectedMapByGame] = useState<Record<string, string>>(() => {
    if (initialDeepLink.gameId && initialDeepLink.mapId) {
      return { [initialDeepLink.gameId]: initialDeepLink.mapId };
    }
    if (initialSession?.gameId && initialSession.mapId) {
      return { [initialSession.gameId]: initialSession.mapId };
    }
    return {};
  });
  const [uiLang, setUiLang] = useState<PlatformLocale>(
    () => initialDeepLink.lang || loadPlatformLocale('ar'),
  );
  const t = useMemo(() => getPlatformText(uiLang), [uiLang]);

  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<AccountRole>('user');
  const [serverAdminSession, setServerAdminSession] = useState<ServerAdminSession | null>(null);
  const [globalAppConfig, setGlobalAppConfig] = useState<GlobalAppConfig>(
    () => DEFAULT_GLOBAL_APP_CONFIG,
  );
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isOwner = isEffectiveAdminSession({
    user,
    userRole,
    serverAdminSession,
  });
  const isOwnerRef = useRef(isOwner);
  isOwnerRef.current = isOwner;
  const isNonAdminUser = isRegularSignedInUser({
    user,
    userRole,
    serverAdminSession,
  });

  // Visits analytics state (session-deduped local + cloud)
  const [localVisitsCount, setLocalVisitsCount] = useState<number>(1);
  const [cloudVisitsCount, setCloudVisitsCount] = useState<number>(0);
  const cloudVisitRecordedRef = useRef<boolean>(false);

  // Static JSON catalog + LocalStorage drafts + Optional Firebase Cloud Catalog
  const [staticGames, setStaticGames] = useState<GameDefinition[] | null>(null);
  const [localCustomGames, setLocalCustomGames] = useState<GameDefinition[]>(() =>
    loadLocalCustomGames(),
  );
  const [localCustomMaps, setLocalCustomMaps] = useState<ExploreMapConfig[]>(() =>
    loadLocalCustomMaps(),
  );
  const [cloudGames, setCloudGames] = useState<GameDefinition[]>([]);
  const [cloudMaps, setCloudMaps] = useState<ExploreMapConfig[]>([]);
  const [staticNews, setStaticNews] = useState<GameNewsItem[]>([]);
  const [cloudNews, setCloudNews] = useState<GameNewsItem[]>([]);
  const [localNews, setLocalNews] = useState<GameNewsItem[]>(() => loadLocalNewsItems());
  const [catalogOrder, setCatalogOrder] = useState<string[]>(() => loadLocalGameOrder());
  const [adsConfig, setAdsConfig] = useState<AdsConfig>(() => loadLocalAdsConfig());
  const [adSlots, setAdSlots] = useState<AdSlotItem[]>(() => loadLocalAdSlots());
  const [dismissedAdIds, setDismissedAdIds] = useState<string[]>([]);
  const [exploreRefreshNonce, setExploreRefreshNonce] = useState<number>(0);
  const [catalogSecretsNonce, setCatalogSecretsNonce] = useState<number>(0);
  const [openGta6Bundle, setOpenGta6Bundle] = useState<OpenGta6LiveBundle | null>(() =>
    loadCachedOpenGta6Bundle(),
  );

  // Platform overlays & search focus
  const [isHubOpen, setIsHubOpen] = useState<boolean>(false);
  const [showPasswordReset, setShowPasswordReset] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('mode') === 'resetPassword';
    } catch {
      return false;
    }
  });
  const [adminModal, setAdminModal] = useState<{
    open: boolean;
    tab: AdminModalTab;
    gameId?: string;
  }>({ open: false, tab: 'controls' });

  const [armaSearchItems, setArmaSearchItems] = useState<PlatformSearchResult[]>([]);
  const [activeExploreMarkers, setActiveExploreMarkers] = useState<CommunityMarkerRecord[]>([]);
  const [armaFocusRequest, setArmaFocusRequest] = useState<{
    x: number;
    z: number;
    seq: number;
  } | null>(null);
  const [exploreFocusRequest, setExploreFocusRequest] = useState<ExploreFocusRequest | null>(() => {
    if (
      initialDeepLink.gameId &&
      initialDeepLink.gameId !== 'arma_reforger' &&
      (initialDeepLink.markerId ||
        (initialDeepLink.x !== undefined && initialDeepLink.z !== undefined))
    ) {
      return {
        markerId: initialDeepLink.markerId,
        x: initialDeepLink.x ?? 500,
        z: initialDeepLink.z ?? 500,
        seq: 1,
      };
    }
    return null;
  });
  const [exploreUiByGame, setExploreUiByGame] = useState<Record<string, ExploreQuickUiSettings>>({});
  const [portalTab, setPortalTab] = useState<GamePortalTabId>(
    () => initialDeepLink.tab || initialSession?.portalTab || 'maps',
  );
  const [focusMode, setFocusMode] = useState<boolean>(() => Boolean(initialSession?.focusMode));
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState<boolean>(false);
  const [failoverToast, setFailoverToast] = useState<string | null>(null);
  const [cloudQuestions, setCloudQuestions] = useState<GameQuestionRecord[]>([]);
  const [localQuestions, setLocalQuestions] = useState<GameQuestionRecord[]>([]);
  const [helpfulQuestionIds, setHelpfulQuestionIds] = useState<string[]>([]);
  const [portalNewsAiBusy, setPortalNewsAiBusy] = useState<boolean>(false);
  const [portalQaAiBusyId, setPortalQaAiBusyId] = useState<string | null>(null);
  const [gameAiUpdateBusy, setGameAiUpdateBusy] = useState<boolean>(false);
  const [gameUrlImportBusy, setGameUrlImportBusy] = useState<boolean>(false);
  const [iframeBypassedByMapKey, setIframeBypassedByMapKey] = useState<Record<string, boolean>>({});
  const [escalatedEmbedByMapKey, setEscalatedEmbedByMapKey] = useState<Record<string, string>>({});
  const { isNext: isNextProfile } = useDataProfile();
  const [nextFallbackByMapKey, setNextFallbackByMapKey] = useState<Record<string, boolean>>({});
  const [nextSearchEntries, setNextSearchEntries] = useState<GlobalSearchEntry[]>([]);

  useEffect(() => {
    setNextFallbackByMapKey({});
  }, [isNextProfile]);

  const hasManuallySwitchedRef = useRef<boolean>(false);

  // Discreet owner-only URL entry listener (supports #owner-panel-99, ?admin=owner, /admin, /owner-panel-99)
  useEffect(() => {
    const syncAdminEntry = () => {
      if (hasOwnerAdminEntryInLocation()) {
        setShowLanding(false);
        setIsHubOpen(false);
        setAdminModal((prev) => (prev.open ? prev : { open: true, tab: 'controls' }));
      }
    };
    syncAdminEntry();
    window.addEventListener('hashchange', syncAdminEntry);
    window.addEventListener('popstate', syncAdminEntry);
    return () => {
      window.removeEventListener('hashchange', syncAdminEntry);
      window.removeEventListener('popstate', syncAdminEntry);
    };
  }, []);

  // Live Global App Config & RBAC User Role subscriptions
  useEffect(() => subscribeGlobalAppConfig(setGlobalAppConfig), []);
  useEffect(() => subscribeMyUserRole(user, setUserRole), [user]);

  // Load static games.json + record visit + Subscribe to Firebase Auth & Optional Cloud Catalog/Ads
  useEffect(() => {
    let cancelled = false;
    const visitInfo = recordLocalVisitIfNewSession();
    setLocalVisitsCount(visitInfo.count);

    const loadActiveCatalog = () => {
      void fetchStaticGamesCatalog().then((catalog) => {
        if (cancelled || !catalog) return;
        setStaticGames(catalog.games);
        if (catalog.gameOrder.length > 0 && loadLocalGameOrder().length === 0) {
          setCatalogOrder(catalog.gameOrder);
        }
        if (loadLocalAdSlots().length === 0) {
          if (catalog.ads && catalog.ads.length > 0) {
            setAdSlots(catalog.ads);
          } else if (catalog.adsConfig) {
            const merged = { ...DEFAULT_ADS_CONFIG, ...catalog.adsConfig };
            setAdsConfig(merged);
            setAdSlots(adsConfigToSlotList(merged));
          }
        }
      });
    };

    loadActiveCatalog();
    const onProfileUpdated = () => {
      loadActiveCatalog();
      setExploreRefreshNonce((n) => n + 1);
    };
    window.addEventListener(DATA_PROFILE_UPDATED_EVENT, onProfileUpdated);

    void fetchStaticNewsFeed().then((items) => {
      if (!cancelled) setStaticNews(items);
    });

    void consumeFirebaseRedirectResult().then(({ user: redirectUser, error: redirectErr }) => {
      if (cancelled) return;
      if (redirectUser) {
        setUser(redirectUser);
        setAuthError(null);
      } else if (redirectErr) {
        const code = getFirebaseAuthErrorCode(redirectErr);
        if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
          setAuthError(formatFirebaseAuthError(redirectErr, uiLang));
        }
      }
    });

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        setAuthError(null);
      }
      if (nextUser && nextUser.emailVerified && !cloudVisitRecordedRef.current) {
        cloudVisitRecordedRef.current = true;
        void incrementCloudVisitCount(nextUser);
      }
    });

    const provider = resolveActiveBackendProvider();
    let unsubGames = () => {};
    let unsubMaps = () => {};
    let unsubOrder = () => {};
    let unsubAds = () => {};
    let unsubStats = () => {};
    let unsubNews = () => {};

    if (provider === 'firebase' && isFirestoreCloudEnabled()) {
      unsubGames = subscribeToCustomGames(setCloudGames, () => {});
      unsubMaps = subscribeToCustomMaps(setCloudMaps, () => {});
      unsubOrder = subscribeToCatalogOrder(setCatalogOrder);
      unsubAds = subscribeToAdsConfig((cloudAds) => {
        if (cloudAds && !cancelled) {
          setAdsConfig(cloudAds);
          saveLocalAdsConfig(cloudAds);
          const nextSlots = adsConfigToSlotList(cloudAds);
          setAdSlots(nextSlots);
          saveLocalAdSlots(nextSlots);
        }
      });
      unsubStats = subscribeToPlatformStats((stats) => {
        if (!cancelled) setCloudVisitsCount(stats.visitsCount);
      });
      unsubNews = subscribeToNewsFeed((items) => {
        if (!cancelled) setCloudNews(items);
      });
    }

    const unsubOpenGta6 = subscribeOpenGta6Bundle((bundle) => {
      if (!cancelled) setOpenGta6Bundle(bundle);
    });
    void fetchOpenGta6LiveBundle().then((bundle) => {
      if (!cancelled && bundle) setOpenGta6Bundle(bundle);
    });

    return () => {
      cancelled = true;
      window.removeEventListener(DATA_PROFILE_UPDATED_EVENT, onProfileUpdated);
      unsubAuth();
      unsubGames();
      unsubMaps();
      unsubOrder();
      unsubAds();
      unsubStats();
      unsubNews();
      unsubOpenGta6();
    };
  }, []);

  // Subscribe to multi-source circuit-breaker failover events (100% silent for visitors; diagnostic log/AI heal for owner)
  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeCircuitFailover((event) => {
      if (isOwnerRef.current) {
        const msg = t.circuitSwitchNotice;
        setFailoverToast(msg);
        if (hideTimer) clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          setFailoverToast((prev) => (prev === msg ? null : prev));
        }, 3200);
      }

      if (event.gameId !== 'arma_reforger' && isAiAutopilotReady('autoHealMapIssues')) {
        void autoHealMapFailureWithGemini({
          event,
          activeGame: activeGameRef.current,
          mapConfig: activeExploreMapRef.current ?? undefined,
        }).then((healRes) => {
          if (healRes.repairedMarkersCount > 0) {
            setLocalCustomGames(loadLocalCustomGames());
            setLocalCustomMaps(loadLocalCustomMaps());
            setExploreRefreshNonce((n) => n + 1);
          }
        });
      }
    });
    return () => {
      if (hideTimer) clearTimeout(hideTimer);
      unsub();
    };
  }, [t.circuitSwitchNotice]);

  const refreshLocalCatalog = useCallback(() => {
    setLocalCustomGames(loadLocalCustomGames());
    setLocalCustomMaps(loadLocalCustomMaps());
    setLocalNews(loadLocalNewsItems());
    setExploreRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onCatalogUpdated = () => {
      setCatalogSecretsNonce((n) => n + 1);
    };
    window.addEventListener(CATALOG_UPDATED_EVENT, onCatalogUpdated);
    return () => window.removeEventListener(CATALOG_UPDATED_EVENT, onCatalogUpdated);
  }, []);

  const handleCloseAdminModal = useCallback(() => {
    setAdminModal((prev) => ({ ...prev, open: false }));
    stripOwnerAdminEntryFromUrl();
  }, []);

  const handleSafePlatformReset = useCallback(() => {
    resetPlatformMultiGameData();
    hasManuallySwitchedRef.current = true;
    setActiveGameId(DEFAULT_GAME_ID);
    setActiveArmaTerrainId('everon');
    setSelectedMapByGame({});
    setIsHubOpen(false);
    setShowLanding(true);
    setAdminModal({ open: false, tab: 'analytics' });
    setAdsConfig(loadLocalAdsConfig());
    setAdSlots(loadLocalAdSlots());
    setLocalNews(loadLocalNewsItems());
    setDismissedAdIds([]);
    refreshLocalCatalog();
    stripOwnerAdminEntryFromUrl();
  }, [refreshLocalCatalog]);

  const handleDismissAd = useCallback((adId?: string) => {
    const key = adId || '__all__';
    setDismissedAdIds((prev) => (prev.includes(key) ? prev : [...prev, key]));
  }, []);

  // Merge Static JSON / Built-in games + LocalStorage custom + Cloud custom games & maps
  const allCustomMaps = useMemo<ExploreMapConfig[]>(() => {
    const byKey = new Map<string, ExploreMapConfig>();
    const putMap = (m: ExploreMapConfig) => {
      const canonGame = canonicalizeGameId(m.gameId);
      if (canonGame === 'arma_reforger') return;
      const canonMap = canonicalizeMapId(canonGame, m.mapId, m.name);
      const prev = byKey.get(`${canonGame}:${canonMap}`);
      byKey.set(`${canonGame}:${canonMap}`, {
        ...(prev || {}),
        ...m,
        gameId: canonGame,
        mapId: canonMap,
        backupSources: [
          ...(m.backupSources || []),
          ...(prev?.backupSources || []),
        ].filter(
          (b, idx, arr) =>
            b?.sourceUrl && arr.findIndex((x) => x.sourceUrl === b.sourceUrl) === idx,
        ),
      });
    };
    localCustomMaps.forEach(putMap);
    cloudMaps.forEach(putMap);
    return Array.from(byKey.values())
      .map((m) => sanitizeExploreMapConfig(m))
      .filter((m): m is ExploreMapConfig => Boolean(m));
  }, [localCustomMaps, cloudMaps]);

  const mergedGames = useMemo<GameDefinition[]>(() => {
    const baseList =
      staticGames && staticGames.length > 0
        ? [...GAMES_REGISTRY, ...staticGames]
        : GAMES_REGISTRY;
    const byId = new Map<string, GameDefinition>();

    const mergeGameEntry = (incoming: GameDefinition) => {
      if (incoming.mode === 'tactical_fcs' || incoming.id === 'arma_reforger') {
        if (!byId.has('arma_reforger')) {
          byId.set('arma_reforger', incoming);
        }
        return;
      }
      const canonId = canonicalizeGameId(incoming.id || incoming.name);
      const existing = byId.get(canonId);
      if (!existing) {
        byId.set(canonId, {
          ...incoming,
          id: canonId,
          storageNamespace: incoming.storageNamespace || `game_${canonId}`,
        });
      } else {
        byId.set(canonId, {
          ...existing,
          maps: [...(existing.maps || []), ...(incoming.maps || [])],
          secrets: mergeGameSecretGuides(existing.secrets, incoming.secrets || []),
        });
      }
    };

    baseList.forEach(mergeGameEntry);
    localCustomGames.forEach(mergeGameEntry);
    cloudGames.forEach(mergeGameEntry);
    if (isNextProfile) {
      for (const cfg of listCustomUnifiedNextGames()) {
        if (cfg.id === 'arma_reforger' || cfg.mode === 'tactical_fcs') continue;
        const converted = convertNextConfigToGameDefinition(cfg);
        const existing = byId.get(converted.id);
        if (!existing) {
          mergeGameEntry(converted);
        } else if (converted.maps && converted.maps.length > 0) {
          mergeGameEntry({
            ...converted,
            isBuiltIn: existing.isBuiltIn,
            maps: converted.maps.map((m) => ({ ...m, isCustom: true })),
          });
        }
      }
    }

    const isGenericPlaceholderMapUrl = (url: string) =>
      /\/(urban_grid|medieval_continent)\.(jpg|jpeg|png|webp)$/i.test(url.trim());

    const combined = Array.from(byId.values()).map((game) => {
      if (game.mode === 'tactical_fcs') return game;
      const mapById = new Map<string, ExploreMapConfig>();
      const pushMap = (rawMap: ExploreMapConfig) => {
        const sanitized = sanitizeExploreMapConfig(rawMap);
        if (!sanitized) return;
        const m = sanitized;
        const canonMapId = canonicalizeMapId(game.id, m.mapId, m.name);
        const prev = mapById.get(canonMapId);
        if (!prev) {
          mapById.set(canonMapId, {
            ...m,
            gameId: game.id,
            mapId: canonMapId,
          });
        } else {
          const prevUrl = normalizePortableAssetPath(prev.sourceUrl || prev.imageUrl);
          const nextUrl = normalizePortableAssetPath(m.sourceUrl || m.imageUrl);
          const shouldPromoteIncoming =
            m.isCustom === true &&
            (m.sourceType === 'uploaded_image' || !isGenericPlaceholderMapUrl(nextUrl)) &&
            nextUrl !== prevUrl;

          const primary = shouldPromoteIncoming ? m : prev;
          const secondary = shouldPromoteIncoming ? prev : m;
          const secondaryUrl = normalizePortableAssetPath(secondary.sourceUrl || secondary.imageUrl);
          const primaryUrl = normalizePortableAssetPath(primary.sourceUrl || primary.imageUrl);

          const rawBackups = [
            ...(primary.backupSources || []),
            ...(secondary.backupSources || []),
            ...(secondaryUrl &&
            secondaryUrl !== primaryUrl &&
            !isGenericPlaceholderMapUrl(secondaryUrl)
              ? [
                  {
                    sourceType:
                      secondary.sourceType === 'xyz_tiles'
                        ? ('xyz_tiles' as const)
                        : ('image_url' as const),
                    sourceUrl: secondaryUrl,
                    label: secondary.name,
                  },
                ]
              : []),
          ];
          const backups = sanitizeBackupSources(rawBackups, game.id);

          mapById.set(canonMapId, {
            ...primary,
            gameId: game.id,
            mapId: canonMapId,
            ...(backups.length > 0 ? { backupSources: backups } : {}),
          });
        }
      };
      (game.maps || []).forEach(pushMap);
      allCustomMaps.filter((m) => m.gameId === game.id).forEach(pushMap);
      const bundle = CURATED_GAME_PORTALS[game.id];
      const baseSecrets = game.secrets?.length ? game.secrets : bundle?.secrets;
      const localSecrets = loadLocalGameSecrets(game.id);
      const openGta6Secrets =
        game.id === 'gta6' && openGta6Bundle?.secretGuides?.length
          ? openGta6Bundle.secretGuides
          : [];
      const mergedBase = mergeGameSecretGuides(baseSecrets, localSecrets);
      return pruneBrokenExploreMapsAndSecrets({
        ...game,
        maps: Array.from(mapById.values()),
        secrets: mergeGameSecretGuides(mergedBase, openGta6Secrets),
        settingsGuide: game.settingsGuide?.length ? game.settingsGuide : bundle?.settingsGuide,
      });
    });

    if (catalogOrder.length === 0) {
      const localBoosts = loadLocalGameImportanceBoosts();
      return combined.sort((a, b) => {
        if (a.mode === 'tactical_fcs' || a.id === 'arma_reforger') return -1;
        if (b.mode === 'tactical_fcs' || b.id === 'arma_reforger') return 1;
        const aScore = (a.importanceScore ?? 0) + (localBoosts[a.id] ?? 0);
        const bScore = (b.importanceScore ?? 0) + (localBoosts[b.id] ?? 0);
        if (bScore !== aScore) return bScore - aScore;
        return (a.sortOrder ?? 50) - (b.sortOrder ?? 50);
      });
    }

    const rankMap = new Map<string, number>(catalogOrder.map((id, idx) => [id, idx]));
    return combined.sort((a, b) => {
      const ra = rankMap.has(a.id) ? (rankMap.get(a.id) as number) : 1000 + (a.sortOrder ?? 50);
      const rb = rankMap.has(b.id) ? (rankMap.get(b.id) as number) : 1000 + (b.sortOrder ?? 50);
      return ra - rb;
    });
  }, [
    staticGames,
    localCustomGames,
    cloudGames,
    allCustomMaps,
    catalogOrder,
    exploreRefreshNonce,
    catalogSecretsNonce,
    openGta6Bundle,
    isNextProfile,
  ]);

  // Restore saved custom activeGameId cleanly once static/local/cloud games finish loading (URL ?game= wins if specified)
  useEffect(() => {
    if (hasManuallySwitchedRef.current) return;
    if (initialDeepLink.gameId && mergedGames.some((g) => g.id === initialDeepLink.gameId)) {
      setActiveGameId(initialDeepLink.gameId);
      saveActiveGameId(initialDeepLink.gameId);
      return;
    }
    if (initialSession?.gameId && mergedGames.some((g) => g.id === initialSession.gameId)) {
      setActiveGameId(initialSession.gameId);
      saveActiveGameId(initialSession.gameId);
      return;
    }
    try {
      const stored = window.localStorage?.getItem(ACTIVE_GAME_STORAGE_KEY);
      if (stored && mergedGames.some((g) => g.id === stored)) {
        setActiveGameId(stored);
      }
    } catch {
      // ignore storage errors
    }
  }, [mergedGames, initialDeepLink.gameId, initialSession?.gameId]);

  const newsItems = useMemo(
    () => mergeNewsItems(staticNews, cloudNews, localNews),
    [staticNews, cloudNews, localNews],
  );

  const visitorVisibleGames = useMemo(
    () => filterGamesForVisitor(mergedGames, globalAppConfig),
    [mergedGames, globalAppConfig],
  );

  const visibleCatalogGames = useMemo(
    () => (visitorVisibleGames.length > 0 ? visitorVisibleGames : mergedGames),
    [visitorVisibleGames, mergedGames],
  );

  const activeGame = useMemo(() => {
    const pool = isOwner ? mergedGames : visibleCatalogGames;
    return (
      pool.find((g) => g.id === activeGameId) ||
      pool.find((g) => g.id === DEFAULT_GAME_ID) ||
      pool[0] ||
      GAMES_REGISTRY[0]
    );
  }, [isOwner, mergedGames, visibleCatalogGames, activeGameId]);

  // Keep active portal tab valid when Admin disables a tab section
  useEffect(() => {
    if (activeGame.mode !== 'community_explore') return;
    if (portalTab === 'secrets' && !globalAppConfig.sections.secretsTab) setPortalTab('maps');
    else if (portalTab === 'settings' && !globalAppConfig.sections.settingsTab) setPortalTab('maps');
    else if (portalTab === 'news' && !globalAppConfig.sections.newsTab) setPortalTab('maps');
    else if (portalTab === 'qa' && !globalAppConfig.sections.qaTab) setPortalTab('maps');
  }, [activeGame.mode, portalTab, globalAppConfig.sections]);

  // Keep document language, RTL/LTR direction, title, meta description, canonical URL, and JSON-LD in sync
  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = isRtlLocale(uiLang) ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('translate', 'no');
    syncDocumentSeoTags({
      lang: uiLang,
      activeGame,
      showLanding,
      brandTitle: t.brandTitle,
      brandDescription: t.brandSubtitle,
    });
  }, [uiLang, t.brandTitle, t.brandSubtitle, activeGame, showLanding]);

  // Active Explore Map resolution for community_explore games
  const activeExploreMap = useMemo(() => {
    if (!activeGame.maps || activeGame.maps.length === 0) return null;
    const chosenId =
      selectedMapByGame[activeGame.id] ||
      loadScopedJson<string>(activeGame.id, 'shell', 'active_map', activeGame.maps[0].mapId);
    return activeGame.maps.find((m) => m.mapId === chosenId) || activeGame.maps[0];
  }, [activeGame, selectedMapByGame]);

  const activeExploreMapKey = activeExploreMap
    ? `${activeExploreMap.gameId}:${activeExploreMap.mapId}:${activeExploreMap.updatedAtMs || 0}`
    : '';

  const resolvedExploreMapConfig = useMemo<ExploreMapConfig | null>(() => {
    if (!activeExploreMap) return null;
    const safeBackups = (activeExploreMap.backupSources || []).filter(
      (b) => !isBlockedExternalEmbedSite(b.sourceUrl),
    );
    const nonIframeBackups = safeBackups.filter((b) => b.sourceType !== 'iframe_embed');
    const canBypassToInteractive = Boolean(activeExploreMap.fallbackMapUrl || nonIframeBackups.length > 0);
    const bypassed = Boolean(
      canBypassToInteractive && activeExploreMapKey && iframeBypassedByMapKey[activeExploreMapKey],
    );
    const escalatedEmbed = activeExploreMapKey ? escalatedEmbedByMapKey[activeExploreMapKey] : '';

    if (
      activeExploreMap.sourceType === 'maplibre_vector' ||
      activeExploreMap.gameId === 'gta6'
    ) {
      return {
        ...activeExploreMap,
        sourceType: 'maplibre_vector',
        sourceUrl: activeExploreMap.sourceUrl || './data/gta6/style-night.json',
        backupSources: nonIframeBackups,
      };
    }

    if (escalatedEmbed && !bypassed && !isBlockedExternalEmbedSite(escalatedEmbed)) {
      return {
        ...activeExploreMap,
        sourceType: 'iframe_embed',
        sourceUrl: escalatedEmbed,
        backupSources: safeBackups,
      };
    }

    if (activeExploreMap.sourceType !== 'iframe_embed') {
      return {
        ...activeExploreMap,
        backupSources: safeBackups,
      };
    }

    // Verified non-blocked iframe_embed sources run cleanly inside IframeMapWorkspace until bypassed/failed
    if (!bypassed && !isBlockedExternalEmbedSite(activeExploreMap.sourceUrl || activeExploreMap.imageUrl)) {
      return {
        ...activeExploreMap,
        backupSources: safeBackups,
      };
    }

    // Never open blocked external sites inside <iframe>; step through healthy non-iframe backups or same-game map
    const backupDirect = nonIframeBackups.find(
      (b) => b.sourceType === 'image_url' || b.sourceType === 'xyz_tiles',
    );
    const sameGameFallback = getDefaultSameGameMapAsset(
      activeExploreMap.gameId,
      activeExploreMap.mapId,
      activeGame.genre,
    );
    const chosenUrl =
      activeExploreMap.fallbackMapUrl ||
      backupDirect?.sourceUrl ||
      sameGameFallback;
    return {
      ...activeExploreMap,
      sourceType:
        backupDirect && !activeExploreMap.fallbackMapUrl ? backupDirect.sourceType : 'image_url',
      imageUrl: chosenUrl,
      sourceUrl: chosenUrl,
      backupSources: nonIframeBackups,
    };
  }, [activeExploreMap, activeExploreMapKey, activeGame.genre, iframeBypassedByMapKey, escalatedEmbedByMapKey]);

  const activeGameRef = useRef(activeGame);
  activeGameRef.current = activeGame;
  const activeExploreMapRef = useRef(activeExploreMap);
  activeExploreMapRef.current = activeExploreMap;

  // Background 24/7 Autonomous AI Director sweep when signed-in owner is online
  useEffect(() => {
    if (!isOwner) return;
    if (mergedGames.length === 0) return;
    let cancelled = false;

    const triggerSweep = async () => {
      if (cancelled) return;
      if (!isAiAutopilotReady()) {
        await probeServerAiConfigured();
      }
      if (cancelled || !isAiAutopilotReady()) return;
      void runFullSiteAutopilotCycle({
        games: mergedGames,
        activeGameId: activeGame.id,
        activeExploreMap,
        activeMapMarkers: activeExploreMarkers,
        questions: activePortalQuestions,
        newsItems,
        catalogOrder,
        adSlots,
        adsConfig,
        locale: uiLang,
        user,
        manual: false,
      }).then((summary) => {
        if (cancelled) return;
        if (
          summary.repliedCount > 0 ||
          summary.auditedMarkersCount > 0 ||
          summary.healedIssuesCount > 0 ||
          summary.addedNewsCount > 0
        ) {
          refreshLocalCatalog();
          if (activeGame.mode === 'community_explore') {
            setLocalQuestions(loadLocalGameQuestions(activeGame.id));
          }
        }
      });
    };

    const initialTimer = setTimeout(triggerSweep, 2200);
    const intervalTimer = setInterval(triggerSweep, 6 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(intervalTimer);
    };
  }, [isOwner, user?.uid, user?.email, activeGame.id]);

  // Clear explore markers list when leaving or switching explore map
  useEffect(() => {
    if (activeGame.mode === 'tactical_fcs' || !activeExploreMap) {
      setActiveExploreMarkers([]);
    }
  }, [activeGame.mode, activeExploreMap]);

  // Scoped Community Q&A subscription + local persistence per non-Arma game
  useEffect(() => {
    if (activeGame.mode !== 'community_explore') {
      setCloudQuestions([]);
      setLocalQuestions([]);
      return;
    }
    setLocalQuestions(loadLocalGameQuestions(activeGame.id));
    setHelpfulQuestionIds(loadScopedJson<string[]>(activeGame.id, 'portal', 'qa_helpful', []));

    if (resolveActiveBackendProvider() !== 'firebase' || !isFirestoreCloudEnabled()) {
      setCloudQuestions([]);
      return;
    }
    let cancelled = false;
    const unsub = subscribeToGameQuestions(
      activeGame.id,
      (list) => {
        if (!cancelled) setCloudQuestions(list);
      },
      () => {},
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeGame.id, activeGame.mode]);

  const activePortalQuestions = useMemo(() => {
    const starter = CURATED_GAME_PORTALS[activeGame.id]?.starterQuestions || [];
    return mergeGameQuestions(starter, cloudQuestions, localQuestions);
  }, [activeGame.id, cloudQuestions, localQuestions]);

  const handleSelectArmaTerrain = useCallback((terrainId: TerrainId) => {
    hasManuallySwitchedRef.current = true;
    setActiveGameId('arma_reforger');
    saveActiveGameId('arma_reforger');
    setActiveArmaTerrainId(terrainId);
    setPortalTab('maps');
    setShowLanding(false);
    setAuthError(null);
  }, []);

  const handleSelectExploreMap = useCallback((gameId: string, mapId: string) => {
    hasManuallySwitchedRef.current = true;
    setActiveGameId(gameId);
    saveActiveGameId(gameId);
    setSelectedMapByGame((prev) => ({ ...prev, [gameId]: mapId }));
    saveScopedJson(gameId, 'shell', 'active_map', mapId);
    setPortalTab('maps');
    setShowLanding(false);
    setAuthError(null);
  }, []);

  const handleQuickJumpFromLanding = useCallback(
    (gameId: string, targetTab: 'maps' | 'secrets' = 'maps') => {
      const target = mergedGames.find((g) => g.id === gameId);
      if (!target) return;
      hasManuallySwitchedRef.current = true;
      setActiveGameId(target.id);
      saveActiveGameId(target.id);
      if (target.mode === 'community_explore' && target.maps?.[0]) {
        const chosenMapId =
          selectedMapByGame[target.id] ||
          loadScopedJson<string>(target.id, 'shell', 'active_map', target.maps[0].mapId);
        setSelectedMapByGame((prev) => ({ ...prev, [target.id]: chosenMapId }));
      }
      setPortalTab(target.mode === 'tactical_fcs' ? 'maps' : targetTab);
      setShowLanding(false);
      setIsHubOpen(false);
    },
    [mergedGames, selectedMapByGame],
  );

  const handleSelectLang = useCallback((next: PlatformLocale) => {
    setUiLang(next);
    savePlatformLocale(next);
    try {
      document.documentElement.lang = next;
      document.documentElement.dir = isRtlLocale(next) ? 'rtl' : 'ltr';
      document.documentElement.setAttribute('translate', 'no');
    } catch {
      // ignore DOM errors in non-browser tests
    }
  }, []);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const signedIn = await signInWithGoogle();
      return signedIn;
    } catch (err) {
      const code = getFirebaseAuthErrorCode(err);
      if (code === REDIRECT_STARTED_CODE) {
        return null;
      }
      if (code !== 'auth/popup-closed-by-user') {
        setAuthError(formatFirebaseAuthError(err, uiLang));
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [uiLang]);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await Promise.all([
        auth.currentUser ? signOutUser() : Promise.resolve(),
        logoutServerAdmin(),
      ]);
      setServerAdminSession(null);
      setAuthError(null);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  // Quick search items for current active map
  const searchItems = useMemo<PlatformSearchResult[]>(() => {
    if (activeGame.mode === 'tactical_fcs') {
      return armaSearchItems;
    }
    return activeExploreMarkers.map((m) => {
      const catLabel = getCategoryLabel(m.category, uiLang);
      return {
        id: m.id,
        title: m.title,
        subtitle: `${catLabel} · ${m.authorName}`,
        x: m.x,
        z: m.z,
        kind: 'community_marker',
        category: m.category,
      };
    });
  }, [activeGame.mode, armaSearchItems, activeExploreMarkers, uiLang]);

  useEffect(() => {
    if (!isNextProfile) {
      setNextSearchEntries([]);
      return;
    }
    let cancelled = false;
    void loadNextProfileSearchEntries(visibleCatalogGames, uiLang).then((entries) => {
      if (!cancelled) setNextSearchEntries(entries);
    });
    return () => {
      cancelled = true;
    };
  }, [isNextProfile, visibleCatalogGames, uiLang, exploreRefreshNonce]);

  const globalSearchItems = useMemo<GlobalSearchEntry[]>(
    () =>
      buildGlobalSearchCatalog({
        games: visibleCatalogGames,
        activeGameId: activeGame.id,
        activeExploreMarkers,
        armaSearchItems,
        extraExploreEntries: isNextProfile ? nextSearchEntries : undefined,
        lang: uiLang,
      }),
    [
      visibleCatalogGames,
      activeGame.id,
      activeExploreMarkers,
      armaSearchItems,
      isNextProfile,
      nextSearchEntries,
      uiLang,
    ],
  );

  const handleSelectSearchResult = useCallback(
    (item: PlatformSearchResult) => {
      const seq = Date.now() + Math.random();
      if (activeGame.mode === 'tactical_fcs') {
        setArmaFocusRequest({ x: item.x, z: item.z, seq });
      } else {
        setPortalTab('maps');
        setExploreFocusRequest({
          markerId: item.kind === 'community_marker' ? item.id : undefined,
          x: item.x,
          z: item.z,
          seq,
        });
      }
    },
    [activeGame.mode],
  );

  const handleJumpToSpot = useCallback(
    (spot: {
      gameId: string;
      mapId?: string;
      markerId?: string;
      x: number;
      z: number;
      targetTab?: GamePortalTabId;
    }) => {
      const target = mergedGames.find((g) => g.id === spot.gameId);
      if (!target) return;
      hasManuallySwitchedRef.current = true;
      setActiveGameId(target.id);
      saveActiveGameId(target.id);
      setShowLanding(false);
      setIsHubOpen(false);
      const seq = Date.now() + Math.random();
      if (target.mode === 'tactical_fcs') {
        if (spot.mapId === 'everon' || spot.mapId === 'arland' || spot.mapId === 'kolguyev') {
          setActiveArmaTerrainId(spot.mapId);
        }
        setPortalTab('maps');
        setTimeout(() => {
          setArmaFocusRequest({ x: spot.x, z: spot.z, seq });
        }, 80);
      } else {
        const chosenMapId = spot.mapId || target.maps?.[0]?.mapId;
        if (chosenMapId) {
          setSelectedMapByGame((prev) => ({ ...prev, [target.id]: chosenMapId }));
          saveScopedJson(target.id, 'shell', 'active_map', chosenMapId);
        }
        setPortalTab(spot.targetTab || 'maps');
        setTimeout(() => {
          setExploreFocusRequest({
            markerId: spot.markerId,
            x: spot.x,
            z: spot.z,
            seq,
          });
        }, 120);
      }
    },
    [mergedGames],
  );

  const activeGameName = pickLocalizedText(
    { en: activeGame.name, ar: activeGame.nameAr },
    uiLang,
    activeGame.name,
  );
  const activeMapName =
    activeGame.mode === 'tactical_fcs'
      ? TERRAINS[activeArmaTerrainId]?.name || 'Everon'
      : activeExploreMap
      ? sanitizeVisitorMapTitle(
          pickLocalizedText(
            { en: activeExploreMap.name, ar: activeExploreMap.nameAr },
            uiLang,
            activeExploreMap.name,
          ),
          activeGameName,
        )
      : t.noMapTitle;

  const activeAccent =
    activeGame.accentColor || (activeGame.mode === 'tactical_fcs' ? '#38bdf8' : '#fbbf24');
  const activeTheme = useMemo(() => resolveGameTheme(activeGame), [activeGame]);
  const activeThemeVars = useMemo(() => getThemeCssVariables(activeTheme), [activeTheme]);

  const activeExploreUi = useMemo<ExploreQuickUiSettings>(() => {
    if (activeGame.mode === 'tactical_fcs') return DEFAULT_EXPLORE_QUICK_UI;
    return exploreUiByGame[activeGame.id] || loadExploreQuickUi(activeGame.id);
  }, [activeGame.id, activeGame.mode, exploreUiByGame]);

  const handleUpdateExploreUi = useCallback(
    (patch: Partial<ExploreQuickUiSettings>) => {
      if (activeGame.mode === 'tactical_fcs') return;
      setExploreUiByGame((prev) => {
        const current = prev[activeGame.id] || loadExploreQuickUi(activeGame.id);
        const next = { ...current, ...patch };
        saveExploreQuickUi(activeGame.id, next);
        return { ...prev, [activeGame.id]: next };
      });
    },
    [activeGame.id, activeGame.mode],
  );

  const handleExploreQuickShowAll = useCallback(() => {
    handleUpdateExploreUi({
      showTopBar: true,
      showFilterBar: true,
      showRoutesBar: true,
      showZoomControls: true,
      showBottomControls: true,
    });
  }, [handleUpdateExploreUi]);

  const handleExploreQuickMapOnly = useCallback(() => {
    handleUpdateExploreUi({
      showTopBar: false,
      showFilterBar: false,
      showRoutesBar: false,
      showZoomControls: false,
      showBottomControls: false,
    });
  }, [handleUpdateExploreUi]);

  const handleExploreQuickRestoreDefault = useCallback(() => {
    if (activeGame.mode === 'tactical_fcs') return;
    const restored = resetExploreQuickUi(activeGame.id);
    setExploreUiByGame((prev) => ({ ...prev, [activeGame.id]: restored }));
  }, [activeGame.id, activeGame.mode]);

  const handleToggleFocusMode = useCallback(() => {
    setFocusMode((prev) => {
      const next = !prev;
      if (activeGame.mode !== 'tactical_fcs') {
        if (next) handleExploreQuickMapOnly();
        else handleExploreQuickShowAll();
      }
      return next;
    });
  }, [activeGame.mode, handleExploreQuickMapOnly, handleExploreQuickShowAll]);

  // Continuous session snapshot + URL query sync (restores browser/mobile close directly back to last map & position)
  useEffect(() => {
    const currentMapId =
      activeGame.mode === 'tactical_fcs'
        ? activeArmaTerrainId
        : activeExploreMap?.mapId || '';
    const flushSession = () => {
      saveLastSessionSnapshot({
        mode: showLanding ? 'landing' : 'workspace',
        gameId: activeGame.id,
        mapId: currentMapId,
        portalTab,
        armaTerrainId: activeArmaTerrainId,
        focusMode,
      });
      syncSessionToUrl({
        inWorkspace: !showLanding,
        gameId: activeGame.id,
        mapId: currentMapId,
        tab: portalTab,
      });
    };
    flushSession();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSession();
    };
    window.addEventListener('pagehide', flushSession);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushSession);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [showLanding, activeGame.id, activeGame.mode, activeExploreMap?.mapId, activeArmaTerrainId, portalTab, focusMode]);

  const savedLandingCoords = useMemo(() => {
    if (activeGame.mode === 'tactical_fcs' || !activeExploreMap?.mapId) return null;
    const vp = loadMapViewportSnapshot(activeGame.id, activeExploreMap.mapId);
    if (!vp) return null;
    return { x: vp.centerX, z: vp.centerZ, zoom: vp.zoom };
  }, [activeGame.id, activeGame.mode, activeExploreMap?.mapId]);

  const handleGamePageAiUpdateNow = useCallback(async () => {
    if (activeGame.mode === 'tactical_fcs' || activeGame.id === 'arma_reforger' || gameAiUpdateBusy) {
      return;
    }
    setGameAiUpdateBusy(true);
    try {
      const langKey = uiLang === 'tr' ? 'en' : uiLang;
      const payload = buildUnifiedMapPayload({
        game: activeGame,
        mapConfig: activeExploreMap || null,
        markers: activeExploreMarkers,
        lang: langKey,
      });
      const { addedCount } = await discoverAndInjectNewSecrets(payload, langKey);
      const summary = await runFullSiteAutopilotCycle({
        games: mergedGames,
        activeGameId: activeGame.id,
        activeExploreMap,
        activeMapMarkers: activeExploreMarkers,
        questions: activePortalQuestions,
        newsItems,
        catalogOrder,
        adSlots,
        adsConfig,
        locale: uiLang,
        user,
        manual: true,
      });
      refreshLocalCatalog();
      setLocalQuestions(loadLocalGameQuestions(activeGame.id));

      const ghCfg = loadOwnerGitHubConfig();
      const ghPat = validateAndNormalizeGitHubPat(loadOwnerGitHubToken());
      if (
        !summary.syncedToGitHub &&
        addedCount > 0 &&
        user &&
        isOwnerAdminEmail(user.email) &&
        ghCfg.autoSyncOnSave &&
        ghPat.valid
      ) {
        void pushCatalogBundleAndPackagesToGitHub({
          games: mergedGames,
          catalogOrder,
          adSlots,
          adsConfig,
          newsItems: loadLocalNewsItems(),
          commitMessage: `AI secrets & sitemap sync for ${activeGame.id} (+${addedCount})`,
        });
      }

      setFailoverToast(
        uiLang === 'ar'
          ? `تم تحديث ${activeGame.nameAr || activeGame.name} بالذكاء الاصطناعي (+${addedCount} أماكن، ${summary.addedNewsCount} أخبار، ${summary.repliedCount} ردود).`
          : `AI updated ${activeGame.name} (+${addedCount} spots, ${summary.addedNewsCount} news, ${summary.repliedCount} replies).`,
      );
      setTimeout(() => setFailoverToast(null), 5000);
    } catch (err) {
      setFailoverToast(
        err instanceof Error
          ? err.message
          : uiLang === 'ar'
            ? 'تعذر التحديث الآن بالذكاء الاصطناعي.'
            : 'Failed to run AI Update.',
      );
      setTimeout(() => setFailoverToast(null), 5000);
    } finally {
      setGameAiUpdateBusy(false);
    }
  }, [
    activeGame,
    activeExploreMap,
    activeExploreMarkers,
    activePortalQuestions,
    adSlots,
    adsConfig,
    catalogOrder,
    gameAiUpdateBusy,
    mergedGames,
    newsItems,
    refreshLocalCatalog,
    uiLang,
    user,
  ]);

  const handleGamePageAutoImportUrl = useCallback(
    async (rawUrl: string) => {
      if (
        activeGame.mode === 'tactical_fcs' ||
        activeGame.id === 'arma_reforger' ||
        gameUrlImportBusy
      ) {
        return;
      }
      setGameUrlImportBusy(true);
      try {
        const res = await autoImportGameFromUrl({
          url: rawUrl,
          currentGames: mergedGames,
          catalogOrder,
          adSlots,
          adsConfig,
          newsItems,
          user,
        });
        refreshLocalCatalog();
        if (res.game.id && res.game.id !== 'arma_reforger') {
          setActiveGameId(res.game.id);
          saveActiveGameId(res.game.id);
          setSelectedMapByGame((prev) => ({ ...prev, [res.game.id]: res.mapConfig.mapId }));
          saveScopedJson(res.game.id, 'shell', 'active_map', res.mapConfig.mapId);
        }
        setFailoverToast(
          uiLang === 'ar'
            ? `تم فك الرابط واستيراد ${res.markersAdded} موقعاً في ${res.game.nameAr || res.game.name}.`
            : `URL unwrapped and imported ${res.markersAdded} spot(s) into ${res.game.name}.`,
        );
        setTimeout(() => setFailoverToast(null), 5000);
      } finally {
        setGameUrlImportBusy(false);
      }
    },
    [
      activeGame.id,
      activeGame.mode,
      adSlots,
      adsConfig,
      catalogOrder,
      gameUrlImportBusy,
      mergedGames,
      newsItems,
      refreshLocalCatalog,
      uiLang,
      user,
    ],
  );

  const totalVisitsCount = Math.max(localVisitsCount, cloudVisitsCount);

  const showTopBarForWorkspace =
    !focusMode && (activeGame.mode === 'tactical_fcs' || activeExploreUi.showTopBar);

  return (
    <div
      style={activeThemeVars}
      className="relative flex flex-col h-dvh w-screen overflow-hidden bg-[#060911] font-sans"
      dir={isRtlLocale(uiLang) ? 'rtl' : 'ltr'}
    >
      <FirebaseErrorBoundary lang={uiLang} onFullReset={handleSafePlatformReset}>
        {showLanding ? (
          <LandingPage
            lang={uiLang}
            onSelectLang={handleSelectLang}
            games={visibleCatalogGames}
            newsItems={newsItems}
            lastGameName={activeGameName}
            lastMapName={activeMapName}
            lastAccentColor={activeAccent}
            savedCoords={savedLandingCoords}
            adSlots={adSlots}
            dismissedAdIds={dismissedAdIds}
            onDismissAd={handleDismissAd}
            onEnterHub={() => {
              setShowLanding(false);
              setIsHubOpen(true);
            }}
            onResumeLastMap={() => {
              setShowLanding(false);
              setIsHubOpen(false);
            }}
            onQuickJumpGame={handleQuickJumpFromLanding}
            onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
            onOpenAdmin={() => setAdminModal({ open: true, tab: 'controls' })}
            user={user}
            globalAppConfig={globalAppConfig}
            hideAdminGate={isNonAdminUser}
          />
        ) : (
          <>
            {/* Persistent Minimal 2039 Spatial Glass Top Bar */}
            {showTopBarForWorkspace && (
              <GlassTopBar
                gameName={activeGameName}
                mapName={activeMapName}
                accentColor={activeTheme.accent}
                themeTokens={activeTheme}
                lang={uiLang}
                onSelectLang={handleSelectLang}
                onOpenGameHub={() => setIsHubOpen(true)}
                onOpenLanding={() => setShowLanding(true)}
                isOwner={isOwner}
                onOpenAdmin={() => setAdminModal({ open: true, tab: 'controls' })}
                searchItems={searchItems}
                onSelectSearchResult={handleSelectSearchResult}
                globalSearchItems={globalSearchItems}
                onSelectGlobalResult={handleJumpToSpot}
                onOpenCommandSearch={() => setIsGlobalSearchOpen(true)}
                focusMode={focusMode}
                onToggleFocusMode={handleToggleFocusMode}
                showSearchBar={globalAppConfig.topSearchBarEnabled}
              />
            )}

            {/* Optional Slim Top Ad Strip (Never covers map canvas) */}
            {!focusMode && (
              <AdBannerBar
                ads={adSlots}
                config={adsConfig}
                variant="top_strip"
                lang={uiLang}
                dismissedIds={dismissedAdIds}
                onDismiss={handleDismissAd}
              />
            )}

            {authError && !isHubOpen && !adminModal.open && (
              <div className="fixed top-16 inset-x-3 sm:inset-x-auto sm:end-4 sm:max-w-sm z-[1150] rounded-xl bg-rose-950/95 backdrop-blur-md border border-rose-500/40 px-3.5 py-2 text-xs text-rose-200 flex items-center justify-between gap-3 shadow-xl">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={() => setAuthError(null)}
                  className="underline text-rose-300 shrink-0 cursor-pointer"
                >
                  {t.dismissLabel}
                </button>
              </div>
            )}

            {/* Slim 5-Tab Portal Navigation for Non-Arma Games */}
            {!focusMode && activeGame.mode === 'community_explore' && (
              <GamePortalTabBar
                activeTab={portalTab}
                onSelectTab={setPortalTab}
                lang={uiLang}
                themeTokens={activeTheme}
                showTopBar={showTopBarForWorkspace}
                secretsCount={(activeGame.secrets?.length || 0) + activeExploreMarkers.length}
                qaCount={activePortalQuestions.length}
                sectionsConfig={globalAppConfig.sections}
              />
            )}

            {failoverToast && (
              <div
                role="status"
                aria-live="polite"
                className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[1065] rounded-xl bg-slate-900/95 border border-amber-400/50 text-amber-200 px-4 py-2 text-xs font-semibold shadow-xl max-w-[92vw] text-center backdrop-blur-md animate-fade-in"
              >
                {failoverToast}
              </div>
            )}

            {/* Full-Screen Isolated Game Workspaces */}
            <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
              {activeGame.mode === 'tactical_fcs' ? (
                <ArmaReforgerWorkspace
                  langOverride={uiLang === 'ar' ? 'ar' : 'en'}
                  onLanguageChange={(next) => handleSelectLang(next)}
                  platformLang={uiLang}
                  onSelectPlatformLang={handleSelectLang}
                  themeTokens={activeTheme}
                  externalTerrainId={activeArmaTerrainId}
                  onTerrainChange={setActiveArmaTerrainId}
                  focusRequest={armaFocusRequest}
                  onSearchItemsChange={setArmaSearchItems}
                />
              ) : portalTab === 'secrets' ? (
                <SecretsTabView
                  activeGame={activeGame}
                  markers={activeExploreMarkers}
                  lang={uiLang}
                  themeTokens={activeTheme}
                  onSecretsUpdated={refreshLocalCatalog}
                  canUseAiTools={isOwner && globalAppConfig.aiToolsEnabled}
                  onViewOnMap={(target) => {
                    if (target.mapId && activeGame.maps?.some((m) => m.mapId === target.mapId)) {
                      setSelectedMapByGame((prev) => ({ ...prev, [activeGame.id]: target.mapId }));
                      saveScopedJson(activeGame.id, 'shell', 'active_map', target.mapId);
                    }
                    setPortalTab('maps');
                    setExploreFocusRequest({
                      markerId: target.markerId,
                      x: target.x,
                      z: target.z,
                      seq: Date.now() + Math.random(),
                    });
                  }}
                />
              ) : portalTab === 'settings' ? (
                <SettingsGuideTabView
                  activeGame={activeGame}
                  lang={uiLang}
                  themeTokens={activeTheme}
                />
              ) : portalTab === 'news' ? (
                <GameNewsTabView
                  activeGame={activeGame}
                  newsItems={newsItems}
                  games={visibleCatalogGames}
                  lang={uiLang}
                  onOpenMaps={() => setPortalTab('maps')}
                  onOpenSecrets={() => setPortalTab('secrets')}
                  isOwner={isOwner && globalAppConfig.aiToolsEnabled}
                  aiRefreshing={portalNewsAiBusy}
                  onAiRefreshNews={async () => {
                    if (portalNewsAiBusy || activeGame.id === 'arma_reforger') return;
                    setPortalNewsAiBusy(true);
                    try {
                      const items = await generateGameNewsWithGemini({
                        gameId: activeGame.id,
                        gameName: activeGameName,
                        topicPrompt: 'Latest secret spots, rare vehicles, and map discoveries',
                        count: 2,
                      });
                      const saved = saveLocalNewsItems([...items, ...loadLocalNewsItems()]);
                      setLocalNews(saved);
                      if (user && isFirestoreCloudEnabled()) {
                        await saveNewsFeedToCloud(saved, user).catch(() => {});
                      }
                      setFailoverToast(
                        uiLang === 'ar'
                          ? `نشر وكيل الأخبار ${items.length} تحديثاً جديداً.`
                          : `News AI published ${items.length} fresh updates.`,
                      );
                      setTimeout(() => setFailoverToast(null), 3500);
                    } catch (err) {
                      setFailoverToast(
                        err instanceof Error ? err.message : 'News refresh failed.',
                      );
                      setTimeout(() => setFailoverToast(null), 4000);
                    } finally {
                      setPortalNewsAiBusy(false);
                    }
                  }}
                />
              ) : portalTab === 'qa' ? (
                <GameQaTabView
                  activeGame={activeGame}
                  questions={activePortalQuestions}
                  lang={uiLang}
                  themeTokens={activeTheme}
                  user={user}
                  helpfulVotedIds={helpfulQuestionIds}
                  isOwner={isOwner && globalAppConfig.aiToolsEnabled}
                  aiDraftingId={portalQaAiBusyId}
                  onAiDraftAnswer={async (q) => {
                    if (portalQaAiBusyId || activeGame.id === 'arma_reforger') return;
                    setPortalQaAiBusyId(q.id);
                    try {
                      const answerText = await draftQuestionAnswerWithGemini({
                        gameName: activeGameName,
                        question: q.question,
                        locale: uiLang,
                      });
                      if (
                        q.sourceScope === 'cloud' &&
                        resolveActiveBackendProvider() === 'firebase' &&
                        isFirestoreCloudEnabled() &&
                        user
                      ) {
                        await addCloudGameAnswer(q.id, answerText, user, {
                          isVerified: true,
                          isAiAssisted: true,
                        });
                      } else {
                        const next = addAnswerToLocalQuestion({
                          gameId: activeGame.id,
                          questionId: q.id,
                          text: answerText,
                          authorName: uiLang === 'ar' ? 'المساعد التكتيكي (AI)' : 'Atlas AI Guide',
                          authorUid: user?.uid || 'owner_ai',
                          isVerified: true,
                          isAiAssisted: true,
                        });
                        setLocalQuestions(next);
                      }
                    } catch (err) {
                      setFailoverToast(
                        err instanceof Error ? err.message : 'AI answer generation failed.',
                      );
                      setTimeout(() => setFailoverToast(null), 4000);
                    } finally {
                      setPortalQaAiBusyId(null);
                    }
                  }}
                  onAskQuestion={async (questionText) => {
                    let targetQuestion: GameQuestionRecord;
                    if (resolveActiveBackendProvider() === 'firebase' && isFirestoreCloudEnabled() && user) {
                      const createdId = await createCloudGameQuestion(activeGame.id, questionText, user);
                      targetQuestion = {
                        id: createdId,
                        gameId: activeGame.id,
                        question: questionText,
                        authorUid: user.uid,
                        authorName: user.displayName || 'Explorer',
                        answers: [],
                        helpfulCount: 0,
                        createdAtMs: Date.now(),
                        updatedAtMs: Date.now(),
                        sourceScope: 'cloud',
                      };
                    } else {
                      targetQuestion = addVisitorQuestion({
                        gameId: activeGame.id,
                        question: questionText,
                        authorName: user?.displayName || undefined,
                        authorUid: user?.uid || getOrCreateVisitorUid(),
                      });
                      setLocalQuestions(loadLocalGameQuestions(activeGame.id));
                    }

                    if (activeGame.id !== 'arma_reforger' && isAiAutopilotReady('autoReplyQa')) {
                      void autoReplyToQuestionWithGemini({
                        question: targetQuestion,
                        gameName: activeGameName,
                        locale: uiLang,
                        user,
                      }).then((res) => {
                        if (res.ok) {
                          setLocalQuestions(loadLocalGameQuestions(activeGame.id));
                          setFailoverToast(
                            uiLang === 'ar'
                              ? 'نشر المدير الذكي (AI) إجابة فورية على استفسارك'
                              : 'AI Director published an automatic answer',
                          );
                          setTimeout(() => setFailoverToast(null), 3500);
                        }
                      });
                    }
                  }}
                  onPostAnswer={async (questionId, answerText) => {
                    const target = activePortalQuestions.find((q) => q.id === questionId);
                    if (
                      target?.sourceScope === 'cloud' &&
                      resolveActiveBackendProvider() === 'firebase' &&
                      isFirestoreCloudEnabled() &&
                      user
                    ) {
                      await addCloudGameAnswer(questionId, answerText, user);
                    } else {
                      const next = addAnswerToLocalQuestion({
                        gameId: activeGame.id,
                        questionId,
                        text: answerText,
                        authorName: user?.displayName || undefined,
                        authorUid: user?.uid || getOrCreateVisitorUid(),
                      });
                      setLocalQuestions(next);
                    }
                  }}
                  onUpvoteQuestion={async (questionId) => {
                    if (helpfulQuestionIds.includes(questionId)) return;
                    const nextVotes = [...helpfulQuestionIds, questionId];
                    setHelpfulQuestionIds(nextVotes);
                    saveScopedJson(activeGame.id, 'portal', 'qa_helpful', nextVotes);

                    const target = activePortalQuestions.find((q) => q.id === questionId);
                    if (
                      target?.sourceScope === 'cloud' &&
                      resolveActiveBackendProvider() === 'firebase' &&
                      isFirestoreCloudEnabled()
                    ) {
                      await upvoteCloudGameQuestion(questionId);
                    }
                  }}
                />
              ) : activeExploreMap && resolvedExploreMapConfig ? (
                resolvedExploreMapConfig.sourceType === 'maplibre_vector' ||
                activeGame.id === 'gta6' ? (
                  <OpenGta6MapLibreWorkspace
                    key={`maplibre:${activeExploreMapKey}:${exploreRefreshNonce}`}
                    mapConfig={resolvedExploreMapConfig}
                    lang={uiLang}
                    user={user}
                    onRequestSignIn={handleSignIn}
                    focusRequest={exploreFocusRequest}
                    onMarkersChange={setActiveExploreMarkers}
                    activeGame={activeGame}
                    themeTokens={activeTheme}
                    exploreUi={activeExploreUi}
                    onUpdateExploreUi={handleUpdateExploreUi}
                    onQuickShowAll={handleExploreQuickShowAll}
                    onQuickMapOnly={handleExploreQuickMapOnly}
                    onQuickRestoreDefault={handleExploreQuickRestoreDefault}
                    onSelectPlatformLang={handleSelectLang}
                    hasPortalTabs={!focusMode}
                    onViewportChange={({ centerX, centerZ, zoom }) => {
                      syncSessionToUrl({
                        inWorkspace: !showLanding,
                        gameId: activeGame.id,
                        mapId: resolvedExploreMapConfig.mapId,
                        tab: portalTab,
                        centerX,
                        centerZ,
                        zoom,
                      });
                    }}
                  />
                ) : isNextProfile &&
                  resolvedExploreMapConfig.sourceType !== 'iframe_embed' &&
                  !nextFallbackByMapKey[activeExploreMapKey] ? (
                  <UnifiedNextMapLibreWorkspace
                    key={`next-unified:${activeExploreMapKey}:${exploreRefreshNonce}`}
                    mapConfig={resolvedExploreMapConfig}
                    lang={uiLang}
                    user={user}
                    onRequestSignIn={handleSignIn}
                    focusRequest={exploreFocusRequest}
                    onMarkersChange={setActiveExploreMarkers}
                    activeGame={activeGame}
                    themeTokens={activeTheme}
                    exploreUi={activeExploreUi}
                    onUpdateExploreUi={handleUpdateExploreUi}
                    onQuickShowAll={handleExploreQuickShowAll}
                    onQuickMapOnly={handleExploreQuickMapOnly}
                    onQuickRestoreDefault={handleExploreQuickRestoreDefault}
                    onSelectPlatformLang={handleSelectLang}
                    hasPortalTabs={!focusMode}
                    focusMode={focusMode}
                    onToggleFocusMode={handleToggleFocusMode}
                    onFallbackToStable={() => {
                      if (!activeExploreMapKey) return;
                      setNextFallbackByMapKey((prev) => ({
                        ...prev,
                        [activeExploreMapKey]: true,
                      }));
                    }}
                    onViewportChange={({ centerX, centerZ, zoom }) => {
                      syncSessionToUrl({
                        inWorkspace: !showLanding,
                        gameId: activeGame.id,
                        mapId: resolvedExploreMapConfig.mapId,
                        tab: portalTab,
                        centerX,
                        centerZ,
                        zoom,
                      });
                    }}
                  />
                ) : resolvedExploreMapConfig.sourceType === 'iframe_embed' &&
                  !isBlockedExternalEmbedSite(resolvedExploreMapConfig.sourceUrl || '') &&
                  !iframeBypassedByMapKey[activeExploreMapKey] ? (
                  <IframeMapWorkspace
                    key={`iframe:${activeExploreMapKey}:${exploreRefreshNonce}`}
                    mapConfig={resolvedExploreMapConfig}
                    lang={uiLang}
                    user={user}
                    onRequestSignIn={handleSignIn}
                    focusRequest={exploreFocusRequest}
                    onMarkersChange={setActiveExploreMarkers}
                    activeGame={activeGame}
                    themeTokens={activeTheme}
                    exploreUi={activeExploreUi}
                    onUpdateExploreUi={handleUpdateExploreUi}
                    onQuickShowAll={handleExploreQuickShowAll}
                    onQuickMapOnly={handleExploreQuickMapOnly}
                    onQuickRestoreDefault={handleExploreQuickRestoreDefault}
                    onSelectPlatformLang={handleSelectLang}
                    hasPortalTabs={!focusMode}
                    onFailoverToInteractive={() => {
                      if (!activeExploreMapKey) return;
                      const hasInteractiveFallback = Boolean(
                        resolvedExploreMapConfig.fallbackMapUrl ||
                          (resolvedExploreMapConfig.backupSources || []).some(
                            (b) => b.sourceType !== 'iframe_embed',
                          ),
                      );
                      if (!hasInteractiveFallback) return;
                      setIframeBypassedByMapKey((prev) => ({
                        ...prev,
                        [activeExploreMapKey]: true,
                      }));
                    }}
                  />
                ) : (
                  <CommunityExploreMap
                    key={`${resolvedExploreMapConfig.gameId}:${resolvedExploreMapConfig.mapId}:${resolvedExploreMapConfig.updatedAtMs || 0}:${exploreRefreshNonce}`}
                    mapConfig={resolvedExploreMapConfig}
                    lang={uiLang}
                    user={user}
                    onRequestSignIn={handleSignIn}
                    focusRequest={exploreFocusRequest}
                    onMarkersChange={setActiveExploreMarkers}
                    activeGame={activeGame}
                    themeTokens={activeTheme}
                    exploreUi={activeExploreUi}
                    onUpdateExploreUi={handleUpdateExploreUi}
                    onQuickShowAll={handleExploreQuickShowAll}
                    onQuickMapOnly={handleExploreQuickMapOnly}
                    onQuickRestoreDefault={handleExploreQuickRestoreDefault}
                    onSelectPlatformLang={handleSelectLang}
                    onAiUpdateNow={handleGamePageAiUpdateNow}
                    aiUpdateBusy={gameAiUpdateBusy}
                    onAutoImportUrl={handleGamePageAutoImportUrl}
                    urlImportBusy={gameUrlImportBusy}
                    hasPortalTabs={!focusMode}
                    focusMode={focusMode}
                    onToggleFocusMode={handleToggleFocusMode}
                    globalAppConfig={globalAppConfig}
                    isOwner={isOwner}
                    onEscalateToEmbed={(embedUrl) => {
                      if (
                        !activeExploreMapKey ||
                        activeGame.id === 'gta6' ||
                        isBlockedExternalEmbedSite(embedUrl)
                      ) {
                        return;
                      }
                      setEscalatedEmbedByMapKey((prev) => ({
                        ...prev,
                        [activeExploreMapKey]: embedUrl,
                      }));
                    }}
                    onViewportChange={({ centerX, centerZ, zoom }) => {
                      syncSessionToUrl({
                        inWorkspace: !showLanding,
                        gameId: activeGame.id,
                        mapId: resolvedExploreMapConfig.mapId,
                        tab: portalTab,
                        centerX,
                        centerZ,
                        zoom,
                      });
                    }}
                  />
                )
              ) : (
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#070b11]">
                  <div className="max-w-5xl mx-auto space-y-4">
                    <UnifiedGameMapCanvas
                      mapData={buildUnifiedMapPayload({
                        game: activeGame,
                        mapConfig: null,
                        markers: activeExploreMarkers,
                        lang: uiLang === 'tr' ? 'en' : uiLang,
                      })}
                      lang={uiLang === 'tr' ? 'en' : uiLang}
                      heightClassName="h-[58vh] min-h-[380px]"
                      showFilterBar={globalAppConfig.filterBarEnabled}
                      showAiControls={false}
                      onMapChange={(updated) => {
                        saveUnifiedGameMap(updated);
                        persistDiscoveredSecretsToGameStores({
                          gameId: activeGame.id,
                          mapId: updated.mapId || 'main',
                          items: updated.markers,
                          coordWidth: updated.coordWidth,
                          coordHeight: updated.coordHeight,
                        });
                        refreshLocalCatalog();
                      }}
                    />
                    {isOwner && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setAdminModal({ open: true, tab: 'maps', gameId: activeGame.id })
                          }
                          style={{
                            backgroundColor: activeTheme.accent,
                            color: '#090d14',
                            borderRadius: activeTheme.radiusControl,
                          }}
                          className="min-h-[40px] px-4 hover:opacity-90 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{t.addFirstMap}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Optional Slim Dismissible Bottom Ad Strip (Never covers map canvas) */}
            <AdBannerBar
              ads={adSlots}
              config={adsConfig}
              variant="bottom_strip"
              lang={uiLang}
              dismissedIds={dismissedAdIds}
              onDismiss={handleDismissAd}
            />
          </>
        )}

        {/* Game Hub Drawer / Modal */}
        <GameHubModal
          isOpen={isHubOpen}
          onClose={() => setIsHubOpen(false)}
          games={visibleCatalogGames}
          newsItems={newsItems}
          activeGameId={activeGame.id}
          activeArmaTerrainId={activeArmaTerrainId}
          activeExploreMapId={activeExploreMap?.mapId || ''}
          onSelectArmaTerrain={handleSelectArmaTerrain}
          onSelectExploreMap={handleSelectExploreMap}
          onQuickJumpGame={handleQuickJumpFromLanding}
          adsConfig={adsConfig}
          adSlots={adSlots}
          lang={uiLang}
          onSelectLang={handleSelectLang}
          user={user}
          authBusy={authBusy}
          authError={authError}
          onClearAuthError={() => setAuthError(null)}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
        />

        {/* Owner-Only Control Panel + Analytics + Ad Manager + AI/News + GitHub Auto-Sync */}
        <PlatformAdminModal
          isOpen={adminModal.open}
          onClose={handleCloseAdminModal}
          initialTab={adminModal.tab}
          initialGameId={adminModal.gameId}
          games={mergedGames}
          customMaps={allCustomMaps}
          catalogOrder={catalogOrder}
          activeGameId={activeGame.id}
          activeMapId={
            activeGame.mode === 'tactical_fcs'
              ? activeArmaTerrainId
              : activeExploreMap?.mapId || ''
          }
          activeExploreMap={activeGame.mode === 'tactical_fcs' ? null : activeExploreMap}
          activeMapMarkers={
            activeGame.mode === 'tactical_fcs' ? [] : activeExploreMarkers
          }
          newsItems={newsItems}
          onNewsItemsChange={(nextLocal) => setLocalNews(nextLocal)}
          adsConfig={adsConfig}
          adSlots={adSlots}
          visitsCount={totalVisitsCount}
          onAdsConfigChange={(next) => {
            setAdsConfig(next);
            setDismissedAdIds([]);
          }}
          onAdSlotsChange={(nextSlots) => {
            setAdSlots(nextSlots);
            setDismissedAdIds([]);
          }}
          lang={uiLang}
          user={user}
          serverAdminSession={serverAdminSession}
          onServerAdminLogin={setServerAdminSession}
          authError={authError}
          onClearAuthError={() => setAuthError(null)}
          onRequestSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSelectExploreMap={handleSelectExploreMap}
          onOrderChanged={setCatalogOrder}
          onLocalCatalogChange={refreshLocalCatalog}
          questions={activePortalQuestions}
          globalAppConfig={globalAppConfig}
          onUpdateGlobalAppConfig={async (nextCfg) => {
            setGlobalAppConfig(nextCfg);
            await saveGlobalAppConfig(nextCfg, user);
          }}
          userRole={userRole}
          onRunAiUpdateNow={handleGamePageAiUpdateNow}
          aiUpdateBusy={gameAiUpdateBusy}
        />
        {showPasswordReset && (
          <CustomPasswordReset
            lang={uiLang}
            onDone={(openLoginGate) => {
              setShowPasswordReset(false);
              if (openLoginGate) {
                setShowLanding(false);
                setIsHubOpen(false);
                setAdminModal({ open: true, tab: 'controls' });
              }
            }}
          />
        )}
        {!adminModal.open && !isHubOpen && (
          <SpatialQuickDock
            lang={uiLang}
            games={visibleCatalogGames}
            activeGameId={activeGame.id}
            activeMapId={
              activeGame.mode === 'tactical_fcs'
                ? activeArmaTerrainId
                : activeExploreMap?.mapId || ''
            }
            inWorkspace={!showLanding}
            focusMode={focusMode}
            onToggleFocusMode={handleToggleFocusMode}
            onSelectGame={(gameId, mapId) => {
              const target = visibleCatalogGames.find((g) => g.id === gameId);
              if (!target) return;
              if (target.mode === 'tactical_fcs') {
                handleSelectArmaTerrain(activeArmaTerrainId);
              } else {
                handleSelectExploreMap(gameId, mapId || target.maps?.[0]?.mapId || 'main');
              }
            }}
            onSelectArmaTerrain={handleSelectArmaTerrain}
            onJumpToSpot={handleJumpToSpot}
            globalSearchItems={globalSearchItems}
            isSearchModalOpen={isGlobalSearchOpen}
            onSetSearchModalOpen={setIsGlobalSearchOpen}
            accentColor={activeTheme.accent}
            dockEnabled={globalAppConfig.bottomQuickDockEnabled}
          />
        )}
        <OfflineIndicator lang={uiLang} />
      </FirebaseErrorBoundary>
    </div>
  );
}
