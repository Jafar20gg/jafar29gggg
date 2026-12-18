import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Compass,
  Crosshair,
  History,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Mountain,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Target,
  Wind,
  X,
} from 'lucide-react';
import {
  ARMA_REFORGER_MAPS,
  ARMA_TERRAIN_LIST,
  type ArmaTerrainId,
  clampGameCoordsToWorld,
  sampleTerrainElevationDetailed,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';
import type { TranslationMessages } from '../i18n';
import {
  calculateUnifiedMortarSolution,
  clampShellWeightKg,
  DEFAULT_WEAPON_TUNING,
  formatWeightKg,
  getEstimatedMaxRangeKm,
  getShellPresetsForWeapon,
  getWeaponShellSpec,
  loadStoredWeaponTunings,
  MORTAR_WEAPON_PROFILES,
  MORTAR_WEAPONS,
  type MortarChargeRing,
  type MortarFiringSolution,
  type MortarWeaponId,
  type MortarWeaponTuning,
  normalizeWeaponTuning,
  saveStoredWeaponTunings,
  type ShellPresetId,
  UNIFIED_CHARGE_RINGS,
} from '../services/armaReforgerBallistics';
import {
  ARMA_CATALOG_EVENT,
  getCalibratedCatalogForTerrain,
  hydrateCatalogFromPublicCalibration,
} from '../services/armaCatalogService';
import type { ResolvedTerrainMedia } from '../services/armaPreviewDb';
import type { GameEntry, LocaleCode } from '../types';
import {
  type ArmaBasemapStyle,
  type ArmaPlacementTarget,
  ArmaReforgerMapCanvas,
} from './ArmaReforgerMapCanvas';

interface ArmaReforgerWorkspaceProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  activeGameId: string;
  onChangeGame: (gameId: string) => void;
}

type DesktopPanelTab = 'solution' | 'ammo_wind' | 'observer' | 'calibration';
type MobileBottomTab = 'calculator' | 'ammo' | 'observer' | 'calibration' | 'history';

interface ShotHistoryEntry {
  id: string;
  timestamp: string;
  terrainId: ArmaTerrainId;
  weaponId: MortarWeaponId;
  shellWeightKg: number;
  rangeMeters: number;
  elevationDeg: number;
  azimuthDeg: string;
  tofSeconds: number;
  deltaHMeters: number;
}

const SHOT_HISTORY_KEY = 'atlas_arma_mortar_history_v1';

function loadShotHistory(): ShotHistoryEntry[] {
  try {
    const raw = localStorage.getItem(SHOT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function saveShotHistory(entries: ShotHistoryEntry[]): void {
  try {
    localStorage.setItem(SHOT_HISTORY_KEY, JSON.stringify(entries.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

/** Clean Semi-Circular Degree Gauge matching active weapon elevation limits */
const ElevationArcGauge: React.FC<{
  degrees: number;
  minDeg?: number;
  maxDeg?: number;
}> = ({ degrees, minDeg = 45.0, maxDeg = 85.2 }) => {
  const clamped = Math.max(minDeg, Math.min(maxDeg, degrees));
  const ratio = (clamped - minDeg) / Math.max(0.1, maxDeg - minDeg);
  const currentAngle = Math.PI - ratio * Math.PI;
  const cx = 64;
  const cy = 58;
  const r = 46;
  const endX = cx + r * Math.cos(currentAngle);
  const endY = cy - r * Math.sin(currentAngle);
  const needleX = cx + (r - 6) * Math.cos(currentAngle);
  const needleY = cy - (r - 6) * Math.sin(currentAngle);

  return (
    <svg viewBox="0 0 128 68" className="w-28 h-16 shrink-0" aria-hidden="true">
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#272D3B"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${endX.toFixed(1)} ${endY.toFixed(1)}`}
        fill="none"
        stroke="#D4AF37"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <line
        x1={cx}
        y1={cy}
        x2={needleX.toFixed(1)}
        y2={needleY.toFixed(1)}
        stroke="#F5F3EE"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r="4" fill="#D4AF37" />
      <text x="10" y="66" fill="#9CA3AF" fontSize="8" fontFamily="JetBrains Mono, monospace">
        {minDeg.toFixed(1)}°
      </text>
      <text x="98" y="66" fill="#9CA3AF" fontSize="8" fontFamily="JetBrains Mono, monospace">
        {maxDeg.toFixed(1)}°
      </text>
      <title>{`${clamped.toFixed(1)}°`}</title>
    </svg>
  );
};

/** Interactive SVG Wind Compass allowing click/drag angle selection (Spec 05) */
const InteractiveWindCompass: React.FC<{
  windDirectionDeg: number;
  firingAzimuthDeg: number;
  windSpeedMs: number;
  onChangeWindDirection: (deg: number) => void;
  isAr: boolean;
}> = ({
  windDirectionDeg,
  firingAzimuthDeg,
  windSpeedMs,
  onChangeWindDirection,
  isAr,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handlePointer = (clientX: number, clientY: number) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = cy - clientY; // Y up
    const deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
    onChangeWindDirection(Math.round(deg));
  };

  const windRad = ((windDirectionDeg - 90) * Math.PI) / 180;
  const azRad = ((firingAzimuthDeg - 90) * Math.PI) / 180;
  const wx = 72 + 46 * Math.cos(windRad);
  const wy = 72 + 46 * Math.sin(windRad);
  const ax = 72 + 42 * Math.cos(azRad);
  const ay = 72 + 42 * Math.sin(azRad);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <svg
        ref={svgRef}
        viewBox="0 0 144 144"
        onClick={(e) => handlePointer(e.clientX, e.clientY)}
        onPointerMove={(e) => {
          if (e.buttons === 1) handlePointer(e.clientX, e.clientY);
        }}
        role="slider"
        aria-label={isAr ? 'بوصلة اتجاه الرياح' : 'Wind Direction Compass'}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={windDirectionDeg}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onChangeWindDirection((windDirectionDeg + 5) % 360);
          if (e.key === 'ArrowLeft') onChangeWindDirection((windDirectionDeg + 355) % 360);
        }}
        className="w-36 h-36 cursor-pointer select-none touch-none"
      >
        <circle cx="72" cy="72" r="64" fill="#0A0C10" stroke="#D4AF37" strokeOpacity="0.4" strokeWidth="1.5" />
        <circle cx="72" cy="72" r="46" fill="none" stroke="#D4AF37" strokeOpacity="0.18" strokeDasharray="3 3" />
        <text x="72" y="20" textAnchor="middle" fill="#D4AF37" fontSize="10" fontWeight="700">
          N
        </text>
        <text x="128" y="75" textAnchor="middle" fill="#9CA3AF" fontSize="9">
          E
        </text>
        <text x="72" y="132" textAnchor="middle" fill="#9CA3AF" fontSize="9">
          S
        </text>
        <text x="16" y="75" textAnchor="middle" fill="#9CA3AF" fontSize="9">
          W
        </text>

        {/* Firing Azimuth Line */}
        <line
          x1="72"
          y1="72"
          x2={ax.toFixed(1)}
          y2={ay.toFixed(1)}
          stroke="#9CA3AF"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <circle cx={ax.toFixed(1)} cy={ay.toFixed(1)} r="3.5" fill="#9CA3AF" />

        {/* Wind Vector Arrow */}
        <line
          x1="72"
          y1="72"
          x2={wx.toFixed(1)}
          y2={wy.toFixed(1)}
          stroke="#38BDF8"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx={wx.toFixed(1)} cy={wy.toFixed(1)} r="5.5" fill="#38BDF8" stroke="#0A0C10" strokeWidth="1.5" />
        <circle cx="72" cy="72" r="4" fill="#D4AF37" />
      </svg>
      <div className="text-[11px] font-arabic text-[#9CA3AF] text-center">
        {isAr ? (
          <>
            انقر على البوصلة · رياح{' '}
            <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
              {windSpeedMs.toFixed(1)} m/s
            </span>{' '}
            من{' '}
            <span className="font-mono-telemetry text-[#38BDF8]" dir="ltr">
              {windDirectionDeg}°
            </span>
          </>
        ) : (
          <>
            Click compass · Wind{' '}
            <span className="font-mono-telemetry text-[#F5F3EE]">
              {windSpeedMs.toFixed(1)} m/s
            </span>{' '}
            from{' '}
            <span className="font-mono-telemetry text-[#38BDF8]">
              {windDirectionDeg}°
            </span>
          </>
        )}
      </div>
    </div>
  );
};

/** Elevation Cross-Section Diagram ΔH + 20-Point Ground Silhouette (Spec 06) */
const TerrainDeltaHChart: React.FC<{
  solution: MortarFiringSolution;
  isAr: boolean;
}> = ({ solution, isAr }) => {
  const groundSamples = solution.arcSamples.map((p) => p.groundM);
  const minAlt = Math.min(
    0,
    solution.mortarEffectiveElevM,
    solution.targetEffectiveElevM,
    ...groundSamples,
  );
  const maxAlt = Math.max(
    solution.mortarEffectiveElevM + 100,
    solution.targetEffectiveElevM + 100,
    ...groundSamples,
    ...solution.arcSamples.map((p) => p.altitudeM),
  );
  const altSpan = Math.max(120, maxAlt - minAlt);
  const distSpan = Math.max(100, solution.rangeMeters);

  const toX = (d: number) => 16 + (d / distSpan) * 268;
  const toY = (a: number) => 84 - ((a - minAlt) / altSpan) * 68;

  const arcPath = solution.arcSamples
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.distanceM).toFixed(1)} ${toY(pt.altitudeM).toFixed(1)}`)
    .join(' ');

  const groundLinePath = solution.arcSamples
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.distanceM).toFixed(1)} ${toY(pt.groundM).toFixed(1)}`)
    .join(' ');

  const groundPolygonPoints = [
    `16,90`,
    ...solution.arcSamples.map((pt) => `${toX(pt.distanceM).toFixed(1)},${toY(pt.groundM).toFixed(1)}`),
    `284,90`,
  ].join(' ');

  const my = toY(solution.mortarEffectiveElevM);
  const ty = toY(solution.targetEffectiveElevM);
  const tc = solution.terrainClearance;
  const obsX = tc.blocked && tc.obstacleDistM !== null ? toX(tc.obstacleDistM) : null;
  const obsGroundY = tc.blocked && tc.obstacleGroundM !== null ? toY(tc.obstacleGroundM) : null;
  const obsArcY = tc.blocked && tc.obstacleArcM !== null ? toY(tc.obstacleArcM) : null;

  return (
    <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-arabic">
        <span className="text-[#9CA3AF]">
          {isAr ? (
            <>
              مقطع التضاريس (<span className="font-mono-telemetry">ΔH · 20pt</span>)
            </>
          ) : (
            'Terrain Profile (ΔH · 20pt)'
          )}
        </span>
        <span
          className={`font-bold flex items-center gap-1 ${
            tc.blocked
              ? 'text-[#F59E0B]'
              : solution.deltaHMeters > 0
              ? 'text-[#F59E0B]'
              : solution.deltaHMeters < 0
              ? 'text-[#38BDF8]'
              : 'text-[#22C55E]'
          }`}
        >
          <span className="font-mono-telemetry" dir="ltr">
            ΔH {solution.deltaHMeters >= 0 ? `+${solution.deltaHMeters}` : solution.deltaHMeters} m
          </span>
          <span>
            {solution.deltaHMeters > 0
              ? isAr
                ? '(صعود ▲)'
                : '(Uphill ▲)'
              : solution.deltaHMeters < 0
              ? isAr
                ? '(نزول ▼)'
                : '(Downhill ▼)'
              : isAr
              ? '(مستوٍ)'
              : '(Level)'}
          </span>
        </span>
      </div>
      <svg viewBox="0 0 300 96" className="w-full h-22">
        <polygon points={groundPolygonPoints} fill="rgba(212, 175, 55, 0.14)" />
        <path d={groundLinePath} fill="none" stroke="#9CA3AF" strokeOpacity="0.65" strokeWidth="1.2" />
        <line
          x1="16"
          y1={my.toFixed(1)}
          x2="284"
          y2={ty.toFixed(1)}
          stroke="#9CA3AF"
          strokeOpacity="0.3"
          strokeDasharray="3 3"
        />
        <path
          d={arcPath}
          fill="none"
          stroke={tc.blocked ? '#F59E0B' : '#D4AF37'}
          strokeWidth="2.2"
        />
        {obsX !== null && obsGroundY !== null && obsArcY !== null && (
          <g>
            <line
              x1={obsX.toFixed(1)}
              y1={obsGroundY.toFixed(1)}
              x2={obsX.toFixed(1)}
              y2={obsArcY.toFixed(1)}
              stroke="#EF4444"
              strokeWidth="1.6"
              strokeDasharray="2 2"
            />
            <circle
              cx={obsX.toFixed(1)}
              cy={obsGroundY.toFixed(1)}
              r="4.2"
              fill="#EF4444"
              stroke="#F59E0B"
              strokeWidth="1.2"
            />
            <text
              x={Math.min(248, Math.max(52, obsX)).toFixed(1)}
              y={Math.max(24, obsGroundY - 6).toFixed(1)}
              textAnchor="middle"
              fill="#F59E0B"
              fontSize="8.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              ⚠ {tc.obstacleGroundM}m
            </text>
          </g>
        )}
        <circle cx="16" cy={my.toFixed(1)} r="4" fill="#EF4444" stroke="#F5F3EE" strokeWidth="1" />
        <circle cx="284" cy={ty.toFixed(1)} r="4" fill="#38BDF8" stroke="#F5F3EE" strokeWidth="1" />
        <text x="16" y="12" fill="#F5F3EE" fontSize="9" fontFamily="JetBrains Mono, monospace">
          M {solution.mortarEffectiveElevM}m
        </text>
        <text
          x="284"
          y="12"
          textAnchor="end"
          fill="#D4AF37"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
        >
          T {solution.targetEffectiveElevM}m
        </text>
      </svg>
    </div>
  );
};

export const ArmaReforgerWorkspace: React.FC<ArmaReforgerWorkspaceProps> = ({
  t,
  locale,
  games,
  activeGameId,
  onChangeGame,
}) => {
  const isAr = locale === 'ar';
  const mapControlRef = useRef<{
    zoomIn: () => void;
    zoomOut: () => void;
    fitIsland: () => void;
    focusSolution: () => void;
    flyToPoint: (x: number, y: number) => void;
  } | null>(null);

  const [terrainId, setTerrainId] = useState<ArmaTerrainId>('everon');
  const activeTerrain = ARMA_REFORGER_MAPS[terrainId];

  const [basemap, setBasemap] = useState<ArmaBasemapStyle>('topographic');
  const [showGrid, setShowGrid] = useState(true);
  const [showPois, setShowPois] = useState(true);
  const [showDistanceCircles, setShowDistanceCircles] = useState(true);
  const [distanceCircleStep, setDistanceCircleStep] = useState<0 | 500 | 1000>(0);
  const [placementTarget, setPlacementTarget] = useState<ArmaPlacementTarget>('target');

  const [mortarPos, setMortarPos] = useState<{ x: number; y: number }>(() =>
    clampGameCoordsToWorld(
      'everon',
      ARMA_REFORGER_MAPS.everon.defaultMortar.x,
      ARMA_REFORGER_MAPS.everon.defaultMortar.y,
    ),
  );
  const [targetPos, setTargetPos] = useState<{ x: number; y: number }>(() =>
    clampGameCoordsToWorld(
      'everon',
      ARMA_REFORGER_MAPS.everon.defaultTarget.x,
      ARMA_REFORGER_MAPS.everon.defaultTarget.y,
    ),
  );

  // Manual ASL elevation overrides (null = auto-sampled terrain ASL) + building roof offsets + 1-click inline edit
  const [mortarElevOverride, setMortarElevOverride] = useState<number | null>(null);
  const [targetElevOverride, setTargetElevOverride] = useState<number | null>(null);
  const [mortarBuildingM, setMortarBuildingM] = useState<number>(0);
  const [targetBuildingM, setTargetBuildingM] = useState<number>(0);

  // Separated Weapon Profiles (M252 81mm vs 2B14 82mm), Optional Charge Rings (OFF by default), and Shell Preset
  const [weaponId, setWeaponId] = useState<MortarWeaponId>('m252_81mm');
  const [chargeRingsEnabled, setChargeRingsEnabled] = useState<boolean>(false);
  const [chargeAutoSelect, setChargeAutoSelect] = useState<boolean>(true);
  const [chargeRing, setChargeRing] = useState<MortarChargeRing>(2);
  const [shellPreset, setShellPreset] = useState<ShellPresetId>('he');
  const [shellWeightKg, setShellWeightKg] = useState<number>(4.5);
  const [editablePresetWeights, setEditablePresetWeights] = useState<Partial<Record<string, number>>>(
    {},
  );
  const [weaponTunings, setWeaponTunings] = useState<Record<MortarWeaponId, MortarWeaponTuning>>(
    () => loadStoredWeaponTunings(),
  );

  // Wind controls (default 0 m/s until manually configured)
  const [windSpeedMs, setWindSpeedMs] = useState<number>(0);
  const [windDirectionDeg, setWindDirectionDeg] = useState<number>(0);

  // Forward Observer fire corrections (meters)
  const [foLateralMeters, setFoLateralMeters] = useState<number>(0);
  const [foRangeMeters, setFoRangeMeters] = useState<number>(0);

  // UI tabs & z-[9999] drawers
  const [desktopTab, setDesktopTab] = useState<DesktopPanelTab>('solution');
  const [mobileTab, setMobileTab] = useState<MobileBottomTab>('calculator');
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [windDrawerOpen, setWindDrawerOpen] = useState(false);
  const [hoverTelemetry, setHoverTelemetry] = useState<{
    x: number;
    y: number;
    elevM: number;
  } | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<{
    name: string;
    elevM: number;
    x: number;
    y: number;
  } | null>(null);
  const [shotHistory, setShotHistory] = useState<ShotHistoryEntry[]>(() => loadShotHistory());
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [landmarkSearch, setLandmarkSearch] = useState('');
  const [landmarkDropdownOpen, setLandmarkDropdownOpen] = useState(false);
  const mapShellRef = useRef<HTMLDivElement | null>(null);
  const landmarkSearchWrapRef = useRef<HTMLDivElement | null>(null);

  const [resolvedMedia, setResolvedMedia] = useState<ResolvedTerrainMedia>(() => ({
    kind: 'missing',
    expectedFiles: [`./data/maps/${terrainId}.webp`, `./data/maps/${terrainId}.png`],
  }));

  useEffect(() => {
    void hydrateCatalogFromPublicCalibration();
    const onCatalogUpdate = () => setCatalogRevision((prev) => prev + 1);
    window.addEventListener(ARMA_CATALOG_EVENT, onCatalogUpdate);
    return () => window.removeEventListener(ARMA_CATALOG_EVENT, onCatalogUpdate);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (typeof document !== 'undefined' && !document.fullscreenElement) {
        setIsMapFullscreen((prev) => (prev ? false : prev));
      }
      window.dispatchEvent(new Event('resize'));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLandmarkDropdownOpen(false);
        setMobileToolsOpen(false);
        setIsMapFullscreen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        landmarkSearchWrapRef.current &&
        !landmarkSearchWrapRef.current.contains(e.target as Node)
      ) {
        setLandmarkDropdownOpen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isMapFullscreen]);

  const handleToggleFullscreen = () => {
    setIsMapFullscreen((prev) => {
      const next = !prev;
      const el = mapShellRef.current;
      try {
        if (next && el && typeof el.requestFullscreen === 'function') {
          void el.requestFullscreen().catch(() => {});
        } else if (!next && typeof document !== 'undefined' && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {
        // Fallback smoothly to fixed-viewport fullscreen overlay
      }
      return next;
    });
  };

  const calibratedEntry = useMemo(
    () => getCalibratedCatalogForTerrain(terrainId),
    [terrainId, catalogRevision],
  );
  const activePoiList = useMemo(
    () =>
      calibratedEntry.calibratedPois && calibratedEntry.calibratedPois.length > 0
        ? calibratedEntry.calibratedPois
        : activeTerrain.pois,
    [calibratedEntry.calibratedPois, activeTerrain.pois],
  );

  const filteredLandmarks = useMemo(() => {
    const q = landmarkSearch.trim().toLowerCase();
    if (!q) return activePoiList.slice(0, 10);
    return activePoiList
      .filter(
        (p) =>
          p.nameAr.toLowerCase().includes(q) ||
          p.nameEn.toLowerCase().includes(q) ||
          p.kind.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [activePoiList, landmarkSearch]);

  // Switch between ONLY the 3 official Arma Reforger terrains cleanly
  const handleSelectTerrain = (nextId: ArmaTerrainId) => {
    const nextSpec = ARMA_REFORGER_MAPS[nextId];
    setTerrainId(nextId);
    setMortarPos(
      clampGameCoordsToWorld(nextId, nextSpec.defaultMortar.x, nextSpec.defaultMortar.y),
    );
    setTargetPos(
      clampGameCoordsToWorld(nextId, nextSpec.defaultTarget.x, nextSpec.defaultTarget.y),
    );
    setMortarElevOverride(null);
    setTargetElevOverride(null);
    setMortarBuildingM(0);
    setTargetBuildingM(0);
    setFoLateralMeters(0);
    setFoRangeMeters(0);
    setSelectedPoi(null);
  };

  useEffect(() => {
    saveShotHistory(shotHistory);
  }, [shotHistory]);

  useEffect(() => {
    saveStoredWeaponTunings(weaponTunings);
  }, [weaponTunings]);

  const activeWeaponProfile = MORTAR_WEAPON_PROFILES[weaponId];
  const activeShellSpec = useMemo(
    () => getWeaponShellSpec(weaponId, shellPreset, shellWeightKg),
    [weaponId, shellPreset, shellWeightKg],
  );
  const weaponShellPresets = useMemo(
    () => getShellPresetsForWeapon(weaponId),
    [weaponId],
  );

  const prevChargeHysteresisRef = useRef<{ key: string; ring: MortarChargeRing } | null>(null);
  const hysteresisContextKey = `${terrainId}:${weaponId}:${shellPreset}:${formatWeightKg(shellWeightKg)}:${chargeRingsEnabled ? '1' : '0'}:${chargeAutoSelect ? '1' : '0'}`;

  const solution = useMemo(() => {
    const previousChargeRing =
      prevChargeHysteresisRef.current?.key === hysteresisContextKey
        ? prevChargeHysteresisRef.current.ring
        : undefined;
    return calculateUnifiedMortarSolution({
      terrainId,
      weaponId,
      chargeRing,
      chargeRingsEnabled,
      chargeAutoSelect,
      previousChargeRing,
      shellPreset,
      shellWeightKg,
      mortarX: mortarPos.x,
      mortarY: mortarPos.y,
      targetX: targetPos.x,
      targetY: targetPos.y,
      mortarElevationOverrideM: mortarElevOverride,
      targetElevationOverrideM: targetElevOverride,
      mortarBuildingHeightM: mortarBuildingM,
      targetBuildingHeightM: targetBuildingM,
      windSpeedMs,
      windDirectionDeg,
      foLateralMeters,
      foRangeMeters,
      calibratedWorldSizeMeters: calibratedEntry.worldSizeMeters,
      referencePois: activePoiList,
      tuning: weaponTunings[weaponId],
    });
  }, [
    terrainId,
    weaponId,
    chargeRing,
    chargeRingsEnabled,
    chargeAutoSelect,
    hysteresisContextKey,
    shellPreset,
    shellWeightKg,
    mortarPos,
    targetPos,
    mortarElevOverride,
    targetElevOverride,
    mortarBuildingM,
    targetBuildingM,
    windSpeedMs,
    windDirectionDeg,
    foLateralMeters,
    foRangeMeters,
    calibratedEntry.worldSizeMeters,
    activePoiList,
    weaponTunings,
  ]);

  useEffect(() => {
    prevChargeHysteresisRef.current = {
      key: hysteresisContextKey,
      ring: solution.chargeRing,
    };
  }, [hysteresisContextKey, solution.chargeRing]);

  const getEffectivePresetWeight = (
    wId: MortarWeaponId,
    pId: ShellPresetId,
    baseWeight: number,
  ): number => {
    if (pId === 'custom') return shellWeightKg;
    const saved = editablePresetWeights[`${wId}:${pId}`];
    return typeof saved === 'number' && Number.isFinite(saved) ? saved : baseWeight;
  };

  // Comparison across active weapon's shells at current distance & ΔH
  const shellWeightComparison = useMemo(() => {
    const hasTraining = Boolean(MORTAR_WEAPON_PROFILES[weaponId].shells.training);
    const comparePresets: Array<'flare' | 'he' | 'smoke' | 'training'> = hasTraining
      ? ['flare', 'he', 'smoke', 'training']
      : ['flare', 'he', 'smoke'];
    return comparePresets.map((presetKey) => {
      const spec = getWeaponShellSpec(weaponId, presetKey);
      const effectiveW = getEffectivePresetWeight(weaponId, presetKey, spec.weightKg);
      return calculateUnifiedMortarSolution({
        terrainId,
        weaponId,
        chargeRing,
        chargeRingsEnabled,
        chargeAutoSelect,
        shellPreset: presetKey,
        shellWeightKg: effectiveW,
        mortarX: mortarPos.x,
        mortarY: mortarPos.y,
        targetX: targetPos.x,
        targetY: targetPos.y,
        mortarElevationOverrideM: mortarElevOverride,
        targetElevationOverrideM: targetElevOverride,
        mortarBuildingHeightM: mortarBuildingM,
        targetBuildingHeightM: targetBuildingM,
        windSpeedMs,
        windDirectionDeg,
        foLateralMeters,
        foRangeMeters,
        calibratedWorldSizeMeters: calibratedEntry.worldSizeMeters,
        referencePois: activePoiList,
        tuning: weaponTunings[weaponId],
      });
    });
  }, [
    terrainId,
    weaponId,
    chargeRing,
    chargeRingsEnabled,
    chargeAutoSelect,
    editablePresetWeights,
    shellWeightKg,
    mortarPos,
    targetPos,
    mortarElevOverride,
    targetElevOverride,
    mortarBuildingM,
    targetBuildingM,
    windSpeedMs,
    windDirectionDeg,
    foLateralMeters,
    foRangeMeters,
    calibratedEntry.worldSizeMeters,
    activePoiList,
    weaponTunings,
  ]);

  const handleSelectWeapon = (nextWeaponId: MortarWeaponId) => {
    setWeaponId(nextWeaponId);
    const supportsTraining = Boolean(MORTAR_WEAPON_PROFILES[nextWeaponId].shells.training);
    const resolvedPreset: ShellPresetId =
      shellPreset === 'training' && !supportsTraining ? 'he' : shellPreset;
    if (resolvedPreset !== shellPreset) {
      setShellPreset(resolvedPreset);
    }
    if (resolvedPreset !== 'custom') {
      const nextSpec = getWeaponShellSpec(nextWeaponId, resolvedPreset);
      setShellWeightKg(getEffectivePresetWeight(nextWeaponId, resolvedPreset, nextSpec.weightKg));
      if (
        nextWeaponId === 'm252_81mm' &&
        resolvedPreset !== 'he' &&
        resolvedPreset !== 'training' &&
        chargeRing === 0
      ) {
        setChargeRing(1);
      }
    }
  };

  const handleSelectShellPreset = (presetId: ShellPresetId) => {
    setShellPreset(presetId);
    if (presetId !== 'custom') {
      const spec = getWeaponShellSpec(weaponId, presetId);
      setShellWeightKg(getEffectivePresetWeight(weaponId, presetId, spec.weightKg));
      if (
        weaponId === 'm252_81mm' &&
        presetId !== 'he' &&
        presetId !== 'training' &&
        chargeRing === 0
      ) {
        setChargeRing(1);
      }
    }
  };

  const handleCustomWeightChange = (nextWeight: number) => {
    setShellPreset('custom');
    setShellWeightKg(clampShellWeightKg(nextWeight));
  };

  const handleEditablePresetWeightChange = (
    wId: MortarWeaponId,
    pId: ShellPresetId,
    nextWeight: number,
  ) => {
    const clamped = clampShellWeightKg(nextWeight);
    setEditablePresetWeights((prev) => ({ ...prev, [`${wId}:${pId}`]: clamped }));
    if (wId === weaponId && pId === shellPreset) {
      setShellWeightKg(clamped);
    }
  };

  const handleResetEditablePresetWeight = (wId: MortarWeaponId, pId: ShellPresetId) => {
    const baseSpec = getWeaponShellSpec(wId, pId);
    setEditablePresetWeights((prev) => {
      const next = { ...prev };
      delete next[`${wId}:${pId}`];
      return next;
    });
    if (wId === weaponId && pId === shellPreset) {
      setShellWeightKg(baseSpec.weightKg);
    }
  };

  const handleSetMortarPos = (x: number, y: number, buildingHeightM = 0) => {
    const clamped = clampGameCoordsToWorld(terrainId, x, y, calibratedEntry.worldSizeMeters);
    setMortarPos(clamped);
    setMortarElevOverride(null);
    setMortarBuildingM(buildingHeightM);
  };

  const handleSetTargetPos = (x: number, y: number, buildingHeightM = 0) => {
    const clamped = clampGameCoordsToWorld(terrainId, x, y, calibratedEntry.worldSizeMeters);
    setTargetPos(clamped);
    setTargetElevOverride(null);
    setTargetBuildingM(buildingHeightM);
    setFoLateralMeters(0);
    setFoRangeMeters(0);
  };

  const handleResetAll = () => {
    setFoLateralMeters(0);
    setFoRangeMeters(0);
    setMortarElevOverride(null);
    setTargetElevOverride(null);
    setMortarBuildingM(0);
    setTargetBuildingM(0);
  };

  const handleRecordShot = () => {
    const entry: ShotHistoryEntry = {
      id: `shot_${Date.now().toString(36)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      terrainId,
      weaponId,
      shellWeightKg: solution.shellWeightKg,
      rangeMeters: solution.rangeMeters,
      elevationDeg: solution.displayElevationDeg,
      azimuthDeg: solution.displayAzimuthDeg,
      tofSeconds: solution.tofSeconds,
      deltaHMeters: solution.deltaHMeters,
    };
    setShotHistory((prev) => [entry, ...prev].slice(0, 20));
  };

  const sampledMortarM = sampleTerrainElevationM(
    terrainId,
    mortarPos.x,
    mortarPos.y,
    activePoiList,
  );
  const sampledTargetM = sampleTerrainElevationM(
    terrainId,
    solution.correctedTargetX,
    solution.correctedTargetY,
    activePoiList,
  );

  /** Separated Weapon Ammunition & Shell Selector */
  const renderShellSelectorCards = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[#D4AF37]">
          {isAr
            ? `ذخائر ${weaponId === 'm252_81mm' ? 'M252 الأمريكية (81 ملم)' : '2B14 الروسية (82 ملم)'}`
            : `${weaponId === 'm252_81mm' ? 'US M252 (81mm)' : 'RU 2B14 (82mm)'} Ammunition`}
        </span>
        <span className={isAr ? 'font-arabic text-[#9CA3AF]' : 'font-mono-telemetry text-[#9CA3AF]'}>
          {activeWeaponProfile.sightName} · {activeWeaponProfile.milCircle} mils
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {weaponShellPresets.map((preset) => {
          const active = shellPreset === preset.id;
          const displayW = getEffectivePresetWeight(weaponId, preset.id, preset.weightKg);
          const reachKm = getEstimatedMaxRangeKm(displayW, weaponId, preset.id);

          if (preset.id === 'custom') {
            return (
              <div
                key={preset.id}
                onClick={() => handleSelectShellPreset('custom')}
                className={`p-3 rounded-lg border transition-colors cursor-pointer space-y-2 ${
                  active
                    ? 'bg-[#151922] border-[#D4AF37]'
                    : 'bg-[#0A0C10] border-[#D4AF37]/25 hover:border-[#D4AF37]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#F5F3EE]">
                      {isAr ? preset.nameAr : preset.nameEn}
                    </div>
                    <div className="text-[11px] text-[#9CA3AF]">
                      {isAr ? preset.roleAr : preset.roleEn}
                    </div>
                  </div>
                  <span dir="ltr" className="text-[11px] font-mono-telemetry text-[#D4AF37]">
                    {reachKm} km
                  </span>
                </div>

                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-label={isAr ? 'إنقاص الوزن' : 'Decrease weight'}
                    onClick={() => handleCustomWeightChange(shellWeightKg - 0.05)}
                    className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={2.0}
                    max={8.0}
                    step={0.05}
                    value={shellWeightKg}
                    onChange={(e) => handleCustomWeightChange(Number(e.target.value))}
                    aria-label={isAr ? 'وزن القذيفة بالكيلوجرام' : 'Shell weight in kg'}
                    className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/40 text-center font-mono-telemetry text-xs font-bold text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="button"
                    aria-label={isAr ? 'زيادة الوزن' : 'Increase weight'}
                    onClick={() => handleCustomWeightChange(shellWeightKg + 0.05)}
                    className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="range"
                  min={2.0}
                  max={8.0}
                  step={0.05}
                  value={shellWeightKg}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => handleCustomWeightChange(Number(e.target.value))}
                  aria-label={isAr ? 'شريط وزن القذيفة' : 'Shell weight slider'}
                  className="w-full accent-[#D4AF37]"
                />
              </div>
            );
          }

          if (preset.weightEditable) {
            const isModified = Math.abs(displayW - preset.weightKg) > 0.005;
            return (
              <div
                key={preset.id}
                onClick={() => handleSelectShellPreset(preset.id)}
                className={`p-3 rounded-lg border text-start transition-colors cursor-pointer space-y-2 ${
                  active
                    ? 'bg-[#151922] border-[#D4AF37]'
                    : 'bg-[#0A0C10] border-[#D4AF37]/25 hover:border-[#D4AF37]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#F5F3EE]">
                    {isAr ? preset.nameAr : preset.nameEn}
                  </span>
                  <span className="font-mono-telemetry text-xs font-bold text-[#D4AF37]" dir="ltr">
                    {formatWeightKg(displayW)} kg
                  </span>
                </div>
                <div className="text-[11px] text-[#9CA3AF]">
                  {isAr ? preset.roleAr : preset.roleEn}
                </div>
                <div
                  className="flex items-center gap-1.5 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    aria-label={isAr ? 'إنقاص وزن القذيفة' : 'Decrease preset weight'}
                    onClick={() =>
                      handleEditablePresetWeightChange(weaponId, preset.id, displayW - 0.05)
                    }
                    className="min-h-[34px] min-w-[34px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    min={2.0}
                    max={8.0}
                    step={0.05}
                    dir="ltr"
                    value={displayW}
                    onChange={(e) => {
                      handleSelectShellPreset(preset.id);
                      handleEditablePresetWeightChange(weaponId, preset.id, Number(e.target.value));
                    }}
                    aria-label={
                      isAr
                        ? `تعديل وزن ${preset.nameAr} بالكيلوجرام`
                        : `Edit ${preset.nameEn} weight in kg`
                    }
                    className="w-full min-h-[34px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/35 text-center font-mono-telemetry text-xs font-bold text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="button"
                    aria-label={isAr ? 'زيادة وزن القذيفة' : 'Increase preset weight'}
                    onClick={() =>
                      handleEditablePresetWeightChange(weaponId, preset.id, displayW + 0.05)
                    }
                    className="min-h-[34px] min-w-[34px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  {isModified && (
                    <button
                      type="button"
                      title={isAr ? 'استعادة الوزن الافتراضي' : 'Reset default weight'}
                      aria-label={isAr ? 'استعادة الوزن الافتراضي' : 'Reset default weight'}
                      onClick={() => handleResetEditablePresetWeight(weaponId, preset.id)}
                      className="min-h-[34px] min-w-[34px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#9CA3AF] hover:text-[#D4AF37] flex items-center justify-center"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {(preset.weightNoteAr || preset.weightNoteEn) && (
                  <div className="text-[10px] leading-snug text-[#F59E0B] font-arabic">
                    {isAr ? preset.weightNoteAr : preset.weightNoteEn}
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] font-arabic pt-0.5">
                  <span className="text-[#9CA3AF]">{isAr ? 'أقصى مدى' : 'Max Reach'}</span>
                  <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
                    {reachKm} km
                  </span>
                </div>
              </div>
            );
          }

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectShellPreset(preset.id)}
              className={`p-3 rounded-lg border text-start transition-colors space-y-1.5 min-h-[44px] ${
                active
                  ? 'bg-[#151922] border-[#D4AF37]'
                  : 'bg-[#0A0C10] border-[#D4AF37]/25 hover:border-[#D4AF37]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#F5F3EE]">
                  {isAr ? preset.nameAr : preset.nameEn}
                </span>
                <span className="font-mono-telemetry text-xs font-bold text-[#D4AF37]" dir="ltr">
                  {formatWeightKg(displayW)} kg
                </span>
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                {isAr ? preset.roleAr : preset.roleEn}
              </div>
              <div className="flex items-center justify-between text-[11px] font-arabic pt-1">
                <span className="text-[#9CA3AF]">
                  {isAr ? 'أقصى مدى' : 'Max Reach'}
                </span>
                <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
                  {reachKm} km
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Ammunition Comparison at Current Distance */}
      <div className="bg-[#0A0C10] border border-[#D4AF37]/20 rounded-lg p-2.5 space-y-1.5">
        <div className="text-[11px] font-semibold text-[#9CA3AF]">
          {isAr
            ? `مقارنة الذخائر عند ${solution.rangeMeters} م (${weaponId === 'm252_81mm' ? 'M252' : '2B14'})`
            : `Ammo Comparison at ${solution.rangeMeters}m (${weaponId === 'm252_81mm' ? 'M252' : '2B14'})`}
        </div>
        <div
          dir="ltr"
          className={`grid gap-1.5 text-[11px] font-mono-telemetry ${
            shellWeightComparison.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
          }`}
        >
          {shellWeightComparison.map((cmp) => (
            <div
              key={cmp.ammoCode}
              className={`p-1.5 rounded border text-center ${
                cmp.shellPreset === solution.shellPreset
                  ? 'border-[#D4AF37] bg-[#151922] text-[#D4AF37]'
                  : 'border-[#D4AF37]/15 bg-[#11141B] text-[#F5F3EE]'
              }`}
            >
              <div className="font-bold">{cmp.ammoCode}</div>
              <div className="text-[10px] text-[#9CA3AF]">{formatWeightKg(cmp.shellWeightKg)} kg</div>
              <div>{cmp.displayElevationDeg}°</div>
              <div className="text-[10px] text-[#38BDF8]">{cmp.elevationMilsFormatted}</div>
              <div className="text-[#9CA3AF]">{cmp.tofSeconds} s</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  /** Shared Wind Vector & Compass Panel (Spec 05) */
  const renderWindPanelBody = () => (
    <div className="space-y-3">
      <InteractiveWindCompass
        windDirectionDeg={windDirectionDeg}
        firingAzimuthDeg={solution.baseAzimuthDeg}
        windSpeedMs={windSpeedMs}
        onChangeWindDirection={setWindDirectionDeg}
        isAr={isAr}
      />

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>{isAr ? 'سرعة الرياح' : 'Wind Speed'}</span>
            <span dir="ltr" className="font-mono-telemetry text-[#D4AF37] font-bold">
              {windSpeedMs.toFixed(1)} m/s
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={25}
            step={0.2}
            value={windSpeedMs}
            onChange={(e) => setWindSpeedMs(Number(e.target.value))}
            aria-label={isAr ? 'سرعة الرياح' : 'Wind Speed'}
            className="w-full accent-[#D4AF37]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>{isAr ? 'اتجاه الرياح' : 'Wind Bearing'}</span>
            <span dir="ltr" className="font-mono-telemetry text-[#38BDF8] font-bold">
              {String(windDirectionDeg).padStart(3, '0')}°
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={359}
            step={1}
            value={windDirectionDeg}
            onChange={(e) => setWindDirectionDeg(Number(e.target.value))}
            aria-label={isAr ? 'اتجاه الرياح' : 'Wind Bearing'}
            className="w-full accent-[#38BDF8]"
          />
        </div>
      </div>

      {/* Explicit Headwind / Crosswind Equations (Spec 05) */}
      <div
        dir="ltr"
        className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-1.5 text-[11px] font-mono-telemetry text-start"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#9CA3AF]">Headwind = V·cos(Δθ)</span>
          <span className="text-[#F5F3EE] font-semibold">
            {solution.headwindMs >= 0 ? `+${solution.headwindMs}` : solution.headwindMs} m/s (
            {solution.windElevationDeg >= 0
              ? `+${solution.windElevationDeg}`
              : solution.windElevationDeg}
            ° Elev)
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#9CA3AF]">Crosswind = V·sin(Δθ)</span>
          <span className="text-[#F5F3EE] font-semibold">
            {solution.crosswindMs >= 0 ? `+${solution.crosswindMs}` : solution.crosswindMs} m/s (
            {solution.windAzimuthDeg >= 0
              ? `+${solution.windAzimuthDeg}`
              : solution.windAzimuthDeg}
            ° Az)
          </span>
        </div>
        <div className="pt-1.5 border-t border-[#D4AF37]/15 text-[#D4AF37]">
          <div>{solution.elevationEquation}</div>
          <div>{solution.azimuthEquation}</div>
        </div>
      </div>
    </div>
  );

  /** Shared Forward Observer Fire Correction Panel (Spec 07) */
  const renderForwardObserverPanel = () => (
    <div className="space-y-3">
      <div className="bg-[#0A0C10] border border-[#D4AF37]/45 rounded-xl p-3 text-center space-y-1">
        <div className="text-[11px] font-semibold text-[#9CA3AF]">
          {isAr ? 'لوحة تصحيح الراصد الأمامي' : 'Forward Observer Fire Correction'}
        </div>
        <div className="font-arabic text-sm sm:text-base font-bold text-[#D4AF37]">
          {isAr ? (
            <>
              الزاوية{' '}
              <span className="font-mono-telemetry" dir="ltr">
                {solution.displayElevationDeg}°
              </span>{' '}
              • السمت{' '}
              <span className="font-mono-telemetry" dir="ltr">
                {solution.displayAzimuthDeg}°
              </span>{' '}
              • المدى{' '}
              <span className="font-mono-telemetry" dir="ltr">
                {solution.rangeMeters} m
              </span>
            </>
          ) : (
            <span className="font-mono-telemetry">
              ANGLE {solution.displayElevationDeg}° • AZIMUTH {solution.displayAzimuthDeg}° • RANGE{' '}
              {solution.rangeMeters}m
            </span>
          )}
        </div>
        <div className="text-[11px] font-arabic text-[#9CA3AF]">
          {isAr ? (
            <>
              انحراف جانبي:{' '}
              <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
                {foLateralMeters >= 0 ? `+${foLateralMeters}` : foLateralMeters} m
              </span>{' '}
              · تعديل مدى:{' '}
              <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
                {foRangeMeters >= 0 ? `+${foRangeMeters}` : foRangeMeters} m
              </span>
            </>
          ) : (
            <span className="font-mono-telemetry">
              Lateral: {foLateralMeters >= 0 ? `+${foLateralMeters}` : foLateralMeters}m · Range Shift:{' '}
              {foRangeMeters >= 0 ? `+${foRangeMeters}` : foRangeMeters}m
            </span>
          )}
        </div>
      </div>

      {/* Lateral Shift Buttons */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-[#D4AF37]">
          {isAr ? 'الإزاحة الجانبية (يسار / يمين)' : 'Lateral Shift (Left / Right)'}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { arLabel: 'يسار', val: '-100m', enLabel: 'LEFT -100m', delta: -100 },
            { arLabel: 'يسار', val: '-50m', enLabel: 'LEFT -50m', delta: -50 },
            { arLabel: 'يمين', val: '+50m', enLabel: 'RIGHT +50m', delta: 50 },
            { arLabel: 'يمين', val: '+100m', enLabel: 'RIGHT +100m', delta: 100 },
          ].map((btn) => (
            <button
              key={btn.enLabel}
              type="button"
              onClick={() => setFoLateralMeters((prev) => prev + btn.delta)}
              className="min-h-[46px] px-2.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 hover:border-[#D4AF37] text-xs font-arabic font-bold text-[#F5F3EE] transition-colors flex items-center justify-center gap-1"
            >
              {isAr ? (
                <>
                  <span>{btn.arLabel}</span>
                  <span className="font-mono-telemetry text-[#D4AF37]" dir="ltr">
                    {btn.val}
                  </span>
                </>
              ) : (
                <span className="font-mono-telemetry">{btn.enLabel}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Range Adjustment Buttons */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-[#D4AF37]">
          {isAr ? 'تصحيح المدى (إضافة / إنقاص)' : 'Range Adjustments (Add / Drop)'}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { arLabel: 'إضافة', val: '+100m', enLabel: 'ADD +100m', delta: 100 },
            { arLabel: 'إضافة', val: '+50m', enLabel: 'ADD +50m', delta: 50 },
            { arLabel: 'إنقاص', val: '-50m', enLabel: 'DROP -50m', delta: -50 },
            { arLabel: 'إنقاص', val: '-100m', enLabel: 'DROP -100m', delta: -100 },
          ].map((btn) => (
            <button
              key={btn.enLabel}
              type="button"
              onClick={() => setFoRangeMeters((prev) => prev + btn.delta)}
              className="min-h-[46px] px-2.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 hover:border-[#D4AF37] text-xs font-arabic font-bold text-[#F5F3EE] transition-colors flex items-center justify-center gap-1"
            >
              {isAr ? (
                <>
                  <span>{btn.arLabel}</span>
                  <span className="font-mono-telemetry text-[#D4AF37]" dir="ltr">
                    {btn.val}
                  </span>
                </>
              ) : (
                <span className="font-mono-telemetry">{btn.enLabel}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={handleResetAll}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/40 bg-[#151922] text-xs font-bold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4 text-[#D4AF37]" />
          <span>{isAr ? 'إعادة ضبط (Reset)' : 'Reset'}</span>
        </button>
        <button
          type="button"
          onClick={handleRecordShot}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold hover:bg-[#e2be4b] flex items-center justify-center gap-2"
        >
          <Target className="w-4 h-4" />
          <span>{isAr ? 'تسجيل الرمية' : 'Log Shot'}</span>
        </button>
      </div>

      {shotHistory.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[#D4AF37]/20">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#D4AF37]" />
              {isAr ? 'سجل الرمايات المحفوظ' : 'Saved Fire Log'}
            </span>
            <button
              type="button"
              onClick={() => setShotHistory([])}
              className="text-[11px] text-[#D4AF37] hover:underline"
            >
              {isAr ? 'مسح السجل' : 'Clear'}
            </button>
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {shotHistory.map((item) => (
              <div
                key={item.id}
                className="p-2 rounded bg-[#0A0C10] border border-[#D4AF37]/20 flex items-center justify-between gap-2 text-[11px] font-mono-telemetry"
              >
                <span dir="ltr" className="text-[#9CA3AF]">
                  {item.timestamp} · {ARMA_REFORGER_MAPS[item.terrainId].nameEn}
                </span>
                <span dir="ltr" className="text-[#F5F3EE] font-semibold">
                  {item.elevationDeg}° / {item.azimuthDeg}° · {item.rangeMeters} m
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const activeTuning = weaponTunings[weaponId] || DEFAULT_WEAPON_TUNING;
  const updateActiveTuning = (patch: Partial<MortarWeaponTuning>) => {
    setWeaponTunings((prev) => ({
      ...prev,
      [weaponId]: normalizeWeaponTuning({
        ...(prev[weaponId] || DEFAULT_WEAPON_TUNING),
        ...patch,
      }),
    }));
  };
  const resetActiveTuning = () => {
    setWeaponTunings((prev) => ({
      ...prev,
      [weaponId]: { ...DEFAULT_WEAPON_TUNING },
    }));
  };

  /** Personal Weapon Calibration Panel (from Jafar20gg/arma-reforger00: Range %, Elevation offset mils, Min elevation lock) */
  const renderWeaponCalibrationPanel = () => {
    const isModified =
      activeTuning.rangeScalePct !== 0 ||
      activeTuning.elevationOffsetMils !== 0 ||
      (activeTuning.minElevationLockDeg ?? 0) > 0;
    const minLockEnabled = (activeTuning.minElevationLockDeg ?? 0) > 0;
    const minLockValue = minLockEnabled
      ? (activeTuning.minElevationLockDeg as number)
      : activeWeaponProfile.minElevDeg;

    return (
      <div data-testid="arma-calibration-panel" className="space-y-3">
        <div className="bg-[#0A0C10] border border-[#D4AF37]/40 rounded-xl p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#D4AF37] flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {isAr ? 'المعايرة الشخصية للسلاح' : 'Personal Weapon Calibration'}
            </span>
            <span dir="ltr" className="font-mono-telemetry text-[10.5px] text-[#38BDF8] font-bold">
              {weaponId === 'm252_81mm' ? 'M252 81mm · 6400' : '2B14 82mm · 6000'}
            </span>
          </div>
          <p className="text-[11px] font-arabic text-[#9CA3AF] leading-relaxed">
            {isAr
              ? 'اضبط نسبة المدى وإزاحة زاوية الرفع (بالميل) أو قفل زاوية الرفع الدنيا لكل هاون بشكل مستقل دون المساس بجدول اللعبة المؤكد.'
              : 'Fine-tune horizontal range %, elevation mil offset, and minimum elevation lock independently per mortar without altering verified baseline tables.'}
          </p>
        </div>

        {/* Range Scale (%) */}
        <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#F5F3EE]">
              {isAr ? 'نسبة المدى (Range %)' : 'Range Scale (%)'}
            </span>
            <span dir="ltr" className="font-mono-telemetry font-bold text-[#D4AF37]">
              {activeTuning.rangeScalePct >= 0
                ? `+${activeTuning.rangeScalePct.toFixed(1)}%`
                : `${activeTuning.rangeScalePct.toFixed(1)}%`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={isAr ? 'إنقاص نسبة المدى' : 'Decrease range scale'}
              onClick={() => updateActiveTuning({ rangeScalePct: activeTuning.rangeScalePct - 0.5 })}
              className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              dir="ltr"
              data-testid="cal-range-pct-input"
              min={-20}
              max={20}
              step={0.5}
              value={activeTuning.rangeScalePct}
              onChange={(e) => updateActiveTuning({ rangeScalePct: Number(e.target.value) })}
              aria-label={isAr ? 'إدخال نسبة المدى %' : 'Range scale percentage input'}
              className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/35 text-center font-mono-telemetry text-xs font-bold text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="button"
              aria-label={isAr ? 'زيادة نسبة المدى' : 'Increase range scale'}
              onClick={() => updateActiveTuning({ rangeScalePct: activeTuning.rangeScalePct + 0.5 })}
              className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="range"
            min={-20}
            max={20}
            step={0.5}
            value={activeTuning.rangeScalePct}
            onChange={(e) => updateActiveTuning({ rangeScalePct: Number(e.target.value) })}
            aria-label={isAr ? 'شريط نسبة المدى' : 'Range scale slider'}
            className="w-full accent-[#D4AF37]"
          />
          <div className="flex items-center justify-between text-[10.5px] font-mono-telemetry text-[#9CA3AF]" dir="ltr">
            <span>-20%</span>
            <span>Max Reach: {solution.weaponMaxRangeMeters} m</span>
            <span>+20%</span>
          </div>
        </div>

        {/* Elevation Offset (mils) */}
        <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#F5F3EE]">
              {isAr ? 'إزاحة الرفع (Elevation Offset)' : 'Elevation Offset (mils)'}
            </span>
            <span dir="ltr" className="font-mono-telemetry font-bold text-[#38BDF8]">
              {activeTuning.elevationOffsetMils >= 0
                ? `+${activeTuning.elevationOffsetMils}`
                : activeTuning.elevationOffsetMils}{' '}
              mils ({solution.elevationOffsetDeg >= 0 ? `+${solution.elevationOffsetDeg}` : solution.elevationOffsetDeg}°)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={isAr ? 'إنقاص إزاحة الرفع' : 'Decrease elevation offset'}
              onClick={() =>
                updateActiveTuning({ elevationOffsetMils: activeTuning.elevationOffsetMils - 1 })
              }
              className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              dir="ltr"
              data-testid="cal-elev-offset-input"
              min={-60}
              max={60}
              step={1}
              value={activeTuning.elevationOffsetMils}
              onChange={(e) => updateActiveTuning({ elevationOffsetMils: Number(e.target.value) })}
              aria-label={isAr ? 'إدخال إزاحة الرفع بالميل' : 'Elevation offset mils input'}
              className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/35 text-center font-mono-telemetry text-xs font-bold text-[#38BDF8] focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="button"
              aria-label={isAr ? 'زيادة إزاحة الرفع' : 'Increase elevation offset'}
              onClick={() =>
                updateActiveTuning({ elevationOffsetMils: activeTuning.elevationOffsetMils + 1 })
              }
              className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="range"
            min={-60}
            max={60}
            step={1}
            value={activeTuning.elevationOffsetMils}
            onChange={(e) => updateActiveTuning({ elevationOffsetMils: Number(e.target.value) })}
            aria-label={isAr ? 'شريط إزاحة الرفع' : 'Elevation offset slider'}
            className="w-full accent-[#38BDF8]"
          />
        </div>

        {/* Optional Min Elevation Lock (°) */}
        <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#F5F3EE]">
              {isAr ? 'قفل الحد الأدنى للرفع' : 'Min Elevation Lock'}
            </span>
            <button
              type="button"
              data-testid="cal-min-lock-toggle"
              onClick={() =>
                updateActiveTuning({
                  minElevationLockDeg: minLockEnabled ? 0 : Math.max(50, activeWeaponProfile.minElevDeg),
                })
              }
              className={`min-h-[30px] px-2.5 rounded text-[11px] font-bold border transition-colors ${
                minLockEnabled
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#11141B] text-[#9CA3AF] border-[#D4AF37]/25'
              }`}
            >
              {minLockEnabled ? (
                <span dir="ltr" className="font-mono-telemetry">
                  ON · {minLockValue.toFixed(1)}°
                </span>
              ) : isAr ? (
                'افتراضي السبطانة'
              ) : (
                'Tube Default'
              )}
            </button>
          </div>
          {minLockEnabled && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={45}
                  max={80}
                  step={0.5}
                  value={minLockValue}
                  onChange={(e) => updateActiveTuning({ minElevationLockDeg: Number(e.target.value) })}
                  aria-label={isAr ? 'شريط قفل الحد الأدنى للرفع' : 'Min elevation lock slider'}
                  className="w-full accent-[#D4AF37]"
                />
                <input
                  type="number"
                  dir="ltr"
                  data-testid="cal-min-lock-input"
                  min={45}
                  max={80}
                  step={0.5}
                  value={minLockValue}
                  onChange={(e) => updateActiveTuning({ minElevationLockDeg: Number(e.target.value) })}
                  aria-label={isAr ? 'قيمة قفل الحد الأدنى بالدرجة' : 'Min elevation lock degrees'}
                  className="w-18 min-h-[34px] px-1.5 rounded bg-[#11141B] border border-[#D4AF37]/35 text-center font-mono-telemetry text-xs font-bold text-[#D4AF37]"
                />
              </div>
              {!solution.inRange && solution.minElevationLockActive && (
                <div className="text-[11px] text-[#F59E0B] font-arabic">
                  {isAr
                    ? '▲ الزاوية المطلوبة أقل من قفل الحد الأدنى المحدد لهذه الرمية.'
                    : '▲ Required angle falls below your active minimum elevation lock.'}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="cal-reset-weapon-btn"
          disabled={!isModified}
          onClick={resetActiveTuning}
          className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
            isModified
              ? 'bg-[#151922] border-[#D4AF37]/55 text-[#F5F3EE] hover:border-[#D4AF37]'
              : 'bg-[#0A0C10] border-[#D4AF37]/15 text-[#9CA3AF]/50 cursor-not-allowed'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>{isAr ? 'إعادة ضبط معايرة هذا السلاح' : 'Reset Active Weapon Calibration'}</span>
        </button>
      </div>
    );
  };

  /** Separated Weapon Selector + Optional Charge Rings (0–4) Toggle (OFF by default) */
  const renderUnifiedWeaponAndCharges = () => {
    const minMilInfo =
      weaponId === 'm252_81mm' ? '800–1515 mils' : '0748–1415 mils';

    return (
      <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          {MORTAR_WEAPONS.map((w) => {
            const active = weaponId === w.id;
            const weaponLabel = isAr
              ? w.labelAr.replace(' (', '\u00A0(').replace(' ملم)', '\u00A0ملم)')
              : w.labelEn;
            return (
              <button
                key={w.id}
                type="button"
                data-testid={`weapon-btn-${w.id}`}
                onClick={() => handleSelectWeapon(w.id)}
                className={`min-h-[44px] px-2 py-1.5 rounded-lg text-[11px] xl:text-xs font-semibold border transition-colors whitespace-nowrap flex items-center justify-center ${
                  active
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#11141B] text-[#F5F3EE] border-[#D4AF37]/25 hover:border-[#D4AF37]'
                }`}
              >
                {weaponLabel}
              </button>
            );
          })}
        </div>

        {/* Sight, Angle Limits & Max Reach Summary */}
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono-telemetry text-[#9CA3AF]" dir="ltr">
          <span>
            {activeWeaponProfile.sightName} · {activeWeaponProfile.minElevDeg.toFixed(1)}°–{activeWeaponProfile.maxElevDeg.toFixed(1)}° ({minMilInfo})
          </span>
          <span className="text-[#D4AF37]">
            {solution.ammoCode} · Ch {solution.chargeRing} ≤ {solution.weaponMaxRangeMeters}m
          </span>
        </div>

        {solution.isEstimatedTable && (
          <div className="rounded-md bg-[#151922] border border-[#D4AF37]/25 px-2.5 py-1.5 text-[11px] text-[#D4AF37] font-arabic">
            {isAr
              ? `ملاحظة: بيانات ${solution.ammoCode} (${solution.weaponMaxRangeMeters}م) محسوبة عبر معادلة الوزن المخصصة.`
              : `Note: ${solution.ammoCode} (${solution.weaponMaxRangeMeters}m) uses the custom shell mass scaling curve.`}
          </div>
        )}

        {/* Optional Charge Rings (0–4) Toggle — OFF by default */}
        <div className="pt-1 border-t border-[#D4AF37]/15">
          <button
            type="button"
            role="switch"
            aria-checked={chargeRingsEnabled}
            data-testid="charge-rings-toggle"
            onClick={() => setChargeRingsEnabled((prev) => !prev)}
            className="w-full min-h-[42px] px-3 py-1.5 rounded-lg bg-[#11141B] border border-[#D4AF37]/30 hover:border-[#D4AF37] flex items-center justify-between gap-2 text-xs transition-colors"
          >
            <span className="font-semibold text-[#F5F3EE]">
              {isAr ? 'نظام الحشوات (0–4)' : 'Charge Rings (0–4)'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono-telemetry text-[11px] font-bold px-2 py-0.5 rounded ${
                chargeRingsEnabled
                  ? 'bg-[#D4AF37] text-[#0A0C10]'
                  : 'bg-[#0A0C10] text-[#9CA3AF] border border-[#D4AF37]/25'
              }`}
            >
              {chargeRingsEnabled ? (isAr ? 'ON · مفعّل' : 'ON') : isAr ? 'OFF · مطفأ' : 'OFF'}
            </span>
          </button>
        </div>

        {/* When OFF: Hide 0-4 buttons completely & show weapon max-range warning only if out of weapon reach */}
        {!chargeRingsEnabled && solution.rangeStatus === 'above_weapon_max' && (
          <div
            data-testid="weapon-out-of-range-alert"
            className="rounded-lg bg-[#F59E0B]/12 border border-[#F59E0B]/50 px-3 py-2 text-[11px] text-[#F59E0B] font-arabic"
          >
            {isAr ? (
              <>
                ▲ الهدف أبعد من المدى الأقصى للسلاح (
                <span className="font-mono-telemetry font-bold" dir="ltr">
                  {solution.rangeMeters}m &gt; {solution.weaponMaxRangeMeters}m
                </span>
                ) — يتم عرض أقرب زاوية تقريبية (
                <span className="font-mono-telemetry font-bold" dir="ltr">
                  {solution.weaponMinElevDeg.toFixed(1)}°
                </span>
                ).
              </>
            ) : (
              <>
                ▲ Target exceeds weapon max reach ({solution.rangeMeters}m &gt;{' '}
                {solution.weaponMaxRangeMeters}m) — showing nearest clamped angle (
                {solution.weaponMinElevDeg.toFixed(1)}°).
              </>
            )}
          </div>
        )}

        {/* When ON: Show Auto/Manual Charge Rings (0–4) + min/max bounds + alert */}
        {chargeRingsEnabled && (
          <div className="space-y-2 pt-1" data-testid="charge-rings-panel">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono-telemetry text-[#9CA3AF]" dir="ltr">
                Ch {solution.chargeRing}: {solution.activeRingMinMeters}–{solution.activeRingMaxMeters}m
              </span>
              <button
                type="button"
                data-testid="charge-auto-toggle"
                onClick={() => setChargeAutoSelect((prev) => !prev)}
                className={`min-h-[30px] px-2.5 rounded text-[11px] font-bold border transition-colors ${
                  chargeAutoSelect
                    ? 'bg-[#38BDF8]/20 text-[#38BDF8] border-[#38BDF8]/55'
                    : 'bg-[#11141B] text-[#9CA3AF] border-[#D4AF37]/25 hover:border-[#D4AF37]'
                }`}
              >
                {chargeAutoSelect
                  ? isAr
                    ? 'تلقائي (Auto)'
                    : 'Auto Ring'
                  : isAr
                  ? 'يدوي (Manual)'
                  : 'Manual Ring'}
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {UNIFIED_CHARGE_RINGS.map((ring) => {
                const ringSpec = activeShellSpec.rings[ring];
                const unavailable = ringSpec === null;
                const active = solution.chargeRing === ring;
                return (
                  <button
                    key={ring}
                    type="button"
                    disabled={unavailable}
                    dir="ltr"
                    data-testid={`charge-ring-btn-${ring}`}
                    onClick={() => {
                      setChargeAutoSelect(false);
                      setChargeRing(ring);
                    }}
                    className={`min-h-[46px] px-1 py-1 rounded-lg font-mono-telemetry text-[11px] font-bold border transition-colors flex flex-col items-center justify-center leading-tight ${
                      unavailable
                        ? 'bg-[#0A0C10] text-[#9CA3AF]/40 border-[#D4AF37]/10 cursor-not-allowed'
                        : active
                        ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                        : 'bg-[#11141B] text-[#F5F3EE] border-[#D4AF37]/25 hover:border-[#D4AF37]'
                    }`}
                  >
                    <span>Ch {ring}</span>
                    <span className="text-[9px] opacity-80">
                      {ringSpec ? `${ringSpec.maxM} m` : 'N/A'}
                    </span>
                  </button>
                );
              })}
            </div>

            {!solution.inRange && (
              <div
                data-testid="charge-ring-out-of-range-alert"
                className="rounded-lg bg-[#F59E0B]/12 border border-[#F59E0B]/50 px-3 py-2 text-[11px] text-[#F59E0B] font-arabic"
              >
                {solution.rangeStatus === 'below_ring_min'
                  ? isAr
                    ? (
                      <>
                        ▲ الهدف (<span dir="ltr" className="font-mono-telemetry">{solution.rangeMeters} m</span>) أقرب من الحد الأدنى للحشوة {solution.chargeRing} (<span dir="ltr" className="font-mono-telemetry">{solution.activeRingMinMeters} m</span>).
                      </>
                    )
                    : `▲ Target (${solution.rangeMeters}m) is below Charge ${solution.chargeRing} min (${solution.activeRingMinMeters}m).`
                  : isAr
                  ? (
                    <>
                      ▲ الهدف (<span dir="ltr" className="font-mono-telemetry">{solution.rangeMeters} m</span>) أبعد من الحد الأقصى للحشوة {solution.chargeRing} (<span dir="ltr" className="font-mono-telemetry">{solution.activeRingMaxMeters} m</span>).
                    </>
                  )
                  : `▲ Target (${solution.rangeMeters}m) exceeds Charge ${solution.chargeRing} max (${solution.activeRingMaxMeters}m).`}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  /** ±100m Sight Bracket Strip mirroring the in-game Arma Reforger mortar sight */
  const renderSightBracketStrip = () => (
    <div
      data-testid="sight-bracket-strip"
      className="bg-[#11141B] border border-[#D4AF37]/25 rounded-lg p-2 space-y-1.5"
    >
      <div className="flex items-center justify-between text-[10px] text-[#9CA3AF]">
        <span className="font-semibold">
          {isAr ? 'سلم المسافات ±100م (منظار الهاون)' : 'Sight Distance Bracket (±100m)'}
        </span>
        <span className="font-mono-telemetry text-[#D4AF37]" dir="ltr">
          Ch {solution.chargeRing} · {solution.sightName}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5 font-mono-telemetry tabular-nums">
        {solution.sightBracket.map((step) => {
          const isCurrent = step.offsetM === 0;
          return (
            <div
              key={step.offsetM}
              className={`rounded-md px-2 py-1.5 border text-center ${
                isCurrent
                  ? 'bg-[#151922] border-[#D4AF37] text-[#D4AF37]'
                  : step.inRange
                  ? 'bg-[#0A0C10] border-[#D4AF37]/20 text-[#F5F3EE]'
                  : 'bg-[#0A0C10]/60 border-[#D4AF37]/10 text-[#9CA3AF]/60'
              }`}
            >
              <div className="text-[10px] opacity-85" dir="ltr">
                {step.offsetM === 0 ? (isAr ? 'الحالي' : 'CURRENT') : `${step.offsetM > 0 ? '+100m' : '-100m'}`} · {step.rangeM}m
              </div>
              <div className="text-xs font-bold mt-0.5" dir="ltr">
                {step.elevationDeg.toFixed(1)}°
              </div>
              <div className="text-[10px] text-[#38BDF8] font-semibold" dir="ltr">
                {step.elevationMilsFormatted}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  /** 20-Point Mountain / Ridge Flight Arc Obstruction Alert */
  const renderTerrainClearanceAlert = () => {
    const tc = solution.terrainClearance;
    if (!tc.blocked) return null;
    return (
      <div
        data-testid="terrain-obstruction-alert"
        className="rounded-lg bg-[#F59E0B]/12 border border-[#F59E0B]/60 p-2.5 space-y-1.5 text-[11px] font-arabic text-[#F59E0B]"
      >
        <div className="font-bold flex items-center justify-between gap-2">
          <span>
            {isAr
              ? '⚠ عائق تضاريسي محتمل في منتصف المسار'
              : '⚠ Potential Terrain Obstruction Mid-Flight'}
          </span>
          {tc.obstacleDistM !== null && (
            <span className="font-mono-telemetry text-[10px]" dir="ltr">
              @{tc.obstacleDistM}m
            </span>
          )}
        </div>
        <div className="text-[#F5F3EE]/90 leading-relaxed">
          {isAr ? (
            <>
              أعلى قمة تعترض المسار بارتفاع{' '}
              <span className="font-mono-telemetry font-bold text-[#F59E0B]" dir="ltr">
                {tc.obstacleGroundM}m
              </span>{' '}
              مقابل ارتفاع القوس{' '}
              <span className="font-mono-telemetry font-bold text-[#38BDF8]" dir="ltr">
                {tc.obstacleArcM}m
              </span>
              . يُنصح برفع زاوية الرمي أو اختيار حشوة أعلى زاوية لتجاوز القمة.
            </>
          ) : (
            <>
              Ridge peak at {tc.obstacleGroundM}m ASL intercepts shell arc ({tc.obstacleArcM}m ASL). Use a higher elevation angle / steeper charge ring to clear the crest.
            </>
          )}
        </div>
        {tc.recommendedRing !== null && tc.recommendedElevDeg !== null && (
          <button
            type="button"
            data-testid="switch-higher-ring-btn"
            onClick={() => {
              setChargeRingsEnabled(true);
              setChargeAutoSelect(false);
              setChargeRing(tc.recommendedRing!);
            }}
            className="w-full min-h-[34px] px-2.5 py-1 rounded bg-[#F59E0B] text-[#0A0C10] text-[11px] font-bold hover:bg-[#fbbf24] transition-colors flex flex-wrap items-center justify-center gap-1"
          >
            {isAr ? (
              <>
                <span>تطبيق الحشوة {tc.recommendedRing}</span>
                <span dir="ltr" className="font-mono-telemetry">
                  ({tc.recommendedElevDeg.toFixed(1)}° · {tc.recommendedElevMilsFormatted})
                </span>
              </>
            ) : (
              `Switch to Charge ${tc.recommendedRing} (${tc.recommendedElevDeg.toFixed(1)}° · ${tc.recommendedElevMilsFormatted})`
            )}
          </button>
        )}
      </div>
    );
  };

  const weaponShortCode = weaponId === 'm252_81mm' ? 'M252' : '2B14';
  const activeChargeTag = chargeRingsEnabled
    ? `R${solution.chargeRing}`
    : isAr
    ? 'موحد'
    : 'Unified';
  const compactWeaponAmmoBadge = `${weaponShortCode} · ${solution.ammoCode} ${formatWeightKg(solution.shellWeightKg)}kg · ${activeChargeTag}`;

  const hoverElevEstimated = hoverTelemetry
    ? sampleTerrainElevationDetailed(
        terrainId,
        hoverTelemetry.x,
        hoverTelemetry.y,
        activePoiList,
      ).isEstimatedElevation
    : false;

  /** Direct Inline M ASL & T ASL Numeric Inputs inside primary card for immediate in-game entry */
  const renderInlineAslControls = (scope: 'desktop' | 'mobile') => {
    const renderPinAslField = (pin: 'mortar' | 'target') => {
      const isMortar = pin === 'mortar';
      const labelCode = isMortar ? 'M ASL' : 'T ASL';
      const currentVal = isMortar ? solution.mortarGroundElevM : solution.targetGroundElevM;
      const overrideVal = isMortar ? mortarElevOverride : targetElevOverride;
      const setOverride = isMortar ? setMortarElevOverride : setTargetElevOverride;
      const isEstimated = isMortar
        ? solution.autoStatus.mortarElevIsEstimated
        : solution.autoStatus.targetElevIsEstimated;
      const isManual = overrideVal !== null;

      return (
        <div
          key={pin}
          className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 transition-colors ${
            isManual
              ? 'bg-[#151922] border-[#38BDF8]/65'
              : 'bg-[#0A0C10] border-[#D4AF37]/30 focus-within:border-[#D4AF37]'
          }`}
        >
          <div className="flex flex-col min-w-0">
            <label
              htmlFor={`inline-asl-input-${pin}-${scope}`}
              dir="ltr"
              className={`font-mono-telemetry text-[10.5px] font-extrabold leading-tight ${
                isMortar ? 'text-[#EF4444]' : 'text-[#38BDF8]'
              }`}
            >
              {labelCode}
            </label>
            <span
              className={`text-[9.5px] font-arabic leading-tight truncate ${
                isManual ? 'text-[#38BDF8]' : isEstimated ? 'text-[#F59E0B]' : 'text-[#9CA3AF]'
              }`}
            >
              {isManual
                ? isAr
                  ? 'يدوي ✓'
                  : 'Manual'
                : isEstimated
                ? isAr
                  ? 'تقديري ✎'
                  : 'Est. ✎'
                : isAr
                ? 'تلقائي'
                : 'Auto'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0" dir="ltr">
            <input
              id={`inline-asl-input-${pin}-${scope}`}
              type="number"
              dir="ltr"
              data-testid={`inline-asl-input-${pin}-${scope}`}
              value={overrideVal ?? currentVal}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === '') {
                  setOverride(null);
                  return;
                }
                const n = Number(raw);
                if (Number.isFinite(n)) setOverride(Math.round(n));
              }}
              aria-label={
                isMortar
                  ? isAr
                    ? 'ارتفاع الهاون M ASL بالمتر'
                    : 'Mortar elevation M ASL (meters)'
                  : isAr
                  ? 'ارتفاع الهدف T ASL بالمتر'
                  : 'Target elevation T ASL (meters)'
              }
              className="w-16 min-h-[30px] px-1.5 rounded bg-[#11141B] border border-[#D4AF37]/40 text-center font-mono-telemetry text-xs font-bold text-[#F5F3EE] tabular-nums focus:outline-none focus:border-[#D4AF37]"
            />
            <span className="font-mono-telemetry text-[10px] text-[#9CA3AF]">m</span>
            {isManual && (
              <button
                type="button"
                title={isAr ? 'استعادة التقدير التلقائي' : 'Reset to auto'}
                aria-label={isAr ? 'استعادة التقدير التلقائي' : 'Reset to auto'}
                onClick={() => setOverride(null)}
                className="min-h-[30px] px-1.5 rounded bg-[#0A0C10] border border-[#38BDF8]/40 text-[10px] text-[#38BDF8] font-bold hover:text-[#D4AF37]"
              >
                ↺
              </button>
            )}
          </div>
        </div>
      );
    };

    return (
      <div
        data-testid={`inline-asl-bar-${scope}`}
        className="grid grid-cols-2 gap-1.5"
      >
        {renderPinAslField('mortar')}
        {renderPinAslField('target')}
      </div>
    );
  };

  /** Compact Auto Ballistics Engine Status Card beneath result */
  const renderAutoStatusCard = () => {
    const st = solution.autoStatus;
    const anyEstimated = st.mortarElevIsEstimated || st.targetElevIsEstimated;
    return (
      <div
        data-testid="auto-calculation-status"
        className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-2.5 space-y-1.5 text-[11px] font-arabic"
      >
        <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-1">
          <span className="font-bold text-[#D4AF37]">
            {isAr ? 'حالة الحساب التلقائي' : 'Auto Ballistics Status'}
          </span>
          <span className="font-mono-telemetry text-[10px] text-[#9CA3AF]" dir="ltr">
            {activeTerrain.nameEn} · {st.mapWorldSizeM}m
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10.5px]">
          <div className="flex items-center justify-between">
            <span className="text-[#9CA3AF]">{isAr ? 'المسافة والسمت:' : 'Dist & Az:'}</span>
            <span className="text-[#22C55E] font-semibold">
              {isAr ? 'تلقائي ✓' : 'Auto ✓'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9CA3AF]">{isAr ? 'التضاريس ΔH:' : 'Terrain ΔH:'}</span>
            <span className="text-[#38BDF8] font-semibold">
              {st.elevationSource === 'idw'
                ? anyEstimated
                  ? isAr
                    ? 'IDW تقديري'
                    : 'Auto Est.'
                  : isAr
                  ? 'IDW تلقائي'
                  : 'Auto IDW'
                : isAr
                ? 'تعديل يدوي'
                : 'Manual'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9CA3AF]">{isAr ? 'العوائق (20 نقطة):' : '20pt Arc:'}</span>
            <span className={st.terrainClearanceStatus === 'blocked' ? 'text-[#F59E0B] font-bold' : 'text-[#22C55E] font-semibold'}>
              {st.terrainClearanceStatus === 'blocked' ? (
                isAr ? (
                  '⚠ عائق تضاريسي'
                ) : (
                  '⚠ Blocked'
                )
              ) : isAr ? (
                <span className="inline-flex items-center gap-1">
                  <span>آمن</span>
                  <span dir="ltr" className="font-mono-telemetry">
                    (+{solution.terrainClearance.minClearanceM}m)
                  </span>
                </span>
              ) : (
                <span dir="ltr" className="font-mono-telemetry">
                  Clear (+{solution.terrainClearance.minClearanceM}m)
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#9CA3AF]">{isAr ? 'الرياح والحشوة:' : 'Wind & Ch:'}</span>
            <span className="text-[#F5F3EE] font-mono-telemetry" dir="ltr">
              {st.windMode === 'zero_default' ? '0 m/s' : `${windSpeedMs.toFixed(1)}m/s`} ·{' '}
              {activeChargeTag}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-[1600px] mx-auto px-3 sm:px-6 py-3 space-y-3 pb-24 md:pb-6"
    >
      {/* ZONE 2: INDEPENDENT MAP SELECTOR & FILTER BAR (Always outside locked map container) */}
      <section
        aria-label={isAr ? 'شريط خرائط وإعدادات أرما ريفورجر' : 'Arma Reforger Map Controls'}
        className="relative z-30 bg-[#11141B] border border-[#D4AF37]/35 rounded-xl p-2.5 sm:p-3 space-y-2.5"
      >
        {/* COMPACT MOBILE TOP CONTROLS (< lg): 1-Row 3 Terrains + Full-Width M|T + Collapsed Filter & Tools + Fullscreen */}
        <div className="lg:hidden space-y-2" data-testid="arma-mobile-top-deck">
          {/* Row 1: Single Row for 3 Official Arma Terrains */}
          <div className="grid grid-cols-3 gap-1.5">
            {ARMA_TERRAIN_LIST.map((mapSpec) => {
              const active = terrainId === mapSpec.id;
              return (
                <button
                  key={`mob-${mapSpec.id}`}
                  type="button"
                  onClick={() => handleSelectTerrain(mapSpec.id)}
                  className={`min-h-[42px] px-2 py-1 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap truncate flex items-center justify-center ${
                    active
                      ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                      : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30'
                  }`}
                >
                  {isAr ? mapSpec.nameAr : mapSpec.nameEn}
                </button>
              );
            })}
          </div>

          {/* Row 2: Full-Width M | T Placement Toggle */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPlacementTarget('mortar')}
              className={`min-h-[42px] px-3 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap flex items-center justify-center ${
                placementTarget === 'mortar'
                  ? 'bg-[#991B1B] text-[#F5F3EE] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#9CA3AF] border-[#991B1B]/45'
              }`}
            >
              {isAr ? 'وضع الهاون (M)' : 'Set Mortar (M)'}
            </button>
            <button
              type="button"
              onClick={() => setPlacementTarget('target')}
              className={`min-h-[42px] px-3 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap flex items-center justify-center ${
                placementTarget === 'target'
                  ? 'bg-[#0F4C81] text-[#F5F3EE] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#9CA3AF] border-[#0F4C81]/45'
              }`}
            >
              {isAr ? 'وضع الهدف (T)' : 'Set Target (T)'}
            </button>
          </div>

          {/* Row 3: Collapsed Filter & Tools Drawer Trigger + Quick Fullscreen */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="arma-mobile-tools-btn"
              aria-expanded={mobileToolsOpen}
              onClick={() => setMobileToolsOpen(true)}
              className="flex-1 min-h-[42px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-xs font-bold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-2 text-[#D4AF37]">
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span className="text-[#F5F3EE]">{isAr ? 'تصفية وأدوات' : 'Filter & Tools'}</span>
              </span>
              <ChevronDown className="w-4 h-4 text-[#9CA3AF] shrink-0" />
            </button>

            <button
              type="button"
              aria-label={isAr ? 'ملء الشاشة' : 'Fullscreen Map'}
              onClick={handleToggleFullscreen}
              className={`min-h-[42px] px-3 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                isMapFullscreen
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#D4AF37] border-[#D4AF37]/40'
              }`}
            >
              {isMapFullscreen ? (
                <Minimize2 className="w-4 h-4 shrink-0" />
              ) : (
                <Maximize2 className="w-4 h-4 shrink-0" />
              )}
              <span>{isAr ? (isMapFullscreen ? 'خروج' : 'ملء الشاشة') : isMapFullscreen ? 'Exit' : 'Full'}</span>
            </button>
          </div>
        </div>

        {/* DESKTOP CONTROL BAR (lg+) */}
        <div className="hidden lg:flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Switch back to GTA 6 or other portal worlds seamlessly */}
            <label className="sr-only" htmlFor="arma-portal-game-select">
              {t.map.activeGame}
            </label>
            <select
              id="arma-portal-game-select"
              value={activeGameId}
              onChange={(e) => onChangeGame(e.target.value)}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-xs sm:text-sm font-semibold text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {isAr ? g.title.ar : g.title.en}
                </option>
              ))}
            </select>

            {/* STRICTLY 3 OFFICIAL ARMA REFORGER MAPS */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ARMA_TERRAIN_LIST.map((mapSpec) => {
                const active = terrainId === mapSpec.id;
                return (
                  <button
                    key={mapSpec.id}
                    type="button"
                    onClick={() => handleSelectTerrain(mapSpec.id)}
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                      active
                        ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                        : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30 hover:border-[#D4AF37]'
                    }`}
                  >
                    <span>{isAr ? mapSpec.nameAr : mapSpec.nameEn}</span>
                    <span
                      dir="ltr"
                      className={`font-mono-telemetry text-[11px] ${
                        active ? 'text-[#0A0C10]/80' : 'text-[#D4AF37]'
                      }`}
                    >
                      {mapSpec.landAreaKm2} km²
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Click-to-place mode selector: Target (T) vs Mortar (M) */}
            <div className="flex items-center gap-1 p-1 bg-[#0A0C10] border border-[#D4AF37]/30 rounded-lg">
              <button
                type="button"
                onClick={() => setPlacementTarget('mortar')}
                className={`min-h-[38px] px-2.5 rounded text-xs font-bold transition-colors whitespace-nowrap ${
                  placementTarget === 'mortar'
                    ? 'bg-[#991B1B] text-[#F5F3EE] border border-[#D4AF37]'
                    : 'text-[#9CA3AF] hover:text-[#F5F3EE]'
                }`}
              >
                {isAr ? 'وضع الهاون (M)' : 'Set Mortar (M)'}
              </button>
              <button
                type="button"
                onClick={() => setPlacementTarget('target')}
                className={`min-h-[38px] px-2.5 rounded text-xs font-bold transition-colors whitespace-nowrap ${
                  placementTarget === 'target'
                    ? 'bg-[#0F4C81] text-[#F5F3EE] border border-[#D4AF37]'
                    : 'text-[#9CA3AF] hover:text-[#F5F3EE]'
                }`}
              >
                {isAr ? 'وضع الهدف (T)' : 'Set Target (T)'}
              </button>
            </div>

            {/* Quick Landmark Search (Towns, Bases, Airfields, Peaks) */}
            <div ref={landmarkSearchWrapRef} className="relative min-w-[180px] sm:w-52">
              <Search className="w-3.5 h-3.5 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="search"
                data-testid="arma-landmark-search"
                value={landmarkSearch}
                onFocus={() => setLandmarkDropdownOpen(true)}
                onChange={(e) => {
                  setLandmarkSearch(e.target.value);
                  setLandmarkDropdownOpen(true);
                }}
                placeholder={isAr ? 'بحث سريع بالمعالم والمدن...' : 'Quick landmark search...'}
                aria-label={isAr ? 'بحث سريع بالمعالم والمدن' : 'Quick landmark search'}
                className="w-full min-h-[44px] ps-8 pe-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-xs text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
              />
              {landmarkDropdownOpen && (
                <div className="absolute top-full mt-1.5 inset-x-0 z-[70] rounded-xl bg-[#11141B] border border-[#D4AF37]/45 shadow-2xl overflow-hidden max-h-64 overflow-y-auto">
                  {filteredLandmarks.length === 0 ? (
                    <div className="px-3 py-2.5 text-[11px] text-[#9CA3AF] text-center">
                      {isAr ? 'لا توجد معالم مطابقة' : 'No matching landmarks'}
                    </div>
                  ) : (
                    filteredLandmarks.map((poi) => {
                      const poiElev = sampleTerrainElevationM(terrainId, poi.x, poi.y, activePoiList);
                      return (
                        <button
                          key={poi.id}
                          type="button"
                          onClick={() => {
                            if (placementTarget === 'mortar') {
                              handleSetMortarPos(poi.x, poi.y, poi.buildingHeightM || 0);
                            } else {
                              handleSetTargetPos(poi.x, poi.y, poi.buildingHeightM || 0);
                            }
                            setSelectedPoi({
                              name: isAr ? poi.nameAr : poi.nameEn,
                              elevM: poiElev,
                              x: poi.x,
                              y: poi.y,
                            });
                            setLandmarkSearch(isAr ? poi.nameAr : poi.nameEn);
                            setLandmarkDropdownOpen(false);
                            mapControlRef.current?.flyToPoint(poi.x, poi.y);
                          }}
                          className="w-full px-3 py-2 text-start hover:bg-[#151922] border-b border-[#D4AF37]/10 last:border-b-0 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#F5F3EE] font-semibold truncate">
                            {isAr ? poi.nameAr : poi.nameEn}
                          </span>
                          <span dir="ltr" className="font-mono-telemetry text-[10px] text-[#D4AF37] shrink-0">
                            {poiElev}m ASL
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Quick POI Selector on Active Terrain */}
            <select
              aria-label={isAr ? 'انتقال إلى معلم رسمي' : 'Jump to Landmark'}
              value=""
              onChange={(e) => {
                const poi = activePoiList.find((p) => p.id === e.target.value);
                if (!poi) return;
                if (placementTarget === 'mortar') {
                  handleSetMortarPos(poi.x, poi.y, poi.buildingHeightM || 0);
                } else {
                  handleSetTargetPos(poi.x, poi.y, poi.buildingHeightM || 0);
                }
                mapControlRef.current?.flyToPoint(poi.x, poi.y);
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="">
                {isAr
                  ? `معالم ${activeTerrain.nameAr} (${activePoiList.length})`
                  : `${activeTerrain.nameEn} Landmarks (${activePoiList.length})`}
              </option>
              {activePoiList.map((p) => (
                <option key={p.id} value={p.id}>
                  {isAr ? p.nameAr : p.nameEn} ({sampleTerrainElevationM(terrainId, p.x, p.y, activePoiList)}m ASL)
                </option>
              ))}
            </select>

            {/* Basemap Style Toggle */}
            <div className="hidden xl:flex items-center gap-1">
              {(
                [
                  ['topographic', isAr ? 'طبوغرافية' : 'Topo'],
                  ['tactical_dark', isAr ? 'تكتيكية' : 'Tactical'],
                  ['satellite', isAr ? 'تضاريس قمرية' : 'Terrain'],
                ] as Array<[ArmaBasemapStyle, string]>
              ).map(([styleKey, label]) => (
                <button
                  key={styleKey}
                  type="button"
                  onClick={() => setBasemap(styleKey)}
                  className={`min-h-[42px] px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap flex items-center gap-1 ${
                    basemap === styleKey
                      ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                      : 'bg-[#0A0C10] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowGrid((prev) => !prev)}
              className={`min-h-[42px] px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                showGrid
                  ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#9CA3AF] border-[#D4AF37]/25'
              }`}
            >
              {isAr ? 'شبكة 1كم' : '1km Grid'}
            </button>

            <button
              type="button"
              onClick={() => setShowPois((prev) => !prev)}
              className={`min-h-[42px] px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                showPois
                  ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                  : 'bg-[#0A0C10] text-[#9CA3AF] border-[#D4AF37]/25'
              }`}
            >
              {isAr ? 'المعالم' : 'POIs'}
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="arma-distance-circles-toggle"
                onClick={() => setShowDistanceCircles((prev) => !prev)}
                className={`min-h-[42px] px-2.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  showDistanceCircles
                    ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#9CA3AF] border-[#D4AF37]/25'
                }`}
              >
                {isAr ? 'دوائر المسافة' : 'Dist Circles'}
              </button>
              {showDistanceCircles && (
                <select
                  data-testid="arma-distance-step-select"
                  aria-label={isAr ? 'فاصل دوائر المسافة الأفقية' : 'Distance circle spacing'}
                  value={distanceCircleStep}
                  onChange={(e) => setDistanceCircleStep(Number(e.target.value) as 0 | 500 | 1000)}
                  dir="ltr"
                  className="min-h-[42px] px-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 font-mono-telemetry text-[11px] font-semibold text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value={0}>{isAr ? 'تلقائي' : 'Auto'}</option>
                  <option value={500}>500 m</option>
                  <option value={1000}>1000 m</option>
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={() => setWindDrawerOpen(true)}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#151922] border border-[#D4AF37]/50 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Wind className="w-4 h-4" />
              <span>{isAr ? 'الرياح و ΔH والتصحيح' : 'Wind · ΔH · FO'}</span>
            </button>

            {/* Unified Map Zoom, Fit & Fullscreen Controls (never splits Fit onto a lone row) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={isAr ? 'تكبير' : 'Zoom in'}
                onClick={() => mapControlRef.current?.zoomIn()}
                className="min-h-[44px] min-w-[44px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={isAr ? 'تصغير' : 'Zoom out'}
                onClick={() => mapControlRef.current?.zoomOut()}
                className="min-h-[44px] min-w-[44px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center shrink-0"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={isAr ? 'تمركز على الحل' : 'Focus Solution'}
                onClick={() => mapControlRef.current?.focusSolution()}
                className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#D4AF37] hover:border-[#D4AF37] flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'تمركز' : 'Fit'}</span>
              </button>
              <button
                type="button"
                data-testid="arma-fullscreen-btn"
                aria-label={isAr ? 'ملء الشاشة' : 'Fullscreen Map'}
                onClick={handleToggleFullscreen}
                className={`min-h-[44px] px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isMapFullscreen
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/35 hover:border-[#D4AF37]'
                }`}
              >
                {isMapFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {isMapFullscreen
                    ? isAr
                      ? 'إنهاء ملء الشاشة'
                      : 'Exit Full'
                    : isAr
                    ? 'ملء الشاشة'
                    : 'Fullscreen'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN RESPONSIVE WORKSPACE GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* ZONE 3: LOCKED MAP CONTAINER + FIXED TOP TELEMETRY BAR OUTSIDE MAP (Supports Fullscreen) */}
        <div
          ref={mapShellRef}
          className={
            isMapFullscreen
              ? 'fixed inset-0 z-[9990] bg-[#0A0C10] p-2.5 sm:p-4 flex flex-col gap-2'
              : 'lg:col-span-7 xl:col-span-8 flex flex-col gap-2'
          }
        >
          {/* Fixed Firing Telemetry Bar ABOVE the map (keeps M & T pins 100% unobstructed) */}
          <div
            data-testid="arma-fixed-telemetry-bar"
            className="bg-[#11141B] border border-[#D4AF37]/35 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-arabic shrink-0"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#F5F3EE]">
              <span
                data-testid="telemetry-weapon-ammo-badge"
                dir="ltr"
                className="inline-flex items-center gap-1 rounded-md bg-[#0A0C10] border border-[#D4AF37]/45 px-2 py-0.5 text-[11px] font-mono-telemetry font-bold text-[#D4AF37] whitespace-nowrap"
              >
                {compactWeaponAmmoBadge}
              </span>
              <span className="inline-flex items-center gap-1">
                <span>{isAr ? 'المسافة:' : 'DIST:'}</span>
                <strong className="font-mono-telemetry text-[#D4AF37]" dir="ltr">
                  {solution.rangeMeters} m
                </strong>
              </span>
              <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <span>{isAr ? 'الرفع:' : 'ELEV:'}</span>
                <strong className="font-mono-telemetry text-[#D4AF37]" dir="ltr">
                  {solution.displayElevationDeg.toFixed(1)}°
                </strong>
                <span className="font-mono-telemetry text-[#38BDF8] text-[11px]" dir="ltr">
                  ({solution.elevationMilsFormatted})
                </span>
              </span>
              <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <span>{isAr ? 'السمت:' : 'AZ:'}</span>
                <strong className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
                  {solution.displayAzimuthDeg}°
                </strong>
              </span>
              <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
              <span className="font-mono-telemetry inline-flex items-center gap-1" dir="ltr">
                <span>TOF:</span>
                <strong className="text-[#F5F3EE]">{solution.tofSeconds} s</strong>
              </span>
              <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
              <span className="font-mono-telemetry inline-flex items-center gap-1" dir="ltr">
                <span>ΔH:</span>
                <strong
                  className={
                    solution.deltaHMeters > 0
                      ? 'text-[#F59E0B]'
                      : solution.deltaHMeters < 0
                      ? 'text-[#38BDF8]'
                      : 'text-[#22C55E]'
                  }
                >
                  {solution.deltaHMeters >= 0
                    ? `+${solution.deltaHMeters}`
                    : solution.deltaHMeters} m
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF] truncate max-w-full">
              {selectedPoi ? (
                <span className="text-[#D4AF37] inline-flex items-center gap-1">
                  <span className="font-arabic">{selectedPoi.name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-telemetry" dir="ltr">
                    {selectedPoi.elevM}m ASL
                  </span>
                </span>
              ) : hoverTelemetry ? (
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono-telemetry" dir="ltr">
                    X {hoverTelemetry.x}m / Y {hoverTelemetry.y}m ·{' '}
                    <strong className="text-[#D4AF37]">{hoverTelemetry.elevM}m ASL</strong>
                  </span>
                  {hoverElevEstimated && (
                    <span className="text-[#F59E0B] font-arabic text-[10px]">
                      ({isAr ? 'تقديري' : 'Est.'})
                    </span>
                  )}
                </span>
              ) : (
                <span className="font-mono-telemetry" dir="ltr">
                  M {solution.mortarGrid.gridKmLabel} → T {solution.targetGrid.gridKmLabel}
                </span>
              )}
              {isMapFullscreen && (
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    data-testid="arma-fullscreen-live-badge"
                    dir="ltr"
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#22C55E]/15 border border-[#22C55E]/45 text-[10px] font-mono-telemetry font-bold text-[#22C55E]"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] animate-pulse" />
                    LIVE
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    className="min-h-[30px] px-2.5 rounded-md bg-[#D4AF37] text-[#0A0C10] text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Minimize2 className="w-3 h-3" />
                    <span>{isAr ? 'خروج' : 'Exit'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div
            data-testid="arma-locked-map-container"
            dir="ltr"
            className={`w-full rounded-xl border border-[#D4AF37]/40 bg-[#0A0C10] ${
              isMapFullscreen ? 'flex-1 min-h-0' : 'h-[65dvh] min-h-[420px] lg:h-[600px]'
            }`}
            style={{
              isolation: 'isolate',
              position: 'relative',
              zIndex: 1,
              width: '100%',
              overflow: 'hidden',
              contain: 'layout style',
            }}
          >
            <ArmaReforgerMapCanvas
              locale={locale}
              terrainId={terrainId}
              basemap={basemap}
              showGrid={showGrid}
              showPois={showPois}
              showDistanceCircles={showDistanceCircles}
              distanceCircleStep={distanceCircleStep}
              placementTarget={placementTarget}
              mortarPos={mortarPos}
              targetPos={targetPos}
              solution={solution}
              calibratedWorldSizeMeters={calibratedEntry.worldSizeMeters}
              originOffset={calibratedEntry.originOffset}
              invertY={calibratedEntry.invertY}
              gridSizeMeters={calibratedEntry.gridSizeMeters}
              calibratedPois={calibratedEntry.calibratedPois}
              tileUrlTemplate={calibratedEntry.tileUrlTemplate}
              mediaRevision={catalogRevision}
              onMediaResolved={setResolvedMedia}
              onSetMortarPos={handleSetMortarPos}
              onSetTargetPos={handleSetTargetPos}
              onHoverCoords={setHoverTelemetry}
              onSelectPoi={setSelectedPoi}
              mapControlRef={mapControlRef}
            />
          </div>

          {/* Unboxed Calibrated Map Metadata & 5-Layer Status Strip */}
          <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl px-3.5 py-2.5 space-y-1.5 text-xs font-arabic text-[#9CA3AF]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#F5F3EE] font-semibold">
                  {isAr
                    ? calibratedEntry.nameAr || activeTerrain.nameAr
                    : calibratedEntry.name || activeTerrain.nameEn}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-telemetry" dir="ltr">{calibratedEntry.author}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-telemetry" dir="ltr">APL-SA: EnfusionMapMaker</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-telemetry text-[#D4AF37]" dir="ltr">
                  {calibratedEntry.sizeKm} km ({calibratedEntry.worldSizeMeters}m)
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-telemetry" dir="ltr">
                  Grid {calibratedEntry.gridSizeMeters}m / {Math.round(calibratedEntry.gridSizeMeters / 10)}m
                  {calibratedEntry.invertY ? ' · InvertY' : ''}
                </span>
              </div>
              <div className="text-[11px] font-arabic text-[#9CA3AF]">
                {resolvedMedia.kind === 'tiles'
                  ? isAr
                    ? (
                      <>
                        بلاطات <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">Enfusion</span> المباشرة (
                        <span className="font-mono-telemetry text-[#F5F3EE]" dir="ltr">
                          LOD 0–{resolvedMedia.maxNativeZoom}
                        </span>
                        )
                      </>
                    )
                    : `Live Enfusion Tiles (LOD 0–${resolvedMedia.maxNativeZoom})`
                  : resolvedMedia.kind === 'static'
                  ? isAr
                    ? 'صورة عامة 1:1 (PNG/WebP)'
                    : 'Public Full-Res Image (1:1 PNG/WebP)'
                  : resolvedMedia.kind === 'owner_preview'
                  ? isAr
                    ? 'معاينة مالك مؤقتة (IndexedDB)'
                    : 'Temporary Owner Preview (IndexedDB)'
                  : resolvedMedia.kind === 'external_url'
                  ? isAr
                    ? 'رابط صورة مباشر (HTTPS/CORS)'
                    : 'Direct HTTPS CORS Image'
                  : resolvedMedia.kind === 'cors_error'
                  ? isAr
                    ? 'حظر CORS على الرابط الخارجي'
                    : 'CORS Blocked External Image'
                  : isAr
                  ? 'شبكة إحداثيات داكنة هادئة'
                  : 'Quiet Dark Coordinate Grid'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-[#D4AF37]/15 text-[11px]">
              {(
                [
                  ['contourLines', isAr ? 'خطوط الكنتور' : 'Contour Lines'],
                  ['hillshade', isAr ? 'تظليل التضاريس' : 'Hillshade'],
                  ['slope', isAr ? 'الانحدار' : 'Slope'],
                  ['roadNetwork', isAr ? 'شبكة الطرق' : 'Road Network'],
                  ['waterLevels', isAr ? 'مستويات المياه' : 'Water Levels'],
                ] as const
              ).map(([layerKey, label]) => {
                const available = calibratedEntry.layers[layerKey];
                return (
                  <span
                    key={layerKey}
                    className={`inline-flex items-center gap-1 ${
                      available ? 'text-[#F5F3EE]' : 'text-[#9CA3AF]/70'
                    }`}
                  >
                    <span className={available ? 'text-[#22C55E]' : 'text-[#EF4444]'}>
                      {available ? '✓' : '✕'}
                    </span>
                    <span>{label}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* DESKTOP FIRING SOLUTION & CALCULATOR PANEL (Specs 01, 02, 03, 04, 05, 06, 07, 10) */}
        <aside
          className="hidden lg:flex lg:col-span-5 xl:col-span-4 flex-col bg-[#11141B] border border-[#D4AF37]/35 rounded-xl overflow-hidden lg:h-[648px]"
        >
          {/* Panel Sub-Navigation Tabs */}
          <div className="p-2 border-b border-[#D4AF37]/20 grid grid-cols-4 gap-1 shrink-0 bg-[#0A0C10]/70">
            {(
              [
                ['solution', isAr ? 'الحل' : 'Solution', Crosshair],
                ['ammo_wind', isAr ? 'الذخيرة' : 'Ammo', Wind],
                ['observer', isAr ? 'الراصد' : 'FO', Compass],
                ['calibration', isAr ? 'المعايرة' : 'Calib', SlidersHorizontal],
              ] as const
            ).map(([tabKey, label, Icon]) => (
              <button
                key={tabKey}
                type="button"
                data-testid={`desktop-tab-${tabKey}`}
                onClick={() => setDesktopTab(tabKey)}
                className={`min-h-[40px] px-1.5 rounded-lg text-[11px] font-bold border transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                  desktopTab === tabKey
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#11141B] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-0">
            {desktopTab === 'solution' && (
              <>
                {/* Primary Degrees + Secondary Weapon-Specific Mils */}
                <div className="bg-[#0A0C10] border border-[#D4AF37]/45 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold text-[#9CA3AF]">
                        {isAr ? 'زاوية الرفع (درجة)' : 'ELEVATION (DEGREES)'}
                      </div>
                      <div
                        data-testid="desktop-elevation-deg"
                        dir="ltr"
                        className="font-mono-telemetry text-4xl font-extrabold text-[#D4AF37] leading-none mt-1 tabular-nums"
                      >
                        {solution.displayElevationDeg.toFixed(1)}°
                      </div>
                      <div
                        data-testid="desktop-elevation-mil"
                        dir="ltr"
                        className="text-xs font-mono-telemetry text-[#38BDF8] font-bold mt-1.5 tabular-nums"
                      >
                        {solution.sightName} · {solution.elevationMilsFormatted}
                      </div>
                    </div>

                    <ElevationArcGauge
                      degrees={solution.finalElevationDeg}
                      minDeg={solution.weaponMinElevDeg}
                      maxDeg={solution.weaponMaxElevDeg}
                    />

                    <div className="text-end">
                      <div className="text-[11px] font-semibold text-[#9CA3AF]">
                        {isAr ? 'السمت (الاتجاه)' : 'AZIMUTH'}
                      </div>
                      <div
                        data-testid="desktop-azimuth-deg"
                        dir="ltr"
                        className="font-mono-telemetry text-4xl font-extrabold text-[#F5F3EE] leading-none mt-1 tabular-nums"
                      >
                        {solution.displayAzimuthDeg}°
                      </div>
                      <div
                        data-testid="desktop-azimuth-mil"
                        dir="ltr"
                        className="text-xs font-mono-telemetry text-[#38BDF8] font-bold mt-1.5 tabular-nums"
                      >
                        {solution.azimuthMilsFormatted}
                      </div>
                    </div>
                  </div>

                  {/* Secondary Key Metrics */}
                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#D4AF37]/20 text-center font-mono-telemetry tabular-nums">
                    <div className="bg-[#11141B] rounded-lg p-2 border border-[#D4AF37]/20">
                      <div className="text-[10px] text-[#9CA3AF]">
                        {isAr ? 'المسافة' : 'DISTANCE'}
                      </div>
                      <div
                        dir="ltr"
                        className={`text-sm font-bold ${
                          solution.inRange ? 'text-[#F5F3EE]' : 'text-[#F59E0B]'
                        }`}
                      >
                        {solution.rangeMeters} m
                      </div>
                    </div>
                    <div className="bg-[#11141B] rounded-lg p-2 border border-[#D4AF37]/20">
                      <div className="text-[10px] text-[#9CA3AF]">
                        {isAr ? 'زمن الطيران' : 'TOF'}
                      </div>
                      <div dir="ltr" className="text-sm font-bold text-[#D4AF37]">
                        {solution.tofSeconds} s
                      </div>
                    </div>
                    <div className="bg-[#11141B] rounded-lg p-2 border border-[#D4AF37]/20">
                      <div className="text-[10px] text-[#9CA3AF]">
                        {isAr ? 'التشتت' : 'DISPERSION'}
                      </div>
                      <div dir="ltr" className="text-sm font-bold text-[#F5F3EE]">
                        ±{solution.dispersionMeters} m
                      </div>
                    </div>
                  </div>

                  {/* 1-Click Inline Mortar/Target ASL Override Bar */}
                  {renderInlineAslControls('desktop')}

                  {/* ±100m Sight Distance Bracket Strip */}
                  {renderSightBracketStrip()}

                  {/* 20-Point Terrain Obstruction Alert */}
                  {renderTerrainClearanceAlert()}

                  {/* Auto-Calculation Status Card */}
                  {renderAutoStatusCard()}

                  {/* Ballistic Summit Peak Alt, Impact Angle & ΔH Reach Telemetry */}
                  <div
                    dir="ltr"
                    className="grid grid-cols-3 gap-1.5 text-center font-mono-telemetry text-[10.5px] bg-[#11141B] border border-[#D4AF37]/20 rounded-lg p-2 tabular-nums"
                  >
                    <div>
                      <div className="text-[9.5px] text-[#9CA3AF]">PEAK ASL</div>
                      <div className="font-bold text-[#F5F3EE]">{solution.peakAltM} m</div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-[#9CA3AF]">IMPACT</div>
                      <div className="font-bold text-[#38BDF8]">{solution.impactAngleDeg}°</div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-[#9CA3AF]">ΔH CORR</div>
                      <div className="font-bold text-[#D4AF37]">
                        {solution.deltaHCorrectionMils >= 0
                          ? `+${solution.deltaHCorrectionMils}`
                          : solution.deltaHCorrectionMils}{' '}
                        mils
                      </div>
                    </div>
                  </div>

                  {!solution.deltaHReachable && (
                    <div
                      data-testid="delta-h-unreachable-alert"
                      className="rounded-lg bg-[#F59E0B]/12 border border-[#F59E0B]/60 px-2.5 py-1.5 text-[11px] font-arabic text-[#F59E0B]"
                    >
                      {isAr
                        ? '▲ فرق الارتفاع (ΔH) يتجاوز حدود الحشوة الحالية — اختر حشوة أعلى.'
                        : '▲ Target ΔH height difference exceeds the active ring ballistic reach.'}
                    </div>
                  )}

                  {/* Explicit Equations Strip (ΔH & Wind) */}
                  <div
                    dir="ltr"
                    className="bg-[#11141B] border border-[#D4AF37]/20 rounded-lg p-2 text-[11px] font-mono-telemetry space-y-1 text-start"
                  >
                    <div className="text-[#D4AF37]">{solution.elevationEquation}</div>
                    <div className="text-[#9CA3AF]">{solution.azimuthEquation}</div>
                  </div>
                </div>

                {/* Quick Weapon-Specific Shell Switcher */}
                <div
                  className={`grid gap-1.5 ${
                    weaponShellPresets.length >= 5 ? 'grid-cols-5' : 'grid-cols-4'
                  }`}
                >
                  {weaponShellPresets.map((p) => {
                    const active = shellPreset === p.id;
                    const effectiveW = getEffectivePresetWeight(weaponId, p.id, p.weightKg);
                    const shellCode =
                      p.id === 'custom'
                        ? isAr
                          ? 'مخصصة'
                          : 'Custom'
                        : getWeaponShellSpec(weaponId, p.id).code;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectShellPreset(p.id)}
                        className={`min-h-[44px] px-1 py-1 rounded-lg text-[10.5px] font-bold border transition-colors ${
                          active
                            ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                            : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/25 hover:border-[#D4AF37]'
                        }`}
                      >
                        <div>
                          {p.id === 'flare'
                            ? isAr
                              ? 'إنارة'
                              : 'Illum'
                            : p.id === 'he'
                            ? isAr
                              ? 'متفجر HE'
                              : 'HE'
                            : p.id === 'smoke'
                            ? isAr
                              ? 'دخان'
                              : 'Smoke'
                            : p.id === 'training'
                            ? isAr
                              ? 'تدريب'
                              : 'Train'
                            : isAr
                            ? 'مخصصة'
                            : 'Custom'}
                        </div>
                        <div className="font-mono-telemetry text-[9.5px] opacity-85" dir="ltr">
                          {p.id === 'custom'
                            ? `${formatWeightKg(effectiveW)}kg`
                            : shellCode}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {(shellPreset === 'custom' || activeShellSpec.weightEditable) && (
                  <div
                    data-testid="shell-weight-editor"
                    className="bg-[#0A0C10] border border-[#D4AF37]/45 rounded-lg p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[#D4AF37]">
                        {shellPreset === 'custom'
                          ? isAr
                            ? 'وزن القذيفة المخصصة (kg)'
                            : 'Custom Shell Weight (kg)'
                          : isAr
                          ? `وزن ${activeShellSpec.code} (قابل للتعديل)`
                          : `${activeShellSpec.code} Weight (Editable)`}
                      </span>
                      <span className="font-mono-telemetry text-[11px] text-[#9CA3AF]" dir="ltr">
                        {formatWeightKg(shellWeightKg)} kg · {solution.estimatedMaxRangeKm} km
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={isAr ? 'إنقاص الوزن' : 'Decrease shell weight'}
                        onClick={() =>
                          shellPreset === 'custom'
                            ? handleCustomWeightChange(shellWeightKg - 0.05)
                            : handleEditablePresetWeightChange(
                                weaponId,
                                shellPreset,
                                shellWeightKg - 0.05,
                              )
                        }
                        className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={2.0}
                        max={8.0}
                        step={0.05}
                        dir="ltr"
                        value={shellWeightKg}
                        onChange={(e) =>
                          shellPreset === 'custom'
                            ? handleCustomWeightChange(Number(e.target.value))
                            : handleEditablePresetWeightChange(
                                weaponId,
                                shellPreset,
                                Number(e.target.value),
                              )
                        }
                        aria-label={
                          isAr ? 'تعديل وزن القذيفة بالكيلوجرام' : 'Editable shell weight kg'
                        }
                        className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/45 text-center font-mono-telemetry text-xs font-bold text-[#D4AF37]"
                      />
                      <button
                        type="button"
                        aria-label={isAr ? 'زيادة الوزن' : 'Increase shell weight'}
                        onClick={() =>
                          shellPreset === 'custom'
                            ? handleCustomWeightChange(shellWeightKg + 0.05)
                            : handleEditablePresetWeightChange(
                                weaponId,
                                shellPreset,
                                shellWeightKg + 0.05,
                              )
                        }
                        className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      {shellPreset !== 'custom' &&
                        Math.abs(shellWeightKg - activeShellSpec.weightKg) > 0.005 && (
                          <button
                            type="button"
                            title={isAr ? 'استعادة الافتراضي' : 'Reset default'}
                            aria-label={isAr ? 'استعادة الوزن الافتراضي' : 'Reset default weight'}
                            onClick={() => handleResetEditablePresetWeight(weaponId, shellPreset)}
                            className="min-h-[38px] min-w-[38px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#9CA3AF] hover:text-[#D4AF37] flex items-center justify-center"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                    {shellPreset === 'custom' ? (
                      <input
                        type="range"
                        min={2.0}
                        max={8.0}
                        step={0.05}
                        value={shellWeightKg}
                        onChange={(e) => handleCustomWeightChange(Number(e.target.value))}
                        aria-label={isAr ? 'شريط وزن القذيفة المخصصة' : 'Custom shell slider'}
                        className="w-full accent-[#D4AF37]"
                      />
                    ) : (
                      (activeShellSpec.weightNoteAr || activeShellSpec.weightNoteEn) && (
                        <p className="text-[10.5px] leading-snug text-[#F59E0B] font-arabic">
                          {isAr ? activeShellSpec.weightNoteAr : activeShellSpec.weightNoteEn}
                        </p>
                      )
                    )}
                  </div>
                )}

                {/* Unified Weapon + Charge 0..4 */}
                {renderUnifiedWeaponAndCharges()}

                {/* Terrain Elevation Cross-Section & Manual ASL Controls (Spec 06) */}
                <TerrainDeltaHChart solution={solution} isAr={isAr} />

                <div className="bg-[#0A0C10] border border-[#D4AF37]/25 rounded-lg p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#D4AF37] flex items-center gap-1.5">
                      <Mountain className="w-3.5 h-3.5" />
                      {isAr ? 'ارتفاع التضاريس والمباني (ASL)' : 'Terrain & Building ASL (m)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMortarElevOverride(null);
                        setTargetElevOverride(null);
                      }}
                      className="text-[11px] text-[#9CA3AF] hover:text-[#D4AF37] underline"
                    >
                      {isAr ? 'أخذ من الخريطة تلقائياً' : 'Auto Sample'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="space-y-1">
                      <label className={isAr ? 'block font-arabic text-[#9CA3AF]' : 'block font-mono-telemetry text-[#9CA3AF]'}>
                        {isAr ? 'ارتفاع الهاون (م)' : 'Mortar ASL (m)'}
                      </label>
                      <input
                        type="number"
                        dir="ltr"
                        value={mortarElevOverride ?? sampledMortarM}
                        onChange={(e) => setMortarElevOverride(Number(e.target.value))}
                        className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/30 font-mono-telemetry text-[#F5F3EE]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className={isAr ? 'block font-arabic text-[#9CA3AF]' : 'block font-mono-telemetry text-[#9CA3AF]'}>
                        {isAr ? 'ارتفاع الهدف (م)' : 'Target ASL (m)'}
                      </label>
                      <input
                        type="number"
                        dir="ltr"
                        value={targetElevOverride ?? sampledTargetM}
                        onChange={(e) => setTargetElevOverride(Number(e.target.value))}
                        className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/30 font-mono-telemetry text-[#F5F3EE]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className={isAr ? 'block font-arabic text-[#9CA3AF]' : 'block font-mono-telemetry text-[#9CA3AF]'}>
                        {isAr ? 'علو مبنى الهاون (+م)' : 'Mortar Roof (+m)'}
                      </label>
                      <input
                        type="number"
                        dir="ltr"
                        min={0}
                        max={80}
                        value={mortarBuildingM}
                        onChange={(e) => setMortarBuildingM(Math.max(0, Number(e.target.value)))}
                        className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/30 font-mono-telemetry text-[#F5F3EE]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className={isAr ? 'block font-arabic text-[#9CA3AF]' : 'block font-mono-telemetry text-[#9CA3AF]'}>
                        {isAr ? 'علو مبنى الهدف (+م)' : 'Target Roof (+m)'}
                      </label>
                      <input
                        type="number"
                        dir="ltr"
                        min={0}
                        max={80}
                        value={targetBuildingM}
                        onChange={(e) => setTargetBuildingM(Math.max(0, Number(e.target.value)))}
                        className="w-full min-h-[38px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/30 font-mono-telemetry text-[#F5F3EE]"
                      />
                    </div>
                  </div>
                </div>

                {/* Primary Actions */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleRecordShot}
                    className="min-h-[44px] px-3 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold hover:bg-[#e2be4b] flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>{isAr ? 'تسجيل الإحداثية' : 'Log Firing Data'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesktopTab('observer')}
                    className="min-h-[44px] px-3 py-2 rounded-lg bg-[#151922] border border-[#D4AF37]/40 text-xs font-bold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center gap-1.5"
                  >
                    <Compass className="w-4 h-4 text-[#D4AF37]" />
                    <span>{isAr ? 'تصحيح الراصد' : 'Observer Shift'}</span>
                  </button>
                </div>
              </>
            )}

            {desktopTab === 'ammo_wind' && (
              <>
                {renderShellSelectorCards()}
                <div className="border-t border-[#D4AF37]/20 pt-3">{renderWindPanelBody()}</div>
              </>
            )}

            {desktopTab === 'observer' && renderForwardObserverPanel()}
            {desktopTab === 'calibration' && renderWeaponCalibrationPanel()}
          </div>
        </aside>
      </div>

      {/* MOBILE STACKED CALCULATOR DECK (< lg) */}
      <section className="lg:hidden space-y-3">
        {/* Clean Prominent Mobile Telemetry Card (Degrees Primary + Mils Secondary) */}
        <div className="bg-[#11141B] border border-[#D4AF37]/45 rounded-xl p-3.5 space-y-2.5">
          {/* Compact Weapon / Ammo / Charge Badge */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#D4AF37]/20">
            <span
              data-testid="mobile-weapon-ammo-badge"
              dir="ltr"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0A0C10] border border-[#D4AF37]/45 px-2.5 py-1 text-[11px] font-mono-telemetry font-bold text-[#D4AF37]"
            >
              {compactWeaponAmmoBadge}
            </span>
            <span className="text-[10.5px] font-mono-telemetry text-[#9CA3AF]" dir="ltr">
              {solution.sightName} · {solution.milCircle} mils
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-center divide-x divide-x-reverse divide-[#D4AF37]/25">
            <div>
              <div dir="ltr" className="font-mono-telemetry text-4xl font-extrabold text-[#D4AF37] tabular-nums">
                {solution.displayElevationDeg.toFixed(1)}°
              </div>
              <div dir="ltr" className="text-xs font-mono-telemetry text-[#38BDF8] font-bold mt-0.5">
                {solution.elevationMilsFormatted}
              </div>
              <div className="text-[11px] font-semibold text-[#9CA3AF]">
                {isAr ? `زاوية الرفع (${solution.sightName})` : `ELEVATION (${solution.sightName})`}
              </div>
            </div>
            <div>
              <div dir="ltr" className="font-mono-telemetry text-4xl font-extrabold text-[#F5F3EE] tabular-nums">
                {solution.displayAzimuthDeg}°
              </div>
              <div dir="ltr" className="text-xs font-mono-telemetry text-[#38BDF8] font-bold mt-0.5">
                {solution.azimuthMilsFormatted}
              </div>
              <div className="text-[11px] font-semibold text-[#9CA3AF]">
                {isAr ? `السمت (${solution.milSystemLabel})` : `AZIMUTH (${solution.milSystemLabel})`}
              </div>
            </div>
          </div>

          <div
            dir="ltr"
            className="flex items-center justify-between text-xs font-mono-telemetry pt-2 border-t border-[#D4AF37]/20 text-[#9CA3AF] tabular-nums"
          >
            <span>
              TOF: <strong className="text-[#F5F3EE]">{solution.tofSeconds} s</strong>
            </span>
            <span>
              RANGE:{' '}
              <strong className={solution.inRange ? 'text-[#D4AF37]' : 'text-[#F59E0B]'}>
                {solution.rangeMeters} m
              </strong>
            </span>
            <span>
              ΔH:{' '}
              <strong className="text-[#F5F3EE]">
                {solution.deltaHMeters >= 0 ? `+${solution.deltaHMeters}` : solution.deltaHMeters} m
              </strong>
            </span>
          </div>

          {renderInlineAslControls('mobile')}
          {renderSightBracketStrip()}
          {renderTerrainClearanceAlert()}
          {renderAutoStatusCard()}
        </div>

        {/* Mobile Mode Switcher */}
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              ['calculator', isAr ? 'الحاسبة' : 'Calc', Crosshair],
              ['ammo', isAr ? 'القذيفة' : 'Shell', Layers],
              ['observer', isAr ? 'الراصد' : 'FO', Compass],
              ['calibration', isAr ? 'معايرة' : 'Calib', SlidersHorizontal],
              ['history', isAr ? 'السجل' : 'Log', History],
            ] as const
          ).map(([tabKey, label, Icon]) => (
            <button
              key={tabKey}
              type="button"
              data-testid={`mobile-tab-${tabKey}`}
              onClick={() => setMobileTab(tabKey)}
              className={`min-h-[44px] px-1 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1 whitespace-nowrap ${
                mobileTab === tabKey
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#11141B] text-[#F5F3EE] border-[#D4AF37]/25'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {mobileTab === 'calculator' && (
          <div className="bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-3.5 space-y-3">
            {/* Shell Type & Weapon-Specific Designation Dropdown */}
            <div className="space-y-2">
              <label
                htmlFor="mobile-shell-select"
                className="block text-xs font-semibold text-[#D4AF37]"
              >
                {isAr ? 'نوع القذيفة' : 'Ammunition Type'}
              </label>
              <select
                id="mobile-shell-select"
                value={shellPreset}
                onChange={(e) => handleSelectShellPreset(e.target.value as ShellPresetId)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-xs font-bold text-[#F5F3EE]"
              >
                {weaponShellPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isAr ? p.nameAr : p.nameEn} (
                    {formatWeightKg(getEffectivePresetWeight(weaponId, p.id, p.weightKg))} kg)
                  </option>
                ))}
              </select>

              {(shellPreset === 'custom' || activeShellSpec.weightEditable) && (
                <div className="bg-[#0A0C10] border border-[#D4AF37]/40 rounded-lg p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#D4AF37]">
                      {shellPreset === 'custom'
                        ? isAr
                          ? 'تعديل الوزن اليدوي (kg)'
                          : 'Manual Custom Weight (kg)'
                        : isAr
                        ? `وزن ${activeShellSpec.code} (قابل للتعديل)`
                        : `${activeShellSpec.code} Editable Weight`}
                    </span>
                    <span className="font-mono-telemetry text-[#9CA3AF]" dir="ltr">
                      {formatWeightKg(shellWeightKg)} kg · {solution.estimatedMaxRangeKm} km
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={isAr ? 'إنقاص الوزن' : 'Decrease shell weight'}
                      onClick={() =>
                        shellPreset === 'custom'
                          ? handleCustomWeightChange(shellWeightKg - 0.05)
                          : handleEditablePresetWeightChange(
                              weaponId,
                              shellPreset,
                              shellWeightKg - 0.05,
                            )
                      }
                      className="min-h-[44px] min-w-[44px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#F5F3EE] flex items-center justify-center"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={2.0}
                      max={8.0}
                      step={0.05}
                      dir="ltr"
                      value={shellWeightKg}
                      onChange={(e) =>
                        shellPreset === 'custom'
                          ? handleCustomWeightChange(Number(e.target.value))
                          : handleEditablePresetWeightChange(
                              weaponId,
                              shellPreset,
                              Number(e.target.value),
                            )
                      }
                      aria-label={isAr ? 'وزن القذيفة بالموبايل' : 'Mobile shell weight kg'}
                      className="w-full min-h-[44px] px-2 rounded bg-[#11141B] border border-[#D4AF37]/45 text-center font-mono-telemetry text-xs font-bold text-[#D4AF37]"
                    />
                    <button
                      type="button"
                      aria-label={isAr ? 'زيادة الوزن' : 'Increase shell weight'}
                      onClick={() =>
                        shellPreset === 'custom'
                          ? handleCustomWeightChange(shellWeightKg + 0.05)
                          : handleEditablePresetWeightChange(
                              weaponId,
                              shellPreset,
                              shellWeightKg + 0.05,
                            )
                      }
                      className="min-h-[44px] min-w-[44px] rounded bg-[#11141B] border border-[#D4AF37]/40 text-[#F5F3EE] flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {shellPreset === 'custom' ? (
                    <input
                      type="range"
                      min={2.0}
                      max={8.0}
                      step={0.05}
                      value={shellWeightKg}
                      onChange={(e) => handleCustomWeightChange(Number(e.target.value))}
                      aria-label={isAr ? 'شريط وزن القذيفة المخصصة' : 'Custom shell slider'}
                      className="w-full accent-[#D4AF37]"
                    />
                  ) : (
                    (activeShellSpec.weightNoteAr || activeShellSpec.weightNoteEn) && (
                      <p className="text-[10.5px] leading-snug text-[#F59E0B] font-arabic">
                        {isAr ? activeShellSpec.weightNoteAr : activeShellSpec.weightNoteEn}
                      </p>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Wind Speed Slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9CA3AF]">
                  {isAr ? 'الرياح والاتجاه' : 'Wind Speed & Direction'}
                </span>
                <button
                  type="button"
                  dir="ltr"
                  onClick={() => setWindDrawerOpen(true)}
                  className="font-mono-telemetry text-[#38BDF8] font-bold underline"
                >
                  {windSpeedMs.toFixed(1)} m/s · {String(windDirectionDeg).padStart(3, '0')}°
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                step={0.2}
                value={windSpeedMs}
                onChange={(e) => setWindSpeedMs(Number(e.target.value))}
                aria-label={isAr ? 'سرعة الرياح' : 'Wind Speed'}
                className="w-full accent-[#D4AF37]"
              />
            </div>

            {renderUnifiedWeaponAndCharges()}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleRecordShot}
                className="min-h-[46px] px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-extrabold uppercase tracking-wide"
              >
                {isAr ? 'احسب واحفظ' : 'CALCULATE'}
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className="min-h-[46px] px-4 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/45 text-xs font-bold text-[#F5F3EE]"
              >
                {isAr ? 'إعادة ضبط' : 'RESET'}
              </button>
            </div>
          </div>
        )}

        {mobileTab === 'ammo' && (
          <div className="bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-3.5 space-y-3">
            {renderShellSelectorCards()}
          </div>
        )}

        {mobileTab === 'observer' && (
          <div className="bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-3.5">
            {renderForwardObserverPanel()}
          </div>
        )}

        {mobileTab === 'calibration' && (
          <div className="bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-3.5">
            {renderWeaponCalibrationPanel()}
          </div>
        )}

        {mobileTab === 'history' && (
          <div className="bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-3.5 space-y-2.5">
            <TerrainDeltaHChart solution={solution} isAr={isAr} />
            {shotHistory.length === 0 ? (
              <p className="text-xs text-[#9CA3AF] text-center py-4">
                {isAr ? 'لا توجد رمايات مسجلة بعد.' : 'No logged shots yet.'}
              </p>
            ) : (
              shotHistory.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/25 flex items-center justify-between gap-2 text-xs font-mono-telemetry"
                >
                  <span dir="ltr" className="text-[#9CA3AF]">
                    {item.timestamp} · {ARMA_REFORGER_MAPS[item.terrainId].nameEn}
                  </span>
                  <span dir="ltr" className="text-[#D4AF37] font-bold">
                    {item.elevationDeg}° / {item.azimuthDeg}° · {item.rangeMeters} m
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* MOBILE ELEVATED FILTER & TOOLS DRAWER (Collapsed by default on < lg, z-index: 9999) */}
      {mobileToolsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'تصفية وأدوات الخريطة' : 'Map Filter & Tools'}
          className="lg:hidden fixed inset-0 z-[9999] overflow-y-auto flex items-start justify-center p-3 sm:p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => setMobileToolsOpen(false)}
            className="fixed inset-0 z-[1000] bg-black/80 backdrop-blur-sm"
          />
          <div className="relative z-[9999] w-full max-w-md my-1 bg-[#11141B] border border-[#D4AF37]/55 rounded-2xl p-4 shadow-2xl space-y-3.5 max-h-[calc(100vh-24px)] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-2.5">
              <span className="font-display text-sm font-bold text-[#D4AF37] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" />
                <span>{isAr ? 'تصفية وأدوات الخريطة' : 'Filter & Tools'}</span>
              </span>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق' : 'Close'}
                onClick={() => setMobileToolsOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/45 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Game Switcher */}
            <div className="space-y-1.5">
              <label htmlFor="arma-mobile-game-select" className="block text-xs font-semibold text-[#9CA3AF]">
                {t.map.activeGame}
              </label>
              <select
                id="arma-mobile-game-select"
                value={activeGameId}
                onChange={(e) => {
                  setMobileToolsOpen(false);
                  onChangeGame(e.target.value);
                }}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-xs font-semibold text-[#F5F3EE]"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.title.ar : g.title.en}
                  </option>
                ))}
              </select>
            </div>

            {/* Jump to Official Landmark */}
            <div className="space-y-1.5">
              <label htmlFor="arma-mobile-poi-select" className="block text-xs font-semibold text-[#9CA3AF]">
                {isAr ? 'انتقال سريع إلى معلم' : 'Jump to Landmark'}
              </label>
              <select
                id="arma-mobile-poi-select"
                value=""
                onChange={(e) => {
                  const poi = activePoiList.find((p) => p.id === e.target.value);
                  if (!poi) return;
                  if (placementTarget === 'mortar') {
                    handleSetMortarPos(poi.x, poi.y, poi.buildingHeightM || 0);
                  } else {
                    handleSetTargetPos(poi.x, poi.y, poi.buildingHeightM || 0);
                  }
                  mapControlRef.current?.flyToPoint(poi.x, poi.y);
                  setMobileToolsOpen(false);
                }}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-xs text-[#F5F3EE]"
              >
                <option value="">
                  {isAr
                    ? `معالم ${activeTerrain.nameAr} (${activePoiList.length})`
                    : `${activeTerrain.nameEn} Landmarks (${activePoiList.length})`}
                </option>
                {activePoiList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {isAr ? p.nameAr : p.nameEn} ({sampleTerrainElevationM(terrainId, p.x, p.y, activePoiList)}m ASL)
                  </option>
                ))}
              </select>
            </div>

            {/* Basemap Style */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#9CA3AF]">
                {isAr ? 'نمط الخريطة' : 'Map Style'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['topographic', isAr ? 'طبوغرافية' : 'Topo'],
                    ['tactical_dark', isAr ? 'تكتيكية' : 'Tactical'],
                    ['satellite', isAr ? 'قمرية' : 'Terrain'],
                  ] as Array<[ArmaBasemapStyle, string]>
                ).map(([styleKey, label]) => (
                  <button
                    key={styleKey}
                    type="button"
                    onClick={() => setBasemap(styleKey)}
                    className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold border transition-colors ${
                      basemap === styleKey
                        ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                        : 'bg-[#0A0C10] text-[#F5F3EE]/85 border-[#D4AF37]/25'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Layer Toggles & Distance Circles */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setShowGrid((prev) => !prev)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold border ${
                  showGrid
                    ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#9CA3AF] border-[#D4AF37]/25'
                }`}
              >
                {isAr ? 'شبكة 1كم' : '1km Grid'}
              </button>
              <button
                type="button"
                onClick={() => setShowPois((prev) => !prev)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold border ${
                  showPois
                    ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#9CA3AF] border-[#D4AF37]/25'
                }`}
              >
                {isAr ? 'المعالم' : 'POIs'}
              </button>
              <button
                type="button"
                onClick={() => setShowDistanceCircles((prev) => !prev)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold border ${
                  showDistanceCircles
                    ? 'bg-[#151922] text-[#D4AF37] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#9CA3AF] border-[#D4AF37]/25'
                }`}
              >
                {isAr ? 'الدوائر' : 'Circles'}
              </button>
            </div>

            {showDistanceCircles && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#9CA3AF]">
                  {isAr ? 'فاصل دوائر المسافة' : 'Circle Step'}
                </span>
                <select
                  value={distanceCircleStep}
                  onChange={(e) => setDistanceCircleStep(Number(e.target.value) as 0 | 500 | 1000)}
                  dir="ltr"
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 font-mono-telemetry text-xs font-semibold text-[#D4AF37]"
                >
                  <option value={0}>{isAr ? 'تلقائي' : 'Auto'}</option>
                  <option value={500}>500 m</option>
                  <option value={1000}>1000 m</option>
                </select>
              </div>
            )}

            {/* Quick Zoom, Fit & Wind Drawer */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => mapControlRef.current?.zoomIn()}
                className="min-h-[42px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] flex items-center justify-center gap-1 text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                <span>{isAr ? 'تكبير' : 'Zoom +'}</span>
              </button>
              <button
                type="button"
                onClick={() => mapControlRef.current?.zoomOut()}
                className="min-h-[42px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#F5F3EE] flex items-center justify-center gap-1 text-xs font-semibold"
              >
                <Minus className="w-4 h-4" />
                <span>{isAr ? 'تصغير' : 'Zoom -'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  mapControlRef.current?.focusSolution();
                  setMobileToolsOpen(false);
                }}
                className="min-h-[42px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-[#D4AF37] flex items-center justify-center gap-1 text-xs font-semibold"
              >
                <LocateFixed className="w-4 h-4" />
                <span>{isAr ? 'تمركز' : 'Fit'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileToolsOpen(false);
                setWindDrawerOpen(true);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#151922] border border-[#D4AF37]/50 text-xs font-bold text-[#D4AF37] flex items-center justify-center gap-2"
            >
              <Wind className="w-4 h-4" />
              <span>{isAr ? 'إعدادات الرياح و ΔH والتصحيح' : 'Wind · ΔH · FO Drawer'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ZONE 4: ELEVATED WIND COMPASS & ASL OVERRIDE DRAWER (z-index: 9999 + Backdrop z-index: 1000 — Spec 09) */}
      {windDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'بوصلة الرياح ومعايرة الارتفاع' : 'Wind Compass & ASL Drawer'}
          className="fixed inset-0 z-[9999] overflow-y-auto flex items-center justify-end p-3 sm:p-5"
        >
          <div
            aria-hidden="true"
            onClick={() => setWindDrawerOpen(false)}
            className="fixed inset-0 z-[1000] bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-[9999] w-full max-w-md bg-[#11141B] border border-[#D4AF37]/55 rounded-2xl p-4 shadow-2xl space-y-4 max-h-[calc(100vh-32px)] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-2.5">
              <span className="font-display text-sm font-bold text-[#D4AF37] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" />
                <span>
                  {isAr ? 'بوصلة الرياح ومعايرة التضاريس' : 'Wind Compass & ASL Settings'}
                </span>
              </span>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق' : 'Close'}
                onClick={() => setWindDrawerOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg bg-[#0A0C10] border border-[#D4AF37]/45 text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderWindPanelBody()}

            <div className="border-t border-[#D4AF37]/20 pt-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#D4AF37]">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  {isAr ? 'معايرة ارتفاع الهاون والهدف (ASL)' : 'Manual ASL Elevation Override'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMortarElevOverride(null);
                    setTargetElevOverride(null);
                  }}
                  className="text-[11px] text-[#9CA3AF] hover:text-[#D4AF37] underline"
                >
                  {isAr ? 'تلقائي' : 'Auto'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className={isAr ? 'block font-arabic text-[#9CA3AF] mb-1' : 'block font-mono-telemetry text-[#9CA3AF] mb-1'}>
                    {isAr ? 'الهاون (M) م' : 'Mortar (M) ASL m'}
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    value={mortarElevOverride ?? sampledMortarM}
                    onChange={(e) => setMortarElevOverride(Number(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 font-mono-telemetry text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className={isAr ? 'block font-arabic text-[#9CA3AF] mb-1' : 'block font-mono-telemetry text-[#9CA3AF] mb-1'}>
                    {isAr ? 'الهدف (T) م' : 'Target (T) ASL m'}
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    value={targetElevOverride ?? sampledTargetM}
                    onChange={(e) => setTargetElevOverride(Number(e.target.value))}
                    className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 font-mono-telemetry text-[#F5F3EE]"
                  />
                </div>
              </div>
              <TerrainDeltaHChart solution={solution} isAr={isAr} />
            </div>

            <div className="border-t border-[#D4AF37]/20 pt-3">
              {renderForwardObserverPanel()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
