import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  List,
  Loader2,
  MapPin,
  Navigation,
  Pin,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { isFirestoreCloudEnabled } from '../firebase';
import {
  fetchOpenGta6LiveBundle,
  getOpenGta6Attribution,
  loadCachedOpenGta6Bundle,
  OPEN_GTA6_DIRECT_URL,
  subscribeOpenGta6Bundle,
  type OpenGta6LiveBundle,
} from '../services/openGta6MapService';
import { buildLocationShareUrl } from '../services/sessionResumeService';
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
  getMarkerVerificationStatus,
  shouldAutoDeleteMarker,
} from '../services/gameIsolation';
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
  probeIframeSource,
  sanitizeBackupSources,
  sanitizeVisitorMapTitle,
  validateIframeEmbedUrl,
  validateMarkerImageUrl,
} from '../services/mapImageService';
import {
  emitCircuitFailover,
  isSourceAllowedByCircuit,
  recordProviderFailure,
  recordProviderSuccess,
} from '../services/multiSourceService';
import {
  checkBrowserSubmissionRateLimit,
  evaluateMarkerSubmissionRules,
} from '../services/aiModeratorService';
import { resolveActiveBackendProvider } from '../config/backendConfig';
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
import { ExploreFocusRequest } from './CommunityExploreMap';

interface IframeMapWorkspaceProps {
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
  onFailoverToInteractive?: () => void;
}

type CompanionTab = 'markers' | 'routes' | 'explorers';

export const IframeMapWorkspace: React.FC<IframeMapWorkspaceProps> = ({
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
  onFailoverToInteractive,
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

  const iframeCandidates = useMemo(() => {
    const primaryCheck = validateIframeEmbedUrl(mapConfig.sourceUrl || mapConfig.imageUrl);
    const list: Array<{ url: string; error?: string }> = [];
    if (primaryCheck.valid && primaryCheck.normalized) {
      list.push({ url: primaryCheck.normalized });
    }
    const backups = sanitizeBackupSources(mapConfig.backupSources || []).filter(
      (b) => b.sourceType === 'iframe_embed',
    );
    backups.forEach((b) => {
      const c = validateIframeEmbedUrl(b.sourceUrl);
      if (c.valid && c.normalized && !list.some((x) => x.url === c.normalized)) {
        list.push({ url: c.normalized });
      }
    });
    return {
      urls: list.map((x) => x.url),
      primaryError: primaryCheck.error,
    };
  }, [mapConfig.sourceUrl, mapConfig.imageUrl, mapConfig.backupSources]);

  const [activeIframeIdx, setActiveIframeIdx] = useState<number>(0);
  const [iframeLoading, setIframeLoading] = useState<boolean>(true);
  const [iframeReloadNonce, setIframeReloadNonce] = useState<number>(0);

  const hasInteractiveFallback = useMemo(
    () =>
      Boolean(
        mapConfig.fallbackMapUrl ||
          (mapConfig.backupSources || []).some((b) => b.sourceType !== 'iframe_embed'),
      ),
    [mapConfig.fallbackMapUrl, mapConfig.backupSources],
  );

  useEffect(() => {
    let cancelled = false;
    setActiveIframeIdx(0);

    if (iframeCandidates.urls.length === 0) {
      if (hasInteractiveFallback) {
        onFailoverToInteractive?.();
      }
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      const primaryUrl = iframeCandidates.urls[0];
      for (let i = 0; i < iframeCandidates.urls.length; i += 1) {
        const candidateUrl = iframeCandidates.urls[i];
        if (!isSourceAllowedByCircuit(candidateUrl)) continue;

        const ok = await probeIframeSource(candidateUrl);
        if (cancelled) return;
        if (ok) {
          recordProviderSuccess(candidateUrl);
          setActiveIframeIdx(i);
          if (i > 0) {
            emitCircuitFailover({
              resourceKind: 'embed',
              gameId: mapConfig.gameId,
              mapId: mapConfig.mapId,
              fromUrl: primaryUrl,
              toUrl: candidateUrl,
              usedBackupIndex: i - 1,
              circuitTripped: true,
              timestampMs: Date.now(),
            });
          }
          return;
        }
        recordProviderFailure(candidateUrl);
      }
      if (!cancelled && hasInteractiveFallback) {
        onFailoverToInteractive?.();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    mapConfig.gameId,
    mapConfig.mapId,
    iframeCandidates,
    hasInteractiveFallback,
    onFailoverToInteractive,
  ]);

  const activeEmbedUrl = iframeCandidates.urls[activeIframeIdx] || '';

  useEffect(() => {
    if (!activeEmbedUrl) {
      setIframeLoading(false);
      return;
    }
    setIframeLoading(true);
    const safetyTimer = setTimeout(() => {
      setIframeLoading(false);
    }, 9000);
    return () => clearTimeout(safetyTimer);
  }, [activeEmbedUrl, iframeReloadNonce]);

  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [companionTab, setCompanionTab] = useState<CompanionTab>('markers');
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState<boolean>(false);
  const [isMyMarkersOnly, setIsMyMarkersOnly] = useState<boolean>(false);
  const [isRulerActive, setIsRulerActive] = useState<boolean>(false);
  const [rulerPinIds, setRulerPinIds] = useState<string[]>([]);
  const [copiedMarkerId, setCopiedMarkerId] = useState<string | null>(null);

  const isOpenGta6Map = mapConfig.gameId === 'gta6' && mapConfig.mapId === 'open_gta6';
  const [openGta6Bundle, setOpenGta6Bundle] = useState<OpenGta6LiveBundle | null>(() =>
    isOpenGta6Map ? loadCachedOpenGta6Bundle() : null,
  );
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

  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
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

  // Route creation state inside companion drawer
  const [showRouteForm, setShowRouteForm] = useState(false);
  const [routeTitle, setRouteTitle] = useState('');
  const [routeDesc, setRouteDesc] = useState('');
  const [routeMarkerIds, setRouteMarkerIds] = useState<string[]>([]);

  const effectiveStaticMarkers = useMemo(() => {
    if (!isOpenGta6Map || !openGta6Bundle?.markers?.length) return staticMarkers;
    return [...openGta6Bundle.markers, ...staticMarkers];
  }, [isOpenGta6Map, openGta6Bundle, staticMarkers]);

  const markers = useMemo(
    () =>
      mergeMapMarkers(
        effectiveStaticMarkers,
        cloudMarkers,
        visitorMarkers,
        visitorVotes,
        hiddenStaticIds,
        pinnedOverrides,
      ),
    [effectiveStaticMarkers, cloudMarkers, visitorMarkers, visitorVotes, hiddenStaticIds, pinnedOverrides],
  );

  const routes = useMemo(
    () => mergeExplorationRoutes(staticRoutes, cloudRoutes, visitorRoutes),
    [staticRoutes, cloudRoutes, visitorRoutes],
  );

  const myUid = user?.uid || getOrCreateVisitorUid();

  const displayedMarkers = useMemo(
    () => (isMyMarkersOnly ? markers.filter((m) => m.authorUid === myUid) : markers),
    [markers, isMyMarkersOnly, myUid],
  );

  const rulerPinPair = useMemo(() => {
    const a = markers.find((m) => m.id === rulerPinIds[0]) || null;
    const b = markers.find((m) => m.id === rulerPinIds[1]) || null;
    const distance =
      a && b ? Math.round(Math.hypot(b.x - a.x, b.z - a.z)) : null;
    return { a, b, distance };
  }, [markers, rulerPinIds]);

  const leaderboard = useMemo(() => computeExplorerLeaderboard(markers), [markers]);

  const selectedMarker = useMemo<CommunityMarkerRecord | null>(() => {
    if (!selectedMarkerId) return null;
    const direct = markers.find((m) => m.id === selectedMarkerId);
    if (direct) return direct;
    const strippedId = selectedMarkerId.startsWith('ogta6_search:')
      ? selectedMarkerId.slice('ogta6_search:'.length)
      : selectedMarkerId;
    const matchedMarker = markers.find((m) => m.id === strippedId);
    if (matchedMarker) return matchedMarker;

    if (isOpenGta6Map && openGta6Bundle?.searchIndex?.length) {
      const compact = openGta6Bundle.searchIndex.find((item) => item.id === strippedId);
      if (compact) {
        const locationContext = [compact.a, compact.r].filter(Boolean).join(' · ') || 'Leonida';
        return {
          id: compact.id,
          gameId: 'gta6',
          mapId: 'open_gta6',
          title: compact.t,
          description:
            compact.d || `${compact.kn} — ${locationContext} (${getOpenGta6Attribution(lang)}).`,
          accessGuide: `${compact.kn} · ${locationContext} (${Math.round(compact.x)}, ${Math.round(compact.y)})`,
          imageUrl: compact.img || '',
          pinned: false,
          category: compact.c,
          x: compact.x,
          z: compact.y,
          authorUid: 'open_gta6_map',
          authorName: getOpenGta6Attribution(lang),
          confirmCount: 1,
          rejectCount: 0,
          createdAtMs: openGta6Bundle.fetchedAtMs,
          updatedAtMs: openGta6Bundle.fetchedAtMs,
          sourceScope: 'static',
        };
      }
    }
    return null;
  }, [markers, selectedMarkerId, isOpenGta6Map, openGta6Bundle, lang]);

  const handleCopyLocationLink = (marker: CommunityMarkerRecord) => {
    const shareUrl = buildLocationShareUrl({
      gameId: mapConfig.gameId,
      mapId: mapConfig.mapId,
      x: marker.x,
      z: marker.z,
      markerId: marker.id,
      lang,
    });
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareUrl).catch(() => {});
    }
    setCopiedMarkerId(marker.id);
    setTimeout(() => {
      setCopiedMarkerId((prev) => (prev === marker.id ? null : prev));
    }, 2200);
  };

  const standaloneMapUrl = useMemo(() => {
    if (isOpenGta6Map) {
      return activeEmbedUrl
        ? activeEmbedUrl.replace(/([?&])embed=1(&?)/, (_m, sep, tail) =>
            tail ? sep : '',
          ) || OPEN_GTA6_DIRECT_URL
        : OPEN_GTA6_DIRECT_URL;
    }
    return activeEmbedUrl;
  }, [isOpenGta6Map, activeEmbedUrl]);

  useEffect(() => {
    onMarkersChange?.(markers);
  }, [markers, onMarkersChange]);

  useEffect(() => {
    if (focusRequest?.markerId) {
      setSelectedMarkerId(focusRequest.markerId);
      setCompanionTab('markers');
      setDrawerOpen(true);
    }
  }, [focusRequest?.seq, focusRequest?.markerId]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const t = setInterval(() => {
      setCooldownSeconds(Math.ceil(getMarkerCooldownRemainingMs() / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSeconds]);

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
    setSelectedMarkerId(null);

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

    let unsubOpenGta6 = () => {};
    if (mapConfig.gameId === 'gta6' && mapConfig.mapId === 'open_gta6') {
      setOpenGta6Bundle(loadCachedOpenGta6Bundle());
      unsubOpenGta6 = subscribeOpenGta6Bundle((bundle) => {
        if (!cancelled) setOpenGta6Bundle(bundle);
      });
      void fetchOpenGta6LiveBundle().then((bundle) => {
        if (!cancelled && bundle) setOpenGta6Bundle(bundle);
      });
    } else {
      setOpenGta6Bundle(null);
    }

    return () => {
      cancelled = true;
      unsubMarkers();
      unsubRoutes();
      unsubOpenGta6();
    };
  }, [mapConfig.gameId, mapConfig.mapId, mapConfig.dataFile, mapConfig.dataFiles]);

  const handleSubmitCompanionMarker = async (e: React.FormEvent) => {
    e.preventDefault();
    const remMs = getMarkerCooldownRemainingMs();
    if (remMs > 0) {
      setCooldownSeconds(Math.ceil(remMs / 1000));
      setFormError(
        isAr ? `يرجى الانتظار ${Math.ceil(remMs / 1000)} ثانية.` : `Wait ${Math.ceil(remMs / 1000)}s.`,
      );
      return;
    }
    const rateGate = checkBrowserSubmissionRateLimit(4, 60_000);
    if (!rateGate.allowed) {
      setFormError(`${t.qaCooldownNotice} (${rateGate.retryAfterSec}s)`);
      return;
    }
    if (draftTitle.trim().length < 2) {
      setFormError(isAr ? 'أدخل عنواناً لا يقل عن حرفين.' : 'Title must be at least 2 characters.');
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

    const centerX = Math.round(mapConfig.coordWidth / 2);
    const centerZ = Math.round(mapConfig.coordHeight / 2);
    const moderation = evaluateMarkerSubmissionRules(
      {
        title: draftTitle.trim(),
        description: draftDescription.trim(),
        accessGuide: draftAccessGuide.trim(),
        x: centerX,
        z: centerZ,
        category: draftCategory,
      },
      markers,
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
            x: centerX,
            z: centerZ,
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
          x: centerX,
          z: centerZ,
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
      if (provider === 'firebase' && isFirestoreCloudEnabled() && marker.sourceScope === 'cloud' && user) {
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

  return (
    <div
      style={themeVars}
      className="relative flex-1 min-h-0 h-full w-full bg-[#070b11] flex flex-col overflow-hidden"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Unified Quick Control Menu across all games */}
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
        isIframeWorkspace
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
        onFitMission={() => {
          setSelectedMarkerId(null);
          setIframeReloadNonce((n) => n + 1);
        }}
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

      {/* Floating Control Ribbon Below GlassTopBar */}
      {ui.showFilterBar && (
        <div
          className={`${
            hasPortalTabs || !ui.showTopBar ? 'pt-3' : 'pt-[66px]'
          } px-3 sm:px-4 pb-2 bg-slate-950/95 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold truncate" style={{ color: effectiveTheme.accent }}>
              {mapTitle}
            </span>
            {isOpenGta6Map && (
              <>
                {openGta6Bundle && (
                  <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] text-slate-300 whitespace-nowrap">
                    {isAr
                      ? `${openGta6Bundle.totalLocations.toLocaleString('en-US')} موقع · ${openGta6Bundle.secretsCount} سر`
                      : `${openGta6Bundle.totalLocations.toLocaleString('en-US')} spots · ${openGta6Bundle.secretsCount} secrets`}
                  </span>
                )}
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] text-slate-300 whitespace-nowrap">
                  {getOpenGta6Attribution(lang)}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {standaloneMapUrl && (
              <a
                href={standaloneMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-standalone-map-link="true"
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                <span>{isAr ? 'فتح الخريطة في نافذة مستقلة' : 'Open Map in New Tab'}</span>
              </a>
            )}
            {iframeCandidates.urls.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setActiveIframeIdx((prev) => (prev + 1) % iframeCandidates.urls.length);
                  setIframeReloadNonce((n) => n + 1);
                }}
                title={isAr ? 'تبديل المصدر الاحتياطي' : 'Switch Backup Mirror'}
                className="min-h-[38px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {isAr
                    ? `مصدر ${activeIframeIdx + 1}/${iframeCandidates.urls.length}`
                    : `Source ${activeIframeIdx + 1}/${iframeCandidates.urls.length}`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              style={
                drawerOpen
                  ? { backgroundColor: effectiveTheme.accent, color: '#090d14', borderColor: effectiveTheme.accent }
                  : undefined
              }
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                drawerOpen
                  ? ''
                  : 'bg-white/5 hover:bg-white/10 text-slate-100 border-white/10'
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {t.exploreCommunityPinsBtn} ({displayedMarkers.length})
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Main Split Area: Sandboxed Iframe + Optional Companion Drawer */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-[420px] h-full relative bg-[#0b1018]">
          {activeEmbedUrl ? (
            <>
              <iframe
                key={`${activeEmbedUrl}:${iframeReloadNonce}`}
                src={activeEmbedUrl}
                title={mapTitle}
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
                allow="fullscreen; webgl"
                referrerPolicy="no-referrer-when-downgrade"
                onLoad={() => {
                  setIframeLoading(false);
                  recordProviderSuccess(activeEmbedUrl);
                }}
                onError={() => {
                  setIframeLoading(false);
                  const { tripped } = recordProviderFailure(activeEmbedUrl);
                  if (activeIframeIdx + 1 < iframeCandidates.urls.length) {
                    const nextIdx = activeIframeIdx + 1;
                    const nextUrl = iframeCandidates.urls[nextIdx];
                    emitCircuitFailover({
                      resourceKind: 'embed',
                      gameId: mapConfig.gameId,
                      mapId: mapConfig.mapId,
                      fromUrl: activeEmbedUrl,
                      toUrl: nextUrl,
                      usedBackupIndex: nextIdx - 1,
                      circuitTripped: tripped,
                      timestampMs: Date.now(),
                    });
                    setActiveIframeIdx(nextIdx);
                  } else if (hasInteractiveFallback) {
                    onFailoverToInteractive?.();
                  }
                }}
                className="relative z-10 block w-full h-full min-h-[420px] border-0 bg-transparent"
              />
              {iframeLoading && (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#0b1018]/75 backdrop-blur-[2px]"
                >
                  <div className="rounded-2xl bg-slate-900/95 border border-white/15 px-4 py-3 flex items-center gap-2.5 shadow-2xl">
                    <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                    <span className="text-xs font-semibold text-slate-100">
                      {t.exploreStatusLoadingMap}
                    </span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="h-full min-h-[420px] flex items-center justify-center p-6">
              <div className="max-w-md rounded-2xl bg-slate-900 border border-slate-700/60 p-5 text-center space-y-3">
                <AlertCircle className="w-7 h-7 text-amber-400 mx-auto" />
                <p className="text-sm font-bold text-white">
                  {t.exploreStatusLoadingMap}
                </p>
                {standaloneMapUrl && (
                  <a
                    href={standaloneMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-standalone-map-link="true"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'فتح الخريطة في نافذة مستقلة' : 'Open Map in New Tab'}</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Community Companion Drawer */}
        {drawerOpen && (
          <aside className="absolute inset-y-0 end-0 w-full sm:w-[400px] bg-slate-950/96 backdrop-blur-xl border-s border-white/10 z-30 flex flex-col shadow-2xl">
            {/* Drawer Header & Tabs */}
            <div className="p-3 border-b border-white/10 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  {t.exploreCompanionTitle}
                </h3>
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
                  <span>{t.exploreTabPins} ({markers.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('routes')}
                  className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'routes' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <RouteIcon className="w-3.5 h-3.5" />
                  <span>{t.exploreTabRoutes} ({routes.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionTab('explorers')}
                  className={`min-h-[36px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                    companionTab === 'explorers' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>{t.exploreTabScores}</span>
                </button>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {companionTab === 'markers' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm((v) => !v);
                      setCaptchaChallenge(generateMathCaptcha());
                      setCaptchaInput('');
                    }}
                    className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{showAddForm ? t.exploreCancelBtn : t.exploreAddBtn}</span>
                  </button>

                  {showAddForm && (
                    <form onSubmit={(e) => void handleSubmitCompanionMarker(e)} className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5">
                      <select
                        value={draftCategory}
                        onChange={(e) => setDraftCategory(e.target.value as CommunityMarkerCategory)}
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

                  {selectedMarker && (
                    <div className="rounded-2xl bg-slate-900/95 border border-amber-400/35 p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                            <span>{getCategoryLabel(selectedMarker.category, lang)}</span>
                            {selectedMarker.pinned && (
                              <span className="text-sky-400 inline-flex items-center gap-0.5 font-bold">
                                · <Pin className="w-3 h-3" /> {t.explorePinnedLabel}
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-bold text-white">{selectedMarker.title}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedMarkerId(null)}
                          className="text-slate-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {selectedMarker.description && (
                        <p className="text-xs text-slate-300 leading-relaxed">{selectedMarker.description}</p>
                      )}
                      {selectedMarker.accessGuide && (
                        <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-xs text-slate-300 space-y-1">
                          <div className="flex items-center gap-1 text-[11px] font-bold text-amber-300">
                            <Navigation className="w-3 h-3" />
                            <span>{t.exploreHowToReach}</span>
                          </div>
                          <p>{selectedMarker.accessGuide}</p>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyLocationLink(selectedMarker)}
                        className="w-full min-h-[36px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {copiedMarkerId === selectedMarker.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className="text-emerald-300">
                              {isAr ? 'تم نسخ رابط الموقع ✓' : 'Location Link Copied ✓'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 shrink-0" />
                            <span>{isAr ? 'نسخ رابط الموقع' : 'Copy Location Link'}</span>
                          </>
                        )}
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={votingBusy}
                          onClick={() => void handleVote(selectedMarker, 'confirm')}
                          className="min-h-[38px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-white/10 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span className="tabular-nums">({selectedMarker.confirmCount})</span>
                        </button>
                        <button
                          type="button"
                          disabled={votingBusy}
                          onClick={() => void handleVote(selectedMarker, 'reject')}
                          className="min-h-[38px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-white/10 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span className="tabular-nums">({selectedMarker.rejectCount})</span>
                        </button>
                      </div>

                      {/* Quick Tip */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!tipInput.trim()) return;
                          if (selectedMarker.sourceScope === 'cloud' && isFirestoreCloudEnabled() && user) {
                            void createCloudMarkerTip(selectedMarker, tipInput.trim(), user);
                          } else {
                            addVisitorTip({
                              gameId: mapConfig.gameId,
                              mapId: mapConfig.mapId,
                              markerId: selectedMarker.id,
                              text: tipInput.trim(),
                              authorName: user?.displayName || 'Explorer',
                              authorUid: user?.uid || getOrCreateVisitorUid(),
                            });
                          }
                          setTipInput('');
                        }}
                        className="flex gap-1.5 pt-1"
                      >
                        <input
                          type="text"
                          value={tipInput}
                          onChange={(e) => setTipInput(e.target.value)}
                          placeholder={t.exploreTipsPlaceholder}
                          className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                        />
                        <button
                          type="submit"
                          className="px-3 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          {t.exploreTipsSend}
                        </button>
                      </form>
                      {localTips.length > 0 && (
                        <div className="space-y-1 max-h-24 overflow-y-auto">
                          {localTips.map((tItem) => (
                            <div key={tItem.id} className="text-[11px] bg-slate-950/60 rounded-lg px-2 py-1 text-slate-300">
                              <span className="font-bold text-slate-200">{tItem.authorName}: </span>
                              {tItem.text}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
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

                  {/* Markers List */}
                  <div className="space-y-2">
                    {displayedMarkers.map((m) => {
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
                            setSelectedMarkerId(m.id);
                          }}
                          style={
                            rulerIdx >= 0
                              ? { borderColor: effectiveTheme.accent }
                              : undefined
                          }
                          className={`w-full text-start rounded-xl p-3 border transition-colors cursor-pointer space-y-1 ${
                            selectedMarkerId === m.id || rulerIdx >= 0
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
                              <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {getCategoryLabel(m.category, lang)} · ✅ {m.confirmCount} · {m.authorName}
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
                    disabled={markers.length < 3}
                    onClick={() => setShowRouteForm((v) => !v)}
                    className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <RouteIcon className="w-4 h-4" />
                    <span>{t.exploreRouteCreateBtn}</span>
                  </button>

                  {showRouteForm && (
                    <form onSubmit={(e) => void handleCreateRoute(e)} className="rounded-2xl bg-slate-900 border border-white/10 p-3 space-y-2.5">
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
                        {markers.map((m) => {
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
                        disabled={submitting || routeMarkerIds.length < 3 || routeTitle.trim().length < 2}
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
                      <div key={rt.id} className="rounded-xl bg-slate-900/70 border border-white/10 p-3 space-y-2">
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
                            const mk = markers.find((x) => x.id === mid);
                            if (!mk) return null;
                            return (
                              <button
                                key={mid}
                                type="button"
                                onClick={() => {
                                  setSelectedMarkerId(mk.id);
                                  setCompanionTab('markers');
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
                          <div className="text-xs font-bold text-white truncate">{entry.authorName}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {entry.verifiedCount} {t.hubVerifiedUnit} · {entry.markersCount} {t.explorePinsLabel}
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
