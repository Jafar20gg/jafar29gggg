import {
  ARMA_REFORGER_MAPS,
  type ArmaTerrainId,
  formatArmaGridCoord,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';

export type MortarWeaponId = 'm252_81mm' | '2b14_82mm';
export type MortarChargeRing = 0 | 1 | 2 | 3 | 4;
export type ShellPresetId = 'flare' | 'he' | 'smoke' | 'custom';

export interface ShellPresetConfig {
  id: ShellPresetId;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  weightKg: number;
}

export const SHELL_PRESETS: ShellPresetConfig[] = [
  {
    id: 'flare',
    nameEn: 'Flare / Illum',
    nameAr: 'قذيفة إنارة (Flare)',
    roleEn: 'Light · Low Drag',
    roleAr: 'خفيفة · سحب منخفض',
    weightKg: 2.8,
  },
  {
    id: 'he',
    nameEn: 'Standard HE',
    nameAr: 'شديدة الانفجار (HE)',
    roleEn: 'Balanced · General Purpose',
    roleAr: 'متوازنة · متعددة المهام',
    weightKg: 4.2,
  },
  {
    id: 'smoke',
    nameEn: 'Smoke / Obscurant',
    nameAr: 'قذيفة دخانية (Smoke)',
    roleEn: 'Heavy · High Drag',
    roleAr: 'ثقيلة · سحب مرتفع',
    weightKg: 5.6,
  },
  {
    id: 'custom',
    nameEn: 'Custom Modded Shell',
    nameAr: 'قذيفة مود مخصصة',
    roleEn: 'User Configurable',
    roleAr: 'وزن مخصص للمودات',
    weightKg: 4.8,
  },
];

export const MORTAR_WEAPONS: Array<{
  id: MortarWeaponId;
  labelEn: string;
  labelAr: string;
  caliberMm: number;
}> = [
  {
    id: '2b14_82mm',
    labelEn: 'RU 2B14 (82mm)',
    labelAr: 'هاون روسي 2B14 (82 ملم)',
    caliberMm: 82,
  },
  {
    id: 'm252_81mm',
    labelEn: 'US M252 (81mm)',
    labelAr: 'هاون أمريكي M252 (81 ملم)',
    caliberMm: 81,
  },
];

export const UNIFIED_CHARGE_RINGS: MortarChargeRing[] = [0, 1, 2, 3, 4];

export interface MortarCalculationInput {
  terrainId: ArmaTerrainId;
  weaponId: MortarWeaponId;
  chargeRing: MortarChargeRing;
  shellWeightKg: number;
  mortarX: number;
  mortarY: number;
  targetX: number;
  targetY: number;
  /** Manual override ASL elevation (null = auto-sample terrain heightmap) */
  mortarElevationOverrideM?: number | null;
  targetElevationOverrideM?: number | null;
  /** Optional structure/tower roof height added to terrain ASL */
  mortarBuildingHeightM?: number;
  targetBuildingHeightM?: number;
  /** Wind speed (m/s) and meteorological direction wind blows FROM (deg 0..359) */
  windSpeedMs: number;
  windDirectionDeg: number;
  /** Forward Observer fire corrections in meters */
  foLateralMeters: number;
  foRangeMeters: number;
  /** Optional calibrated side length in meters from imported JSON catalog */
  calibratedWorldSizeMeters?: number;
}

export interface MortarTrajectoryPoint {
  distanceM: number;
  altitudeM: number;
  x: number;
  y: number;
}

export interface MortarFiringSolution {
  terrainId: ArmaTerrainId;
  weaponId: MortarWeaponId;
  chargeRing: MortarChargeRing;
  shellWeightKg: number;
  /** Exact horizontal distance in meters computed from real calibrated map coordinates */
  rangeMeters: number;
  /** Uncorrected raw distance before FO adjustments */
  baseRangeMeters: number;
  /** Corrected target position after FO Left/Right & Add/Drop shifts */
  correctedTargetX: number;
  correctedTargetY: number;
  mortarGroundElevM: number;
  targetGroundElevM: number;
  mortarEffectiveElevM: number;
  targetEffectiveElevM: number;
  /** ΔH = Target Effective Elevation - Mortar Effective Elevation */
  deltaHMeters: number;
  /** Degrees in [45..88] */
  baseElevationDeg: number;
  deltaHElevationDeg: number;
  windElevationDeg: number;
  finalElevationDeg: number;
  /** Simple rounded degrees display e.g. 65 (never confusing 1590 MIL) */
  displayElevationDeg: number;
  /** Azimuth in degrees [0..359.9] */
  baseAzimuthDeg: number;
  windAzimuthDeg: number;
  finalAzimuthDeg: number;
  /** 3-digit zero-padded azimuth string e.g. "042" */
  displayAzimuthDeg: string;
  /** Wind vector components */
  angleDiffDeg: number;
  headwindMs: number;
  crosswindMs: number;
  /** Time of flight in seconds, driven by distance + shell weight */
  tofSeconds: number;
  /** Estimated dispersion radius / MOA equivalent */
  dispersionMeters: number;
  moaEstimate: number;
  /** Estimated max range capacity in km solely by shell weight */
  estimatedMaxRangeKm: number;
  /** Explicit human-readable formula equations */
  elevationEquation: string;
  azimuthEquation: string;
  mortarGrid: ReturnType<typeof formatArmaGridCoord>;
  targetGrid: ReturnType<typeof formatArmaGridCoord>;
  /** Always true — Charge Rings 0..4 are unified with zero Out-of-Range locks */
  inRange: true;
  /** Sampled 2D ballistic arc points for map & trajectory visualization */
  arcSamples: MortarTrajectoryPoint[];
}

export function clampShellWeightKg(weight: number): number {
  if (!Number.isFinite(weight)) return 4.2;
  return Math.max(2.0, Math.min(8.0, Number(weight.toFixed(2))));
}

/**
 * Estimates maximum reach purely from shell weight (constant propellant charge).
 * Lighter shells (2.8kg Flare) achieve longer reach than Standard HE (4.2kg) or Heavy Smoke (5.6kg).
 */
export function getEstimatedMaxRangeKm(shellWeightKg: number): number {
  const m = clampShellWeightKg(shellWeightKg);
  const km = 14.5 * Math.pow(4.2 / m, 0.56);
  return Number(km.toFixed(1));
}

export function calculateUnifiedMortarSolution(
  input: MortarCalculationInput,
): MortarFiringSolution {
  const terrain = ARMA_REFORGER_MAPS[input.terrainId] || ARMA_REFORGER_MAPS.everon;
  const maxWorld = terrain.worldSizeMeters;
  const calibratedMaxWorld =
    input.calibratedWorldSizeMeters &&
    Number.isFinite(input.calibratedWorldSizeMeters) &&
    input.calibratedWorldSizeMeters > 0
      ? input.calibratedWorldSizeMeters
      : maxWorld;
  const gridScale = calibratedMaxWorld / maxWorld;

  const mortarX = Math.max(0, Math.min(maxWorld, input.mortarX));
  const mortarY = Math.max(0, Math.min(maxWorld, input.mortarY));
  const rawTargetX = Math.max(0, Math.min(maxWorld, input.targetX));
  const rawTargetY = Math.max(0, Math.min(maxWorld, input.targetY));

  const rawDx = (rawTargetX - mortarX) * gridScale;
  const rawDy = (rawTargetY - mortarY) * gridScale;
  const baseRangeMeters = Math.hypot(rawDx, rawDy);
  const rawAzRad = Math.atan2(rawDx, rawDy);

  // Forward Observer shift along firing line (Add/Drop) & perpendicular (Left/Right) in calibrated meters
  const foRangeM = Number.isFinite(input.foRangeMeters) ? input.foRangeMeters : 0;
  const foLateralM = Number.isFinite(input.foLateralMeters) ? input.foLateralMeters : 0;

  const correctedTargetX = Math.max(
    0,
    Math.min(
      maxWorld,
      rawTargetX + (foRangeM * Math.sin(rawAzRad) + foLateralM * Math.cos(rawAzRad)) / gridScale,
    ),
  );
  const correctedTargetY = Math.max(
    0,
    Math.min(
      maxWorld,
      rawTargetY + (foRangeM * Math.cos(rawAzRad) - foLateralM * Math.sin(rawAzRad)) / gridScale,
    ),
  );

  const mapDx = correctedTargetX - mortarX;
  const mapDy = correctedTargetY - mortarY;
  const dx = mapDx * gridScale;
  const dy = mapDy * gridScale;
  const rangeMeters = Math.max(10, Math.round(Math.hypot(dx, dy)));

  // Azimuth clockwise from North (+Y)
  const rawBearingDeg = (Math.atan2(dx, dy) * 180) / Math.PI;
  const baseAzimuthDeg = ((rawBearingDeg % 360) + 360) % 360;

  // Terrain elevation ASL (sampled or manually overridden) + optional building height
  const sampledMortarM = sampleTerrainElevationM(terrain.id, mortarX, mortarY);
  const sampledTargetM = sampleTerrainElevationM(terrain.id, correctedTargetX, correctedTargetY);

  const mortarGroundElevM =
    input.mortarElevationOverrideM !== null &&
    input.mortarElevationOverrideM !== undefined &&
    Number.isFinite(input.mortarElevationOverrideM)
      ? Math.round(input.mortarElevationOverrideM)
      : sampledMortarM;

  const targetGroundElevM =
    input.targetElevationOverrideM !== null &&
    input.targetElevationOverrideM !== undefined &&
    Number.isFinite(input.targetElevationOverrideM)
      ? Math.round(input.targetElevationOverrideM)
      : sampledTargetM;

  const mortarBldM = Math.max(0, Number(input.mortarBuildingHeightM) || 0);
  const targetBldM = Math.max(0, Number(input.targetBuildingHeightM) || 0);

  const mortarEffectiveElevM = mortarGroundElevM + mortarBldM;
  const targetEffectiveElevM = targetGroundElevM + targetBldM;

  // Spec 06: ΔH = Target Elevation - Mortar Elevation (+ uphill raises °, - downhill lowers °)
  const deltaHMeters = targetEffectiveElevM - mortarEffectiveElevM;

  // Spec 03 & 04: Shell weight is the SOLE mass variable affecting distance/arc/TOF
  // Charge Rings 0..4 and Weapons M252/2B14 are unified — zero Out-of-Range locks
  const m = clampShellWeightKg(input.shellWeightKg);
  const estimatedMaxRangeKm = getEstimatedMaxRangeKm(m);

  // Unified high-angle ballistic reference curve (always resolves smoothly from 10m..18,500m)
  const effectiveScaleMeters = 6400 * Math.pow(4.2 / m, 0.58);
  const u = Math.min(0.97, rangeMeters / effectiveScaleMeters);
  const rawBaseElev = 85 - 40 * Math.pow(u, 0.72);
  const baseElevationDeg = Number(Math.max(45, Math.min(86, rawBaseElev)).toFixed(2));

  // Elevation Difference ΔH adjustment (uphill +ΔH raises elevation, downhill -ΔH lowers elevation)
  const rawDeltaHElev =
    ((Math.atan2(deltaHMeters, Math.max(rangeMeters, 150)) * 180) / Math.PI) * 0.65;
  const deltaHElevationDeg = Number(
    Math.max(-12, Math.min(12, rawDeltaHElev)).toFixed(2),
  );

  // Spec 05: Wind decomposition relative to firing azimuth
  const windSpeedMs = Math.max(0, Math.min(30, Number(input.windSpeedMs) || 0));
  const windDirectionDeg = (((Number(input.windDirectionDeg) || 0) % 360) + 360) % 360;
  let angleDiffDeg = windDirectionDeg - baseAzimuthDeg;
  while (angleDiffDeg > 180) angleDiffDeg -= 360;
  while (angleDiffDeg < -180) angleDiffDeg += 360;
  const angleDiffRad = (angleDiffDeg * Math.PI) / 180;

  const headwindMs = Number((windSpeedMs * Math.cos(angleDiffRad)).toFixed(2));
  const crosswindMs = Number((windSpeedMs * Math.sin(angleDiffRad)).toFixed(2));

  // Headwind modifies Elevation (°), Crosswind modifies Azimuth (°)
  const massDriftSensitivity = Math.pow(4.2 / m, 0.45);
  const windElevationDeg = Number((headwindMs * 0.16 * massDriftSensitivity).toFixed(2));
  const windAzimuthDeg = Number((crosswindMs * 0.32 * massDriftSensitivity).toFixed(2));

  const finalElevationDeg = Number(
    Math.max(45, Math.min(88, baseElevationDeg + deltaHElevationDeg + windElevationDeg)).toFixed(2),
  );
  const finalAzimuthDeg = Number(
    (((baseAzimuthDeg + windAzimuthDeg) % 360 + 360) % 360).toFixed(2),
  );

  const displayElevationDeg = Math.round(finalElevationDeg);
  const displayAzimuthInt = ((Math.round(finalAzimuthDeg) % 360) + 360) % 360;
  const displayAzimuthDeg = String(displayAzimuthInt).padStart(3, '0');

  // Time of Flight driven by range, elevation arc, and shell mass (heavier shell -> longer TOF)
  const baseSin = Math.max(0.7, Math.sin((finalElevationDeg * Math.PI) / 180));
  const tofSeconds = Number(
    ((rangeMeters / 64.5) * baseSin * Math.pow(m / 4.2, 0.28)).toFixed(1),
  );

  const dispersionMeters = Number((8 + rangeMeters * 0.0045 + windSpeedMs * 0.45).toFixed(1));
  const moaEstimate = Number((0.6 + windSpeedMs * 0.05 + (m - 2.8) * 0.08).toFixed(1));

  const formatSignedDeg = (v: number) => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}°`;
  const elevationEquation = `${baseElevationDeg.toFixed(1)}° ${formatSignedDeg(deltaHElevationDeg)} (ΔH) ${formatSignedDeg(windElevationDeg)} (Wind) = ${finalElevationDeg.toFixed(1)}°`;
  const azimuthEquation = `${String(Math.round(baseAzimuthDeg)).padStart(3, '0')}° ${formatSignedDeg(windAzimuthDeg)} (Crosswind) = ${displayAzimuthDeg}°`;

  // Generate 17 ballistic trajectory arc samples (for map elevation profile & golden arc)
  const arcSamples: MortarTrajectoryPoint[] = [];
  const apexAltM = Math.max(
    mortarEffectiveElevM,
    targetEffectiveElevM,
  ) + Math.max(120, rangeMeters * Math.tan((finalElevationDeg * Math.PI) / 180) * 0.25);
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = mortarX + dx * t;
    const y = mortarY + dy * t;
    const groundLinear = mortarEffectiveElevM + deltaHMeters * t;
    const arcLift = 4 * t * (1 - t) * (apexAltM - (mortarEffectiveElevM + targetEffectiveElevM) / 2);
    arcSamples.push({
      distanceM: Math.round(rangeMeters * t),
      altitudeM: Math.round(groundLinear + arcLift),
      x,
      y,
    });
  }

  return {
    terrainId: terrain.id,
    weaponId: input.weaponId,
    chargeRing: input.chargeRing,
    shellWeightKg: m,
    rangeMeters,
    baseRangeMeters: Math.round(baseRangeMeters),
    correctedTargetX,
    correctedTargetY,
    mortarGroundElevM,
    targetGroundElevM,
    mortarEffectiveElevM,
    targetEffectiveElevM,
    deltaHMeters,
    baseElevationDeg,
    deltaHElevationDeg,
    windElevationDeg,
    finalElevationDeg,
    displayElevationDeg,
    baseAzimuthDeg: Number(baseAzimuthDeg.toFixed(1)),
    windAzimuthDeg,
    finalAzimuthDeg,
    displayAzimuthDeg,
    angleDiffDeg: Number(angleDiffDeg.toFixed(1)),
    headwindMs,
    crosswindMs,
    tofSeconds: Math.max(1.2, tofSeconds),
    dispersionMeters,
    moaEstimate,
    estimatedMaxRangeKm,
    elevationEquation,
    azimuthEquation,
    mortarGrid: formatArmaGridCoord(mortarX, mortarY),
    targetGrid: formatArmaGridCoord(correctedTargetX, correctedTargetY),
    inRange: true,
    arcSamples,
  };
}
