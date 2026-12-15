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
  Sparkles,
  LayoutGrid,
  Link2,
  BookmarkCheck,
  ArrowLeft,
  ArrowRight,
  Search,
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
} from '../i18n/platformI18n';
import {
  checkBrowserSubmissionRateLimit,
  evaluateMarkerSubmissionRules,
} from '../services/aiModeratorService';
import { uploadImageWithWebpAndCdn } from '../services/storageMeshService';
import {
  getMarkerVerificationStatus,
  loadScopedJson,
  saveScopedJson,
  shouldAutoDeleteMarker,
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
  buildMapProxyUrl,
  buildOrderedRuntimeMapCandidates,
  getDefaultSameGameMapAsset,
  isStaticGitHubPagesHost,
  resolveBestMapSourceWithFallback,
  sanitizeVisitorMapTitle,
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
import { autoImportGameFromUrl } from '../services/autonomousSiteController';
import { resolveActiveBackendProvider } from '../config/backendConfig';
import { isFirestoreCloudEnabled } from '../firebase';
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
  incrementLocalAutoDeletedCount,
  loadHiddenStaticMarkerIds,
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
import {
  buildUnifiedMapPayload,
  CATALOG_UPDATED_EVENT,
  discoverAndInjectNewSecrets,
  loadUnifiedGameMap,
  persistDiscoveredSecretsToGameStores,
  saveUnifiedGameMap,
  UnifiedGameMapPayload,
} from '../services/autoMapSecretsInjector';
import {
  IconBookmarkBeacon2039,
} from './ExclusiveIcons';
import {
  isSpotBookmarked,
  loadMapViewportSnapshot,
  readUrlSessionParams,
  recordRecentSpot,
  saveMapViewportSnapshot,
  toggleBookmarkSpot,
} from '../services/sessionResumeService';
import { UnifiedGameMapCanvas } from './UnifiedGameMapCanvas';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  GlobalAppConfig,
} from '../services/appConfigService';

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
  onAiUpdateNow?: () => Promise<void> | void;
  aiUpdateBusy?: boolean;
  onAutoImportUrl?: (url: string) => Promise<void> | void;
  urlImportBusy?: boolean;
  hasPortalTabs?: boolean;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onViewportChange?: (vp: { centerX: number; centerZ: number; zoom: number }) => void;
  onEscalateToEmbed?: (embedUrl: string) => void;
  globalAppConfig?: GlobalAppConfig;
  isOwner?: boolean;
  onBack?: () => void;
  onOpenGameHub?: () => void;
  onOpenCommandSearch?: () => void;
}

interface ExploreFilters {
  category: CommunityMarkerCategory | 'all';
  status: MarkerVerificationStatus | 'all';
}

const DEFAULT_FILTERS: ExploreFilters = {
  category: 'all',
  status: 'all',
};

function readFoundMarkerIds(gameId: string): string[] {
  try {
    const raw = localStorage.getItem(`found_markers_${gameId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mountTacticalGridLayer(map: L.Map): L.GridLayer {
  const GridLayerClass = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        const step = 40;
        for (let x = 0; x < size.x; x += step) {
          ctx.beginPath();
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, size.y);
          ctx.stroke();
        }
        for (let y = 0; y < size.y; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(size.x, y + 0.5);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
        ctx.strokeRect(0.5, 0.5, size.x - 1, size.y - 1);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(`${coords.x},${coords.y}`, 8, 16);
      }
      return tile;
    },
  });
  const layer = new (GridLayerClass as unknown as new () => L.GridLayer)();
  layer.addTo(map);
  return layer;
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
  onAiUpdateNow,
  aiUpdateBusy = false,
  onAutoImportUrl,
  urlImportBusy = false,
  hasPortalTabs = false,
  onViewportChange,
  onEscalateToEmbed,
  globalAppConfig,
  isOwner = false,
  onBack,
  onOpenGameHub,
  onOpenCommandSearch,
}) => {
  const isAr = isRtlLocale(lang);
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const t = getPlatformText(lang);
  const ui = exploreUi || DEFAULT_EXPLORE_QUICK_UI;
  const appCfg = globalAppConfig || DEFAULT_GLOBAL_APP_CONFIG;
  const effectiveShowFilterBar = appCfg.filterBarEnabled && ui.showFilterBar;
  const effectiveShowRoutesBar = appCfg.routesAndLayersEnabled && ui.showRoutesBar;
  const effectiveShowQuickMenu = appCfg.mapQuickMenuEnabled;
  const effectiveShowZoomControls = appCfg.mapQuickMenuEnabled && ui.showZoomControls;
  const effectiveShowBottomControls = appCfg.mapQuickMenuEnabled && ui.showBottomControls;
  const effectiveCanUseMapAi = Boolean(isOwner && appCfg.aiToolsEnabled);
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
  const formatExploreCategoryLabel = (cat: CommunityMarkerCategory) => {
    if (cat === 'rare_vehicle' && mapConfig.gameId === 'rdr2') {
      return isRtl ? 'خيول نادرة' : 'Rare Horses';
    }
    return getCategoryLabel(cat, lang);
  };

  const gameDisplayName = activeGame
    ? pickLocalizedText({ en: activeGame.name, ar: activeGame.nameAr }, lang, activeGame.name)
    : mapConfig.gameId;
  const dateLocale =
    lang === 'ar' ? 'ar-EG' : lang === 'fr' ? 'fr-FR' : lang === 'es' ? 'es-ES' : lang === 'tr' ? 'tr-TR' : 'en-US';
  const mapTitle = sanitizeVisitorMapTitle(
    pickLocalizedText({ en: mapConfig.name, ar: mapConfig.nameAr }, lang, mapConfig.name),
    gameDisplayName,
  );
  const [forcedRuntimeSource, setForcedRuntimeSource] = useState<{
    sourceType: 'image_url' | 'xyz_tiles' | 'uploaded_image';
    sourceUrl: string;
    queueStartIndex: number;
  } | null>(null);
  const mapIdentityKey = `${mapConfig.gameId}:${mapConfig.mapId}:${mapConfig.sourceUrl}:${mapConfig.updatedAtMs || 0}`;
  const lastMapIdentityRef = useRef<string>(mapIdentityKey);
  if (lastMapIdentityRef.current !== mapIdentityKey) {
    lastMapIdentityRef.current = mapIdentityKey;
  }
  useEffect(() => {
    setForcedRuntimeSource(null);
  }, [mapIdentityKey]);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const rulerLayerRef = useRef<L.LayerGroup | null>(null);
  const boundsRef = useRef<L.LatLngBounds | null>(null);

  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState<boolean>(false);
  const [isMyMarkersOnly, setIsMyMarkersOnly] = useState<boolean>(false);
  const [isRulerActive, setIsRulerActive] = useState<boolean>(false);
  const [rulerPoints, setRulerPoints] = useState<Array<{ x: number; z: number }>>([]);

  // Scoped per-game, per-map UI filter preferences + collapsible state
  const [filters, setFilters] = useState<ExploreFilters>(() =>
    loadScopedJson<ExploreFilters>(mapConfig.gameId, mapConfig.mapId, 'filters', DEFAULT_FILTERS),
  );
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() =>
    loadScopedJson<boolean>(mapConfig.gameId, mapConfig.mapId, 'filters_open', false),
  );
  const [foundIds, setFoundIds] = useState<string[]>(() =>
    readFoundMarkerIds(mapConfig.gameId),
  );

  useEffect(() => {
    setFilters(
      loadScopedJson<ExploreFilters>(mapConfig.gameId, mapConfig.mapId, 'filters', DEFAULT_FILTERS),
    );
    setFiltersOpen(
      loadScopedJson<boolean>(mapConfig.gameId, mapConfig.mapId, 'filters_open', false),
    );
    setFoundIds(readFoundMarkerIds(mapConfig.gameId));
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
  const [leafletReadyNonce, setLeafletReadyNonce] = useState<number>(0);
  const [imageFailed, setImageFailed] = useState<boolean>(false);
  const [usingGridFallback, setUsingGridFallback] = useState<boolean>(false);
  const [unifiedCanvasMode, setUnifiedCanvasMode] = useState<boolean>(false);
  const [scanningSecrets, setScanningSecrets] = useState<boolean>(false);
  const [localAiBusy, setLocalAiBusy] = useState<boolean>(false);
  const [localUrlImportBusy, setLocalUrlImportBusy] = useState<boolean>(false);
  const [urlImportBarOpen, setUrlImportBarOpen] = useState<boolean>(false);
  const [urlImportInput, setUrlImportInput] = useState<string>('');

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
  const [moderationToastIsError, setModerationToastIsError] = useState<boolean>(true);

  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(
    () => loadMapViewportSnapshot(mapConfig.gameId, mapConfig.mapId)?.selectedMarkerId || null,
  );
  const selectedMarkerIdRef = useRef<string | null>(selectedMarkerId);
  selectedMarkerIdRef.current = selectedMarkerId;
  const [selectedBookmarked, setSelectedBookmarked] = useState<boolean>(false);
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

  const activeFilterCount =
    (filters.category !== 'all' ? 1 : 0) + (filters.status !== 'all' ? 1 : 0);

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
    const savedUnified = loadUnifiedGameMap(mapConfig.gameId);
    if (savedUnified?.markers?.length) {
      persistDiscoveredSecretsToGameStores(
        {
          gameId: mapConfig.gameId,
          mapId: mapConfig.mapId,
          items: savedUnified.markers,
          coordWidth: mapConfig.coordWidth,
          coordHeight: mapConfig.coordHeight,
        },
        { emitEvent: false },
      );
    }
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
    } else if (provider === 'firebase' && isFirestoreCloudEnabled()) {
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

  // Refresh local visitor markers cleanly when external AI tools discover secrets
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onCatalogUpdate = () => {
      setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
    };
    window.addEventListener(CATALOG_UPDATED_EVENT, onCatalogUpdate);
    return () => window.removeEventListener(CATALOG_UPDATED_EVENT, onCatalogUpdate);
  }, [mapConfig.gameId, mapConfig.mapId]);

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
    setSelectedBookmarked(isSpotBookmarked(mapConfig.gameId, mapConfig.mapId, selectedMarker.id));
    recordRecentSpot({
      gameId: mapConfig.gameId,
      gameName: activeGame?.name || mapConfig.gameId,
      gameNameAr: activeGame?.nameAr || mapConfig.gameId,
      mapId: mapConfig.mapId,
      markerId: selectedMarker.id,
      title: selectedMarker.title,
      localizedTitle: selectedMarker.localizedTitle as LocalizedTextMap | undefined,
      category: selectedMarker.category,
      x: selectedMarker.x,
      z: selectedMarker.z,
      accentColor: effectiveTheme.accent,
    });

    let cancelled = false;
    let unsubTips = () => {};
    const provider = resolveActiveBackendProvider();

    if (selectedMarker.sourceScope === 'cloud' && provider === 'firebase' && isFirestoreCloudEnabled()) {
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
  }, [selectedMarker, user?.uid, mapConfig.gameId, mapConfig.mapId, activeGame?.name, activeGame?.nameAr, effectiveTheme.accent]);

  // Filtered markers (including optional My Saved Pins filter)
  const filteredMarkers = useMemo(() => {
    return markers.filter((m) => {
      if (isMyMarkersOnly && m.authorUid !== myExplorerUid) return false;
      if (filters.category !== 'all' && m.category !== filters.category) return false;
      if (filters.status !== 'all') {
        const status = getMarkerVerificationStatus(m.confirmCount, m.rejectCount);
        if (status !== filters.status) return false;
      }
      return true;
    });
  }, [markers, filters, isMyMarkersOnly, myExplorerUid]);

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
    let stallWatchdog: ReturnType<typeof setTimeout> | null = null;
    let invalidateRafId: number | null = null;

    setImageReady(false);
    setImageFailed(false);
    setUsingGridFallback(false);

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
        const orderedCandidates = buildOrderedRuntimeMapCandidates(
          effectiveMapCfg,
          resolveRelativeAssetUrl,
          primaryResolved,
          activeGame?.genre,
        );
        const sameGameSafeAsset = resolveRelativeAssetUrl(
          getDefaultSameGameMapAsset(
            effectiveMapCfg.gameId,
            effectiveMapCfg.mapId,
            activeGame?.genre,
          ),
        );

        let chosenSource: {
          sourceType: 'image_url' | 'xyz_tiles' | 'uploaded_image';
          sourceUrl: string;
        } | null = null;
        let candidateStartIndex = 0;

        if (forcedRuntimeSource) {
          chosenSource = {
            sourceType: forcedRuntimeSource.sourceType,
            sourceUrl: forcedRuntimeSource.sourceUrl,
          };
          candidateStartIndex = Math.max(0, forcedRuntimeSource.queueStartIndex);
        } else {
          const bestSource = await resolveBestMapSourceWithFallback(
            effectiveMapCfg,
            resolveRelativeAssetUrl,
            primaryResolved,
            { allowIframeEmbed: false, activeGameGenre: activeGame?.genre },
          );
          if (cancelled) return;

          if (
            bestSource &&
            bestSource.sourceType !== 'iframe_embed' &&
            bestSource.sourceType !== 'maplibre_vector'
          ) {
            chosenSource = {
              sourceType: bestSource.sourceType,
              sourceUrl: bestSource.sourceUrl,
            };
            const matchedIdx = orderedCandidates.findIndex(
              (c) => c.resolvedUrl === bestSource.sourceUrl && c.sourceType === bestSource.sourceType,
            );
            candidateStartIndex = matchedIdx >= 0 ? matchedIdx : 0;
          } else {
            const firstDirect = orderedCandidates.find(
              (c) => c.sourceType !== 'iframe_embed' && c.sourceType !== 'maplibre_vector',
            );
            if (
              firstDirect &&
              firstDirect.sourceType !== 'iframe_embed' &&
              firstDirect.sourceType !== 'maplibre_vector'
            ) {
              chosenSource = {
                sourceType: firstDirect.sourceType,
                sourceUrl: firstDirect.resolvedUrl,
              };
              candidateStartIndex = orderedCandidates.indexOf(firstDirect);
            } else {
              chosenSource = {
                sourceType: 'image_url',
                sourceUrl: sameGameSafeAsset,
              };
              candidateStartIndex = Math.max(0, orderedCandidates.length - 1);
            }
          }
        }

        const remainingQueue = orderedCandidates.slice(candidateStartIndex + 1);
        const isXyz = chosenSource.sourceType === 'xyz_tiles';
        const resolvedUrl = chosenSource.sourceUrl || '';
        const tileSize = mapConfig.tileSize || 256;
        const worldSpan = Math.max(mapConfig.coordWidth, mapConfig.coordHeight);

        const crs = isXyz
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
          minZoom: mapConfig.minZoom ?? (isXyz ? 0 : -4),
          maxZoom: mapConfig.maxZoom ?? (isXyz ? 6 : 3),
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
        setLeafletReadyNonce((n) => n + 1);

        const clearStallWatchdog = () => {
          if (stallWatchdog) {
            clearTimeout(stallWatchdog);
            stallWatchdog = null;
          }
        };

        const advanceToNextQueueSource = (
          failedUrl: string,
          onHotSwapImageUrl?: (nextUrl: string) => void,
        ) => {
          if (cancelled) return;
          clearStallWatchdog();
          while (remainingQueue.length > 0) {
            const nextCand = remainingQueue.shift()!;
            if (nextCand.sourceType === 'maplibre_vector') {
              continue;
            }
            if (nextCand.sourceType === 'iframe_embed') {
              if (onEscalateToEmbed) {
                emitCircuitFailover({
                  resourceKind: 'embed',
                  gameId: mapConfig.gameId,
                  mapId: mapConfig.mapId,
                  fromUrl: failedUrl,
                  toUrl: nextCand.resolvedUrl,
                  usedBackupIndex: Math.max(0, nextCand.priorityIndex),
                  circuitTripped: true,
                  timestampMs: Date.now(),
                });
                onEscalateToEmbed(nextCand.resolvedUrl);
                return;
              }
              continue;
            }
            if (nextCand.resolvedUrl === failedUrl) continue;

            const nextIdx = orderedCandidates.indexOf(nextCand);
            emitCircuitFailover({
              resourceKind: 'map',
              gameId: mapConfig.gameId,
              mapId: mapConfig.mapId,
              fromUrl: failedUrl,
              toUrl: nextCand.resolvedUrl,
              usedBackupIndex: Math.max(0, nextCand.priorityIndex),
              circuitTripped: true,
              timestampMs: Date.now(),
            });

            // Hot-swap inside active Leaflet map when source stays non-XYZ image overlay;
            // remount cleanly with matching CRS whenever switching into/out of XYZ tiles.
            if (!isXyz && nextCand.sourceType !== 'xyz_tiles' && onHotSwapImageUrl) {
              onHotSwapImageUrl(nextCand.resolvedUrl);
              return;
            }
            setForcedRuntimeSource({
              sourceType: nextCand.sourceType,
              sourceUrl: nextCand.resolvedUrl,
              queueStartIndex: Math.max(0, nextIdx),
            });
            return;
          }

          if (sameGameSafeAsset && failedUrl !== sameGameSafeAsset && !isXyz && onHotSwapImageUrl) {
            onHotSwapImageUrl(sameGameSafeAsset);
            return;
          }
          mountTacticalGridLayer(map);
          setUsingGridFallback(true);
          setImageReady(true);
        };

        if (!resolvedUrl) {
          mountTacticalGridLayer(map);
          setUsingGridFallback(true);
          setImageReady(true);
        } else if (isXyz) {
          let loadedTiles = 0;
          let failedTiles = 0;
          let switchedFromXyz = false;
          const tileLayer = L.tileLayer(resolvedUrl, {
            minZoom: mapConfig.minZoom ?? 0,
            maxNativeZoom: mapConfig.maxNativeZoom ?? 4,
            maxZoom: mapConfig.maxZoom ?? 6,
            tileSize,
            bounds,
            noWrap: true,
            crossOrigin: 'anonymous',
          }).addTo(map);

          const triggerXyzFailover = () => {
            if (cancelled || switchedFromXyz || loadedTiles > 0) return;
            switchedFromXyz = true;
            recordProviderFailure(resolvedUrl);
            map.removeLayer(tileLayer);
            advanceToNextQueueSource(resolvedUrl);
          };

          tileLayer.on('tileload', () => {
            loadedTiles += 1;
            clearStallWatchdog();
            recordProviderSuccess(resolvedUrl);
            if (!cancelled) setImageReady(true);
          });
          tileLayer.on('load', () => {
            clearStallWatchdog();
            if (!cancelled) setImageReady(true);
          });
          tileLayer.on('tileerror', () => {
            failedTiles += 1;
            if (!cancelled && loadedTiles === 0 && failedTiles >= 6) {
              triggerXyzFailover();
            }
          });
          stallWatchdog = setTimeout(() => {
            if (!cancelled && loadedTiles === 0) {
              triggerXyzFailover();
            }
          }, 8000);
          fallbackTimer = setTimeout(() => {
            if (!cancelled) setImageReady(true);
          }, 900);
        } else {
          const overlay = L.imageOverlay(resolvedUrl, bounds, {
            interactive: false,
          }).addTo(map);

          const imgEl = overlay.getElement();
          if (imgEl && chosenSource.sourceType === 'image_url') {
            imgEl.setAttribute('referrerpolicy', 'no-referrer');
          }

          let proxyAttempted = resolvedUrl.startsWith('/api/map-proxy');
          let activeOverlayUrl = resolvedUrl;
          let settledCurrentOverlay = false;

          const armOverlayWatchdog = (expectedUrl: string) => {
            clearStallWatchdog();
            if (/^https?:\/\//i.test(expectedUrl)) {
              stallWatchdog = setTimeout(() => {
                if (!cancelled && !settledCurrentOverlay && activeOverlayUrl === expectedUrl) {
                  handleOverlayError();
                }
              }, 8000);
            }
          };

          const handleOverlayError = () => {
            if (cancelled) return;
            clearStallWatchdog();
            recordProviderFailure(activeOverlayUrl);
            if (!proxyAttempted && !isStaticGitHubPagesHost()) {
              const proxyUrl = buildMapProxyUrl(activeOverlayUrl);
              if (proxyUrl) {
                proxyAttempted = true;
                activeOverlayUrl = proxyUrl;
                settledCurrentOverlay = false;
                overlay.setUrl(proxyUrl);
                armOverlayWatchdog(proxyUrl);
                return;
              }
            }
            advanceToNextQueueSource(activeOverlayUrl, (nextUrl) => {
              proxyAttempted = nextUrl.startsWith('/api/map-proxy');
              activeOverlayUrl = nextUrl;
              settledCurrentOverlay = false;
              overlay.setUrl(nextUrl);
              armOverlayWatchdog(nextUrl);
            });
          };

          overlay.on('load', () => {
            const el = overlay.getElement();
            if (el && el.naturalWidth === 0) {
              handleOverlayError();
              return;
            }
            settledCurrentOverlay = true;
            clearStallWatchdog();
            recordProviderSuccess(activeOverlayUrl);
            if (!cancelled) setImageReady(true);
          });
          overlay.on('error', handleOverlayError);
          armOverlayWatchdog(resolvedUrl);
        }

        const routesGroup = L.layerGroup().addTo(map);
        routesLayerRef.current = routesGroup;

        const markersGroup = L.layerGroup().addTo(map);
        markersLayerRef.current = markersGroup;

        const rulerGroup = L.layerGroup().addTo(map);
        rulerLayerRef.current = rulerGroup;

        const minZ = map.getMinZoom();
        const maxZ = map.getMaxZoom();
        const urlParams = readUrlSessionParams();
        const hasUrlViewport =
          urlParams.gameId === mapConfig.gameId &&
          typeof urlParams.x === 'number' &&
          typeof urlParams.z === 'number';
        const savedViewport = loadMapViewportSnapshot(mapConfig.gameId, mapConfig.mapId);

        if (hasUrlViewport) {
          const clampedX = Math.max(0, Math.min(mapConfig.coordWidth, urlParams.x!));
          const clampedZ = Math.max(0, Math.min(mapConfig.coordHeight, urlParams.z!));
          const clampedZoom = Math.max(
            minZ,
            Math.min(maxZ, typeof urlParams.zoom === 'number' ? urlParams.zoom : Math.min(maxZ, 2)),
          );
          map.setView([clampedZ, clampedX], clampedZoom, { animate: false });
        } else if (savedViewport) {
          const clampedX = Math.max(0, Math.min(mapConfig.coordWidth, savedViewport.centerX));
          const clampedZ = Math.max(0, Math.min(mapConfig.coordHeight, savedViewport.centerZ));
          const clampedZoom = Math.max(minZ, Math.min(maxZ, savedViewport.zoom));
          map.setView([clampedZ, clampedX], clampedZoom, { animate: false });
        } else {
          map.fitBounds(bounds, { padding: [0, 0] });
        }

        let viewportSaveTimer: ReturnType<typeof setTimeout> | null = null;
        const persistCurrentViewport = () => {
          if (!activeMap) return;
          try {
            const center = activeMap.getCenter();
            const zoom = activeMap.getZoom();
            const centerX = Math.max(0, Math.min(mapConfig.coordWidth, center.lng));
            const centerZ = Math.max(0, Math.min(mapConfig.coordHeight, center.lat));
            saveMapViewportSnapshot(mapConfig.gameId, mapConfig.mapId, {
              centerX,
              centerZ,
              zoom,
              selectedMarkerId: selectedMarkerIdRef.current || undefined,
            });
            onViewportChange?.({ centerX, centerZ, zoom });
          } catch {
            // ignore leaflet teardown errors
          }
        };
        const scheduleViewportSave = () => {
          if (viewportSaveTimer) clearTimeout(viewportSaveTimer);
          viewportSaveTimer = setTimeout(persistCurrentViewport, 160);
        };
        const handlePageHideOrBlur = () => {
          if (document.visibilityState === 'hidden' || document.visibilityState === 'visible') {
            persistCurrentViewport();
          }
        };

        map.on('moveend', scheduleViewportSave);
        map.on('zoomend', scheduleViewportSave);
        window.addEventListener('pagehide', persistCurrentViewport);
        document.addEventListener('visibilitychange', handlePageHideOrBlur);

        invalidateRafId = requestAnimationFrame(() => {
          invalidateRafId = null;
          safeInvalidateSize(map);
        });
        window.addEventListener('resize', handleResize);

        const prevCleanupExtra = () => {
          if (viewportSaveTimer) clearTimeout(viewportSaveTimer);
          persistCurrentViewport();
          map.off('moveend', scheduleViewportSave);
          map.off('zoomend', scheduleViewportSave);
          window.removeEventListener('pagehide', persistCurrentViewport);
          document.removeEventListener('visibilitychange', handlePageHideOrBlur);
        };
        (map as unknown as { _atlasViewportCleanup?: () => void })._atlasViewportCleanup =
          prevCleanupExtra;
      } catch {
        if (!cancelled) {
          try {
            const fallbackMap = L.map(container, {
              crs: L.CRS.Simple,
              minZoom: -4,
              maxZoom: 3,
              zoomControl: false,
              attributionControl: false,
            });
            activeMap = fallbackMap;
            mapInstanceRef.current = fallbackMap;
            setLeafletReadyNonce((n) => n + 1);
            mountTacticalGridLayer(fallbackMap);
            routesLayerRef.current = L.layerGroup().addTo(fallbackMap);
            markersLayerRef.current = L.layerGroup().addTo(fallbackMap);
            rulerLayerRef.current = L.layerGroup().addTo(fallbackMap);
            fallbackMap.fitBounds(bounds, { padding: [0, 0] });
            setUsingGridFallback(true);
            setImageReady(true);
          } catch {
            setImageFailed(true);
          }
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
      if (stallWatchdog) clearTimeout(stallWatchdog);
      window.removeEventListener('resize', handleResize);
      if (activeMap) {
        const extraCleanup = (activeMap as unknown as { _atlasViewportCleanup?: () => void })
          ._atlasViewportCleanup;
        extraCleanup?.();
        activeMap.remove();
        activeMap = null;
      }
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      routesLayerRef.current = null;
      rulerLayerRef.current = null;
    };
  }, [mapConfig, activeGame?.genre, forcedRuntimeSource, onViewportChange, onEscalateToEmbed]);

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
  }, [focusRequest?.seq, focusRequest, mapConfig.sourceType, mapConfig.maxZoom, leafletReadyNonce, imageReady]);

  // 5. Render filtered community markers onto Leaflet layer
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();

    filteredMarkers.forEach((marker) => {
      const cat = CATEGORY_META_BY_ID[marker.category] || COMMUNITY_CATEGORIES[0];
      const status = getMarkerVerificationStatus(marker.confirmCount, marker.rejectCount);
      const isSelected = marker.id === selectedMarkerId;
      const isDiscovered = foundIds.includes(marker.id);

      const statusRing = isDiscovered
        ? '#22c55e'
        : status === 'verified'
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
          opacity: ${isDiscovered ? 0.78 : 1};
          box-shadow: 0 3px 12px rgba(0,0,0,0.75)${isSelected ? ', 0 0 0 4px rgba(251,191,36,0.35)' : ''};
          display: flex;
          align-items: center;
          justify-content: center;
          color: #090d14;
          font-weight: 800;
          font-size: ${isSelected ? 14 : 12}px;
          font-family: 'JetBrains Mono', monospace;
          transition: transform 0.15s ease;
        ">${isDiscovered ? '✓' : escapeHtml(cat.glyph)}</div>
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
  }, [filteredMarkers, selectedMarkerId, foundIds, imageReady, routeDraftMode, lang]);

  // 5b. Render active Exploration Route or Draft Route polyline + numbered step badges
  useEffect(() => {
    const rGroup = routesLayerRef.current;
    if (!rGroup) return;
    rGroup.clearLayers();
    if (!appCfg.routesAndLayersEnabled) return;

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
  }, [activeRouteStops, routeDraftMode, routeDraftIds, markers, imageReady, appCfg.routesAndLayersEnabled]);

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
      if (provider === 'firebase' && isFirestoreCloudEnabled() && user) {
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

  const unifiedPayload = useMemo<UnifiedGameMapPayload>(
    () =>
      buildUnifiedMapPayload({
        game: activeGame || {
          id: mapConfig.gameId,
          name: mapConfig.name,
          nameAr: mapConfig.nameAr,
          shortName: mapConfig.gameId,
          badgeText: mapConfig.gameId,
          mode: 'community_explore',
          storageNamespace: mapConfig.gameId,
        },
        mapConfig,
        markers,
        lang: lang === 'tr' ? 'en' : lang,
      }),
    [activeGame, mapConfig, markers, lang],
  );

  const handleDiscoverNewSecrets = useCallback(async () => {
    if (mapConfig.gameId === 'arma_reforger' || scanningSecrets) return;
    setScanningSecrets(true);
    try {
      const langKey = lang === 'tr' ? 'en' : lang;
      const { addedCount, newMarkers } = await discoverAndInjectNewSecrets(unifiedPayload, langKey);
      setModerationToastIsError(false);
      if (addedCount > 0) {
        setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
        const preview = newMarkers
          .slice(0, 4)
          .map((m) => m.title[langKey] || m.title.ar || m.title.en)
          .join(' · ');
        setModerationToast(
          isAr
            ? `تم اكتشاف وإضافة ${addedCount} مكان سري جديد على الخريطة (${preview}).`
            : `Discovered and added ${addedCount} new secret spot(s) to the map (${preview}).`,
        );
      } else {
        setModerationToast(
          isAr
            ? 'تم الفحص؛ لا توجد أماكن سرية جديدة إضافية حالياً.'
            : 'Scan complete; no additional new secrets found right now.',
        );
      }
      setTimeout(() => setModerationToast(null), 5000);
    } catch (err) {
      setModerationToastIsError(true);
      setModerationToast(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر جلب الأماكن السرية الجديدة حالياً.'
            : 'Failed to scan for new secret spots.',
      );
      setTimeout(() => setModerationToast(null), 6000);
    } finally {
      setScanningSecrets(false);
    }
  }, [mapConfig.gameId, mapConfig.mapId, scanningSecrets, lang, unifiedPayload, isAr]);

  const handleToggleDiscovered = useCallback(
    (markerId: string) => {
      const key = `found_markers_${mapConfig.gameId}`;
      const current = readFoundMarkerIds(mapConfig.gameId);
      const next = current.includes(markerId)
        ? current.filter((id) => id !== markerId)
        : [...current, markerId];
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      setFoundIds(next);
    },
    [mapConfig.gameId],
  );

  const effectiveAiUpdateBusy = aiUpdateBusy || localAiBusy;
  const effectiveUrlImportBusy = urlImportBusy || localUrlImportBusy;

  const handleTriggerAiUpdateNow = useCallback(async () => {
    if (mapConfig.gameId === 'arma_reforger' || effectiveAiUpdateBusy) return;
    if (onAiUpdateNow) {
      await onAiUpdateNow();
      return;
    }
    setLocalAiBusy(true);
    try {
      await handleDiscoverNewSecrets();
    } finally {
      setLocalAiBusy(false);
    }
  }, [mapConfig.gameId, effectiveAiUpdateBusy, onAiUpdateNow, handleDiscoverNewSecrets]);

  const handleTriggerAutoImportUrl = useCallback(
    async (rawUrl: string) => {
      if (mapConfig.gameId === 'arma_reforger' || effectiveUrlImportBusy) return;
      if (onAutoImportUrl) {
        await onAutoImportUrl(rawUrl);
        return;
      }
      setLocalUrlImportBusy(true);
      try {
        const res = await autoImportGameFromUrl({
          url: rawUrl,
          user,
          skipGitHubPush: true,
        });
        setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
        setModerationToastIsError(false);
        setModerationToast(
          isAr
            ? `تم فك الرابط واستيراد ${res.markersAdded} موقعاً لـ ${res.game.nameAr || res.game.name}.`
            : `Unwrapped URL and imported ${res.markersAdded} spot(s) for ${res.game.name}.`,
        );
        setTimeout(() => setModerationToast(null), 5000);
      } catch (err) {
        setModerationToastIsError(true);
        setModerationToast(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر الاستيراد التلقائي من الرابط.'
              : 'Failed to auto-import URL.',
        );
        setTimeout(() => setModerationToast(null), 6000);
        throw err;
      } finally {
        setLocalUrlImportBusy(false);
      }
    },
    [mapConfig.gameId, mapConfig.mapId, effectiveUrlImportBusy, onAutoImportUrl, user, isAr],
  );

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
      } else if (provider === 'firebase' && isFirestoreCloudEnabled() && user) {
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
          sourceScope: provider === 'firebase' && isFirestoreCloudEnabled() && user ? 'cloud' : 'local',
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
      if (provider === 'firebase' && isFirestoreCloudEnabled() && selectedMarker.sourceScope === 'cloud' && user) {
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
      if (provider === 'firebase' && isFirestoreCloudEnabled() && selectedMarker.sourceScope === 'cloud' && user) {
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

  return (
    <div
      style={themeVars}
      className="relative flex-1 min-h-0 h-full w-full bg-[#0B1018] overflow-hidden select-none"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Slim Single Top Bar in Full-Screen /maps Mode */}
      {(onBack || onOpenGameHub) && (
        <div className="absolute top-3 inset-x-3 z-[850] pointer-events-none flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-[#0B1018]/92 backdrop-blur-xl border border-white/10 px-2.5 py-1.5 shadow-2xl max-w-[calc(100%-64px)]">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label={isAr ? 'العودة للرئيسية' : 'Back Home'}
                className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <BackIcon className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenGameHub}
              className="flex items-center gap-2 min-w-0 px-1.5 cursor-pointer"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: effectiveTheme.accent }}
              />
              <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                {gameDisplayName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          </div>
          {onOpenCommandSearch && (
            <button
              type="button"
              onClick={onOpenCommandSearch}
              aria-label={t.qaSearchPlaceholder || 'Search'}
              className="pointer-events-auto h-10 w-10 rounded-xl bg-[#0B1018]/92 backdrop-blur-xl border border-white/10 text-slate-200 hover:text-white flex items-center justify-center shadow-2xl shrink-0 cursor-pointer me-12"
            >
              <Search className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
      {/* Unified Quick Control Menu (Controlled from Admin Room) */}
      {effectiveShowQuickMenu && (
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
            setIsMyMarkersOnly(false);
            updateFilters(DEFAULT_FILTERS);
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
          isOwner={effectiveCanUseMapAi}
          onOwnerFetchSecrets={
            effectiveCanUseMapAi && mapConfig.gameId !== 'arma_reforger'
              ? () => void handleDiscoverNewSecrets()
              : undefined
          }
          isOwnerFetchBusy={scanningSecrets}
          onAiUpdateNow={
            effectiveCanUseMapAi && mapConfig.gameId !== 'arma_reforger'
              ? handleTriggerAiUpdateNow
              : undefined
          }
          aiUpdateBusy={effectiveAiUpdateBusy}
          onAutoImportUrl={
            effectiveCanUseMapAi && mapConfig.gameId !== 'arma_reforger'
              ? handleTriggerAutoImportUrl
              : undefined
          }
          urlImportBusy={effectiveUrlImportBusy}
        />
      )}

      {/* Full-Screen Leaflet Canvas (or Automatic Fallback Iframe / Unified Canvas) */}
      {unifiedCanvasMode || imageFailed ? (
        <div
          className={`w-full h-full overflow-y-auto bg-[#070b11] px-3 sm:px-6 pb-6 ${
            hasPortalTabs || !ui.showTopBar ? 'pt-14 sm:pt-16' : 'pt-28 sm:pt-32'
          }`}
        >
          <div className="max-w-5xl mx-auto">
            <UnifiedGameMapCanvas
              mapData={unifiedPayload}
              lang={lang === 'tr' ? 'en' : lang}
              heightClassName="h-[62vh] min-h-[380px]"
              showFilterBar={effectiveShowFilterBar}
              showAiControls={false}
              onMapChange={(updated) => {
                saveUnifiedGameMap(updated);
                persistDiscoveredSecretsToGameStores({
                  gameId: mapConfig.gameId,
                  mapId: mapConfig.mapId,
                  items: updated.markers,
                  coordWidth: mapConfig.coordWidth,
                  coordHeight: mapConfig.coordHeight,
                });
                setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
              }}
            />
          </div>
        </div>
      ) : (
        <>
          <div ref={mapContainerRef} className="w-full h-full z-0" />

          {/* Initial Map Loading Overlay */}
          {!imageReady && (
            <div className="absolute inset-0 z-[500] flex items-center justify-center bg-[#070b11]/80 pointer-events-none">
              <div className="px-4 py-2.5 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-white/10 text-xs font-semibold text-slate-200 shadow-2xl">
                {t.exploreStatusLoadingMap}
              </div>
            </div>
          )}

          {usingGridFallback && (
            <div className="pointer-events-none absolute bottom-20 start-3 sm:start-4 z-[600] rounded-lg border border-slate-700/80 bg-slate-950/85 px-2.5 py-1 text-[11px] font-mono text-slate-300 backdrop-blur-md">
              {isAr ? 'وضع شبكة الإحداثيات التكتيكية' : 'Tactical Coordinate Grid Mode'}
            </div>
          )}
        </>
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

      {/* Collapsible Floating Filter, Routes & Explorer Leaderboard below Slim Top Bar */}
      <div
        className={`absolute ${
          onBack || onOpenGameHub
            ? 'top-16 sm:top-[68px]'
            : hasPortalTabs || !ui.showTopBar
              ? 'top-3 sm:top-4'
              : 'top-[68px] sm:top-[72px]'
        } inset-x-2.5 sm:inset-x-4 z-[800] flex flex-col items-start gap-2 pointer-events-none max-w-5xl mx-auto`}
      >
        {(effectiveShowFilterBar || effectiveShowRoutesBar || isMyMarkersOnly) && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            {effectiveShowFilterBar && (
              <button
                type="button"
                onClick={toggleFiltersOpen}
                aria-expanded={filtersOpen}
                className="min-h-[38px] px-3.5 rounded-xl bg-slate-950/75 hover:bg-slate-900/90 backdrop-blur-xl border border-white/10 text-xs font-bold text-slate-100 shadow-lg flex items-center gap-2 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" style={{ color: effectiveTheme.accent }} />
                <span>{t.exploreFiltersLabel}</span>
                {activeFilterCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums" style={{ color: effectiveTheme.accent }}>
                    ({activeFilterCount})
                  </span>
                )}
                <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                  · {filteredMarkers.length}/{markers.length}
                </span>
                {filtersOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            )}

            {effectiveShowRoutesBar && (filtersOpen || routesOpen || Boolean(activeRouteId)) && (
              <button
                type="button"
                onClick={() => {
                  setRoutesOpen((v) => !v);
                  setExplorersOpen(false);
                  setFiltersOpen(false);
                }}
                style={
                  routesOpen || activeRouteId
                    ? { backgroundColor: effectiveTheme.accent, color: '#090d14', borderColor: effectiveTheme.accent }
                    : undefined
                }
                className={`min-h-[38px] px-3 rounded-xl backdrop-blur-xl border text-xs font-bold shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                  routesOpen || activeRouteId
                    ? ''
                    : 'bg-slate-950/75 hover:bg-slate-900/90 text-slate-100 border-white/10'
                }`}
              >
                <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.exploreRoutesBtn}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  ({routes.length})
                </span>
              </button>
            )}

            {effectiveShowFilterBar && (filtersOpen || explorersOpen) && (
              <button
                type="button"
                onClick={() => {
                  setExplorersOpen((v) => !v);
                  setRoutesOpen(false);
                  setFiltersOpen(false);
                }}
                className={`min-h-[38px] px-3 rounded-xl backdrop-blur-xl border text-xs font-bold shadow-lg flex items-center gap-1.5 transition-colors cursor-pointer ${
                  explorersOpen
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-slate-950/75 hover:bg-slate-900/90 text-slate-100 border-white/10'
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

            {isMyMarkersOnly && (
              <button
                type="button"
                onClick={() => setIsMyMarkersOnly(false)}
                style={{ borderColor: effectiveTheme.accent, color: effectiveTheme.accent }}
                className="min-h-[38px] px-3 rounded-xl bg-slate-950/85 backdrop-blur-xl border text-xs font-semibold shadow-lg flex items-center gap-1.5 cursor-pointer"
              >
                <span>{t.qcMyMarkersBtn}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {effectiveShowFilterBar && activeFilterCount > 0 && !filtersOpen && (
              <button
                type="button"
                onClick={() => updateFilters(DEFAULT_FILTERS)}
                style={{ color: effectiveTheme.accent }}
                className="min-h-[38px] px-3 rounded-xl bg-slate-950/75 hover:bg-slate-900/90 backdrop-blur-xl border border-white/10 text-xs font-semibold shadow-lg cursor-pointer"
              >
                {t.exploreResetFilters}
              </button>
            )}
          </div>
        )}

        {effectiveShowFilterBar && filtersOpen && (
          <div className="pointer-events-auto w-full rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/10 p-2 shadow-2xl flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => updateFilters({ category: 'all' })}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer border ${
                filters.category === 'all'
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                  : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
              }`}
            >
              {t.exploreAllCategories} ({markers.length})
            </button>

            {COMMUNITY_CATEGORIES.map((cat) => {
              const active = filters.category === cat.id;
              const count = markers.filter((m) => m.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => updateFilters({ category: active ? 'all' : cat.id })}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer border ${
                    active
                      ? 'bg-slate-100 text-slate-950 border-white shadow'
                      : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{formatExploreCategoryLabel(cat.id)}</span>
                  <span className={`font-mono tabular-nums text-[11px] ${active ? 'text-slate-700' : 'text-slate-400'}`}>
                    {count}
                  </span>
                </button>
              );
            })}

            <select
              aria-label={t.exploreFilterStatus}
              value={filters.status}
              onChange={(e) => updateFilters({ status: e.target.value as MarkerVerificationStatus | 'all' })}
              className="min-h-[38px] px-2.5 rounded-xl bg-slate-900/90 border border-white/10 text-xs font-semibold text-slate-200 shrink-0 focus:outline-none focus:border-amber-400"
            >
              <option value="all">{t.exploreAllStatuses}</option>
              <option value="verified">{t.exploreStatusVerified}</option>
              <option value="pending">{t.exploreStatusPending}</option>
              <option value="disputed">{t.exploreStatusDisputed}</option>
            </select>
          </div>
        )}

        {effectiveShowRoutesBar && routesOpen && (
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

        {effectiveShowFilterBar && explorersOpen && (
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
          <div
            className={`pointer-events-auto border px-3.5 py-2 rounded-xl text-xs font-semibold shadow-lg ${
              moderationToastIsError
                ? 'bg-rose-950/95 border-rose-500/40 text-rose-200'
                : 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200'
            }`}
          >
            {moderationToast}
          </div>
        )}

        {loadError && (
          <div className="pointer-events-auto bg-rose-950/95 border border-rose-500/50 text-rose-200 px-3 py-2 rounded-xl text-xs">
            {loadError}
          </div>
        )}
      </div>

      {/* Active Route Step-Through Floating Bar */}
      {effectiveShowRoutesBar && activeRoute && activeRouteStops.length > 0 && !selectedMarker && !draftCoords && (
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

      {/* Map Zoom +/- Controls (Controlled from Admin Room) */}
      {effectiveShowZoomControls && (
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
      {effectiveShowBottomControls && (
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
                    {formatExploreCategoryLabel(selectedMarker.category)}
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
                    loading="lazy"
                    decoding="async"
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

            {/* Trust Badge Row + Mark as Discovered & Bookmark */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
              {renderVerificationSummary(selectedMarker.confirmCount, selectedMarker.rejectCount)}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const res = toggleBookmarkSpot({
                      gameId: mapConfig.gameId,
                      gameName: activeGame?.name || mapConfig.gameId,
                      gameNameAr: activeGame?.nameAr || mapConfig.gameId,
                      mapId: mapConfig.mapId,
                      markerId: selectedMarker.id,
                      title: selectedMarker.title,
                      localizedTitle: selectedMarker.localizedTitle as LocalizedTextMap | undefined,
                      category: selectedMarker.category,
                      x: selectedMarker.x,
                      z: selectedMarker.z,
                      accentColor: effectiveTheme.accent,
                    });
                    setSelectedBookmarked(res.bookmarked);
                  }}
                  aria-label={isAr ? 'حفظ في المفضلة' : 'Save spot bookmark'}
                  title={isAr ? 'حفظ في المفضلة السريعة' : 'Save spot to quick bookmarks'}
                  className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    selectedBookmarked
                      ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                      : 'bg-slate-900 hover:bg-slate-800 border-white/15 text-slate-300'
                  }`}
                >
                  <IconBookmarkBeacon2039 className="w-3.5 h-3.5 shrink-0" />
                  <span>{selectedBookmarked ? (isAr ? 'محفوظة' : 'Saved') : (isAr ? 'حفظ' : 'Save')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleDiscovered(selectedMarker.id)}
                  className={`min-h-[34px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    foundIds.includes(selectedMarker.id)
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : 'bg-slate-900 hover:bg-slate-800 border-white/15 text-slate-200'
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {foundIds.includes(selectedMarker.id)
                      ? isAr
                        ? '✓ تم الاكتشاف'
                        : '✓ Discovered'
                      : isAr
                        ? 'تحديد كمكتشف'
                        : 'Mark as Discovered'}
                  </span>
                </button>
                <span className="text-slate-400 font-mono tabular-nums">
                  {new Date(selectedMarker.createdAtMs).toLocaleDateString(
                    dateLocale,
                    { month: 'short', day: 'numeric' },
                  )}
                </span>
              </div>
            </div>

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
                                isAr ? 'ar-EG' : 'en-US',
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
                      <span className="truncate">{formatExploreCategoryLabel(cat.id)}</span>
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
                    loading="lazy"
                    decoding="async"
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
  );
};
