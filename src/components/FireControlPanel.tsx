import { AiCheckCard } from './AiCheckCard';
import { computeWindCorrection } from '../services/wind';
import { InfoTip } from './InfoTip';
import { ElevationGauge } from './ElevationGauge';
import { applyTuningToCharges, effectiveMinElevationMils } from '../services/ballisticsCalculator';
import React, { useState } from 'react';
import { WeaponConfig, BallisticSolution, TerrainConfig, AiSettings, WeatherSettings } from '../types';
import { formatGridCoord } from '../data/ballistics';
import { MortarInfoCard } from './MortarInfoCard';
import { 
  Crosshair, 
  Target, 
  Compass, 
  Clock, 
  ArrowUpRight, 
  Copy,
  Check,
  Zap,
  Layers,
  MapPin
} from 'lucide-react';

interface FireControlPanelProps {
  terrain: TerrainConfig;
  weapons: WeaponConfig[];
  selectedWeapon: WeaponConfig;
  onSelectWeapon: (weapon: WeaponConfig) => void;
  selectedAmmoId?: string;
  onSelectAmmo?: (ammoId: string) => void;
  selectedCharge: number;
  onSelectCharge: (charge: number) => void;
  gunPos: { x: number; z: number; alt: number };
  targetPos: { x: number; z: number; alt: number };
  onGunChange: (pos: { x: number; z: number; alt: number }) => void;
  onTargetChange: (pos: { x: number; z: number; alt: number }) => void;
  solution: BallisticSolution;
  lang?: 'en' | 'ar';
  aiSettings?: AiSettings;
  weather?: WeatherSettings;
  tuning?: { rangeScalePct: number; elevationOffsetMils: number; minElevationLockDeg?: number; closingAngleDeg?: number; freeMode?: boolean };
}

export const FireControlPanel: React.FC<FireControlPanelProps> = ({
  terrain,
  weapons,
  selectedWeapon,
  onSelectWeapon,
  selectedAmmoId,
  onSelectAmmo,
  selectedCharge,
  onSelectCharge,
  gunPos,
  targetPos,
  onGunChange,
  onTargetChange,
  solution,
  lang = 'en',
  tuning,
  aiSettings,
  weather,
}) => {
  const [gridInputGun, setGridInputGun] = useState('');
  const [gridInputTarget, setGridInputTarget] = useState('');
  const [copied, setCopied] = useState(false);
  const wind = weather && weather.enabled
    ? computeWindCorrection({
        weather,
        azimuthDeg: solution.azimuthDeg,
        azimuthMils: solution.azimuthMils,
        horizontalDistance: solution.horizontalDistance,
        timeOfFlight: solution.timeOfFlight,
        milsPerCircle: selectedWeapon.milsPerCircle,
      })
    : null;

  const activeAmmo = selectedWeapon.ammunition?.find((a) => a.id === selectedAmmoId) || selectedWeapon.ammunition?.[0];
  const activeCharges = activeAmmo ? activeAmmo.charges : selectedWeapon.charges;
  const tunedCharges = applyTuningToCharges(selectedWeapon, activeCharges, tuning);
  const activeRingObj = tunedCharges.find((c) => c.charge === solution.charge) || tunedCharges[0];

  // Apply typed 6-digit or 8-digit grid (e.g. "048 071", "048071", "0482 0715")
  const applyGridCoord = (input: string, isGun: boolean) => {
    const clean = input.replace(/\s+/g, '');
    if (clean.length === 6) {
      const east = parseInt(clean.substring(0, 3), 10) * 100 + 50;
      const north = parseInt(clean.substring(3, 6), 10) * 100 + 50;
      if (!isNaN(east) && !isNaN(north)) {
        if (isGun) {
          onGunChange({ x: east, z: north, alt: gunPos.alt });
          setGridInputGun('');
        } else {
          onTargetChange({ x: east, z: north, alt: targetPos.alt });
          setGridInputTarget('');
        }
      }
    } else if (clean.length === 8) {
      const east = parseInt(clean.substring(0, 4), 10) * 10 + 5;
      const north = parseInt(clean.substring(4, 8), 10) * 10 + 5;
      if (!isNaN(east) && !isNaN(north)) {
        if (isGun) {
          onGunChange({ x: east, z: north, alt: gunPos.alt });
          setGridInputGun('');
        } else {
          onTargetChange({ x: east, z: north, alt: targetPos.alt });
          setGridInputTarget('');
        }
      }
    }
  };

  // Copy Fire Mission callout for in-game squad communication
  const copyFireMission = () => {
    const azMilStr = selectedWeapon.milSystem === 'SOVIET'
      ? `${String(Math.floor(solution.azimuthMils / 100)).padStart(2, '0')}-${String(solution.azimuthMils % 100).padStart(2, '0')}`
      : `${solution.azimuthMils}`;

    const elevMilStr = solution.elevationMils !== null
      ? (selectedWeapon.milSystem === 'SOVIET'
          ? `${String(Math.floor(solution.elevationMils / 100)).padStart(2, '0')}-${String(solution.elevationMils % 100).padStart(2, '0')}`
          : `${solution.elevationMils}`)
      : 'OUT OF RANGE';

    const ysStr = solution.peakAlt ? ` | Ys: ${solution.peakAlt}m` : '';
    const dhwStr = solution.dElevPer100m ? ` | ΔHw: ${solution.dElevPer100m}` : '';
    const ammoLabel = activeAmmo ? `${activeAmmo.name} (${activeAmmo.weightKg}kg)` : solution.ammoType;

    const text = `[FIRE MISSION - ${terrain.name.toUpperCase()}] ${selectedWeapon.name} [${ammoLabel}] | RING: ${solution.charge} | AZ: ${azMilStr} mils (${solution.azimuthDeg}°) | EL: ${elevMilStr} mils (${solution.elevationDeg !== null ? `${solution.elevationDeg.toFixed(1)}°` : '--'}) | RNG: ${solution.horizontalDistance}m (ΔH: ${solution.heightDifference >= 0 ? '+' : ''}${solution.heightDifference}m) | TOF: ${solution.timeOfFlight || 0}s${ysStr}${dhwStr} | GUN: ${formatGridCoord(gunPos.x, gunPos.z, 6)} | TGT: ${formatGridCoord(targetPos.x, targetPos.z, 6)}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const isAutoMode = selectedCharge === -1;

  // Localized dictionary
  const isAr = lang === 'ar';
  const t = {
    panelTitle: isAr ? 'منظومة إدارة النيران (FCS)' : 'Fire Control System',
    panelSubtitle: isAr 
      ? 'محرك حسابات باليستية دقيق للهاونات مع دعم كامل لمستويات الارتفاع بالدرجات والمل.' 
      : 'Dual-mortar ballistic engine with comprehensive ammunition registry and live elevation resolver.',
    ordnance: isAr ? 'منظومة الهاون / السلاح' : 'Ordnance / Mortar System',
    ammoType: isAr ? 'نوع الذخيرة' : 'Ammunition Type',
    weight: isAr ? 'الوزن' : 'Weight',
    propellantCharges: isAr ? 'حلقات الدفع والتعمير (Rings)' : 'Propellant Charge Rings',
    activeRing: isAr ? 'الحلقة النشطة: رينغ' : 'Active: Ring',
    bracket: isAr ? 'نطاق المدى' : 'Bracket',
    autoOpt: isAr ? 'تلقائي' : 'AUTO',
    readyToFire: isAr ? '● جاهز للإطلاق' : '● READY TO FIRE',
    outOfRange: isAr ? '▲ خارج المدى' : '▲ OUT OF RANGE',
    ammo: isAr ? 'الذخيرة:' : 'Ammo:',
    azimuthDir: isAr ? 'زاوية السمت (الاتجاه)' : 'AZIMUTH (DIR)',
    elevationTube: isAr ? 'زاوية الارتفاع (الماسورة)' : 'ELEVATION (TUBE)',
    trueDeg: isAr ? 'حقيقي' : 'True',
    targetDist: isAr ? 'المسافة للهدف' : 'Target Dist',
    slant: isAr ? 'مائل' : 'Slant',
    timeOfFlight: isAr ? 'زمن التحليق' : 'Time of Flight',
    toImpact: isAr ? 'حتى الارتطام' : 'To impact',
    deltaAlt: isAr ? 'فرق الارتفاع (ΔH)' : 'Delta Alt (ΔH)',
    tgtMinusGun: isAr ? 'الهدف - المدفع' : 'Tgt - Gun',
    peakAlt: isAr ? 'أقصى ارتفاع (Ys)' : 'Peak Alt (Ys)',
    deltaHw: isAr ? 'معامل ΔHw (لكل 100م)' : 'ΔHw (per 100m)',
    impactAngle: isAr ? 'زاوية السقوط' : 'Impact Angle',
    radioCallout: isAr ? 'نداء الراديو للسرية:' : 'Squad Radio Callout:',
    copyMission: isAr ? 'نسخ أمر الرماية' : 'Copy Fire Mission',
    copied: isAr ? 'تم نسخ الأمر!' : 'Copied Mission!',
    gunBattery: isAr ? 'موقع المدفع / المربض' : 'GUN / BATTERY POSITION',
    primaryTarget: isAr ? 'موقع الهدف الرئيسي (T1)' : 'PRIMARY TARGET (T1)',
    apply: isAr ? 'تطبيق' : 'Apply',
    tacticalLocations: isAr ? 'مواقع تكتيكية على خارطة' : 'Tactical Locations on',
    minElev: isAr ? 'الارتفاع الأدنى:' : 'Min Elev:',
    maxElev: isAr ? 'الارتفاع الأقصى:' : 'Max Elev:',
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#0B1018] border-l border-white/10 text-slate-200 overflow-y-auto">
      {/* Panel Header */}
      <div className="pt-5 pb-3.5 pl-4 pr-14 md:pl-4 md:pr-14 border-b border-white/10 bg-[#101826]/90 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0"></div>
            <h2
              className={`text-sm font-bold text-amber-300 truncate ${
                isAr ? 'font-sans' : 'font-mono tracking-wider uppercase'
              }`}
            >
              {t.panelTitle}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] text-emerald-400/90 font-medium hidden sm:inline">
              {isAr ? 'حفظ تلقائي' : 'Auto-saved'}
            </span>
            <span className="text-[10px] bg-white/[0.05] text-slate-300 font-mono px-2 py-0.5 rounded border border-white/10">
              {selectedWeapon.milSystem === 'SOVIET' ? '6000 MILS (RU)' : '6400 MILS (US)'}
            </span>
          </div>
        </div>
        <p className="text-[11px] text-slate-400 mt-1">
          {t.panelSubtitle}
        </p>
      </div>

      <div className="p-3.5 md:p-4 space-y-4 md:space-y-5 flex-1">
        {/* Weapon Selection: American M252 vs Russian 2B14 */}
        <div>
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5 flex items-center justify-between pr-12 sm:pr-14">
            <span>{t.ordnance}</span>
            <span className="text-amber-300 font-mono text-[10px]">{selectedWeapon.caliber}</span>
          </label>
          <div className="grid grid-cols-1 gap-2">
            {weapons.map((w) => {
              const isSelected = w.id === selectedWeapon.id;
              const isAmerican = w.id.includes('m252');
              const isRussian = w.id.includes('2b14');

              return (
                <button
                  key={w.id}
                  onClick={() => {
                    onSelectWeapon(w);
                  }}
                  className={`text-left p-2.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-[#101826] border-amber-400/70 shadow-md ring-1 ring-amber-400/35'
                      : 'bg-[#101826]/40 border-white/10 hover:border-white/20 hover:bg-[#101826]/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">
                        {isAmerican ? '🇺🇸' : isRussian ? '🇷🇺' : '⚔️'}
                      </span>
                      <span className="text-xs font-bold text-white">{w.name}</span>
                    </div>
                    <span className="text-[10px] text-sky-400 font-mono font-semibold">
                      {w.caliber}
                    </span>
                  </div>

                  <div className="text-[10px] text-slate-400 mt-1 line-clamp-1">
                    {w.description}
                  </div>

                  {/* Required Angular Display for Elevation Limits */}
                  <div className="mt-2 pt-2 border-t border-slate-850 flex items-center justify-between text-[10px] font-mono">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-500">{t.minElev}</span>
                      <span className="text-sky-300 font-bold">
                        {isAmerican ? '800 mil ≈ 45.0°' : isRussian ? '748 mil ≈ 44.9°' : `${w.minElevation} mil`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-slate-500">{t.maxElev}</span>
                      <span className="text-emerald-300 font-bold">
                        {isAmerican ? '1515 mil ≈ 85.2°' : isRussian ? '1415 mil ≈ 84.9°' : `${w.maxElevation} mil`}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dedicated Mortar Information Panel (Section 1 & Section 2 Requirements) */}
        <MortarInfoCard
          weapon={selectedWeapon}
          selectedAmmo={activeAmmo}
          onSelectWeapon={onSelectWeapon}
          availableWeapons={weapons}
          lang={lang}
        />

        {/* Ammunition Type Selector (HE, ILLUM, SMOKE, TRAINING) */}
        {selectedWeapon.ammunition && selectedWeapon.ammunition.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                <span>{t.ammoType}</span>
              </label>
              <span className="text-[10px] font-mono text-slate-400">
                {activeAmmo ? `${activeAmmo.weightKg.toFixed(2)} kg` : ''}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="relative">
                <select
                  value={selectedAmmoId || activeAmmo?.id || ''}
                  onChange={(e) => onSelectAmmo && onSelectAmmo(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono font-semibold text-slate-200 focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 appearance-none cursor-pointer pr-8"
                >
                  {selectedWeapon.ammunition.map((ammo) => (
                    <option key={ammo.id} value={ammo.id}>
                      [{ammo.category}] {ammo.name} ({ammo.weightKg.toFixed(2)} kg)
                    </option>
                  ))}
                </select>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-xs">
                  ▼
                </div>
              </div>

              {/* Dynamic shell attributes badge */}
              {activeAmmo && (
                <div className="p-2 rounded bg-slate-950/70 border border-slate-800 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase ${
                        activeAmmo.category === 'HE'
                          ? 'bg-rose-950/60 border-rose-500/50 text-rose-300'
                          : activeAmmo.category === 'ILLUM'
                          ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                          : activeAmmo.category === 'SMOKE'
                          ? 'bg-slate-800 border-slate-600 text-slate-300'
                          : 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                      }`}
                    >
                      {activeAmmo.category}
                    </span>
                    <span className="text-slate-300 font-mono font-semibold text-[11px]">
                      {activeAmmo.code}
                    </span>
                  </div>
                  <span className="font-mono text-slate-400 text-[10px] bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                    {t.weight}: {activeAmmo.weightKg.toFixed(2)} kg
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Charge Ring: only Ring 4 exists (the one verified to hit). Selector shows only if several rings are ever available. */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>{t.propellantCharges}</span>
              <span className="text-[10px] text-sky-400 font-mono font-semibold">
                {t.activeRing} {solution.charge}
              </span>
            </label>
            <span className="text-slate-400 text-[10px] font-mono">
              {t.bracket}: {activeRingObj?.minRange}m – {activeRingObj?.maxRange}m
            </span>
          </div>

          {activeCharges.length <= 1 ? (
            <div className="flex items-center justify-between rounded-lg border border-sky-500/60 bg-sky-950/30 px-3 py-2">
              <span className={`text-xs font-bold text-sky-300 ${isAr ? 'font-sans' : 'font-mono'}`}>
                {isAr ? `الحلقة ${activeRingObj?.charge ?? 4} (ثابتة)` : `Ring ${activeRingObj?.charge ?? 4} (fixed)`}
              </span>
              <span className={`text-[10px] text-slate-400 ${isAr ? 'font-sans' : 'font-mono'}`}>
                {isAr ? 'الحلقة الوحيدة المعتمدة' : 'the only verified ring'}
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-1">
              <button
                onClick={() => onSelectCharge(-1)}
                className={`py-1.5 px-1 rounded border text-center transition-all flex flex-col items-center justify-center min-h-[46px] ${
                  isAutoMode
                    ? 'bg-emerald-600 text-slate-950 font-bold border-emerald-400 shadow-md'
                    : 'bg-slate-950/70 border-slate-800 text-emerald-400 hover:border-emerald-600'
                }`}
              >
                <Zap className="w-3.5 h-3.5 mb-0.5" />
                <span className="text-[10px] font-bold">{t.autoOpt}</span>
              </button>
              {activeCharges.map((c) => {
                const isSelected = !isAutoMode && selectedCharge === c.charge;
                const isRecommended = solution.recommendedCharge === c.charge;
                return (
                  <button
                    key={c.charge}
                    onClick={() => onSelectCharge(c.charge)}
                    className={`py-1.5 px-1 rounded border text-center transition-all flex flex-col items-center justify-center min-h-[46px] relative ${
                      isSelected
                        ? 'bg-sky-500 text-slate-950 font-bold border-sky-400 shadow-md'
                        : isRecommended
                        ? 'bg-slate-800 border-emerald-500/60 text-emerald-300'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[10px] font-bold">R{c.charge}</span>
                    <span className="text-[8px] opacity-75 font-mono">{c.maxRange}m</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* PRIMARY BALLISTIC SOLUTION CARD */}
        <div className="bg-[#101826]/95 border-2 border-amber-400/50 rounded-2xl p-4 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-amber-400/15 text-amber-300 text-[10px] font-mono px-2.5 py-0.5 rounded-bl-lg font-bold border-b border-l border-amber-400/30">
            {selectedWeapon.milSystem === 'SOVIET' ? 'RUSSIAN SIGHT (60-00)' : 'US NATO SIGHT (6400)'}
          </div>

          <div className="flex items-center gap-2 mb-3">
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-md uppercase tracking-wider ${
                solution.inRange
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                  : 'bg-red-950 text-red-400 border border-red-700/60'
              }`}
            >
              {solution.inRange ? t.readyToFire : t.outOfRange}
            </span>
            <span className="text-[10px] text-amber-300 font-mono">
              {t.ammo} <b>{solution.ammoType}</b>
            </span>
          </div>

          {solution.warning && (
            <div className="mb-2 text-[10px] text-amber-400 font-mono bg-amber-950/30 p-1.5 rounded border border-amber-800/50">
              ⚠️ {solution.warning}
            </div>
          )}

          {solution.tableNote && (
            <div className="mb-2 text-[10px] text-sky-300 font-mono bg-sky-950/30 p-1.5 rounded border border-sky-800/50">
              ℹ️ {solution.tableNote}
            </div>
          )}

          {wind && wind.active && (
            <div
              className={`mt-2 rounded-lg border border-cyan-700/50 bg-cyan-950/20 p-2.5 text-[11px] space-y-1 ${
                isAr ? 'font-sans' : 'font-mono'
              }`}
            >
              <div className="font-bold text-cyan-300">{lang === 'ar' ? '🌬 تصحيح الرياح' : '🌬 Wind correction'}<InfoTip id="fcsWind" isAr={lang === 'ar'} /></div>
              <div className="text-slate-300">
                {lang === 'ar' ? 'انحراف' : 'Drift'}: {Math.abs(wind.driftM).toFixed(1)} {lang === 'ar' ? 'م' : 'm'} {wind.driftM >= 0 ? (lang === 'ar' ? 'يمين' : 'right') : (lang === 'ar' ? 'يسار' : 'left')}
                {' · '}
                {lang === 'ar' ? 'المدى' : 'Range'}: {Math.abs(wind.rangeShiftM).toFixed(1)} {lang === 'ar' ? 'م' : 'm'} {wind.rangeShiftM >= 0 ? (lang === 'ar' ? 'أبعد' : 'long') : (lang === 'ar' ? 'أقصر' : 'short')}
              </div>
              <div className="text-cyan-200 font-bold">
                {lang === 'ar' ? 'السمت المصحَّح' : 'Corrected AZ'}: {Math.round(wind.correctedAzimuthMils)} mils ({wind.correctedAzimuthDeg.toFixed(1)}°)
                <span className="text-slate-400"> [{wind.azimuthCorrMils >= 0 ? '+' : ''}{wind.azimuthCorrMils.toFixed(1)}]</span>
              </div>
              <div className="text-cyan-200 font-bold">
                {lang === 'ar' ? 'المسافة المصحَّحة' : 'Corrected range'}: {wind.correctedRangeM.toFixed(0)} {lang === 'ar' ? 'م' : 'm'}
                <span className="text-slate-400"> [{wind.rangeCorrM >= 0 ? '+' : ''}{wind.rangeCorrM.toFixed(0)}]</span>
              </div>
              <div className="text-slate-500 text-[10px]">
                {lang === 'ar' ? 'تقدير استشاري — الرياح تأتي من' : 'Advisory estimate — wind from'} {weather!.windDirectionDeg}° · {wind.windMs.toFixed(1)} m/s
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            {/* Azimuth Box: Both Degrees and Mils */}
            <div className="bg-[#0B1018]/90 border border-amber-400/25 rounded-xl p-2.5">
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center justify-between">
                <span className="inline-flex items-center">{t.azimuthDir}<InfoTip id="fcsAzimuth" isAr={lang === 'ar'} /></span>
                <Compass className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                {selectedWeapon.milSystem === 'SOVIET'
                  ? `${String(Math.floor(solution.azimuthMils / 100)).padStart(2, '0')}-${String(
                      solution.azimuthMils % 100
                    ).padStart(2, '0')} mils`
                  : `${solution.azimuthMils} mils`}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-300 mt-0.5 font-bold">
                {solution.azimuthDeg.toFixed(1)}° {t.trueDeg}
              </div>
            </div>

            {/* Elevation Box: Both Degrees and Mils */}
            <div className="bg-[#0B1018]/90 border border-emerald-500/25 rounded-xl p-2.5">
              <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center justify-between">
                <span className="inline-flex items-center">{t.elevationTube}<InfoTip id="fcsElevation" isAr={lang === 'ar'} /></span>
                <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              {/* PRIMARY GREEN DISPLAY: Degrees with mathematical degree symbol and 1 decimal place */}
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                {solution.elevationDeg !== null ? `${solution.elevationDeg.toFixed(1)}°` : '---'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-300 mt-0.5 font-bold flex items-center justify-between">
                <span>
                  {solution.elevationMils !== null
                    ? (selectedWeapon.milSystem === 'SOVIET'
                        ? `${String(Math.floor(solution.elevationMils / 100)).padStart(2, '0')}-${String(
                            solution.elevationMils % 100
                          ).padStart(2, '0')} mils`
                        : `${solution.elevationMils} mils`)
                    : '---'}
                </span>
                <span className="text-[10px] text-amber-300">{isAr ? `حلقة ${solution.charge}` : `Ring ${solution.charge}`}</span>
              </div>
            </div>
          </div>

          {/* Secondary Ballistic Telemetry */}
          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/10 text-center font-mono tabular-nums">
            <div>
              <div className="text-[9px] text-slate-500 uppercase">{t.targetDist}</div>
              <div className="text-sm font-bold text-slate-200 mt-0.5">{solution.horizontalDistance} m</div>
              <div className="text-[9px] text-slate-500">{t.slant}: {solution.slantDistance}m</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-500 uppercase">{t.timeOfFlight}</div>
              <div className="text-sm font-bold text-amber-400 mt-0.5 flex items-center justify-center gap-1">
                <Clock className="w-3 h-3" />
                <span>{solution.timeOfFlight ? `${solution.timeOfFlight}s` : '---'}</span>
              </div>
              <div className="text-[9px] text-slate-500">{t.toImpact}</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-500 uppercase">{t.deltaAlt}</div>
              <div className={`text-sm font-bold mt-0.5 ${solution.heightDifference >= 0 ? 'text-emerald-300' : 'text-slate-400'}`}>
                {solution.heightDifference >= 0 ? `+${solution.heightDifference}` : solution.heightDifference} m
              </div>
              <div className="text-[9px] text-slate-500">{t.tgtMinusGun}</div>
            </div>
          </div>

          {/* Tertiary Tactical Parameters: Peak Alt (Ys), Delta Hw, Impact Angle */}
          <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-white/5 text-center font-mono tabular-nums text-[10px]">
            <div className="bg-[#0B1018]/70 p-1.5 rounded-lg border border-white/5">
              <span className="text-[8px] text-slate-500 block uppercase">{t.peakAlt}</span>
              <span className="font-bold text-amber-300">{solution.peakAlt ? `${solution.peakAlt}m` : '---'}</span>
            </div>
            <div className="bg-[#0B1018]/70 p-1.5 rounded-lg border border-white/5">
              <span className="text-[8px] text-slate-500 block uppercase">{t.deltaHw}</span>
              <span className="font-bold text-emerald-300">{solution.dElevPer100m ? `${solution.dElevPer100m} mil` : '---'}</span>
            </div>
            <div className="bg-[#0B1018]/70 p-1.5 rounded-lg border border-white/5">
              <span className="text-[8px] text-slate-500 block uppercase">{t.impactAngle}</span>
              <span className="font-bold text-slate-200">{solution.angleImpact ? `${solution.angleImpact}°` : '---'}</span>
            </div>
          </div>

          {/* One-Click Copy Fire Mission */}
          <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400 font-mono">{t.radioCallout}</span>
            <button
              onClick={copyFireMission}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-mono font-extrabold transition-all cursor-pointer ${
                copied
                  ? 'bg-emerald-500 text-[#0B1018]'
                  : 'bg-amber-400 hover:bg-amber-300 text-[#0B1018] shadow-md'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t.copied : t.copyMission}</span>
            </button>
          </div>
        </div>


        {tuning && (tuning.rangeScalePct !== 0 || tuning.elevationOffsetMils !== 0 || !!tuning.minElevationLockDeg || !!tuning.closingAngleDeg || !!tuning.freeMode) && (
          <div className="rounded-lg border border-amber-600/50 bg-amber-950/30 px-3 py-1.5 text-[11px] text-amber-300 font-mono">
            {isAr ? 'معايرة شخصية فعّالة' : 'Personal calibration active'}: {tuning.rangeScalePct > 0 ? '+' : ''}{tuning.rangeScalePct}% {isAr ? 'مدى' : 'range'} · {tuning.elevationOffsetMils > 0 ? '+' : ''}{tuning.elevationOffsetMils} {isAr ? 'مل' : 'mil'}{tuning.freeMode ? ` · ${isAr ? 'وضع حر' : 'free mode'}` : ''}{tuning.closingAngleDeg ? ` · ${isAr ? 'إغلاق' : 'closes'} ${tuning.closingAngleDeg}°` : ''}{tuning.minElevationLockDeg ? ` · ${isAr ? 'قفل' : 'lock'} ${tuning.minElevationLockDeg}°` : ''}
          </div>
        )}

        {/* Elevation scale in degrees (separate from distance circles) */}
        <ElevationGauge
          minMils={effectiveMinElevationMils(selectedWeapon, tuning)}
          maxMils={selectedWeapon.maxElevation}
          milsPerCircle={selectedWeapon.milsPerCircle}
          currentMils={solution.elevationMils}
          lang={lang}
        />

        {aiSettings && (
          <AiCheckCard
            ai={aiSettings}
            weaponName={selectedWeapon.name}
            milsPerCircle={selectedWeapon.milsPerCircle}
            gunPos={gunPos}
            targetPos={targetPos}
            solution={solution}
            minRange={activeRingObj?.minRange ?? 0}
            maxRange={activeRingObj?.maxRange ?? 0}
            lang={lang}
          />
        )}

        {/* Gun & Target Coordinate Inspector */}
        <div className="space-y-3">
          {/* Gun Position */}
          <div className="bg-slate-950/60 border border-sky-500/30 rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-sky-400 text-xs font-bold font-mono">
                <Crosshair className="w-3.5 h-3.5" />
                <span>{t.gunBattery}</span>
              </div>
              <span className="text-[10px] font-mono bg-sky-950 text-sky-300 px-1.5 py-0.5 rounded border border-sky-800">
                {formatGridCoord(gunPos.x, gunPos.z, 6)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono">
              <div>
                <span className="text-[10px] text-slate-500 block">{isAr ? "X (شرق)" : "X (East)"}</span>
                <input
                  type="number"
                  value={gunPos.x}
                  onChange={(e) => onGunChange({ ...gunPos, x: Number(e.target.value) })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-200"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">{isAr ? "Z (شمال)" : "Z (North)"}</span>
                <input
                  type="number"
                  value={gunPos.z}
                  onChange={(e) => onGunChange({ ...gunPos, z: Number(e.target.value) })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-200"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Alt (ASL)</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={gunPos.alt}
                    onChange={(e) => onGunChange({ ...gunPos, alt: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1.5 text-slate-200 text-center"
                  />
                  <div className="flex flex-col gap-0.5">
                    <button
                      onClick={() => onGunChange({ ...gunPos, alt: gunPos.alt + 5 })}
                      className="p-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[9px] text-slate-300"
                      title="+5m"
                    >
                      ▲
                    </button>
                    <button
                      onClick={() => onGunChange({ ...gunPos, alt: Math.max(0, gunPos.alt - 5) })}
                      className="p-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[9px] text-slate-300"
                      title="-5m"
                    >
                      ▼
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Grid input */}
            <div className="mt-2.5 flex items-center gap-1.5">
              <input
                type="text"
                placeholder="6-digit grid (e.g. 048 071)"
                value={gridInputGun}
                onChange={(e) => setGridInputGun(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyGridCoord(gridInputGun, true)}
                className="flex-1 bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-[11px] font-mono placeholder:text-slate-600"
              />
              <button
                onClick={() => applyGridCoord(gridInputGun, true)}
                className="px-2.5 py-1.5 bg-sky-900 hover:bg-sky-800 text-sky-200 text-[11px] font-mono font-bold rounded"
              >
                {t.apply}
              </button>
            </div>
          </div>

          {/* Target Position */}
          <div className="bg-slate-950/60 border border-red-500/30 rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-red-400 text-xs font-bold font-mono">
                <Target className="w-3.5 h-3.5" />
                <span>{t.primaryTarget}</span>
              </div>
              <span className="text-[10px] font-mono bg-red-950 text-red-300 px-1.5 py-0.5 rounded border border-red-800">
                {formatGridCoord(targetPos.x, targetPos.z, 6)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono">
              <div>
                <span className="text-[10px] text-slate-500 block">{isAr ? "X (شرق)" : "X (East)"}</span>
                <input
                  type="number"
                  value={targetPos.x}
                  onChange={(e) => onTargetChange({ ...targetPos, x: Number(e.target.value) })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-200"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">{isAr ? "Z (شمال)" : "Z (North)"}</span>
                <input
                  type="number"
                  value={targetPos.z}
                  onChange={(e) => onTargetChange({ ...targetPos, z: Number(e.target.value) })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-200"
                />
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Alt (ASL)</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={targetPos.alt}
                    onChange={(e) => onTargetChange({ ...targetPos, alt: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1.5 text-slate-200 text-center"
                  />
                  <div className="flex flex-col gap-0.5">
                    <button
                      onClick={() => onTargetChange({ ...targetPos, alt: targetPos.alt + 5 })}
                      className="p-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[9px] text-slate-300"
                      title="+5m"
                    >
                      ▲
                    </button>
                    <button
                      onClick={() => onTargetChange({ ...targetPos, alt: Math.max(0, targetPos.alt - 5) })}
                      className="p-0.5 bg-slate-800 hover:bg-slate-700 rounded text-[9px] text-slate-300"
                      title="-5m"
                    >
                      ▼
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Grid input */}
            <div className="mt-2.5 flex items-center gap-1.5">
              <input
                type="text"
                placeholder="6-digit grid (e.g. 057 070)"
                value={gridInputTarget}
                onChange={(e) => setGridInputTarget(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyGridCoord(gridInputTarget, false)}
                className="flex-1 bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-[11px] font-mono placeholder:text-slate-600"
              />
              <button
                onClick={() => applyGridCoord(gridInputTarget, false)}
                className="px-2.5 py-1.5 bg-red-900 hover:bg-red-800 text-red-200 text-[11px] font-mono font-bold rounded"
              >
                {t.apply}
              </button>
            </div>
          </div>
        </div>

        {/* Quick Terrain Presets */}
        <div>
          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
            {t.tacticalLocations} {terrain.name}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {terrain.pois.slice(0, 8).map((poi) => (
              <button
                key={poi.name}
                onClick={() => onTargetChange({ x: poi.x, z: poi.z, alt: poi.elevation || 20 })}
                className="text-[10px] font-mono bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 px-2 py-1 rounded transition-all flex items-center gap-1"
              >
                <MapPin className="w-3 h-3 text-red-400" />
                <span>{poi.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
