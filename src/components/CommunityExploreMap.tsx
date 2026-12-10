import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  XCircle,
  MapPin,
  Plus,
  X,
  RotateCcw,
  Trash2,
  AlertCircle,
  ShieldCheck,
  Clock,
  HelpCircle,
  LogIn,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Pin,
  Navigation,
  MessageSquare,
  Send,
  Upload,
  Image as ImageIcon,
  ShieldAlert,
  Route as RouteIcon,
  Award,
  ChevronLeft,
  ChevronRight,
  Ruler,
  Minus,
  Link2,
  Sparkles,
  Search,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
} from 'lucide-react';
import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExplorationRoute,
  ExploreMapConfig,
  ExploreQuickUiSettings,
  GameDefinition,
  GameThemeTokens,
  LocalizedTextMap,
  MarkerTipRecord,
  MarkerVerificationStatus,
  PlatformLocale,
  VoteChoice,
} from '../types';
import {
  DEFAULT_EXPLORE_QUICK_UI,
  getThemeCssVariables,
  resolveGameTheme,
} from '../services/gameThemeService';
import { ThreeDotMenu } from './ThreeDotMenu';
import { CATEGORY_META_BY_ID, COMMUNITY_CATEGORIES } from '../data/games';
import {
  getCategoryLabel,
  getPlatformText,
  isRtlLocale,
  pickLocalizedText,
} from '../i18n';
import {
  checkBrowserSubmissionRateLimit,
  evaluateMarkerSubmissionRules,
} from '../services/aiModeratorService';
import { uploadImageWithWebpAndCdn } from '../services/storageMeshService';
import {
  getMarkerVerificationStatus,
  loadFoundMarkerIds,
  loadScopedJson,
  saveScopedJson,
  shouldAutoDeleteMarker,
  toggleFoundMarkerId,
} from '../services/gameIsolation';
import {
  castSingleVote,
  createCloudExplorationRoute,
  createCloudMarkerTip,
  createCommunityMarker,
  deleteCloudExplorationRoute,
  deleteOwnCommunityMarker,
  getUserVoteForMarker,
  subscribeToExplorationRoutes,
  subscribeToMapMarkers,
  subscribeToMarkerTips,
} from '../services/communityMarkersService';
import { resolveMapRenderUrl } from '../services/platformCatalogService';
import {
  resolveBestMapSourceWithFallback,
  validateMarkerImageUrl,
} from '../services/mapImageService';
import {
  emitCircuitFailover,
  recordProviderFailure,
  recordProviderSuccess,
} from '../services/multiSourceService';
import {
  fetchGameMapPackage,
  mergePackageIntoMapConfig,
} from '../services/silentMapImporter';
import {
  autoAuditPendingMarkers,
  isAiAutopilotReady,
} from '../services/aiAutopilotService';
import { isOwnerAdminEmail, resolveActiveBackendProvider } from '../config/backendConfig';
import { suggestMarkersAndSourcesWithGemini } from '../services/geminiAdminService';
import { resolveChannelKeyCandidates } from '../services/strictIsolatedAgentHub';
import {
  importGameDataFromUrl,
  loadUnifiedGameMap,
  saveImportUrlForGame,
  UnifiedGameMapPayload,
} from '../services/urlAutoImporter';
import {
  addVisitorMarker,
  addVisitorRoute,
  addVisitorTip,
  computeExplorerLeaderboard,
  deleteVisitorMarker,
  deleteVisitorRoute,
  fetchMultiSourceMapFeeds,
  generateMathCaptcha,
  getMarkerCooldownRemainingMs,
  getOrCreateVisitorUid,
  hideStaticMarker,
  importVisitorMarkersBatch,
  incrementLocalAutoDeletedCount,
  loadHiddenStaticMarkerIds,
  loadOwnerGeminiKey,
  loadPinnedStaticMarkerOverrides,
  loadVisitorMarkers,
  loadVisitorRoutes,
  loadVisitorTips,
  loadVisitorVotes,
  markMarkerSubmittedNow,
  MathCaptchaChallenge,
  mergeExplorationRoutes,
  mergeMapMarkers,
  resolveRelativeAssetUrl,
  toggleVisitorVote,
  updateVisitorMarker,
} from '../services/staticDataService';
import {
  createSupabaseMarker,
  fetchSupabaseMapMarkers,
  updateSupabaseMarkerVoteCounts,
} from '../services/supabaseAdapter';

export interface ExploreFocusRequest {
  markerId?: string;
  x: number;
  z: number;
  seq: number;
}

interface CommunityExploreMapProps {
  mapConfig: ExploreMapConfig;
  lang: PlatformLocale;
  user: User | null;
  onRequestSignIn: () => Promise<User | null>;
  focusRequest?: ExploreFocusRequest | null;
  onMarkersChange?: (markers: CommunityMarkerRecord[]) => void;
  activeGame?: GameDefinition;
  themeTokens?: GameThemeTokens;
  exploreUi?: ExploreQuickUiSettings;
  onUpdateExploreUi?: (patch: Partial<ExploreQuickUiSettings>) => void;
  onQuickShowAll?: () => void;
  onQuickMapOnly?: () => void;
  onQuickRestoreDefault?: () => void;
  onSelectPlatformLang?: (next: PlatformLocale) => void;
  hasPortalTabs?: boolean;
}

interface ExploreFilters {
  categories?: CommunityMarkerCategory[];
  category?: CommunityMarkerCategory | 'all';
  status: MarkerVerificationStatus | 'all';
}

const ALL_CATEGORY_IDS: CommunityMarkerCategory[] = COMMUNITY_CATEGORIES.map((c) => c.id);

const DEFAULT_FILTERS: ExploreFilters = {
  categories: ALL_CATEGORY_IDS,
  category: 'all',
  status: 'all',
};

function resolveSelectedCategories(filters: ExploreFilters): CommunityMarkerCategory[] {
  if (Array.isArray(filters.categories)) {
    return filters.categories;
  }
  if (filters.category && filters.category !== 'all') {
    return [filters.category];
  }
  return ALL_CATEGORY_IDS;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const CommunityExploreMap: React.FC<CommunityExploreMapProps> = ({
  mapConfig,
  lang,
  user,
  onRequestSignIn,
  focusRequest,
  onMarkersChange,
  activeGame,
  themeTokens: externalThemeTokens,
  exploreUi,
  onUpdateExploreUi,
  onQuickShowAll,
  onQuickMapOnly,
  onQuickRestoreDefault,
  onSelectPlatformLang,
  hasPortalTabs = false,
}) => {
  const isAr = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const ui = exploreUi || DEFAULT_EXPLORE_QUICK_UI;
  const effectiveTheme = useMemo(
    () =>
      externalThemeTokens ||
      resolveGameTheme(
        activeGame || {
          id: mapConfig.gameId,
          mode: 'community_explore',
        },
      ),
    [externalThemeTokens, activeGame, mapConfig.gameId],
  );
  const themeVars = useMemo(() => getThemeCssVariables(effectiveTheme), [effectiveTheme]);
  const gameDisplayName = activeGame
    ? pickLocalizedText({ en: activeGame.name, ar: activeGame.nameAr }, lang, activeGame.name)
    : mapConfig.gameId;
  const dateLocale =
    lang === 'ar'
      ? 'ar-EG'
      : lang === 'fr'
      ? 'fr-FR'
      : lang === 'es'
      ? 'es-ES'
      : lang === 'tr'
      ? 'tr-TR'
      : lang === 'ru'
      ? 'ru-RU'
      : 'en-US';
  const mapTitle = pickLocalizedText({ en: mapConfig.name, ar: mapConfig.nameAr }, lang, mapConfig.name);
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const rulerLayerRef = useRef<L.LayerGroup | null>(null);
  const boundsRef = useRef<L.LatLngBounds | null>(null);
  const baseZoomRef = useRef<number>(0);

  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState<boolean>(false);
  const [isMyMarkersOnly, setIsMyMarkersOnly] = useState<boolean>(false);
  const [isRulerActive, setIsRulerActive] = useState<boolean>(false);
  const [rulerPoints, setRulerPoints] = useState<Array<{ x: number; z: number }>>([]);
  const isOwner = Boolean(user && isOwnerAdminEmail(user.email));
  const [urlImportOpen, setUrlImportOpen] = useState<boolean>(false);
  const [quickImportUrl, setQuickImportUrl] = useState<string>('');
  const [quickImportMode, setQuickImportMode] = useState<'secrets' | 'map' | 'both'>('both');
  const [quickImportBusy, setQuickImportBusy] = useState<boolean>(false);
  const [quickImportFeedback, setQuickImportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [quickFetchBusy, setQuickFetchBusy] = useState<boolean>(false);

  // OP.GG Sidebar, Search, Community Pins, Focus Mode, Fullscreen & Live Telemetry
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() =>
    loadScopedJson<boolean>(mapConfig.gameId, mapConfig.mapId, 'sidebar_open', true),
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isCommunityPinsOnly, setIsCommunityPinsOnly] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; z: number } | null>(null);
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  // Scoped per-game, per-map UI filter preferences + collapsible state + player "Found" tracker
  const [filters, setFilters] = useState<ExploreFilters>(() =>
    loadScopedJson<ExploreFilters>(mapConfig.gameId, mapConfig.mapId, 'filters', DEFAULT_FILTERS),
  );
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() =>
    loadScopedJson<boolean>(mapConfig.gameId, mapConfig.mapId, 'filters_open', false),
  );
  const [foundMarkerIds, setFoundMarkerIds] = useState<string[]>(() =>
    loadFoundMarkerIds(mapConfig.gameId, mapConfig.mapId),
  );
  const [isFoundOnly, setIsFoundOnly] = useState<boolean>(false);

  useEffect(() => {
    setFilters(
      loadScopedJson<ExploreFilters>(mapConfig.gameId, mapConfig.mapId, 'filters', DEFAULT_FILTERS),
    );
    setFiltersOpen(
      loadScopedJson<boolean>(mapConfig.gameId, mapConfig.mapId, 'filters_open', false),
    );
    setDesktopSidebarOpen(
      loadScopedJson<boolean>(mapConfig.gameId, mapConfig.mapId, 'sidebar_open', true),
    );
    setMobileDrawerOpen(false);
    setSearchQuery('');
    setIsCommunityPinsOnly(false);
    setFoundMarkerIds(loadFoundMarkerIds(mapConfig.gameId, mapConfig.mapId));
    setIsFoundOnly(false);
  }, [mapConfig.gameId, mapConfig.mapId]);

  const updateFilters = useCallback(
    (patch: Partial<ExploreFilters>) => {
      setFilters((prev) => {
        const next = { ...prev, ...patch };
        saveScopedJson(mapConfig.gameId, mapConfig.mapId, 'filters', next);
        return next;
      });
    },
    [mapConfig.gameId, mapConfig.mapId],
  );

  const toggleDesktopSidebar = useCallback(() => {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      saveScopedJson(mapConfig.gameId, mapConfig.mapId, 'sidebar_open', next);
      return next;
    });
  }, [mapConfig.gameId, mapConfig.mapId]);

  const toggleFiltersOpen = useCallback(() => {
    setFiltersOpen((prev) => {
      const next = !prev;
      saveScopedJson(mapConfig.gameId, mapConfig.mapId, 'filters_open', next);
      return next;
    });
  }, [mapConfig.gameId, mapConfig.mapId]);

  // Layered markers state: Static JSON base + Optional Cloud/Supabase + LocalStorage Visitor overlay
  const [staticMarkers, setStaticMarkers] = useState<CommunityMarkerRecord[]>([]);
  const [cloudMarkers, setCloudMarkers] = useState<CommunityMarkerRecord[]>([]);
  const [visitorMarkers, setVisitorMarkers] = useState<CommunityMarkerRecord[]>(() =>
    loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId),
  );
  const [visitorVotes, setVisitorVotes] = useState<Record<string, VoteChoice>>(() =>
    loadVisitorVotes(mapConfig.gameId, mapConfig.mapId),
  );
  const [hiddenStaticIds, setHiddenStaticIds] = useState<string[]>(() =>
    loadHiddenStaticMarkerIds(mapConfig.gameId, mapConfig.mapId),
  );
  const [pinnedOverrides, setPinnedOverrides] = useState<Record<string, boolean>>(() =>
    loadPinnedStaticMarkerOverrides(mapConfig.gameId, mapConfig.mapId),
  );
  const [loadingMarkers, setLoadingMarkers] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [imageReady, setImageReady] = useState<boolean>(false);
  const [imageFailed, setImageFailed] = useState<boolean>(false);
  const [dismissedFallbackNotice, setDismissedFallbackNotice] = useState<boolean>(false);
  const [sourceErrorMsg, setSourceErrorMsg] = useState<string | null>(null);
  const [fallbackIframeUrl, setFallbackIframeUrl] = useState<string | null>(null);

  // Interaction & rich form states
  const [isAddMode, setIsAddMode] = useState<boolean>(false);
  const [draftCoords, setDraftCoords] = useState<{ x: number; z: number } | null>(null);
  const [draftCategory, setDraftCategory] = useState<CommunityMarkerCategory>('secret');
  const [draftTitle, setDraftTitle] = useState<string>('');
  const [draftDescription, setDraftDescription] = useState<string>('');
  const [draftAccessGuide, setDraftAccessGuide] = useState<string>('');
  const [draftImageUrl, setDraftImageUrl] = useState<string>('');
  const [draftImageBusy, setDraftImageBusy] = useState<boolean>(false);
  const [captchaChallenge, setCaptchaChallenge] = useState<MathCaptchaChallenge>(() =>
    generateMathCaptcha(),
  );
  const [captchaInput, setCaptchaInput] = useState<string>('');
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(() =>
    Math.ceil(getMarkerCooldownRemainingMs() / 1000),
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [moderationToast, setModerationToast] = useState<string | null>(null);

  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [selectedImageBroken, setSelectedImageBroken] = useState<boolean>(false);
  const [userVotesByMarker, setUserVotesByMarker] = useState<Record<string, VoteChoice | null>>({});
  const [votingBusy, setVotingBusy] = useState<boolean>(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingBusy, setDeletingBusy] = useState<boolean>(false);

  // Community Tips state for selected marker
  const [cloudTips, setCloudTips] = useState<MarkerTipRecord[]>([]);
  const [localTips, setLocalTips] = useState<MarkerTipRecord[]>([]);
  const [tipInput, setTipInput] = useState<string>('');
  const [tipBusy, setTipBusy] = useState<boolean>(false);

  // Exploration Routes & Explorer Points state
  const [staticRoutes, setStaticRoutes] = useState<ExplorationRoute[]>([]);
  const [cloudRoutes, setCloudRoutes] = useState<ExplorationRoute[]>([]);
  const [visitorRoutes, setVisitorRoutes] = useState<ExplorationRoute[]>(() =>
    loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId),
  );
  const [routesOpen, setRoutesOpen] = useState<boolean>(false);
  const [explorersOpen, setExplorersOpen] = useState<boolean>(false);
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null);
  const [routeStepIdx, setRouteStepIdx] = useState<number>(0);
  const [routeDraftMode, setRouteDraftMode] = useState<boolean>(false);
  const [routeDraftIds, setRouteDraftIds] = useState<string[]>([]);
  const [routeDraftTitle, setRouteDraftTitle] = useState<string>('');
  const [routeDraftDesc, setRouteDraftDesc] = useState<string>('');
  const [routeSaving, setRouteSaving] = useState<boolean>(false);

  const markers = useMemo(
    () =>
      mergeMapMarkers(
        staticMarkers,
        cloudMarkers,
        visitorMarkers,
        visitorVotes,
        hiddenStaticIds,
        pinnedOverrides,
      ),
    [staticMarkers, cloudMarkers, visitorMarkers, visitorVotes, hiddenStaticIds, pinnedOverrides],
  );

  const routes = useMemo(
    () => mergeExplorationRoutes(staticRoutes, cloudRoutes, visitorRoutes),
    [staticRoutes, cloudRoutes, visitorRoutes],
  );

  const activeRoute = useMemo(
    () => routes.find((r) => r.id === activeRouteId) || null,
    [routes, activeRouteId],
  );

  const activeRouteStops = useMemo(() => {
    if (!activeRoute) return [];
    return activeRoute.markerIds
      .map((id) => markers.find((m) => m.id === id))
      .filter((m): m is CommunityMarkerRecord => Boolean(m));
  }, [activeRoute, markers]);

  const leaderboard = useMemo(() => computeExplorerLeaderboard(markers), [markers]);
  const myExplorerUid = user?.uid || getOrCreateVisitorUid();
  const myExplorerEntry = useMemo(
    () => leaderboard.find((e) => e.authorKey === myExplorerUid) || null,
    [leaderboard, myExplorerUid],
  );

  useEffect(() => {
    onMarkersChange?.(markers);
  }, [markers, onMarkersChange]);

  const selectedMarker = useMemo(
    () => markers.find((m) => m.id === selectedMarkerId) || null,
    [markers, selectedMarkerId],
  );

  const selectedCategories = useMemo(() => resolveSelectedCategories(filters), [filters]);
  const selectedCategorySet = useMemo(() => new Set(selectedCategories), [selectedCategories]);

  const activeFilterCount =
    (selectedCategories.length < ALL_CATEGORY_IDS.length ? 1 : 0) +
    (filters.status !== 'all' ? 1 : 0) +
    (isCommunityPinsOnly ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  // Cooldown ticker
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      const rem = Math.ceil(getMarkerCooldownRemainingMs() / 1000);
      setCooldownSeconds(rem);
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // 1. Load static JSON markers + LocalStorage visitor state + Optional Cloud/Supabase sync
  useEffect(() => {
    let cancelled = false;
    setLoadingMarkers(true);
    setLoadError(null);
    setSelectedMarkerId(null);
    setStaticMarkers([]);
    setCloudMarkers([]);
    setStaticRoutes([]);
    setCloudRoutes([]);
    setActiveRouteId(null);
    setRouteDraftMode(false);
    setRouteDraftIds([]);
    setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
    setVisitorRoutes(loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId));
    setVisitorVotes(loadVisitorVotes(mapConfig.gameId, mapConfig.mapId));
    setHiddenStaticIds(loadHiddenStaticMarkerIds(mapConfig.gameId, mapConfig.mapId));
    setPinnedOverrides(loadPinnedStaticMarkerOverrides(mapConfig.gameId, mapConfig.mapId));

    void fetchMultiSourceMapFeeds(
      mapConfig.gameId,
      mapConfig.mapId,
      mapConfig.dataFile,
      mapConfig.dataFiles,
    ).then((feed) => {
      if (!cancelled) {
        setStaticMarkers(feed.markers);
        setStaticRoutes(feed.routes || []);
        setLoadingMarkers(false);
      }
    });

    const provider = resolveActiveBackendProvider();
    let unsubscribeCloud: (() => void) | null = null;
    let unsubscribeRoutes: (() => void) | null = null;

    if (provider === 'supabase') {
      void fetchSupabaseMapMarkers(mapConfig.gameId, mapConfig.mapId)
        .then((items) => {
          if (!cancelled) {
            setCloudMarkers(items);
            setLoadingMarkers(false);
          }
        })
        .catch(() => {
          if (!cancelled) setLoadingMarkers(false);
        });
    } else if (provider === 'firebase') {
      unsubscribeCloud = subscribeToMapMarkers(
        mapConfig.gameId,
        mapConfig.mapId,
        (items) => {
          if (!cancelled) {
            setCloudMarkers(items);
            setLoadingMarkers(false);
          }
        },
        () => {
          // Graceful static fallback: keep static JSON + LocalStorage working smoothly
          if (!cancelled) setLoadingMarkers(false);
        },
      );
      unsubscribeRoutes = subscribeToExplorationRoutes(
        mapConfig.gameId,
        mapConfig.mapId,
        (items) => {
          if (!cancelled) setCloudRoutes(items);
        },
      );
    }

    return () => {
      cancelled = true;
      if (unsubscribeCloud) unsubscribeCloud();
      if (unsubscribeRoutes) unsubscribeRoutes();
    };
  }, [mapConfig.gameId, mapConfig.mapId, mapConfig.dataFile, mapConfig.dataFiles]);

  // Reset user vote cache when user signs out / changes account
  useEffect(() => {
    setUserVotesByMarker({});
  }, [user?.uid]);

  // Fetch user's vote and community tips for currently selected marker
  useEffect(() => {
    setSelectedImageBroken(false);
    setTipInput('');
    if (!selectedMarker) {
      setCloudTips([]);
      setLocalTips([]);
      return;
    }

    setLocalTips(loadVisitorTips(mapConfig.gameId, mapConfig.mapId, selectedMarker.id));

    let cancelled = false;
    let unsubTips = () => {};
    const provider = resolveActiveBackendProvider();

    if (selectedMarker.sourceScope === 'cloud' && provider === 'firebase') {
      unsubTips = subscribeToMarkerTips(selectedMarker.id, (tips) => {
        if (!cancelled) setCloudTips(tips);
      });
      if (user?.uid) {
        getUserVoteForMarker(selectedMarker.id, user.uid)
          .then((vote) => {
            if (!cancelled) {
              setUserVotesByMarker((prev) => ({ ...prev, [selectedMarker.id]: vote }));
            }
          })
          .catch(() => {
            // non-blocking
          });
      }
    } else {
      setCloudTips([]);
    }

    return () => {
      cancelled = true;
      unsubTips();
    };
  }, [selectedMarker, user?.uid, mapConfig.gameId, mapConfig.mapId]);

  // Filtered markers (including OP.GG multi-select categories, instant search, community pins & Found tracker)
  const foundSet = useMemo(() => new Set(foundMarkerIds), [foundMarkerIds]);

  const communityPinsCount = useMemo(
    () => markers.filter((m) => m.sourceScope !== 'static').length,
    [markers],
  );

  const filteredMarkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return markers.filter((m) => {
      if (isMyMarkersOnly && m.authorUid !== myExplorerUid) return false;
      if (isFoundOnly && !foundSet.has(m.id)) return false;
      if (isCommunityPinsOnly && m.sourceScope === 'static') return false;
      if (!selectedCategorySet.has(m.category)) return false;
      if (filters.status !== 'all') {
        const status = getMarkerVerificationStatus(m.confirmCount, m.rejectCount);
        if (status !== filters.status) return false;
      }
      if (q) {
        const locTitle = pickLocalizedText(m.localizedTitle as LocalizedTextMap | undefined, lang, m.title);
        const locDesc = pickLocalizedText(m.localizedDescription as LocalizedTextMap | undefined, lang, m.description);
        const haystack = `${m.title} ${locTitle} ${m.description} ${locDesc} ${m.accessGuide || ''} ${m.authorName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    markers,
    filters.status,
    selectedCategorySet,
    isMyMarkersOnly,
    myExplorerUid,
    isFoundOnly,
    foundSet,
    isCommunityPinsOnly,
    searchQuery,
    lang,
  ]);

  const handleToggleCategory = useCallback(
    (catId: CommunityMarkerCategory) => {
      const next = selectedCategorySet.has(catId)
        ? selectedCategories.filter((id) => id !== catId)
        : [...selectedCategories, catId];
      updateFilters({ categories: next, category: next.length === ALL_CATEGORY_IDS.length ? 'all' : next[0] || 'all' });
    },
    [selectedCategories, selectedCategorySet, updateFilters],
  );

  const handleSelectAllCategories = useCallback(() => {
    updateFilters({ categories: ALL_CATEGORY_IDS, category: 'all' });
  }, [updateFilters]);

  const handleDeselectAllCategories = useCallback(() => {
    updateFilters({ categories: [], category: 'all' });
  }, [updateFilters]);

  const handleToggleFoundMarker = useCallback(
    (markerId: string) => {
      const res = toggleFoundMarkerId(mapConfig.gameId, mapConfig.mapId, markerId);
      setFoundMarkerIds(res.foundIds);
    },
    [mapConfig.gameId, mapConfig.mapId],
  );

  const handleOwnerQuickFetchSecrets = useCallback(async () => {
    if (!isOwner || mapConfig.gameId === 'arma_reforger' || quickFetchBusy) return;
    const key =
      resolveChannelKeyCandidates('data_secrets')[0]?.apiKey ||
      loadOwnerGeminiKey().trim();
    if (!key) {
      setUrlImportOpen(true);
      setQuickImportFeedback({
        type: 'err',
        text: isAr
          ? 'أضف مفتاح قسم الخرائط والأسرار في لوحة المالك أولاً، أو استخدم رابط صفحة مباشرة أدناه.'
          : 'Add a Data & Secrets API key in Owner Panel first, or import directly from a URL below.',
      });
      return;
    }

    setQuickFetchBusy(true);
    setQuickImportFeedback(null);
    try {
      const existingSnippet = markers
        .slice(0, 15)
        .map((m) => m.title)
        .filter(Boolean)
        .join(', ');
      const res = await suggestMarkersAndSourcesWithGemini({
        apiKey: key,
        gameId: mapConfig.gameId,
        gameName: gameDisplayName,
        mapId: mapConfig.mapId,
        mapName: mapTitle,
        coordWidth: mapConfig.coordWidth || 8000,
        coordHeight: mapConfig.coordHeight || 8000,
        promptHint: existingSnippet
          ? `Suggest 4 to 6 brand-new secrets, treasures, mysteries, or rare vehicles avoiding these existing titles: ${existingSnippet}`
          : 'Suggest 4 to 6 exciting secrets, treasures, mysteries, or rare vehicles with accurate map coordinates and access guides.',
      });
      const added = importVisitorMarkersBatch(
        mapConfig.gameId,
        mapConfig.mapId,
        res.suggestedMarkers || [],
        'Secrets AI',
        { mode: 'merge' },
      );
      setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
      setUrlImportOpen(true);
      setQuickImportFeedback({
        type: 'ok',
        text: isAr
          ? `تم جلب وإضافة +${added.length} مكان سري/كنز جديد بدون تكرار.`
          : `Fetched and added +${added.length} new non-duplicate secret spots.`,
      });
    } catch (err) {
      setUrlImportOpen(true);
      setQuickImportFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isAr
            ? 'تعذر جلب الأماكن السرية الآن.'
            : 'Could not fetch new secrets right now.',
      });
    } finally {
      setQuickFetchBusy(false);
    }
  }, [
    isOwner,
    mapConfig.gameId,
    mapConfig.mapId,
    mapConfig.coordWidth,
    mapConfig.coordHeight,
    quickFetchBusy,
    isAr,
    gameDisplayName,
    mapTitle,
    markers,
  ]);

  const rulerTotalDistance = useMemo(() => {
    if (rulerPoints.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < rulerPoints.length; i += 1) {
      const dx = rulerPoints[i].x - rulerPoints[i - 1].x;
      const dz = rulerPoints[i].z - rulerPoints[i - 1].z;
      total += Math.hypot(dx, dz);
    }
    return Math.round(total);
  }, [rulerPoints]);

  // 2. Initialize multi-source Leaflet map with silent auto-fallback across primary, backups, and local assets
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let cancelled = false;
    let activeMap: L.Map | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let invalidateRafId: number | null = null;

    setImageReady(false);
    setImageFailed(false);
    setDismissedFallbackNotice(false);
    setSourceErrorMsg(null);
    setFallbackIframeUrl(null);

    const bounds = L.latLngBounds(
      [0, 0],
      [mapConfig.coordHeight, mapConfig.coordWidth],
    );
    boundsRef.current = bounds;

    const safeInvalidateSize = (targetMap: L.Map | null) => {
      if (cancelled || !targetMap) return;
      const el = targetMap.getContainer();
      if (!el || !el.isConnected || !targetMap.getPane('mapPane')) return;
      targetMap.invalidateSize();
    };

    const handleResize = () => {
      safeInvalidateSize(activeMap);
    };

    const attachCoordinateGridLayer = (targetMap: L.Map) => {
      const accentColor = effectiveTheme.accent || '#38bdf8';
      const TacticalGridLayer = L.GridLayer.extend({
        createTile: (coords: L.Coords) => {
          const tile = document.createElement('canvas');
          const size = 256;
          tile.width = size;
          tile.height = size;
          const ctx = tile.getContext('2d');
          if (!ctx) return tile;

          ctx.fillStyle = '#080e18';
          ctx.fillRect(0, 0, size, size);

          // Subtle sub-grid lines every 64px
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
          ctx.lineWidth = 1;
          for (let pos = 64; pos < size; pos += 64) {
            ctx.beginPath();
            ctx.moveTo(pos + 0.5, 0);
            ctx.lineTo(pos + 0.5, size);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(0, pos + 0.5);
            ctx.lineTo(size, pos + 0.5);
            ctx.stroke();
          }

          // Major tactical grid border + subtle coordinate crosshair
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

          ctx.fillStyle = accentColor;
          ctx.globalAlpha = 0.55;
          ctx.font = '600 10px monospace';
          ctx.fillText(`Z${coords.z} [${coords.x},${coords.y}]`, 8, 16);
          ctx.globalAlpha = 1;
          return tile;
        },
      });
      const grid = new (TacticalGridLayer as unknown as new (opts?: L.GridLayerOptions) => L.GridLayer)({
        tileSize: 256,
        bounds,
        noWrap: true,
      });
      grid.addTo(targetMap);
      return grid;
    };

    const createBaseLeafletMap = (isXyzMode: boolean, tileSize = 256) => {
      const worldSpan = Math.max(mapConfig.coordWidth, mapConfig.coordHeight);
      const crs = isXyzMode
        ? L.extend({}, L.CRS.Simple, {
            transformation: new L.Transformation(
              tileSize / worldSpan,
              0,
              -(tileSize / worldSpan),
              tileSize,
            ),
          })
        : L.CRS.Simple;

      const map = L.map(container, {
        crs,
        minZoom: mapConfig.minZoom ?? (isXyzMode ? 0 : -4),
        maxZoom: mapConfig.maxZoom ?? (isXyzMode ? 6 : 3),
        zoomSnap: 0.25,
        zoomDelta: 0.5,
        wheelPxPerZoomLevel: 80,
        zoomControl: false,
        attributionControl: false,
        maxBounds: bounds.pad(0.08),
        maxBoundsViscosity: 0.85,
      });

      activeMap = map;
      mapInstanceRef.current = map;

      const routesGroup = L.layerGroup().addTo(map);
      routesLayerRef.current = routesGroup;

      const markersGroup = L.layerGroup().addTo(map);
      markersLayerRef.current = markersGroup;

      const rulerGroup = L.layerGroup().addTo(map);
      rulerLayerRef.current = rulerGroup;

      return map;
    };

    const finalizeMapMount = (map: L.Map) => {
      map.fitBounds(bounds, { padding: [0, 0] });
      baseZoomRef.current = map.getZoom();
      setZoomPercent(100);
      invalidateRafId = requestAnimationFrame(() => {
        invalidateRafId = null;
        safeInvalidateSize(map);
      });
      window.addEventListener('resize', handleResize);
    };

    const mountMap = async () => {
      try {
        let primaryResolved = '';
        try {
          primaryResolved = await resolveMapRenderUrl(mapConfig);
        } catch {
          primaryResolved = '';
        }
        if (cancelled) return;

        const pkg = await fetchGameMapPackage(mapConfig.gameId);
        if (cancelled) return;
        const effectiveMapCfg = mergePackageIntoMapConfig(mapConfig, pkg);

        const bestSource = await resolveBestMapSourceWithFallback(
          effectiveMapCfg,
          resolveRelativeAssetUrl,
          primaryResolved,
        );
        if (cancelled) return;

        if (!bestSource) {
          const gridMap = createBaseLeafletMap(false);
          attachCoordinateGridLayer(gridMap);
          finalizeMapMount(gridMap);
          setImageFailed(true);
          setSourceErrorMsg(mapConfig.sourceUrl || mapConfig.imageUrl);
          setImageReady(true);
          return;
        }

        if (bestSource.sourceType === 'iframe_embed') {
          setFallbackIframeUrl(bestSource.sourceUrl);
          setImageReady(true);
          return;
        }

        const isXyz = bestSource.sourceType === 'xyz_tiles';
        const resolvedUrl = bestSource.sourceUrl;
        const tileSize = mapConfig.tileSize || 256;
        const map = createBaseLeafletMap(isXyz, tileSize);

        if (isXyz) {
          let loadedTiles = 0;
          let failedTiles = 0;
          let switchedToGrid = false;
          const tileLayer = L.tileLayer(resolvedUrl, {
            minZoom: mapConfig.minZoom ?? 0,
            maxNativeZoom: mapConfig.maxNativeZoom ?? 4,
            maxZoom: mapConfig.maxZoom ?? 6,
            tileSize,
            bounds,
            noWrap: true,
            crossOrigin: 'anonymous',
          }).addTo(map);

          tileLayer.on('tileload', () => {
            loadedTiles += 1;
            recordProviderSuccess(resolvedUrl);
            if (!cancelled) setImageReady(true);
          });
          tileLayer.on('load', () => {
            if (!cancelled) setImageReady(true);
          });
          tileLayer.on('tileerror', () => {
            failedTiles += 1;
            if (!cancelled && !switchedToGrid && loadedTiles === 0 && failedTiles >= 6) {
              switchedToGrid = true;
              recordProviderFailure(resolvedUrl);
              const safeImg = resolveRelativeAssetUrl(mapConfig.imageUrl || './assets/maps/urban_grid.jpg');
              map.removeLayer(tileLayer);
              if (safeImg && safeImg !== resolvedUrl) {
                emitCircuitFailover({
                  resourceKind: 'map',
                  gameId: mapConfig.gameId,
                  mapId: mapConfig.mapId,
                  fromUrl: resolvedUrl,
                  toUrl: safeImg,
                  usedBackupIndex: 0,
                  circuitTripped: true,
                  timestampMs: Date.now(),
                });
                const backupOverlay = L.imageOverlay(safeImg, bounds, { interactive: false }).addTo(map);
                backupOverlay.on('error', () => {
                  if (!cancelled) {
                    map.removeLayer(backupOverlay);
                    attachCoordinateGridLayer(map);
                    setImageFailed(true);
                    setSourceErrorMsg(resolvedUrl);
                    setImageReady(true);
                  }
                });
                setImageReady(true);
              } else {
                attachCoordinateGridLayer(map);
                setImageFailed(true);
                setSourceErrorMsg(resolvedUrl);
                setImageReady(true);
              }
            }
          });
          fallbackTimer = setTimeout(() => {
            if (!cancelled) setImageReady(true);
          }, 900);
        } else {
          let triedLocalBackup = false;
          const overlay = L.imageOverlay(resolvedUrl, bounds, {
            interactive: false,
          }).addTo(map);

          const imgEl = overlay.getElement();
          if (imgEl && bestSource.sourceType === 'image_url') {
            imgEl.setAttribute('referrerpolicy', 'no-referrer');
          }

          overlay.on('load', () => {
            recordProviderSuccess(resolvedUrl);
            if (!cancelled) setImageReady(true);
          });
          overlay.on('error', () => {
            if (cancelled) return;
            recordProviderFailure(resolvedUrl);
            const fallbackLocal = resolveRelativeAssetUrl(
              activeGame?.genre === 'action_rpg'
                ? './assets/maps/medieval_continent.jpg'
                : './assets/maps/urban_grid.jpg',
            );
            if (!triedLocalBackup && fallbackLocal && fallbackLocal !== resolvedUrl) {
              triedLocalBackup = true;
              emitCircuitFailover({
                resourceKind: 'map',
                gameId: mapConfig.gameId,
                mapId: mapConfig.mapId,
                fromUrl: resolvedUrl,
                toUrl: fallbackLocal,
                usedBackupIndex: 0,
                circuitTripped: true,
                timestampMs: Date.now(),
              });
              overlay.setUrl(fallbackLocal);
              setImageReady(true);
            } else {
              map.removeLayer(overlay);
              attachCoordinateGridLayer(map);
              setImageFailed(true);
              setSourceErrorMsg(resolvedUrl);
              setImageReady(true);
            }
          });
        }

        finalizeMapMount(map);
      } catch (err) {
        if (!cancelled) {
          const gridMap = activeMap || createBaseLeafletMap(false);
          attachCoordinateGridLayer(gridMap);
          finalizeMapMount(gridMap);
          setImageFailed(true);
          setSourceErrorMsg(
            err instanceof Error ? err.message : mapConfig.sourceUrl || mapConfig.imageUrl,
          );
          setImageReady(true);
        }
      }
    };

    void mountMap();

    return () => {
      cancelled = true;
      if (invalidateRafId !== null) {
        cancelAnimationFrame(invalidateRafId);
        invalidateRafId = null;
      }
      if (fallbackTimer) clearTimeout(fallbackTimer);
      window.removeEventListener('resize', handleResize);
      if (activeMap) {
        activeMap.remove();
        activeMap = null;
      }
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      routesLayerRef.current = null;
      rulerLayerRef.current = null;
    };
  }, [mapConfig]);

  // 3. Handle map click for Ruler & Add Marker mode
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const onMapClick = (e: L.LeafletMouseEvent) => {
      const x = Math.max(0, Math.min(mapConfig.coordWidth, e.latlng.lng));
      const z = Math.max(0, Math.min(mapConfig.coordHeight, e.latlng.lat));

      if (isRulerActive) {
        setRulerPoints((prev) => [...prev, { x: Math.round(x), z: Math.round(z) }]);
        return;
      }

      if (!isAddMode) return;
      setDraftCoords({ x: Math.round(x), z: Math.round(z) });
      setCaptchaChallenge(generateMathCaptcha());
      setCaptchaInput('');
      setCooldownSeconds(Math.ceil(getMarkerCooldownRemainingMs() / 1000));
      setFormError(null);
      setIsAddMode(false);
    };

    map.on('click', onMapClick);
    return () => {
      map.off('click', onMapClick);
    };
  }, [isAddMode, isRulerActive, mapConfig.coordWidth, mapConfig.coordHeight, imageReady]);

  // 3b. Live Cursor X / Y & Zoom % HUD telemetry
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const onMouseMove = (e: L.LeafletMouseEvent) => {
      const x = Math.round(Math.max(0, Math.min(mapConfig.coordWidth, e.latlng.lng)));
      const z = Math.round(Math.max(0, Math.min(mapConfig.coordHeight, e.latlng.lat)));
      setCursorCoords({ x, z });
    };
    const onMouseOut = () => {
      setCursorCoords(null);
    };
    const onZoomEnd = () => {
      const base = baseZoomRef.current;
      const current = map.getZoom();
      const pct = Math.round(Math.pow(2, current - base) * 100);
      setZoomPercent(Math.max(10, Math.min(1600, pct)));
    };

    map.on('mousemove', onMouseMove);
    map.on('mouseout', onMouseOut);
    map.on('zoomend', onZoomEnd);
    return () => {
      map.off('mousemove', onMouseMove);
      map.off('mouseout', onMouseOut);
      map.off('zoomend', onZoomEnd);
    };
  }, [mapConfig.coordWidth, mapConfig.coordHeight, imageReady]);

  // Cursor feedback for Add Mode & Ruler Mode
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;
    container.style.cursor = isAddMode || isRulerActive ? 'crosshair' : '';
  }, [isAddMode, isRulerActive]);

  // 4. Focus map on Quick Search selection
  useEffect(() => {
    if (!focusRequest || !mapInstanceRef.current) return;
    const map = mapInstanceRef.current;
    if (!map.getPane('mapPane')) return;
    const targetZoom =
      mapConfig.sourceType === 'xyz_tiles'
        ? Math.max(map.getZoom(), Math.min(mapConfig.maxZoom ?? 5, 2))
        : Math.max(map.getZoom(), 0);
    map.flyTo([focusRequest.z, focusRequest.x], targetZoom, {
      animate: true,
      duration: 0.65,
    });
    if (focusRequest.markerId) {
      setSelectedMarkerId(focusRequest.markerId);
      setVoteError(null);
      setConfirmDeleteId(null);
    }
  }, [focusRequest?.seq, focusRequest, mapConfig.sourceType, mapConfig.maxZoom]);

  // 5. Render filtered community markers onto Leaflet layer
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();

    filteredMarkers.forEach((marker) => {
      const cat = CATEGORY_META_BY_ID[marker.category] || COMMUNITY_CATEGORIES[0];
      const status = getMarkerVerificationStatus(marker.confirmCount, marker.rejectCount);
      const isSelected = marker.id === selectedMarkerId;

      const statusRing =
        status === 'verified'
          ? '#10b981'
          : status === 'disputed'
          ? '#ef4444'
          : '#f59e0b';

      const iconHtml = `
        <div style="
          width: ${isSelected ? 36 : 30}px;
          height: ${isSelected ? 36 : 30}px;
          border-radius: 9999px;
          background: ${cat.color};
          border: 2.5px solid ${marker.pinned ? '#38bdf8' : statusRing};
          box-shadow: 0 3px 12px rgba(0,0,0,0.75)${isSelected ? ', 0 0 0 4px rgba(251,191,36,0.35)' : ''};
          display: flex;
          align-items: center;
          justify-content: center;
          color: #090d14;
          font-weight: 800;
          font-size: ${isSelected ? 14 : 12}px;
          font-family: 'JetBrains Mono', monospace;
          transition: transform 0.15s ease;
        ">${escapeHtml(cat.glyph)}</div>
      `;

      const icon = L.divIcon({
        className: 'tac-marker',
        html: iconHtml,
        iconSize: isSelected ? [36, 36] : [30, 30],
        iconAnchor: isSelected ? [18, 18] : [15, 15],
      });

      const leafletMarker = L.marker([marker.z, marker.x], { icon });
      leafletMarker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (routeDraftMode) {
          setRouteDraftIds((prev) =>
            prev.includes(marker.id)
              ? prev.filter((id) => id !== marker.id)
              : prev.length < 5
              ? [...prev, marker.id]
              : prev,
          );
          return;
        }
        setSelectedMarkerId(marker.id);
        setVoteError(null);
        setConfirmDeleteId(null);
      });

      const localizedTitle = pickLocalizedText(
        marker.localizedTitle as LocalizedTextMap | undefined,
        lang,
        marker.title,
      );
      leafletMarker.bindTooltip(escapeHtml(localizedTitle), {
        direction: 'top',
        offset: [0, -14],
        className: 'tactical-tooltip',
      });

      leafletMarker.addTo(group);
    });
  }, [filteredMarkers, selectedMarkerId, imageReady, routeDraftMode, lang]);

  // 5b. Render active Exploration Route or Draft Route polyline + numbered step badges
  useEffect(() => {
    const rGroup = routesLayerRef.current;
    if (!rGroup) return;
    rGroup.clearLayers();

    const orderedStops = routeDraftMode
      ? routeDraftIds
          .map((id) => markers.find((m) => m.id === id))
          .filter((m): m is CommunityMarkerRecord => Boolean(m))
      : activeRouteStops;

    if (orderedStops.length >= 2) {
      const latlngs = orderedStops.map((m) => [m.z, m.x] as L.LatLngExpression);
      L.polyline(latlngs, {
        color: '#fbbf24',
        weight: 3.5,
        opacity: 0.9,
        dashArray: '8 6',
      }).addTo(rGroup);
    }

    orderedStops.forEach((stop, idx) => {
      const badgeIcon = L.divIcon({
        className: 'route-step-badge',
        html: `<div style="
          width: 22px;
          height: 22px;
          border-radius: 9999px;
          background: #fbbf24;
          color: #090d14;
          font-weight: 900;
          font-size: 11px;
          font-family: 'JetBrains Mono', monospace;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 2px solid #090d14;
          box-shadow: 0 2px 8px rgba(0,0,0,0.8);
        ">${idx + 1}</div>`,
        iconSize: [22, 22],
        iconAnchor: [-6, 20],
      });
      L.marker([stop.z, stop.x], { icon: badgeIcon, interactive: false }).addTo(rGroup);
    });
  }, [activeRouteStops, routeDraftMode, routeDraftIds, markers, imageReady]);

  // 5c. Render Explore Distance Ruler waypoints & polyline
  useEffect(() => {
    const rulerGroup = rulerLayerRef.current;
    if (!rulerGroup) return;
    rulerGroup.clearLayers();
    if (!isRulerActive || rulerPoints.length === 0) return;

    const polyCoords = rulerPoints.map((pt) => [pt.z, pt.x] as [number, number]);
    rulerPoints.forEach((pt, idx) => {
      const dotIcon = L.divIcon({
        className: 'poi-label pointer-events-none',
        html: `<div style="width:16px;height:16px;background:${effectiveTheme.accent};color:#090d14;border:1.5px solid #fff;border-radius:9999px;font-size:9px;font-weight:800;display:flex;align-items:center;justify-content:center;">${idx + 1}</div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([pt.z, pt.x], { icon: dotIcon, interactive: false }).addTo(rulerGroup);
    });

    if (rulerPoints.length >= 2) {
      L.polyline(polyCoords, {
        color: effectiveTheme.accent,
        weight: 2.5,
        dashArray: '6 5',
      }).addTo(rulerGroup);

      const p1 = rulerPoints[0];
      const p2 = rulerPoints[rulerPoints.length - 1];
      const labelIcon = L.divIcon({
        className: 'ruler-badge pointer-events-none',
        html: `<div style="background:rgba(7,11,17,0.92);border:1px solid ${effectiveTheme.accent};color:#fff;padding:2px 8px;border-radius:6px;font:700 11px monospace;white-space:nowrap;">${rulerTotalDistance} u</div>`,
        iconSize: [70, 22],
        iconAnchor: [35, 11],
      });
      L.marker([(p1.z + p2.z) / 2, (p1.x + p2.x) / 2], { icon: labelIcon, interactive: false }).addTo(rulerGroup);
    }
  }, [isRulerActive, rulerPoints, rulerTotalDistance, effectiveTheme.accent, imageReady]);

  const focusStopMarker = useCallback(
    (stop: CommunityMarkerRecord) => {
      const map = mapInstanceRef.current;
      if (map && map.getPane('mapPane')) {
        const targetZoom =
          mapConfig.sourceType === 'xyz_tiles'
            ? Math.max(map.getZoom(), Math.min(mapConfig.maxZoom ?? 5, 2))
            : Math.max(map.getZoom(), 0);
        map.flyTo([stop.z, stop.x], targetZoom, { animate: true, duration: 0.55 });
      }
      setSelectedMarkerId(stop.id);
    },
    [mapConfig.sourceType, mapConfig.maxZoom],
  );

  const handleSaveDraftRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (routeDraftTitle.trim().length < 2 || routeDraftIds.length < 3) return;
    setRouteSaving(true);
    const provider = resolveActiveBackendProvider();
    try {
      let createdId = '';
      if (provider === 'firebase' && user) {
        createdId = await createCloudExplorationRoute(
          {
            gameId: mapConfig.gameId,
            mapId: mapConfig.mapId,
            title: routeDraftTitle.trim(),
            description: routeDraftDesc.trim(),
            markerIds: routeDraftIds.slice(0, 5),
          },
          user,
        );
      } else {
        const saved = addVisitorRoute({
          gameId: mapConfig.gameId,
          mapId: mapConfig.mapId,
          title: routeDraftTitle.trim(),
          description: routeDraftDesc.trim(),
          markerIds: routeDraftIds.slice(0, 5),
          authorName: user?.displayName || (isAr ? 'مستكشف' : 'Explorer'),
          authorUid: user?.uid,
        });
        setVisitorRoutes(loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId));
        createdId = saved.id;
      }
      setRouteDraftTitle('');
      setRouteDraftDesc('');
      setRouteDraftIds([]);
      setRouteDraftMode(false);
      setActiveRouteId(createdId);
      setRouteStepIdx(0);
    } finally {
      setRouteSaving(false);
    }
  };

  const handleDeleteRoute = async (route: ExplorationRoute) => {
    if (route.sourceScope === 'cloud') {
      await deleteCloudExplorationRoute(route.id);
    } else if (route.sourceScope === 'local') {
      deleteVisitorRoute(mapConfig.gameId, mapConfig.mapId, route.id);
      setVisitorRoutes(loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId));
    }
    if (activeRouteId === route.id) {
      setActiveRouteId(null);
    }
  };

  const handleFitMap = useCallback(() => {
    const map = mapInstanceRef.current;
    const bounds = boundsRef.current;
    if (map && bounds && map.getPane('mapPane')) {
      map.fitBounds(bounds, { padding: [0, 0], animate: true });
    }
  }, []);

  const handleResetAllFilters = useCallback(() => {
    updateFilters(DEFAULT_FILTERS);
    setSearchQuery('');
    setIsFoundOnly(false);
    setIsCommunityPinsOnly(false);
    setIsMyMarkersOnly(false);
    handleFitMap();
  }, [updateFilters, handleFitMap]);

  const handleToggleFullscreen = useCallback(() => {
    const root = workspaceRootRef.current;
    if (!root) return;
    if (document.fullscreenElement === root) {
      void document.exitFullscreen?.().catch(() => setIsFullscreen(false));
      return;
    }
    if (typeof root.requestFullscreen === 'function') {
      void root.requestFullscreen().catch(() => setIsFullscreen((v) => !v));
    } else {
      setIsFullscreen((v) => !v);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const root = workspaceRootRef.current;
      setIsFullscreen(Boolean(root && document.fullscreenElement === root));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'f' && e.key !== 'F') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      handleToggleFullscreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleFullscreen]);

  // Reflow Leaflet viewport whenever OP.GG sidebar, focus mode, or fullscreen changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const map = mapInstanceRef.current;
      if (map && map.getPane('mapPane')) {
        map.invalidateSize();
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [desktopSidebarOpen, focusMode, isFullscreen]);

  const handleZoomIn = useCallback(() => {
    mapInstanceRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    mapInstanceRef.current?.zoomOut();
  }, []);

  const handleToggleRuler = useCallback(() => {
    setIsRulerActive((prev) => {
      const next = !prev;
      if (!next) setRulerPoints([]);
      else setIsAddMode(false);
      return next;
    });
  }, []);

  const handleDraftImageFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDraftImageBusy(true);
    setFormError(null);
    try {
      const uploaded = await uploadImageWithWebpAndCdn(file);
      setDraftImageUrl(uploaded.url);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر تجهيز الصورة المصغرة.'
          : 'Failed to prepare marker preview image.',
      );
    } finally {
      setDraftImageBusy(false);
      e.target.value = '';
    }
  };

  const handleSubmitMarker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCoords) return;

    const remMs = getMarkerCooldownRemainingMs();
    if (remMs > 0) {
      const sec = Math.ceil(remMs / 1000);
      setCooldownSeconds(sec);
      setFormError(
        isAr
          ? `يرجى الانتظار ${sec} ثانية قبل إضافة علامة جديدة (حماية ضد التكرار).`
          : `Please wait ${sec}s before adding another marker (anti-spam cooldown).`,
      );
      return;
    }

    const rateGate = checkBrowserSubmissionRateLimit(4, 60_000);
    if (!rateGate.allowed) {
      setFormError(`${t.qaCooldownNotice} (${rateGate.retryAfterSec}s)`);
      return;
    }

    const cleanTitle = draftTitle.trim();
    if (cleanTitle.length < 2) {
      setFormError(isAr ? 'أدخل عنواناً لا يقل عن حرفين.' : 'Please enter a title (at least 2 characters).');
      return;
    }

    if (Number(captchaInput.trim()) !== captchaChallenge.answer) {
      setFormError(isAr ? 'إجابة سؤال التحقق غير صحيحة.' : 'Incorrect verification answer.');
      return;
    }

    const imgCheck = validateMarkerImageUrl(draftImageUrl);
    if (!imgCheck.valid) {
      setFormError(imgCheck.error || (isAr ? 'رابط الصورة غير صالح.' : 'Invalid image URL.'));
      return;
    }

    const moderation = evaluateMarkerSubmissionRules(
      {
        title: cleanTitle,
        description: draftDescription.trim(),
        accessGuide: draftAccessGuide.trim(),
        x: draftCoords.x,
        z: draftCoords.z,
        category: draftCategory,
      },
      markers,
      mapConfig,
    );

    if (moderation.decision === 'rejected') {
      setFormError(moderation.reason);
      return;
    }

    setFormError(null);
    setSubmitting(true);
    const provider = resolveActiveBackendProvider();

    try {
      let newId = '';

      if (provider === 'supabase') {
        const uid = getOrCreateVisitorUid();
        newId = `sup_${mapConfig.gameId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        try {
          await createSupabaseMarker({
            id: newId,
            gameId: mapConfig.gameId,
            mapId: mapConfig.mapId,
            title: cleanTitle,
            description: draftDescription.trim(),
            accessGuide: draftAccessGuide.trim(),
            imageUrl: imgCheck.normalized,
            category: draftCategory,
            x: draftCoords.x,
            z: draftCoords.z,
            authorUid: user?.uid || uid,
            authorName: user?.displayName || 'Explorer',
          });
          const refreshed = await fetchSupabaseMapMarkers(mapConfig.gameId, mapConfig.mapId);
          setCloudMarkers(refreshed);
        } catch {
          const saved = addVisitorMarker({
            gameId: mapConfig.gameId,
            mapId: mapConfig.mapId,
            title: cleanTitle,
            description: draftDescription.trim(),
            accessGuide: draftAccessGuide.trim(),
            imageUrl: imgCheck.normalized,
            category: draftCategory,
            x: draftCoords.x,
            z: draftCoords.z,
            moderationStatus: moderation.decision,
            moderationReason: moderation.reason,
          });
          setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
          newId = saved.id;
        }
      } else if (provider === 'firebase' && user) {
        newId = await createCommunityMarker(
          {
            gameId: mapConfig.gameId,
            mapId: mapConfig.mapId,
            title: cleanTitle,
            description: draftDescription.trim(),
            accessGuide: draftAccessGuide.trim(),
            imageUrl: imgCheck.normalized,
            category: draftCategory,
            x: draftCoords.x,
            z: draftCoords.z,
            moderationStatus: moderation.decision,
            moderationReason: moderation.reason,
          },
          user,
        );
      } else {
        const saved = addVisitorMarker({
          gameId: mapConfig.gameId,
          mapId: mapConfig.mapId,
          title: cleanTitle,
          description: draftDescription.trim(),
          accessGuide: draftAccessGuide.trim(),
          imageUrl: imgCheck.normalized,
          category: draftCategory,
          x: draftCoords.x,
          z: draftCoords.z,
          authorName: user?.displayName || (isAr ? 'زائر' : 'Visitor'),
          authorUid: user?.uid,
          moderationStatus: moderation.decision,
          moderationReason: moderation.reason,
        });
        setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
        newId = saved.id;
      }

      markMarkerSubmittedNow();
      setCooldownSeconds(30);
      if (mapConfig.gameId !== 'arma_reforger' && isAiAutopilotReady('autoVerifyMarkers')) {
        const justSubmitted: CommunityMarkerRecord = {
          id: newId,
          gameId: mapConfig.gameId,
          mapId: mapConfig.mapId,
          title: cleanTitle,
          description: draftDescription.trim(),
          accessGuide: draftAccessGuide.trim(),
          imageUrl: imgCheck.normalized,
          category: draftCategory,
          x: draftCoords.x,
          z: draftCoords.z,
          authorUid: user?.uid || getOrCreateVisitorUid(),
          authorName: user?.displayName || 'Visitor',
          confirmCount: 0,
          rejectCount: 0,
          moderationStatus: moderation.decision,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
          sourceScope: provider === 'firebase' && user ? 'cloud' : 'local',
        };
        void autoAuditPendingMarkers({
          gameId: mapConfig.gameId,
          gameName: activeGame?.name || mapConfig.gameId,
          mapId: mapConfig.mapId,
          coordWidth: mapConfig.coordWidth,
          coordHeight: mapConfig.coordHeight,
          markers: [justSubmitted],
        }).then((res) => {
          if (res.auditedCount > 0) {
            setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
          }
        });
      }
      setDraftCoords(null);
      setDraftTitle('');
      setDraftDescription('');
      setDraftAccessGuide('');
      setDraftImageUrl('');
      setCaptchaInput('');
      setSelectedMarkerId(newId);
      setModerationToast(
        moderation.decision === 'pending_review'
          ? t.moderationPendingNotice
          : t.moderationVerifiedNotice,
      );
      setTimeout(() => setModerationToast(null), 5000);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر حفظ العلامة، حاول مرة أخرى.'
          : 'Failed to save marker. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (choice: VoteChoice) => {
    if (!selectedMarker) return;
    setVoteError(null);
    setVotingBusy(true);
    const provider = resolveActiveBackendProvider();

    try {
      if (provider === 'firebase' && selectedMarker.sourceScope === 'cloud' && user) {
        const res = await castSingleVote(selectedMarker, user.uid, choice);
        setUserVotesByMarker((prev) => ({
          ...prev,
          [selectedMarker.id]: res.vote,
        }));
        if (res.autoDeleted) {
          incrementLocalAutoDeletedCount(1);
          setSelectedMarkerId(null);
          setModerationToast(
            isAr
              ? 'تم حذف العلامة تلقائياً لوصولها إلى 3 أصوات رفض (-3).'
              : 'Marker was automatically removed at -3 net rejections.',
          );
          setTimeout(() => setModerationToast(null), 5000);
        }
      } else {
        const res = toggleVisitorVote(mapConfig.gameId, mapConfig.mapId, selectedMarker.id, choice);
        if (res.locked) {
          setVoteError(
            isAr
              ? 'لقد صوّتَ على هذه العلامة بالفعل (تصويت واحد لكل لاعب).'
              : 'You have already voted on this marker (one vote per marker).',
          );
          setVotingBusy(false);
          return;
        }
        setVisitorVotes(res.allVotes);

        const nextConfirm = selectedMarker.confirmCount + (choice === 'confirm' ? 1 : 0);
        const nextReject = selectedMarker.rejectCount + (choice === 'reject' ? 1 : 0);

        if (shouldAutoDeleteMarker(nextConfirm, nextReject, selectedMarker.pinned)) {
          if (selectedMarker.sourceScope === 'local') {
            deleteVisitorMarker(mapConfig.gameId, mapConfig.mapId, selectedMarker.id);
            setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
          } else {
            hideStaticMarker(mapConfig.gameId, mapConfig.mapId, selectedMarker.id);
            setHiddenStaticIds(loadHiddenStaticMarkerIds(mapConfig.gameId, mapConfig.mapId));
          }
          incrementLocalAutoDeletedCount(1);
          setSelectedMarkerId(null);
          setModerationToast(
            isAr
              ? 'تم حذف العلامة تلقائياً لوصولها إلى 3 أصوات رفض (-3).'
              : 'Marker was automatically removed at -3 net rejections.',
          );
          setTimeout(() => setModerationToast(null), 5000);
        } else if (provider === 'supabase' && selectedMarker.sourceScope === 'supabase') {
          try {
            await updateSupabaseMarkerVoteCounts(selectedMarker.id, nextConfirm, nextReject, res.nextVote);
          } catch {
            // Local vote still preserved
          }
        }
      }
    } catch (err) {
      setVoteError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر إرسال التصويت، حاول مرة أخرى.'
          : 'Could not submit vote. Please try again.',
      );
    } finally {
      setVotingBusy(false);
    }
  };

  const handleAddTip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMarker || !tipInput.trim()) return;
    setTipBusy(true);
    setVoteError(null);
    const provider = resolveActiveBackendProvider();
    try {
      if (provider === 'firebase' && selectedMarker.sourceScope === 'cloud' && user) {
        await createCloudMarkerTip(selectedMarker, tipInput.trim(), user);
      } else {
        const added = addVisitorTip({
          gameId: mapConfig.gameId,
          mapId: mapConfig.mapId,
          markerId: selectedMarker.id,
          text: tipInput.trim(),
          authorName: user?.displayName || (isAr ? 'مستكشف' : 'Explorer'),
          authorUid: user?.uid,
        });
        if (added) {
          const updatedTips = loadVisitorTips(mapConfig.gameId, mapConfig.mapId, selectedMarker.id);
          setLocalTips(updatedTips);
          if (selectedMarker.sourceScope === 'local') {
            updateVisitorMarker(mapConfig.gameId, mapConfig.mapId, selectedMarker.id, {
              tipsCount: updatedTips.length,
            });
            setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
          }
        }
      }
      setTipInput('');
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'Failed to post tip.');
    } finally {
      setTipBusy(false);
    }
  };

  const handleDeleteOwnMarker = async (marker: CommunityMarkerRecord) => {
    setDeletingBusy(true);
    try {
      if (marker.sourceScope === 'local') {
        deleteVisitorMarker(mapConfig.gameId, mapConfig.mapId, marker.id);
        setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
      } else if (marker.sourceScope === 'cloud') {
        await deleteOwnCommunityMarker(marker.id);
      }
      setSelectedMarkerId(null);
      setConfirmDeleteId(null);
    } catch (err) {
      setVoteError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر حذف العلامة.'
          : 'Failed to delete marker.',
      );
    } finally {
      setDeletingBusy(false);
    }
  };

  const renderVerificationSummary = (confirmCount: number, rejectCount: number) => {
    const status = getMarkerVerificationStatus(confirmCount, rejectCount);
    if (status === 'verified') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'مؤكد من اللاعبين (5+)' : 'Verified by Players (5+)'}</span>
        </span>
      );
    }
    if (status === 'disputed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{isAr ? 'متنازع عليه · قريب من الحذف' : 'Disputed · Near Auto-Delete'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
        <Clock className="w-4 h-4 shrink-0" />
        <span>
          {isAr
            ? `قيد التحقق (${confirmCount}/5 ✅)`
            : `Pending Verification (${confirmCount}/5 ✅)`}
        </span>
      </span>
    );
  };

  const foundInCurrentMapCount = useMemo(
    () => foundMarkerIds.filter((id) => markers.some((m) => m.id === id)).length,
    [foundMarkerIds, markers],
  );

  const renderFilterSidebarBody = (isMobileDrawer: boolean) => (
    <div
      data-testid={isMobileDrawer ? 'opgg-mobile-drawer-body' : 'opgg-desktop-sidebar'}
      className="flex flex-col h-full min-h-0 bg-[#090D14]/95 text-slate-100"
    >
      {/* Sidebar Header */}
      <div className="px-3.5 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            {gameDisplayName}
          </div>
          <div className="text-sm font-bold text-white truncate flex items-center gap-2">
            <span className="truncate">{mapTitle}</span>
            <span className="font-mono text-xs text-amber-300 tabular-nums shrink-0">
              {filteredMarkers.length}/{markers.length}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (isMobileDrawer ? setMobileDrawerOpen(false) : toggleDesktopSidebar())}
          aria-label={t.dismissLabel}
          className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          {isMobileDrawer ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Live Instant Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isAr ? 'ابحث في النقاط والأسرار...' : 'Search secrets, loot, spots...'
            }
            data-testid="opgg-map-search-input"
            className="w-full min-h-[44px] ps-9 pe-9 rounded-xl bg-slate-900/90 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t.dismissLabel}
              className="absolute top-1/2 -translate-y-1/2 end-2 p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* All / Deselect All / Reset */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="opgg-select-all-btn"
            onClick={handleSelectAllCategories}
            className={`min-h-[44px] px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
              selectedCategories.length === ALL_CATEGORY_IDS.length
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-white/10'
            }`}
          >
            {isAr ? 'الكل' : 'All'}
          </button>
          <button
            type="button"
            data-testid="opgg-deselect-all-btn"
            onClick={handleDeselectAllCategories}
            className={`min-h-[44px] px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
              selectedCategories.length === 0
                ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-white/10'
            }`}
          >
            {isAr ? 'إلغاء الكل' : 'None'}
          </button>
          <button
            type="button"
            data-testid="opgg-reset-all-btn"
            onClick={handleResetAllFilters}
            className="min-h-[44px] px-2 rounded-xl text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-white/10 transition-colors flex items-center justify-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 text-amber-400 shrink-0" />
            <span>{isAr ? 'إعادة تعيين' : 'Reset'}</span>
          </button>
        </div>

        {/* Category Multi-Select List (6 Categories + Counts) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 px-0.5">
            <span>{t.exploreFilterCategory}</span>
            <span className="font-mono tabular-nums">
              {selectedCategories.length}/{ALL_CATEGORY_IDS.length}
            </span>
          </div>
          <div className="space-y-1.5">
            {COMMUNITY_CATEGORIES.map((cat) => {
              const active = selectedCategorySet.has(cat.id);
              const count = markers.filter((m) => m.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`opgg-cat-${cat.id}`}
                  onClick={() => handleToggleCategory(cat.id)}
                  className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800/90 text-white border-white/20'
                      : 'bg-slate-950/60 text-slate-400 border-white/5 hover:bg-slate-900/70 hover:text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color, opacity: active ? 1 : 0.35 }}
                    />
                    <span className="truncate">{getCategoryLabel(cat.id, lang)}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums shrink-0 text-slate-300">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Special Views: Community Pins & Found Tracker */}
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <button
            type="button"
            data-testid="opgg-community-pins-btn"
            onClick={() => setIsCommunityPinsOnly((v) => !v)}
            className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              isCommunityPinsOnly
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                : 'bg-slate-900/80 text-slate-200 border-white/10 hover:bg-slate-800'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Users className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="truncate">{isAr ? 'دبابيس المجتمع' : 'Community Pins'}</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums">{communityPinsCount}</span>
          </button>

          <button
            type="button"
            data-testid="map-found-filter-btn"
            onClick={() => setIsFoundOnly((v) => !v)}
            className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              isFoundOnly
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                : 'bg-slate-900/80 text-emerald-300 border-emerald-500/25 hover:bg-slate-800'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{isAr ? 'مكتشفة' : 'Found'}</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums">
              {foundInCurrentMapCount}/{markers.length}
            </span>
          </button>
        </div>

        {/* Verification Status Select */}
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <label
            htmlFor={isMobileDrawer ? 'opgg-status-mobile' : 'opgg-status-desktop'}
            className="text-[11px] font-semibold text-slate-400 block"
          >
            {t.exploreFilterStatus}
          </label>
          <select
            id={isMobileDrawer ? 'opgg-status-mobile' : 'opgg-status-desktop'}
            aria-label={t.exploreFilterStatus}
            value={filters.status}
            onChange={(e) =>
              updateFilters({ status: e.target.value as MarkerVerificationStatus | 'all' })
            }
            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-900 border border-white/10 text-xs font-semibold text-slate-100 focus:outline-none focus:border-amber-400"
          >
            <option value="all">{t.exploreAllStatuses}</option>
            <option value="verified">{t.exploreStatusVerified}</option>
            <option value="pending">{t.exploreStatusPending}</option>
            <option value="disputed">{t.exploreStatusDisputed}</option>
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={workspaceRootRef}
      style={themeVars}
      className={`flex flex-row flex-1 min-h-0 w-full bg-[#070b11] overflow-hidden select-none ${
        isFullscreen ? 'fixed inset-0 z-[1200] h-dvh' : 'relative h-full'
      }`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Desktop OP.GG Filter Sidebar (Open by default >= lg, hidden in Focus Mode) */}
      {!focusMode && desktopSidebarOpen && ui.showFilterBar && mapConfig.gameId !== 'arma_reforger' && (
        <aside className="hidden lg:flex w-[280px] shrink-0 h-full border-e border-white/10 z-[810] flex-col">
          {renderFilterSidebarBody(false)}
        </aside>
      )}

      {/* Mobile Slide-Over Filter Drawer (< lg) */}
      {!focusMode && mobileDrawerOpen && mapConfig.gameId !== 'arma_reforger' && (
        <div className="lg:hidden fixed inset-0 z-[1025] flex" role="dialog" aria-modal="true">
          <div
            className="w-[300px] max-w-[86vw] h-full border-e border-white/10 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {renderFilterSidebarBody(true)}
          </div>
          <div
            className="flex-1 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main Map Viewport Pane */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden bg-[#070b11]">
      {/* Unified Quick Control Menu across all games */}
      {!focusMode && (
      <ThreeDotMenu
        isOpen={isQuickMenuOpen}
        onToggle={() => setIsQuickMenuOpen((v) => !v)}
        onClose={() => setIsQuickMenuOpen(false)}
        mode="community_explore"
        gameName={gameDisplayName}
        themeTokens={effectiveTheme}
        platformLang={lang}
        onSelectPlatformLang={onSelectPlatformLang}
        hasPortalTabs={hasPortalTabs}
        lang={lang === 'ar' ? 'ar' : 'en'}
        onQuickShowAll={() => {
          onQuickShowAll?.();
          setIsMyMarkersOnly(false);
        }}
        onQuickMapOnly={() => {
          onQuickMapOnly?.();
          setRoutesOpen(false);
          setExplorersOpen(false);
        }}
        onQuickRestoreDefault={() => {
          onQuickRestoreDefault?.();
          handleResetAllFilters();
        }}
        onToggleRuler={handleToggleRuler}
        isRulerActive={isRulerActive}
        onFitMission={handleFitMap}
        exploreUi={ui}
        onUpdateExploreUi={onUpdateExploreUi}
        isExploreFiltersOpen={filtersOpen}
        onToggleExploreFilters={toggleFiltersOpen}
        isMyMarkersOnly={isMyMarkersOnly}
        onToggleMyMarkers={() => setIsMyMarkersOnly((v) => !v)}
        isExploreRoutesOpen={routesOpen}
        onToggleExploreRoutes={() => {
          setRoutesOpen((v) => !v);
          setExplorersOpen(false);
        }}
        isExploreScoresOpen={explorersOpen}
        onToggleExploreScores={() => {
          setExplorersOpen((v) => !v);
          setRoutesOpen(false);
        }}
      />
      )}

      {/* Full-Screen Leaflet Canvas (or Automatic Fallback Iframe if all image sources fell back to iframe) */}
      <div ref={mapContainerRef} className={`w-full h-full z-0 ${fallbackIframeUrl ? 'hidden' : ''}`} />
      {fallbackIframeUrl && (
        <iframe
          src={fallbackIframeUrl}
          title={mapTitle}
          sandbox="allow-scripts allow-same-origin allow-popups"
          referrerPolicy="no-referrer-when-downgrade"
          className="w-full h-full border-0 bg-[#070b11] z-0"
        />
      )}

      {/* Initial Map Loading Overlay */}
      {!imageReady && !imageFailed && (
        <div className="absolute inset-0 z-[500] flex items-center justify-center bg-[#070b11]/80 pointer-events-none">
          <div className="px-4 py-2.5 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/10 text-xs font-semibold text-slate-200 shadow-2xl">
            {t.exploreStatusLoadingMap}
          </div>
        </div>
      )}

      {/* Non-blocking Coordinate Grid Fallback Banner (never blocks Reset, markers, or zoom) */}
      {imageFailed && !dismissedFallbackNotice && (
        <div
          data-testid="map-grid-fallback-banner"
          className="absolute bottom-[74px] start-3 z-[790] pointer-events-none max-w-[calc(100vw-5rem)] sm:max-w-sm"
        >
          <div className="pointer-events-auto rounded-xl bg-slate-950/92 backdrop-blur-xl border border-amber-500/40 px-3 py-2 shadow-xl flex items-center gap-2 text-[11px] text-amber-100">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-bold text-white truncate">
                {t.exploreMapFallbackNotice}
              </div>
              {sourceErrorMsg && (
                <div className="text-[10px] text-slate-400 truncate" dir="ltr">
                  {sourceErrorMsg}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDismissedFallbackNotice(true)}
              className="p-1 rounded-md text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label={t.dismissLabel}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Explore Ruler Banner */}
      {isRulerActive && (
        <div
          className={`absolute ${
            hasPortalTabs || !ui.showTopBar ? 'top-3' : 'top-[68px]'
          } start-1/2 -translate-x-1/2 z-[900] bg-slate-950/92 border border-white/15 text-slate-100 text-xs font-mono px-3.5 py-2 rounded-xl shadow-2xl backdrop-blur-md flex items-center gap-2.5 max-w-[92vw]`}
        >
          <Ruler className="w-4 h-4 shrink-0" style={{ color: effectiveTheme.accent }} />
          <span className="tabular-nums">
            {rulerPoints.length === 0 && t.qcRulerPromptFirst}
            {rulerPoints.length === 1 && t.qcRulerPromptSecond}
            {rulerPoints.length >= 2 && (
              <span>
                {t.qcRulerResultLabel}: <b>{rulerTotalDistance} u</b> ({rulerPoints.length})
              </span>
            )}
          </span>
          {rulerPoints.length > 0 && (
            <button
              type="button"
              onClick={() => setRulerPoints([])}
              className="underline text-slate-300 hover:text-white cursor-pointer"
            >
              {t.qcRulerClear}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setIsRulerActive(false);
              setRulerPoints([]);
            }}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label={t.dismissLabel}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Focus Mode Exit Floating Control */}
      {focusMode && (
        <div className="absolute top-3 start-3 z-[850] flex items-center gap-2">
          <button
            type="button"
            data-testid="map-focus-exit-btn"
            onClick={() => setFocusMode(false)}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-950/90 hover:bg-slate-900 backdrop-blur-xl border border-amber-400/50 text-amber-300 text-xs font-bold shadow-2xl flex items-center gap-2 cursor-pointer"
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'إنهاء وضع التركيز' : 'Exit Focus Mode'}</span>
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label="Fullscreen (F)"
            className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-slate-950/90 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-slate-200 text-xs font-bold shadow-2xl flex items-center gap-1.5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="font-mono text-[11px]">F</span>
          </button>
        </div>
      )}

      {/* Top OP.GG Toolbar, Routes & Explorer Leaderboard */}
      {!focusMode && (
      <div
        className={`absolute ${
          hasPortalTabs || !ui.showTopBar ? 'top-3 sm:top-4' : 'top-[68px] sm:top-[72px]'
        } inset-x-2.5 sm:inset-x-4 z-[800] flex flex-col items-start gap-2 pointer-events-none max-w-5xl mx-auto`}
      >
        {(ui.showFilterBar || isMyMarkersOnly) && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            {ui.showFilterBar && mapConfig.gameId !== 'arma_reforger' && (
              <>
                <button
                  type="button"
                  data-testid="opgg-desktop-sidebar-toggle"
                  onClick={toggleDesktopSidebar}
                  className="hidden lg:inline-flex min-h-[44px] px-3.5 rounded-xl bg-slate-950/85 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-xs font-bold text-slate-100 shadow-lg items-center gap-2 transition-colors cursor-pointer"
                >
                  {desktopSidebarOpen ? (
                    <PanelLeftClose className="w-4 h-4 shrink-0" style={{ color: effectiveTheme.accent }} />
                  ) : (
                    <PanelLeftOpen className="w-4 h-4 shrink-0" style={{ color: effectiveTheme.accent }} />
                  )}
                  <span>{t.exploreFiltersLabel}</span>
                  {activeFilterCount > 0 && (
                    <span className="font-mono text-[11px] tabular-nums" style={{ color: effectiveTheme.accent }}>
                      ({activeFilterCount})
                    </span>
                  )}
                  <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                    · {filteredMarkers.length}/{markers.length}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="opgg-mobile-drawer-toggle"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="lg:hidden inline-flex min-h-[44px] px-3.5 rounded-xl bg-slate-950/85 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-xs font-bold text-slate-100 shadow-lg items-center gap-2 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" style={{ color: effectiveTheme.accent }} />
                  <span>{t.exploreFiltersLabel}</span>
                  <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                    · {filteredMarkers.length}/{markers.length}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="map-focus-mode-btn"
              onClick={() => setFocusMode(true)}
              className="min-h-[44px] px-3 rounded-xl bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-xs font-bold text-slate-100 shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span className="hidden sm:inline">{isAr ? 'وضع التركيز' : 'Focus'}</span>
            </button>

            <button
              type="button"
              data-testid="map-fullscreen-btn"
              onClick={handleToggleFullscreen}
              aria-label="Fullscreen (F)"
              className="min-h-[44px] px-3 rounded-xl bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-xs font-bold text-slate-100 shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 shrink-0 text-sky-300" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 shrink-0 text-sky-300" />
              )}
              <span className="font-mono text-[11px] text-slate-400">F</span>
            </button>

            {ui.showFilterBar && ui.showRoutesBar && (
              <button
                type="button"
                onClick={() => {
                  setRoutesOpen((v) => !v);
                  setExplorersOpen(false);
                }}
                style={
                  routesOpen || activeRouteId
                    ? { backgroundColor: effectiveTheme.accent, color: '#090d14', borderColor: effectiveTheme.accent }
                    : undefined
                }
                className={`min-h-[44px] px-3 rounded-xl backdrop-blur-xl border text-xs font-bold shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                  routesOpen || activeRouteId
                    ? ''
                    : 'bg-slate-950/80 hover:bg-slate-900 text-slate-100 border-white/10'
                }`}
              >
                <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.exploreRoutesBtn}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({routes.length})
                </span>
              </button>
            )}

            {ui.showFilterBar && (
              <button
                type="button"
                onClick={() => {
                  setExplorersOpen((v) => !v);
                  setRoutesOpen(false);
                }}
                className={`min-h-[44px] px-3 rounded-xl backdrop-blur-xl border text-xs font-bold shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                  explorersOpen
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-slate-950/80 hover:bg-slate-900 text-slate-100 border-white/10'
                }`}
              >
                <Award className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                <span className="hidden xs:inline">{t.exploreScoresBtn}</span>
                {myExplorerEntry && (
                  <span className="font-mono text-[11px] tabular-nums">
                    · {myExplorerEntry.points}
                  </span>
                )}
              </button>
            )}

            {isOwner && mapConfig.gameId !== 'arma_reforger' && (
              <>
                <button
                  type="button"
                  data-testid="map-owner-url-import-btn"
                  onClick={() => {
                    setUrlImportOpen((v) => !v);
                    setRoutesOpen(false);
                    setExplorersOpen(false);
                    setQuickImportFeedback(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl backdrop-blur-xl border text-xs font-bold shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                    urlImportOpen
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-950/80 hover:bg-slate-900 text-amber-300 border-amber-400/35'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'ar' ? 'استيراد من رابط' : 'Import URL'}</span>
                </button>
                <button
                  type="button"
                  disabled={quickFetchBusy}
                  data-testid="map-owner-fetch-secrets-btn"
                  onClick={() => void handleOwnerQuickFetchSecrets()}
                  className="min-h-[44px] px-3 rounded-xl backdrop-blur-xl border border-emerald-400/35 bg-slate-950/80 hover:bg-emerald-950/40 text-emerald-300 text-xs font-bold shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-55 whitespace-nowrap shrink-0"
                >
                  <Sparkles className={`w-3.5 h-3.5 shrink-0 ${quickFetchBusy ? 'animate-spin' : ''}`} />
                  <span>
                    {quickFetchBusy
                      ? isAr
                        ? 'جارٍ الجلب...'
                        : 'Fetching...'
                      : isAr
                      ? '+ جلب وإضافة أماكن سرية جديدة'
                      : '+ Fetch New Secrets'}
                  </span>
                </button>
              </>
            )}

            {isMyMarkersOnly && (
              <button
                type="button"
                onClick={() => setIsMyMarkersOnly(false)}
                style={{ borderColor: effectiveTheme.accent, color: effectiveTheme.accent }}
                className="min-h-[44px] px-3 rounded-xl bg-slate-950/85 backdrop-blur-xl border text-xs font-semibold shadow-lg flex items-center gap-1.5 cursor-pointer"
              >
                <span>{t.qcMyMarkersBtn}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {ui.showFilterBar && (activeFilterCount > 0 || isFoundOnly) && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                style={{ color: effectiveTheme.accent }}
                className="min-h-[44px] px-3 rounded-xl bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-xs font-semibold shadow-lg cursor-pointer"
              >
                {t.exploreResetFilters}
              </button>
            )}
          </div>
        )}

        {routesOpen && (
          <div className="pointer-events-auto w-full sm:w-[370px] rounded-2xl bg-slate-950/90 backdrop-blur-xl border border-white/10 p-3.5 shadow-2xl space-y-3 max-h-[62vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-white">
                {t.exploreRoutesBtn}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setRouteDraftMode((v) => !v);
                  setRouteDraftIds([]);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  routeDraftMode
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                {routeDraftMode ? t.exploreCancelBtn : t.exploreRouteCreateBtn}
              </button>
            </div>

            {routeDraftMode ? (
              <form onSubmit={(e) => void handleSaveDraftRoute(e)} className="space-y-2 border-t border-white/10 pt-2.5">
                <p className="text-[11px] text-amber-300 font-semibold">
                  {t.exploreRoutePickMarkers} ({routeDraftIds.length}/5)
                </p>
                <input
                  type="text"
                  required
                  maxLength={90}
                  value={routeDraftTitle}
                  onChange={(e) => setRouteDraftTitle(e.target.value)}
                  placeholder={t.exploreRouteTitlePlaceholder}
                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={280}
                  value={routeDraftDesc}
                  onChange={(e) => setRouteDraftDesc(e.target.value)}
                  placeholder={t.exploreRouteDescPlaceholder}
                  className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={routeSaving || routeDraftIds.length < 3 || routeDraftTitle.trim().length < 2}
                  className="w-full min-h-[38px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-40"
                >
                  {t.exploreRouteSaveBtn}
                </button>
              </form>
            ) : routes.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                {t.exploreRouteEmpty}
              </p>
            ) : (
              <div className="space-y-2">
                {routes.map((rt) => {
                  const active = activeRouteId === rt.id;
                  return (
                    <div
                      key={rt.id}
                      className={`rounded-xl p-2.5 border transition-colors ${
                        active
                          ? 'bg-amber-400/15 border-amber-400/50'
                          : 'bg-slate-900/70 border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (active) {
                              setActiveRouteId(null);
                            } else {
                              setActiveRouteId(rt.id);
                              setRouteStepIdx(0);
                              const firstStop = markers.find((m) => m.id === rt.markerIds[0]);
                              if (firstStop) focusStopMarker(firstStop);
                              setRoutesOpen(false);
                            }
                          }}
                          className="text-start flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="text-xs font-bold text-white truncate">{rt.title}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {rt.markerIds.length} · {rt.authorName}
                          </div>
                        </button>
                        {(rt.sourceScope === 'local' || (user && user.uid === rt.authorUid)) && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRoute(rt)}
                            aria-label={t.exploreDeleteBtn}
                            className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {explorersOpen && (
          <div className="pointer-events-auto w-full sm:w-[340px] rounded-2xl bg-slate-950/90 backdrop-blur-xl border border-white/10 p-3.5 shadow-2xl space-y-2.5 max-h-[55vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white">
                {t.explorePointsTitle}
              </h3>
              <span className="text-[10px] font-mono text-slate-400">
                {t.explorePointsUnit}
              </span>
            </div>
            {leaderboard.slice(0, 8).map((entry, idx) => (
              <div
                key={entry.authorKey}
                className="rounded-xl bg-slate-900/75 border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{entry.authorName}</div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {entry.verifiedCount} {t.hubVerifiedUnit} · {entry.markersCount} {t.explorePinsLabel}
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                  {entry.points} {t.explorePointsUnit}
                </span>
              </div>
            ))}
          </div>
        )}

        {isOwner && urlImportOpen && mapConfig.gameId !== 'arma_reforger' && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickImportUrl.trim()) return;
              setQuickImportBusy(true);
              setQuickImportFeedback(null);
              try {
                const payload: UnifiedGameMapPayload =
                  loadUnifiedGameMap(mapConfig.gameId, mapConfig.mapId) || {
                    gameId: mapConfig.gameId,
                    gameTitle: gameDisplayName,
                    mapId: mapConfig.mapId,
                    markers,
                    sources: [
                      ...(mapConfig.sourceUrl || mapConfig.imageUrl
                        ? [
                            {
                              id: 'primary',
                              name: mapConfig.name,
                              type:
                                mapConfig.sourceType === 'xyz_tiles'
                                  ? ('xyz_tiles' as const)
                                  : ('image_url' as const),
                              urlTemplate: mapConfig.sourceUrl || mapConfig.imageUrl,
                              priority: 1,
                            },
                          ]
                        : []),
                    ],
                  };
                const res = await importGameDataFromUrl({
                  sourceUrl: quickImportUrl,
                  mode: quickImportMode,
                  gameMap: payload,
                  baseMapConfig: mapConfig,
                  gameDef: activeGame,
                });
                saveImportUrlForGame(mapConfig.gameId, res.cleanUrl, quickImportMode);
                setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
                setQuickImportUrl('');
                setQuickImportFeedback({
                  type: 'ok',
                  text:
                    lang === 'ar'
                      ? `تمت الإضافة بنجاح: +${res.addedSecrets} مكان سري · +${res.addedSources} مصدر خريطة.`
                      : `Imported: +${res.addedSecrets} secrets · +${res.addedSources} map sources.`,
                });
              } catch (err) {
                setQuickImportFeedback({
                  type: 'err',
                  text:
                    err instanceof Error
                      ? err.message
                      : lang === 'ar'
                      ? 'فشل الاستيراد من الرابط.'
                      : 'Failed to import from URL.',
                });
              } finally {
                setQuickImportBusy(false);
              }
            }}
            className="pointer-events-auto w-full sm:w-[400px] rounded-2xl bg-slate-950/92 backdrop-blur-xl border border-amber-400/35 p-3.5 shadow-2xl space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? 'استيراد سريع للمالك من رابط'
                    : 'Owner Quick URL Auto-Import'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setUrlImportOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-white cursor-pointer"
                aria-label={t.dismissLabel}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="url"
              dir="ltr"
              required
              value={quickImportUrl}
              onChange={(e) => setQuickImportUrl(e.target.value)}
              placeholder="https://mapgenie.io/... or https://..."
              className="w-full min-h-[38px] px-3 rounded-xl bg-slate-900 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
            />
            <div className="flex items-center gap-2">
              <select
                value={quickImportMode}
                onChange={(e) =>
                  setQuickImportMode(e.target.value as 'secrets' | 'map' | 'both')
                }
                className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-slate-900 border border-white/10 text-xs text-white font-semibold"
              >
                <option value="both">
                  {lang === 'ar' ? 'الكل (أسرار + خريطة)' : 'Both (Secrets + Map)'}
                </option>
                <option value="secrets">
                  {lang === 'ar' ? 'أماكن سرية فقط' : 'Secrets Only'}
                </option>
                <option value="map">
                  {lang === 'ar' ? 'خريطة فقط' : 'Map Sources Only'}
                </option>
              </select>
              <button
                type="submit"
                disabled={quickImportBusy}
                className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-xs cursor-pointer"
              >
                {quickImportBusy
                  ? lang === 'ar'
                    ? 'جارٍ الاستيراد...'
                    : 'Importing...'
                  : lang === 'ar'
                  ? 'استيراد الآن'
                  : 'Import'}
              </button>
            </div>
            {quickImportFeedback && (
              <p
                className={`text-[11px] rounded-lg px-2.5 py-1.5 border ${
                  quickImportFeedback.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                }`}
              >
                {quickImportFeedback.text}
              </p>
            )}
          </form>
        )}

        {/* Add-mode prompt banner */}
        {isAddMode && (
          <div className="pointer-events-auto bg-amber-400 text-slate-950 px-3.5 py-2 rounded-xl shadow-lg flex items-center gap-3 text-xs font-bold">
            <MapPin className="w-4 h-4 shrink-0" />
            <span>{t.exploreClickMapPrompt}</span>
            <button
              type="button"
              onClick={() => setIsAddMode(false)}
              className="px-2 py-1 rounded-md bg-slate-950/15 hover:bg-slate-950/25 text-slate-950 font-bold cursor-pointer"
            >
              {t.exploreCancelBtn}
            </button>
          </div>
        )}

        {moderationToast && (
          <div className="pointer-events-auto bg-rose-950/95 border border-rose-500/40 text-rose-200 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-lg">
            {moderationToast}
          </div>
        )}

        {loadError && (
          <div className="pointer-events-auto bg-rose-950/95 border border-rose-500/50 text-rose-200 px-3 py-2 rounded-xl text-xs">
            {loadError}
          </div>
        )}
      </div>
      )}

      {/* Active Route Step-Through Floating Bar */}
      {!focusMode && ui.showRoutesBar && activeRoute && activeRouteStops.length > 0 && !selectedMarker && !draftCoords && (
        <div className="absolute bottom-20 inset-x-3 sm:inset-x-auto sm:start-1/2 sm:-translate-x-1/2 z-[820] pointer-events-none flex justify-center">
          <div className="pointer-events-auto rounded-2xl bg-slate-950/92 backdrop-blur-xl border border-amber-400/40 px-3.5 py-2 shadow-2xl flex items-center gap-3 max-w-md w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                const prevIdx = (routeStepIdx - 1 + activeRouteStops.length) % activeRouteStops.length;
                setRouteStepIdx(prevIdx);
                focusStopMarker(activeRouteStops[prevIdx]);
              }}
              aria-label="Previous stop"
              className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              {isAr ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>

            <div className="min-w-0 flex-1 text-center">
              <div className="text-[11px] font-mono text-amber-300 tabular-nums">
                {activeRoute.title} · {routeStepIdx + 1}/{activeRouteStops.length}
              </div>
              <div className="text-xs font-bold text-white truncate">
                {activeRouteStops[Math.min(routeStepIdx, activeRouteStops.length - 1)]?.title}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const nextIdx = (routeStepIdx + 1) % activeRouteStops.length;
                setRouteStepIdx(nextIdx);
                focusStopMarker(activeRouteStops[nextIdx]);
              }}
              aria-label="Next stop"
              className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              {isAr ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveRouteId(null)}
              aria-label="Close route"
              className="min-w-[30px] min-h-[30px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Live X / Y & Zoom % Telemetry HUD (Visible in normal and Focus Mode) */}
      {!fallbackIframeUrl && (
        <div
          data-testid="map-live-telemetry"
          dir="ltr"
          className={`absolute ${
            focusMode ? 'bottom-4 end-3 sm:end-4' : 'bottom-20 end-14 sm:end-16'
          } z-[800] pointer-events-none px-3 min-h-[38px] rounded-xl bg-slate-950/88 backdrop-blur-xl border border-white/10 text-[11px] font-mono text-slate-200 shadow-xl flex items-center gap-2.5 tabular-nums`}
        >
          <span>
            X:{' '}
            <strong className="text-amber-300">
              {cursorCoords ? cursorCoords.x : '--'}
            </strong>
          </span>
          <span className="text-slate-600">/</span>
          <span>
            Y:{' '}
            <strong className="text-amber-300">
              {cursorCoords ? cursorCoords.z : '--'}
            </strong>
          </span>
          <span className="text-slate-600">|</span>
          <span>
            ZOOM <strong className="text-sky-300">{zoomPercent}%</strong>
          </span>
        </div>
      )}

      {/* Map Zoom +/- Controls (toggled from Quick Control Panel) */}
      {!focusMode && ui.showZoomControls && !fallbackIframeUrl && (
        <div className="absolute bottom-20 end-3 sm:end-4 z-[800] flex flex-col bg-slate-950/85 backdrop-blur-xl border border-white/10 rounded-xl p-1 shadow-xl">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            className="w-9 h-9 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <div className="h-px bg-white/10 mx-1" />
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            className="w-9 h-9 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom Floating Controls (Fit Map & Add Marker CTA) */}
      {!focusMode && ui.showBottomControls && (
        <div className="absolute bottom-4 inset-x-3 sm:bottom-5 sm:inset-x-4 z-[800] flex items-center justify-between pointer-events-none">
          <button
            type="button"
            onClick={handleFitMap}
            aria-label="Center Map"
            className="pointer-events-auto min-w-[44px] min-h-[44px] px-3.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 backdrop-blur-xl border border-white/10 text-slate-200 shadow-xl flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" style={{ color: effectiveTheme.accent }} />
            <span className="hidden sm:inline">{t.exploreResetFilters}</span>
          </button>

          <div className="pointer-events-auto flex items-center gap-2">
            {!loadingMarkers && (
              <div className="hidden sm:flex items-center gap-2 px-3 min-h-[44px] rounded-xl bg-slate-950/80 backdrop-blur-xl border border-white/10 text-xs text-slate-300 tabular-nums">
                <span>{mapTitle}</span>
                <span className="text-slate-600">·</span>
                <span>
                  {filteredMarkers.length} {t.explorePinsLabel}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectedMarkerId(null);
                setDraftCoords(null);
                setIsRulerActive(false);
                setIsAddMode((v) => !v);
              }}
              style={
                isAddMode
                  ? { borderColor: effectiveTheme.accent, color: effectiveTheme.accent }
                  : { backgroundColor: effectiveTheme.accent, color: '#090d14' }
              }
              className={`min-h-[44px] px-4 rounded-xl font-bold text-xs sm:text-sm shadow-xl flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isAddMode ? 'bg-slate-900 border' : 'hover:opacity-90'
              }`}
            >
              {isAddMode ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{isAddMode ? t.exploreCancelBtn : t.exploreAddBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Selected Marker Detail, Tips & Community Voting Sheet */}
      {selectedMarker && !draftCoords && (
        <div className="absolute bottom-0 inset-x-0 sm:bottom-5 sm:end-5 sm:start-auto sm:w-[410px] z-[950] p-2 sm:p-0 pointer-events-none">
          <div className="pointer-events-auto bg-slate-950/94 border border-white/10 rounded-2xl shadow-2xl p-4 space-y-3.5 backdrop-blur-xl max-h-[78vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        CATEGORY_META_BY_ID[selectedMarker.category]?.color || '#f59e0b',
                    }}
                  />
                  <span className="font-semibold text-slate-200">
                    {getCategoryLabel(selectedMarker.category, lang)}
                  </span>
                  {selectedMarker.pinned && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-sky-400 font-bold">
                        <Pin className="w-3 h-3" />
                        <span>{t.explorePinnedLabel}</span>
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span className="truncate">{selectedMarker.authorName}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(selectedMarker.x)}, {Math.round(selectedMarker.z)}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white break-words">
                  {pickLocalizedText(
                    selectedMarker.localizedTitle as LocalizedTextMap | undefined,
                    lang,
                    selectedMarker.title,
                  )}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedMarkerId(null)}
                aria-label={t.dismissLabel}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Marker Preview Image */}
            {selectedMarker.imageUrl &&
              !selectedImageBroken &&
              validateMarkerImageUrl(selectedMarker.imageUrl).valid && (
                <div className="rounded-xl overflow-hidden border border-white/10 bg-slate-900">
                  <img
                    src={
                      selectedMarker.imageUrl.startsWith('./')
                        ? resolveRelativeAssetUrl(selectedMarker.imageUrl)
                        : selectedMarker.imageUrl
                    }
                    alt={selectedMarker.title}
                    referrerPolicy="no-referrer"
                    onError={() => setSelectedImageBroken(true)}
                    className="w-full max-h-44 object-cover"
                  />
                </div>
              )}

            {(selectedMarker.description || selectedMarker.localizedDescription) && (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed break-words">
                {pickLocalizedText(
                  selectedMarker.localizedDescription as LocalizedTextMap | undefined,
                  lang,
                  selectedMarker.description,
                )}
              </p>
            )}

            {/* How to Reach / Access Guide */}
            {selectedMarker.accessGuide && (
              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.exploreHowToReach}</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed break-words">
                  {selectedMarker.accessGuide}
                </p>
              </div>
            )}

            {/* Trust Badge Row */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              {renderVerificationSummary(selectedMarker.confirmCount, selectedMarker.rejectCount)}
              <span className="text-slate-400 font-mono tabular-nums">
                {new Date(selectedMarker.createdAtMs).toLocaleDateString(
                  dateLocale,
                  { month: 'short', day: 'numeric' },
                )}
              </span>
            </div>

            {/* Per-Player Local "Mark as Found" Discovery Toggle */}
            {mapConfig.gameId !== 'arma_reforger' && (() => {
              const isMarkedFound = foundSet.has(selectedMarker.id);
              return (
                <button
                  type="button"
                  data-testid="marker-found-toggle-btn"
                  onClick={() => handleToggleFoundMarker(selectedMarker.id)}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors border cursor-pointer ${
                    isMarkedFound
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                      : 'bg-slate-900 hover:bg-slate-800 border-white/10 text-slate-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${isMarkedFound ? 'text-emerald-400' : 'text-slate-400'}`} />
                    <span>
                      {isMarkedFound
                        ? isAr
                          ? 'تم الاكتشاف ✓ (اضغط للإلغاء)'
                          : 'Marked as Found ✓ (Tap to undo)'
                        : isAr
                        ? 'تحديد كـ مكتشف'
                        : 'Mark as Found'}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {foundMarkerIds.filter((id) => markers.some((m) => m.id === id)).length}/{markers.length}
                  </span>
                </button>
              );
            })()}

            {/* Community Voting Actions (Single Vote Lock) */}
            {(() => {
              const myVote =
                selectedMarker.sourceScope === 'cloud' && user
                  ? userVotesByMarker[selectedMarker.id] || null
                  : visitorVotes[selectedMarker.id] || null;
              const locked = myVote !== null;
              return (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={votingBusy || locked}
                      onClick={() => void handleVote('confirm')}
                      className={`min-h-[44px] px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors border ${
                        myVote === 'confirm'
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : locked
                          ? 'bg-slate-900/50 text-slate-500 border-slate-800/70 cursor-not-allowed'
                          : 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-slate-800 cursor-pointer'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'صحيح' : 'Confirm'}</span>
                      <span className="font-mono tabular-nums">({selectedMarker.confirmCount})</span>
                    </button>

                    <button
                      type="button"
                      disabled={votingBusy || locked}
                      onClick={() => void handleVote('reject')}
                      className={`min-h-[44px] px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors border ${
                        myVote === 'reject'
                          ? 'bg-rose-500 text-white border-rose-400'
                          : locked
                          ? 'bg-slate-900/50 text-slate-500 border-slate-800/70 cursor-not-allowed'
                          : 'bg-slate-900 hover:bg-slate-800 text-rose-300 border-slate-800 cursor-pointer'
                      }`}
                    >
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'خطأ' : 'Dispute'}</span>
                      <span className="font-mono tabular-nums">({selectedMarker.rejectCount})</span>
                    </button>
                  </div>
                  {locked && (
                    <p className="text-[11px] text-slate-400 text-center">
                      {isAr
                        ? 'تم تسجيل تصويتك بالفعل (تصويت واحد لكل علامة).'
                        : 'Your single vote is recorded for this marker.'}
                    </p>
                  )}
                </div>
              );
            })()}

            {!user && selectedMarker.sourceScope === 'cloud' && (
              <button
                type="button"
                onClick={() => void onRequestSignIn()}
                className="w-full min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? 'سجّل الدخول بحساب Google لمزامنة تصويتك سحابياً'
                    : 'Sign in with Google to sync your vote to cloud'}
                </span>
              </button>
            )}

            {voteError && (
              <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-900/50 rounded-lg px-2.5 py-1.5">
                {voteError}
              </p>
            )}

            {/* Community Tips / Short Comments */}
            {(() => {
              const tips = selectedMarker.sourceScope === 'cloud' ? cloudTips : localTips;
              return (
                <div className="pt-2.5 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isAr ? 'نصائح وتأكيدات اللاعبين' : 'Player Tips & Notes'}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {Math.max(tips.length, selectedMarker.tipsCount || 0)}
                    </span>
                  </div>

                  {tips.length > 0 && (
                    <div className="max-h-32 overflow-y-auto space-y-1.5 pe-1">
                      {tips.map((tip) => (
                        <div
                          key={tip.id}
                          className="rounded-xl bg-slate-900/80 border border-white/5 px-2.5 py-2 text-xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span className="font-semibold text-slate-200">{tip.authorName}</span>
                            <span className="font-mono tabular-nums">
                              {new Date(tip.createdAtMs).toLocaleDateString(
                                dateLocale,
                                { month: 'short', day: 'numeric' },
                              )}
                            </span>
                          </div>
                          <p className="text-slate-300 break-words">{tip.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedMarker.sourceScope === 'cloud' && !user ? (
                    <p className="text-[11px] text-slate-400">
                      {isAr
                        ? 'سجّل الدخول بحساب Google لإضافة نصيحة على هذه العلامة السحابية.'
                        : 'Sign in with Google to post a tip on this cloud marker.'}
                    </p>
                  ) : (
                    <form onSubmit={(e) => void handleAddTip(e)} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={240}
                        value={tipInput}
                        onChange={(e) => setTipInput(e.target.value)}
                        placeholder={t.exploreTipsPlaceholder}
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        disabled={tipBusy || !tipInput.trim()}
                        aria-label={t.exploreTipsSend}
                        className="min-w-[38px] min-h-[38px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* Author-only single marker removal (local visitor or cloud author) */}
            {(selectedMarker.sourceScope === 'local' ||
              (user && user.uid === selectedMarker.authorUid)) && (
              <div className="pt-2 border-t border-white/10 flex items-center justify-end">
                {confirmDeleteId === selectedMarker.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingBusy}
                      onClick={() => void handleDeleteOwnMarker(selectedMarker)}
                      className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {t.exploreDeleteConfirm}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                    >
                      {t.exploreCancelBtn}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedMarker.id)}
                    className="min-h-[36px] px-2.5 rounded-lg text-slate-400 hover:text-rose-400 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.exploreDeleteBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Marker Creation Modal / Bottom Sheet */}
      {draftCoords && (
        <div
          className="fixed inset-0 z-[1070] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDraftCoords(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitMarker}
            className="w-full sm:max-w-md bg-slate-950 border border-slate-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">
                  {t.exploreAddBtn} · {mapTitle}
                </h3>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  X: {draftCoords.x} · Z: {draftCoords.z}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftCoords(null)}
                aria-label={t.dismissLabel}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cooldownSeconds > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-200 flex items-center gap-2 tabular-nums">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {t.exploreWaitPrefix} {cooldownSeconds}{t.exploreWaitSuffix}
                </span>
              </div>
            )}

            {/* Category Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 block">
                {t.exploreFilterCategory}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {COMMUNITY_CATEGORIES.map((cat) => {
                  const selected = draftCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setDraftCategory(cat.id)}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-slate-100 text-slate-950 border-white'
                          : 'bg-slate-900 text-slate-200 border-slate-800 hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate">{getCategoryLabel(cat.id, lang)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Title Input */}
            <div className="space-y-1">
              <label htmlFor="community-marker-title" className="text-xs font-semibold text-slate-300 block">
                {t.exploreFormTitleLabel}
              </label>
              <input
                id="community-marker-title"
                type="text"
                required
                maxLength={100}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={t.exploreFormTitleLabel}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-white text-base sm:text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Description Input */}
            <div className="space-y-1">
              <label htmlFor="community-marker-desc" className="text-xs font-semibold text-slate-300 block">
                {t.exploreFormDescLabel}
              </label>
              <textarea
                id="community-marker-desc"
                rows={2}
                maxLength={600}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                placeholder={t.exploreFormDescLabel}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-base sm:text-sm focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>

            {/* Access Guide Input */}
            <div className="space-y-1">
              <label htmlFor="community-marker-guide" className="text-xs font-semibold text-slate-300 block">
                {t.exploreFormGuideLabel}
              </label>
              <textarea
                id="community-marker-guide"
                rows={2}
                maxLength={500}
                value={draftAccessGuide}
                onChange={(e) => setDraftAccessGuide(e.target.value)}
                placeholder={t.exploreFormGuideLabel}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-base sm:text-sm focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>

            {/* Image URL or Upload Thumbnail */}
            <div className="space-y-1.5">
              <label htmlFor="community-marker-img" className="text-xs font-semibold text-slate-300 block">
                {t.exploreFormImageLabel}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="community-marker-img"
                  type="text"
                  dir="ltr"
                  value={draftImageUrl.startsWith('data:') ? '' : draftImageUrl}
                  onChange={(e) => setDraftImageUrl(e.target.value)}
                  placeholder="https://... or ./assets/..."
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                />
                <label className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold text-slate-100 flex items-center gap-1.5 shrink-0 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  <span>{draftImageBusy ? '...' : t.exploreUploadThumb}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleDraftImageFilePick(e)}
                    className="hidden"
                  />
                </label>
              </div>
              {draftImageUrl && validateMarkerImageUrl(draftImageUrl).valid && (
                <div className="relative rounded-xl overflow-hidden border border-white/10 bg-slate-900">
                  <img
                    src={draftImageUrl.startsWith('./') ? resolveRelativeAssetUrl(draftImageUrl) : draftImageUrl}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-28 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setDraftImageUrl('')}
                    className="absolute top-1.5 end-1.5 px-2 py-1 rounded-lg bg-slate-950/85 text-xs text-rose-300 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <ImageIcon className="w-3 h-3" />
                    <span>{t.exploreDeleteBtn}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Lightweight Anti-Bot Math Captcha */}
            <div className="rounded-xl bg-slate-900 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  <span dir="ltr">{captchaChallenge.prompt}</span>
                </span>
                <input
                  type="number"
                  required
                  inputMode="numeric"
                  value={captchaInput}
                  onChange={(e) => setCaptchaInput(e.target.value)}
                  placeholder="?"
                  dir="ltr"
                  className="w-20 min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-center text-white font-mono text-sm focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {!user && (
              <div className="rounded-xl bg-slate-900 border border-white/10 p-2.5 flex items-center gap-2 text-xs text-slate-300">
                <HelpCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{t.exploreSignInAction}</span>
              </div>
            )}

            {formError && (
              <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-900/50 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDraftCoords(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-sm font-semibold cursor-pointer"
              >
                {t.exploreCancelBtn}
              </button>
              <button
                type="submit"
                disabled={submitting || cooldownSeconds > 0}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? '...'
                  : cooldownSeconds > 0
                  ? `${t.exploreWaitPrefix} ${cooldownSeconds}${t.exploreWaitSuffix}`
                  : t.exploreSaveBtn}
              </button>
            </div>
          </form>
        </div>
      )}
      </div>
    </div>
  );
};
