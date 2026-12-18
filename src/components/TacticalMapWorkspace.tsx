import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  CheckCircle2,
  Clock,
  CloudRain,
  Compass,
  Crosshair,
  GripVertical,
  Layers,
  ListFilter,
  MapPin,
  Minus,
  Moon,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { getCategoryPreviewImage } from '../data/starterData';
import type { TranslationMessages } from '../i18n';
import {
  getAutoDetectedCategorySummaries,
  getBucketDescriptor,
  getGta6GroupLabel,
  getGta6KindLabel,
  loadOpenGta6Dataset,
  loadOpenGta6DiscoveredIds,
  mergeOwnerPinsIntoGta6Items,
  type OpenGta6Dataset,
  type OpenGta6Item,
  type TacticalFilterBucketKey,
  toggleOpenGta6DiscoveredId,
} from '../services/openGta6Service';
import type {
  CustomMapOverlay,
  DiscoveredFilterMode,
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  MapBasemapStyle,
  MapTimeMode,
  PinCategory,
  TacticalPin,
} from '../types';
import { ErrorBoundary } from './ErrorBoundary';
import { SafeImage } from './SafeImage';
import { ALL_PIN_CATEGORIES, TacticalCategoryIcon } from './TacticalIcons';

const ArmaReforgerWorkspace = lazy(() =>
  import('./ArmaReforgerWorkspace').then((m) => ({ default: m.ArmaReforgerWorkspace })),
);
const OpenGta6MapCanvas = lazy(() =>
  import('./OpenGta6MapCanvas').then((m) => ({ default: m.OpenGta6MapCanvas })),
);
const TacticalMapCanvas = lazy(() =>
  import('./TacticalMapCanvas').then((m) => ({ default: m.TacticalMapCanvas })),
);

interface TacticalMapWorkspaceProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  activeGameId: string;
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
  customOverlays?: CustomMapOverlay[];
  onChangeGame: (gameId: string) => void;
  onToggleDiscovered: (pinId: string) => void;
}

type FilterDockPosition = 'top' | 'side';
type SidePanelTab = 'details' | 'directory';

export const TacticalMapWorkspace: React.FC<TacticalMapWorkspaceProps> = ({
  t,
  locale,
  games,
  activeGameId,
  pins,
  earthSources,
  customOverlays = [],
  onChangeGame,
  onToggleDiscovered,
}) => {
  const isAr = locale === 'ar';
  const mapControlRef = useRef<{
    zoomIn: () => void;
    zoomOut: () => void;
    resetNorth: () => void;
    fitBounds: (b: { minLng: number; minLat: number; maxLng: number; maxLat: number }) => void;
  } | null>(null);

  const activeGame = useMemo(
    () => games.find((g) => g.id === activeGameId) || games[0],
    [games, activeGameId],
  );
  const isOpenGta6 = activeGame.id === 'gta6_leonida';

  const [basemap, setBasemap] = useState<MapBasemapStyle>('satellite');
  // Night tiles are default for Open GTA 6 Map
  const [timeMode, setTimeMode] = useState<MapTimeMode>('night');
  const [showRegions, setShowRegions] = useState(true);
  const [filterDock, setFilterDock] = useState<FilterDockPosition>('top');
  const [sideTab, setSideTab] = useState<SidePanelTab>('details');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PinCategory>('all');
  const [discoveredFilter, setDiscoveredFilter] = useState<DiscoveredFilterMode>('all');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [routePinId, setRoutePinId] = useState<string | null>(null);
  const [armaRetryKey, setArmaRetryKey] = useState(0);
  const [gta6RetryKey, setGta6RetryKey] = useState(0);
  const [tacticalRetryKey, setTacticalRetryKey] = useState(0);

  // Open GTA 6 auto-detected state
  const [gta6Dataset, setGta6Dataset] = useState<OpenGta6Dataset | null>(null);
  const [gta6Loading, setGta6Loading] = useState(false);
  const [gta6Error, setGta6Error] = useState(false);
  const [gta6BucketFilter, setGta6BucketFilter] = useState<'all' | TacticalFilterBucketKey>('all');
  const [gta6KindFilter, setGta6KindFilter] = useState<string>('all');
  const [gta6DiscoveredIds, setGta6DiscoveredIds] = useState<Set<string>>(
    () => new Set(loadOpenGta6DiscoveredIds()),
  );
  const [selectedGta6Id, setSelectedGta6Id] = useState<string | null>(null);
  const [routeGta6Id, setRouteGta6Id] = useState<string | null>(null);

  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    nonce: number;
  }>(() => ({
    lat: activeGame.id === 'gta6_leonida' ? -512 : activeGame.defaultMap.lat,
    lng: activeGame.id === 'gta6_leonida' ? 512 : activeGame.defaultMap.lng,
    zoom: activeGame.id === 'gta6_leonida' ? 1 : activeGame.defaultMap.zoom,
    nonce: 1,
  }));
  const [telemetry, setTelemetry] = useState({
    lat: activeGame.id === 'gta6_leonida' ? 512 : activeGame.defaultMap.lat,
    lng: activeGame.id === 'gta6_leonida' ? 512 : activeGame.defaultMap.lng,
    zoom: activeGame.id === 'gta6_leonida' ? 1 : activeGame.defaultMap.zoom,
  });

  useEffect(() => {
    if (!isOpenGta6 || gta6Dataset) return;
    let active = true;
    setGta6Loading(true);
    setGta6Error(false);
    loadOpenGta6Dataset()
      .then((data) => {
        if (!active) return;
        setGta6Dataset(data);
        setGta6Loading(false);
        const firstInteresting =
          data.items.find((x) => Boolean(x.screenshotUrl)) || data.items[0] || null;
        if (firstInteresting) {
          setSelectedGta6Id((prev) => prev || firstInteresting.id);
        }
      })
      .catch(() => {
        if (!active) return;
        setGta6Error(true);
        setGta6Loading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpenGta6, gta6Dataset]);

  const gameSources = useMemo(
    () => earthSources.filter((s) => s.gameId === activeGame.id),
    [earthSources, activeGame.id],
  );

  const activeCustomOverlay = useMemo(
    () => customOverlays.find((o) => o.gameId === activeGame.id && o.enabled) || null,
    [customOverlays, activeGame.id],
  );

  // Merge Open GTA 6 data with any owner-added / imported pins for gta6_leonida
  const allGta6Items = useMemo(() => {
    if (!gta6Dataset) return [];
    return mergeOwnerPinsIntoGta6Items(gta6Dataset.items, pins);
  }, [gta6Dataset, pins]);

  // Auto-detect all categories & real counts for GTA 6 (including new owner-added/imported categories)
  const gta6CategorySummaries = useMemo(
    () => getAutoDetectedCategorySummaries(allGta6Items, gta6DiscoveredIds),
    [allGta6Items, gta6DiscoveredIds],
  );

  // Auto-detect sub-kinds with real counts inside currently selected bucket (or all)
  const gta6SubKindOptions = useMemo(() => {
    const counts = new Map<string, { key: string; icon: string; name: string; count: number }>();
    for (const item of allGta6Items) {
      if (gta6BucketFilter !== 'all' && item.bucket !== gta6BucketFilter) continue;
      const existing = counts.get(item.kind);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(item.kind, {
          key: item.kind,
          icon: item.icon,
          name: item.kindLabel,
          count: 1,
        });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [allGta6Items, gta6BucketFilter]);

  const filteredGta6Items = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allGta6Items.filter((item) => {
      if (gta6BucketFilter !== 'all' && item.bucket !== gta6BucketFilter) return false;
      if (gta6KindFilter !== 'all' && item.kind !== gta6KindFilter) return false;
      const isFound = gta6DiscoveredIds.has(item.id);
      if (discoveredFilter === 'hide_found' && isFound) return false;
      if (discoveredFilter === 'found_only' && !isFound) return false;
      if (!q) return true;
      const arKind = getGta6KindLabel(item.kind, item.kindLabel, 'ar').toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.nameAr.toLowerCase().includes(q) ||
        item.area.toLowerCase().includes(q) ||
        item.areaAr.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        item.typeAr.toLowerCase().includes(q) ||
        item.kindLabel.toLowerCase().includes(q) ||
        arKind.includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [
    allGta6Items,
    gta6BucketFilter,
    gta6KindFilter,
    discoveredFilter,
    gta6DiscoveredIds,
    searchQuery,
  ]);

  const selectedGta6Item = useMemo(() => {
    if (allGta6Items.length === 0) return null;
    if (selectedGta6Id) {
      const exact = allGta6Items.find((x) => x.id === selectedGta6Id);
      if (exact) return exact;
    }
    return filteredGta6Items[0] || null;
  }, [allGta6Items, filteredGta6Items, selectedGta6Id]);

  const routeGta6Target = useMemo(() => {
    if (!routeGta6Id) return null;
    return allGta6Items.find((x) => x.id === routeGta6Id) || null;
  }, [allGta6Items, routeGta6Id]);

  const gta6FoundCount = useMemo(() => {
    let count = 0;
    for (const it of allGta6Items) {
      if (gta6DiscoveredIds.has(it.id)) count += 1;
    }
    return count;
  }, [allGta6Items, gta6DiscoveredIds]);

  // Non-GTA 6 worlds: auto-detect categories & real counts
  const totalPublishedForGame = useMemo(
    () => pins.filter((p) => p.gameId === activeGame.id && p.status === 'published'),
    [pins, activeGame.id],
  );

  const nonGtaCategoryCounts = useMemo(() => {
    const map = new Map<PinCategory, { total: number; found: number }>();
    for (const c of ALL_PIN_CATEGORIES) map.set(c, { total: 0, found: 0 });
    for (const p of totalPublishedForGame) {
      const entry = map.get(p.category) || { total: 0, found: 0 };
      entry.total += 1;
      if (p.discovered) entry.found += 1;
      map.set(p.category, entry);
    }
    return map;
  }, [totalPublishedForGame]);

  const foundCount = useMemo(
    () => totalPublishedForGame.filter((p) => p.discovered).length,
    [totalPublishedForGame],
  );

  const gamePins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return totalPublishedForGame.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (discoveredFilter === 'hide_found' && p.discovered) return false;
      if (discoveredFilter === 'found_only' && !p.discovered) return false;
      if (!q) return true;
      return (
        p.title.ar.toLowerCase().includes(q) ||
        p.title.en.toLowerCase().includes(q) ||
        p.sectorLabel.toLowerCase().includes(q) ||
        p.description.ar.toLowerCase().includes(q) ||
        p.description.en.toLowerCase().includes(q)
      );
    });
  }, [totalPublishedForGame, categoryFilter, discoveredFilter, searchQuery]);

  const selectedPin = useMemo(
    () => gamePins.find((p) => p.id === selectedPinId) || gamePins[0] || null,
    [gamePins, selectedPinId],
  );

  const routeTargetPin = useMemo(
    () => gamePins.find((p) => p.id === routePinId) || null,
    [gamePins, routePinId],
  );

  const handleToggleGta6Discovered = (itemId: string) => {
    const nextArr = toggleOpenGta6DiscoveredId(itemId);
    setGta6DiscoveredIds(new Set(nextArr));
  };

  const handleGameSwitch = (newGameId: string) => {
    onChangeGame(newGameId);
    const nextGame = games.find((g) => g.id === newGameId);
    if (nextGame) {
      setSelectedPinId(null);
      setRoutePinId(null);
      if (nextGame.id === 'gta6_leonida') {
        setTimeMode('night');
        setFlyTarget((prev) => ({
          lat: -512,
          lng: 512,
          zoom: 1,
          nonce: prev.nonce + 1,
        }));
      } else {
        setFlyTarget((prev) => ({
          lat: nextGame.defaultMap.lat,
          lng: nextGame.defaultMap.lng,
          zoom: nextGame.defaultMap.zoom,
          nonce: prev.nonce + 1,
        }));
      }
    }
  };

  const handleJumpToPin = (pin: TacticalPin) => {
    setSelectedPinId(pin.id);
    setSideTab('details');
    setMobileFilterOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileDetailsOpen(true);
    }
    setFlyTarget((prev) => ({
      lat: pin.lat,
      lng: pin.lng,
      zoom: 1.5,
      nonce: prev.nonce + 1,
    }));
  };

  const handleJumpToGta6Item = (item: OpenGta6Item) => {
    setSelectedGta6Id(item.id);
    setSideTab('details');
    setMobileFilterOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileDetailsOpen(true);
    }
    setFlyTarget((prev) => ({
      lat: item.lat,
      lng: item.lng,
      zoom: 4,
      nonce: prev.nonce + 1,
    }));
  };

  const selectedPreviewSrc = selectedPin
    ? selectedPin.previewImage || getCategoryPreviewImage(selectedPin.category)
    : '';

  const selectedGta6PreviewSrc = selectedGta6Item?.screenshotUrl;

  // Shared Auto-Detected Category Buttons (works cleanly in Top Horizontal Bar or Side Panel)
  const renderAutoDetectedCategoryChips = (compactHorizontal: boolean) => {
    if (isOpenGta6) {
      return (
        <div
          className={
            compactHorizontal
              ? 'flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2'
          }
        >
          <button
            type="button"
            onClick={() => {
              setGta6BucketFilter('all');
              setGta6KindFilter('all');
            }}
            className={`min-h-[42px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 ${
              gta6BucketFilter === 'all'
                ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30 hover:border-[#D4AF37]'
            }`}
          >
            <span>{isAr ? 'الكل' : 'All'}</span>
            <span
              className={`font-mono-telemetry text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                gta6BucketFilter === 'all'
                  ? 'bg-[#0A0C10]/20 text-[#0A0C10]'
                  : 'bg-[#151922] text-[#D4AF37]'
              }`}
            >
              {allGta6Items.length.toLocaleString()}
            </span>
          </button>

          {gta6CategorySummaries.map((cat) => {
            const active = gta6BucketFilter === cat.key;
            const label = isAr ? cat.labelAr : cat.labelEn;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => {
                  setGta6BucketFilter(cat.key);
                  setGta6KindFilter('all');
                }}
                className={`min-h-[42px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#F5F3EE]/90 border-[#D4AF37]/25 hover:border-[#D4AF37]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span aria-hidden="true">{cat.icon}</span>
                  <span>{label}</span>
                </span>
                <span
                  className={`font-mono-telemetry text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                    active ? 'bg-[#0A0C10]/20 text-[#0A0C10]' : 'bg-[#151922] text-[#D4AF37]'
                  }`}
                >
                  {cat.foundCount > 0
                    ? `${cat.foundCount}/${cat.totalCount.toLocaleString()}`
                    : cat.totalCount.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <div
        className={
          compactHorizontal
            ? 'flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar'
            : 'grid grid-cols-2 lg:grid-cols-1 gap-2'
        }
      >
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`min-h-[42px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 ${
            categoryFilter === 'all'
              ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
              : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30 hover:border-[#D4AF37]'
          }`}
        >
          <span>{t.map.categories.all}</span>
          <span
            className={`font-mono-telemetry text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
              categoryFilter === 'all'
                ? 'bg-[#0A0C10]/20 text-[#0A0C10]'
                : 'bg-[#151922] text-[#D4AF37]'
            }`}
          >
            {totalPublishedForGame.length}
          </span>
        </button>
        {ALL_PIN_CATEGORIES.map((cat) => {
          const stat = nonGtaCategoryCounts.get(cat) || { total: 0, found: 0 };
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-[42px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 ${
                active
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#F5F3EE]/90 border-[#D4AF37]/25 hover:border-[#D4AF37]'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <TacticalCategoryIcon category={cat} className="w-3.5 h-3.5 shrink-0" />
                <span>{t.map.categories[cat]}</span>
              </span>
              <span
                className={`font-mono-telemetry text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                  active ? 'bg-[#0A0C10]/20 text-[#0A0C10]' : 'bg-[#151922] text-[#D4AF37]'
                }`}
              >
                {stat.total}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  // Search & Sub-Filters Panel Body (used in Docked Side Panel and Mobile Filter Sheet)
  const renderDirectoryAndFiltersBody = () => {
    if (isOpenGta6) {
      const shownItems = filteredGta6Items.slice(0, 100);
      return (
        <div className="flex flex-col h-full gap-3">
          <div className="relative shrink-0">
            <Search className="w-4 h-4 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.map.searchPins}
              className="w-full min-h-[42px] ps-9 pe-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {filterDock === 'side' && (
            <div className="shrink-0">{renderAutoDetectedCategoryChips(false)}</div>
          )}

          {gta6SubKindOptions.length > 0 && (
            <div className="shrink-0">
              <select
                aria-label={isAr ? 'الفئة التفصيلية' : 'Sub-Category'}
                value={gta6KindFilter}
                onChange={(e) => setGta6KindFilter(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="all">
                  {isAr ? 'جميع الفئات التفصيلية' : 'All Sub-Categories'}
                </option>
                {gta6SubKindOptions.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.icon} {getGta6KindLabel(k.key, k.name, locale)} ({k.count.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 shrink-0">
            {(
              [
                ['all', t.map.filterAll],
                ['hide_found', t.map.filterHideFound],
                ['found_only', t.map.filterFoundOnly],
              ] as Array<[DiscoveredFilterMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDiscoveredFilter(mode)}
                className={`min-h-[38px] px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                  discoveredFilter === mode
                    ? 'bg-[#151922] border-[#22C55E] text-[#22C55E]'
                    : 'bg-[#0A0C10] border-[#D4AF37]/25 text-[#9CA3AF] hover:border-[#D4AF37]/60'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="text-[11px] font-mono-telemetry text-[#9CA3AF] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span>
              {gta6Loading
                ? isAr
                  ? 'جارٍ تحميل بيانات ليونيدا...'
                  : 'Loading Leonida items...'
                : gta6Error
                ? isAr
                  ? 'تعذر تحميل البيانات'
                  : 'Failed to load data'
                : isAr
                ? `المعروض ${shownItems.length.toLocaleString()} من ${filteredGta6Items.length.toLocaleString()} نقطة`
                : `Showing ${shownItems.length.toLocaleString()} of ${filteredGta6Items.length.toLocaleString()} points`}
            </span>
            <span dir="ltr" className="text-[#D4AF37] tabular-nums">
              {gta6FoundCount}/{allGta6Items.length.toLocaleString()}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pe-1 min-h-0">
            {shownItems.map((item) => {
              const active = selectedGta6Item?.id === item.id;
              const isFound = gta6DiscoveredIds.has(item.id);
              const itemTitle = isAr ? item.nameAr : item.name;
              const itemArea = isAr ? item.areaAr : item.area;
              return (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#151922] border-[#D4AF37]'
                      : 'bg-[#0A0C10] border-[#D4AF37]/20 hover:border-[#D4AF37]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleJumpToGta6Item(item)}
                    className="text-start min-w-0 flex-1 flex items-start gap-2.5"
                  >
                    <span className="mt-0.5 text-sm shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] text-[#D4AF37] font-mono-telemetry truncate">
                        {getGta6KindLabel(item.kind, item.kindLabel, locale)} · {itemArea}
                      </span>
                      <span
                        className={`block text-xs font-semibold truncate ${
                          isFound ? 'text-[#22C55E] line-through' : 'text-[#F5F3EE]'
                        }`}
                      >
                        {itemTitle}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpToGta6Item(item)}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#11141B] border border-[#D4AF37]/40 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] transition-colors shrink-0 whitespace-nowrap"
                  >
                    {t.map.jumpTo}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col h-full gap-3">
        <div className="relative shrink-0">
          <Search className="w-4 h-4 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.map.searchPins}
            className="w-full min-h-[42px] ps-9 pe-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
          />
        </div>

        {filterDock === 'side' && (
          <div className="shrink-0">{renderAutoDetectedCategoryChips(false)}</div>
        )}

        <div className="grid grid-cols-3 gap-1.5 shrink-0">
          {(
            [
              ['all', t.map.filterAll],
              ['hide_found', t.map.filterHideFound],
              ['found_only', t.map.filterFoundOnly],
            ] as Array<[DiscoveredFilterMode, string]>
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setDiscoveredFilter(mode)}
              className={`min-h-[38px] px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                discoveredFilter === mode
                  ? 'bg-[#151922] border-[#22C55E] text-[#22C55E]'
                  : 'bg-[#0A0C10] border-[#D4AF37]/25 text-[#9CA3AF] hover:border-[#D4AF37]/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pe-1 min-h-0">
          {gamePins.map((pin) => {
            const active = selectedPin?.id === pin.id;
            return (
              <div
                key={pin.id}
                className={`p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                  active
                    ? 'bg-[#151922] border-[#D4AF37]'
                    : 'bg-[#0A0C10] border-[#D4AF37]/20 hover:border-[#D4AF37]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleJumpToPin(pin)}
                  className="text-start min-w-0 flex-1 flex items-start gap-2.5"
                >
                  <span className="mt-0.5 text-[#D4AF37] shrink-0">
                    <TacticalCategoryIcon category={pin.category} className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] text-[#D4AF37] font-mono-telemetry truncate">
                      {t.map.categories[pin.category]} · {pin.sectorLabel}
                    </span>
                    <span className="block text-xs font-semibold text-[#F5F3EE] truncate">
                      {isAr ? pin.title.ar : pin.title.en}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleJumpToPin(pin)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#11141B] border border-[#D4AF37]/40 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] transition-colors shrink-0 whitespace-nowrap"
                >
                  {t.map.jumpTo}
                </button>
              </div>
            );
          })}
        </div>

        {gameSources.length > 0 && (
          <div className="border-t border-[#D4AF37]/20 pt-2.5 space-y-1.5 shrink-0">
            <div className="text-[11px] font-semibold text-[#9CA3AF]">
              {t.map.earthSources} ({gameSources.length})
            </div>
            {gameSources.map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  mapControlRef.current?.fitBounds(src.bounds);
                  setMobileFilterOpen(false);
                }}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/25 hover:border-[#D4AF37] text-start text-xs text-[#F5F3EE] flex items-center justify-between gap-2"
              >
                <span className="truncate">{src.name}</span>
                <span className="font-mono-telemetry text-[#D4AF37] shrink-0">
                  {src.featureCount}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Side Dossier Card Body (fixed height column with internal scrolling — never pushes map)
  const renderDesktopDossierBody = () => {
    if (isOpenGta6) {
      if (!selectedGta6Item) {
        return (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-sm text-[#9CA3AF] gap-3">
            <Crosshair className="w-8 h-8 text-[#D4AF37]/60" />
            <p>{t.map.selectPinHint}</p>
          </div>
        );
      }

      const bucketMeta = getBucketDescriptor(selectedGta6Item.bucket, locale);
      const isFound = gta6DiscoveredIds.has(selectedGta6Item.id);
      const displayTitle = isAr ? selectedGta6Item.nameAr : selectedGta6Item.name;
      const displayDesc = isAr ? selectedGta6Item.descriptionAr : selectedGta6Item.description;
      const displayArea = isAr ? selectedGta6Item.areaAr : selectedGta6Item.area;
      const displayRegion = isAr
        ? selectedGta6Item.regionAr || selectedGta6Item.region
        : selectedGta6Item.region;
      const displayService = isAr
        ? selectedGta6Item.serviceAr || selectedGta6Item.service
        : selectedGta6Item.service;

      return (
        <div className="flex-1 flex flex-col justify-between overflow-y-auto min-h-0">
          <div>
            <div className="relative h-44 w-full bg-[#0A0C10] overflow-hidden border-b border-[#D4AF37]/20 shrink-0">
              <SafeImage
                src={selectedGta6PreviewSrc}
                alt={displayTitle}
                hideFallbackLabel
                fallbackNote={
                  isAr ? 'لا تتوفر صورة معاينة لهذا المعلم' : 'Preview image unavailable'
                }
                fallbackIcon={<span className="text-xl">{selectedGta6Item.icon}</span>}
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#11141B] via-[#11141B]/25 to-transparent"
              />
              <div className="absolute bottom-2.5 inset-x-3.5 flex items-center gap-2 pointer-events-none">
                <span className="w-7 h-7 rounded-lg bg-[#0A0C10]/90 border border-[#D4AF37]/60 text-sm flex items-center justify-center shrink-0">
                  {selectedGta6Item.icon}
                </span>
                <span className="text-xs font-mono-telemetry text-[#D4AF37] truncate">
                  {getGta6KindLabel(selectedGta6Item.kind, selectedGta6Item.kindLabel, locale)} ·{' '}
                  {displayArea}
                </span>
              </div>
            </div>

            <div className="p-4 space-y-3.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#D4AF37]">
                  <span>
                    {bucketMeta.icon} {bucketMeta.label}
                  </span>
                  <span className="text-[#9CA3AF]">
                    {getGta6GroupLabel(selectedGta6Item.group, locale)}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-[#F5F3EE] leading-snug">
                  {displayTitle}
                </h3>
              </div>

              {/* Detailed Description & Access Route (clean single-language per active locale) */}
              <div className="bg-[#0A0C10]/75 border border-[#D4AF37]/20 rounded-lg p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-[#D4AF37]">
                  {isAr ? 'الشرح وطريقة الوصول' : 'Intel & Access Guide'}
                </div>
                <p className="text-xs text-[#F5F3EE]/90 leading-relaxed">
                  {displayDesc || selectedGta6Item.description}
                </p>
              </div>

              {/* Timing & Inline Day/Night Switcher */}
              <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9CA3AF] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                    {isAr ? 'التوقيت وظروف الظهور' : 'Spawn Timing'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTimeMode((prev) => (prev === 'day' ? 'night' : 'day'))}
                    className="px-2 py-0.5 rounded bg-[#151922] border border-[#D4AF37]/40 text-[11px] text-[#D4AF37] hover:border-[#D4AF37] flex items-center gap-1"
                  >
                    {timeMode === 'night' ? (
                      <Moon className="w-3 h-3" />
                    ) : (
                      <Sun className="w-3 h-3" />
                    )}
                    <span>{timeMode === 'night' ? t.map.nightMode : t.map.dayMode}</span>
                  </button>
                </div>
                <div className="text-[#F5F3EE] font-medium">
                  {isAr ? selectedGta6Item.timingAr : selectedGta6Item.timingEn}
                </div>
                {displayRegion && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">{isAr ? 'المنطقة' : 'Region'}</span>
                    <span className="text-[#F5F3EE] font-medium">{displayRegion}</span>
                  </div>
                )}
                {!isAr && selectedGta6Item.realLife && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">Real-Life Ref</span>
                    <span dir="ltr" className="text-[#F5F3EE] font-medium">
                      {selectedGta6Item.realLife}
                    </span>
                  </div>
                )}
                {displayService && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">{isAr ? 'الخدمة' : 'Service'}</span>
                    <span className="text-[#D4AF37] font-medium">{displayService}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#D4AF37]/15 font-mono-telemetry">
                  <span className="text-[#9CA3AF]">{t.map.coordinates}</span>
                  <span dir="ltr" className="text-[#F5F3EE] tabular-nums">
                    X {selectedGta6Item.x.toFixed(1)}, Y {selectedGta6Item.y.toFixed(1)}
                  </span>
                </div>
              </div>

              {/* Active Objectives Progress Bars (Matching Blueprint 2) */}
              <div className="bg-[#0A0C10] border border-[#D4AF37]/20 rounded-lg p-3 space-y-2">
                <div className="text-[11px] font-semibold text-[#D4AF37] uppercase tracking-wider">
                  {isAr ? 'تقدم الفئات المكتشفة' : 'Category Progress'}
                </div>
                <div className="space-y-1.5">
                  {gta6CategorySummaries.slice(0, 4).map((cat) => {
                    const pct =
                      cat.totalCount > 0 ? Math.round((cat.foundCount / cat.totalCount) * 100) : 0;
                    return (
                      <div key={cat.key} className="space-y-0.5 text-[11px]">
                        <div className="flex items-center justify-between text-[#F5F3EE]/85">
                          <span className="truncate">
                            {cat.icon} {isAr ? cat.labelAr : cat.labelEn}
                          </span>
                          <span className="font-mono-telemetry text-[#9CA3AF] tabular-nums">
                            {cat.foundCount}/{cat.totalCount.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1 rounded-full bg-[#151922] overflow-hidden">
                          <div
                            className="h-full bg-[#D4AF37] transition-all"
                            style={{ width: `${Math.max(pct, cat.foundCount > 0 ? 4 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 pt-2 flex flex-col gap-2.5 shrink-0 border-t border-[#D4AF37]/15 bg-[#11141B]">
            <button
              type="button"
              onClick={() =>
                setRouteGta6Id((prev) =>
                  prev === selectedGta6Item.id ? null : selectedGta6Item.id,
                )
              }
              className={`min-h-[44px] px-4 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-2 transition-colors ${
                routeGta6Id === selectedGta6Item.id
                  ? 'bg-[#22C55E] text-[#0A0C10]'
                  : 'bg-[#D4AF37] text-[#0A0C10] hover:bg-[#e2be4b]'
              }`}
            >
              <Navigation className="w-4 h-4" />
              <span>
                {routeGta6Id === selectedGta6Item.id ? t.map.routeMarked : t.map.markRoute}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleGta6Discovered(selectedGta6Item.id)}
              className={`min-h-[44px] px-4 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                isFound
                  ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                  : 'border-[#D4AF37]/40 bg-[#151922] text-[#F5F3EE] hover:border-[#D4AF37]'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 ${isFound ? 'text-[#22C55E]' : 'text-[#9CA3AF]'}`}
              />
              <span>{isFound ? t.map.discoveredState : t.map.markDiscovered}</span>
            </button>
          </div>
        </div>
      );
    }

    if (!selectedPin) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-sm text-[#9CA3AF] gap-3">
          <Crosshair className="w-8 h-8 text-[#D4AF37]/60" />
          <p>{t.map.selectPinHint}</p>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col justify-between overflow-y-auto min-h-0">
        <div>
          <div className="relative h-40 w-full bg-[#0A0C10] overflow-hidden border-b border-[#D4AF37]/20">
            <SafeImage
              src={selectedPreviewSrc}
              alt={isAr ? selectedPin.title.ar : selectedPin.title.en}
              hideFallbackLabel
              className="w-full h-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#11141B] via-[#11141B]/25 to-transparent"
            />
            <div className="absolute bottom-2.5 inset-x-3.5 flex items-center gap-2 pointer-events-none">
              <span className="w-7 h-7 rounded-lg bg-[#0A0C10]/90 border border-[#D4AF37]/60 text-[#D4AF37] flex items-center justify-center shrink-0">
                <TacticalCategoryIcon category={selectedPin.category} className="w-4 h-4" />
              </span>
              <span className="text-xs font-mono-telemetry text-[#D4AF37] truncate">
                {t.map.categories[selectedPin.category]} · {selectedPin.sectorLabel}
              </span>
            </div>
          </div>

          <div className="p-4 space-y-3.5">
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-[#F5F3EE] leading-snug">
                {isAr ? selectedPin.title.ar : selectedPin.title.en}
              </h3>
            </div>

            <p className="text-xs text-[#F5F3EE]/85 leading-relaxed">
              {isAr ? selectedPin.description.ar : selectedPin.description.en}
            </p>

            <div className="bg-[#0A0C10] border border-[#D4AF37]/30 rounded-lg p-3 space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-[#D4AF37] font-semibold">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>{t.map.spawnTimingTitle}</span>
              </div>
              <div className="text-[#F5F3EE] font-medium">
                {isAr
                  ? selectedPin.spawnTiming.timingLabel.ar
                  : selectedPin.spawnTiming.timingLabel.en}
              </div>
              <div className="space-y-1 pt-1.5 border-t border-[#D4AF37]/15 text-[#9CA3AF]">
                <div className="flex items-center justify-between gap-2">
                  <span>{t.map.respawnLabel}</span>
                  <span className="text-[#F5F3EE] font-mono-telemetry">
                    {isAr
                      ? selectedPin.spawnTiming.respawnTimer.ar
                      : selectedPin.spawnTiming.respawnTimer.en}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1">
                    <CloudRain className="w-3.5 h-3.5 text-[#D4AF37]" />
                    {t.map.weatherLabel}
                  </span>
                  <span className="text-[#F5F3EE]">
                    {isAr
                      ? selectedPin.spawnTiming.weatherCondition.ar
                      : selectedPin.spawnTiming.weatherCondition.en}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[#D4AF37] font-semibold">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{t.map.accessRouteLabel}</span>
                </div>
                <p className="text-[#F5F3EE]/90 leading-relaxed">
                  {isAr ? selectedPin.guide.accessRoute.ar : selectedPin.guide.accessRoute.en}
                </p>
              </div>

              <div className="space-y-0.5 pt-1.5 border-t border-[#D4AF37]/15">
                <div className="flex items-center gap-1.5 text-[#F59E0B] font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{t.map.hazardsLabel}</span>
                </div>
                <p className="text-[#9CA3AF] leading-relaxed">
                  {isAr ? selectedPin.guide.hazards.ar : selectedPin.guide.hazards.en}
                </p>
              </div>

              <div className="space-y-0.5 pt-1.5 border-t border-[#D4AF37]/15">
                <div className="flex items-center gap-1.5 text-[#22C55E] font-semibold">
                  <Award className="w-3.5 h-3.5" />
                  <span>{t.map.expectedRewardLabel}</span>
                </div>
                <p className="text-[#F5F3EE] font-medium leading-relaxed">
                  {isAr ? selectedPin.guide.expectedReward.ar : selectedPin.guide.expectedReward.en}
                </p>
              </div>
            </div>

            <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-2.5 flex justify-between text-xs font-mono-telemetry">
              <span className="text-[#9CA3AF]">{t.map.coordinates}</span>
              <span dir="ltr" className="text-[#F5F3EE] tabular-nums">
                X {selectedPin.lng.toFixed(1)}, Y {selectedPin.lat.toFixed(1)}
              </span>
            </div>
          </div>
        </div>

        <div className="p-4 pt-2 flex flex-col gap-2.5 shrink-0 border-t border-[#D4AF37]/15 bg-[#11141B]">
          <button
            type="button"
            onClick={() =>
              setRoutePinId((prev) => (prev === selectedPin.id ? null : selectedPin.id))
            }
            className={`min-h-[44px] px-4 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-2 transition-colors ${
              routePinId === selectedPin.id
                ? 'bg-[#22C55E] text-[#0A0C10]'
                : 'bg-[#D4AF37] text-[#0A0C10] hover:bg-[#e2be4b]'
            }`}
          >
            <Navigation className="w-4 h-4" />
            <span>{routePinId === selectedPin.id ? t.map.routeMarked : t.map.markRoute}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleDiscovered(selectedPin.id)}
            className={`min-h-[44px] px-4 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
              selectedPin.discovered
                ? 'border-[#22C55E] bg-[#22C55E]/15 text-[#22C55E]'
                : 'border-[#D4AF37]/40 bg-[#151922] text-[#F5F3EE] hover:border-[#D4AF37]'
            }`}
          >
            <CheckCircle2
              className={`w-4 h-4 ${
                selectedPin.discovered ? 'text-[#22C55E]' : 'text-[#9CA3AF]'
              }`}
            />
            <span>{selectedPin.discovered ? t.map.discoveredState : t.map.markDiscovered}</span>
          </button>
        </div>
      </div>
    );
  };

  const renderMapLoadingFallback = () => (
    <div className="w-full h-full min-h-[380px] flex items-center justify-center bg-[#0A0C10] text-xs font-semibold text-[#D4AF37]">
      {isAr ? 'جارٍ تحميل محرك الخريطة...' : 'Loading interactive map engine...'}
    </div>
  );

  if (activeGame.id === 'arma_reforger') {
    return (
      <ErrorBoundary
        inline
        locale={locale}
        title={isAr ? 'خرائط وحاسبة Arma Reforger' : 'Arma Reforger Tactical Atlas'}
        onRetry={() => setArmaRetryKey((prev) => prev + 1)}
      >
        <Suspense fallback={renderMapLoadingFallback()}>
          <ArmaReforgerWorkspace
            key={`arma-${armaRetryKey}`}
            t={t}
            locale={locale}
            games={games}
            activeGameId={activeGame.id}
            onChangeGame={handleGameSwitch}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-[1600px] mx-auto px-3 sm:px-6 py-3 space-y-3 pb-24 md:pb-6"
    >
      {/* INDEPENDENT FILTER & UTILITY BAR OUTSIDE MAP (Never floating over the map, dockable Top ↔ Side) */}
      <section
        draggable
        onDragEnd={() => setFilterDock((prev) => (prev === 'top' ? 'side' : 'top'))}
        aria-label={t.map.filtersTitle}
        className="bg-[#11141B] border border-[#D4AF37]/35 rounded-xl p-3 space-y-2.5"
      >
        {/* Row 1: Game Selector + Search Location + Map Mode Controls + Dock Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            <span
              title={isAr ? 'اسحب أو انقر لتبديل موقع شريط الفلاتر' : 'Drag or click dock toggle'}
              className="hidden sm:flex items-center text-[#D4AF37]/60 cursor-grab shrink-0"
            >
              <GripVertical className="w-4 h-4" />
            </span>

            <label className="sr-only" htmlFor="map-game-select">
              {t.map.activeGame}
            </label>
            <select
              id="map-game-select"
              value={activeGame.id}
              onChange={(e) => handleGameSwitch(e.target.value)}
              className="min-h-[42px] px-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-xs sm:text-sm font-semibold text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {isAr ? g.title.ar : g.title.en}
                </option>
              ))}
            </select>

            {/* Independent Search Location Input */}
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-4 h-4 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim()) setSideTab('directory');
                }}
                placeholder={t.map.searchPins}
                className="w-full min-h-[42px] ps-9 pe-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs sm:text-sm text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {!isOpenGta6 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(['satellite', 'hybrid', 'topographic'] as MapBasemapStyle[]).map((styleKey) => (
                  <button
                    key={styleKey}
                    type="button"
                    onClick={() => setBasemap(styleKey)}
                    className={`min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      basemap === styleKey
                        ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37] font-semibold'
                        : 'bg-[#0A0C10] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{t.map.basemaps[styleKey]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Day / Night Lighting */}
            <button
              type="button"
              onClick={() => setTimeMode((prev) => (prev === 'day' ? 'night' : 'day'))}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                timeMode === 'night'
                  ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/35 hover:border-[#D4AF37]'
              }`}
            >
              {timeMode === 'night' ? (
                <Moon className="w-3.5 h-3.5 text-[#D4AF37]" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[#D4AF37]" />
              )}
              <span>{timeMode === 'night' ? t.map.nightMode : t.map.dayMode}</span>
            </button>

            {/* Regions / Grid Toggle */}
            <button
              type="button"
              onClick={() => setShowRegions((prev) => !prev)}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                showRegions
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#F5F3EE]/85 border-[#D4AF37]/35 hover:border-[#D4AF37]'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>{t.map.regionsToggle}</span>
            </button>

            {/* Flexible Dock Switcher (Desktop: Top Bar ↔ Side Panel without resizing map height) */}
            <button
              type="button"
              onClick={() => setFilterDock((prev) => (prev === 'top' ? 'side' : 'top'))}
              className="hidden lg:flex min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D4AF37]/35 bg-[#0A0C10] text-[#F5F3EE] hover:border-[#D4AF37] items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>
                {filterDock === 'top'
                  ? isAr
                    ? 'نقل للوحة الجانبية'
                    : 'Dock Side'
                  : isAr
                  ? 'إظهار بالأعلى'
                  : 'Dock Top'}
              </span>
            </button>

            {/* Mobile Filter Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              className="lg:hidden min-h-[42px] px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D4AF37]/40 bg-[#0A0C10] text-[#D4AF37] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t.map.filtersToggle}</span>
            </button>

            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => mapControlRef.current?.zoomIn()}
              className="min-h-[42px] min-w-[42px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => mapControlRef.current?.zoomOut()}
              className="min-h-[42px] min-w-[42px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center shrink-0"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={isAr ? 'إعادة ضبط الخريطة' : 'Reset View'}
              onClick={() => mapControlRef.current?.resetNorth()}
              className="min-h-[42px] px-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#D4AF37] hover:border-[#D4AF37] flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{isAr ? 'إعادة ضبط' : 'Reset View'}</span>
            </button>
          </div>
        </div>

        {/* Row 2 (When Docked at Top): Auto-Detected Category Filter Buttons with Real Counts */}
        {filterDock === 'top' && (
          <div className="pt-2 border-t border-[#D4AF37]/20">
            {renderAutoDetectedCategoryChips(true)}
          </div>
        )}
      </section>

      {/* Mobile Filter Drawer (z-9999 modal + z-1000 backdrop so Leaflet never overlaps) */}
      {mobileFilterOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.map.filtersTitle}
          className="lg:hidden fixed inset-0 z-[9999] overflow-y-auto flex items-start justify-center p-3 sm:p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => setMobileFilterOpen(false)}
            className="fixed inset-0 z-[1000] bg-black/80 backdrop-blur-sm"
          />
          <div className="relative z-[9999] w-full max-w-md my-1 bg-[#11141B] border border-[#D4AF37]/50 rounded-2xl p-4 shadow-2xl flex flex-col gap-3 max-h-[calc(100vh-24px)] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-2.5 shrink-0">
              <span className="font-display text-sm font-bold text-[#D4AF37] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" />
                <span>{t.map.filtersTitle}</span>
              </span>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق الفلاتر' : 'Close filters'}
                onClick={() => setMobileFilterOpen(false)}
                className="min-h-[42px] min-w-[42px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/45 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              {renderDirectoryAndFiltersBody()}
            </div>
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE GRID: Locked Map Container (z-index: 1, isolation: isolate) + Fixed Side Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Optional Left Side Filter Panel (only when filterDock === 'side') */}
        {filterDock === 'side' && (
          <aside
            className="hidden lg:flex lg:col-span-3 flex-col bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-3.5 overflow-hidden"
            style={{
              height: 'calc(100vh - 170px)',
              minHeight: '520px',
            }}
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-2.5 mb-3 shrink-0">
              <h2 className="font-display text-sm font-bold text-[#F5F3EE] flex items-center gap-2">
                <ListFilter className="w-4 h-4 text-[#D4AF37]" />
                <span>{t.map.filtersTitle}</span>
              </h2>
              <span className="text-[11px] font-mono-telemetry text-[#D4AF37]">
                {isOpenGta6
                  ? `${gta6FoundCount}/${allGta6Items.length.toLocaleString()}`
                  : `${foundCount}/${totalPublishedForGame.length}`}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              {renderDirectoryAndFiltersBody()}
            </div>
          </aside>
        )}

        {/* LOCKED MAP CONTAINER COLUMN — Strict Isolation & Fixed Dimensions */}
        <div
          className={`${
            filterDock === 'side' ? 'lg:col-span-6' : 'lg:col-span-8'
          } flex flex-col gap-2.5`}
        >
          <div
            data-testid="locked-map-container"
            dir="ltr"
            className="rounded-xl border border-[#D4AF37]/35 bg-[#0A0C10]"
            style={{
              isolation: 'isolate',
              position: 'relative',
              zIndex: 1,
              width: '100%',
              height: 'calc(100vh - 170px)',
              minHeight: '520px',
              overflow: 'hidden',
              contain: 'layout style',
            }}
          >
            {isOpenGta6 ? (
              <ErrorBoundary
                inline
                locale={locale}
                title={isAr ? 'خريطة GTA 6 التفاعلية' : 'GTA 6 Interactive Map'}
                onRetry={() => setGta6RetryKey((prev) => prev + 1)}
              >
                <Suspense fallback={renderMapLoadingFallback()}>
                  <OpenGta6MapCanvas
                    key={`gta6-${gta6RetryKey}`}
                    locale={locale}
                    timeMode={timeMode}
                    showRegions={showRegions}
                    center={flyTarget}
                    flyNonce={flyTarget.nonce}
                    items={filteredGta6Items}
                    labels={gta6Dataset?.labels ?? []}
                    discoveredIds={gta6DiscoveredIds}
                    selectedItem={selectedGta6Item}
                    routeTargetItem={routeGta6Target}
                    customOverlay={activeCustomOverlay}
                    onSelectItem={(id) => {
                      setSelectedGta6Id(id);
                      setSideTab('details');
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        setMobileDetailsOpen(true);
                      }
                    }}
                    onViewportTelemetry={setTelemetry}
                    mapControlRef={mapControlRef}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <ErrorBoundary
                inline
                locale={locale}
                title={isAr ? activeGame.title.ar : activeGame.title.en}
                onRetry={() => setTacticalRetryKey((prev) => prev + 1)}
              >
                <Suspense fallback={renderMapLoadingFallback()}>
                  <TacticalMapCanvas
                    key={`tac-${tacticalRetryKey}`}
                    locale={locale}
                    basemap={basemap}
                    timeMode={timeMode}
                    showRegions={showRegions}
                    is3D={false}
                    gameMapImage={activeGame.defaultMap.satelliteImage}
                    gameTopoImage={activeGame.defaultMap.topoImage}
                    sectors={activeGame.defaultMap.sectors}
                    center={flyTarget}
                    flyNonce={flyTarget.nonce}
                    pins={gamePins}
                    earthSources={gameSources}
                    customOverlay={activeCustomOverlay}
                    selectedPinId={selectedPin?.id ?? null}
                    routeTargetPin={routeTargetPin}
                    onSelectPin={(id) => {
                      setSelectedPinId(id);
                      setSideTab('details');
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        setMobileDetailsOpen(true);
                      }
                    }}
                    onViewportTelemetry={setTelemetry}
                    mapControlRef={mapControlRef}
                  />
                </Suspense>
              </ErrorBoundary>
            )}
          </div>

          {/* Telemetry Readout + Required Attribution Below Locked Map Frame */}
          <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-telemetry text-[#9CA3AF]">
            <span>
              {activeCustomOverlay
                ? `${t.map.telemetryReady} · ${activeCustomOverlay.name}`
                : t.map.telemetryReady}
            </span>
            <div dir="ltr" className="flex items-center gap-4 text-[#F5F3EE] tabular-nums">
              <span>X {telemetry.lng.toFixed(0)}</span>
              <span>Y {telemetry.lat.toFixed(0)}</span>
              <span className="text-[#D4AF37]">Z {telemetry.zoom.toFixed(1)}</span>
            </div>
          </div>

          {isOpenGta6 && (
            <div className="text-center text-[11px] text-[#9CA3AF] tracking-wide flex flex-wrap items-center justify-center gap-2">
              <span>Map data: Open GTA 6 Map (CC BY 4.0)</span>
              {allGta6Items.length > 0 && (
                <span className="text-[#D4AF37]">
                  ·{' '}
                  {isAr
                    ? `أبرز المواقع ${activeGame.communityPulse.mappedPins.toLocaleString()} / إجمالي المواقع ${allGta6Items.length.toLocaleString()}`
                    : `Highlighted ${activeGame.communityPulse.mappedPins.toLocaleString()} / Total ${allGta6Items.length.toLocaleString()} locations`}
                </span>
              )}
            </div>
          )}
        </div>

        {/* FIXED SIDE DETAILS & INTEL PANEL (Desktop — exact same locked height, internal scroll) */}
        <aside
          className={`hidden lg:flex ${
            filterDock === 'side' ? 'lg:col-span-3' : 'lg:col-span-4'
          } flex-col bg-[#11141B] border border-[#D4AF37]/30 rounded-xl overflow-hidden`}
          style={{
            height: 'calc(100vh - 170px)',
            minHeight: '520px',
          }}
        >
          {/* Side Panel Header Tabs: Pin Details | Results & Sub-Filters */}
          <div className="p-2.5 border-b border-[#D4AF37]/20 grid grid-cols-2 gap-2 shrink-0 bg-[#0A0C10]/60">
            <button
              type="button"
              onClick={() => setSideTab('details')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                sideTab === 'details'
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#11141B] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{isAr ? 'تفاصيل الموقع' : 'Pin Details'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSideTab('directory')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                sideTab === 'directory'
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#11141B] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>
                {isAr ? 'النتائج' : 'Results'} (
                {isOpenGta6
                  ? filteredGta6Items.length.toLocaleString()
                  : gamePins.length.toLocaleString()}
                )
              </span>
            </button>
          </div>

          {sideTab === 'details' ? (
            renderDesktopDossierBody()
          ) : (
            <div className="flex-1 p-3.5 min-h-0 overflow-hidden">
              {renderDirectoryAndFiltersBody()}
            </div>
          )}
        </aside>
      </div>

      {/* MOBILE COMPACT QUICK-VIEW BAR (stays cleanly below map; opens z-[9999] Elevated Details Modal) */}
      {(isOpenGta6 ? selectedGta6Item : selectedPin) && (
        <section className="lg:hidden bg-[#11141B] border border-[#D4AF37]/45 rounded-xl p-3 flex items-center justify-between gap-3">
          {isOpenGta6 && selectedGta6Item ? (
            <>
              <div className="min-w-0 flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#D4AF37]/40 bg-[#0A0C10] shrink-0">
                  <SafeImage
                    src={selectedGta6PreviewSrc}
                    alt={isAr ? selectedGta6Item.nameAr : selectedGta6Item.name}
                    compact
                    fallbackIcon={<span className="text-lg">{selectedGta6Item.icon}</span>}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#D4AF37] font-mono-telemetry truncate">
                    {selectedGta6Item.icon}{' '}
                    {getGta6KindLabel(selectedGta6Item.kind, selectedGta6Item.kindLabel, locale)}
                  </div>
                  <h3 className="font-display text-sm font-bold text-[#F5F3EE] truncate">
                    {isAr ? selectedGta6Item.nameAr : selectedGta6Item.name}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDetailsOpen(true)}
                className="min-h-[42px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold whitespace-nowrap shrink-0"
              >
                {isAr ? 'التفاصيل' : 'Details'}
              </button>
            </>
          ) : (
            selectedPin && (
              <>
                <div className="min-w-0 flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#D4AF37]/40 bg-[#0A0C10] shrink-0">
                    <SafeImage
                      src={selectedPreviewSrc}
                      alt={isAr ? selectedPin.title.ar : selectedPin.title.en}
                      compact
                      fallbackIcon={
                        <TacticalCategoryIcon category={selectedPin.category} className="w-5 h-5" />
                      }
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#D4AF37] font-mono-telemetry truncate">
                      {t.map.categories[selectedPin.category]} · {selectedPin.sectorLabel}
                    </div>
                    <h3 className="font-display text-sm font-bold text-[#F5F3EE] truncate">
                      {isAr ? selectedPin.title.ar : selectedPin.title.en}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDetailsOpen(true)}
                  className="min-h-[42px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {isAr ? 'التفاصيل' : 'Details'}
                </button>
              </>
            )
          )}
        </section>
      )}

      {/* MOBILE ELEVATED PIN DETAILS MODAL (z-9999 + Backdrop z-1000 + Top X Close Button) */}
      {mobileDetailsOpen && (isOpenGta6 ? selectedGta6Item : selectedPin) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'تفاصيل الموقع السري' : 'Location Details'}
          className="lg:hidden fixed inset-0 z-[9999] overflow-y-auto flex items-end sm:items-center justify-center p-2.5 sm:p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => setMobileDetailsOpen(false)}
            className="fixed inset-0 z-[1000] bg-black/80 backdrop-blur-sm"
          />
          <div className="relative z-[9999] w-full max-w-md bg-[#11141B] border border-[#D4AF37]/50 rounded-2xl shadow-2xl overflow-hidden max-h-[calc(100vh-24px)] flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#D4AF37]/20 bg-[#0A0C10]/80 shrink-0">
              <span className="font-display text-sm font-bold text-[#D4AF37] truncate">
                {isOpenGta6 && selectedGta6Item
                  ? `${selectedGta6Item.icon} ${isAr ? selectedGta6Item.nameAr : selectedGta6Item.name}`
                  : selectedPin
                  ? isAr
                    ? selectedPin.title.ar
                    : selectedPin.title.en
                  : ''}
              </span>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق التفاصيل' : 'Close details'}
                onClick={() => setMobileDetailsOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg bg-[#11141B] border border-[#D4AF37]/45 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderDesktopDossierBody()}
          </div>
        </div>
      )}
    </div>
  );
};
