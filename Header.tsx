import React from 'react';
import { TerrainId, TerrainConfig, WeaponConfig, BallisticSolution, InterfaceVisibilitySettings } from '../types';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Crosshair,
  Map as MapIcon,
} from 'lucide-react';

interface HeaderProps {
  terrains: Record<TerrainId, TerrainConfig>;
  activeTerrainId: TerrainId;
  onSelectTerrain: (id: TerrainId) => void;
  solution?: BallisticSolution;
  selectedWeapon?: WeaponConfig;
  lang: 'en' | 'ar';
  visibility?: InterfaceVisibilitySettings;
  onBack?: () => void;
  onOpenGameHub?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  terrains,
  activeTerrainId,
  onSelectTerrain,
  solution,
  selectedWeapon,
  lang,
  visibility,
  onBack,
  onOpenGameHub,
}) => {
  const isSoviet = selectedWeapon?.milSystem === 'SOVIET';
  const menuPos = visibility?.menuButtonPosition || 'top-right';
  const isAr = lang === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const azMilFormatted = solution
    ? (isSoviet
        ? `${String(Math.floor(solution.azimuthMils / 100)).padStart(2, '0')}-${String(solution.azimuthMils % 100).padStart(2, '0')}`
        : `${solution.azimuthMils}`)
    : '----';

  const elMilFormatted = solution && solution.elevationMils !== null
    ? (isSoviet
        ? `${String(Math.floor(solution.elevationMils / 100)).padStart(2, '0')}-${String(solution.elevationMils % 100).padStart(2, '0')}`
        : `${solution.elevationMils}`)
    : '----';

  return (
    <header
      className="h-14 bg-[#0B1018]/95 backdrop-blur-xl border-b border-white/10 px-2.5 sm:px-4 flex items-center justify-between z-10 shrink-0 gap-2"
      style={{
        paddingRight: menuPos === 'top-right' ? 60 : undefined,
        paddingLeft: menuPos === 'top-left' ? 60 : undefined,
      }}
    >
      {/* Back + Brand & Title */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={isAr ? 'العودة للرئيسية' : 'Back Home'}
            className="h-9 px-2.5 sm:px-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-200 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors text-xs font-bold"
          >
            <BackIcon className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{isAr ? 'الرئيسية' : 'Home'}</span>
          </button>
        )}
        <div className="w-8 h-8 rounded-xl bg-amber-400/10 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
          <Crosshair className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {onOpenGameHub ? (
              <button
                type="button"
                onClick={onOpenGameHub}
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold tracking-tight text-white hover:text-amber-300 transition-colors cursor-pointer truncate"
              >
                <span className="truncate font-mono uppercase">
                  Arma Reforger <span className="text-amber-400">FCS</span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ) : (
              <h1 className="text-xs sm:text-sm font-bold tracking-wider text-white font-mono uppercase truncate">
                Arma Reforger <span className="text-amber-400">FCS</span>
              </h1>
            )}
            <span className="text-[10px] bg-emerald-500/10 text-emerald-300 font-mono px-1.5 py-0.5 rounded-md border border-emerald-500/30 hidden sm:inline-block shrink-0">
              {isAr ? 'جاهز للإطلاق' : 'READY'}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 tracking-tight hidden md:block truncate">
            {isAr
              ? 'منظومة إدارة النيران وحسابات الهاون التكتيكية'
              : 'Fire Control System & Tactical Artillery Planner'}
          </p>
        </div>
      </div>

      {/* Top Status Bar (Elevation in Degrees, Azimuth, and Ring) - Desktop & Tablet */}
      {(!visibility || visibility.showLiveSolutionPill) && solution && (
        <div className="hidden md:flex items-center gap-2 font-mono tabular-nums text-[11px] bg-[#101826]/95 border border-white/10 px-3 py-1.5 rounded-xl shadow-inner">
          <span className="text-amber-400 font-bold flex items-center gap-1">
            <span>AZ:</span>
            <span>{azMilFormatted}</span>
            <span className="text-slate-400 text-[10px] font-normal">({solution.azimuthDeg.toFixed(1)}°)</span>
          </span>
          <span className="text-slate-700">|</span>
          <span className="text-emerald-400 font-bold flex items-center gap-1">
            <span>EL:</span>
            <span>{solution.elevationDeg !== null ? `${solution.elevationDeg.toFixed(1)}°` : '---'}</span>
            {solution.elevationMils !== null && (
              <span className="text-slate-400 text-[10px] font-normal">({elMilFormatted} mil)</span>
            )}
          </span>
          <span className="text-slate-700">|</span>
          <span className={`text-slate-200 font-semibold ${isAr ? 'font-sans' : 'font-mono'}`}>
            {isAr ? `حلقة ${solution.charge}` : `Ring ${solution.charge}`}
          </span>
        </div>
      )}

      {/* Terrain Selector Tabs */}
      {(!visibility || visibility.showTerrainTabs) && (
        <div className="flex items-center bg-[#101826] border border-white/10 rounded-xl p-0.5 sm:p-1 shrink-0">
          {(Object.keys(terrains) as TerrainId[]).map((id) => {
            const terrain = terrains[id];
            const isActive = id === activeTerrainId;
            return (
              <button
                key={id}
                onClick={() => onSelectTerrain(id)}
                className={`px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-mono font-bold rounded-lg transition-all flex items-center gap-1 sm:gap-1.5 cursor-pointer ${
                  isActive
                    ? 'bg-amber-400 text-[#0B1018] shadow-md font-extrabold'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <MapIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span className="uppercase">{terrain.name}</span>
                <span dir="ltr" className="text-[9px] opacity-75 hidden lg:inline">
                  ({terrain.worldSize === 4096 ? '4.1k' : '12.8k'})
                </span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
