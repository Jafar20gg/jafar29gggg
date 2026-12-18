import {
  ARMA_REFORGER_MAPS,
  type ArmaLandmarkPoi,
  type ArmaTerrainId,
  formatArmaGridCoord,
  sampleTerrainElevationDetailed,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';
import {
  exactAltitudeCorrectionMils,
  LOCKED_MORTAR_TRUTH,
  type LockedShellTruth,
} from '../data/mortarTruthConfig';

export { exactAltitudeCorrectionMils, LOCKED_MORTAR_TRUTH };

export type MortarWeaponId = 'm252_81mm' | '2b14_82mm';
export type MortarChargeRing = 0 | 1 | 2 | 3 | 4;
export type ShellPresetId = 'flare' | 'he' | 'smoke' | 'training' | 'custom';
export type MortarRangeStatus =
  | 'in_range'
  | 'below_ring_min'
  | 'above_ring_max'
  | 'above_weapon_max';

export interface ChargeRingRangeBound {
  minM: number;
  maxM: number;
}

export interface BallisticAnchorPoint {
  rangeM: number;
  mils: number;
  deg: number;
}

export interface WeaponShellBallisticSpec {
  id: ShellPresetId;
  code: string;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  weightKg: number;
  weightEditable?: boolean;
  weightPendingConfirm?: boolean;
  weightNoteEn?: string;
  weightNoteAr?: string;
  minRangeM: number;
  maxRangeM: number;
  isEstimated: boolean;
  rings: Record<MortarChargeRing, ChargeRingRangeBound | null>;
  ringAnchors?: Partial<Record<MortarChargeRing, BallisticAnchorPoint[]>>;
}

export interface MortarWeaponProfile {
  id: MortarWeaponId;
  labelEn: string;
  labelAr: string;
  caliberMm: number;
  sightName: string;
  milCircle: 6400 | 6000;
  milFormat: 'nato_6400' | 'ru_6000_direct';
  minElevDeg: number;
  maxElevDeg: number;
  minElevMils: number;
  maxElevMils: number;
  baseDispersionMeters: number;
  dispersionSlope: number;
  isEstimated: boolean;
  shells: Record<'he' | 'smoke' | 'flare', WeaponShellBallisticSpec> & {
    training?: WeaponShellBallisticSpec;
  };
}

function buildShellFromTruth(s: LockedShellTruth): WeaponShellBallisticSpec {
  const ringAnchors: Partial<Record<MortarChargeRing, BallisticAnchorPoint[]>> | undefined =
    s.goldenAnchors
      ? Object.fromEntries(
          Object.entries(s.goldenAnchors).map(([ringKey, pts]) => [
            Number(ringKey),
            (pts || []).map((pt) => ({ rangeM: pt.rangeM, mils: pt.mils, deg: pt.deg })),
          ]),
        )
      : undefined;

  return {
    id: s.id,
    code: s.code,
    nameEn: s.nameEn,
    nameAr: s.nameAr,
    roleEn: s.roleEn,
    roleAr: s.roleAr,
    weightKg: s.weightKg,
    ...(s.weightEditable ? { weightEditable: true } : {}),
    ...(s.weightPendingConfirm ? { weightPendingConfirm: true } : {}),
    ...(s.weightNoteEn ? { weightNoteEn: s.weightNoteEn } : {}),
    ...(s.weightNoteAr ? { weightNoteAr: s.weightNoteAr } : {}),
    minRangeM: s.minRangeM,
    maxRangeM: s.maxRangeM,
    isEstimated: false,
    rings: {
      0: s.rings[0] ? { ...s.rings[0] } : null,
      1: s.rings[1] ? { ...s.rings[1] } : null,
      2: s.rings[2] ? { ...s.rings[2] } : null,
      3: s.rings[3] ? { ...s.rings[3] } : null,
      4: s.rings[4] ? { ...s.rings[4] } : null,
    },
    ...(ringAnchors ? { ringAnchors } : {}),
  };
}

/**
 * Verified Arma Reforger in-game mortar tables derived strictly from LOCKED_MORTAR_TRUTH:
 * - US M252 81mm (M821 HE): 6400 NATO mils, min 800 mils (45.0°), max 1515 mils (85.2°)
 * - RU 2B14 Podnos 82mm (O-832DU HE): 6000 Warsaw mils, min 0748 mils (44.9°), max 1415 mils (84.9°)
 */
export const MORTAR_WEAPON_PROFILES: Record<MortarWeaponId, MortarWeaponProfile> = {
  m252_81mm: {
    id: LOCKED_MORTAR_TRUTH.m252_81mm.id,
    labelEn: LOCKED_MORTAR_TRUTH.m252_81mm.labelEn,
    labelAr: LOCKED_MORTAR_TRUTH.m252_81mm.labelAr,
    caliberMm: LOCKED_MORTAR_TRUTH.m252_81mm.caliberMm,
    sightName: LOCKED_MORTAR_TRUTH.m252_81mm.sightName,
    milCircle: LOCKED_MORTAR_TRUTH.m252_81mm.milCircle,
    milFormat: LOCKED_MORTAR_TRUTH.m252_81mm.milFormat,
    minElevDeg: LOCKED_MORTAR_TRUTH.m252_81mm.minElevDeg,
    maxElevDeg: LOCKED_MORTAR_TRUTH.m252_81mm.maxElevDeg,
    minElevMils: LOCKED_MORTAR_TRUTH.m252_81mm.minElevMils,
    maxElevMils: LOCKED_MORTAR_TRUTH.m252_81mm.maxElevMils,
    baseDispersionMeters: LOCKED_MORTAR_TRUTH.m252_81mm.baseDispersionMeters,
    dispersionSlope: LOCKED_MORTAR_TRUTH.m252_81mm.dispersionSlope,
    isEstimated: false,
    shells: {
      he: buildShellFromTruth(LOCKED_MORTAR_TRUTH.m252_81mm.shells.he),
      smoke: buildShellFromTruth(LOCKED_MORTAR_TRUTH.m252_81mm.shells.smoke),
      flare: buildShellFromTruth(LOCKED_MORTAR_TRUTH.m252_81mm.shells.flare),
      training: LOCKED_MORTAR_TRUTH.m252_81mm.shells.training
        ? buildShellFromTruth(LOCKED_MORTAR_TRUTH.m252_81mm.shells.training)
        : undefined,
    },
  },
  '2b14_82mm': {
    id: LOCKED_MORTAR_TRUTH['2b14_82mm'].id,
    labelEn: LOCKED_MORTAR_TRUTH['2b14_82mm'].labelEn,
    labelAr: LOCKED_MORTAR_TRUTH['2b14_82mm'].labelAr,
    caliberMm: LOCKED_MORTAR_TRUTH['2b14_82mm'].caliberMm,
    sightName: LOCKED_MORTAR_TRUTH['2b14_82mm'].sightName,
    milCircle: LOCKED_MORTAR_TRUTH['2b14_82mm'].milCircle,
    milFormat: LOCKED_MORTAR_TRUTH['2b14_82mm'].milFormat,
    minElevDeg: LOCKED_MORTAR_TRUTH['2b14_82mm'].minElevDeg,
    maxElevDeg: LOCKED_MORTAR_TRUTH['2b14_82mm'].maxElevDeg,
    minElevMils: LOCKED_MORTAR_TRUTH['2b14_82mm'].minElevMils,
    maxElevMils: LOCKED_MORTAR_TRUTH['2b14_82mm'].maxElevMils,
    baseDispersionMeters: LOCKED_MORTAR_TRUTH['2b14_82mm'].baseDispersionMeters,
    dispersionSlope: LOCKED_MORTAR_TRUTH['2b14_82mm'].dispersionSlope,
    isEstimated: false,
    shells: {
      he: buildShellFromTruth(LOCKED_MORTAR_TRUTH['2b14_82mm'].shells.he),
      smoke: buildShellFromTruth(LOCKED_MORTAR_TRUTH['2b14_82mm'].shells.smoke),
      flare: buildShellFromTruth(LOCKED_MORTAR_TRUTH['2b14_82mm'].shells.flare),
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
  weightEditable?: boolean;
  weightPendingConfirm?: boolean;
  weightNoteEn?: string;
  weightNoteAr?: string;
}

export const SHELL_PRESETS: ShellPresetConfig[] = [
  {
    id: 'flare',
    nameEn: 'Flare / Illum',
    nameAr: 'قذيفة إنارة (Illum)',
    roleEn: 'Illumination',
    roleAr: 'إنارة',
    weightKg: 4.0,
  },
  {
    id: 'he',
    nameEn: 'Standard HE',
    nameAr: 'شديدة الانفجار (HE)',
    roleEn: 'High Explosive',
    roleAr: 'شديدة الانفجار',
    weightKg: 4.5,
    weightEditable: true,
    weightPendingConfirm: true,
  },
  {
    id: 'smoke',
    nameEn: 'Smoke / Obscurant',
    nameAr: 'قذيفة دخانية (Smoke)',
    roleEn: 'Obscurant',
    roleAr: 'دخان',
    weightKg: 4.85,
  },
  {
    id: 'training',
    nameEn: 'Training (M879)',
    nameAr: 'تدريبية (M879)',
    roleEn: 'Practice Round',
    roleAr: 'تدريب',
    weightKg: 4.26,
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

/**
 * Formats weapon mils matching in-game sights:
 * - US M252 (6400 mils): e.g., "1379 mils", "800 mils", azimuth "0045 mils"
 * - RU 2B14 (6000 mils): 4-digit sight format, e.g., "0825 mils", "0748 mils"
 */
export function formatWeaponMils(
  degrees: number,
  weaponId: MortarWeaponId,
  options?: { isAzimuth?: boolean; explicitRawMils?: number },
): { rawMils: number; formatted: string } {
  const profile = MORTAR_WEAPON_PROFILES[weaponId] || MORTAR_WEAPON_PROFILES.m252_81mm;
  const normalizedDeg = options?.isAzimuth ? ((degrees % 360) + 360) % 360 : degrees;
  const computedMils =
    options?.explicitRawMils !== undefined && Number.isFinite(options.explicitRawMils)
      ? Math.round(options.explicitRawMils)
      : Math.round((normalizedDeg * profile.milCircle) / 360);

  if (profile.milFormat === 'ru_6000_direct') {
    const wrapped = options?.isAzimuth
      ? ((computedMils % 6000) + 6000) % 6000
      : Math.max(0, computedMils);
    return {
      rawMils: wrapped,
      formatted: `${String(wrapped).padStart(4, '0')} mils`,
    };
  }

  const wrapped = options?.isAzimuth
    ? ((computedMils % 6400) + 6400) % 6400
    : Math.max(0, computedMils);
  return {
    rawMils: wrapped,
    formatted: `${options?.isAzimuth ? String(wrapped).padStart(4, '0') : wrapped} mils`,
  };
}

export function formatWeightKg(weightKg: number): string {
  const safe = Number.isFinite(weightKg) ? weightKg : 4.5;
  const rounded = Math.round(safe * 100) / 100;
  return Math.round(rounded * 100) % 10 === 0 ? rounded.toFixed(1) : rounded.toFixed(2);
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
      nameEn: `Custom (${formatWeightKg(m)}kg)`,
      nameAr: `مخصصة (${formatWeightKg(m)}kg)`,
      roleEn: 'Custom Shell Mass',
      roleAr: 'وزن مخصص للمودات',
      weightKg: m,
      weightEditable: true,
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
  const toPresetConfig = (spec: WeaponShellBallisticSpec): ShellPresetConfig => ({
    id: spec.id,
    nameEn: spec.nameEn,
    nameAr: spec.nameAr,
    roleEn: spec.roleEn,
    roleAr: spec.roleAr,
    weightKg: spec.weightKg,
    weightEditable: spec.weightEditable,
    weightPendingConfirm: spec.weightPendingConfirm,
    weightNoteEn: spec.weightNoteEn,
    weightNoteAr: spec.weightNoteAr,
  });

  const presets: ShellPresetConfig[] = [
    toPresetConfig(profile.shells.flare),
    toPresetConfig(profile.shells.he),
    toPresetConfig(profile.shells.smoke),
  ];

  if (profile.shells.training) {
    presets.push(toPresetConfig(profile.shells.training));
  }

  presets.push(SHELL_PRESETS[SHELL_PRESETS.length - 1]);
  return presets;
}

export interface MortarWeaponTuning {
  /** Personal horizontal range scaling percentage (-20..+20). 0 = standard verified table. */
  rangeScalePct: number;
  /** Personal quadrant elevation offset in mils (-60..+60). 0 = standard verified table. */
  elevationOffsetMils: number;
  /** Optional minimum elevation lock in degrees (0 = weapon tube default, else 45..80°). */
  minElevationLockDeg?: number;
}

export const DEFAULT_WEAPON_TUNING: MortarWeaponTuning = {
  rangeScalePct: 0,
  elevationOffsetMils: 0,
  minElevationLockDeg: 0,
};

const WEAPON_TUNINGS_STORAGE_KEY = 'atlas_arma_weapon_tunings_v1';

export function normalizeWeaponTuning(
  raw?: Partial<MortarWeaponTuning> | null,
): MortarWeaponTuning {
  const rangePct = Number(raw?.rangeScalePct ?? 0);
  const elevMils = Number(raw?.elevationOffsetMils ?? 0);
  const lockDeg = Number(raw?.minElevationLockDeg ?? 0);
  return {
    rangeScalePct: Number.isFinite(rangePct)
      ? Math.max(-20, Math.min(20, Math.round(rangePct * 2) / 2))
      : 0,
    elevationOffsetMils: Number.isFinite(elevMils)
      ? Math.max(-60, Math.min(60, Math.round(elevMils)))
      : 0,
    minElevationLockDeg:
      Number.isFinite(lockDeg) && lockDeg > 0
        ? Math.max(45, Math.min(80, Math.round(lockDeg * 10) / 10))
        : 0,
  };
}

export function loadStoredWeaponTunings(): Record<MortarWeaponId, MortarWeaponTuning> {
  const fallback: Record<MortarWeaponId, MortarWeaponTuning> = {
    m252_81mm: { ...DEFAULT_WEAPON_TUNING },
    '2b14_82mm': { ...DEFAULT_WEAPON_TUNING },
  };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(WEAPON_TUNINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Record<MortarWeaponId, Partial<MortarWeaponTuning>>>;
    return {
      m252_81mm: normalizeWeaponTuning(parsed.m252_81mm),
      '2b14_82mm': normalizeWeaponTuning(parsed['2b14_82mm']),
    };
  } catch {
    return fallback;
  }
}

export function saveStoredWeaponTunings(
  tunings: Record<MortarWeaponId, MortarWeaponTuning>,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      WEAPON_TUNINGS_STORAGE_KEY,
      JSON.stringify({
        m252_81mm: normalizeWeaponTuning(tunings.m252_81mm),
        '2b14_82mm': normalizeWeaponTuning(tunings['2b14_82mm']),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Applies personal calibration (rangeScalePct) cleanly to a shell spec
 * without mutating verified default profiles.
 */
export function applyTuningToShellSpec(
  spec: WeaponShellBallisticSpec,
  tuning?: Partial<MortarWeaponTuning> | null,
): WeaponShellBallisticSpec {
  const clean = normalizeWeaponTuning(tuning);
  const k = 1 + clean.rangeScalePct / 100;
  if (Math.abs(k - 1) < 1e-6) return spec;

  const scaleBound = (b: ChargeRingRangeBound | null): ChargeRingRangeBound | null =>
    b
      ? {
          minM: Math.max(25, Math.round(b.minM * k)),
          maxM: Math.max(50, Math.round(b.maxM * k)),
        }
      : null;

  const scaledAnchors: Partial<Record<MortarChargeRing, BallisticAnchorPoint[]>> = {};
  if (spec.ringAnchors) {
    for (const r of UNIFIED_CHARGE_RINGS) {
      const pts = spec.ringAnchors[r];
      if (pts && pts.length > 0) {
        scaledAnchors[r] = pts.map((pt) => ({
          ...pt,
          rangeM: pt.rangeM * k,
        }));
      }
    }
  }

  return {
    ...spec,
    minRangeM: Math.max(25, Math.round(spec.minRangeM * k)),
    maxRangeM: Math.max(50, Math.round(spec.maxRangeM * k)),
    rings: {
      0: scaleBound(spec.rings[0]),
      1: scaleBound(spec.rings[1]),
      2: scaleBound(spec.rings[2]),
      3: scaleBound(spec.rings[3]),
      4: scaleBound(spec.rings[4]),
    },
    ringAnchors: Object.keys(scaledAnchors).length > 0 ? scaledAnchors : spec.ringAnchors,
  };
}

export function pickOptimalChargeRing(
  spec: WeaponShellBallisticSpec,
  rangeMeters: number,
  previousRing?: MortarChargeRing,
): MortarChargeRing {
  // Keep active ring sticky as long as the target remains inside [minM..maxM]; switch ONLY when exiting range
  if (previousRing !== undefined && spec.rings[previousRing] !== null) {
    const prevBounds = spec.rings[previousRing]!;
    if (rangeMeters >= prevBounds.minM && rangeMeters <= prevBounds.maxM) {
      return previousRing;
    }
  }

  const validRings = UNIFIED_CHARGE_RINGS.filter((r) => spec.rings[r] !== null);
  let naturalRing: MortarChargeRing = validRings[validRings.length - 1] ?? 4;
  for (const ring of validRings) {
    const bounds = spec.rings[ring];
    if (bounds && rangeMeters <= bounds.maxM) {
      naturalRing = ring;
      break;
    }
  }

  return naturalRing;
}

/**
 * Evaluates exact monotonic/linear anchor-point interpolation for a given weapon,
 * shell, charge ring, and horizontal range.
 */
export function interpolateRingBallisticElevation(
  profile: MortarWeaponProfile,
  shellSpec: WeaponShellBallisticSpec,
  ring: MortarChargeRing,
  rangeMeters: number,
): { deg: number; mils: number } {
  const bounds = shellSpec.rings[ring] || {
    minM: shellSpec.minRangeM,
    maxM: shellSpec.maxRangeM,
  };
  const minM = bounds.minM;
  const maxM = Math.max(minM + 1, bounds.maxM);
  const clampedR = Math.max(minM, Math.min(maxM, rangeMeters));

  if (rangeMeters >= maxM) {
    return { deg: profile.minElevDeg, mils: profile.minElevMils };
  }
  if (rangeMeters <= minM) {
    return { deg: profile.maxElevDeg, mils: profile.maxElevMils };
  }

  const anchors = shellSpec.ringAnchors?.[ring];

  const evalBallisticSin2Theta = (
    rStart: number,
    degStart: number,
    rEnd: number,
    degEnd: number,
    r: number,
  ): { deg: number; mils: number } => {
    const t = Math.max(0, Math.min(1, (r - rStart) / Math.max(1, rEnd - rStart)));
    const sStart = Math.sin((2 * degStart * Math.PI) / 180);
    const sEnd = Math.sin((2 * degEnd * Math.PI) / 180);
    const s = Math.max(0, Math.min(1, sStart + t * (sEnd - sStart)));
    // High-angle branch (> 45 deg): theta = 90 - 0.5 * asin(s)
    const rawDeg = 90 - (0.5 * Math.asin(s) * 180) / Math.PI;
    const deg = Math.max(
      Math.min(degStart, degEnd),
      Math.min(Math.max(degStart, degEnd), rawDeg),
    );
    const mils = (deg * profile.milCircle) / 360;
    return { deg, mils };
  };

  if (!anchors || anchors.length === 0) {
    return evalBallisticSin2Theta(minM, profile.maxElevDeg, maxM, profile.minElevDeg, clampedR);
  }

  const sorted = [...anchors].sort((a, b) => a.rangeM - b.rangeM);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  if (clampedR <= first.rangeM) {
    if (Math.abs(clampedR - first.rangeM) < 1e-6) {
      return { deg: first.deg, mils: first.mils };
    }
    return evalBallisticSin2Theta(minM, profile.maxElevDeg, first.rangeM, first.deg, clampedR);
  }

  if (clampedR >= last.rangeM) {
    if (Math.abs(clampedR - last.rangeM) < 1e-6) {
      return { deg: last.deg, mils: last.mils };
    }
    return evalBallisticSin2Theta(last.rangeM, last.deg, maxM, profile.minElevDeg, clampedR);
  }

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (clampedR >= a.rangeM && clampedR <= b.rangeM) {
      const t = (clampedR - a.rangeM) / Math.max(1e-6, b.rangeM - a.rangeM);
      return {
        deg: a.deg + t * (b.deg - a.deg),
        mils: a.mils + t * (b.mils - a.mils),
      };
    }
  }

  return { deg: last.deg, mils: last.mils };
}

export interface MortarCalculationInput {
  terrainId: ArmaTerrainId;
  weaponId: MortarWeaponId;
  chargeRing: MortarChargeRing;
  /** Optional Charge Rings (0-4) toggle. OFF (false) by default. */
  chargeRingsEnabled?: boolean;
  /** When chargeRingsEnabled is true, automatically choose the matching ring */
  chargeAutoSelect?: boolean;
  /** Previous active charge ring for hysteresis during smooth dragging */
  previousChargeRing?: MortarChargeRing;
  shellPreset?: ShellPresetId;
  shellWeightKg: number;
  mortarX: number;
  mortarY: number;
  targetX: number;
  targetY: number;
  /** Manual override ASL elevation (null = auto-sample IDW terrain heightmap) */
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
  /** Optional POI elevation reference anchors for IDW sampling */
  referencePois?: ArmaLandmarkPoi[];
  /** Optional personal weapon calibration (Range %, Elevation offset mils, Min elevation lock °) */
  tuning?: Partial<MortarWeaponTuning>;
}

export interface MortarTrajectoryPoint {
  distanceM: number;
  altitudeM: number;
  groundM: number;
  clearanceM: number;
  x: number;
  y: number;
}

export interface SightBracketStep {
  offsetM: -100 | 0 | 100;
  rangeM: number;
  inRange: boolean;
  elevationDeg: number;
  elevationMils: number;
  elevationMilsFormatted: string;
}

export interface TerrainClearanceReport {
  blocked: boolean;
  sampleCount: 20;
  minClearanceM: number;
  maxTerrainM: number;
  obstacleDistM: number | null;
  obstacleX: number | null;
  obstacleY: number | null;
  obstacleGroundM: number | null;
  obstacleArcM: number | null;
  recommendedRing: MortarChargeRing | null;
  recommendedElevDeg: number | null;
  recommendedElevMilsFormatted: string | null;
}

export interface AutoCalculationStatusSummary {
  mapWorldSizeM: number;
  distanceAuto: boolean;
  azimuthAuto: boolean;
  elevationSource: 'idw' | 'manual_override';
  mortarElevMethod: 'idw' | 'sea' | 'baseline' | 'manual_override';
  targetElevMethod: 'idw' | 'sea' | 'baseline' | 'manual_override';
  mortarElevIsEstimated: boolean;
  targetElevIsEstimated: boolean;
  terrainClearanceStatus: 'clear' | 'blocked';
  windMode: 'zero_default' | 'active';
  chargeMode: 'auto_optimal' | 'manual_ring';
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
  /** Active Charge Ring bounds */
  activeRingMinMeters: number;
  activeRingMaxMeters: number;
  rangeStatus: MortarRangeStatus;
  inRange: boolean;
  /** Degrees within active weapon bounds */
  baseElevationDeg: number;
  deltaHElevationDeg: number;
  windElevationDeg: number;
  windRangeAdjustM: number;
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
  /** Sampled 2D ballistic arc + 20-point terrain clearance profile */
  arcSamples: MortarTrajectoryPoint[];
  /** ±100m sight distance ladder matching in-game mortar sight */
  sightBracket: SightBracketStep[];
  /** Automatic 20-point flight arc terrain clearance report */
  terrainClearance: TerrainClearanceReport;
  /** Base ΔH elevation change in mils & reachability flag (via exactAltitudeCorrectionMils) */
  deltaHCorrectionMils: number;
  deltaHReachable: boolean;
  /** Ballistic summit peak altitude above sea level (m) & angle of impact (°) */
  peakAltM: number;
  impactAngleDeg: number;
  /** Local elevation sensitivity per 100m altitude step (mils) */
  dElevPer100m: number | null;
  /** Personal calibration snapshot applied to this firing solution */
  tuningApplied: MortarWeaponTuning;
  elevationOffsetDeg: number;
  minElevationLockActive: boolean;
  /** Auto-calculation status metadata for UI telemetry summary */
  autoStatus: AutoCalculationStatusSummary;
}

export function clampShellWeightKg(weight: number): number {
  if (!Number.isFinite(weight)) return 4.5;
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
  if (
    Math.abs(weightKg - 4.0) <= 0.05 ||
    Math.abs(weightKg - 3.51) <= 0.05 ||
    Math.abs(weightKg - 2.8) <= 0.12
  ) {
    return 'flare';
  }
  if (
    Math.abs(weightKg - 4.85) <= 0.05 ||
    Math.abs(weightKg - 3.6) <= 0.05 ||
    Math.abs(weightKg - 5.6) <= 0.12
  ) {
    return 'smoke';
  }
  if (Math.abs(weightKg - 4.26) <= 0.05) {
    return 'training';
  }
  if (Math.abs(weightKg - 4.5) <= 0.08 || Math.abs(weightKg - 3.1) <= 0.08) {
    return 'he';
  }
  return 'custom';
}

function evaluateTrajectoryClearance(
  terrainId: ArmaTerrainId,
  mortarX: number,
  mortarY: number,
  dx: number,
  dy: number,
  rangeMeters: number,
  mortarEffectiveElevM: number,
  targetEffectiveElevM: number,
  deltaHMeters: number,
  elevationDeg: number,
  referencePois?: ArmaLandmarkPoi[],
): {
  arcSamples: MortarTrajectoryPoint[];
  blocked: boolean;
  minClearanceM: number;
  maxTerrainM: number;
  obstacleDistM: number | null;
  obstacleX: number | null;
  obstacleY: number | null;
  obstacleGroundM: number | null;
  obstacleArcM: number | null;
} {
  const elevRad = (Math.max(40, Math.min(86, elevationDeg)) * Math.PI) / 180;
  // Parabolic arc matching launch tangent tan(θ) above chord
  const arcLiftPeak = Math.max(
    18,
    (rangeMeters * Math.tan(elevRad) - deltaHMeters) * 0.25,
  );

  const interiorPoints = 20;
  const totalSteps = interiorPoints + 1; // indices 0..21 => 20 interior clearance points (1..20)
  const arcSamples: MortarTrajectoryPoint[] = [];

  let minClearanceM = Infinity;
  let maxTerrainM = Math.max(mortarEffectiveElevM, targetEffectiveElevM);
  let worstIdx = -1;

  for (let i = 0; i <= totalSteps; i += 1) {
    const t = i / totalSteps;
    const x = mortarX + dx * t;
    const y = mortarY + dy * t;
    const groundM =
      i === 0
        ? mortarEffectiveElevM
        : i === totalSteps
        ? targetEffectiveElevM
        : sampleTerrainElevationM(terrainId, x, y, referencePois);
    const groundLinear = mortarEffectiveElevM + deltaHMeters * t;
    const arcLift = 4 * t * (1 - t) * arcLiftPeak;
    const altitudeM = Math.round(groundLinear + arcLift);
    const clearanceM = altitudeM - groundM;

    if (groundM > maxTerrainM) {
      maxTerrainM = groundM;
    }

    if (i >= 1 && i <= interiorPoints) {
      if (clearanceM < minClearanceM) {
        minClearanceM = clearanceM;
        worstIdx = i;
      }
    }

    arcSamples.push({
      distanceM: Math.round(rangeMeters * t),
      altitudeM,
      groundM,
      clearanceM,
      x,
      y,
    });
  }

  const safeMinClearance = Number.isFinite(minClearanceM) ? Math.round(minClearanceM) : 0;
  const blocked = safeMinClearance < 0;
  const worstPt = worstIdx >= 0 ? arcSamples[worstIdx] : null;

  return {
    arcSamples,
    blocked,
    minClearanceM: safeMinClearance,
    maxTerrainM,
    obstacleDistM: blocked && worstPt ? worstPt.distanceM : null,
    obstacleX: blocked && worstPt ? Math.round(worstPt.x) : null,
    obstacleY: blocked && worstPt ? Math.round(worstPt.y) : null,
    obstacleGroundM: blocked && worstPt ? worstPt.groundM : null,
    obstacleArcM: blocked && worstPt ? worstPt.altitudeM : null,
  };
}

export function calculateUnifiedMortarSolution(
  input: MortarCalculationInput,
): MortarFiringSolution {
  const terrain = ARMA_REFORGER_MAPS[input.terrainId] || ARMA_REFORGER_MAPS.everon;
  const profile = MORTAR_WEAPON_PROFILES[input.weaponId] || MORTAR_WEAPON_PROFILES.m252_81mm;
  const appliedTuning = normalizeWeaponTuning(input.tuning);
  const shellPreset: ShellPresetId =
    input.shellPreset || inferShellPresetFromWeight(input.shellWeightKg);
  const rawShellSpec = getWeaponShellSpec(profile.id, shellPreset, input.shellWeightKg);
  const shellSpec = applyTuningToShellSpec(rawShellSpec, appliedTuning);
  const hasManualWeightInput =
    Number.isFinite(input.shellWeightKg) && input.shellWeightKg > 0;
  const m =
    shellPreset === 'custom' || (shellSpec.weightEditable && hasManualWeightInput)
      ? clampShellWeightKg(input.shellWeightKg)
      : shellSpec.weightKg;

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

  // IDW Terrain elevation ASL (or manual override) + optional building height
  const sampledMortar = sampleTerrainElevationDetailed(
    terrain.id,
    mortarX,
    mortarY,
    input.referencePois,
  );
  const sampledTarget = sampleTerrainElevationDetailed(
    terrain.id,
    correctedTargetX,
    correctedTargetY,
    input.referencePois,
  );

  const hasMortarOverride =
    input.mortarElevationOverrideM !== null &&
    input.mortarElevationOverrideM !== undefined &&
    Number.isFinite(input.mortarElevationOverrideM);
  const hasTargetOverride =
    input.targetElevationOverrideM !== null &&
    input.targetElevationOverrideM !== undefined &&
    Number.isFinite(input.targetElevationOverrideM);

  const mortarGroundElevM = hasMortarOverride
    ? Math.round(input.mortarElevationOverrideM as number)
    : sampledMortar.elevM;

  const targetGroundElevM = hasTargetOverride
    ? Math.round(input.targetElevationOverrideM as number)
    : sampledTarget.elevM;

  const mortarBldM = Math.max(0, Number(input.mortarBuildingHeightM) || 0);
  const targetBldM = Math.max(0, Number(input.targetBuildingHeightM) || 0);

  const mortarEffectiveElevM = mortarGroundElevM + mortarBldM;
  const targetEffectiveElevM = targetGroundElevM + targetBldM;

  // ΔH = Target Effective Elevation - Mortar Effective Elevation
  const deltaHMeters = targetEffectiveElevM - mortarEffectiveElevM;

  // Charge Ring resolution (OFF by default -> Auto-selects optimal verified ring with hysteresis)
  const chargeRingsEnabled = Boolean(input.chargeRingsEnabled);
  const isAutoChargeMode = !chargeRingsEnabled || Boolean(input.chargeAutoSelect);
  let activeRing: MortarChargeRing = input.chargeRing;
  if (isAutoChargeMode || !shellSpec.rings[activeRing]) {
    activeRing = pickOptimalChargeRing(shellSpec, rangeMeters, input.previousChargeRing);
    // In Auto mode, if uphill ΔH puts the target beyond the selected ring's exact vacuum envelope, step up to a ring that reaches
    const initialBounds = shellSpec.rings[activeRing];
    if (
      initialBounds &&
      deltaHMeters > 0 &&
      rangeMeters <= initialBounds.maxM &&
      exactAltitudeCorrectionMils(rangeMeters, deltaHMeters, initialBounds.maxM, profile.milCircle) === null
    ) {
      for (const candidateRing of UNIFIED_CHARGE_RINGS) {
        if (candidateRing <= activeRing) continue;
        const candBounds = shellSpec.rings[candidateRing];
        if (!candBounds || rangeMeters < candBounds.minM || rangeMeters > candBounds.maxM) continue;
        if (exactAltitudeCorrectionMils(rangeMeters, deltaHMeters, candBounds.maxM, profile.milCircle) !== null) {
          activeRing = candidateRing;
          break;
        }
      }
    }
  }

  const ringBounds = shellSpec.rings[activeRing] || {
    minM: shellSpec.minRangeM,
    maxM: shellSpec.maxRangeM,
  };

  const activeRingMinMeters = ringBounds.minM;
  const activeRingMaxMeters = ringBounds.maxM;

  let rangeStatus: MortarRangeStatus = 'in_range';
  if (chargeRingsEnabled) {
    if (rangeMeters < activeRingMinMeters) {
      rangeStatus = 'below_ring_min';
    } else if (rangeMeters > shellSpec.maxRangeM) {
      rangeStatus = 'above_weapon_max';
    } else if (rangeMeters > activeRingMaxMeters) {
      rangeStatus = 'above_ring_max';
    }
  } else {
    if (rangeMeters > shellSpec.maxRangeM) {
      rangeStatus = 'above_weapon_max';
    } else if (rangeMeters < activeRingMinMeters) {
      rangeStatus = 'below_ring_min';
    }
  }

  // Wind decomposition relative to firing azimuth (0 m/s default)
  const windSpeedMs = Math.max(0, Math.min(30, Number(input.windSpeedMs) || 0));
  const windDirectionDeg = (((Number(input.windDirectionDeg) || 0) % 360) + 360) % 360;
  let angleDiffDeg = windDirectionDeg - baseAzimuthDeg;
  while (angleDiffDeg > 180) angleDiffDeg -= 360;
  while (angleDiffDeg < -180) angleDiffDeg += 360;
  const angleDiffRad = (angleDiffDeg * Math.PI) / 180;

  const headwindMs = Number((windSpeedMs * Math.cos(angleDiffRad)).toFixed(2));
  const crosswindMs = Number((windSpeedMs * Math.sin(angleDiffRad)).toFixed(2));

  const referenceMass = profile.id === 'm252_81mm' ? 4.5 : 3.1;
  const weaponWindScale = profile.id === 'm252_81mm' ? 1.0 : 1.08;
  const massDriftSensitivity = Math.pow(referenceMass / m, 0.42) * weaponWindScale;

  const effectiveMinElevDeg =
    appliedTuning.minElevationLockDeg && appliedTuning.minElevationLockDeg > 0
      ? Math.max(profile.minElevDeg, Math.min(profile.maxElevDeg - 0.5, appliedTuning.minElevationLockDeg))
      : profile.minElevDeg;
  const elevationOffsetMils = appliedTuning.elevationOffsetMils;
  const elevationOffsetDeg = Number(
    ((elevationOffsetMils * 360) / profile.milCircle).toFixed(2),
  );

  // Compute elevation + exactAltitudeCorrectionMils (ΔH) + wind + tuning for any range on any ring
  const computeRingSolutionAtRange = (ring: MortarChargeRing, rMeters: number) => {
    const ringSpec = shellSpec.rings[ring] || {
      minM: shellSpec.minRangeM,
      maxM: shellSpec.maxRangeM,
    };
    const baseEval = interpolateRingBallisticElevation(profile, shellSpec, ring, rMeters);
    const baseDeg = Number(
      Math.max(profile.minElevDeg, Math.min(profile.maxElevDeg, baseEval.deg)).toFixed(2),
    );

    // Exact high-angle vacuum ΔH correction (from Jafar20gg/arma-reforger00)
    let deltaHReachable = true;
    let exactDeltaHMils = 0;
    if (deltaHMeters !== 0 && rMeters > 0) {
      const exactMils = exactAltitudeCorrectionMils(
        rMeters,
        deltaHMeters,
        ringSpec.maxM,
        profile.milCircle,
      );
      if (exactMils !== null) {
        exactDeltaHMils = exactMils;
      } else {
        // Beyond vacuum ring envelope for this uphill ΔH or beyond maxM
        if (rMeters <= ringSpec.maxM && deltaHMeters > 0) {
          deltaHReachable = false;
        }
        const safeR = Math.min(rMeters, Math.max(10, ringSpec.maxM * 0.995));
        const clampedAlt = Math.max(
          -ringSpec.maxM * 0.35,
          Math.min(
            (ringSpec.maxM * ringSpec.maxM - safeR * safeR) / (2 * Math.max(1, ringSpec.maxM)) - 0.5,
            deltaHMeters,
          ),
        );
        exactDeltaHMils =
          exactAltitudeCorrectionMils(safeR, clampedAlt, ringSpec.maxM, profile.milCircle) ?? 0;
      }
    }

    const deltaHCorrectionMils = Math.round(exactDeltaHMils);
    const rawDeltaHElevDeg = (exactDeltaHMils * 360) / profile.milCircle;
    const deltaHElevDeg = Number(Math.max(-18, Math.min(18, rawDeltaHElevDeg)).toFixed(2));

    // Estimate dElev/100m locally from exactAltitudeCorrectionMils for telemetry
    const dElevSample =
      rMeters > 0 && rMeters < ringSpec.maxM
        ? exactAltitudeCorrectionMils(rMeters, 100, ringSpec.maxM, profile.milCircle)
        : null;
    const dElevPer100m =
      dElevSample !== null ? Number(Math.abs(dElevSample).toFixed(1)) : null;

    // Estimate baseline TOF from ring max velocity v0 = sqrt(R_max * g)
    const v0Ring = Math.sqrt(Math.max(200, ringSpec.maxM) * 9.81);
    const baseSin = Math.max(0.65, Math.sin((baseDeg * Math.PI) / 180));
    const baseTof =
      ((2 * v0Ring * baseSin) / 9.81) * Math.pow(m / referenceMass, 0.18);

    // Headwind modifies effective firing distance and elevation
    const windRangeAdjM =
      windSpeedMs > 0
        ? Number((headwindMs * baseTof * 0.18 * massDriftSensitivity).toFixed(1))
        : 0;
    const windAdjustedEval =
      windRangeAdjM !== 0
        ? interpolateRingBallisticElevation(profile, shellSpec, ring, rMeters + windRangeAdjM)
        : baseEval;
    const windElevDeg =
      windSpeedMs > 0
        ? Number(
            (
              windAdjustedEval.deg -
              baseEval.deg +
              headwindMs * 0.14 * massDriftSensitivity
            ).toFixed(2),
          )
        : 0;

    const uncappedDeg = baseDeg + deltaHElevDeg + windElevDeg + elevationOffsetDeg;
    const lockedBelowUserMin =
      appliedTuning.minElevationLockDeg !== undefined &&
      appliedTuning.minElevationLockDeg > 0 &&
      uncappedDeg < effectiveMinElevDeg - 0.05;

    const finalDeg = Number(
      Math.max(effectiveMinElevDeg, Math.min(profile.maxElevDeg, uncappedDeg)).toFixed(2),
    );

    const isExactPureAnchor =
      Math.abs(deltaHElevDeg) < 1e-6 &&
      Math.abs(windElevDeg) < 1e-6 &&
      elevationOffsetMils === 0 &&
      !lockedBelowUserMin &&
      rMeters >= ringSpec.minM &&
      rMeters <= ringSpec.maxM;
    const exactRawMils = isExactPureAnchor
      ? Math.round(baseEval.mils)
      : Math.round((finalDeg * profile.milCircle) / 360);

    const finalSin = Math.max(0.65, Math.sin((finalDeg * Math.PI) / 180));
    const finalCos = Math.max(0.05, Math.cos((finalDeg * Math.PI) / 180));
    const tofDeltaDeltaH = -deltaHMeters / Math.max(30, v0Ring * finalSin);
    const tof = Number(
      Math.max(
        1.2,
        ((2 * v0Ring * finalSin) / 9.81) * Math.pow(m / referenceMass, 0.18) + tofDeltaDeltaH,
      ).toFixed(1),
    );

    // Summit peak altitude (m ASL) & terminal impact angle (°) matching ballistic physics
    const peakAltM = Math.round(
      mortarEffectiveElevM + (v0Ring * finalSin * (v0Ring * finalSin)) / (2 * 9.81),
    );
    const vyImpact = Math.sqrt(
      Math.max(10, v0Ring * finalSin * (v0Ring * finalSin) - 2 * 9.81 * deltaHMeters),
    );
    const impactAngleDeg = Number(
      ((Math.atan2(vyImpact, v0Ring * finalCos) * 180) / Math.PI).toFixed(1),
    );

    return {
      baseDeg,
      deltaHElevDeg,
      deltaHCorrectionMils,
      deltaHReachable,
      dElevPer100m,
      windElevDeg,
      windRangeAdjM,
      finalDeg,
      exactRawMils,
      lockedBelowUserMin,
      tof,
      peakAltM,
      impactAngleDeg,
    };
  };

  let activeComputed = computeRingSolutionAtRange(activeRing, rangeMeters);

  // 20-Point Flight Arc Terrain Clearance Check
  let clearance = evaluateTrajectoryClearance(
    terrain.id,
    mortarX,
    mortarY,
    mapDx,
    mapDy,
    rangeMeters,
    mortarEffectiveElevM,
    targetEffectiveElevM,
    deltaHMeters,
    activeComputed.finalDeg,
    input.referencePois,
  );

  // Search higher-angle rings (larger ring number that keeps target in range) if blocked
  let recommendedRing: MortarChargeRing | null = null;
  let recommendedElevDeg: number | null = null;
  let recommendedElevMilsFormatted: string | null = null;

  if (clearance.blocked) {
    for (const candidateRing of UNIFIED_CHARGE_RINGS) {
      if (candidateRing <= activeRing) continue;
      const b = shellSpec.rings[candidateRing];
      if (!b || rangeMeters < b.minM || rangeMeters > b.maxM) continue;
      const candSol = computeRingSolutionAtRange(candidateRing, rangeMeters);
      if (candSol.finalDeg <= activeComputed.finalDeg + 1.0) continue;
      const candClear = evaluateTrajectoryClearance(
        terrain.id,
        mortarX,
        mortarY,
        mapDx,
        mapDy,
        rangeMeters,
        mortarEffectiveElevM,
        targetEffectiveElevM,
        deltaHMeters,
        candSol.finalDeg,
        input.referencePois,
      );
      if (!candClear.blocked || candClear.minClearanceM > clearance.minClearanceM + 10) {
        recommendedRing = candidateRing;
        recommendedElevDeg = Number(candSol.finalDeg.toFixed(1));
        recommendedElevMilsFormatted = formatWeaponMils(candSol.finalDeg, profile.id, {
          explicitRawMils: candSol.exactRawMils,
        }).formatted;

        // When Auto Ring is active and a genuine ridge crest collides (>5m obstruction), climb to a higher-angle ring
        if (
          isAutoChargeMode &&
          clearance.minClearanceM < -5 &&
          !candClear.blocked &&
          candClear.minClearanceM > 15
        ) {
          activeRing = candidateRing;
          activeComputed = candSol;
          clearance = candClear;
          recommendedRing = null;
          recommendedElevDeg = null;
          recommendedElevMilsFormatted = null;
        }
        break;
      }
    }
  }

  const finalRingBounds = shellSpec.rings[activeRing] || {
    minM: shellSpec.minRangeM,
    maxM: shellSpec.maxRangeM,
  };

  const windAzimuthDeg =
    windSpeedMs > 0
      ? Number((crosswindMs * 0.32 * massDriftSensitivity).toFixed(2))
      : 0;
  const finalAzimuthDeg = Number(
    (((baseAzimuthDeg + windAzimuthDeg) % 360 + 360) % 360).toFixed(2),
  );

  const displayElevationDeg = Number(activeComputed.finalDeg.toFixed(1));
  const displayAzimuthInt = ((Math.round(finalAzimuthDeg) % 360) + 360) % 360;
  const displayAzimuthDeg = String(displayAzimuthInt).padStart(3, '0');

  const elevMil = formatWeaponMils(activeComputed.finalDeg, profile.id, {
    explicitRawMils: activeComputed.exactRawMils,
  });
  const azMil = formatWeaponMils(finalAzimuthDeg, profile.id, { isAzimuth: true });

  const ringDispersionBoost = chargeRingsEnabled ? activeRing * 1.4 : 2.8;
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
  const elevationEquation = `${activeComputed.baseDeg.toFixed(1)}° ${formatSignedDeg(activeComputed.deltaHElevDeg)} (ΔH) ${formatSignedDeg(activeComputed.windElevDeg)} (Wind) = ${activeComputed.finalDeg.toFixed(1)}°`;
  const azimuthEquation = `${String(Math.round(baseAzimuthDeg)).padStart(3, '0')}° ${formatSignedDeg(windAzimuthDeg)} (Crosswind) = ${displayAzimuthDeg}°`;

  // ±100m Sight Ladder (previous -100m, current 0m, next +100m)
  const sightBracket: SightBracketStep[] = ([-100, 0, 100] as const).map((offsetM) => {
    const stepRange = Math.max(10, rangeMeters + offsetM);
    const stepInRange =
      stepRange >= finalRingBounds.minM && stepRange <= finalRingBounds.maxM;
    const stepComputed =
      offsetM === 0 ? activeComputed : computeRingSolutionAtRange(activeRing, stepRange);
    const stepMil = formatWeaponMils(stepComputed.finalDeg, profile.id, {
      explicitRawMils: stepComputed.exactRawMils,
    });
    return {
      offsetM,
      rangeM: stepRange,
      inRange: stepInRange,
      elevationDeg: Number(stepComputed.finalDeg.toFixed(1)),
      elevationMils: stepMil.rawMils,
      elevationMilsFormatted: stepMil.formatted,
    };
  });

  const elevationSource: 'idw' | 'manual_override' =
    hasMortarOverride || hasTargetOverride ? 'manual_override' : 'idw';

  const inRange =
    rangeStatus === 'in_range' &&
    activeComputed.deltaHReachable &&
    !activeComputed.lockedBelowUserMin;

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
    weaponMinElevDeg: effectiveMinElevDeg,
    weaponMaxElevDeg: profile.maxElevDeg,
    weaponMinRangeMeters: shellSpec.minRangeM,
    weaponMaxRangeMeters: shellSpec.maxRangeM,
    activeRingMinMeters: finalRingBounds.minM,
    activeRingMaxMeters: finalRingBounds.maxM,
    rangeStatus,
    inRange,
    baseElevationDeg: activeComputed.baseDeg,
    deltaHElevationDeg: activeComputed.deltaHElevDeg,
    windElevationDeg: activeComputed.windElevDeg,
    windRangeAdjustM: activeComputed.windRangeAdjM,
    finalElevationDeg: activeComputed.finalDeg,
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
    tofSeconds: activeComputed.tof,
    dispersionMeters,
    moaEstimate,
    estimatedMaxRangeKm: Number((shellSpec.maxRangeM / 1000).toFixed(2)),
    elevationEquation,
    azimuthEquation,
    mortarGrid: formatArmaGridCoord(mortarX, mortarY),
    targetGrid: formatArmaGridCoord(correctedTargetX, correctedTargetY),
    arcSamples: clearance.arcSamples,
    sightBracket,
    terrainClearance: {
      blocked: clearance.blocked,
      sampleCount: 20,
      minClearanceM: clearance.minClearanceM,
      maxTerrainM: clearance.maxTerrainM,
      obstacleDistM: clearance.obstacleDistM,
      obstacleX: clearance.obstacleX,
      obstacleY: clearance.obstacleY,
      obstacleGroundM: clearance.obstacleGroundM,
      obstacleArcM: clearance.obstacleArcM,
      recommendedRing,
      recommendedElevDeg,
      recommendedElevMilsFormatted,
    },
    deltaHCorrectionMils: activeComputed.deltaHCorrectionMils,
    deltaHReachable: activeComputed.deltaHReachable,
    peakAltM: activeComputed.peakAltM,
    impactAngleDeg: activeComputed.impactAngleDeg,
    dElevPer100m: activeComputed.dElevPer100m,
    tuningApplied: appliedTuning,
    elevationOffsetDeg,
    minElevationLockActive: Boolean(
      appliedTuning.minElevationLockDeg && appliedTuning.minElevationLockDeg > 0,
    ),
    autoStatus: {
      mapWorldSizeM: calibratedMaxWorld,
      distanceAuto: true,
      azimuthAuto: true,
      elevationSource,
      mortarElevMethod: hasMortarOverride ? 'manual_override' : sampledMortar.method,
      targetElevMethod: hasTargetOverride ? 'manual_override' : sampledTarget.method,
      mortarElevIsEstimated: !hasMortarOverride && sampledMortar.isEstimatedElevation,
      targetElevIsEstimated: !hasTargetOverride && sampledTarget.isEstimatedElevation,
      terrainClearanceStatus: clearance.blocked ? 'blocked' : 'clear',
      windMode: windSpeedMs > 0 ? 'active' : 'zero_default',
      chargeMode: isAutoChargeMode ? 'auto_optimal' : 'manual_ring',
    },
  };
}
