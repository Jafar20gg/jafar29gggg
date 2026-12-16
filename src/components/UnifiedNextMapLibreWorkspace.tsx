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
  Plus,
  RefreshCw,
  RotateCcw,
  Route as RouteIcon,
  Ruler,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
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
  deleteOwnCommunityMarker,
  subscribeToExplorationRoutes,
  subscribeToMapMarkers,
} from '../services/communityMarkersService';
import {
  loadUnifiedNextConfigSafely,
  loadUnifiedNextMarkersSafely,
  UnifiedNextGameConfig,
} from '../services/dataProfileService';
import {
  getMarkerVerificationStatus,
  loadScopedJson,
  saveScopedJson,
  shouldAutoDeleteMarker,
} from '../services/gameIsolation';
import {
  DEFAULT_EXPLORE_QUICK_UI,
  getThemeCssVariables,
  resolveGameTheme,
} from '../services/gameThemeService';
import { detectWebGL2Support } from '../services/gta6MapLibreService';
import {
  getDefaultSameGameMapAsset,
  sanitizeVisitorMapTitle,
  validateMarkerImageUrl,
} from '../services/mapImageService';
import {
  buildLocationShareUrl,
  isSpotBookmarked,
  readUrlSessionParams,
  recordRecentSpot,
  saveMapViewportSnapshot,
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
  resolveRelativeAssetUrl,
  toggleVisitorVote,
} from '../services/staticDataService';
import {
  applySafe3DAndTerrain,
  buildUnifiedGameMapStyleSpec,
  buildUnifiedMarkersGeoJson,
  gameRectCoordsToLngLat,
  getUnifiedLightSpec,
  getWorldMaxBounds,
  lngLatToGameRectCoords,
  loadUnifiedMapStyleMode,
  pickNextStyleImageUrl,
  saveUnifiedMapStyleMode,
  UNIFIED_3_STYLE_OPTIONS,
  UnifiedMapStyleMode,
} from '../services/unifiedMapLibreEngine';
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

function pickMarkerLoc(
  loc: Partial<Record<PlatformLocale | 'ru', string>> | undefined,
  lang: PlatformLocale,
  fallback: string,
): string {
  return loc?.[lang]?.trim() || loc?.en?.trim() || loc?.ar?.trim() || fallback;
}

interface UnifiedNextMapLibreWorkspaceProps {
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
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onBack?: () => void;
  onOpenGameHub?: () => void;
  onOpenCommandSearch?: () => void;
  onViewportChange?: (viewport: {
    centerX: number;
    centerZ: number;
    zoom: number;
  }) => void;
  onFallbackToStable?: () => void;
}

type CompanionTab = 'markers' | 'routes' | 'explorers';

function getGameAwareCategoryLabel(cat: string, lang: PlatformLocale, gameId: string): string {
  if (cat === 'rare_vehicle' && gameId === 'rdr2') {
    return lang === 'ar' ? 'خيول نادرة' : 'Rare Horses';
  }
  if (cat === 'rare_vehicle' && (gameId === 'witcher3' || gameId === 'skyrim' || gameId === 'elden_ring' || gameId === 'zelda_totk')) {
    return lang === 'ar' ? 'دواب وعتاد نادر' : 'Rare Mounts & Gear';
  }
  return getCategoryLabel(cat, lang);
}

export const UnifiedNextMapLibreWorkspace: React.FC<UnifiedNextMapLibreWorkspaceProps> = ({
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
  onFallbackToStable,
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

  const coordWidth = Math.max(100, Number(mapConfig.coordWidth) || 8000);
  const coordHeight = Math.max(100, Number(mapConfig.coordHeight) || 6000);
  const fallbackAssetUrl = useMemo(
    () =>
      resolveRelativeAssetUrl(
        mapConfig.imageUrl ||
          mapConfig.fallbackMapUrl ||
          getDefaultSameGameMapAsset(mapConfig.gameId, mapConfig.mapId, activeGame?.genre),
      ),
    [mapConfig.imageUrl, mapConfig.fallbackMapUrl, mapConfig.gameId, mapConfig.mapId, activeGame?.genre],
  );

  // Refs for MapLibre lifecycle & seamless style switches
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const clusterMarkersRef = useRef<Marker[]>([]);
  const clusterSyncRafRef = useRef<number | null>(null);
  const pendingFocusRef = useRef<ExploreFocusRequest | null>(focusRequest || null);
  const lastHandledFocusSeqRef = useRef<number | null>(null);
  const layerPickerRef = useRef<HTMLDivElement | null>(null);
  const appliedStyleModeRef = useRef<UnifiedMapStyleMode | null>(null);
  const savedCameraRef = useRef<{
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  } | null>(null);
  const styleSwapInProgressRef = useRef<boolean>(false);

  // Next unified config + GeoJSON markers state
  const [nextConfig, setNextConfig] = useState<UnifiedNextGameConfig | null>(null);
  const [nextMarkers, setNextMarkers] = useState<CommunityMarkerRecord[]>([]);
  const [configReady, setConfigReady] = useState<boolean>(false);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);
  const [rasterFallbackUsed, setRasterFallbackUsed] = useState<boolean>(false);

  const [webgl2Supported, setWebgl2Supported] = useState<boolean>(() =>
    detectWebGL2Support(),
  );
  const [webglRuntimeFailed, setWebglRuntimeFailed] = useState<boolean>(false);
  const isWebglFallback = !webgl2Supported || webglRuntimeFailed;

  // 3 Unified Map Styles + Safe 3D
  const [atlasTheme, setAtlasTheme] = useState<UnifiedMapStyleMode>(() => {
    const saved = loadUnifiedMapStyleMode();
    if (typeof window !== 'undefined' && !window.localStorage.getItem('atlas_unified_map_style_v1')) {
      return loadVisitorDefaultMapStyle();
    }
    return saved;
  });
  const [is3DMode, setIs3DMode] = useState<boolean>(false);
  const [layerPickerOpen, setLayerPickerOpen] = useState<boolean>(false);
  const [filtersSheetOpen, setFiltersSheetOpen] = useState<boolean>(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState<boolean>(false);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [mapFilterQuery, setMapFilterQuery] = useState<string>('');
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarkNonce, setBookmarkNonce] = useState<number>(0);

  // Found progress scoped per game + map
  const [foundIds, setFoundIds] = useState<string[]>(() =>
    loadScopedJson<string[]>(mapConfig.gameId, `found_${mapConfig.mapId}`, 'ids', []),
  );
  const [hideFound, setHideFound] = useState<boolean>(() =>
    loadScopedJson<boolean>(mapConfig.gameId, `found_${mapConfig.mapId}`, 'hide', false),
  );
  const foundIdSet = useMemo(() => new Set(foundIds), [foundIds]);

  // Companion Drawer & Community Markers/Routes
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [companionTab, setCompanionTab] = useState<CompanionTab>('markers');
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState<boolean>(false);
  const [isMyMarkersOnly, setIsMyMarkersOnly] = useState<boolean>(false);
  const [isRulerActive, setIsRulerActive] = useState<boolean>(false);
  const [rulerPinIds, setRulerPinIds] = useState<string[]>([]);
  const [pickPinMode, setPickPinMode] = useState<boolean>(false);
  const [draftCoords, setDraftCoords] = useState<{ x: number; z: number }>(() => ({
    x: Math.round(coordWidth / 2),
    z: Math.round(coordHeight / 2),
  }));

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

  // Form states for creating community pin / route / tip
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

  const myUid = user?.uid || getOrCreateVisitorUid();

  // Load `next/<gameId>/config.json` and `markers.geojson` with Silent Safe Fallback to `stable`
  useEffect(() => {
    let cancelled = false;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    setConfigReady(false);

    void Promise.all([
      loadUnifiedNextConfigSafely(mapConfig.gameId, ctrl?.signal),
      loadUnifiedNextMarkersSafely(mapConfig.gameId, mapConfig.mapId, ctrl?.signal),
    ]).then(([cfgRes, mkRes]) => {
      if (cancelled) return;
      if (!cfgRes.ok || !mkRes.ok) {
        // Silent Safe Fallback to `CommunityExploreMap` (stable)
        onFallbackToStable?.();
        return;
      }
      setNextConfig(cfgRes.config);
      setNextMarkers(mkRes.markers);
      setConfigReady(true);
    });

    return () => {
      cancelled = true;
      ctrl?.abort();
    };
  }, [mapConfig.gameId, mapConfig.mapId, onFallbackToStable]);

  // Load supplementary feeds & Firestore community layers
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
    setFoundIds(
      loadScopedJson<string[]>(mapConfig.gameId, `found_${mapConfig.mapId}`, 'ids', []),
    );
    setHideFound(
      loadScopedJson<boolean>(mapConfig.gameId, `found_${mapConfig.mapId}`, 'hide', false),
    );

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

  // Merge next GeoJSON markers + static feed markers (dedup by id) + cloud + visitor markers
  const combinedStaticMarkers = useMemo(() => {
    const map = new Map<string, CommunityMarkerRecord>();
    for (const m of nextMarkers) {
      map.set(m.id, m);
    }
    for (const s of staticMarkers) {
      if (!map.has(s.id)) {
        map.set(s.id, s);
      }
    }
    return Array.from(map.values());
  }, [nextMarkers, staticMarkers]);

  const allMarkers = useMemo(
    () =>
      mergeMapMarkers(
        combinedStaticMarkers,
        cloudMarkers,
        visitorMarkers,
        visitorVotes,
        hiddenStaticIds,
        pinnedOverrides,
      ),
    [
      combinedStaticMarkers,
      cloudMarkers,
      visitorMarkers,
      visitorVotes,
      hiddenStaticIds,
      pinnedOverrides,
    ],
  );

  useEffect(() => {
    onMarkersChange?.(allMarkers);
  }, [allMarkers, onMarkersChange]);

  const routes = useMemo(
    () => mergeExplorationRoutes(staticRoutes, cloudRoutes, visitorRoutes),
    [staticRoutes, cloudRoutes, visitorRoutes],
  );

  const leaderboard = useMemo(
    () => computeExplorerLeaderboard(allMarkers),
    [allMarkers],
  );

  const selectedMarker = useMemo(
    () => allMarkers.find((m) => m.id === selectedMarkerId) || null,
    [allMarkers, selectedMarkerId],
  );

  const filteredGeoJson = useMemo(
    () =>
      buildUnifiedMarkersGeoJson(allMarkers, coordWidth, coordHeight, {
        isAr,
        activeCategory,
        searchQuery: mapFilterQuery,
        hideFound,
        foundIds: foundIdSet,
        myMarkersOnly: isMyMarkersOnly,
        myUid,
      }),
    [
      allMarkers,
      coordWidth,
      coordHeight,
      isAr,
      activeCategory,
      mapFilterQuery,
      hideFound,
      foundIdSet,
      isMyMarkersOnly,
      myUid,
    ],
  );

  const visiblePinCount = filteredGeoJson.features.length;

  const visibleDrawerMarkers = useMemo(() => {
    const visibleIds = new Set(filteredGeoJson.features.map((f) => f.properties.id));
    return allMarkers.filter((m) => visibleIds.has(m.id));
  }, [allMarkers, filteredGeoJson.features]);

  const rulerPinPair = useMemo(() => {
    const a = allMarkers.find((m) => m.id === rulerPinIds[0]) || null;
    const b = allMarkers.find((m) => m.id === rulerPinIds[1]) || null;
    const distance = a && b ? Math.round(Math.hypot(b.x - a.x, b.z - a.z)) : null;
    return { a, b, distance };
  }, [allMarkers, rulerPinIds]);

  const handleToggleFound = useCallback(
    (id: string) => {
      setFoundIds((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
        saveScopedJson(mapConfig.gameId, `found_${mapConfig.mapId}`, 'ids', next);
        return next;
      });
    },
    [mapConfig.gameId, mapConfig.mapId],
  );

  const handleToggleHideFound = useCallback(() => {
    setHideFound((prev) => {
      const next = !prev;
      saveScopedJson(mapConfig.gameId, `found_${mapConfig.mapId}`, 'hide', next);
      return next;
    });
  }, [mapConfig.gameId, mapConfig.mapId]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds(Math.ceil(getMarkerCooldownRemainingMs() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Resolve style image & spec helper
  const buildStyleForCurrentMode = useCallback(
    (mode: UnifiedMapStyleMode, centerLngLat: [number, number], zoom: number): StyleSpecification => {
      const chosenImage = rasterFallbackUsed
        ? fallbackAssetUrl
        : pickNextStyleImageUrl(nextConfig?.styles, mode, fallbackAssetUrl) || fallbackAssetUrl;
      return buildUnifiedGameMapStyleSpec({
        mode,
        imageUrl: chosenImage,
        coordWidth,
        coordHeight,
        centerLngLat,
        zoom,
        accentColor: effectiveTheme.accent,
      });
    },
    [nextConfig?.styles, fallbackAssetUrl, rasterFallbackUsed, coordWidth, coordHeight, effectiveTheme.accent],
  );

  // Cluster count DOM badges (zero external glyph PBF dependencies)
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
        el.title = isAr ? `${count} موقعاً في هذه المجموعة` : `${count} spots in cluster`;
        el.onclick = (ev) => {
          ev.stopPropagation();
          const src = map.getSource('locations') as GeoJSONSource | undefined;
          if (!src || typeof src.getClusterExpansionZoom !== 'function') return;
          void src.getClusterExpansionZoom(clusterId).then((nextZoom: number) => {
            map.easeTo({
              center: geom.coordinates as [number, number],
              zoom: Math.max(map.getZoom() + 1.15, Math.min(8.5, nextZoom + 0.35)),
              duration: 360,
            });
          });
        };

        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat(geom.coordinates)
          .addTo(map);
        clusterMarkersRef.current.push(marker);
      }
    } catch {
      // ignore style swap transient errors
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

  const filteredGeoJsonRef = useRef(filteredGeoJson);
  filteredGeoJsonRef.current = filteredGeoJson;
  const selectedMarkerIdRef = useRef(selectedMarkerId);
  selectedMarkerIdRef.current = selectedMarkerId;
  const atlasThemeRef = useRef(atlasTheme);
  atlasThemeRef.current = atlasTheme;

  const hydrateStyleSourcesAndLayers = useCallback(
    (map: MapLibreMap) => {
      try {
        (map.getSource('locations') as GeoJSONSource | undefined)?.setData(
          filteredGeoJsonRef.current,
        );
        if (map.getLayer('locations-selected-ring')) {
          map.setFilter('locations-selected-ring', [
            '==',
            ['get', 'id'],
            selectedMarkerIdRef.current || '__none__',
          ]);
        }
      } catch {
        // ignore source hydration race
      }

      const mode = appliedStyleModeRef.current || atlasThemeRef.current;
      try {
        map.setLight(getUnifiedLightSpec(mode));
      } catch {
        // ignore light setup race
      }

      const wants3D = map.getPitch() >= 15 || mode === 'satellite';
      applySafe3DAndTerrain(map, {
        enable3D: wants3D,
        enableTerrain: wants3D && Boolean(nextConfig?.hasDemElevation),
        demSourceId: 'terrain-dem',
        buildingsLayerId: 'buildings-3d',
        lightMode: mode,
      });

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
    [scheduleClusterSync, nextConfig?.hasDemElevation],
  );

  // Close Layers popover on outside click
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

  // Initialize MapLibre Instance once next config & container are ready
  useEffect(() => {
    if (!configReady || !mapContainerRef.current || mapInstanceRef.current || isWebglFallback) {
      return;
    }

    if (!detectWebGL2Support()) {
      setWebgl2Supported(false);
      return;
    }

    const urlParams = readUrlSessionParams();
    const defaultX = nextConfig?.center?.[0] ?? coordWidth / 2;
    const defaultZ = nextConfig?.center?.[1] ?? coordHeight / 2;
    const initialX =
      urlParams.gameId === mapConfig.gameId && urlParams.x !== undefined
        ? Math.max(0, Math.min(coordWidth, urlParams.x))
        : defaultX;
    const initialZ =
      urlParams.gameId === mapConfig.gameId && urlParams.z !== undefined
        ? Math.max(0, Math.min(coordHeight, urlParams.z))
        : defaultZ;
    const initialCenter = gameRectCoordsToLngLat(initialX, initialZ, coordWidth, coordHeight);
    const initialZoom = 2.9;
    const initialStyle = buildStyleForCurrentMode(atlasTheme, initialCenter, initialZoom);

    let map: MapLibreMap;
    try {
      if (typeof window !== 'undefined' && typeof maplibreWorkerUrl === 'string' && maplibreWorkerUrl) {
        setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
      }
      map = new MapLibreMap({
        container: mapContainerRef.current,
        style: initialStyle,
        center: initialCenter,
        zoom: initialZoom,
        pitch: 0,
        bearing: 0,
        minZoom: 1.6,
        maxZoom: 9.5,
        maxPitch: 68,
        maxBounds: getWorldMaxBounds(coordWidth, coordHeight),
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
        onFallbackToStable?.();
      }
      return;
    }

    appliedStyleModeRef.current = atlasTheme;
    mapInstanceRef.current = map;

    map.on('error', (ev) => {
      const msg = ev?.error instanceof Error ? ev.error.message : String(ev?.error || '');
      if (/webgl|context|shader|program|failed to initialize/i.test(msg)) {
        setWebglRuntimeFailed(true);
      } else if (/image|source|world-raster/i.test(msg)) {
        setRasterFallbackUsed(true);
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
        map.easeTo({
          center: geom.coordinates!,
          zoom: Math.max(map.getZoom() + 1.15, Math.min(8.5, nextZoom + 0.35)),
          duration: 360,
        });
      });
    });

    const handlePinClick = (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const pinId = feature?.properties?.id ? String(feature.properties.id) : '';
      if (!pinId) return;
      setSelectedMarkerId(pinId);
      setPickPinMode(false);
    };

    map.on('click', 'locations-unclustered', handlePinClick);
    map.on('click', 'locations-unclustered-glow', handlePinClick);

    const setPointer = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const clearPointer = () => {
      map.getCanvas().style.cursor = '';
    };
    map.on('mouseenter', 'locations-clusters', setPointer);
    map.on('mouseleave', 'locations-clusters', clearPointer);
    map.on('mouseenter', 'locations-unclustered', setPointer);
    map.on('mouseleave', 'locations-unclustered', clearPointer);

    map.on('moveend', () => {
      const center = map.getCenter();
      const rect = lngLatToGameRectCoords(center.lng, center.lat, coordWidth, coordHeight);
      const zoom = Number(map.getZoom().toFixed(2));
      setIs3DMode(map.getPitch() >= 15);
      saveMapViewportSnapshot(mapConfig.gameId, mapConfig.mapId, {
        centerX: rect.x,
        centerZ: rect.z,
        zoom,
      });
      onViewportChange?.({
        centerX: rect.x,
        centerZ: rect.z,
        zoom,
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
  }, [configReady, isWebglFallback, mapConfig.gameId, mapConfig.mapId, coordWidth, coordHeight]);

  // Pick-on-Map handler for dropping community markers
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
      const rect = lngLatToGameRectCoords(e.lngLat.lng, e.lngLat.lat, coordWidth, coordHeight);
      setDraftCoords({ x: rect.x, z: rect.z });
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
  }, [pickPinMode, mapLoaded, coordWidth, coordHeight]);

  // Sync filtered locations GeoJSON into MapLibre + refresh cluster badges
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;
    try {
      const src = map.getSource('locations') as GeoJSONSource | undefined;
      if (src) {
        src.setData(filteredGeoJson);
      }
      const timer = setTimeout(() => {
        scheduleClusterSync();
      }, 45);
      return () => clearTimeout(timer);
    } catch {
      return undefined;
    }
  }, [filteredGeoJson, mapLoaded, scheduleClusterSync]);

  // Sync cluster badges on pan/zoom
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

  // Switch Map Style via map.setStyle() preserving camera & filters cleanly
  const handleSelectAtlasTheme = useCallback((nextMode: UnifiedMapStyleMode) => {
    setAtlasTheme(nextMode);
    saveUnifiedMapStyleMode(nextMode);
    setLayerPickerOpen(false);
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !configReady) return;
    if (appliedStyleModeRef.current === atlasTheme && !rasterFallbackUsed) return;
    if (!map.isStyleLoaded() && !mapLoaded) return;

    const center = map.getCenter();
    const zoom = map.getZoom();
    savedCameraRef.current = {
      center: [center.lng, center.lat],
      zoom,
      pitch: map.getPitch(),
      bearing: map.getBearing(),
    };
    appliedStyleModeRef.current = atlasTheme;
    styleSwapInProgressRef.current = true;
    const nextStyle = buildStyleForCurrentMode(atlasTheme, [center.lng, center.lat], zoom);
    try {
      map.setStyle(nextStyle, { diff: false });
    } catch {
      styleSwapInProgressRef.current = false;
    }
  }, [atlasTheme, configReady, mapLoaded, rasterFallbackUsed, buildStyleForCurrentMode]);

  // Sync selected marker highlight ring
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded || !map.getLayer('locations-selected-ring')) return;
    try {
      map.setFilter('locations-selected-ring', [
        '==',
        ['get', 'id'],
        selectedMarker?.id || '__none__',
      ]);
    } catch {
      // ignore
    }
  }, [selectedMarker, mapLoaded]);

  // Smooth flyTo helper for pin or coordinates
  const flyToPinOrCoords = useCallback(
    (target: { markerId?: string; x: number; z: number; openDetails?: boolean }) => {
      const map = mapInstanceRef.current;
      if (!isWebglFallback && (!map || !mapLoaded)) return false;

      const matched = target.markerId
        ? allMarkers.find((m) => m.id === target.markerId) || null
        : allMarkers.find(
            (m) => Math.hypot(m.x - target.x, m.z - target.z) <= Math.max(coordWidth, coordHeight) * 0.01,
          ) || null;

      if (matched) {
        if (activeCategory !== 'all' && matched.category !== activeCategory) {
          setActiveCategory('all');
        }
        if (hideFound && foundIdSet.has(matched.id)) {
          setHideFound(false);
          saveScopedJson(mapConfig.gameId, `found_${mapConfig.mapId}`, 'hide', false);
        }
        if (isMyMarkersOnly && matched.authorUid !== myUid) {
          setIsMyMarkersOnly(false);
        }
        if (mapFilterQuery.trim()) {
          setMapFilterQuery('');
        }
      }

      if (map && mapLoaded && !isWebglFallback) {
        const destX = matched ? matched.x : target.x;
        const destZ = matched ? matched.z : target.z;
        const center = gameRectCoordsToLngLat(destX, destZ, coordWidth, coordHeight);
        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const targetZoom = Math.max(map.getZoom(), 5.4);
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
        setSelectedMarkerId(matched.id);
        recordRecentSpot({
          gameId: mapConfig.gameId,
          gameName: activeGame?.name || mapConfig.gameId,
          gameNameAr: activeGame?.nameAr || mapConfig.gameId,
          mapId: mapConfig.mapId,
          markerId: matched.id,
          title: pickMarkerLoc(matched.localizedTitle, lang, matched.title),
          category: matched.category,
          x: matched.x,
          z: matched.z,
          accentColor: effectiveTheme.accent,
        });
      }
      return true;
    },
    [
      isWebglFallback,
      mapLoaded,
      allMarkers,
      coordWidth,
      coordHeight,
      activeCategory,
      hideFound,
      foundIdSet,
      mapConfig.gameId,
      mapConfig.mapId,
      isMyMarkersOnly,
      myUid,
      mapFilterQuery,
      activeGame?.name,
      activeGame?.nameAr,
      lang,
      effectiveTheme.accent,
    ],
  );

  // Execute search/jump focusRequest once map is ready
  useEffect(() => {
    if (focusRequest && focusRequest.seq !== lastHandledFocusSeqRef.current) {
      pendingFocusRef.current = focusRequest;
    }
  }, [focusRequest]);

  useEffect(() => {
    const req = pendingFocusRef.current;
    if (!req || req.seq === lastHandledFocusSeqRef.current) return;
    if ((!mapLoaded && !isWebglFallback) || allMarkers.length === 0) return;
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
  }, [focusRequest?.seq, mapLoaded, isWebglFallback, allMarkers.length, flyToPinOrCoords]);

  const toggle3DPerspective = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const entering3D = map.getPitch() < 15;
    const currentBearing = map.getBearing();
    const targetPitch = entering3D ? 55 : 0;
    const targetBearing = entering3D
      ? Math.abs(currentBearing) > 3
        ? currentBearing
        : -16
      : 0;
    const targetZoom = entering3D ? Math.max(map.getZoom(), 3.6) : map.getZoom();

    applySafe3DAndTerrain(map, {
      enable3D: entering3D,
      enableTerrain: entering3D && Boolean(nextConfig?.hasDemElevation),
      demSourceId: 'terrain-dem',
      buildingsLayerId: 'buildings-3d',
      lightMode: atlasTheme,
    });

    setIs3DMode(entering3D);
    map.easeTo({
      pitch: targetPitch,
      bearing: targetBearing,
      zoom: targetZoom,
      duration: 500,
      essential: true,
    });
  }, [atlasTheme, nextConfig?.hasDemElevation]);

  const handleResetView = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    setIs3DMode(false);
    const defaultX = nextConfig?.center?.[0] ?? coordWidth / 2;
    const defaultZ = nextConfig?.center?.[1] ?? coordHeight / 2;
    map.flyTo({
      center: gameRectCoordsToLngLat(defaultX, defaultZ, coordWidth, coordHeight),
      zoom: 2.9,
      pitch: 0,
      bearing: 0,
      speed: 1.4,
      essential: true,
    });
  }, [nextConfig?.center, coordWidth, coordHeight]);

  const handleCopyLocationLink = useCallback(
    (m: { id: string; x: number; z: number }) => {
      const shareUrl = buildLocationShareUrl({
        gameId: mapConfig.gameId,
        mapId: mapConfig.mapId,
        x: m.x,
        z: m.z,
        markerId: m.id,
        lang,
      });
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(shareUrl).catch(() => {});
      }
      setCopiedId(m.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === m.id ? null : prev));
      }, 2200);
    },
    [mapConfig.gameId, mapConfig.mapId, lang],
  );

  const handleSubmitMarker = async (e: React.FormEvent) => {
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
      allMarkers,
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
      setSelectedMarkerId(createdId);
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
          setSelectedMarkerId(null);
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
            setSelectedMarkerId(null);
          }
        }
      }
    } finally {
      setVotingBusy(false);
    }
  };

  const handleDeleteOwnMarker = async (marker: CommunityMarkerRecord) => {
    if (marker.sourceScope === 'cloud' && isFirestoreCloudEnabled() && user) {
      await deleteOwnCommunityMarker(marker.id);
    } else if (marker.sourceScope === 'local') {
      deleteVisitorMarker(mapConfig.gameId, mapConfig.mapId, marker.id);
      setVisitorMarkers(loadVisitorMarkers(mapConfig.gameId, mapConfig.mapId));
    }
    if (selectedMarkerId === marker.id) setSelectedMarkerId(null);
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

  const localTips = selectedMarker
    ? loadVisitorTips(mapConfig.gameId, mapConfig.mapId, selectedMarker.id)
    : [];

  const isSelectedBookmarked = useMemo(
    () =>
      selectedMarker
        ? isSpotBookmarked(mapConfig.gameId, mapConfig.mapId, selectedMarker.id)
        : false,
    [selectedMarker, mapConfig.gameId, mapConfig.mapId, bookmarkNonce],
  );

  const selectedTitle = selectedMarker
    ? pickMarkerLoc(selectedMarker.localizedTitle, lang, selectedMarker.title)
    : '';
  const selectedDescription = selectedMarker
    ? pickMarkerLoc(selectedMarker.localizedDescription, lang, selectedMarker.description)
    : '';

  return (
    <div
      style={themeVars}
      data-testid="unified-next-maplibre-workspace"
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
        }}
        onQuickMapOnly={() => {
          onQuickMapOnly?.();
          setDrawerOpen(false);
          setIsRulerActive(false);
        }}
        onQuickRestoreDefault={() => {
          onQuickRestoreDefault?.();
          setIsMyMarkersOnly(false);
          setIsRulerActive(false);
          setRulerPinIds([]);
          setActiveCategory('all');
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
        isExploreFiltersOpen={drawerOpen && companionTab === 'markers'}
        onToggleExploreFilters={() => {
          if (drawerOpen && companionTab === 'markers') {
            setDrawerOpen(false);
          } else {
            setCompanionTab('markers');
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
            data-testid="unified-search-toggle"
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
              activeCategory !== 'all' || hideFound
                ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                : 'bg-white/[0.06] hover:bg-white/[0.12] text-white border-white/15'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>{copy.mapFiltersBtn}</span>
          </button>
        </div>
      </div>

      {/* Desktop Quick Filter Strip (hidden on mobile to preserve clean 100dvh canvas) */}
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

            {/* Quick 3-Style Cycle Button */}
            <button
              type="button"
              data-testid="unified-theme-toggle"
              onClick={() => {
                const nextMode: UnifiedMapStyleMode =
                  atlasTheme === 'night'
                    ? 'normal'
                    : atlasTheme === 'normal'
                      ? 'satellite'
                      : 'night';
                handleSelectAtlasTheme(nextMode);
              }}
              className="h-[32px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              {atlasTheme === 'night' ? (
                <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : atlasTheme === 'normal' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Mountain className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span>
                {isAr
                  ? UNIFIED_3_STYLE_OPTIONS.find((o) => o.id === atlasTheme)?.ar || 'ليلي تكتيكي'
                  : UNIFIED_3_STYLE_OPTIONS.find((o) => o.id === atlasTheme)?.en || 'Tactical Night'}
              </span>
            </button>

            {/* Category Filter Chips */}
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                activeCategory === 'all'
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-white/[0.04] hover:bg-white/10 text-slate-200 border-white/10'
              }`}
            >
              <span>{isAr ? 'الكل' : 'All'}</span>
              <span className="text-[10px] font-mono tabular-nums opacity-80">
                ({allMarkers.length})
              </span>
            </button>

            {COMMUNITY_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(active ? 'all' : cat.id)}
                  className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-white/[0.04] hover:bg-white/10 text-slate-200 border-white/10'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{getGameAwareCategoryLabel(cat.id, lang, activeGame.id)}</span>
                </button>
              );
            })}

            {/* Hide Discovered Locations */}
            <button
              type="button"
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

            {/* Companion Drawer Button */}
            <button
              type="button"
              onClick={() => {
                if (!drawerOpen) {
                  setCompanionTab('markers');
                  setDrawerOpen(true);
                } else {
                  setDrawerOpen(false);
                }
              }}
              style={
                drawerOpen
                  ? {
                      backgroundColor: effectiveTheme.accent,
                      color: '#090d14',
                      borderColor: effectiveTheme.accent,
                    }
                  : undefined
              }
              className={`h-[32px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                drawerOpen
                  ? ''
                  : 'bg-white/5 hover:bg-white/10 text-slate-100 border-white/10'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {t.exploreCommunityPinsBtn} ({allMarkers.length})
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Main MapLibre Viewport + Floating Layers / 3D + Native Details Card + Companion Drawer */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-[420px] h-full relative bg-[#06131f]">
          {/* MapLibre Canvas */}
          {!isWebglFallback && (
            <div
              ref={mapContainerRef}
              className="w-full h-full min-h-[420px]"
              aria-label={mapTitle}
            />
          )}

          {/* Arabic WebGL2 Fallback Card + Interactive Spot List */}
          {isWebglFallback && (
            <div
              data-testid="unified-webgl2-fallback"
              className="absolute inset-0 z-10 overflow-y-auto bg-[#06131f] p-3 sm:p-5 pb-20 space-y-4"
            >
              <div className="rounded-2xl bg-slate-900/95 border border-amber-400/35 p-4 sm:p-5 shadow-xl space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-2xl">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        {isAr
                          ? 'المتصفح الحالي لا يدعم WebGL2 لعرض الخريطة ثلاثية الأبعاد'
                          : 'WebGL2 is unavailable in this browser'}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold text-white">
                      {isAr
                        ? `مستعرض المواقع والأسرار التفاعلي — ${gameDisplayName}`
                        : `Interactive Spots Explorer — ${gameDisplayName}`}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {isAr
                        ? `يمكنك تصفّح جميع العلامات والأسرار الموثقة (${allMarkers.length}) مع البحث الفوري، الفلترة حسب الفئة، وتتبع المواقع المكتشفة ونسخ روابط الإحداثيات.`
                        : `Browse all ${allMarkers.length} verified markers below with instant search, category filtering, discovery tracking, and coordinate links.`}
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
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {visibleDrawerMarkers.map((m) => {
                  const isFound = foundIdSet.has(m.id);
                  const title = pickMarkerLoc(m.localizedTitle, lang, m.title);
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        selectedMarker?.id === m.id
                          ? 'bg-slate-900 border-amber-400/60'
                          : isFound
                            ? 'bg-emerald-950/25 border-emerald-500/30'
                            : 'bg-slate-900/75 border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedMarkerId(m.id)}
                          className="text-start min-w-0 flex-1 space-y-1 cursor-pointer"
                        >
                          <div className="text-[11px] font-semibold text-amber-300 truncate">
                            {getGameAwareCategoryLabel(m.category, lang, activeGame.id)}
                          </div>
                          <div className="text-xs sm:text-sm font-bold text-white line-clamp-2">
                            {title}
                          </div>
                        </button>
                        <span className="text-[11px] font-mono text-slate-300 tabular-nums shrink-0" dir="ltr">
                          {Math.round(m.x)}, {Math.round(m.z)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => handleToggleFound(m.id)}
                          className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                            isFound
                              ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                              : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isFound ? (isAr ? 'تم الاكتشاف ✓' : 'Found ✓') : isAr ? 'تم العثور عليه' : 'Mark Found'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyLocationLink(m)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{copiedId === m.id ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرابط' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Temporary Floating Search Filter Dropdown Over Map */}
          {searchDropdownOpen && (
            <div
              data-testid="unified-search-dropdown"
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
                    data-testid="unified-search-input"
                    value={mapFilterQuery}
                    onChange={(e) => setMapFilterQuery(e.target.value)}
                    placeholder={isAr ? 'ابحث باسم السر أو المنطقة...' : 'Search secret or spot...'}
                    className="w-full h-[36px] ps-8 pe-7 rounded-xl bg-slate-900 border border-white/15 focus:border-amber-400/60 text-xs text-white placeholder:text-slate-400 outline-none"
                  />
                  {mapFilterQuery && (
                    <button
                      type="button"
                      onClick={() => setMapFilterQuery('')}
                      aria-label={t.dismissLabel}
                      className="absolute end-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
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

          {/* Google Maps-Style Floating Layers Button (3 Unified Styles) + 3D Toggle */}
          {!isWebglFallback && (
            <div
              ref={layerPickerRef}
              className="absolute top-3 left-3 z-20 flex items-center gap-2"
            >
              <button
                type="button"
                data-testid="unified-layers-picker-btn"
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
                data-testid="unified-3d-toggle-btn"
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
                  data-testid="unified-layers-picker-popover"
                  className="absolute top-12 left-0 w-[292px] max-w-[calc(100vw-24px)] rounded-2xl bg-slate-950/96 backdrop-blur-xl border border-white/15 p-2.5 shadow-2xl space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-xs font-bold text-white">
                      {isAr ? 'نمط الخريطة الموحد' : 'Unified Map Style'}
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

                  <div className="grid grid-cols-3 gap-2">
                    {UNIFIED_3_STYLE_OPTIONS.map((opt) => {
                      const active = atlasTheme === opt.id;
                      const previewBg =
                        opt.id === 'normal'
                          ? 'bg-[#cbd5e1]'
                          : opt.id === 'satellite'
                            ? 'bg-[#082534]'
                            : 'bg-[#06131f]';
                      const landColor =
                        opt.id === 'normal'
                          ? '#f4f1ea'
                          : opt.id === 'satellite'
                            ? '#1d4627'
                            : '#0f1b2b';
                      const roadColor = opt.id === 'normal' ? '#f59e0b' : '#38bdf8';

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`unified-style-card-${opt.id}`}
                          onClick={() => handleSelectAtlasTheme(opt.id)}
                          className={`rounded-xl border p-1.5 text-center space-y-1.5 cursor-pointer transition-all ${
                            active
                              ? 'border-amber-400 ring-2 ring-amber-400/50 bg-amber-400/10'
                              : 'border-white/15 bg-slate-900/75 hover:border-white/35'
                          }`}
                        >
                          <div className={`relative h-12 w-full rounded-lg overflow-hidden border border-white/10 ${previewBg}`}>
                            <svg viewBox="0 0 80 50" className="w-full h-full" aria-hidden="true">
                              <path d="M8,46 Q20,16 46,14 L74,10 L74,46 Z" fill={landColor} />
                              {opt.id === 'satellite' && (
                                <g fill="#2e6f3d" opacity="0.88">
                                  <circle cx="24" cy="30" r="6" />
                                  <circle cx="44" cy="35" r="7" />
                                  <circle cx="64" cy="24" r="5" />
                                </g>
                              )}
                              <path
                                d="M18,44 L44,22 L72,20"
                                fill="none"
                                stroke={roadColor}
                                strokeWidth="2.4"
                                strokeLinecap="round"
                              />
                              <circle cx="44" cy="22" r="3" fill="#fbbf24" />
                            </svg>
                            {active && (
                              <span className="absolute top-1 end-1 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[10.5px] font-bold leading-tight truncate ${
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

          {/* Initial Loading Indicator */}
          {!isWebglFallback && !styleSwapInProgressRef.current && (!configReady || !mapLoaded) && (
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
          {!isWebglFallback && mapLoaded && !selectedMarker && (
            <div className="hidden md:flex items-center gap-1 absolute bottom-3 end-3 z-20 p-1 rounded-2xl bg-[#0B1018]/92 backdrop-blur-xl border border-white/15 shadow-2xl">
              {UNIFIED_3_STYLE_OPTIONS.map((opt) => {
                const active = atlasTheme === opt.id;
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

          {/* Source Attribution Badge */}
          <div
            data-testid="unified-next-attribution"
            className="pointer-events-auto absolute bottom-3 start-3 z-20 rounded-lg bg-[#0B1018]/90 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm shadow"
          >
            {nextConfig?.attribution || 'Atlas Games Explorer · Unified MapLibre Engine'}
          </div>

          {/* Luxury Glass Marker Details Card (Numbered 1,2,3 Steps + Fallback Cover) */}
          {selectedMarker && (
            <div
              data-testid="unified-pin-details-card"
              className="absolute bottom-3 end-3 z-30 w-[calc(100%-24px)] sm:w-[376px] max-h-[75%] overflow-y-auto rounded-2xl bg-[#0B1018]/96 backdrop-blur-xl border border-amber-400/40 p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                    <span>{getGameAwareCategoryLabel(selectedMarker.category, lang, activeGame.id)}</span>
                    <span className="opacity-50">·</span>
                    <span className="text-slate-300 truncate">{selectedMarker.authorName}</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">
                    {selectedTitle}
                  </h3>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      toggleBookmarkSpot({
                        gameId: mapConfig.gameId,
                        gameName: activeGame?.name || mapConfig.gameId,
                        gameNameAr: activeGame?.nameAr || mapConfig.gameId,
                        mapId: mapConfig.mapId,
                        markerId: selectedMarker.id,
                        title: selectedTitle,
                        category: selectedMarker.category,
                        x: selectedMarker.x,
                        z: selectedMarker.z,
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
                    onClick={() => setSelectedMarkerId(null)}
                    aria-label={t.dismissLabel}
                    className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedMarker.imageUrl ? (
                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#101826]">
                  <img
                    src={selectedMarker.imageUrl}
                    alt={selectedTitle}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover"
                  />
                </div>
              ) : (
                <div className="h-24 rounded-xl border border-white/10 bg-gradient-to-br from-amber-500/15 via-[#101826] to-emerald-500/10 flex items-center justify-between px-4">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-mono text-amber-300 uppercase">{gameDisplayName}</span>
                    <div className="text-xs font-bold text-slate-200 truncate max-w-[220px]">
                      {mapTitle}
                    </div>
                  </div>
                  <Compass className="w-7 h-7 text-amber-300/70" />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-[#101826] border border-white/10 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'المنطقة / الخريطة' : 'Region / Map'}
                  </div>
                  <div className="font-semibold text-slate-100 truncate">{mapTitle}</div>
                </div>
                <div className="rounded-xl bg-[#101826] border border-white/10 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'الإحداثيات' : 'Coordinates'}
                  </div>
                  <div className="font-mono font-bold text-amber-300 tabular-nums" dir="ltr">
                    {Math.round(selectedMarker.x)}, {Math.round(selectedMarker.z)}
                  </div>
                </div>
              </div>

              {selectedDescription && (
                <p className="text-xs text-slate-200 leading-relaxed">{selectedDescription}</p>
              )}

              {/* Numbered Access Steps (1, 2, 3) */}
              {(() => {
                const steps = splitPinSteps(selectedMarker.accessGuide, selectedDescription);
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleFound(selectedMarker.id)}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    foundIdSet.has(selectedMarker.id)
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {foundIdSet.has(selectedMarker.id)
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
                  onClick={() => handleCopyLocationLink(selectedMarker)}
                  className="min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {copiedId === selectedMarker.id ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'تم النسخ ✓' : 'Copied ✓'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'نسخ رابط الموقع بالإحداثيات' : 'Copy Location Link'}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Voting & Community Tips */}
              <div className="space-y-2 pt-1 border-t border-white/10">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={votingBusy}
                    onClick={() => void handleVote(selectedMarker, 'confirm')}
                    className="min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span className="tabular-nums">({selectedMarker.confirmCount})</span>
                  </button>
                  <button
                    type="button"
                    disabled={votingBusy}
                    onClick={() => void handleVote(selectedMarker, 'reject')}
                    className="min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span className="tabular-nums">({selectedMarker.rejectCount})</span>
                  </button>
                </div>

                {selectedMarker.authorUid === myUid &&
                  (selectedMarker.sourceScope === 'local' ||
                    selectedMarker.sourceScope === 'cloud') && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteOwnMarker(selectedMarker)}
                      className="w-full min-h-[34px] rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isAr ? 'حذف علامتي' : 'Delete My Marker'}</span>
                    </button>
                  )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!tipInput.trim()) return;
                    if (
                      selectedMarker.sourceScope === 'cloud' &&
                      isFirestoreCloudEnabled() &&
                      user
                    ) {
                      void createCloudMarkerTip(selectedMarker, tipInput.trim(), user);
                    } else {
                      addVisitorTip({
                        gameId: mapConfig.gameId,
                        mapId: mapConfig.mapId,
                        markerId: selectedMarker.id,
                        text: tipInput.trim(),
                        authorName: user?.displayName || (isAr ? 'مستكشف' : 'Explorer'),
                        authorUid: myUid,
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
            </div>
          )}
        </div>

        {/* Collapsible Community Companion Drawer */}
        {drawerOpen && (
          <aside className="absolute inset-y-0 end-0 w-full sm:w-[390px] bg-slate-950/96 backdrop-blur-xl border-s border-white/10 z-40 flex flex-col shadow-2xl">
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

              <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setCompanionTab('markers')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'markers' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">{t.exploreTabPins} ({visibleDrawerMarkers.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('routes')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'routes' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <RouteIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">{t.exploreTabRoutes} ({routes.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('explorers')}
                  className={`min-h-[36px] px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'explorers' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.exploreTabScores}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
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
                      onSubmit={(e) => void handleSubmitMarker(e)}
                      className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5"
                    >
                      <div className="text-[11px] font-mono tabular-nums text-amber-300 bg-slate-950 px-2.5 py-1.5 rounded-lg border border-white/10 flex items-center justify-between">
                        <span>{isAr ? 'إحداثيات العلامة:' : 'Marker Coords:'}</span>
                        <span dir="ltr">
                          {Math.round(draftCoords.x)}, {Math.round(draftCoords.z)}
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
                            {getGameAwareCategoryLabel(c.id, lang, activeGame.id)}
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
                        {rulerPinIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setRulerPinIds([])}
                            className="text-[11px] text-slate-300 underline cursor-pointer"
                          >
                            {t.qcRulerClear}
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300 font-mono tabular-nums">
                        {!rulerPinPair.a && t.qcRulerPromptFirst}
                        {rulerPinPair.a && !rulerPinPair.b && `${rulerPinPair.a.title} -> ${t.qcRulerPromptSecond}`}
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
                    {visibleDrawerMarkers.map((m) => {
                      const status = getMarkerVerificationStatus(m.confirmCount, m.rejectCount);
                      const rulerIdx = rulerPinIds.indexOf(m.id);
                      const label = pickMarkerLoc(m.localizedTitle, lang, m.title);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            if (isRulerActive) {
                              setRulerPinIds((prev) => {
                                if (prev.includes(m.id)) return prev.filter((id) => id !== m.id);
                                return prev.length >= 2 ? [prev[1], m.id] : [...prev, m.id];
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
                          className={`w-full text-start rounded-xl p-3 border transition-colors cursor-pointer space-y-1 ${
                            rulerIdx >= 0
                              ? 'bg-sky-500/15 border-sky-400/50'
                              : selectedMarkerId === m.id
                                ? 'bg-slate-900 border-amber-400/60'
                                : 'bg-slate-900/60 border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white truncate">{label}</span>
                            <span className="text-[10px] font-mono text-amber-300 tabular-nums shrink-0">
                              {Math.round(m.x)}, {Math.round(m.z)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                            <span className="truncate">
                              {getGameAwareCategoryLabel(m.category, lang, activeGame.id)} · {m.authorName}
                            </span>
                            <span className="text-emerald-300 tabular-nums shrink-0">
                              {status === 'verified' ? '✓' : ''} +{m.confirmCount}
                            </span>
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
                    onClick={() => setShowRouteForm((v) => !v)}
                    className="w-full min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{showRouteForm ? t.exploreCancelBtn : t.exploreRouteCreateBtn}</span>
                  </button>

                  {showRouteForm && (
                    <form
                      onSubmit={(e) => void handleCreateRoute(e)}
                      className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5"
                    >
                      <input
                        type="text"
                        required
                        value={routeTitle}
                        onChange={(e) => setRouteTitle(e.target.value)}
                        placeholder={t.exploreRouteTitlePlaceholder}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={routeDesc}
                        onChange={(e) => setRouteDesc(e.target.value)}
                        placeholder={t.exploreRouteDescPlaceholder}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                      />
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {allMarkers.slice(0, 40).map((m) => {
                          const selected = routeMarkerIds.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                setRouteMarkerIds((prev) =>
                                  selected
                                    ? prev.filter((id) => id !== m.id)
                                    : prev.length < 5
                                      ? [...prev, m.id]
                                      : prev,
                                )
                              }
                              className={`w-full text-start px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                selected ? 'bg-amber-400 text-slate-950' : 'bg-slate-950 text-slate-300'
                              }`}
                            >
                              {pickMarkerLoc(m.localizedTitle, lang, m.title)}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="submit"
                        disabled={submitting || routeMarkerIds.length < 3}
                        className="w-full min-h-[38px] rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
                      >
                        {t.exploreRouteSaveBtn} ({routeMarkerIds.length}/5)
                      </button>
                    </form>
                  )}

                  {routes.map((rt) => (
                    <div
                      key={rt.id}
                      className="rounded-xl bg-slate-900 border border-white/10 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-white">{rt.title}</div>
                        {rt.authorUid === myUid && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteRoute(rt)}
                            className="text-xs text-rose-300 cursor-pointer"
                          >
                            {isAr ? 'حذف' : 'Delete'}
                          </button>
                        )}
                      </div>
                      {rt.description && <p className="text-[11px] text-slate-400">{rt.description}</p>}
                    </div>
                  ))}
                </div>
              )}

              {companionTab === 'explorers' && (
                <div className="space-y-2">
                  {leaderboard.map((ex, idx) => (
                    <div
                      key={ex.authorKey}
                      className="rounded-xl bg-slate-900 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          #{idx + 1} · {ex.authorName}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {ex.markersCount} {t.exploreTabPins} · {ex.verifiedCount} ✓
                        </div>
                      </div>
                      <div className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                        {ex.points} {t.explorePointsUnit}
                      </div>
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
        activeStyle={atlasTheme}
        styleOptions={UNIFIED_3_STYLE_OPTIONS.map((o) => ({
          id: o.id,
          labelAr: o.ar,
          labelEn: o.en,
        }))}
        onSelectStyle={(styleId) => handleSelectAtlasTheme(styleId as UnifiedMapStyleMode)}
        districts={[]}
        activeDistrict={null}
        onSelectDistrict={() => {}}
        groups={[
          { id: 'all', labelAr: 'الكل', labelEn: 'All', count: allMarkers.length },
          ...COMMUNITY_CATEGORIES.map((c) => ({
            id: c.id,
            labelAr: c.labelAr,
            labelEn: c.labelEn,
          })),
        ]}
        activeGroup={activeCategory}
        onSelectGroup={(gid) => setActiveCategory(gid)}
        hideFound={hideFound}
        onToggleHideFound={handleToggleHideFound}
        onResetAll={() => {
          setActiveCategory('all');
          setMapFilterQuery('');
          if (hideFound) handleToggleHideFound();
        }}
        resultCount={visiblePinCount}
      />
    </div>
  );
};
