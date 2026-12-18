export type LockedTerrainId = 'everon' | 'arland' | 'kolguyev';
export type LockedWeaponId = 'm252_81mm' | '2b14_82mm';
export type LockedChargeRing = 0 | 1 | 2 | 3 | 4;
export type LockedShellPresetId = 'flare' | 'he' | 'smoke' | 'training' | 'custom';

export interface LockedTerrainTruthEntry {
  readonly id: LockedTerrainId;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly worldSizeMeters: number;
  readonly landAreaKm2: number;
  readonly tileFolder: 'everon' | 'arland' | 'cain';
  readonly tileTemplate: string;
  readonly maxZoom: number;
  readonly referenceZoom: number;
  readonly invertY: true;
  readonly zoomReverse: true;
  readonly edgeToCenterOffsetMeters: 50;
  readonly enfusionScaleDivisor: 12.501;
  readonly attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org';
}

export const MORTAR_TRUTH_ATTRIBUTION = 'APL-SA: EnfusionMapMaker / reforger.recoil.org' as const;

export const LOCKED_TERRAIN_TRUTH: Readonly<Record<LockedTerrainId, LockedTerrainTruthEntry>> =
  Object.freeze({
    everon: Object.freeze({
      id: 'everon',
      nameEn: 'Everon',
      nameAr: 'إيفرون',
      worldSizeMeters: 12800,
      landAreaKm2: 51,
      tileFolder: 'everon',
      tileTemplate: 'https://reforger.recoil.org/map-tiles/everon/{z}/{x}/{y}/tile.jpg',
      maxZoom: 5,
      referenceZoom: 5,
      invertY: true,
      zoomReverse: true,
      edgeToCenterOffsetMeters: 50,
      enfusionScaleDivisor: 12.501,
      attribution: MORTAR_TRUTH_ATTRIBUTION,
    }),
    kolguyev: Object.freeze({
      id: 'kolguyev',
      nameEn: 'Kolguyev (1.6)',
      nameAr: 'كولغوييف',
      worldSizeMeters: 12800,
      landAreaKm2: 50,
      tileFolder: 'cain',
      tileTemplate: 'https://reforger.recoil.org/map-tiles/cain/{z}/{x}/{y}/tile.jpg',
      maxZoom: 5,
      referenceZoom: 5,
      invertY: true,
      zoomReverse: true,
      edgeToCenterOffsetMeters: 50,
      enfusionScaleDivisor: 12.501,
      attribution: MORTAR_TRUTH_ATTRIBUTION,
    }),
    arland: Object.freeze({
      id: 'arland',
      nameEn: 'Arland',
      nameAr: 'آرلاند',
      worldSizeMeters: 4096,
      landAreaKm2: 10,
      tileFolder: 'arland',
      tileTemplate: 'https://reforger.recoil.org/map-tiles/arland/{z}/{x}/{y}/tile.jpg',
      maxZoom: 4,
      referenceZoom: 5,
      invertY: true,
      zoomReverse: true,
      edgeToCenterOffsetMeters: 50,
      enfusionScaleDivisor: 12.501,
      attribution: MORTAR_TRUTH_ATTRIBUTION,
    }),
  });

export interface LockedChargeRingBound {
  readonly minM: number;
  readonly maxM: number;
}

export interface LockedGoldenAnchor {
  readonly rangeM: number;
  readonly mils: number;
  readonly deg: number;
}

export interface LockedShellTruth {
  readonly id: Exclude<LockedShellPresetId, 'custom'>;
  readonly code: string;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly roleEn: string;
  readonly roleAr: string;
  /** Verified Arsenal mass OR editable reference mass when `weightConfirmed === false`. */
  readonly weightKg: number;
  readonly weightConfirmed: boolean;
  readonly weightEditable: boolean;
  readonly weightPendingConfirm: boolean;
  readonly weightNoteEn?: string;
  readonly weightNoteAr?: string;
  readonly minRangeM: number;
  readonly maxRangeM: number;
  readonly rings: Readonly<Record<LockedChargeRing, LockedChargeRingBound | null>>;
  readonly goldenAnchors?: Readonly<Partial<Record<LockedChargeRing, readonly LockedGoldenAnchor[]>>>;
}

export interface LockedWeaponTruth {
  readonly id: LockedWeaponId;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly caliberMm: number;
  readonly sightName: 'M67' | 'MPM-44M';
  readonly milCircle: 6400 | 6000;
  readonly milFormat: 'nato_6400' | 'ru_6000_direct';
  readonly minElevDeg: number;
  readonly maxElevDeg: number;
  readonly minElevMils: number;
  readonly maxElevMils: number;
  readonly baseDispersionMeters: number;
  readonly dispersionSlope: number;
  readonly shells: Readonly<{
    he: LockedShellTruth;
    smoke: LockedShellTruth;
    flare: LockedShellTruth;
    training?: LockedShellTruth;
  }>;
}

export const LOCKED_MORTAR_TRUTH: Readonly<Record<LockedWeaponId, LockedWeaponTruth>> = Object.freeze({
  m252_81mm: Object.freeze({
    id: 'm252_81mm',
    labelEn: 'US M252 (81mm)',
    labelAr: 'هاون أمريكي M252 (81 ملم)',
    caliberMm: 81,
    sightName: 'M67',
    milCircle: 6400,
    milFormat: 'nato_6400',
    minElevDeg: 45.0,
    maxElevDeg: 85.2,
    minElevMils: 800,
    maxElevMils: 1515,
    baseDispersionMeters: 9.0,
    dispersionSlope: 0.0041,
    shells: Object.freeze({
      he: Object.freeze({
        id: 'he',
        code: 'M821',
        nameEn: 'HE (M821)',
        nameAr: 'شديدة الانفجار (M821)',
        roleEn: 'High Explosive · Calibrated · 2900m Max',
        roleAr: 'شديدة الانفجار · معايرة مؤكدة · 2900م',
        weightKg: 4.5,
        weightConfirmed: false,
        weightEditable: true,
        weightPendingConfirm: true,
        weightNoteEn: 'Unverified weight — manually editable until confirmed in Arsenal',
        weightNoteAr: 'وزن مرجعي غير مؤكد بعد — قابل للتعديل اليدوي',
        minRangeM: 71,
        maxRangeM: 2900,
        rings: Object.freeze({
          0: { minM: 71, maxM: 400 },
          1: { minM: 160, maxM: 900 },
          2: { minM: 275, maxM: 1600 },
          3: { minM: 383, maxM: 2300 },
          4: { minM: 495, maxM: 2900 },
        }),
        goldenAnchors: Object.freeze({
          1: Object.freeze([
            { rangeM: 400, mils: 1379, deg: 77.6 },
            { rangeM: 500, mils: 1317, deg: 74.1 },
            { rangeM: 600, mils: 1250, deg: 70.3 },
          ]),
          3: Object.freeze([
            { rangeM: 1100, mils: 1345, deg: 75.7 },
            { rangeM: 1200, mils: 1319, deg: 74.2 },
            { rangeM: 1300, mils: 1292, deg: 72.7 },
          ]),
          4: Object.freeze([
            { rangeM: 1400, mils: 1347, deg: 75.8 },
            { rangeM: 1500, mils: 1326, deg: 74.6 },
            { rangeM: 1600, mils: 1305, deg: 73.4 },
          ]),
        }),
      }),
      smoke: Object.freeze({
        id: 'smoke',
        code: 'M819',
        nameEn: 'Smoke (M819)',
        nameAr: 'دخانية (M819)',
        roleEn: 'Red Phosphorus · Rings 1–4 · Arsenal 4.85kg',
        roleAr: 'دخان · حشوات 1–4 · وزن 4.85kg مؤكد',
        weightKg: 4.85,
        weightConfirmed: true,
        weightEditable: false,
        weightPendingConfirm: false,
        minRangeM: 140,
        maxRangeM: 2400,
        rings: Object.freeze({
          0: null,
          1: { minM: 140, maxM: 780 },
          2: { minM: 240, maxM: 1360 },
          3: { minM: 335, maxM: 1920 },
          4: { minM: 430, maxM: 2400 },
        }),
      }),
      flare: Object.freeze({
        id: 'flare',
        code: 'M853A1',
        nameEn: 'Illum (M853A1)',
        nameAr: 'إنارة (M853A1)',
        roleEn: 'Parachute Illum · Rings 1–4 · Arsenal 4.0kg',
        roleAr: 'إنارة · حشوات 1–4 · وزن 4.0kg مؤكد',
        weightKg: 4.0,
        weightConfirmed: true,
        weightEditable: false,
        weightPendingConfirm: false,
        minRangeM: 140,
        maxRangeM: 2400,
        rings: Object.freeze({
          0: null,
          1: { minM: 140, maxM: 780 },
          2: { minM: 240, maxM: 1360 },
          3: { minM: 335, maxM: 1920 },
          4: { minM: 430, maxM: 2400 },
        }),
      }),
      training: Object.freeze({
        id: 'training',
        code: 'M879',
        nameEn: 'Training (M879)',
        nameAr: 'تدريبية (M879)',
        roleEn: 'Practice · Rings 0–4 · Arsenal 4.26kg',
        roleAr: 'تدريبية · حشوات 0–4 · وزن 4.26kg مؤكد',
        weightKg: 4.26,
        weightConfirmed: true,
        weightEditable: false,
        weightPendingConfirm: false,
        minRangeM: 71,
        maxRangeM: 2800,
        rings: Object.freeze({
          0: { minM: 71, maxM: 400 },
          1: { minM: 160, maxM: 900 },
          2: { minM: 275, maxM: 1600 },
          3: { minM: 383, maxM: 2300 },
          4: { minM: 495, maxM: 2800 },
        }),
      }),
    }),
  }),
  '2b14_82mm': Object.freeze({
    id: '2b14_82mm',
    labelEn: 'RU 2B14 Podnos (82mm)',
    labelAr: 'هاون روسي 2B14 (82 ملم)',
    caliberMm: 82,
    sightName: 'MPM-44M',
    milCircle: 6000,
    milFormat: 'ru_6000_direct',
    minElevDeg: 44.9,
    maxElevDeg: 84.9,
    minElevMils: 748,
    maxElevMils: 1415,
    baseDispersionMeters: 12.0,
    dispersionSlope: 0.0054,
    shells: Object.freeze({
      he: Object.freeze({
        id: 'he',
        code: 'O-832DU',
        nameEn: 'HE (O-832DU)',
        nameAr: 'شديدة الانفجار (O-832DU)',
        roleEn: 'Official Calibrated 2B14 Table · 2370m Max',
        roleAr: 'جدول O-832DU المؤكد · أقصى مدى 2370م',
        weightKg: 3.1,
        weightConfirmed: true,
        weightEditable: false,
        weightPendingConfirm: false,
        minRangeM: 65,
        maxRangeM: 2370,
        rings: Object.freeze({
          0: { minM: 65, maxM: 555 },
          1: { minM: 135, maxM: 900 },
          2: { minM: 225, maxM: 1410 },
          3: { minM: 315, maxM: 1870 },
          4: { minM: 405, maxM: 2370 },
        }),
        goldenAnchors: Object.freeze({
          0: Object.freeze([
            { rangeM: 450, mils: 1025, deg: 61.5 },
            { rangeM: 500, mils: 927, deg: 55.6 },
          ]),
          1: Object.freeze([
            { rangeM: 500, mils: 1213, deg: 72.8 },
            { rangeM: 600, mils: 1142, deg: 68.5 },
            { rangeM: 700, mils: 1060, deg: 63.6 },
          ]),
          2: Object.freeze([
            { rangeM: 1300, mils: 917, deg: 55.0 },
            { rangeM: 1400, mils: 765, deg: 45.9 },
          ]),
          3: Object.freeze([
            { rangeM: 1600, mils: 993, deg: 59.6 },
            { rangeM: 1700, mils: 935, deg: 56.1 },
            { rangeM: 1800, mils: 855, deg: 51.3 },
          ]),
          4: Object.freeze([
            { rangeM: 2200, mils: 899, deg: 53.9 },
            { rangeM: 2300, mils: 825, deg: 49.5 },
          ]),
        }),
      }),
      smoke: Object.freeze({
        id: 'smoke',
        code: 'D-832DU',
        nameEn: 'Smoke (D-832DU)',
        nameAr: 'دخانية (D-832DU)',
        roleEn: '2B14 Smoke · Editable Weight · ~2000m',
        roleAr: 'دخان 2B14 · وزن قابل للتعديل · ~2000م',
        weightKg: 3.6,
        weightConfirmed: false,
        weightEditable: true,
        weightPendingConfirm: true,
        weightNoteEn: 'Unverified weight — manually editable until confirmed in Arsenal',
        weightNoteAr: 'وزن غير مؤكد بعد — قابل للتعديل اليدوي حتى نؤكده من داخل اللعبة',
        minRangeM: 60,
        maxRangeM: 2000,
        rings: Object.freeze({
          0: { minM: 60, maxM: 470 },
          1: { minM: 120, maxM: 760 },
          2: { minM: 195, maxM: 1190 },
          3: { minM: 270, maxM: 1580 },
          4: { minM: 345, maxM: 2000 },
        }),
      }),
      flare: Object.freeze({
        id: 'flare',
        code: 'S-832S',
        nameEn: 'Illum (S-832S)',
        nameAr: 'إنارة (S-832S)',
        roleEn: '2B14 Illum · Arsenal 3.51kg · ~2000m',
        roleAr: 'إنارة 2B14 · وزن 3.51kg مؤكد · ~2000م',
        weightKg: 3.51,
        weightConfirmed: true,
        weightEditable: false,
        weightPendingConfirm: false,
        minRangeM: 60,
        maxRangeM: 2000,
        rings: Object.freeze({
          0: { minM: 60, maxM: 470 },
          1: { minM: 120, maxM: 760 },
          2: { minM: 195, maxM: 1190 },
          3: { minM: 270, maxM: 1580 },
          4: { minM: 345, maxM: 2000 },
        }),
      }),
    }),
  }),
});

/**
 * Exact (vacuum, high-angle) elevation change in mils for a target `deltaAlt` metres above (+) / below (-) the gun,
 * for a ring whose maximum range is `rMax` (muzzle energy v^2 = rMax * g, from Jafar20gg/arma-reforger00).
 * Returns null when the target cannot be reached at that height difference (beyond the ring's reach).
 */
export function exactAltitudeCorrectionMils(
  range: number,
  deltaAlt: number,
  rMax: number,
  milsPerCircle: number,
): number | null {
  if (range <= 0 || rMax <= 0) return null;
  const disc = rMax * rMax - range * range - 2 * deltaAlt * rMax;
  const disc0 = rMax * rMax - range * range;
  if (disc < 0 || disc0 < 0) return null;
  const tanH = (rMax + Math.sqrt(disc)) / range;
  const tan0 = (rMax + Math.sqrt(disc0)) / range;
  const dDeg = ((Math.atan(tanH) - Math.atan(tan0)) * 180) / Math.PI;
  return (dDeg * milsPerCircle) / 360;
}
