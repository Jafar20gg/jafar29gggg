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
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crosshair,
  Layers,
  List,
  Loader2,
  MapPin,
  Minus,
  Moon,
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
  buildLocationsGeoJson,
  gameCoordsToLngLat,
  getOpenGta6MaxBounds,
  Gta6VectorDataset,
  Gta6VectorPinFeatureProps,
  libreZoomToOpenGta6,
  lngLatToGameCoords,
  loadGta6VectorDataset,
  mergeGta6AndCommunityPins,
  OPEN_GTA6_DEFAULT_LIBRE_ZOOM,
  OPEN_GTA6_INITIAL_VIEW,
  OpenGta6GroupId,
  openGta6ZoomToLibre,
} from '../services/gta6MapLibreService';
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
  onViewportChange?: (viewport: {
    centerX: number;
    centerZ: number;
    zoom: number;
  }) => void;
}

type CompanionTab = 'markers' | 'routes' | 'explorers';
type AtlasThemeMode = 'night' | 'day';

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

function getSafeCssStyleSpecPaintProps(
  styleObj: Record<string, unknown>,
  layerId: string,
): Record<string, unknown> | null {
  const layers = Array.isArray(styleObj?.layers)
    ? (styleObj.layers as Array<{ id?: string; paint?: Record<string, unknown> }>)
    : [];
  const layer = layers.find((l) => l?.id === layerId);
  return layer?.paint || null;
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
  onViewportChange,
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
  const mapTitle = sanitizeVisitorMapTitle(
    pickLocalizedText({ en: mapConfig.name, ar: mapConfig.nameAr }, lang, mapConfig.name),
    gameDisplayName,
  );

  // MapLibre Atlas State
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const districtMarkersRef = useRef<Marker[]>([]);
  const routeMarkersRef = useRef<Marker[]>([]);
  const clusterMarkersRef = useRef<Marker[]>([]);
  const pendingFocusRef = useRef<ExploreFocusRequest | null>(focusRequest || null);
  const lastHandledFocusSeqRef = useRef<number | null>(null);

  const [dataset, setDataset] = useState<Gta6VectorDataset | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);

  // Confirmed User Defaults: Night mode + Districts visible
  const [atlasTheme, setAtlasTheme] = useState<AtlasThemeMode>('night');
  const [showDistricts, setShowDistricts] = useState<boolean>(true);
  const [activeGroup, setActiveGroup] = useState<OpenGta6GroupId>('all');
  const [activeKind, setActiveKind] = useState<string | null>(null);
  const [communityOnly, setCommunityOnly] = useState<boolean>(false);
  const [mapFilterQuery, setMapFilterQuery] = useState<string>('');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);
  const [brokenImgByPinId, setBrokenImgByPinId] = useState<Record<string, boolean>>({});
  const [bookmarkNonce, setBookmarkNonce] = useState<number>(0);

  // Add Pin Pick-on-Map Mode
  const [pickPinMode, setPickPinMode] = useState<boolean>(false);
  const [draftCoords, setDraftCoords] = useState<{ x: number; z: number }>(() => ({
    x: OPEN_GTA6_INITIAL_VIEW.x,
    z: OPEN_GTA6_INITIAL_VIEW.y,
  }));

  // Companion Drawer & Community State
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [companionTab, setCompanionTab] = useState<CompanionTab>('markers');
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
    });
  }, [dataset, customCommunityMarkers]);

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
        communityOnly: communityOnly || isMyMarkersOnly,
        searchQuery: mapFilterQuery,
      }),
    [mergedPins, activeGroup, activeKind, communityOnly, isMyMarkersOnly, mapFilterQuery],
  );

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
        if (seenClusterIds.size > 90) break;

        const geom = f.geometry as { type?: string; coordinates?: [number, number] };
        if (geom?.type !== 'Point' || !Array.isArray(geom.coordinates)) continue;

        const el = document.createElement('button');
        el.type = 'button';
        el.className =
          'text-[11px] font-mono font-extrabold text-white select-none cursor-pointer pointer-events-auto bg-transparent border-0 p-0 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]';
        el.textContent = String(count);
        el.title = isAr ? `${count} موقعاً في هذه المجموعة` : `${count} locations in cluster`;
        el.onclick = (ev) => {
          ev.stopPropagation();
          const src = map.getSource('locations') as GeoJSONSource | undefined;
          if (!src || typeof src.getClusterExpansionZoom !== 'function') return;
          void src.getClusterExpansionZoom(clusterId).then((nextZoom: number) => {
            map.easeTo({
              center: geom.coordinates as [number, number],
              zoom: Math.min(10.5, nextZoom + 0.3),
              duration: 420,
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

  // Initialize MapLibre Instance once dataset + container are ready
  useEffect(() => {
    if (!dataset || !mapContainerRef.current || mapInstanceRef.current) return;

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

    let map: MapLibreMap;
    try {
      if (typeof window !== 'undefined' && typeof maplibreWorkerUrl === 'string' && maplibreWorkerUrl) {
        setWorkerUrl(new URL(maplibreWorkerUrl, window.location.href).href);
      }
      map = new MapLibreMap({
        container: mapContainerRef.current,
        style: dataset.styleNight as unknown as StyleSpecification,
        center: gameCoordsToLngLat(initialX, initialY),
        zoom: initialZoom,
        minZoom: 2.2,
        maxZoom: 11,
        maxBounds: getOpenGta6MaxBounds(),
        renderWorldCopies: false,
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: false,
      });
    } catch (err) {
      setDatasetError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تهيئة محرك MapLibre GL.'
            : 'Unable to initialize MapLibre GL.',
      );
      return;
    }

    mapInstanceRef.current = map;

    map.on('load', () => {
      try {
        (map.getSource('land') as GeoJSONSource | undefined)?.setData(
          dataset.landGeoJson,
        );
        (map.getSource('surface') as GeoJSONSource | undefined)?.setData(
          dataset.surfaceGeoJson,
        );
        (map.getSource('rails') as GeoJSONSource | undefined)?.setData(
          dataset.railsGeoJson,
        );
        (map.getSource('roads') as GeoJSONSource | undefined)?.setData(
          dataset.roadsGeoJson,
        );
        (map.getSource('districts') as GeoJSONSource | undefined)?.setData(
          dataset.districtsGeoJson,
        );
      } catch {
        // ignore source hydration race
      }
      setMapLoaded(true);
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
          zoom: Math.min(10.5, nextZoom + 0.3),
          duration: 420,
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
      onViewportChange?.({
        centerX: gameCoords.x,
        centerZ: gameCoords.y,
        zoom: openZoom,
      });
    });

    return () => {
      clusterMarkersRef.current.forEach((m) => m.remove());
      clusterMarkersRef.current = [];
      districtMarkersRef.current.forEach((m) => m.remove());
      districtMarkersRef.current = [];
      routeMarkersRef.current.forEach((m) => m.remove());
      routeMarkersRef.current = [];
      setMapLoaded(false);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [dataset]);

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
        syncClusterCountMarkers();
      }, 60);
      return () => clearTimeout(timer);
    } catch {
      return undefined;
    }
  }, [filteredLocationsGeoJson, mapLoaded, syncClusterCountMarkers]);

  // Keep cluster count badges updated on pan/zoom
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded) return;
    const onMoveOrZoom = () => syncClusterCountMarkers();
    map.on('moveend', onMoveOrZoom);
    map.on('zoomend', onMoveOrZoom);
    map.on('sourcedata', onMoveOrZoom);
    return () => {
      map.off('moveend', onMoveOrZoom);
      map.off('zoomend', onMoveOrZoom);
      map.off('sourcedata', onMoveOrZoom);
    };
  }, [mapLoaded, syncClusterCountMarkers]);

  // Apply Night / Day Theme without resetting GeoJSON sources or camera
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded || !dataset) return;
    const targetStyle = atlasTheme === 'night' ? dataset.styleNight : dataset.styleDay;
    const layers = Array.isArray(targetStyle.layers)
      ? (targetStyle.layers as Array<{
          id?: string;
          paint?: Record<string, unknown>;
        }>)
      : [];

    for (const layerSpec of layers) {
      if (!layerSpec?.id || !layerSpec.paint) continue;
      if (!map.getLayer(layerSpec.id)) continue;
      for (const [propKey, propVal] of Object.entries(layerSpec.paint)) {
        try {
          map.setPaintProperty(
            layerSpec.id,
            propKey as Parameters<MapLibreMap['setPaintProperty']>[1],
            propVal as Parameters<MapLibreMap['setPaintProperty']>[2],
          );
        } catch {
          // ignore unsupported paint transition
        }
      }
    }

    // Re-assert selected ring visibility if a pin is selected
    const ringPaint = getSafeCssStyleSpecPaintProps(targetStyle, 'locations-selected-ring');
    if (ringPaint && map.getLayer('locations-selected-ring')) {
      try {
        const strokeColor =
          typeof ringPaint['circle-stroke-color'] === 'string'
            ? ringPaint['circle-stroke-color']
            : atlasTheme === 'night'
              ? '#ffffff'
              : '#0f172a';
        map.setPaintProperty(
          'locations-selected-ring',
          'circle-stroke-color',
          strokeColor,
        );
      } catch {
        // ignore
      }
    }
  }, [atlasTheme, mapLoaded, dataset]);

  // Toggle Districts Boundaries + District Labels & Route Shields
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLoaded || !dataset) return;

    const visibility = showDistricts ? 'visible' : 'none';
    for (const layerId of ['district-fill', 'district-line']) {
      if (map.getLayer(layerId)) {
        try {
          map.setLayoutProperty(layerId, 'visibility', visibility);
        } catch {
          // ignore
        }
      }
    }

    districtMarkersRef.current.forEach((m) => m.remove());
    districtMarkersRef.current = [];
    if (showDistricts) {
      for (const d of dataset.districts) {
        const el = document.createElement('div');
        el.className =
          atlasTheme === 'night'
            ? 'pointer-events-none select-none text-[11px] font-bold tracking-wider uppercase text-amber-200/85 bg-slate-950/60 px-2 py-0.5 rounded border border-amber-400/25 shadow-sm whitespace-nowrap'
            : 'pointer-events-none select-none text-[11px] font-bold tracking-wider uppercase text-slate-900 bg-amber-50/85 px-2 py-0.5 rounded border border-amber-700/30 shadow-sm whitespace-nowrap';
        el.textContent = d.name;
        const marker = new Marker({ element: el, anchor: 'center' })
          .setLngLat(gameCoordsToLngLat(d.x, d.y))
          .addTo(map);
        districtMarkersRef.current.push(marker);
      }
    }

    routeMarkersRef.current.forEach((m) => m.remove());
    routeMarkersRef.current = [];
    for (const rt of dataset.routes) {
      const el = document.createElement('div');
      el.className =
        rt.kind === 'interstate'
          ? 'pointer-events-none select-none text-[9px] font-mono font-extrabold text-white bg-blue-700/90 border border-white/60 px-1.5 py-0.5 rounded shadow'
          : rt.kind === 'us'
            ? 'pointer-events-none select-none text-[9px] font-mono font-extrabold text-slate-950 bg-slate-100/95 border border-slate-700 px-1.5 py-0.5 rounded shadow'
            : 'pointer-events-none select-none text-[9px] font-mono font-bold text-amber-100 bg-slate-900/85 border border-amber-400/40 px-1 py-0.5 rounded';
      el.textContent = rt.ref;
      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat(gameCoordsToLngLat(rt.x, rt.y))
        .addTo(map);
      routeMarkersRef.current.push(marker);
    }

    return () => {
      districtMarkersRef.current.forEach((m) => m.remove());
      districtMarkersRef.current = [];
      routeMarkersRef.current.forEach((m) => m.remove());
      routeMarkersRef.current = [];
    };
  }, [showDistricts, atlasTheme, mapLoaded, dataset]);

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
      const map = mapInstanceRef.current;
      if (!map || !mapLoaded || mergedPins.length === 0) return false;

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
        const hiddenByCommunity =
          (communityOnly || isMyMarkersOnly) && matched.isCommunity !== 1;
        const hiddenByQuery = Boolean(
          mapFilterQuery.trim() &&
            !`${matched.title} ${matched.kindName} ${matched.area} ${matched.region} ${matched.description}`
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
      }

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
      mapLoaded,
      mergedPins,
      mergedPinById,
      activeGroup,
      activeKind,
      communityOnly,
      isMyMarkersOnly,
      mapFilterQuery,
      activeGame?.name,
      activeGame?.nameAr,
      mapConfig.mapId,
      effectiveTheme.accent,
    ],
  );

  // Store latest focusRequest and execute as soon as MapLibre & dataset are ready
  useEffect(() => {
    if (focusRequest && focusRequest.seq !== lastHandledFocusSeqRef.current) {
      pendingFocusRef.current = focusRequest;
    }
  }, [focusRequest]);

  useEffect(() => {
    const req = pendingFocusRef.current;
    if (!req || req.seq === lastHandledFocusSeqRef.current) return;
    if (!mapLoaded || mergedPins.length === 0) return;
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
  }, [focusRequest?.seq, mapLoaded, mergedPins.length, flyToPinOrCoords]);

  const handleResetView = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.flyTo({
      center: gameCoordsToLngLat(OPEN_GTA6_INITIAL_VIEW.x, OPEN_GTA6_INITIAL_VIEW.y),
      zoom: OPEN_GTA6_DEFAULT_LIBRE_ZOOM,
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

      {/* Top Controls & Category Filters Bar */}
      {ui.showFilterBar && (
        <div
          className={`${
            hasPortalTabs || !ui.showTopBar ? 'pt-2.5' : 'pt-[66px]'
          } px-3 sm:px-4 pb-2.5 bg-slate-950/95 border-b border-white/10 space-y-2 shrink-0 z-20`}
        >
          {/* Row 1: Title, Stats, Night/Day, Districts, Reset, Add, Drawer */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <span
                className="text-xs sm:text-sm font-bold truncate"
                style={{ color: effectiveTheme.accent }}
              >
                {mapTitle}
              </span>
              {dataset && (
                <span className="text-[11px] text-slate-300 tabular-nums whitespace-nowrap">
                  {isAr
                    ? `${visiblePinCount.toLocaleString('en-US')} / ${dataset.totalLocations.toLocaleString('en-US')} موقع · ${dataset.secretsCount} سر`
                    : `${visiblePinCount.toLocaleString('en-US')} / ${dataset.totalLocations.toLocaleString('en-US')} spots · ${dataset.secretsCount} secrets`}
                </span>
              )}
              {dataset?.sourceMode === 'live_refreshed' && (
                <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-emerald-300 font-semibold whitespace-nowrap">
                  <RefreshCw className="w-3 h-3" />
                  {isAr ? 'محدّث مباشرة' : 'Live Synced'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
              {/* Night / Day Theme Toggle */}
              <button
                type="button"
                data-testid="gta6-theme-toggle"
                onClick={() => setAtlasTheme((m) => (m === 'night' ? 'day' : 'night'))}
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {atlasTheme === 'night' ? (
                  <>
                    <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{isAr ? 'الوضع الليلي' : 'Night Mode'}</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{isAr ? 'الوضع النهاري' : 'Day Mode'}</span>
                  </>
                )}
              </button>

              {/* Districts Boundaries Toggle */}
              <button
                type="button"
                data-testid="gta6-districts-toggle"
                onClick={() => setShowDistricts((v) => !v)}
                className={`min-h-[38px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showDistricts
                    ? 'bg-amber-400/15 border-amber-400/45 text-amber-200'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'حدود المناطق' : 'Districts'}</span>
              </button>

              {/* Add Community Pin Toggle */}
              <button
                type="button"
                onClick={() => {
                  setPickPinMode((v) => !v);
                }}
                className={`min-h-[38px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  pickPinMode
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-100'
                }`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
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
                onClick={() => setDrawerOpen((v) => !v)}
                style={
                  drawerOpen
                    ? {
                        backgroundColor: effectiveTheme.accent,
                        color: '#090d14',
                        borderColor: effectiveTheme.accent,
                      }
                    : undefined
                }
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  drawerOpen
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

          {/* Row 2: Highlighted Secrets + 5 Category Groups + Quick Inline Search */}
          <div className="flex flex-wrap items-center gap-1.5">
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
                  className={`min-h-[36px] px-2.5 sm:px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    active
                      ? isSecretsGroup
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-sm'
                        : 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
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

            {customCommunityMarkers.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCommunityOnly((v) => !v);
                  setActiveKind(null);
                }}
                className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  communityOnly
                    ? 'bg-sky-400 text-slate-950 border-sky-300'
                    : 'bg-white/[0.04] hover:bg-white/10 text-sky-200 border-sky-400/25'
                }`}
              >
                <Pin className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  {isAr
                    ? `المجتمع (${customCommunityMarkers.length})`
                    : `Community (${customCommunityMarkers.length})`}
                </span>
              </button>
            )}

            <div className="relative flex-1 min-w-[160px] max-w-xs ms-auto">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={mapFilterQuery}
                onChange={(e) => setMapFilterQuery(e.target.value)}
                placeholder={isAr ? 'تصفية مواقع GTA 6...' : 'Filter GTA 6 spots...'}
                className="w-full min-h-[36px] ps-8 pe-7 rounded-xl bg-slate-900/90 border border-white/10 focus:border-amber-400/50 text-xs text-white placeholder:text-slate-400 outline-none"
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
          </div>

          {/* Sub-kind strip when a specific group (other than All / Secrets) is picked */}
          {activeGroupKinds.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveKind(null)}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer ${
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
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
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
          )}
        </div>
      )}

      {/* Main MapLibre Viewport + Native Details Card + Companion Drawer */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-[420px] h-full relative bg-[#06131f]">
          {/* MapLibre Mount Container */}
          <div
            ref={mapContainerRef}
            className="w-full h-full min-h-[420px]"
            aria-label={mapTitle}
          />

          {/* Loading Overlay */}
          {(!dataset || !mapLoaded) && !datasetError && (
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

          {/* Dataset Error Banner (if MapLibre or JSON failed) */}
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
          {pickPinMode && (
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
          {ui.showZoomControls && mapLoaded && (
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

          {/* Required Visible CC BY 4.0 Attribution Corner Badge */}
          <div
            data-testid="open-gta6-attribution"
            className="pointer-events-auto absolute bottom-3 start-3 z-20 rounded-lg bg-slate-950/88 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-sm shadow"
          >
            {OPEN_GTA6_ATTRIBUTION_EN || 'Open GTA 6 Map · CC BY 4.0'}
          </div>

          {/* Native Arabic Details Card when a Secret / Location Pin is Clicked */}
          {selectedPin && (
            <div
              data-testid="gta6-pin-details-card"
              className="absolute bottom-3 end-3 z-30 w-[calc(100%-24px)] sm:w-[370px] max-h-[75%] overflow-y-auto rounded-2xl bg-slate-950/96 backdrop-blur-xl border border-amber-400/40 p-4 shadow-2xl space-y-3"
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
                  <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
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

              {selectedPin.screenshot && !brokenImgByPinId[selectedPin.id] && (
                <div className="overflow-hidden rounded-xl border border-white/10 bg-slate-900">
                  <img
                    src={selectedPin.screenshot}
                    alt={selectedPin.title}
                    loading="lazy"
                    onError={() =>
                      setBrokenImgByPinId((prev) => ({
                        ...prev,
                        [selectedPin.id]: true,
                      }))
                    }
                    className="w-full h-36 object-cover"
                  />
                </div>
              )}

              {/* Area / District + Tabular Coordinates */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-900/90 border border-white/10 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'المنطقة / الحي' : 'District / Area'}
                  </div>
                  <div className="font-semibold text-slate-100 truncate">
                    {[selectedPin.area, selectedPin.region].filter(Boolean).join(' · ') || 'Leonida'}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/90 border border-white/10 px-2.5 py-2">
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

              {/* Required Copy Location Link with Coordinates Button */}
              <button
                type="button"
                data-testid="gta6-copy-location-link"
                onClick={() => handleCopyLocationLink(selectedPin)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedPinId === selectedPin.id ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {isAr ? 'تم نسخ رابط الموقع بالإحداثيات ✓' : 'Location Link Copied ✓'}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>
                      {isAr ? 'نسخ رابط الموقع بالإحداثيات' : 'Copy Location Link with Coordinates'}
                    </span>
                  </>
                )}
              </button>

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

              <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setCompanionTab('markers')}
                  className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'markers' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {t.exploreTabPins} ({communityAndHighlightMarkers.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('routes')}
                  className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'routes' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <RouteIcon className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {t.exploreTabRoutes} ({routes.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('explorers')}
                  className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'explorers'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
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
    </div>
  );
};
