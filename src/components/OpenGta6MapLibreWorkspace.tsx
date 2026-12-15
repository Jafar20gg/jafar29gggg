import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  List,
  Loader2,
  MapPin,
  Minus,
  Moon,
  Mountain,
  Navigation,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Route as RouteIcon,
  Ruler,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
  XCircle,
} from 'lucide-react';
import { isFirestoreCloudEnabled } from '../firebase';
import { resolveActiveBackendProvider } from '../config/backendConfig';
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
import {
  castSingleVote,
  createCloudExplorationRoute,
  createCloudMarkerTip,
  createCommunityMarker,
  deleteCloudExplorationRoute,
  subscribeToExplorationRoutes,
  subscribeToMapMarkers,
} from '../services/communityMarkersService';
import {
  getMarkerVerificationStatus,
  shouldAutoDeleteMarker,
} from '../services/gameIsolation';
import {
  DEFAULT_EXPLORE_QUICK_UI,
  getThemeCssVariables,
  resolveGameTheme,
} from '../services/gameThemeService';
import {
  applyNextPhase2StyleEnhancements,
  buildLocationsGeoJson,
  detectWebGL2Support,
  gameCoordsToLngLat,
  getLightSpecForMode,
  getOpenGta6MaxBounds,
  GTA6_PROGRESS_UPDATED_EVENT,
  Gta6MapStyleMode,
  Gta6VectorDataset,
  Gta6VectorPinFeatureProps,
  libreZoomToOpenGta6,
  lngLatToGameCoords,
  loadGta6FoundPinIds,
  loadGta6HideFound,
  loadGta6MapStyleMode,
  loadGta6VectorDataset,
  mergeGta6AndCommunityPins,
  normalizeNextGta6StyleMode,
  OPEN_GTA6_DEFAULT_LIBRE_ZOOM,
  OPEN_GTA6_INITIAL_VIEW,
  OpenGta6GroupId,
  openGta6ZoomToLibre,
  saveGta6HideFound,
  saveGta6MapStyleMode,
  toggleGta6FoundPinId,
} from '../services/gta6MapLibreService';
import { useDataProfile } from '../services/dataProfileService';
import { applySafe3DAndTerrain } from '../services/unifiedMapLibreEngine';
import {
  sanitizeVisitorMapTitle,
  validateMarkerImageUrl,
} from '../services/mapImageService';
import {
  getOpenGta6Attribution,
  loadCachedOpenGta6Bundle,
  OPEN_GTA6_ATTRIBUTION_EN,
} from '../services/openGta6MapService';
import {
  buildLocationShareUrl,
  isSpotBookmarked,
  readUrlSessionParams,
  recordRecentSpot,
  toggleBookmarkSpot,
} from '../services/sessionResumeService';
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
  toggleVisitorVote,
} from '../services/staticDataService';
import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExplorationRoute,
  ExploreMapConfig,
  ExploreQuickUiSettings,
  GameDefinition,
  GameThemeTokens,
  PlatformLocale,
  VoteChoice,
} from '../types';
import { ExploreFocusRequest } from './CommunityExploreMap';
import { ThreeDotMenu } from './ThreeDotMenu';
import { MapFiltersBottomSheet } from './MapFiltersBottomSheet';
import { loadVisitorDefaultMapStyle } from './VisitorSettingsView';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';

function splitPinSteps(text: string | undefined, fallbackText: string): string[] {
  const source = (text || '').trim() || fallbackText.trim();
  if (!source) return [];
  const parts = source
    .split(/(?:\r?\n|[.;•]|(?:\s+-\s+)|(?:\b\d+\)\s*))/)
    .map((s) => s.replace(/^\d+[.)\-:\s]+/, '').trim())
    .filter((s) => s.length >= 6);
  return parts.slice(0, 3);
}

interface OpenGta6MapLibreWorkspaceProps {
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
  onBack?: () => void;
  onOpenGameHub?: () => void;
  onOpenCommandSearch?: () => void;
  onViewportChange?: (viewport: {
    centerX: number;
    centerZ: number;
    zoom: number;
  }) => void;
}

type CompanionTab = 'secrets' | 'markers' | 'routes' | 'explorers';

const ATLAS_STYLE_OPTIONS: ReadonlyArray<{
  id: Gta6MapStyleMode;
  ar: string;
  en: string;
}> = [
  { id: 'normal', ar: 'عادي', en: 'Normal' },
  { id: 'night', ar: 'ليلي تكتيكي', en: 'Tactical Night' },
  { id: 'terrain', ar: 'تضاريس', en: 'Terrain' },
  { id: 'satellite', ar: 'قمر صناعي', en: 'Satellite' },
];

const ATLAS_NEXT_3_STYLE_OPTIONS: ReadonlyArray<{
  id: Gta6MapStyleMode;
  ar: string;
  en: string;
}> = [
  { id: 'normal', ar: 'عادي', en: 'Normal' },
  { id: 'night', ar: 'ليلي تكتيكي', en: 'Tactical Night' },
  { id: 'satellite', ar: 'قمر صناعي 3D', en: 'Satellite 3D' },
];

const GROUP_LABELS: Record<
  OpenGta6GroupId,
  { ar: string; en: string }
> = {
  all: { ar: 'الكل', en: 'All' },
  secrets: { ar: 'الأسرار والكنوز', en: 'Secrets & Easter Eggs' },
  Collectibles: { ar: 'المقتنيات', en: 'Collectibles' },
  Activities: { ar: 'الأنشطة', en: 'Activities' },
  Crime: { ar: 'المهام والجريمة', en: 'Crime' },
  Places: { ar: 'الأماكن', en: 'Places' },
  Other: { ar: 'أخرى', en: 'Other' },
};

const GROUP_ORDER: readonly OpenGta6GroupId[] = [
  'all',
  'secrets',
  'Collectibles',
  'Activities',
  'Crime',
  'Places',
  'Other',
];

function normalizeTargetPinId(rawId?: string): string {
  if (!rawId) return '';
  let id = rawId.trim();
  if (id.startsWith('ogta6_search:')) {
    id = id.slice('ogta6_search:'.length);
  }
  if (id.startsWith('secret_')) {
    id = id.slice('secret_'.length);
  }
  return id;
}

function getStyleSpecForMode(
  dataset: Gta6VectorDataset,
  mode: Gta6MapStyleMode,
  isNextProfile = false,
): Record<string, unknown> {
  if (isNextProfile) {
    const unified = normalizeNextGta6StyleMode(mode);
    const base =
      unified === 'normal'
        ? dataset.styleDay
        : unified === 'satellite'
          ? dataset.styleSatellite
          : dataset.styleNight;
    return applyNextPhase2StyleEnhancements(base, unified);
  }
  if (mode === 'normal') return dataset.styleDay;
  if (mode === 'terrain') return dataset.styleTerrain;
  if (mode === 'satellite') return dataset.styleSatellite;
  return dataset.styleNight;
}

export const OpenGta6MapLibreWorkspace: React.FC<OpenGta6MapLibreWorkspaceProps> = ({
  mapConfig,
  lang,
  user,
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
  onBack,
  onOpenGameHub,
  onOpenCommandSearch,
  onViewportChange,
}) => {
  const isAr = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const copy = getLuxuryPagesCopy(lang);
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
  const mapTitle = sanitizeVisitorMapTitle(
    pickLocalizedText({ en: mapConfig.name, ar: mapConfig.nameAr }, lang, mapConfig.name),
    gameDisplayName,
  );

  // MapLibre Atlas State
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const clusterMarkersRef = useRef<Marker[]>([]);
  const clusterSyncRafRef = useRef<number | null>(null);
  const pendingFocusRef = useRef<ExploreFocusRequest | null>(focusRequest || null);
  const lastHandledFocusSeqRef = useRef<number | null>(null);
  const layerPickerRef = useRef<HTMLDivElement | null>(null);
  const appliedStyleModeRef = useRef<Gta6MapStyleMode | null>(null);
  const savedCameraRef = useRef<{
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  } | null>(null);
  const styleSwapInProgressRef = useRef<boolean>(false);

  const [dataset, setDataset] = useState<Gta6VectorDataset | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);
  const [webgl2Supported, setWebgl2Supported] = useState<boolean>(() =>
    detectWebGL2Support(),
  );
  const [webglRuntimeFailed, setWebglRuntimeFailed] = useState<boolean>(false);
  const isWebglFallback = !webgl2Supported || webglRuntimeFailed;

  // Data Profile (stable 4-mode preserved vs Phase 2 next 3-mode unified engine)
  const { isNext: isNextProfile } = useDataProfile();

  // Persisted Map Style (stable: 4 modes | next: 3 unified modes) + 2D/3D Pitch Toggle
  const [atlasTheme, setAtlasTheme] = useState<Gta6MapStyleMode>(() => {
    const saved = loadGta6MapStyleMode();
    if (typeof window !== 'undefined' && !window.localStorage.getItem('gta6_atlas_map_style_v1')) {
      return loadVisitorDefaultMapStyle();
    }
    return saved;
  });
  const effectiveAtlasTheme: Gta6MapStyleMode = useMemo(
    () => (isNextProfile ? normalizeNextGta6StyleMode(atlasTheme) : atlasTheme),
    [isNextProfile, atlasTheme],
  );
  const visibleStyleOptions = useMemo(
    () => (isNextProfile ? ATLAS_NEXT_3_STYLE_OPTIONS : ATLAS_STYLE_OPTIONS),
    [isNextProfile],
  );
  const [is3DMode, setIs3DMode] = useState<boolean>(false);
  const [layerPickerOpen, setLayerPickerOpen] = useState<boolean>(false);
  const [filtersSheetOpen, setFiltersSheetOpen] = useState<boolean>(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState<boolean>(false);
  const [showDistricts, setShowDistricts] = useState<boolean>(true);
  const [activeGroup, setActiveGroup] = useState<OpenGta6GroupId>('all');
  const [activeKind, setActiveKind] = useState<string | null>(null);
  const [activeDistrict, setActiveDistrict] = useState<string | null>(null);
  const [communityOnly, setCommunityOnly] = useState<boolean>(false);
  const [mapFilterQuery, setMapFilterQuery] = useState<string>('');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);
  const [brokenImgByPinId, setBrokenImgByPinId] = useState<Record<string, boolean>>({});
  const [bookmarkNonce, setBookmarkNonce] = useState<number>(0);

  // Local Secrets Discovery Progress (isolated gta6_* keys)
  const [foundPinIds, setFoundPinIds] = useState<string[]>(() => loadGta6FoundPinIds());
  const [hideFound, setHideFound] = useState<boolean>(() => loadGta6HideFound());
  const [secretsPageLimit, setSecretsPageLimit] = useState<number>(80);
  const [fallbackPageLimit, setFallbackPageLimit] = useState<number>(60);

  // Add Pin Pick-on-Map Mode
  const [pickPinMode, setPickPinMode] = useState<boolean>(false);
  const [draftCoords, setDraftCoords] = useState<{ x: number; z: number }>(() => ({
    x: OPEN_GTA6_INITIAL_VIEW.x,
    z: OPEN_GTA6_INITIAL_VIEW.y,
  }));

  // Companion Drawer & Community State
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [companionTab, setCompanionTab] = useState<CompanionTab>('secrets');
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState<boolean>(false);
  const [isMyMarkersOnly, setIsMyMarkersOnly] = useState<boolean>(false);
  const [isRulerActive, setIsRulerActive] = useState<boolean>(false);
  const [rulerPinIds, setRulerPinIds] = useState<string[]>([]);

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

  const [staticRoutes, setStaticRoutes] = useState<ExplorationRoute[]>([]);
  const [cloudRoutes, setCloudRoutes] = useState<ExplorationRoute[]>([]);
  const [visitorRoutes, setVisitorRoutes] = useState<ExplorationRoute[]>(() =>
    loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId),
  );

  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState<CommunityMarkerCategory>('secret');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftAccessGuide, setDraftAccessGuide] = useState('');
  const [draftImageUrl, setDraftImageUrl] = useState('');
  const [captchaChallenge, setCaptchaChallenge] = useState<MathCaptchaChallenge>(() =>
    generateMathCaptcha(),
  );
  const [captchaInput, setCaptchaInput] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(() =>
    Math.ceil(getMarkerCooldownRemainingMs() / 1000),
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tipInput, setTipInput] = useState('');
  const [votingBusy, setVotingBusy] = useState(false);

  const [showRouteForm, setShowRouteForm] = useState(false);
  const [routeTitle, setRouteTitle] = useState('');
  const [routeDesc, setRouteDesc] = useState('');
  const [routeMarkerIds, setRouteMarkerIds] = useState<string[]>([]);

  // Community markers merged for App search, SecretsTab & Companion Drawer
  const highlightStaticMarkers = useMemo(() => {
    const cached = loadCachedOpenGta6Bundle();
    const ogta6Highlights = cached?.markers || [];
    return [...ogta6Highlights, ...staticMarkers];
  }, [staticMarkers, dataset?.loadedAtMs]);

  const communityAndHighlightMarkers = useMemo(
    () =>
      mergeMapMarkers(
        highlightStaticMarkers,
        cloudMarkers,
        visitorMarkers,
        visitorVotes,
        hiddenStaticIds,
        pinnedOverrides,
      ),
    [
      highlightStaticMarkers,
      cloudMarkers,
      visitorMarkers,
      visitorVotes,
      hiddenStaticIds,
      pinnedOverrides,
    ],
  );

  // User/Admin custom markers to auto-merge directly onto MapLibre alongside Open GTA 6 locations
  const customCommunityMarkers = useMemo(
    () =>
      mergeMapMarkers(
        staticMarkers.filter((m) => m.authorUid !== 'open_gta6_map'),
        cloudMarkers,
        visitorMarkers,
        visitorVotes,
        hiddenStaticIds,
        pinnedOverrides,
      ),
    [staticMarkers, cloudMarkers, visitorMarkers, visitorVotes, hiddenStaticIds, pinnedOverrides],
  );

  const mergedPins = useMemo<Gta6VectorPinFeatureProps[]>(() => {
    if (!dataset) return [];
    return mergeGta6AndCommunityPins({
      compactLocations: dataset.locations,
      communityMarkers: customCommunityMarkers,
      kindMetaByKey: dataset.kindMetaByKey,
      districts: dataset.districts,
    });
  }, [dataset, customCommunityMarkers]);

  const foundPinSet = useMemo(() => new Set(foundPinIds), [foundPinIds]);

  const officialSecretPins = useMemo(
    () => mergedPins.filter((p) => p.isSecret === 1 && p.isCommunity === 0),
    [mergedPins],
  );

  const foundSecretsCount = useMemo(
    () => officialSecretPins.filter((p) => foundPinSet.has(p.id)).length,
    [officialSecretPins, foundPinSet],
  );

  const totalSecretsCount = officialSecretPins.length || dataset?.secretsCount || 238;

  const handleToggleFoundPin = useCallback((pinId: string) => {
    const next = toggleGta6FoundPinId(pinId);
    setFoundPinIds(next);
  }, []);

  const handleToggleHideFound = useCallback(() => {
    setHideFound((prev) => {
      const next = !prev;
      saveGta6HideFound(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<string[]>).detail;
      if (Array.isArray(detail)) {
        setFoundPinIds(detail);
      } else {
        setFoundPinIds(loadGta6FoundPinIds());
      }
    };
    window.addEventListener(GTA6_PROGRESS_UPDATED_EVENT, handler);
    return () => window.removeEventListener(GTA6_PROGRESS_UPDATED_EVENT, handler);
  }, []);

  const mergedPinById = useMemo(() => {
    const map = new Map<string, Gta6VectorPinFeatureProps>();
    for (const p of mergedPins) {
      map.set(p.id, p);
    }
    return map;
  }, [mergedPins]);

  const selectedPin = useMemo<Gta6VectorPinFeatureProps | null>(() => {
    if (!selectedPinId) return null;
    const direct = mergedPinById.get(selectedPinId);
    if (direct) return direct;
    const norm = normalizeTargetPinId(selectedPinId);
    return norm ? mergedPinById.get(norm) || null : null;
  }, [selectedPinId, mergedPinById]);

  const selectedCommunityRecord = useMemo<CommunityMarkerRecord | null>(() => {
    if (!selectedPin) return null;
    const existing = communityAndHighlightMarkers.find((m) => m.id === selectedPin.id);
    if (existing) return existing;
    return {
      id: selectedPin.id,
      gameId: 'gta6',
      mapId: 'open_gta6',
      title: selectedPin.title,
      description: selectedPin.description,
      accessGuide: selectedPin.accessGuide,
      imageUrl: selectedPin.screenshot || '',
      pinned: false,
      category: selectedPin.communityCategory,
      x: selectedPin.x,
      z: selectedPin.y,
      authorUid: selectedPin.isCommunity === 1 ? 'explorer' : 'open_gta6_map',
      authorName: selectedPin.authorName,
      confirmCount: selectedPin.confirmCount,
      rejectCount: selectedPin.rejectCount,
      createdAtMs: dataset?.loadedAtMs || Date.now(),
      updatedAtMs: dataset?.loadedAtMs || Date.now(),
      sourceScope: selectedPin.isCommunity === 1 ? 'local' : 'static',
    };
  }, [selectedPin, communityAndHighlightMarkers, dataset?.loadedAtMs]);

  const myUid = user?.uid || getOrCreateVisitorUid();

  const displayedDrawerMarkers = useMemo(() => {
    const base = isMyMarkersOnly
      ? communityAndHighlightMarkers.filter((m) => m.authorUid === myUid)
      : communityAndHighlightMarkers;
    return base.slice(0, 260);
  }, [communityAndHighlightMarkers, isMyMarkersOnly, myUid]);

  const routes = useMemo(
    () => mergeExplorationRoutes(staticRoutes, cloudRoutes, visitorRoutes),
    [staticRoutes, cloudRoutes, visitorRoutes],
  );

  const leaderboard = useMemo(
    () => computeExplorerLeaderboard(communityAndHighlightMarkers),
    [communityAndHighlightMarkers],
  );

  const rulerPinPair = useMemo(() => {
    const a = communityAndHighlightMarkers.find((m) => m.id === rulerPinIds[0]) || null;
    const b = communityAndHighlightMarkers.find((m) => m.id === rulerPinIds[1]) || null;
    const distance = a && b ? Math.round(Math.hypot(b.x - a.x, b.z - a.z)) : null;
    return { a, b, distance };
  }, [communityAndHighlightMarkers, rulerPinIds]);

  const activeGroupKinds = useMemo(() => {
    if (!dataset || activeGroup === 'all' || activeGroup === 'secrets') return [];
    return (dataset.categories?.kinds || []).filter((k) => k.group === activeGroup);
  }, [dataset, activeGroup]);

  const filteredLocationsGeoJson = useMemo(
    () =>
      buildLocationsGeoJson(mergedPins, {
        activeGroup,
        activeKind,
        activeDistrict,
        communityOnly: communityOnly || isMyMarkersOnly,
        hideFound,
        foundPinIds: foundPinSet,
        searchQuery: mapFilterQuery,
      }),
    [
      mergedPins,
      activeGroup,
      activeKind,
      activeDistrict,
      communityOnly,
      isMyMarkersOnly,
      hideFound,
      foundPinSet,
      mapFilterQuery,
    ],
  );

  // Pins displayed inside the 238-Secrets & Districts sidebar explorer and WebGL2 fallback browser
  const sidebarSecretsAndExplorerPins = useMemo(() => {
    const dist = (activeDistrict || '').trim().toLowerCase();
    const q = mapFilterQuery.trim().toLowerCase();
    const showAllMode = activeGroup !== 'all' && activeGroup !== 'secrets';
    const pool = showAllMode
      ? filteredLocationsGeoJson.features.map((f) => f.properties)
      : officialSecretPins;

    return pool.filter((p) => {
      if (!showAllMode && hideFound && foundPinSet.has(p.id)) return false;
      if (!showAllMode && dist) {
        const pd = (p.district || '').toLowerCase();
        const pa = (p.area || '').toLowerCase();
        if (pd !== dist && !pa.includes(dist)) return false;
      }
      if (!showAllMode && q) {
        const hay = `${p.title} ${p.kindName} ${p.district} ${p.area} ${p.region} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeDistrict,
    activeGroup,
    filteredLocationsGeoJson.features,
    foundPinSet,
    hideFound,
    mapFilterQuery,
    officialSecretPins,
  ]);

  const fallbackVisiblePins = useMemo(
    () => filteredLocationsGeoJson.features.map((f) => f.properties),
    [filteredLocationsGeoJson.features],
  );

  useEffect(() => {
    setFallbackPageLimit(60);
    setSecretsPageLimit(80);
  }, [activeDistrict, activeGroup, activeKind, hideFound, mapFilterQuery]);

  useEffect(() => {
    onMarkersChange?.(communityAndHighlightMarkers);
  }, [communityAndHighlightMarkers, onMarkersChange]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds(Math.ceil(getMarkerCooldownRemainingMs() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Load Open GTA 6 Local Vector Dataset + Silent Live Refresh
  useEffect(() => {
    let cancelled = false;
    setDatasetError(null);
    void loadGta6VectorDataset({
      onLiveRefresh: (updated) => {
        if (!cancelled) {
          setDataset(updated);
        }
      },
    })
      .then((loaded) => {
        if (!cancelled) {
          setDataset(loaded);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDatasetError(
            err instanceof Error
              ? err.message
              : isAr
                ? 'تعذر تحميل ملفات خريطة GTA 6.'
                : 'Failed to load GTA 6 vector data.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAr]);

  // Load & Subscribe to Community Markers and Routes
  useEffect(() => {
    let cancelled = false;
    setStaticMarkers([]);
    setStaticRoutes([]);
    setCloudMarkers([]);
    setCloudRoutes([]);
    setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
    setVisitorVotes(loadVisitorVotes(mapConfig.gameId, mapConfig.mapId));
    setHiddenStaticIds(loadHiddenStaticMarkerIds(mapConfig.gameId, mapConfig.mapId));
    setPinnedOverrides(loadPinnedStaticMarkerOverrides(mapConfig.gameId, mapConfig.mapId));
    setVisitorRoutes(loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId));

    void fetchMultiSourceMapFeeds(
      mapConfig.gameId,
      mapConfig.mapId,
      mapConfig.dataFile,
      mapConfig.dataFiles,
    ).then((feed) => {
      if (!cancelled) {
        setStaticMarkers(feed.markers);
        setStaticRoutes(feed.routes || []);
      }
    });

    const provider = resolveActiveBackendProvider();
    let unsubMarkers = () => {};
    let unsubRoutes = () => {};
    if (provider === 'firebase' && isFirestoreCloudEnabled()) {
      unsubMarkers = subscribeToMapMarkers(mapConfig.gameId, mapConfig.mapId, (list) => {
        if (!cancelled) setCloudMarkers(list);
      });
      unsubRoutes = subscribeToExplorationRoutes(mapConfig.gameId, mapConfig.mapId, (list) => {
        if (!cancelled) setCloudRoutes(list);
      });
    }

    return () => {
      cancelled = true;
      unsubMarkers();
      unsubRoutes();
    };
  }, [mapConfig.gameId, mapConfig.mapId, mapConfig.dataFile, mapConfig.dataFiles]);

  // Cluster DOM Markers Sync (renders counts cleanly without external glyph PBF dependencies)
  const syncClusterCountMarkers = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;

    clusterMarkersRef.current.forEach((m) => m.remove());
    clusterMarkersRef.current = [];

    try {
      if (!map.getLayer('locations-clusters')) return;
      const features = map.queryRenderedFeatures({
        layers: ['locations-clusters'],
      });
      const seenClusterIds = new Set<number>();
      for (const f of features) {
        const props = f.properties as { cluster_id?: number; point_count?: number } | undefined;
        const clusterId = Number(props?.cluster_id);
        const count = Number(props?.point_count);
        if (!Number.isFinite(clusterId) || !Number.isFinite(count) || seenClusterIds.has(clusterId)) {
          continue;
        }
        seenClusterIds.add(clusterId);
        if (seenClusterIds.size > 80) break;

        const geom = f.geometry as { type?: string; coordinates?: [number, number] };
        if (geom?.type !== 'Point' || !Array.isArray(geom.coordinates)) continue;

        const el = document.createElement('button');
        el.type = 'button';
        el.className =
          'min-w-[32px] min-h-[32px] flex items-center justify-center text-[11px] font-mono font-extrabold tabular-nums text-white select-none cursor-pointer pointer-events-auto bg-transparent border-0 p-0 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] touch-manipulation';
        el.textContent = String(count);
        el.title = isAr ? `${count} موقعاً في هذه المجموعة` : `${count} locations in cluster`;
        el.onclick = (ev) => {
          ev.stopPropagation();
          const src = map.getSource('locations') as GeoJSONSource | undefined;
          if (!src || typeof src.getClusterExpansionZoom !== 'function') return;
          void src.getClusterExpansionZoom(clusterId).then((nextZoom: number) => {
            const targetZoom = Math.max(
              map.getZoom() + 1.25,
              Math.min(10.5, nextZoom + 0.35),
            );
            map.easeTo({
              center: geom.coordinates as [number, number],
              zoom: targetZoom,
              duration: 380,
            });
          });
        };

        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat(geom.coordinates)
          .addTo(map);
        clusterMarkersRef.current.push(marker);
      }
    } catch {
      // ignore queryRenderedFeatures errors during style swaps
    }
  }, [mapLoaded, isAr]);

  const scheduleClusterSync = useCallback(() => {
    if (typeof requestAnimationFrame !== 'function') {
      syncClusterCountMarkers();
      return;
    }
    if (clusterSyncRafRef.current !== null) {
      cancelAnimationFrame(clusterSyncRafRef.current);
    }
    clusterSyncRafRef.current = requestAnimationFrame(() => {
      clusterSyncRafRef.current = null;
      syncClusterCountMarkers();
    });
  }, [syncClusterCountMarkers]);

  const datasetRef = useRef<Gta6VectorDataset | null>(dataset);
  datasetRef.current = dataset;
  const filteredLocationsGeoJsonRef = useRef(filteredLocationsGeoJson);
  filteredLocationsGeoJsonRef.current = filteredLocationsGeoJson;
  const selectedPinIdRef = useRef<string | null>(selectedPinId);
  selectedPinIdRef.current = selectedPinId;
  const showDistrictsRef = useRef<boolean>(showDistricts);
  showDistrictsRef.current = showDistricts;

  // Re-hydrate all GeoJSON sources & layers after initial load OR map.setStyle()
  const hydrateStyleSourcesAndLayers = useCallback(
    (map: MapLibreMap) => {
      const ds = datasetRef.current;
      if (!ds) return;
      try {
        (map.getSource('land') as GeoJSONSource | undefined)?.setData(ds.landGeoJson);
        (map.getSource('surface') as GeoJSONSource | undefined)?.setData(ds.surfaceGeoJson);
        (map.getSource('rails') as GeoJSONSource | undefined)?.setData(ds.railsGeoJson);
        (map.getSource('roads') as GeoJSONSource | undefined)?.setData(ds.roadsGeoJson);
        (map.getSource('districts') as GeoJSONSource | undefined)?.setData(ds.districtsGeoJson);
        (map.getSource('district-labels') as GeoJSONSource | undefined)?.setData(
          ds.districtLabelsGeoJson,
        );
        (map.getSource('routes') as GeoJSONSource | undefined)?.setData(ds.routesGeoJson);
        (map.getSource('locations') as GeoJSONSource | undefined)?.setData(
          filteredLocationsGeoJsonRef.current,
        );

        const visibility = showDistrictsRef.current ? 'visible' : 'none';
        for (const layerId of ['district-fill', 'district-line', 'districts-labels']) {
          if (map.getLayer(layerId)) {
            map.setLayoutProperty(layerId, 'visibility', visibility);
          }
        }
        if (map.getLayer('locations-selected-ring')) {
          map.setFilter('locations-selected-ring', [
            '==',
            ['get', 'id'],
            selectedPinIdRef.current || '__none__',
          ]);
        }
      } catch {
        // ignore source hydration race
      }

      const activeStyleMode = appliedStyleModeRef.current || effectiveAtlasTheme;
      try {
        map.setLight(getLightSpecForMode(activeStyleMode));
      } catch {
        // ignore light setup race
      }

      if (isNextProfile) {
        const wants3D = map.getPitch() >= 15 || activeStyleMode === 'satellite';
        applySafe3DAndTerrain(map, {
          enable3D: wants3D,
          enableTerrain: wants3D,
          demSourceId: 'terrain-dem',
          buildingsLayerId: 'buildings-3d',
          lightMode: normalizeNextGta6StyleMode(activeStyleMode),
        });
      }

      if (savedCameraRef.current) {
        const cam = savedCameraRef.current;
        savedCameraRef.current = null;
        try {
          map.jumpTo({
            center: cam.center,
            zoom: cam.zoom,
            pitch: cam.pitch,
            bearing: cam.bearing,
          });
        } catch {
          // ignore camera restore race
        }
      }

      styleSwapInProgressRef.current = false;
      setMapLoaded(true);
      scheduleClusterSync();
    },
    [scheduleClusterSync, effectiveAtlasTheme, isNextProfile],
  );

  // Close Google Maps Layers popover on outside click
  useEffect(() => {
    if (!layerPickerOpen) return undefined;
    const onPointerDown = (e: MouseEvent) => {
      if (layerPickerRef.current && !layerPickerRef.current.contains(e.target as Node)) {
        setLayerPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [layerPickerOpen]);

  // Initialize MapLibre Instance once dataset + container are ready (with proactive WebGL2 guard)
  useEffect(() => {
    if (!dataset || !mapContainerRef.current || mapInstanceRef.current || isWebglFallback) {
      return;
    }

    if (!detectWebGL2Support()) {
      setWebgl2Supported(false);
      return;
    }

    const urlParams = readUrlSessionParams();
    const initialX =
      urlParams.gameId === 'gta6' && urlParams.x !== undefined
        ? urlParams.x
        : OPEN_GTA6_INITIAL_VIEW.x;
    const initialY =
      urlParams.gameId === 'gta6' && urlParams.z !== undefined
        ? urlParams.z
        : OPEN_GTA6_INITIAL_VIEW.y;
    const initialZoom =
      urlParams.gameId === 'gta6' && urlParams.zoom !== undefined
        ? urlParams.zoom > 1.5
          ? urlParams.zoom
          : openGta6ZoomToLibre(urlParams.zoom)
        : OPEN_GTA6_DEFAULT_LIBRE_ZOOM;

    const initialStyleMode = effectiveAtlasTheme;
    const initialStyle = getStyleSpecForMode(dataset, initialStyleMode, isNextProfile);

    let map: MapLibreMap;
    try {
      if (typeof window !== 'undefined' && typeof maplibreWorkerUrl === 'string' && maplibreWorkerUrl) {
        setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
      }
      map = new MapLibreMap({
        container: mapContainerRef.current,
        style: initialStyle as unknown as StyleSpecification,
        center: gameCoordsToLngLat(initialX, initialY),
        zoom: initialZoom,
        pitch: 0,
        bearing: 0,
        minZoom: 2.2,
        maxZoom: isNextProfile ? 14 : 11,
        maxPitch: 68,
        maxBounds: getOpenGta6MaxBounds(),
        renderWorldCopies: false,
        dragRotate: true,
        touchPitch: true,
        touchZoomRotate: true,
        pitchWithRotate: true,
        attributionControl: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/webgl|context|shader|graphics|initialize/i.test(msg)) {
        setWebglRuntimeFailed(true);
      } else {
        setDatasetError(
          msg ||
            (isAr
              ? 'تعذر تهيئة محرك MapLibre GL.'
              : 'Unable to initialize MapLibre GL.'),
        );
      }
      return;
    }

    appliedStyleModeRef.current = initialStyleMode;
    mapInstanceRef.current = map;

    map.on('error', (ev) => {
      const msg = ev?.error instanceof Error ? ev.error.message : String(ev?.error || '');
      if (/webgl|context|shader|program|failed to initialize/i.test(msg)) {
        setWebglRuntimeFailed(true);
      }
    });

    map.on('style.load', () => {
      hydrateStyleSourcesAndLayers(map);
    });

    map.on('click', 'locations-clusters', (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const clusterId = Number(feature?.properties?.cluster_id);
      const geom = feature?.geometry as { type?: string; coordinates?: [number, number] } | undefined;
      if (!Number.isFinite(clusterId) || geom?.type !== 'Point' || !geom.coordinates) return;
      const src = map.getSource('locations') as GeoJSONSource | undefined;
      if (!src || typeof src.getClusterExpansionZoom !== 'function') return;
      void src.getClusterExpansionZoom(clusterId).then((nextZoom: number) => {
        const targetZoom = Math.max(
          map.getZoom() + 1.25,
          Math.min(10.5, nextZoom + 0.35),
        );
        map.easeTo({
          center: geom.coordinates!,
          zoom: targetZoom,
          duration: 380,
        });
      });
    });

    const handlePinClick = (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const pinId = feature?.properties?.id ? String(feature.properties.id) : '';
      if (!pinId) return;
      setSelectedPinId(pinId);
      setPickPinMode(false);
    };

    map.on('click', 'locations-unclustered', handlePinClick);
    map.on('click', 'locations-unclustered-glow', handlePinClick);

    const setPointerCursor = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const clearPointerCursor = () => {
      map.getCanvas().style.cursor = '';
    };
    map.on('mouseenter', 'locations-clusters', setPointerCursor);
    map.on('mouseleave', 'locations-clusters', clearPointerCursor);
    map.on('mouseenter', 'locations-unclustered', setPointerCursor);
    map.on('mouseleave', 'locations-unclustered', clearPointerCursor);

    map.on('moveend', () => {
      const center = map.getCenter();
      const gameCoords = lngLatToGameCoords(center.lng, center.lat);
      const openZoom = libreZoomToOpenGta6(map.getZoom());
      setIs3DMode(map.getPitch() >= 15);
      onViewportChange?.({
        centerX: gameCoords.x,
        centerZ: gameCoords.y,
        zoom: openZoom,
      });
    });

    map.on('pitchend', () => {
      setIs3DMode(map.getPitch() >= 15);
    });

    return () => {
      if (clusterSyncRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(clusterSyncRafRef.current);
        clusterSyncRafRef.current = null;
      }
      clusterMarkersRef.current.forEach((m) => m.remove());
      clusterMarkersRef.current = [];
      appliedStyleModeRef.current = null;
      savedCameraRef.current = null;
      styleSwapInProgressRef.current = false;
      setMapLoaded(false);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [dataset, isWebglFallback]);

  // Handle Pick-on-Map click mode for dropping community markers directly on MapLibre
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;
    if (!pickPinMode) {
      map.getCanvas().style.cursor = '';
      return;
    }
    map.getCanvas().style.cursor = 'crosshair';
    const onMapPickClick = (e: MapMouseEvent) => {
      const hitPins = map.queryRenderedFeatures(e.point, {
        layers: ['locations-unclustered', 'locations-clusters'],
      });
      if (hitPins.length > 0) return;
      const coords = lngLatToGameCoords(e.lngLat.lng, e.lngLat.lat);
      setDraftCoords({
        x: Math.max(0, Math.min(1000, coords.x)),
        z: Math.max(0, Math.min(1000, coords.y)),
      });
      setPickPinMode(false);
      setShowAddForm(true);
      setCompanionTab('markers');
      setDrawerOpen(true);
    };
    map.on('click', onMapPickClick);
    return () => {
      map.off('click', onMapPickClick);
      map.getCanvas().style.cursor = '';
    };
  }, [pickPinMode, mapLoaded]);

  // Sync live-refreshed districts GeoJSON if background refresh completes after map load
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded || !dataset || dataset.sourceMode !== 'live_refreshed') return;
    try {
      (map.getSource('districts') as GeoJSONSource | undefined)?.setData(
        dataset.districtsGeoJson,
      );
      (map.getSource('district-labels') as GeoJSONSource | undefined)?.setData(
        dataset.districtLabelsGeoJson,
      );
    } catch {
      // ignore
    }
  }, [dataset, mapLoaded]);

  // Sync filtered locations GeoJSON into MapLibre + refresh cluster badges
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;
    try {
      const src = map.getSource('locations') as GeoJSONSource | undefined;
      if (src) {
        src.setData(filteredLocationsGeoJson);
      }
      const timer = setTimeout(() => {
        scheduleClusterSync();
      }, 50);
      return () => clearTimeout(timer);
    } catch {
      return undefined;
    }
  }, [filteredLocationsGeoJson, mapLoaded, scheduleClusterSync]);

  // Keep cluster count badges updated on pan/zoom without rebuilding on non-location sources
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;
    const onMoveOrZoom = () => scheduleClusterSync();
    const onSourceData = (ev: { sourceId?: string; isSourceLoaded?: boolean }) => {
      if (ev.sourceId === 'locations' && ev.isSourceLoaded) {
        scheduleClusterSync();
      }
    };
    map.on('moveend', onMoveOrZoom);
    map.on('zoomend', onMoveOrZoom);
    map.on('sourcedata', onSourceData);
    return () => {
      map.off('moveend', onMoveOrZoom);
      map.off('zoomend', onMoveOrZoom);
      map.off('sourcedata', onSourceData);
    };
  }, [mapLoaded, scheduleClusterSync]);

  // Switch Map Style via map.setStyle() preserving camera and re-hydrating all layers in style.load
  const handleSelectAtlasTheme = useCallback(
    (nextMode: Gta6MapStyleMode) => {
      const normalized = isNextProfile ? normalizeNextGta6StyleMode(nextMode) : nextMode;
      setAtlasTheme(normalized);
      saveGta6MapStyleMode(normalized);
      setLayerPickerOpen(false);
    },
    [isNextProfile],
  );

  const appliedProfileRef = useRef<boolean>(isNextProfile);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !dataset) return;
    const profileChanged = appliedProfileRef.current !== isNextProfile;
    if (!profileChanged && appliedStyleModeRef.current === effectiveAtlasTheme) return;
    if (!map.isStyleLoaded() && !mapLoaded) return;

    const center = map.getCenter();
    savedCameraRef.current = {
      center: [center.lng, center.lat],
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
    };
    appliedStyleModeRef.current = effectiveAtlasTheme;
    appliedProfileRef.current = isNextProfile;
    styleSwapInProgressRef.current = true;
    try {
      map.setMaxZoom(isNextProfile ? 14 : 11);
    } catch {
      // ignore zoom limit update race
    }
    const targetStyle = getStyleSpecForMode(dataset, effectiveAtlasTheme, isNextProfile);
    try {
      map.setStyle(targetStyle as unknown as StyleSpecification, { diff: false });
    } catch {
      styleSwapInProgressRef.current = false;
    }
  }, [effectiveAtlasTheme, isNextProfile, dataset, mapLoaded]);

  // Toggle Districts Boundaries & Native District Labels Visibility
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;

    const visibility = showDistricts ? 'visible' : 'none';
    for (const layerId of ['district-fill', 'district-line', 'districts-labels']) {
      if (map.getLayer(layerId)) {
        try {
          map.setLayoutProperty(layerId, 'visibility', visibility);
        } catch {
          // ignore
        }
      }
    }
  }, [showDistricts, mapLoaded]);

  // Sync Selected Ring Highlight
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;
    if (!map.getLayer('locations-selected-ring')) return;
    try {
      const targetId = selectedPin?.id || '__none__';
      map.setFilter('locations-selected-ring', ['==', ['get', 'id'], targetId]);
    } catch {
      // ignore
    }
  }, [selectedPin, mapLoaded]);

  // Unified flyTo helper for pin ID or raw (x, z) coordinates
  const flyToPinOrCoords = useCallback(
    (target: { markerId?: string; x: number; z: number; openDetails?: boolean }) => {
      if (mergedPins.length === 0) return false;
      const map = mapInstanceRef.current;
      if (!isWebglFallback && (!map || !mapLoaded)) return false;

      const normId = normalizeTargetPinId(target.markerId);
      let matched = normId ? mergedPinById.get(normId) || null : null;

      if (!matched && Number.isFinite(target.x) && Number.isFinite(target.z)) {
        let bestPin: Gta6VectorPinFeatureProps | null = null;
        let bestDist = Infinity;
        for (const p of mergedPins) {
          const d = (p.x - target.x) * (p.x - target.x) + (p.y - target.z) * (p.y - target.z);
          if (d < bestDist) {
            bestDist = d;
            bestPin = p;
          }
        }
        if (bestPin && bestDist <= 9) {
          matched = bestPin;
        }
      }

      // Ensure the target pin won't stay hidden behind an active filter
      if (matched) {
        const hiddenByGroup =
          activeGroup === 'secrets'
            ? matched.kind !== 'easteregg' &&
              matched.isSecret !== 1 &&
              matched.communityCategory !== 'secret'
            : activeGroup !== 'all' && matched.group !== activeGroup && matched.isCommunity !== 1;
        const hiddenByKind = Boolean(
          activeKind && matched.kind.toLowerCase() !== activeKind.toLowerCase(),
        );
        const hiddenByDistrict = Boolean(
          activeDistrict &&
            matched.district.toLowerCase() !== activeDistrict.toLowerCase() &&
            !matched.area.toLowerCase().includes(activeDistrict.toLowerCase()),
        );
        const hiddenByFound = Boolean(hideFound && foundPinSet.has(matched.id));
        const hiddenByCommunity =
          (communityOnly || isMyMarkersOnly) && matched.isCommunity !== 1;
        const hiddenByQuery = Boolean(
          mapFilterQuery.trim() &&
            !`${matched.title} ${matched.kindName} ${matched.district} ${matched.area} ${matched.region} ${matched.description}`
              .toLowerCase()
              .includes(mapFilterQuery.trim().toLowerCase()),
        );
        if (hiddenByGroup || hiddenByKind || hiddenByCommunity || hiddenByQuery) {
          setActiveGroup('all');
          setActiveKind(null);
          setCommunityOnly(false);
          setIsMyMarkersOnly(false);
          setMapFilterQuery('');
        }
        if (hiddenByDistrict) {
          setActiveDistrict(null);
        }
        if (hiddenByFound) {
          setHideFound(false);
          saveGta6HideFound(false);
        }
      }

      if (map && mapLoaded && !isWebglFallback) {
        const destX = matched ? matched.x : target.x;
        const destY = matched ? matched.y : target.z;
        const center = gameCoordsToLngLat(destX, destY);
        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        const targetZoom = Math.max(map.getZoom(), 6.8);
        if (prefersReducedMotion) {
          map.jumpTo({ center, zoom: targetZoom });
        } else {
          map.flyTo({
            center,
            zoom: targetZoom,
            speed: 1.35,
            curve: 1.2,
            essential: true,
          });
        }
      }

      if (matched && target.openDetails !== false) {
        setSelectedPinId(matched.id);
        recordRecentSpot({
          gameId: 'gta6',
          gameName: activeGame?.name || 'GTA 6',
          gameNameAr: activeGame?.nameAr || 'جراند ثفت أوتو 6 · GTA 6',
          mapId: mapConfig.mapId,
          markerId: matched.id,
          title: matched.title,
          category: matched.communityCategory,
          x: matched.x,
          z: matched.y,
          accentColor: effectiveTheme.accent,
        });
      }
      return true;
    },
    [
      isWebglFallback,
      mapLoaded,
      mergedPins,
      mergedPinById,
      activeGroup,
      activeKind,
      activeDistrict,
      hideFound,
      foundPinSet,
      communityOnly,
      isMyMarkersOnly,
      mapFilterQuery,
      activeGame?.name,
      activeGame?.nameAr,
      mapConfig.mapId,
      effectiveTheme.accent,
    ],
  );

  const handleSelectDistrictFilter = useCallback(
    (districtName: string | null) => {
      setActiveDistrict(districtName);
      if (!districtName || !dataset || isWebglFallback) return;
      const map = mapInstanceRef.current;
      if (!map || !mapLoaded) return;
      const match = dataset.districts.find(
        (d) => d.name.toLowerCase() === districtName.toLowerCase(),
      );
      if (!match) return;
      map.easeTo({
        center: gameCoordsToLngLat(match.x, match.y),
        zoom: Math.max(map.getZoom(), 5.1),
        duration: 420,
      });
    },
    [dataset, isWebglFallback, mapLoaded],
  );

  // Store latest focusRequest and execute as soon as MapLibre (or WebGL2 fallback) & dataset are ready
  useEffect(() => {
    if (focusRequest && focusRequest.seq !== lastHandledFocusSeqRef.current) {
      pendingFocusRef.current = focusRequest;
    }
  }, [focusRequest]);

  useEffect(() => {
    const req = pendingFocusRef.current;
    if (!req || req.seq === lastHandledFocusSeqRef.current) return;
    if ((!mapLoaded && !isWebglFallback) || mergedPins.length === 0) return;
    const executed = flyToPinOrCoords({
      markerId: req.markerId,
      x: req.x,
      z: req.z,
      openDetails: true,
    });
    if (executed) {
      lastHandledFocusSeqRef.current = req.seq;
      pendingFocusRef.current = null;
    }
  }, [focusRequest?.seq, mapLoaded, isWebglFallback, mergedPins.length, flyToPinOrCoords]);

  const toggle3DPerspective = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const entering3D = map.getPitch() < 15;
    const currentBearing = map.getBearing();
    const targetPitch = entering3D ? 55 : 0;
    const targetBearing = entering3D
      ? Math.abs(currentBearing) > 3
        ? currentBearing
        : -18
      : 0;
    const targetZoom = entering3D
      ? Math.max(map.getZoom(), 4.8)
      : map.getZoom();

    if (isNextProfile) {
      applySafe3DAndTerrain(map, {
        enable3D: entering3D,
        enableTerrain: entering3D,
        demSourceId: 'terrain-dem',
        buildingsLayerId: 'buildings-3d',
        lightMode: normalizeNextGta6StyleMode(effectiveAtlasTheme),
      });
    }

    setIs3DMode(entering3D);
    map.easeTo({
      pitch: targetPitch,
      bearing: targetBearing,
      zoom: targetZoom,
      duration: 520,
      essential: true,
    });
  }, [isNextProfile, effectiveAtlasTheme]);

  const handleResetView = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setIs3DMode(false);
    map.flyTo({
      center: gameCoordsToLngLat(OPEN_GTA6_INITIAL_VIEW.x, OPEN_GTA6_INITIAL_VIEW.y),
      zoom: OPEN_GTA6_DEFAULT_LIBRE_ZOOM,
      pitch: 0,
      bearing: 0,
      speed: 1.4,
      essential: true,
    });
  }, []);

  const handleCopyLocationLink = useCallback(
    (pin: { id: string; x: number; y: number }) => {
      const shareUrl = buildLocationShareUrl({
        gameId: mapConfig.gameId,
        mapId: mapConfig.mapId,
        x: pin.x,
        z: pin.y,
        markerId: pin.id,
        lang,
      });
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(shareUrl).catch(() => {});
      }
      setCopiedPinId(pin.id);
      setTimeout(() => {
        setCopiedPinId((prev) => (prev === pin.id ? null : prev));
      }, 2200);
    },
    [mapConfig.gameId, mapConfig.mapId, lang],
  );

  const handleSubmitCompanionMarker = async (e: React.FormEvent) => {
    e.preventDefault();
    const remMs = getMarkerCooldownRemainingMs();
    if (remMs > 0) {
      setCooldownSeconds(Math.ceil(remMs / 1000));
      setFormError(
        isAr
          ? `يرجى الانتظار ${Math.ceil(remMs / 1000)} ثانية.`
          : `Wait ${Math.ceil(remMs / 1000)}s.`,
      );
      return;
    }
    const rateGate = checkBrowserSubmissionRateLimit(4, 60_000);
    if (!rateGate.allowed) {
      setFormError(`${t.qaCooldownNotice} (${rateGate.retryAfterSec}s)`);
      return;
    }
    if (draftTitle.trim().length < 2) {
      setFormError(
        isAr ? 'أدخل عنواناً لا يقل عن حرفين.' : 'Title must be at least 2 characters.',
      );
      return;
    }
    if (Number(captchaInput.trim()) !== captchaChallenge.answer) {
      setFormError(isAr ? 'إجابة سؤال التحقق غير صحيحة.' : 'Incorrect verification answer.');
      return;
    }
    const imgCheck = validateMarkerImageUrl(draftImageUrl);
    if (!imgCheck.valid) {
      setFormError(imgCheck.error || 'Invalid image URL.');
      return;
    }

    const moderation = evaluateMarkerSubmissionRules(
      {
        title: draftTitle.trim(),
        description: draftDescription.trim(),
        accessGuide: draftAccessGuide.trim(),
        x: draftCoords.x,
        z: draftCoords.z,
        category: draftCategory,
      },
      communityAndHighlightMarkers,
      mapConfig,
    );
    if (moderation.decision === 'rejected') {
      setFormError(moderation.reason);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    const provider = resolveActiveBackendProvider();
    try {
      let createdId = '';
      if (provider === 'firebase' && isFirestoreCloudEnabled() && user) {
        createdId = await createCommunityMarker(
          {
            gameId: mapConfig.gameId,
            mapId: mapConfig.mapId,
            title: draftTitle.trim(),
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
          title: draftTitle.trim(),
          description: draftDescription.trim(),
          accessGuide: draftAccessGuide.trim(),
          imageUrl: imgCheck.normalized,
          category: draftCategory,
          x: draftCoords.x,
          z: draftCoords.z,
          authorName: user?.displayName || (isAr ? 'مستكشف' : 'Explorer'),
          authorUid: user?.uid,
          moderationStatus: moderation.decision,
          moderationReason: moderation.reason,
        });
        setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
        createdId = saved.id;
      }
      markMarkerSubmittedNow();
      setCooldownSeconds(30);
      setDraftTitle('');
      setDraftDescription('');
      setDraftAccessGuide('');
      setDraftImageUrl('');
      setCaptchaInput('');
      setShowAddForm(false);
      setSelectedPinId(createdId);
      flyToPinOrCoords({
        markerId: createdId,
        x: draftCoords.x,
        z: draftCoords.z,
        openDetails: true,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save marker.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (marker: CommunityMarkerRecord, choice: VoteChoice) => {
    setVotingBusy(true);
    const provider = resolveActiveBackendProvider();
    try {
      if (
        provider === 'firebase' &&
        isFirestoreCloudEnabled() &&
        marker.sourceScope === 'cloud' &&
        user
      ) {
        const res = await castSingleVote(marker, user.uid, choice);
        if (res.autoDeleted) {
          incrementLocalAutoDeletedCount(1);
          setSelectedPinId(null);
        }
      } else {
        const res = toggleVisitorVote(mapConfig.gameId, mapConfig.mapId, marker.id, choice);
        if (!res.locked) {
          setVisitorVotes(res.allVotes);
          const nextC = marker.confirmCount + (choice === 'confirm' ? 1 : 0);
          const nextR = marker.rejectCount + (choice === 'reject' ? 1 : 0);
          if (shouldAutoDeleteMarker(nextC, nextR, marker.pinned)) {
            if (marker.sourceScope === 'local') {
              deleteVisitorMarker(mapConfig.gameId, mapConfig.mapId, marker.id);
              setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
            } else {
              hideStaticMarker(mapConfig.gameId, mapConfig.mapId, marker.id);
              setHiddenStaticIds(loadHiddenStaticMarkerIds(mapConfig.gameId, mapConfig.mapId));
            }
            incrementLocalAutoDeletedCount(1);
            setSelectedPinId(null);
          }
        }
      }
    } finally {
      setVotingBusy(false);
    }
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (routeTitle.trim().length < 2 || routeMarkerIds.length < 3) return;
    setSubmitting(true);
    const provider = resolveActiveBackendProvider();
    try {
      if (provider === 'firebase' && isFirestoreCloudEnabled() && user) {
        await createCloudExplorationRoute(
          {
            gameId: mapConfig.gameId,
            mapId: mapConfig.mapId,
            title: routeTitle.trim(),
            description: routeDesc.trim(),
            markerIds: routeMarkerIds.slice(0, 5),
          },
          user,
        );
      } else {
        addVisitorRoute({
          gameId: mapConfig.gameId,
          mapId: mapConfig.mapId,
          title: routeTitle.trim(),
          description: routeDesc.trim(),
          markerIds: routeMarkerIds.slice(0, 5),
          authorName: user?.displayName || (isAr ? 'مستكشف' : 'Explorer'),
          authorUid: user?.uid,
        });
        setVisitorRoutes(loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId));
      }
      setRouteTitle('');
      setRouteDesc('');
      setRouteMarkerIds([]);
      setShowRouteForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRoute = async (route: ExplorationRoute) => {
    if (route.sourceScope === 'cloud' && isFirestoreCloudEnabled()) {
      await deleteCloudExplorationRoute(route.id);
    } else if (route.sourceScope === 'local') {
      deleteVisitorRoute(mapConfig.gameId, mapConfig.mapId, route.id);
      setVisitorRoutes(loadVisitorRoutes(mapConfig.gameId, mapConfig.mapId));
    }
  };

  const localTips = selectedCommunityRecord
    ? loadVisitorTips(mapConfig.gameId, mapConfig.mapId, selectedCommunityRecord.id)
    : [];

  const isSelectedBookmarked = useMemo(
    () =>
      selectedPin ? isSpotBookmarked('gta6', mapConfig.mapId, selectedPin.id) : false,
    [selectedPin, mapConfig.mapId, bookmarkNonce],
  );

  const visiblePinCount = filteredLocationsGeoJson.features.length;

  return (
    <div
      style={themeVars}
      data-testid="gta6-maplibre-workspace"
      className="relative flex-1 min-h-0 h-full w-full bg-[#06131f] flex flex-col overflow-hidden"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Unified Quick Control Menu */}
      <ThreeDotMenu
        isOpen={isQuickMenuOpen}
        onToggle={() => setIsQuickMenuOpen((v) => !v)}
        onClose={() => setIsQuickMenuOpen(false)}
        mode="community_explore"
        gameName={gameDisplayName}
        themeTokens={effectiveTheme}
        platformLang={lang}
        onSelectPlatformLang={onSelectPlatformLang}
        lang={lang === 'ar' ? 'ar' : 'en'}
        hasPortalTabs={hasPortalTabs}
        onQuickShowAll={() => {
          onQuickShowAll?.();
          setIsMyMarkersOnly(false);
          setCommunityOnly(false);
        }}
        onQuickMapOnly={() => {
          onQuickMapOnly?.();
          setDrawerOpen(false);
          setIsRulerActive(false);
        }}
        onQuickRestoreDefault={() => {
          onQuickRestoreDefault?.();
          setIsMyMarkersOnly(false);
          setCommunityOnly(false);
          setIsRulerActive(false);
          setRulerPinIds([]);
          setActiveGroup('all');
          setActiveKind(null);
          setActiveDistrict(null);
          setMapFilterQuery('');
        }}
        onToggleRuler={() => {
          setIsRulerActive((prev) => {
            const next = !prev;
            if (next) {
              setCompanionTab('markers');
              setDrawerOpen(true);
            } else {
              setRulerPinIds([]);
            }
            return next;
          });
        }}
        isRulerActive={isRulerActive}
        onFitMission={handleResetView}
        exploreUi={ui}
        onUpdateExploreUi={onUpdateExploreUi}
        isExploreFiltersOpen={drawerOpen && companionTab === 'secrets'}
        onToggleExploreFilters={() => {
          if (drawerOpen && companionTab === 'secrets') {
            setDrawerOpen(false);
          } else {
            setCompanionTab('secrets');
            setDrawerOpen(true);
          }
        }}
        isMyMarkersOnly={isMyMarkersOnly}
        onToggleMyMarkers={() => {
          setIsMyMarkersOnly((v) => !v);
          setCompanionTab('markers');
          setDrawerOpen(true);
        }}
        isExploreRoutesOpen={drawerOpen && companionTab === 'routes'}
        onToggleExploreRoutes={() => {
          if (drawerOpen && companionTab === 'routes') {
            setDrawerOpen(false);
          } else {
            setCompanionTab('routes');
            setDrawerOpen(true);
          }
        }}
        isExploreScoresOpen={drawerOpen && companionTab === 'explorers'}
        onToggleExploreScores={() => {
          if (drawerOpen && companionTab === 'explorers') {
            setDrawerOpen(false);
          } else {
            setCompanionTab('explorers');
            setDrawerOpen(true);
          }
        }}
      />

      {/* Single Slim 100dvh Map Header Bar (Back + Game Title + Filters + Search) */}
      <div className="h-12 px-3 bg-[#0B1018]/94 backdrop-blur-xl border-b border-white/10 flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              data-testid="map-back-btn"
              onClick={onBack}
              aria-label={copy.mapBackBtn}
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              {isAr ? <ArrowRight className="w-4 h-4 shrink-0" /> : <ArrowLeft className="w-4 h-4 shrink-0" />}
              <span className="hidden sm:inline">{copy.mapBackBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenGameHub}
            className="min-w-0 flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 cursor-pointer truncate"
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
            <span className="text-xs sm:text-sm font-extrabold text-white truncate">
              {gameDisplayName}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="gta6-search-toggle"
            onClick={() => (onOpenCommandSearch ? onOpenCommandSearch() : setSearchDropdownOpen((v) => !v))}
            aria-expanded={searchDropdownOpen}
            aria-label={isAr ? 'بحث وتصفية المواقع' : 'Search & filter spots'}
            className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              searchDropdownOpen || mapFilterQuery.trim()
                ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                : 'bg-white/[0.05] hover:bg-white/[0.1] text-slate-100 border-white/10'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{isAr ? 'بحث' : 'Search'}</span>
          </button>

          <button
            type="button"
            data-testid="map-filters-open-btn"
            onClick={() => setFiltersSheetOpen(true)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeGroup !== 'all' || activeDistrict || hideFound || communityOnly
                ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/15'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>{copy.mapFiltersBtn}</span>
          </button>
        </div>
      </div>

      {/* Desktop Quick Filter Strip (hidden on mobile to preserve 100dvh zero bar stacking) */}
      {ui.showFilterBar && (
        <div
          className="hidden md:block bg-[#0B1018]/92 border-b border-white/10 shrink-0 z-20"
        >
          <div className="h-[44px] px-2.5 flex flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap no-scrollbar">
            {/* Search Dropdown Trigger */}
            <button
              type="button"
              onClick={() => setSearchDropdownOpen((v) => !v)}
              aria-expanded={searchDropdownOpen}
              aria-label={isAr ? 'بحث وتصفية المواقع' : 'Search & filter spots'}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                searchDropdownOpen || mapFilterQuery.trim()
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-white/5 hover:bg-white/10 text-slate-100 border-white/10'
              }`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'بحث' : 'Search'}</span>
            </button>

            {/* Quick Style Cycle Button (synced with floating Layers button) */}
            <button
              type="button"
              data-testid="gta6-theme-toggle"
              onClick={() => {
                if (isNextProfile) {
                  const nextMode: Gta6MapStyleMode =
                    effectiveAtlasTheme === 'night'
                      ? 'normal'
                      : effectiveAtlasTheme === 'normal'
                        ? 'satellite'
                        : 'night';
                  handleSelectAtlasTheme(nextMode);
                  return;
                }
                const nextMode: Gta6MapStyleMode =
                  effectiveAtlasTheme === 'night'
                    ? 'normal'
                    : effectiveAtlasTheme === 'normal'
                      ? 'terrain'
                      : 'night';
                handleSelectAtlasTheme(nextMode);
              }}
              className="h-[32px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              {effectiveAtlasTheme === 'night' ? (
                <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : effectiveAtlasTheme === 'normal' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Mountain className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span>
                {isAr
                  ? visibleStyleOptions.find((o) => o.id === effectiveAtlasTheme)?.ar || 'ليلي تكتيكي'
                  : visibleStyleOptions.find((o) => o.id === effectiveAtlasTheme)?.en || 'Tactical Night'}
              </span>
            </button>

            {/* Districts Boundaries Toggle */}
            <button
              type="button"
              data-testid="gta6-districts-toggle"
              onClick={() => setShowDistricts((v) => !v)}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                showDistricts
                  ? 'bg-amber-400/15 border-amber-400/45 text-amber-200'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'حدود المناطق' : 'Districts'}</span>
            </button>

            {/* All + Secrets + 5 Categories */}
            {GROUP_ORDER.map((groupId) => {
              const active = activeGroup === groupId && !communityOnly;
              const isSecretsGroup = groupId === 'secrets';
              const label = isAr ? GROUP_LABELS[groupId].ar : GROUP_LABELS[groupId].en;
              return (
                <button
                  key={groupId}
                  type="button"
                  data-testid={`gta6-filter-${groupId}`}
                  onClick={() => {
                    setActiveGroup(groupId);
                    setActiveKind(null);
                    setCommunityOnly(false);
                  }}
                  className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    active
                      ? isSecretsGroup
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                        : 'bg-amber-400 text-slate-950 border-amber-300'
                      : isSecretsGroup
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                        : 'bg-white/[0.04] hover:bg-white/10 text-slate-200 border-white/10'
                  }`}
                >
                  {isSecretsGroup && <Sparkles className="w-3.5 h-3.5 shrink-0" />}
                  <span>{label}</span>
                  {isSecretsGroup && dataset && (
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        active ? 'text-slate-900' : 'text-emerald-300'
                      }`}
                    >
                      {dataset.secretsCount}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Community Filter */}
            <button
              type="button"
              data-testid="gta6-filter-community"
              onClick={() => {
                setCommunityOnly((v) => !v);
                setActiveKind(null);
              }}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                communityOnly
                  ? 'bg-sky-400 text-slate-950 border-sky-300'
                  : 'bg-white/[0.04] hover:bg-white/10 text-sky-200 border-sky-400/25'
              }`}
            >
              <Pin className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {isAr
                  ? customCommunityMarkers.length > 0
                    ? `المجتمع (${customCommunityMarkers.length})`
                    : 'المجتمع'
                  : customCommunityMarkers.length > 0
                    ? `Community (${customCommunityMarkers.length})`
                    : 'Community'}
              </span>
            </button>

            {/* District Select (from districts.json) */}
            {dataset && dataset.districts.length > 0 && (
              <select
                aria-label={isAr ? 'تصفية حسب المنطقة' : 'Filter by district'}
                value={activeDistrict || ''}
                onChange={(e) => handleSelectDistrictFilter(e.target.value || null)}
                className="h-[32px] px-2 rounded-lg bg-slate-900/90 border border-white/15 focus:border-amber-400/50 text-xs font-semibold text-slate-100 outline-none cursor-pointer shrink-0"
              >
                <option value="">
                  {isAr ? 'كل المناطق' : 'All Districts'}
                </option>
                {dataset.districts.map((d) => (
                  <option key={d.name} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            {/* Hide Discovered Locations Toggle */}
            <button
              type="button"
              data-testid="gta6-hide-found-toggle"
              onClick={handleToggleHideFound}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                hideFound
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
              }`}
            >
              {hideFound ? (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{isAr ? 'إخفاء المكتشفة' : 'Hide Found'}</span>
            </button>

            {/* Secrets Sidebar & Progress */}
            <button
              type="button"
              data-testid="gta6-secrets-sidebar-btn"
              onClick={() => {
                if (drawerOpen && companionTab === 'secrets') {
                  setDrawerOpen(false);
                } else {
                  setCompanionTab('secrets');
                  setDrawerOpen(true);
                }
              }}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                drawerOpen && companionTab === 'secrets'
                  ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {isAr
                  ? `الأسرار (${foundSecretsCount}/${totalSecretsCount})`
                  : `Secrets (${foundSecretsCount}/${totalSecretsCount})`}
              </span>
            </button>

            {/* Add Pin Mode */}
            <button
              type="button"
              onClick={() => setPickPinMode((v) => !v)}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                pickPinMode
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-100'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>
                {pickPinMode
                  ? isAr
                    ? 'انقر على الخريطة...'
                    : 'Click map...'
                  : isAr
                    ? 'إضافة علامة'
                    : 'Add Pin'}
              </span>
            </button>

            {/* Community Pins Drawer */}
            <button
              type="button"
              onClick={() => {
                if (!drawerOpen) {
                  setCompanionTab('markers');
                  setDrawerOpen(true);
                } else if (companionTab !== 'markers') {
                  setCompanionTab('markers');
                } else {
                  setDrawerOpen(false);
                }
              }}
              style={
                drawerOpen && companionTab !== 'secrets'
                  ? {
                      backgroundColor: effectiveTheme.accent,
                      color: '#090d14',
                      borderColor: effectiveTheme.accent,
                    }
                  : undefined
              }
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                drawerOpen && companionTab !== 'secrets'
                  ? ''
                  : 'bg-white/5 hover:bg-white/10 text-slate-100 border-white/10'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {t.exploreCommunityPinsBtn} ({customCommunityMarkers.length})
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Main MapLibre Viewport + Native Details Card + Companion Drawer */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-[420px] h-full relative bg-[#06131f]">
          {/* MapLibre Mount Container (hidden when WebGL2 is unsupported) */}
          {!isWebglFallback && (
            <div
              ref={mapContainerRef}
              className="w-full h-full min-h-[420px]"
              aria-label={mapTitle}
            />
          )}

          {/* Arabic WebGL2 Fallback Card + Instant Interactive 2D/List Explorer */}
          {isWebglFallback && (
            <div
              data-testid="gta6-webgl2-fallback"
              className="absolute inset-0 z-10 overflow-y-auto bg-[#06131f] p-3 sm:p-5 pb-20 space-y-4"
            >
              {/* Arabic Explanation Card */}
              <div className="rounded-2xl bg-slate-900/95 border border-amber-400/35 p-4 sm:p-5 shadow-xl space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-2xl">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        {isAr
                          ? 'المتصفح الحالي لا يدعم WebGL2 لعرض الخريطة المتجهة'
                          : 'WebGL2 is unavailable in this browser'}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-white">
                      {isAr
                        ? 'مستعرض الأسرار والمواقع التفاعلي الفوري — GTA 6'
                        : 'Instant GTA 6 Secrets & Locations Explorer'}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {isAr
                        ? `تعتمد الخريطة ثلاثية الأبعاد على WebGL2، ولتجنّب توقّف التجربة على هذا المتصفح أو الجهاز، يمكنك تصفّح جميع الأسرار (${totalSecretsCount}) والمواقع (${(dataset?.totalLocations || 9776).toLocaleString('en-US')}) بالكامل من هنا مع البحث الفوري، الفلترة حسب المنطقة، ونسخ روابط الإحداثيات.`
                        : `Your current browser environment has WebGL2 disabled. Browse all ${totalSecretsCount} secrets and ${(dataset?.totalLocations || 9776).toLocaleString('en-US')} locations below with instant search, district filtering, and coordinate links.`}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (detectWebGL2Support()) {
                        setWebgl2Supported(true);
                        setWebglRuntimeFailed(false);
                      }
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إعادة فحص WebGL2' : 'Retry WebGL2'}</span>
                  </button>
                </div>

                {/* Progress + 2D Mini Coordinate Overview */}
                {dataset && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-white/10">
                    <div className="lg:col-span-5 rounded-xl bg-slate-950/90 border border-white/10 p-3 flex flex-col justify-between gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-emerald-300">
                          {isAr ? 'تقدّم اكتشاف الأسرار' : 'Secrets Progress'}
                        </span>
                        <span className="text-xs font-mono font-bold text-white tabular-nums">
                          {isAr
                            ? `${foundSecretsCount} / ${totalSecretsCount} سر مكتشف`
                            : `${foundSecretsCount} / ${totalSecretsCount} found`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.round((foundSecretsCount / Math.max(1, totalSecretsCount)) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveGroup(activeGroup === 'secrets' ? 'all' : 'secrets');
                            setActiveKind(null);
                          }}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                            activeGroup === 'secrets'
                              ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                              : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35'
                          }`}
                        >
                          {isAr ? `عرض الأسرار (${totalSecretsCount})` : `Show Secrets (${totalSecretsCount})`}
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleHideFound}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                            hideFound
                              ? 'bg-amber-400/20 text-amber-200 border-amber-400/50'
                              : 'bg-white/5 text-slate-300 border-white/10'
                          }`}
                        >
                          {hideFound ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{isAr ? 'إخفاء المواقع المكتشفة' : 'Hide Discovered'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Lightweight Interactive 2D Radar Overview (Zero WebGL) */}
                    <div className="lg:col-span-7 rounded-xl bg-slate-950/90 border border-white/10 p-2.5 flex items-center gap-3">
                      <svg
                        viewBox="180 220 620 560"
                        className="w-36 sm:w-44 h-28 sm:h-32 rounded-lg bg-[#071929] border border-white/10 shrink-0"
                        aria-label={isAr ? 'نظرة عامة ثنائية الأبعاد على ليونيدا' : '2D Leonida coordinate overview'}
                      >
                        {dataset.districts.map((d) => (
                          <g key={d.name}>
                            <circle cx={d.x} cy={d.y} r="7" fill="#fbbf24" fillOpacity="0.18" />
                            <text
                              x={d.x}
                              y={d.y - 8}
                              textAnchor="middle"
                              fill="#fde68a"
                              fontSize="15"
                              fontWeight="bold"
                            >
                              {d.name}
                            </text>
                          </g>
                        ))}
                        {fallbackVisiblePins.slice(0, 320).map((pin) => (
                          <circle
                            key={pin.id}
                            cx={pin.x}
                            cy={pin.y}
                            r={selectedPin?.id === pin.id ? 10 : pin.isSecret === 1 ? 5.5 : 3.5}
                            fill={
                              selectedPin?.id === pin.id
                                ? '#ffffff'
                                : pin.isSecret === 1
                                  ? '#34d399'
                                  : '#fbbf24'
                            }
                            fillOpacity={selectedPin?.id === pin.id ? 1 : 0.78}
                            className="cursor-pointer"
                            onClick={() => setSelectedPinId(pin.id)}
                          />
                        ))}
                      </svg>
                      <div className="min-w-0 space-y-1.5 text-xs">
                        <div className="font-bold text-slate-100">
                          {isAr ? 'تصفية سريعة حسب المنطقة' : 'Quick District Filter'}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => handleSelectDistrictFilter(null)}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                              !activeDistrict
                                ? 'bg-amber-400 text-slate-950 border-amber-300'
                                : 'bg-white/5 text-slate-300 border-white/10'
                            }`}
                          >
                            {isAr ? 'الكل' : 'All'}
                          </button>
                          {dataset.districts.map((d) => (
                            <button
                              key={d.name}
                              type="button"
                              onClick={() =>
                                handleSelectDistrictFilter(
                                  activeDistrict === d.name ? null : d.name,
                                )
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer ${
                                activeDistrict === d.name
                                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              {d.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Paginated Interactive List of Secrets & Locations */}
              {!dataset ? (
                <div className="flex items-center justify-center py-12 gap-2 text-xs text-slate-300">
                  <Loader2 className="w-4 h-4 text-amber-400 animate-spin" />
                  <span>{t.exploreStatusLoadingMap}</span>
                </div>
              ) : fallbackVisiblePins.length === 0 ? (
                <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-8 text-center text-xs text-slate-300">
                  {isAr
                    ? 'لا توجد مواقع مطابقة للتصفية الحالية.'
                    : 'No locations match the current filter.'}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {fallbackVisiblePins.slice(0, fallbackPageLimit).map((pin) => {
                      const isFound = foundPinSet.has(pin.id);
                      const isSelected = selectedPin?.id === pin.id;
                      return (
                        <div
                          key={pin.id}
                          className={`rounded-xl border p-3 transition-colors space-y-2 ${
                            isSelected
                              ? 'bg-slate-900 border-amber-400/60'
                              : isFound
                                ? 'bg-emerald-950/25 border-emerald-500/30'
                                : 'bg-slate-900/75 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedPinId(pin.id)}
                              className="text-start min-w-0 flex-1 space-y-1 cursor-pointer"
                            >
                              <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5 truncate">
                                <span>{pin.kindName}</span>
                                <span className="opacity-50">·</span>
                                <span className="text-slate-300 truncate">{pin.district}</span>
                              </div>
                              <div className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                                {pin.title}
                              </div>
                            </button>
                            <span
                              className="text-[11px] font-mono text-slate-300 tabular-nums shrink-0"
                              dir="ltr"
                            >
                              {pin.x.toFixed(1)}, {pin.y.toFixed(1)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                            <button
                              type="button"
                              onClick={() => handleToggleFoundPin(pin.id)}
                              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                isFound
                                  ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                                  : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>{isFound ? (isAr ? 'تم الاكتشاف ✓' : 'Found ✓') : isAr ? 'تم العثور عليه' : 'Mark Found'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyLocationLink(pin)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedPinId === pin.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  <span className="text-emerald-300">{isAr ? 'تم النسخ' : 'Copied'}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>{isAr ? 'نسخ رابط الموقع' : 'Copy Link'}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {fallbackVisiblePins.length > fallbackPageLimit && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setFallbackPageLimit((n) => n + 60)}
                        className="min-h-[40px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-xs font-bold text-slate-100 cursor-pointer tabular-nums"
                      >
                        {isAr
                          ? `عرض المزيد (${(fallbackVisiblePins.length - fallbackPageLimit).toLocaleString('en-US')} متبقي)`
                          : `Load more (${(fallbackVisiblePins.length - fallbackPageLimit).toLocaleString('en-US')} remaining)`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Floating Search Filter Dropdown Over Map (opens on Search icon tap, closes after search) */}
          {searchDropdownOpen && (
            <div
              data-testid="gta6-search-dropdown"
              className="absolute top-3 inset-x-3 z-30 flex justify-center pointer-events-none"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSearchDropdownOpen(false);
                }}
                className="pointer-events-auto w-full max-w-md rounded-2xl bg-slate-950/96 backdrop-blur-xl border border-amber-400/45 p-1.5 shadow-2xl flex items-center gap-1.5"
              >
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-amber-300 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    data-testid="gta6-search-input"
                    value={mapFilterQuery}
                    onChange={(e) => setMapFilterQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setSearchDropdownOpen(false);
                      }
                    }}
                    placeholder={isAr ? 'ابحث في مواقع وأسرار GTA 6...' : 'Search GTA 6 spots & secrets...'}
                    className="w-full h-[36px] ps-8 pe-7 rounded-xl bg-slate-900 border border-white/10 focus:border-amber-400/50 text-xs text-white placeholder:text-slate-400 outline-none"
                  />
                  {mapFilterQuery && (
                    <button
                      type="button"
                      onClick={() => setMapFilterQuery('')}
                      aria-label={t.dismissLabel}
                      className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-300 tabular-nums px-1.5 shrink-0">
                  {visiblePinCount.toLocaleString('en-US')}
                </span>
                <button
                  type="submit"
                  className="h-[36px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                >
                  {isAr ? 'تطبيق' : 'Apply'}
                </button>
                <button
                  type="button"
                  onClick={() => setSearchDropdownOpen(false)}
                  aria-label={t.dismissLabel}
                  className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* Floating Sub-Kind Strip (only when a specific category group is active and search dropdown is closed) */}
          {!searchDropdownOpen && !pickPinMode && activeGroupKinds.length > 0 && (
            <div className="absolute top-3 left-28 right-16 z-20 flex justify-center pointer-events-none">
              <div className="pointer-events-auto max-w-full flex flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap no-scrollbar rounded-xl bg-slate-950/90 backdrop-blur-md border border-white/15 px-2 py-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => setActiveKind(null)}
                  className={`h-[26px] px-2 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                    !activeKind
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-transparent border-white/10 text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {isAr ? 'كل الأنواع' : 'All kinds'}
                </button>
                {activeGroupKinds.map((kind) => {
                  const chosen = activeKind === kind.key;
                  return (
                    <button
                      key={kind.key}
                      type="button"
                      onClick={() => setActiveKind(chosen ? null : kind.key)}
                      className={`h-[26px] px-2 rounded-md text-[11px] font-semibold border whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                        chosen
                          ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {kind.colour && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: kind.colour }}
                        />
                      )}
                      <span>{kind.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Google Maps-Style Floating Layers Button (4 Styles) + Floating 3D Perspective Toggle */}
          {!isWebglFallback && (
            <div
              ref={layerPickerRef}
              className="absolute top-3 left-3 z-20 flex items-center gap-2"
            >
              <button
                type="button"
                data-testid="gta6-layers-picker-btn"
                onClick={() => setLayerPickerOpen((v) => !v)}
                aria-expanded={layerPickerOpen}
                title={isAr ? 'تبديل نمط الخريطة' : 'Switch Map Style'}
                aria-label={isAr ? 'تبديل نمط الخريطة' : 'Switch Map Style'}
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shadow-xl cursor-pointer transition-colors ${
                  layerPickerOpen
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-950/92 hover:bg-slate-900 text-white border-white/20'
                }`}
              >
                <Layers className="w-5 h-5" />
              </button>

              <button
                type="button"
                data-testid="gta6-3d-toggle-btn"
                onClick={toggle3DPerspective}
                aria-pressed={is3DMode}
                title={isAr ? 'تبديل المنظور ثلاثي الأبعاد 3D' : 'Toggle 3D Perspective'}
                aria-label={isAr ? 'تبديل المنظور ثلاثي الأبعاد 3D' : 'Toggle 3D Perspective'}
                className={`w-11 h-11 rounded-xl border font-mono text-xs font-extrabold tracking-tight flex items-center justify-center shadow-xl cursor-pointer transition-colors ${
                  is3DMode
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-950/92 hover:bg-slate-900 text-white border-white/20'
                }`}
              >
                3D
              </button>

              {layerPickerOpen && (
                <div
                  data-testid="gta6-layers-picker-popover"
                  className={`absolute top-12 left-0 ${
                    isNextProfile ? 'w-[292px]' : 'w-[236px]'
                  } max-w-[calc(100vw-24px)] rounded-2xl bg-slate-950/96 backdrop-blur-xl border border-white/15 p-2.5 shadow-2xl space-y-2`}
                >
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-xs font-bold text-white">
                      {isAr ? 'نمط الخريطة' : 'Map Style'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLayerPickerOpen(false)}
                      aria-label={t.dismissLabel}
                      className="w-6 h-6 rounded-md bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className={`grid ${isNextProfile ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                    {visibleStyleOptions.map((opt) => {
                      const active = effectiveAtlasTheme === opt.id;
                      const previewBg =
                        opt.id === 'normal'
                          ? 'bg-[#99c8e8]'
                          : opt.id === 'terrain'
                            ? 'bg-[#0b3d59]'
                            : opt.id === 'satellite'
                              ? 'bg-[#06293d]'
                              : 'bg-[#06131f]';
                      const landColor =
                        opt.id === 'normal'
                          ? '#f4f1ea'
                          : opt.id === 'terrain'
                            ? '#2d5133'
                            : opt.id === 'satellite'
                              ? '#1d4627'
                              : '#0f1b2b';
                      const beachColor =
                        opt.id === 'normal'
                          ? '#f6e7c1'
                          : opt.id === 'terrain'
                            ? '#cfb07a'
                            : opt.id === 'satellite'
                              ? '#d6ba82'
                              : '#262d28';
                      const roadColor =
                        opt.id === 'normal' ? '#fbbf24' : '#f59e0b';

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`gta6-style-card-${opt.id}`}
                          onClick={() => handleSelectAtlasTheme(opt.id)}
                          className={`rounded-xl border p-1.5 text-center space-y-1.5 cursor-pointer transition-all ${
                            active
                              ? 'border-amber-400 ring-2 ring-amber-400/50 bg-amber-400/10'
                              : 'border-white/15 bg-slate-900/75 hover:border-white/35'
                          }`}
                        >
                          <div
                            className={`relative h-12 w-full rounded-lg overflow-hidden border border-white/10 ${previewBg}`}
                          >
                            <svg
                              viewBox="0 0 80 50"
                              className="w-full h-full"
                              aria-hidden="true"
                            >
                              <path
                                d="M8,46 Q20,16 46,14 L74,10 L74,46 Z"
                                fill={landColor}
                              />
                              {opt.id === 'satellite' && (
                                <g fill="#155225" opacity="0.88">
                                  <circle cx="24" cy="30" r="6" />
                                  <circle cx="38" cy="36" r="7" />
                                  <circle cx="64" cy="24" r="5" />
                                </g>
                              )}
                              <path
                                d="M46,14 Q52,24 58,46 L65,46 Q60,22 54,13 Z"
                                fill={beachColor}
                              />
                              <path
                                d="M18,44 L44,22 L72,20"
                                fill="none"
                                stroke={roadColor}
                                strokeWidth="2.4"
                                strokeLinecap="round"
                              />
                              <circle cx="44" cy="22" r="3" fill="#38bdf8" />
                            </svg>
                            {active && (
                              <span className="absolute top-1 end-1 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[11px] font-bold leading-tight truncate ${
                              active ? 'text-amber-300' : 'text-slate-200'
                            }`}
                          >
                            {isAr ? opt.ar : opt.en}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Loading Overlay (Initial load only — style switches stay seamless without hiding map) */}
          {!isWebglFallback &&
            !styleSwapInProgressRef.current &&
            (!dataset || !mapLoaded) &&
            !datasetError && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#06131f]/80 backdrop-blur-[2px]"
            >
              <div className="rounded-2xl bg-slate-900/95 border border-white/15 px-4 py-3 flex items-center gap-2.5 shadow-2xl">
                <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                <span className="text-xs font-semibold text-slate-100">
                  {t.exploreStatusLoadingMap}
                </span>
              </div>
            </div>
          )}

          {/* Dataset Error Banner (if JSON failed) */}
          {datasetError && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-[#06131f]/90">
              <div className="max-w-md rounded-2xl bg-slate-900 border border-rose-500/40 p-5 text-center space-y-3">
                <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
                <p className="text-sm font-bold text-white">{datasetError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setDatasetError(null);
                    void loadGta6VectorDataset({ forceLocalReload: true })
                      .then(setDataset)
                      .catch((e) =>
                        setDatasetError(e instanceof Error ? e.message : 'Retry failed'),
                      );
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'إعادة التحميل' : 'Retry'}
                </button>
              </div>
            </div>
          )}

          {/* Pick-on-Map Banner */}
          {!isWebglFallback && pickPinMode && (
            <div className="absolute top-3 inset-x-4 z-20 flex justify-center pointer-events-none">
              <div className="pointer-events-auto rounded-xl bg-emerald-950/95 border border-emerald-400/50 px-4 py-2 text-xs font-bold text-emerald-100 shadow-xl flex items-center gap-3">
                <Crosshair className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>
                  {isAr
                    ? 'انقر في أي مكان على الخريطة لوضع العلامة الجديدة'
                    : 'Click anywhere on the map to place your marker'}
                </span>
                <button
                  type="button"
                  onClick={() => setPickPinMode(false)}
                  className="text-emerald-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Map Zoom & Reset Camera Controls */}
          {!isWebglFallback && ui.showZoomControls && mapLoaded && (
            <div className="absolute bottom-12 start-3 z-20 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomIn({ duration: 240 })}
                aria-label={isAr ? 'تكبير الخريطة' : 'Zoom in'}
                className="w-10 h-10 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-white/15 text-slate-100 flex items-center justify-center shadow-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomOut({ duration: 240 })}
                aria-label={isAr ? 'تصغير الخريطة' : 'Zoom out'}
                className="w-10 h-10 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-white/15 text-slate-100 flex items-center justify-center shadow-lg cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                title={isAr ? 'إعادة ضبط الكاميرا' : 'Reset View'}
                aria-label={isAr ? 'إعادة ضبط الكاميرا' : 'Reset View'}
                className="w-10 h-10 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-white/15 text-amber-300 flex items-center justify-center shadow-lg cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Desktop Bottom-Corner 3-Style Pill Switcher (Reference 3) */}
          {!isWebglFallback && mapLoaded && !selectedPin && (
            <div className="hidden md:flex items-center gap-1 absolute bottom-3 end-3 z-20 p-1 rounded-2xl bg-[#0B1018]/92 backdrop-blur-xl border border-white/15 shadow-2xl">
              {ATLAS_NEXT_3_STYLE_OPTIONS.map((opt) => {
                const active = effectiveAtlasTheme === opt.id;
                const label =
                  opt.id === 'normal'
                    ? copy.mapStyleNormal
                    : opt.id === 'satellite'
                      ? copy.mapStyleSatellite
                      : copy.mapStyleNight;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectAtlasTheme(opt.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-[#0B1018]'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Required Visible CC BY 4.0 Attribution Corner Badge */}
          <div
            data-testid="open-gta6-attribution"
            className="pointer-events-auto absolute bottom-3 start-3 z-20 rounded-lg bg-[#0B1018]/90 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm shadow"
          >
            {OPEN_GTA6_ATTRIBUTION_EN || 'Open GTA 6 Map · CC BY 4.0'}
          </div>

          {/* Luxury Glass Floating Pin Details Card (Image + Arabic Title + Numbered 1,2,3 Steps) */}
          {selectedPin && (
            <div
              data-testid="gta6-pin-details-card"
              className="absolute bottom-3 end-3 z-30 w-[calc(100%-24px)] sm:w-[376px] max-h-[75%] overflow-y-auto rounded-2xl bg-[#0B1018]/96 backdrop-blur-xl border border-amber-400/40 p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] font-semibold text-amber-300 flex flex-wrap items-center gap-1.5">
                    <span>{selectedPin.kindName}</span>
                    {selectedPin.isSecret === 1 && (
                      <>
                        <span className="opacity-50">·</span>
                        <span className="text-emerald-300">
                          {isAr ? 'سر وكنز' : 'Secret / Easter Egg'}
                        </span>
                      </>
                    )}
                    {selectedPin.isCommunity === 1 && (
                      <>
                        <span className="opacity-50">·</span>
                        <span className="text-sky-300">
                          {isAr ? 'إضافة مجتمعية' : 'Community Pin'}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">
                    {selectedPin.title}
                  </h3>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      toggleBookmarkSpot({
                        gameId: 'gta6',
                        gameName: activeGame?.name || 'GTA 6',
                        gameNameAr: activeGame?.nameAr || 'جراند ثفت أوتو 6 · GTA 6',
                        mapId: mapConfig.mapId,
                        markerId: selectedPin.id,
                        title: selectedPin.title,
                        category: selectedPin.communityCategory,
                        x: selectedPin.x,
                        z: selectedPin.y,
                        accentColor: effectiveTheme.accent,
                      });
                      setBookmarkNonce((n) => n + 1);
                    }}
                    aria-label={isAr ? 'حفظ في المفضلة' : 'Bookmark spot'}
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                      isSelectedBookmarked
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPinId(null)}
                    aria-label={t.dismissLabel}
                    className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedPin.screenshot && !brokenImgByPinId[selectedPin.id] ? (
                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101826]">
                  <img
                    src={selectedPin.screenshot}
                    alt={selectedPin.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenImgByPinId((prev) => ({
                        ...prev,
                        [selectedPin.id]: true,
                      }))
                    }
                    className="w-full h-36 object-cover"
                  />
                </div>
              ) : (
                <div className="h-24 rounded-xl border border-white/10 bg-gradient-to-br from-amber-500/15 via-[#101826] to-emerald-500/10 flex items-center justify-between px-4">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-mono text-amber-300 uppercase">LEONIDA ATLAS</span>
                    <div className="text-xs font-bold text-slate-200 truncate max-w-[220px]">
                      {selectedPin.district || 'Leonida'}
                    </div>
                  </div>
                  <Compass className="w-7 h-7 text-amber-300/70" />
                </div>
              )}

              {/* Area / District + Tabular Coordinates */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-[#101826] border border-white/10 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'المنطقة / الحي' : 'District / Area'}
                  </div>
                  <div className="font-semibold text-slate-100 truncate">
                    {selectedPin.district || [selectedPin.area, selectedPin.region].filter(Boolean).join(' · ') || 'Leonida'}
                  </div>
                </div>
                <div className="rounded-xl bg-[#101826] border border-white/10 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'الإحداثيات' : 'Coordinates'}
                  </div>
                  <div className="font-mono font-bold text-amber-300 tabular-nums" dir="ltr">
                    {selectedPin.x.toFixed(1)}, {selectedPin.y.toFixed(1)}
                  </div>
                </div>
              </div>

              {selectedPin.description && (
                <p className="text-xs text-slate-200 leading-relaxed">
                  {selectedPin.description}
                </p>
              )}

              {/* Numbered Access Steps (1, 2, 3) */}
              {(() => {
                const steps = splitPinSteps(selectedPin.accessGuide, selectedPin.description || '');
                if (steps.length === 0) return null;
                return (
                  <div className="rounded-xl bg-[#101826]/90 border border-white/10 p-2.5 space-y-1.5">
                    <div className="text-[11px] font-bold text-emerald-300">{copy.mapStepsTitle}</div>
                    <ol className="space-y-1.5">
                      {steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-slate-200 leading-relaxed">
                          <span className="w-5 h-5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          <span className="flex-1">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })()}

              {/* Found Progress Toggle + Copy Location Link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="gta6-toggle-found-btn"
                  onClick={() => handleToggleFoundPin(selectedPin.id)}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    foundPinSet.has(selectedPin.id)
                      ? 'bg-emerald-400 text-[#0B1018] border-emerald-300'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {foundPinSet.has(selectedPin.id)
                      ? isAr
                        ? 'تم الاكتشاف ✓'
                        : 'Discovered ✓'
                      : isAr
                        ? 'تم العثور عليه'
                        : 'Mark Found'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="gta6-copy-location-link"
                  onClick={() => handleCopyLocationLink(selectedPin)}
                  className="min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {copiedPinId === selectedPin.id ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>
                        {isAr ? 'تم النسخ ✓' : 'Copied ✓'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 shrink-0" />
                      <span>
                        {isAr ? 'نسخ رابط الموقع بالإحداثيات' : 'Copy Location Link'}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Community Voting & Tips */}
              {selectedCommunityRecord && (
                <div className="space-y-2 pt-1 border-t border-white/10">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={votingBusy}
                      onClick={() => void handleVote(selectedCommunityRecord, 'confirm')}
                      className="min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span className="tabular-nums">({selectedCommunityRecord.confirmCount})</span>
                    </button>
                    <button
                      type="button"
                      disabled={votingBusy}
                      onClick={() => void handleVote(selectedCommunityRecord, 'reject')}
                      className="min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span className="tabular-nums">({selectedCommunityRecord.rejectCount})</span>
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!tipInput.trim()) return;
                      if (
                        selectedCommunityRecord.sourceScope === 'cloud' &&
                        isFirestoreCloudEnabled() &&
                        user
                      ) {
                        void createCloudMarkerTip(selectedCommunityRecord, tipInput.trim(), user);
                      } else {
                        addVisitorTip({
                          gameId: mapConfig.gameId,
                          mapId: mapConfig.mapId,
                          markerId: selectedCommunityRecord.id,
                          text: tipInput.trim(),
                          authorName: user?.displayName || (isAr ? 'مستكشف' : 'Explorer'),
                          authorUid: user?.uid || getOrCreateVisitorUid(),
                        });
                      }
                      setTipInput('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={tipInput}
                      onChange={(e) => setTipInput(e.target.value)}
                      placeholder={t.exploreTipsPlaceholder}
                      className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                    >
                      {t.exploreTipsSend}
                    </button>
                  </form>
                  {localTips.length > 0 && (
                    <div className="space-y-1 max-h-24 overflow-y-auto">
                      {localTips.map((tItem) => (
                        <div
                          key={tItem.id}
                          className="text-[11px] bg-slate-900/80 rounded-lg px-2 py-1 text-slate-300"
                        >
                          <span className="font-bold text-slate-100">{tItem.authorName}: </span>
                          {tItem.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Community Companion Drawer */}
        {drawerOpen && (
          <aside className="absolute inset-y-0 end-0 w-full sm:w-[400px] bg-slate-950/96 backdrop-blur-xl border-s border-white/10 z-40 flex flex-col shadow-2xl">
            <div className="p-3 border-b border-white/10 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{t.exploreCompanionTitle}</h3>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={t.dismissLabel}
                  className="min-w-[36px] min-h-[36px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1 bg-slate-900 p-1 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setCompanionTab('secrets')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    companionTab === 'secrets'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'text-emerald-200 hover:bg-white/5'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">
                    {isAr ? `الأسرار` : `Secrets`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('markers')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    companionTab === 'markers' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">
                    {t.exploreTabPins}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('routes')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    companionTab === 'routes' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">
                    {t.exploreTabRoutes} ({routes.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('explorers')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                    companionTab === 'explorers'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300'
                  }`}
                >
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.exploreTabScores}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {companionTab === 'secrets' && (
                <div className="space-y-3" data-testid="gta6-secrets-sidebar">
                  {/* Discovery Progress Card */}
                  <div className="rounded-2xl bg-slate-900 border border-emerald-400/30 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-300">
                        {isAr ? 'تقدّم استكشاف الأسرار' : 'Secrets Discovery Progress'}
                      </span>
                      <span
                        data-testid="gta6-secrets-progress-counter"
                        className="text-xs font-mono font-bold text-white tabular-nums"
                      >
                        {isAr
                          ? `${foundSecretsCount} / ${totalSecretsCount} سر مكتشف`
                          : `${foundSecretsCount} / ${totalSecretsCount} found`}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round((foundSecretsCount / Math.max(1, totalSecretsCount)) * 100))}%`,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleToggleHideFound}
                        className={`min-h-[36px] flex-1 px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          hideFound
                            ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                            : 'bg-slate-950 hover:bg-slate-800 text-slate-200 border-white/10'
                        }`}
                      >
                        {hideFound ? (
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isAr ? 'إخفاء المواقع المكتشفة' : 'Hide Discovered Locations'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Quick District Filter Chips (districts.json) */}
                  {dataset && dataset.districts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-300">
                        {isAr ? 'تصفية حسب المنطقة (districts):' : 'Filter by District:'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSelectDistrictFilter(null)}
                          className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            !activeDistrict
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-white/10'
                          }`}
                        >
                          {isAr ? 'الكل' : 'All'}
                        </button>
                        {dataset.districts.map((d) => {
                          const selected = activeDistrict === d.name;
                          return (
                            <button
                              key={d.name}
                              type="button"
                              onClick={() =>
                                handleSelectDistrictFilter(selected ? null : d.name)
                              }
                              className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                selected
                                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                                  : 'bg-slate-900 text-slate-300 border-white/10 hover:bg-white/10'
                              }`}
                            >
                              {d.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Paginated Secrets & Locations List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                      <span>
                        {isAr
                          ? `النتائج المعروضة: ${sidebarSecretsAndExplorerPins.length.toLocaleString('en-US')}`
                          : `Showing ${sidebarSecretsAndExplorerPins.length.toLocaleString('en-US')}`}
                      </span>
                      {activeDistrict && (
                        <span className="text-amber-300 font-bold">{activeDistrict}</span>
                      )}
                    </div>

                    {sidebarSecretsAndExplorerPins.slice(0, secretsPageLimit).map((pin) => {
                      const isFound = foundPinSet.has(pin.id);
                      const isSelected = selectedPinId === pin.id;
                      return (
                        <div
                          key={pin.id}
                          className={`rounded-xl p-3 border transition-colors space-y-2 ${
                            isSelected
                              ? 'bg-slate-900 border-amber-400/60'
                              : isFound
                                ? 'bg-emerald-950/25 border-emerald-500/35'
                                : 'bg-slate-900/65 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              flyToPinOrCoords({
                                markerId: pin.id,
                                x: pin.x,
                                z: pin.y,
                                openDetails: true,
                              })
                            }
                            className="w-full text-start cursor-pointer space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {pin.title}
                              </span>
                              <span
                                className="text-[11px] font-mono text-amber-300 tabular-nums shrink-0"
                                dir="ltr"
                              >
                                {pin.x.toFixed(1)}, {pin.y.toFixed(1)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {pin.kindName} · {pin.district || pin.area || 'Leonida'}
                            </div>
                          </button>

                          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10">
                            <button
                              type="button"
                              onClick={() => handleToggleFoundPin(pin.id)}
                              className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                isFound
                                  ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                                  : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isFound
                                  ? isAr
                                    ? 'تم الاكتشاف ✓'
                                    : 'Found ✓'
                                  : isAr
                                    ? 'تم العثور عليه'
                                    : 'Mark Found'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyLocationLink(pin)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedPinId === pin.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span className="text-emerald-300">
                                    {isAr ? 'تم النسخ' : 'Copied'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 shrink-0" />
                                  <span>{isAr ? 'نسخ رابط الموقع' : 'Copy Link'}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {sidebarSecretsAndExplorerPins.length > secretsPageLimit && (
                      <button
                        type="button"
                        onClick={() => setSecretsPageLimit((n) => n + 80)}
                        className="w-full min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-xs font-bold text-slate-100 cursor-pointer tabular-nums"
                      >
                        {isAr
                          ? `عرض المزيد (${sidebarSecretsAndExplorerPins.length - secretsPageLimit} متبقي)`
                          : `Show more (${sidebarSecretsAndExplorerPins.length - secretsPageLimit} left)`}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {companionTab === 'markers' && (
                <>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddForm((v) => !v);
                        setCaptchaChallenge(generateMathCaptcha());
                        setCaptchaInput('');
                      }}
                      className="flex-1 min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{showAddForm ? t.exploreCancelBtn : t.exploreAddBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPickPinMode(true);
                        setDrawerOpen(false);
                      }}
                      title={isAr ? 'اختر الموقع بالنقر على الخريطة' : 'Pick coords on map'}
                      className="min-h-[42px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-4 h-4" />
                    </button>
                  </div>

                  {showAddForm && (
                    <form
                      onSubmit={(e) => void handleSubmitCompanionMarker(e)}
                      className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5"
                    >
                      <div className="text-[11px] font-mono tabular-nums text-amber-300 bg-slate-950 px-2.5 py-1.5 rounded-lg border border-white/10 flex items-center justify-between">
                        <span>{isAr ? 'إحداثيات العلامة:' : 'Marker Coords:'}</span>
                        <span dir="ltr">
                          {draftCoords.x.toFixed(1)}, {draftCoords.z.toFixed(1)}
                        </span>
                      </div>
                      <select
                        value={draftCategory}
                        onChange={(e) =>
                          setDraftCategory(e.target.value as CommunityMarkerCategory)
                        }
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      >
                        {COMMUNITY_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {getCategoryLabel(c.id, lang)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        placeholder={t.exploreFormTitleLabel}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <textarea
                        rows={2}
                        maxLength={600}
                        value={draftDescription}
                        onChange={(e) => setDraftDescription(e.target.value)}
                        placeholder={t.exploreFormDescLabel}
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-xs text-white resize-none"
                      />
                      <input
                        type="text"
                        maxLength={500}
                        value={draftAccessGuide}
                        onChange={(e) => setDraftAccessGuide(e.target.value)}
                        placeholder={t.exploreFormGuideLabel}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={draftImageUrl}
                        onChange={(e) => setDraftImageUrl(e.target.value)}
                        placeholder={t.exploreFormImageLabel}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs font-mono text-white"
                      />
                      <div className="flex items-center justify-between gap-2 bg-slate-950 rounded-lg px-2.5 py-1.5 border border-white/10">
                        <span className="text-[11px] font-bold text-slate-200 inline-flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                          <span dir="ltr">{captchaChallenge.prompt}</span>
                        </span>
                        <input
                          type="number"
                          required
                          value={captchaInput}
                          onChange={(e) => setCaptchaInput(e.target.value)}
                          className="w-16 h-8 px-2 rounded bg-slate-900 border border-slate-700 text-center text-xs text-white font-mono"
                        />
                      </div>
                      {formError && <p className="text-[11px] text-rose-300">{formError}</p>}
                      <button
                        type="submit"
                        disabled={submitting || cooldownSeconds > 0}
                        className="w-full min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {cooldownSeconds > 0
                          ? `${t.exploreWaitPrefix} ${cooldownSeconds}${t.exploreWaitSuffix}`
                          : t.exploreSaveBtn}
                      </button>
                    </form>
                  )}

                  {isRulerActive && (
                    <div className="rounded-xl bg-slate-900/90 border border-white/15 p-2.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-white">
                          <Ruler className="w-3.5 h-3.5" style={{ color: effectiveTheme.accent }} />
                          <span>{t.qcDistanceRulerBtn}</span>
                        </span>
                        <div className="flex items-center gap-2">
                          {rulerPinIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setRulerPinIds([])}
                              className="text-[11px] text-slate-300 underline cursor-pointer"
                            >
                              {t.qcRulerClear}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsRulerActive(false);
                              setRulerPinIds([]);
                            }}
                            className="text-slate-400 hover:text-white cursor-pointer"
                            aria-label={t.dismissLabel}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-300 font-mono tabular-nums">
                        {!rulerPinPair.a && t.qcRulerPromptFirst}
                        {rulerPinPair.a &&
                          !rulerPinPair.b &&
                          `${rulerPinPair.a.title} -> ${t.qcRulerPromptSecond}`}
                        {rulerPinPair.a && rulerPinPair.b && (
                          <span>
                            {rulerPinPair.a.title} ↔ {rulerPinPair.b.title}:{' '}
                            <b style={{ color: effectiveTheme.accent }}>{rulerPinPair.distance} u</b>
                          </span>
                        )}
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    {displayedDrawerMarkers.map((m) => {
                      const status = getMarkerVerificationStatus(m.confirmCount, m.rejectCount);
                      const rulerIdx = rulerPinIds.indexOf(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            if (isRulerActive) {
                              setRulerPinIds((prev) => {
                                if (prev.includes(m.id)) return prev.filter((id) => id !== m.id);
                                if (prev.length >= 2) return [prev[1], m.id];
                                return [...prev, m.id];
                              });
                              return;
                            }
                            flyToPinOrCoords({
                              markerId: m.id,
                              x: m.x,
                              z: m.z,
                              openDetails: true,
                            });
                          }}
                          style={
                            rulerIdx >= 0 ? { borderColor: effectiveTheme.accent } : undefined
                          }
                          className={`w-full text-start rounded-xl p-3 border transition-colors cursor-pointer space-y-1 ${
                            selectedPinId === m.id || rulerIdx >= 0
                              ? 'bg-slate-900 border-amber-400/50'
                              : 'bg-slate-900/55 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {rulerIdx >= 0 ? `[P${rulerIdx + 1}] ` : ''}
                              {m.title}
                            </span>
                            {status === 'verified' ? (
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {getCategoryLabel(m.category, lang)} · {m.x.toFixed(0)}, {m.z.toFixed(0)} · {m.authorName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {companionTab === 'routes' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={communityAndHighlightMarkers.length < 3}
                    onClick={() => setShowRouteForm((v) => !v)}
                    className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <RouteIcon className="w-4 h-4" />
                    <span>{t.exploreRouteCreateBtn}</span>
                  </button>

                  {showRouteForm && (
                    <form
                      onSubmit={(e) => void handleCreateRoute(e)}
                      className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5"
                    >
                      <input
                        type="text"
                        required
                        maxLength={90}
                        value={routeTitle}
                        onChange={(e) => setRouteTitle(e.target.value)}
                        placeholder={t.exploreRouteTitlePlaceholder}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <input
                        type="text"
                        maxLength={280}
                        value={routeDesc}
                        onChange={(e) => setRouteDesc(e.target.value)}
                        placeholder={t.exploreRouteDescPlaceholder}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <div className="text-[11px] text-slate-400">
                        {t.exploreRoutePickMarkers} ({routeMarkerIds.length}/5)
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {communityAndHighlightMarkers.slice(0, 80).map((m) => {
                          const idx = routeMarkerIds.indexOf(m.id);
                          const chosen = idx >= 0;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                setRouteMarkerIds((prev) =>
                                  chosen
                                    ? prev.filter((id) => id !== m.id)
                                    : prev.length < 5
                                      ? [...prev, m.id]
                                      : prev,
                                )
                              }
                              className={`w-full text-start px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between border cursor-pointer ${
                                chosen
                                  ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
                                  : 'bg-slate-950 border-white/5 text-slate-300'
                              }`}
                            >
                              <span className="truncate">{m.title}</span>
                              {chosen && <span className="font-mono font-bold">#{idx + 1}</span>}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="submit"
                        disabled={
                          submitting ||
                          routeMarkerIds.length < 3 ||
                          routeTitle.trim().length < 2
                        }
                        className="w-full min-h-[38px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-40"
                      >
                        {t.exploreRouteSaveBtn}
                      </button>
                    </form>
                  )}

                  {routes.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">
                      {t.exploreRouteEmpty}
                    </p>
                  ) : (
                    routes.map((rt) => (
                      <div
                        key={rt.id}
                        className="rounded-xl bg-slate-900/70 border border-white/10 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-white">{rt.title}</h4>
                            <p className="text-[11px] text-slate-400">{rt.description}</p>
                          </div>
                          {rt.sourceScope === 'local' && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRoute(rt)}
                              className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="space-y-1 pt-1 border-t border-white/5">
                          {rt.markerIds.map((mid, i) => {
                            const mk = communityAndHighlightMarkers.find((x) => x.id === mid);
                            if (!mk) return null;
                            return (
                              <button
                                key={mid}
                                type="button"
                                onClick={() => {
                                  flyToPinOrCoords({
                                    markerId: mk.id,
                                    x: mk.x,
                                    z: mk.z,
                                    openDetails: true,
                                  });
                                }}
                                className="w-full text-start text-[11px] text-slate-200 hover:text-amber-300 flex items-center gap-2 cursor-pointer"
                              >
                                <span className="font-mono font-bold text-amber-400 tabular-nums">
                                  0{i + 1}.
                                </span>
                                <span className="truncate">{mk.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {companionTab === 'explorers' && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-900 border border-white/10 p-3 text-xs text-slate-300">
                    {t.explorePointsRules}
                  </div>
                  {leaderboard.map((entry, idx) => (
                    <div
                      key={entry.authorKey}
                      className="rounded-xl bg-slate-900/65 border border-white/10 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-mono font-bold text-amber-400 tabular-nums">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {entry.authorName}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {entry.verifiedCount} {t.hubVerifiedUnit} · {entry.markersCount}{' '}
                            {t.explorePinsLabel}
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                        {entry.points} {t.explorePointsUnit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile & Desktop Map Filters Bottom Sheet */}
      <MapFiltersBottomSheet
        isOpen={filtersSheetOpen}
        onClose={() => setFiltersSheetOpen(false)}
        lang={lang}
        activeStyle={effectiveAtlasTheme}
        styleOptions={visibleStyleOptions.map((o) => ({
          id: o.id,
          labelAr: o.ar,
          labelEn: o.en,
        }))}
        onSelectStyle={(styleId) => handleSelectAtlasTheme(styleId as Gta6MapStyleMode)}
        districts={(dataset?.districts || []).map((d) => d.name)}
        activeDistrict={activeDistrict}
        onSelectDistrict={handleSelectDistrictFilter}
        districtSelectTestId="gta6-district-select"
        groups={GROUP_ORDER.map((gid) => ({
          id: gid,
          labelAr: GROUP_LABELS[gid].ar,
          labelEn: GROUP_LABELS[gid].en,
          count: gid === 'secrets' ? dataset?.secretsCount : undefined,
        }))}
        activeGroup={activeGroup}
        onSelectGroup={(gid) => {
          setActiveGroup(gid as OpenGta6GroupId);
          setActiveKind(null);
          setCommunityOnly(false);
        }}
        hideFound={hideFound}
        onToggleHideFound={handleToggleHideFound}
        onResetAll={() => {
          setActiveGroup('all');
          setActiveKind(null);
          setActiveDistrict(null);
          setCommunityOnly(false);
          setMapFilterQuery('');
          if (hideFound) handleToggleHideFound();
        }}
        resultCount={visiblePinCount}
      />
    </div>
  );
};
