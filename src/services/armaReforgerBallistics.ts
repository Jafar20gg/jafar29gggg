import {
  ARMA_REFORGER_MAPS,
  type ArmaTerrainId,
  formatArmaGridCoord,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';

export type MortarWeaponId = 'm252_81mm' | '2b14_82mm';
export type MortarChargeRing = 0 | 1 | 2 | 3 | 4;
export type ShellPresetId = 'flare' | 'he' | 'smoke' | 'custom';
export type MortarRangeStatus =
  | 'in_range'
  | 'below_ring_min'
  | 'above_ring_max'
  | 'above_weapon_max';

export interface ChargeRingRangeBound {
  minM: number;
  maxM: number;
}

export interface WeaponShellBallisticSpec {
  id: ShellPresetId;
  code: string;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  weightKg: number;
  minRangeM: number;
  maxRangeM: number;
  isEstimated: boolean;
  rings: Record<MortarChargeRing, ChargeRingRangeBound | null>;
}

export interface MortarWeaponProfile {
  id: MortarWeaponId;
  labelEn: string;
  labelAr: string;
  caliberMm: number;
  sightName: string;
  milCircle: 6400 | 6000;
  milFormat: 'nato_6400' | 'ru_6000_xxyy';
  minElevDeg: number;
  maxElevDeg: number;
  baseDispersionMeters: number;
  dispersionSlope: number;
  isEstimated: boolean;
  shells: Record<'he' | 'smoke' | 'flare', WeaponShellBallisticSpec>;
}

export const MORTAR_WEAPON_PROFILES: Record<MortarWeaponId, MortarWeaponProfile> = {
  m252_81mm: {
    id: 'm252_81mm',
    labelEn: 'US M252 (81mm)',
    labelAr: 'هاون أمريكي M252 (81 ملم)',
    caliberMm: 81,
    sightName: 'M67',
    milCircle: 6400,
    milFormat: 'nato_6400',
    minElevDeg: 45.0, // 800 NATO mils
    maxElevDeg: 85.2, // 1515 NATO mils
    baseDispersionMeters: 9.0,
    dispersionSlope: 0.0041,
    isEstimated: false,
    shells: {
      he: {
        id: 'he',
        code: 'M821',
        nameEn: 'HE (M821)',
        nameAr: 'شديدة الانفجار (M821)',
        roleEn: 'High Explosive · 2900m Max',
        roleAr: 'شديدة الانفجار · أقصى مدى 2900م',
        weightKg: 4.2,
        minRangeM: 71,
        maxRangeM: 2900,
        isEstimated: false,
        rings: {
          0: { minM: 71, maxM: 400 },
          1: { minM: 160, maxM: 900 },
          2: { minM: 275, maxM: 1600 },
          3: { minM: 383, maxM: 2300 },
          4: { minM: 495, maxM: 2900 },
        },
      },
      smoke: {
        id: 'smoke',
        code: 'M819',
        nameEn: 'Smoke (M819)',
        nameAr: 'دخانية (M819)',
        roleEn: 'Red Phosphorus · Rings 1–4 · 2400m',
        roleAr: 'دخان · حشوات 1–4 · حتى 2400م',
        weightKg: 4.9,
        minRangeM: 140,
        maxRangeM: 2400,
        isEstimated: false,
        rings: {
          0: null,
          1: { minM: 140, maxM: 780 },
          2: { minM: 240, maxM: 1360 },
          3: { minM: 335, maxM: 1920 },
          4: { minM: 430, maxM: 2400 },
        },
      },
      flare: {
        id: 'flare',
        code: 'M853A1',
        nameEn: 'Illum (M853A1)',
        nameAr: 'إنارة (M853A1)',
        roleEn: 'Parachute Illum · Rings 1–4 · 2400m',
        roleAr: 'إنارة · حشوات 1–4 · حتى 2400م',
        weightKg: 3.9,
        minRangeM: 140,
        maxRangeM: 2400,
        isEstimated: false,
        rings: {
          0: null,
          1: { minM: 140, maxM: 780 },
          2: { minM: 240, maxM: 1360 },
          3: { minM: 335, maxM: 1920 },
          4: { minM: 430, maxM: 2400 },
        },
      },
    },
  },
  '2b14_82mm': {
    id: '2b14_82mm',
    labelEn: 'RU 2B14 Podnos (82mm)',
    labelAr: 'هاون روسي 2B14 (82 ملم)',
    caliberMm: 82,
    sightName: 'MPM-44M',
    milCircle: 6000,
    milFormat: 'ru_6000_xxyy',
    minElevDeg: 44.9, // 748 RU mils (07-48)
    maxElevDeg: 84.9, // 1415 RU mils (14-15)
    baseDispersionMeters: 12.0,
    dispersionSlope: 0.0054,
    isEstimated: true,
    shells: {
      he: {
        id: 'he',
        code: 'O-832DU',
        nameEn: 'HE (O-832DU)',
        nameAr: 'شديدة الانفجار (O-832DU)',
        roleEn: 'Est. 2B14 Table · ~2370m Max',
        roleAr: 'جدول تقديري لـ 2B14 · حتى ~2370م',
        weightKg: 3.1,
        minRangeM: 65,
        maxRangeM: 2370,
        isEstimated: true,
        rings: {
          0: { minM: 65, maxM: 320 },
          1: { minM: 135, maxM: 740 },
          2: { minM: 225, maxM: 1290 },
          3: { minM: 315, maxM: 1840 },
          4: { minM: 405, maxM: 2370 },
        },
      },
      smoke: {
        id: 'smoke',
        code: 'D-832DU',
        nameEn: 'Smoke (D-832DU)',
        nameAr: 'دخانية (D-832DU)',
        roleEn: 'Est. 2B14 Table · ~2000m Max',
        roleAr: 'جدول تقديري لـ 2B14 · حتى ~2000م',
        weightKg: 3.6,
        minRangeM: 60,
        maxRangeM: 2000,
        isEstimated: true,
        rings: {
          0: { minM: 60, maxM: 270 },
          1: { minM: 120, maxM: 620 },
          2: { minM: 195, maxM: 1090 },
          3: { minM: 270, maxM: 1550 },
          4: { minM: 345, maxM: 2000 },
        },
      },
      flare: {
        id: 'flare',
        code: 'S-832S',
        nameEn: 'Illum (S-832S)',
        nameAr: 'إنارة (S-832S)',
        roleEn: 'Est. 2B14 Table · ~2000m Max',
        roleAr: 'جدول تقديري لـ 2B14 · حتى ~2000م',
        weightKg: 3.4,
        minRangeM: 60,
        maxRangeM: 2000,
        isEstimated: true,
        rings: {
          0: { minM: 60, maxM: 270 },
          1: { minM: 120, maxM: 620 },
          2: { minM: 195, maxM: 1090 },
          3: { minM: 270, maxM: 1550 },
          4: { minM: 345, maxM: 2000 },
        },
      },
    },
  },
};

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
    nameAr: 'قذيفة إنارة (Illum)',
    roleEn: 'Illumination',
    roleAr: 'إنارة',
    weightKg: 3.9,
  },
  {
    id: 'he',
    nameEn: 'Standard HE',
    nameAr: 'شديدة الانفجار (HE)',
    roleEn: 'High Explosive',
    roleAr: 'شديدة الانفجار',
    weightKg: 4.2,
  },
  {
    id: 'smoke',
    nameEn: 'Smoke / Obscurant',
    nameAr: 'قذيفة دخانية (Smoke)',
    roleEn: 'Obscurant',
    roleAr: 'دخان',
    weightKg: 4.9,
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
    id: 'm252_81mm',
    labelEn: 'US M252 (81mm)',
    labelAr: 'هاون أمريكي M252 (81 ملم)',
    caliberMm: 81,
  },
  {
    id: '2b14_82mm',
    labelEn: 'RU 2B14 (82mm)',
    labelAr: 'هاون روسي 2B14 (82 ملم)',
    caliberMm: 82,
  },
];

export const UNIFIED_CHARGE_RINGS: MortarChargeRing[] = [0, 1, 2, 3, 4];

export function formatWeaponMils(
  degrees: number,
  weaponId: MortarWeaponId,
  options?: { isAzimuth?: boolean },
): { rawMils: number; formatted: string } {
  const profile = MORTAR_WEAPON_PROFILES[weaponId] || MORTAR_WEAPON_PROFILES.m252_81mm;
  const normalizedDeg = options?.isAzimuth ? ((degrees % 360) + 360) % 360 : degrees;
  const rawMils = Math.round((normalizedDeg * profile.milCircle) / 360);

  if (profile.milFormat === 'ru_6000_xxyy') {
    const wrapped = options?.isAzimuth ? ((rawMils % 6000) + 6000) % 6000 : Math.max(0, rawMils);
    const big = Math.floor(wrapped / 100);
    const small = wrapped % 100;
    return {
      rawMils: wrapped,
      formatted: `${String(big).padStart(2, '0')}-${String(small).padStart(2, '0')}`,
    };
  }

  const wrapped = options?.isAzimuth ? ((rawMils % 6400) + 6400) % 6400 : Math.max(0, rawMils);
  return {
    rawMils: wrapped,
    formatted: `${options?.isAzimuth ? String(wrapped).padStart(4, '0') : wrapped} mil`,
  };
}

export function getWeaponShellSpec(
  weaponId: MortarWeaponId,
  shellPreset: ShellPresetId,
  customWeightKg = 4.8,
): WeaponShellBallisticSpec {
  const profile = MORTAR_WEAPON_PROFILES[weaponId] || MORTAR_WEAPON_PROFILES.m252_81mm;
  if (shellPreset === 'custom') {
    const m = clampShellWeightKg(customWeightKg);
    const baseHe = profile.shells.he;
    const scale = Math.max(0.65, Math.min(1.28, Math.pow(baseHe.weightKg / m, 0.36)));
    const maxRangeM = Math.round(baseHe.maxRangeM * scale);
    const minRangeM = Math.max(55, Math.round(baseHe.minRangeM * scale));
    const scaleBound = (b: ChargeRingRangeBound | null): ChargeRingRangeBound | null =>
      b
        ? {
            minM: Math.max(55, Math.round(b.minM * scale)),
            maxM: Math.max(120, Math.round(b.maxM * scale)),
          }
        : null;
    return {
      id: 'custom',
      code: `${weaponId === 'm252_81mm' ? 'MOD-81' : 'MOD-82'}`,
      nameEn: `Custom (${m.toFixed(1)}kg)`,
      nameAr: `مخصصة (${m.toFixed(1)}kg)`,
      roleEn: 'Custom Shell Mass',
      roleAr: 'وزن مخصص للمودات',
      weightKg: m,
      minRangeM,
      maxRangeM,
      isEstimated: true,
      rings: {
        0: scaleBound(baseHe.rings[0]),
        1: scaleBound(baseHe.rings[1]),
        2: scaleBound(baseHe.rings[2]),
        3: scaleBound(baseHe.rings[3]),
        4: scaleBound(baseHe.rings[4]),
      },
    };
  }
  return profile.shells[shellPreset] || profile.shells.he;
}

export function getShellPresetsForWeapon(weaponId: MortarWeaponId): ShellPresetConfig[] {
  const profile = MORTAR_WEAPON_PROFILES[weaponId] || MORTAR_WEAPON_PROFILES.m252_81mm;
  return [
    {
      id: 'flare',
      nameEn: profile.shells.flare.nameEn,
      nameAr: profile.shells.flare.nameAr,
      roleEn: profile.shells.flare.roleEn,
      roleAr: profile.shells.flare.roleAr,
      weightKg: profile.shells.flare.weightKg,
    },
    {
      id: 'he',
      nameEn: profile.shells.he.nameEn,
      nameAr: profile.shells.he.nameAr,
      roleEn: profile.shells.he.roleEn,
      roleAr: profile.shells.he.roleAr,
      weightKg: profile.shells.he.weightKg,
    },
    {
      id: 'smoke',
      nameEn: profile.shells.smoke.nameEn,
      nameAr: profile.shells.smoke.nameAr,
      roleEn: profile.shells.smoke.roleEn,
      roleAr: profile.shells.smoke.roleAr,
      weightKg: profile.shells.smoke.weightKg,
    },
    SHELL_PRESETS[3],
  ];
}

export function pickOptimalChargeRing(
  spec: WeaponShellBallisticSpec,
  rangeMeters: number,
): MortarChargeRing {
  const validRings = UNIFIED_CHARGE_RINGS.filter((r) => spec.rings[r] !== null);
  for (const ring of validRings) {
    const bounds = spec.rings[ring];
    if (bounds && rangeMeters <= bounds.maxM) {
      return ring;
    }
  }
  return validRings[validRings.length - 1] ?? 4;
}

export interface MortarCalculationInput {
  terrainId: ArmaTerrainId;
  weaponId: MortarWeaponId;
  chargeRing: MortarChargeRing;
  /** Optional Charge Rings (0-4) toggle. OFF (false) by default. */
  chargeRingsEnabled?: boolean;
  /** When chargeRingsEnabled is true, automatically choose the matching ring */
  chargeAutoSelect?: boolean;
  shellPreset?: ShellPresetId;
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
  sightName: string;
  milCircle: 6400 | 6000;
  milSystemLabel: string;
  chargeRingsEnabled: boolean;
  chargeRing: MortarChargeRing;
  shellPreset: ShellPresetId;
  ammoCode: string;
  ammoNameEn: string;
  ammoNameAr: string;
  isEstimatedTable: boolean;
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
  /** Weapon/shell bounds */
  weaponMinElevDeg: number;
  weaponMaxElevDeg: number;
  weaponMinRangeMeters: number;
  weaponMaxRangeMeters: number;
  /** Active Charge Ring bounds (equals weapon bounds when Charge Rings OFF) */
  activeRingMinMeters: number;
  activeRingMaxMeters: number;
  rangeStatus: MortarRangeStatus;
  inRange: boolean;
  /** Degrees within active weapon bounds */
  baseElevationDeg: number;
  deltaHElevationDeg: number;
  windElevationDeg: number;
  finalElevationDeg: number;
  displayElevationDeg: number;
  elevationMils: number;
  elevationMilsFormatted: string;
  /** Azimuth in degrees [0..359.9] */
  baseAzimuthDeg: number;
  windAzimuthDeg: number;
  finalAzimuthDeg: number;
  /** 3-digit zero-padded azimuth string e.g. "042" */
  displayAzimuthDeg: string;
  azimuthMils: number;
  azimuthMilsFormatted: string;
  /** Wind vector components */
  angleDiffDeg: number;
  headwindMs: number;
  crosswindMs: number;
  /** Time of flight in seconds */
  tofSeconds: number;
  /** Estimated dispersion radius around target (T), varies by weapon & shell */
  dispersionMeters: number;
  moaEstimate: number;
  /** Max reach in km for active weapon + shell */
  estimatedMaxRangeKm: number;
  /** Explicit human-readable formula equations */
  elevationEquation: string;
  azimuthEquation: string;
  mortarGrid: ReturnType<typeof formatArmaGridCoord>;
  targetGrid: ReturnType<typeof formatArmaGridCoord>;
  /** Sampled 2D ballistic arc points for map & trajectory visualization */
  arcSamples: MortarTrajectoryPoint[];
}

export function clampShellWeightKg(weight: number): number {
  if (!Number.isFinite(weight)) return 4.2;
  return Math.max(2.0, Math.min(8.0, Number(weight.toFixed(2))));
}

/**
 * Estimates maximum reach in km for the given shell weight and weapon profile.
 */
export function getEstimatedMaxRangeKm(
  shellWeightKg: number,
  weaponId: MortarWeaponId = 'm252_81mm',
  shellPreset?: ShellPresetId,
): number {
  if (shellPreset && shellPreset !== 'custom') {
    const spec = getWeaponShellSpec(weaponId, shellPreset, shellWeightKg);
    return Number((spec.maxRangeM / 1000).toFixed(2));
  }
  const spec = getWeaponShellSpec(weaponId, 'custom', shellWeightKg);
  return Number((spec.maxRangeM / 1000).toFixed(2));
}

function inferShellPresetFromWeight(weightKg: number): ShellPresetId {
  if (Math.abs(weightKg - 2.8) <= 0.15 || Math.abs(weightKg - 3.4) <= 0.08 || Math.abs(weightKg - 3.9) <= 0.08) {
    return 'flare';
  }
  if (Math.abs(weightKg - 5.6) <= 0.15 || Math.abs(weightKg - 4.9) <= 0.08 || Math.abs(weightKg - 3.6) <= 0.08) {
    return 'smoke';
  }
  if (Math.abs(weightKg - 4.2) <= 0.08 || Math.abs(weightKg - 3.1) <= 0.08) {
    return 'he';
  }
  return 'custom';
}

export function calculateUnifiedMortarSolution(
  input: MortarCalculationInput,
): MortarFiringSolution {
  const terrain = ARMA_REFORGER_MAPS[input.terrainId] || ARMA_REFORGER_MAPS.everon;
  const profile = MORTAR_WEAPON_PROFILES[input.weaponId] || MORTAR_WEAPON_PROFILES.m252_81mm;
  const shellPreset: ShellPresetId =
    input.shellPreset || inferShellPresetFromWeight(input.shellWeightKg);
  const shellSpec = getWeaponShellSpec(profile.id, shellPreset, input.shellWeightKg);
  const m = shellPreset === 'custom' ? clampShellWeightKg(input.shellWeightKg) : shellSpec.weightKg;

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

  // Forward Observer shift along firing line (Add/Drop) & perpendicular (Left/Right)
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

  // ΔH = Target Effective Elevation - Mortar Effective Elevation
  const deltaHMeters = targetEffectiveElevM - mortarEffectiveElevM;

  // Charge Ring resolution (OFF by default -> uses full weapon+shell envelope)
  const chargeRingsEnabled = Boolean(input.chargeRingsEnabled);
  let activeRing: MortarChargeRing = input.chargeRing;
  if (chargeRingsEnabled) {
    if (input.chargeAutoSelect) {
      activeRing = pickOptimalChargeRing(shellSpec, rangeMeters);
    } else if (!shellSpec.rings[activeRing]) {
      activeRing = pickOptimalChargeRing(shellSpec, rangeMeters);
    }
  } else {
    activeRing = pickOptimalChargeRing(shellSpec, rangeMeters);
  }

  const ringBounds = shellSpec.rings[activeRing] || {
    minM: shellSpec.minRangeM,
    maxM: shellSpec.maxRangeM,
  };

  const activeRingMinMeters = chargeRingsEnabled ? ringBounds.minM : shellSpec.minRangeM;
  const activeRingMaxMeters = chargeRingsEnabled ? ringBounds.maxM : shellSpec.maxRangeM;

  let rangeStatus: MortarRangeStatus = 'in_range';
  if (chargeRingsEnabled) {
    if (rangeMeters < activeRingMinMeters) {
      rangeStatus = 'below_ring_min';
    } else if (rangeMeters > shellSpec.maxRangeM) {
      rangeStatus = 'above_weapon_max';
    } else if (rangeMeters > activeRingMaxMeters) {
      rangeStatus = 'above_ring_max';
    }
  } else if (rangeMeters > shellSpec.maxRangeM) {
    rangeStatus = 'above_weapon_max';
  }

  const inRange = rangeStatus === 'in_range';

  // Weapon-specific ballistic elevation curve within [minElevDeg, maxElevDeg]
  const elevSpan = profile.maxElevDeg - profile.minElevDeg;
  const envMin = activeRingMinMeters;
  const envMax = Math.max(envMin + 1, activeRingMaxMeters);
  const clampedRangeForCurve = Math.max(envMin, Math.min(envMax, rangeMeters));
  const u = (clampedRangeForCurve - envMin) / (envMax - envMin);
  const curveExponent = profile.id === 'm252_81mm' ? 0.78 : 0.74;
  const rawBaseElev =
    rangeMeters > envMax
      ? profile.minElevDeg
      : rangeMeters < envMin
      ? profile.maxElevDeg
      : profile.maxElevDeg - elevSpan * Math.pow(u, curveExponent);
  const baseElevationDeg = Number(
    Math.max(profile.minElevDeg, Math.min(profile.maxElevDeg, rawBaseElev)).toFixed(2),
  );

  // Elevation Difference ΔH adjustment (uphill +ΔH raises elevation, downhill -ΔH lowers elevation)
  const rawDeltaHElev =
    ((Math.atan2(deltaHMeters, Math.max(rangeMeters, 150)) * 180) / Math.PI) * 0.65;
  const deltaHElevationDeg = Number(
    Math.max(-10, Math.min(10, rawDeltaHElev)).toFixed(2),
  );

  // Wind decomposition relative to firing azimuth
  const windSpeedMs = Math.max(0, Math.min(30, Number(input.windSpeedMs) || 0));
  const windDirectionDeg = (((Number(input.windDirectionDeg) || 0) % 360) + 360) % 360;
  let angleDiffDeg = windDirectionDeg - baseAzimuthDeg;
  while (angleDiffDeg > 180) angleDiffDeg -= 360;
  while (angleDiffDeg < -180) angleDiffDeg += 360;
  const angleDiffRad = (angleDiffDeg * Math.PI) / 180;

  const headwindMs = Number((windSpeedMs * Math.cos(angleDiffRad)).toFixed(2));
  const crosswindMs = Number((windSpeedMs * Math.sin(angleDiffRad)).toFixed(2));

  // Headwind modifies Elevation (°), Crosswind modifies Azimuth (°)
  const referenceMass = profile.id === 'm252_81mm' ? 4.2 : 3.1;
  const weaponWindScale = profile.id === 'm252_81mm' ? 1.0 : 1.08;
  const massDriftSensitivity = Math.pow(referenceMass / m, 0.42) * weaponWindScale;
  const windElevationDeg = Number((headwindMs * 0.16 * massDriftSensitivity).toFixed(2));
  const windAzimuthDeg = Number((crosswindMs * 0.32 * massDriftSensitivity).toFixed(2));

  const finalElevationDeg = Number(
    Math.max(
      profile.minElevDeg,
      Math.min(profile.maxElevDeg, baseElevationDeg + deltaHElevationDeg + windElevationDeg),
    ).toFixed(2),
  );
  const finalAzimuthDeg = Number(
    (((baseAzimuthDeg + windAzimuthDeg) % 360 + 360) % 360).toFixed(2),
  );

  const displayElevationDeg = Number(finalElevationDeg.toFixed(1));
  const displayAzimuthInt = ((Math.round(finalAzimuthDeg) % 360) + 360) % 360;
  const displayAzimuthDeg = String(displayAzimuthInt).padStart(3, '0');

  const elevMil = formatWeaponMils(finalElevationDeg, profile.id);
  const azMil = formatWeaponMils(finalAzimuthDeg, profile.id, { isAzimuth: true });

  // Time of Flight driven by range, arc, weapon muzzle velocity, and shell mass
  const baseSin = Math.max(0.7, Math.sin((finalElevationDeg * Math.PI) / 180));
  const velocityFactor = profile.id === 'm252_81mm' ? 68.0 : 61.5;
  const chargeSpeedFactor = chargeRingsEnabled ? 0.72 + activeRing * 0.08 : 1.0;
  const tofSeconds = Number(
    (
      (Math.min(rangeMeters, shellSpec.maxRangeM * 1.15) / (velocityFactor * chargeSpeedFactor)) *
      baseSin *
      Math.pow(m / referenceMass, 0.25)
    ).toFixed(1),
  );

  const ringDispersionBoost = chargeRingsEnabled ? activeRing * 1.4 : 3.2;
  const dispersionMeters = Number(
    (
      profile.baseDispersionMeters +
      ringDispersionBoost +
      rangeMeters * profile.dispersionSlope +
      windSpeedMs * 0.45
    ).toFixed(1),
  );
  const moaEstimate = Number((0.6 + windSpeedMs * 0.05 + (m - 2.8) * 0.07).toFixed(1));

  const formatSignedDeg = (v: number) => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}°`;
  const elevationEquation = `${baseElevationDeg.toFixed(1)}° ${formatSignedDeg(deltaHElevationDeg)} (ΔH) ${formatSignedDeg(windElevationDeg)} (Wind) = ${finalElevationDeg.toFixed(1)}°`;
  const azimuthEquation = `${String(Math.round(baseAzimuthDeg)).padStart(3, '0')}° ${formatSignedDeg(windAzimuthDeg)} (Crosswind) = ${displayAzimuthDeg}°`;

  // Generate 17 ballistic trajectory arc samples (for map elevation profile & golden arc)
  const arcSamples: MortarTrajectoryPoint[] = [];
  const apexAltM =
    Math.max(mortarEffectiveElevM, targetEffectiveElevM) +
    Math.max(120, rangeMeters * Math.tan((finalElevationDeg * Math.PI) / 180) * 0.25);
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
    weaponId: profile.id,
    sightName: profile.sightName,
    milCircle: profile.milCircle,
    milSystemLabel: profile.milCircle === 6400 ? 'NATO 6400 mils' : 'RU 6000 mils',
    chargeRingsEnabled,
    chargeRing: activeRing,
    shellPreset,
    ammoCode: shellSpec.code,
    ammoNameEn: shellSpec.nameEn,
    ammoNameAr: shellSpec.nameAr,
    isEstimatedTable: shellSpec.isEstimated,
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
    weaponMinElevDeg: profile.minElevDeg,
    weaponMaxElevDeg: profile.maxElevDeg,
    weaponMinRangeMeters: shellSpec.minRangeM,
    weaponMaxRangeMeters: shellSpec.maxRangeM,
    activeRingMinMeters,
    activeRingMaxMeters,
    rangeStatus,
    inRange,
    baseElevationDeg,
    deltaHElevationDeg,
    windElevationDeg,
    finalElevationDeg,
    displayElevationDeg,
    elevationMils: elevMil.rawMils,
    elevationMilsFormatted: elevMil.formatted,
    baseAzimuthDeg: Number(baseAzimuthDeg.toFixed(1)),
    windAzimuthDeg,
    finalAzimuthDeg,
    displayAzimuthDeg,
    azimuthMils: azMil.rawMils,
    azimuthMilsFormatted: azMil.formatted,
    angleDiffDeg: Number(angleDiffDeg.toFixed(1)),
    headwindMs,
    crosswindMs,
    tofSeconds: Math.max(1.2, tofSeconds),
    dispersionMeters,
    moaEstimate,
    estimatedMaxRangeKm: Number((shellSpec.maxRangeM / 1000).toFixed(2)),
    elevationEquation,
    azimuthEquation,
    mortarGrid: formatArmaGridCoord(mortarX, mortarY),
    targetGrid: formatArmaGridCoord(correctedTargetX, correctedTargetY),
    arcSamples,
  };
}
