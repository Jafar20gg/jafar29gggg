import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Crosshair,
  Layers,
  Minus,
  Navigation,
  Plus,
  Search,
} from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type {
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  MapBasemapStyle,
  PinCategory,
  TacticalPin,
} from '../types';
import { TacticalMapCanvas } from './TacticalMapCanvas';

interface TacticalMapWorkspaceProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  activeGameId: string;
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
  onChangeGame: (gameId: string) => void;
  onToggleDiscovered: (pinId: string) => void;
}

const PIN_CATEGORIES: Array<'all' | PinCategory> = [
  'all',
  'car',
  'gold',
  'treasure',
  'tactical',
];

export const TacticalMapWorkspace: React.FC<TacticalMapWorkspaceProps> = ({
  t,
  locale,
  games,
  activeGameId,
  pins,
  earthSources,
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

  const [basemap, setBasemap] = useState<MapBasemapStyle>('satellite');
  const [is3D, setIs3D] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PinCategory>('all');
  const [discoveredOnly, setDiscoveredOnly] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [routePinId, setRoutePinId] = useState<string | null>(null);
  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    nonce: number;
  }>(() => ({
    lat: activeGame.defaultMap.lat,
    lng: activeGame.defaultMap.lng,
    zoom: activeGame.defaultMap.zoom,
    nonce: 1,
  }));
  const [telemetry, setTelemetry] = useState({
    lat: activeGame.defaultMap.lat,
    lng: activeGame.defaultMap.lng,
    zoom: activeGame.defaultMap.zoom,
  });
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(true);

  const gameSources = useMemo(
    () => earthSources.filter((s) => s.gameId === activeGame.id),
    [earthSources, activeGame.id],
  );

  const gamePins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pins.filter((p) => {
      if (p.gameId !== activeGame.id || p.status !== 'published') return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (discoveredOnly && !p.discovered) return false;
      if (!q) return true;
      return (
        p.title.ar.toLowerCase().includes(q) ||
        p.title.en.toLowerCase().includes(q) ||
        p.sectorLabel.toLowerCase().includes(q)
      );
    });
  }, [pins, activeGame.id, categoryFilter, discoveredOnly, searchQuery]);

  const selectedPin = useMemo(
    () => gamePins.find((p) => p.id === selectedPinId) || gamePins[0] || null,
    [gamePins, selectedPinId],
  );

  const routeTargetPin = useMemo(
    () => gamePins.find((p) => p.id === routePinId) || null,
    [gamePins, routePinId],
  );

  const handleGameSwitch = (newGameId: string) => {
    onChangeGame(newGameId);
    const nextGame = games.find((g) => g.id === newGameId);
    if (nextGame) {
      setSelectedPinId(null);
      setRoutePinId(null);
      setFlyTarget((prev) => ({
        lat: nextGame.defaultMap.lat,
        lng: nextGame.defaultMap.lng,
        zoom: nextGame.defaultMap.zoom,
        nonce: prev.nonce + 1,
      }));
    }
  };

  const handleJumpToPin = (pin: TacticalPin) => {
    setSelectedPinId(pin.id);
    setFlyTarget((prev) => ({
      lat: pin.lat,
      lng: pin.lng,
      zoom: 15.2,
      nonce: prev.nonce + 1,
    }));
  };

  return (
    <div className="max-w-[1520px] mx-auto px-3 sm:px-6 py-4 space-y-4 pb-24 md:pb-8">
      {/* Dedicated Top Map Utility Bar — Zero Overlapping Controls */}
      <div className="bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="map-game-select">
            {t.map.activeGame}
          </label>
          <select
            id="map-game-select"
            value={activeGame.id}
            onChange={(e) => handleGameSwitch(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-sm font-semibold text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
          >
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {isAr ? g.title.ar : g.title.en}
              </option>
            ))}
          </select>

          {/* Satellite / Hybrid / Topographic Basemap Switcher */}
          <div className="flex items-center gap-2">
            {(['satellite', 'hybrid', 'topographic'] as MapBasemapStyle[]).map((styleKey) => (
              <button
                key={styleKey}
                type="button"
                onClick={() => setBasemap(styleKey)}
                className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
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
        </div>

        {/* Camera Perspective & Navigation Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setIs3D((prev) => !prev)}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs sm:text-sm font-bold border transition-colors whitespace-nowrap ${
              is3D
                ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/40'
            }`}
          >
            {is3D ? t.map.perspective3d : t.map.perspective2d}
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => mapControlRef.current?.zoomIn()}
            className="min-h-[44px] min-w-[44px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => mapControlRef.current?.zoomOut()}
            className="min-h-[44px] min-w-[44px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Reset Compass"
            onClick={() => mapControlRef.current?.resetNorth()}
            className="min-h-[44px] min-w-[44px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#D4AF37] hover:border-[#D4AF37] flex items-center justify-center"
          >
            <Compass className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Screen 10 Mobile Horizontal Category Strip */}
      <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1">
        {PIN_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
              categoryFilter === cat
                ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                : 'bg-[#11141B] text-[#F5F3EE] border-[#D4AF37]/25'
            }`}
          >
            {t.map.categories[cat]}
          </button>
        ))}
      </div>

      {/* Screens 07 & 08: 3-Column Desktop Tactical Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Panel: Tactical Filters & Pins List (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
            <h2 className="font-display text-base font-bold text-[#F5F3EE]">
              {t.map.filtersTitle}
            </h2>
            <span className="text-xs font-mono-telemetry text-[#D4AF37]">
              {gamePins.length}
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.map.searchPins}
              className="w-full min-h-[44px] ps-9 pe-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {PIN_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
                }`}
              >
                {t.map.categories[cat]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDiscoveredOnly((prev) => !prev)}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border flex items-center justify-between transition-colors ${
              discoveredOnly
                ? 'bg-[#22C55E]/15 border-[#22C55E] text-[#22C55E]'
                : 'bg-[#0A0C10] border-[#D4AF37]/25 text-[#9CA3AF]'
            }`}
          >
            <span>{discoveredOnly ? t.map.discoveredOnly : t.map.showAll}</span>
            <CheckCircle2 className="w-4 h-4" />
          </button>

          {/* Pin Results with Jump Action */}
          <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[380px] pe-1">
            {gamePins.map((pin) => {
              const active = selectedPin?.id === pin.id;
              return (
                <div
                  key={pin.id}
                  className={`p-3 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#151922] border-[#D4AF37]'
                      : 'bg-[#0A0C10] border-[#D4AF37]/20 hover:border-[#D4AF37]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleJumpToPin(pin)}
                    className="text-start min-w-0 flex-1"
                  >
                    <div className="text-xs text-[#D4AF37] font-mono-telemetry">
                      {t.map.categories[pin.category]} · {pin.sectorLabel}
                    </div>
                    <div className="text-sm font-semibold text-[#F5F3EE] truncate">
                      {isAr ? pin.title.ar : pin.title.en}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpToPin(pin)}
                    className="min-h-[44px] px-3 rounded-lg bg-[#11141B] border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] transition-colors shrink-0"
                  >
                    {t.map.jumpTo}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Earth Studio Layers Summary */}
          {gameSources.length > 0 && (
            <div className="border-t border-[#D4AF37]/20 pt-3 space-y-2">
              <div className="text-xs font-semibold text-[#9CA3AF]">
                {t.map.earthSources} ({gameSources.length})
              </div>
              {gameSources.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => mapControlRef.current?.fitBounds(src.bounds)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/25 hover:border-[#D4AF37] text-start text-xs text-[#F5F3EE] flex items-center justify-between gap-2"
                >
                  <span className="truncate">{src.name}</span>
                  <span className="font-mono-telemetry text-[#D4AF37] shrink-0">
                    {src.featureCount}
                  </span>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Center: MapLibre Satellite / Earth Studio Canvas */}
        <div className="lg:col-span-6 flex flex-col gap-3 min-h-[460px] lg:min-h-[620px]">
          <div className="flex-1">
            <TacticalMapCanvas
              locale={locale}
              basemap={basemap}
              is3D={is3D}
              center={flyTarget}
              flyNonce={flyTarget.nonce}
              pins={gamePins}
              earthSources={gameSources}
              selectedPinId={selectedPin?.id ?? null}
              routeTargetPin={routeTargetPin}
              onSelectPin={(id) => setSelectedPinId(id)}
              onViewportTelemetry={setTelemetry}
              mapControlRef={mapControlRef}
            />
          </div>

          {/* Bottom Telemetry Readout */}
          <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-telemetry text-[#9CA3AF]">
            <span>{t.map.telemetryReady}</span>
            <div className="flex items-center gap-4 text-[#F5F3EE]">
              <span>LAT {telemetry.lat.toFixed(4)}</span>
              <span>LNG {telemetry.lng.toFixed(4)}</span>
              <span className="text-[#D4AF37]">Z {telemetry.zoom.toFixed(1)}</span>
            </div>
          </div>
        </div>

        {/* Right Panel (Desktop): Objective Details Card */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-5">
          <div className="border-b border-[#D4AF37]/20 pb-3">
            <h2 className="font-display text-base font-bold text-[#F5F3EE]">
              {t.map.objectiveDetails}
            </h2>
          </div>

          {selectedPin ? (
            <div className="space-y-4 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div>
                  <div className="text-xs text-[#D4AF37] font-mono-telemetry">
                    {t.map.categories[selectedPin.category]} · {selectedPin.sectorLabel}
                  </div>
                  <h3 className="font-display text-xl font-bold text-[#F5F3EE] mt-1">
                    {isAr ? selectedPin.title.ar : selectedPin.title.en}
                  </h3>
                </div>

                <p className="text-sm text-[#9CA3AF] leading-relaxed">
                  {isAr ? selectedPin.description.ar : selectedPin.description.en}
                </p>

                <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3.5 space-y-2 text-xs font-mono-telemetry">
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">{t.map.coordinates}</span>
                    <span className="text-[#F5F3EE]">
                      {selectedPin.lat.toFixed(5)}, {selectedPin.lng.toFixed(5)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">{t.map.sector}</span>
                    <span className="text-[#D4AF37]">{selectedPin.sectorLabel}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setRoutePinId((prev) => (prev === selectedPin.id ? null : selectedPin.id))
                  }
                  className={`min-h-[46px] px-4 py-2.5 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                    routePinId === selectedPin.id
                      ? 'bg-[#22C55E] text-[#0A0C10]'
                      : 'bg-[#D4AF37] text-[#0A0C10] hover:bg-[#e2be4b]'
                  }`}
                >
                  <Navigation className="w-4 h-4" />
                  <span>
                    {routePinId === selectedPin.id ? t.map.routeMarked : t.map.markRoute}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleDiscovered(selectedPin.id)}
                  className="min-h-[46px] px-4 py-2.5 rounded-lg border border-[#D4AF37]/40 bg-[#151922] text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center gap-2 transition-colors"
                >
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      selectedPin.discovered ? 'text-[#22C55E]' : 'text-[#9CA3AF]'
                    }`}
                  />
                  <span>
                    {selectedPin.discovered ? t.map.discoveredState : t.map.markDiscovered}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-sm text-[#9CA3AF] gap-3">
              <Crosshair className="w-8 h-8 text-[#D4AF37]/60" />
              <p>{t.map.selectPinHint}</p>
            </div>
          )}
        </aside>
      </div>

      {/* Screen 10 Mobile Slide-Up Bottom Sheet (Non-Overlapping) */}
      {selectedPin && (
        <section className="lg:hidden bg-[#11141B] border border-[#D4AF37]/40 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-[#D4AF37] font-mono-telemetry">
                {t.map.categories[selectedPin.category]} · {selectedPin.sectorLabel}
              </div>
              <h3 className="font-display text-base font-bold text-[#F5F3EE] truncate">
                {isAr ? selectedPin.title.ar : selectedPin.title.en}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setMobileSheetExpanded((v) => !v)}
              className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-semibold text-[#D4AF37] shrink-0"
            >
              {mobileSheetExpanded ? '−' : '+'}
            </button>
          </div>

          {mobileSheetExpanded && (
            <div className="space-y-3">
              <div className="text-xs font-mono-telemetry text-[#9CA3AF]">
                {selectedPin.lat.toFixed(5)}, {selectedPin.lng.toFixed(5)}
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                {isAr ? selectedPin.description.ar : selectedPin.description.en}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setRoutePinId((prev) => (prev === selectedPin.id ? null : selectedPin.id))
                  }
                  className="min-h-[44px] px-3 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>{routePinId === selectedPin.id ? t.map.routeMarked : t.map.markRoute}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleDiscovered(selectedPin.id)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D4AF37]/40 bg-[#0A0C10] text-xs font-semibold text-[#F5F3EE] flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      selectedPin.discovered ? 'text-[#22C55E]' : 'text-[#9CA3AF]'
                    }`}
                  />
                  <span>
                    {selectedPin.discovered ? t.map.discoveredState : t.map.markDiscovered}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
