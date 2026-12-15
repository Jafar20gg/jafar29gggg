import React, { useState } from 'react';
import { 
  Crosshair, 
  Target, 
  RotateCcw, 
  Maximize2, 
  Layers, 
  Calculator, 
  Copy, 
  Check, 
  ChevronUp, 
  ChevronDown,
  Wind,
  Plus,
  Minus
} from 'lucide-react';
import { BallisticSolution, WeaponConfig, MapLayerType, TerrainConfig, WeatherSettings } from '../types';
import { TRANSLATIONS } from '../i18n/tacticalTranslations';

interface MobileBottomBarProps {
  solution: BallisticSolution;
  selectedWeapon: WeaponConfig;
  selectedCharge: number;
  onSelectCharge: (charge: number) => void;
  weapons: WeaponConfig[];
  onSelectWeapon: (w: WeaponConfig) => void;
  gunPos: { x: number; z: number; alt: number };
  targetPos: { x: number; z: number; alt: number };
  onGunChange: (pos: { x: number; z: number; alt: number }) => void;
  onTargetChange: (pos: { x: number; z: number; alt: number }) => void;
  terrain: TerrainConfig;
  activeLayer: MapLayerType;
  onLayerChange: (layer: MapLayerType) => void;
  placementMode: 'none' | 'gun' | 'target';
  onSetPlacementMode: (mode: 'none' | 'gun' | 'target') => void;
  canUndo: boolean;
  onUndo: () => void;
  onFitMission: () => void;
  onToggleFullPanel: () => void;
  isFullPanelOpen: boolean;
  weather?: WeatherSettings;
  lang: 'en' | 'ar';
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  solution,
  selectedWeapon,
  selectedCharge,
  onSelectCharge,
  weapons,
  onSelectWeapon,
  targetPos,
  onTargetChange,
  terrain,
  activeLayer,
  onLayerChange,
  placementMode,
  onSetPlacementMode,
  canUndo,
  onUndo,
  onFitMission,
  onToggleFullPanel,
  isFullPanelOpen,
  lang,
}) => {
  const [isCardExpanded, setIsCardExpanded] = useState(false);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [copied, setCopied] = useState(false);

  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const isSoviet = selectedWeapon.milSystem === 'SOVIET';

  const formatMils = (mils: number | null): string => {
    if (mils === null) return '----';
    if (isSoviet) {
      const tens = Math.floor(mils / 100);
      const ones = Math.round(mils % 100);
      return `${String(tens).padStart(2, '0')}-${String(ones).padStart(2, '0')}`;
    }
    return `${Math.round(mils)}`;
  };

  const copyCallout = () => {
    const azText = `${formatMils(solution.azimuthMils)} (${solution.azimuthDeg.toFixed(1)}°)`;
    const elText = solution.elevationMils !== null 
      ? `${formatMils(solution.elevationMils)} (${solution.elevationDeg?.toFixed(1)}°)`
      : 'OUT OF RANGE';
    const dhText = solution.heightDifference >= 0 ? `+${solution.heightDifference}m` : `${solution.heightDifference}m`;
    const tofText = solution.timeOfFlight !== null ? `${solution.timeOfFlight}s` : '---';

    const text = `[FIRE MISSION - ${terrain.name.toUpperCase()}] ${selectedWeapon.name} | RING: ${solution.charge} | AZ: ${azText} | EL: ${elText} | RNG: ${solution.horizontalDistance}m (ΔH: ${dhText}) | TOF: ${tofText}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAltChange = (delta: number) => {
    onTargetChange({
      ...targetPos,
      alt: Math.max(0, targetPos.alt + delta),
    });
  };

  const statusColor = solution.inRange ? 'border-emerald-500/60 shadow-emerald-950/40' : 'border-amber-500/60 shadow-amber-950/40';

  return (
    <div className="lg:hidden absolute bottom-0 left-0 right-0 z-[1002] pointer-events-none flex flex-col justify-end">
      {/* 1. Quick Layer Switcher Floating Popover */}
      {showLayerMenu && (
        <div className="pointer-events-auto mx-3 mb-2 p-2 bg-slate-900/95 backdrop-blur-md border border-slate-700 rounded-xl shadow-2xl flex items-center justify-around gap-1 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <button
            onClick={() => {
              onLayerChange('topo');
              setShowLayerMenu(false);
            }}
            className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
              activeLayer === 'topo' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            {isAr ? 'طوبوغرافي' : 'Topographic'}
          </button>
          {terrain.layers.sat && (
            <button
              onClick={() => {
                onLayerChange('sat');
                setShowLayerMenu(false);
              }}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                activeLayer === 'sat' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {isAr ? 'قمر صناعي' : 'Satellite'}
            </button>
          )}
          {terrain.layers.drawn && (
            <button
              onClick={() => {
                onLayerChange('drawn');
                setShowLayerMenu(false);
              }}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                activeLayer === 'drawn' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {isAr ? 'مرسوم' : 'Tactical Drawn'}
            </button>
          )}
        </div>
      )}

      {/* 2. Floating Compact / Expandable Results Card (Phase 6 Requirement) */}
      <div className="pointer-events-auto mx-2 sm:mx-3 mb-1.5">
        <div className={`bg-[#0B1018]/95 backdrop-blur-xl border ${statusColor} rounded-2xl shadow-2xl p-2.5 transition-all text-slate-200 select-none`}>
          {/* Top Bar: Weapon Title, In-Range status, Copy & Expand Toggle */}
          <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-white/10">
            <div className="flex items-center gap-1.5 overflow-hidden">
              <span className="text-[10px] font-bold text-amber-300 font-mono truncate">
                {selectedWeapon.shortName || selectedWeapon.name}
              </span>
              <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${
                solution.inRange ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              }`}>
                {solution.inRange ? (isAr ? 'جاهز' : 'READY') : (isAr ? 'خارج المدى' : 'OUT RANGE')}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={copyCallout}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-bold transition-all"
                title={t.copyMission}
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? (isAr ? 'تم النسخ' : 'COPIED') : (isAr ? 'نسخ' : 'COPY')}</span>
              </button>

              <button
                onClick={() => setIsCardExpanded((v) => !v)}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all"
                title={isCardExpanded ? t.collapsePanel : t.expandPanel}
              >
                {isCardExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Core Numerical Firing Metrics */}
          <div className="grid grid-cols-4 gap-1.5 pt-2 text-center font-mono tabular-nums">
            {/* Azimuth */}
            <div className="bg-[#101826]/90 border border-white/10 rounded-xl p-1">
              <span className="text-[9px] text-slate-400 uppercase font-sans block">{isAr ? 'السمت AZ' : 'AZIMUTH'}</span>
              <span className="text-xs sm:text-sm font-bold text-amber-300 block tracking-tight">
                {formatMils(solution.azimuthMils)}
              </span>
              <span className="text-[9px] text-slate-400 block">{solution.azimuthDeg.toFixed(1)}°</span>
            </div>

            {/* Elevation */}
            <div className="bg-[#101826]/90 border border-white/10 rounded-xl p-1">
              <span className="text-[9px] text-slate-400 uppercase font-sans block">{isAr ? 'الارتفاع EL' : 'ELEVATION'}</span>
              <span className="text-xs sm:text-sm font-bold text-emerald-400 block tracking-tight">
                {formatMils(solution.elevationMils)}
              </span>
              <span className="text-[9px] text-slate-400 block">
                {solution.elevationDeg !== null ? `${solution.elevationDeg.toFixed(1)}°` : '---'}
              </span>
            </div>

            {/* Range */}
            <div className="bg-[#101826]/90 border border-white/10 rounded-xl p-1">
              <span className="text-[9px] text-slate-400 uppercase font-sans block">{isAr ? 'المسافة RNG' : 'RANGE'}</span>
              <span className="text-xs sm:text-sm font-bold text-white block tracking-tight">
                {solution.horizontalDistance}m
              </span>
              <span className="text-[9px] text-slate-400 block">
                ΔH: {solution.heightDifference >= 0 ? `+${solution.heightDifference}` : solution.heightDifference}m
              </span>
            </div>

            {/* Flight Time / Charge Ring */}
            <div className="bg-[#101826]/90 border border-white/10 rounded-xl p-1">
              <span className="text-[9px] text-slate-400 uppercase font-sans block">{isAr ? 'الشحنة / TOF' : 'RING / TOF'}</span>
              <span className="text-xs sm:text-sm font-bold text-emerald-300 block tracking-tight">
                R{solution.charge}
              </span>
              <span className="text-[9px] text-slate-400 block">
                {solution.timeOfFlight !== null ? `${solution.timeOfFlight}s` : '---'}
              </span>
            </div>
          </div>

          {/* Expandable Controls Drawer */}
          {isCardExpanded && (
            <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-2 animate-in fade-in duration-150">
              {/* Quick Weapon Switch */}
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="text-slate-400 font-sans text-[10px]">{isAr ? 'السلاح:' : 'Weapon:'}</span>
                <div className="flex gap-1 overflow-x-auto pb-0.5">
                  {weapons.slice(0, 3).map((w) => (
                    <button
                      key={w.id}
                      onClick={() => onSelectWeapon(w)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap transition-all ${
                        selectedWeapon.id === w.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {w.shortName || w.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Altitude Quick Stepper */}
              <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/60 p-1.5 rounded-lg border border-slate-800/60">
                <span className="text-slate-400 font-sans text-[10px]">{isAr ? 'ارتفاع الهدف (متر):' : 'Target Alt:'}</span>
                <div className="flex items-center gap-1.5 font-mono">
                  <button
                    onClick={() => handleAltChange(-10)}
                    className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                    title="-10m"
                  >
                    -10
                  </button>
                  <button
                    onClick={() => handleAltChange(-2)}
                    className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                    title="-2m"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="px-2 font-bold text-white text-xs">{targetPos.alt}m</span>
                  <button
                    onClick={() => handleAltChange(2)}
                    className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                    title="+2m"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => handleAltChange(10)}
                    className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                    title="+10m"
                  >
                    +10
                  </button>
                </div>
              </div>

              {/* Charge Ring Selector */}
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="text-slate-400 font-sans text-[10px]">{isAr ? 'حلقة الشحنة:' : 'Charge Ring:'}</span>
                <div className="flex gap-1 font-mono">
                  <button
                    onClick={() => onSelectCharge(-1)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      selectedCharge === -1 ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    AUTO
                  </button>
                  {[0, 1, 2, 3, 4].map((c) => (
                    <button
                      key={c}
                      onClick={() => onSelectCharge(c)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        selectedCharge === c ? 'bg-sky-500 text-slate-950' : 'bg-slate-900 text-slate-300'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              {/* Warning guidance if any */}
              {solution.warning && (
                <div className="text-[10px] text-amber-300 bg-amber-950/40 border border-amber-800/60 p-1.5 rounded text-center">
                  {solution.warning}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. Mobile Bottom Action Toolbar (Phase 5 & Phase 6 Core Requirement) */}
      <div
        className="pointer-events-auto bg-[#0B1018]/95 backdrop-blur-xl border-t border-white/10 px-2 py-2 flex items-center justify-around gap-1 select-none shadow-2xl pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
        dir={isAr ? 'rtl' : 'ltr'}
      >
        {/* Set Gun Location Button */}
        <button
          onClick={() => onSetPlacementMode(placementMode === 'gun' ? 'none' : 'gun')}
          className={`flex-1 py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
            placementMode === 'gun'
              ? 'bg-amber-400 text-[#0B1018] font-bold shadow-lg scale-105'
              : 'text-amber-300 hover:bg-white/[0.06] active:scale-95'
          }`}
          title={isAr ? 'تثبيت موقع المدفع' : 'Set Gun Position'}
        >
          <Crosshair className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">{isAr ? 'المدفع' : 'Gun'}</span>
        </button>

        {/* Set Target Location Button */}
        <button
          onClick={() => onSetPlacementMode(placementMode === 'target' ? 'none' : 'target')}
          className={`flex-1 py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
            placementMode === 'target'
              ? 'bg-red-500 text-white font-bold shadow-lg scale-105'
              : 'text-red-400 hover:bg-white/[0.06] active:scale-95'
          }`}
          title={isAr ? 'تثبيت موقع الهدف' : 'Set Target Position'}
        >
          <Target className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">{isAr ? 'الهدف' : 'Target'}</span>
        </button>

        {/* Undo Button (Phase 5 Requirement) */}
        <button
          onClick={onUndo}
          disabled={!canUndo}
          className={`flex-1 py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
            canUndo
              ? 'text-amber-400 hover:bg-white/[0.06] active:scale-95'
              : 'text-slate-600 opacity-40 cursor-not-allowed'
          }`}
          title={isAr ? 'تراجع عن آخر حركة' : 'Undo Last Movement'}
        >
          <RotateCcw className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">{isAr ? 'تراجع' : 'Undo'}</span>
        </button>

        {/* Fit Mission View Button (Phase 5 Requirement) */}
        <button
          onClick={onFitMission}
          className="flex-1 py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-slate-300 hover:bg-white/[0.06] active:scale-95 transition-all"
          title={isAr ? 'عرض الهاون والهدف معاً' : 'Fit Gun & Target to Screen'}
        >
          <Maximize2 className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">{isAr ? 'توسيط' : 'Fit'}</span>
        </button>

        {/* Layers Selector Popover Toggle */}
        <button
          onClick={() => setShowLayerMenu((v) => !v)}
          className={`flex-1 py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
            showLayerMenu ? 'bg-white/10 text-amber-300' : 'text-slate-300 hover:bg-white/[0.06] active:scale-95'
          }`}
          title={isAr ? 'طبقات الخريطة' : 'Map Layers'}
        >
          <Layers className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">{isAr ? 'الطبقات' : 'Layers'}</span>
        </button>

        {/* Calculator / Full FCS Drawer Toggle */}
        <button
          onClick={onToggleFullPanel}
          className={`flex-1 py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
            isFullPanelOpen
              ? 'bg-emerald-500 text-[#0B1018] font-bold shadow-lg'
              : 'text-emerald-400 hover:bg-white/[0.06] active:scale-95'
          }`}
          title={isAr ? 'فتح الحاسبة الشاملة' : 'Toggle Full Calculator'}
        >
          <Calculator className="w-4 h-4" />
          <span className="text-[10px] font-medium leading-none">{isAr ? 'الحاسبة' : 'Calc'}</span>
        </button>
      </div>
    </div>
  );
};
