import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ARMA_REFORGER_MAPS,
  ARMA_TERRAIN_LIST,
  clampGameCoordsToWorld,
  formatArmaGridCoord,
  isPointOnLand,
  sampleTerrainElevationDetailed,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';
import {
  buildCalibrationJsonPayload,
  DEFAULT_ARMA_CATALOG,
  formatEnfusionTileUrl,
  getArmaDirectoryTileCandidates,
  getStaticTerrainImageCandidates,
  getStaticTerrainTileCandidates,
  parseArmaMapCatalogJson,
  parseEnfusionHtmlConfig,
  parseEnfusionLocationsJs,
} from '../services/armaCatalogService';
import {
  probeExternalCorsImageUrl,
  resolveTerrainMapMedia,
} from '../services/armaPreviewDb';
import {
  circleRadii,
  circleWeight,
  computeEnfusionLodsTileCoords,
  gameCoordsToLatLng,
  latLngToGameCoords,
  pickCircleStep,
  pixelsPerMeter,
} from '../components/ArmaReforgerMapCanvas';
import {
  calculateUnifiedMortarSolution,
  DEFAULT_WEAPON_TUNING,
  exactAltitudeCorrectionMils,
  formatWeaponMils,
  formatWeightKg,
  getEstimatedMaxRangeKm,
  getShellPresetsForWeapon,
  getWeaponShellSpec,
  MORTAR_WEAPON_PROFILES,
  pickOptimalChargeRing,
  UNIFIED_CHARGE_RINGS,
} from '../services/armaReforgerBallistics';

describe('Arma Reforger Official Maps & Terrain Elevation', () => {
  it('provides strictly the 3 official calibrated terrains (Everon, Arland, Kolguyev 1.6)', () => {
    expect(ARMA_TERRAIN_LIST.map((t) => t.id)).toEqual(['everon', 'arland', 'kolguyev']);
    expect(ARMA_REFORGER_MAPS.everon.worldSizeMeters).toBe(12800);
    expect(ARMA_REFORGER_MAPS.everon.landAreaKm2).toBe(51);
    expect(ARMA_REFORGER_MAPS.arland.worldSizeMeters).toBe(4096);
    expect(ARMA_REFORGER_MAPS.arland.landAreaKm2).toBe(10);
    expect(ARMA_REFORGER_MAPS.kolguyev.worldSizeMeters).toBe(12800);
    expect(ARMA_REFORGER_MAPS.kolguyev.landAreaKm2).toBe(50);
  });

  it('samples authentic peaks, valleys/craters, and sea level elevations accurately', () => {
    // Everon Montfort Peak vs Central Reservoir depression vs Sea
    const peakH = sampleTerrainElevationM('everon', 4820, 7250);
    const valleyH = sampleTerrainElevationM('everon', 6350, 4950);
    const seaH = sampleTerrainElevationM('everon', 200, 200);
    expect(peakH).toBeGreaterThan(280);
    expect(valleyH).toBeLessThan(80);
    expect(seaH).toBe(0);

    // Kolguyev 1.6 volcanic caldera peak vs inner crater depression
    const calPeak = sampleTerrainElevationM('kolguyev', 6240, 6480);
    const crater = sampleTerrainElevationM('kolguyev', 6520, 5940);
    expect(calPeak).toBeGreaterThan(300);
    expect(crater).toBeLessThan(calPeak);

    // Metric grid coordinate formatting (XXX ZZZ triple-digit + 4-digit)
    const grid = formatArmaGridCoord(4750, 7020);
    expect(grid.easting4).toBe('0475');
    expect(grid.northing4).toBe('0702');
    expect(grid.gridKmLabel).toBe('047 070');
  });
});

describe('Separated Mortar Ballistics (M252 81mm vs 2B14 82mm, NATO/RU Mils, Charge Rings 0..4, ΔH, Wind, FO)', () => {
  const baseInput = {
    terrainId: 'everon' as const,
    weaponId: 'm252_81mm' as const,
    chargeRing: 2 as const,
    chargeRingsEnabled: false,
    shellPreset: 'he' as const,
    shellWeightKg: 4.5,
    mortarX: 4750,
    mortarY: 7020,
    targetX: 5750,
    targetY: 8020,
    windSpeedMs: 0,
    windDirectionDeg: 0,
    foLateralMeters: 0,
    foRangeMeters: 0,
  };

  it('completely separates US M252 (81mm, 6400 NATO mils, 45.0–85.2°, 2900m HE) from RU 2B14 (82mm, 6000 XX-YY mils, 44.9–84.9°, 2370m HE)', () => {
    const m252 = MORTAR_WEAPON_PROFILES.m252_81mm;
    const ru2b14 = MORTAR_WEAPON_PROFILES['2b14_82mm'];

    expect(m252.sightName).toBe('M67');
    expect(m252.milCircle).toBe(6400);
    expect(m252.minElevDeg).toBe(45.0);
    expect(m252.maxElevDeg).toBe(85.2);
    expect(m252.shells.he.code).toBe('M821');
    expect(m252.shells.he.maxRangeM).toBe(2900);
    expect(m252.shells.smoke.maxRangeM).toBe(2400);
    expect(m252.shells.flare.maxRangeM).toBe(2400);

    expect(ru2b14.sightName).toBe('MPM-44M');
    expect(ru2b14.milCircle).toBe(6000);
    expect(ru2b14.minElevDeg).toBe(44.9);
    expect(ru2b14.maxElevDeg).toBe(84.9);
    expect(ru2b14.shells.he.code).toBe('O-832DU');
    expect(ru2b14.shells.he.maxRangeM).toBe(2370);
    expect(ru2b14.shells.smoke.code).toBe('D-832DU');
    expect(ru2b14.shells.smoke.maxRangeM).toBe(2000);
    expect(ru2b14.shells.flare.code).toBe('S-832S');
    expect(ru2b14.shells.flare.maxRangeM).toBe(2000);
    expect(ru2b14.shells.he.isEstimated).toBe(false);

    // Format NATO 6400 mils vs RU 6000 4-digit mils accurately
    expect(formatWeaponMils(63.0, 'm252_81mm')).toEqual({ rawMils: 1120, formatted: '1120 mils' });
    expect(formatWeaponMils(45.0, 'm252_81mm').rawMils).toBe(800);
    expect(formatWeaponMils(85.2, 'm252_81mm').rawMils).toBe(1515);
    expect(formatWeaponMils(63.0, '2b14_82mm')).toEqual({ rawMils: 1050, formatted: '1050 mils' });
    expect(formatWeaponMils(44.9, '2b14_82mm').formatted).toBe('0748 mils');
    expect(formatWeaponMils(84.9, '2b14_82mm').formatted).toBe('1415 mils');

    // Separate ballistic results & dispersion at identical 1414m target
    const solM252 = calculateUnifiedMortarSolution({ ...baseInput, weaponId: 'm252_81mm' });
    const sol2b14 = calculateUnifiedMortarSolution({ ...baseInput, weaponId: '2b14_82mm' });
    expect(solM252.rangeMeters).toBe(sol2b14.rangeMeters);
    expect(solM252.displayElevationDeg).not.toBe(sol2b14.displayElevationDeg);
    expect(solM252.tofSeconds).not.toBe(sol2b14.tofSeconds);
    expect(solM252.dispersionMeters).toBeLessThan(sol2b14.dispersionMeters);
    expect(solM252.isEstimatedTable).toBe(false);
    expect(sol2b14.isEstimatedTable).toBe(false);
    expect(solM252.elevationMilsFormatted).toMatch(/mils$/);
    expect(sol2b14.elevationMilsFormatted).toMatch(/^\d{4} mils$/);
  });

  it('defaults Charge Rings OFF (full weapon reach) and warns with clamped min angle when target exceeds weapon max', () => {
    // 2850m level-ground is within M252 HE (2900m) but exceeds RU 2B14 HE (2370m)
    const m252Long = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: 'm252_81mm',
      chargeRingsEnabled: false,
      mortarX: 2000,
      mortarY: 5000,
      targetX: 4850,
      targetY: 5000,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
    });
    expect(m252Long.chargeRingsEnabled).toBe(false);
    expect(m252Long.rangeMeters).toBe(2850);
    expect(m252Long.inRange).toBe(true);
    expect(m252Long.rangeStatus).toBe('in_range');
    expect(m252Long.activeRingMaxMeters).toBe(2900);

    // Uphill (+78m) at 2850m exceeds M252 2900m vacuum envelope -> flagged unreachable cleanly
    const m252UphillEdge = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: 'm252_81mm',
      chargeRingsEnabled: false,
      mortarX: 2000,
      mortarY: 5000,
      targetX: 4850,
      targetY: 5000,
    });
    expect(m252UphillEdge.deltaHReachable).toBe(false);
    expect(m252UphillEdge.inRange).toBe(false);

    const ruLong = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: '2b14_82mm',
      chargeRingsEnabled: false,
      mortarX: 2000,
      mortarY: 5000,
      targetX: 4850,
      targetY: 5000,
    });
    expect(ruLong.inRange).toBe(false);
    expect(ruLong.rangeStatus).toBe('above_weapon_max');
    expect(ruLong.weaponMaxRangeMeters).toBe(2370);
    // Clamped to nearest minimum elevation (44.9° for 2B14) when ΔH/wind = 0
    const ruFlatLong = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: '2b14_82mm',
      chargeRingsEnabled: false,
      mortarX: 2000,
      mortarY: 5000,
      targetX: 4850,
      targetY: 5000,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
    });
    expect(ruFlatLong.displayElevationDeg).toBe(44.9);
  });

  it('enforces M252 & 2B14 Charge Rings (0..4) bounds and Smoke/Illum Ring 0 lock when Charge Rings toggle is ON', () => {
    expect(UNIFIED_CHARGE_RINGS).toEqual([0, 1, 2, 3, 4]);
    const m252He = getWeaponShellSpec('m252_81mm', 'he');
    expect(m252He.rings[0]).toEqual({ minM: 71, maxM: 400 });
    expect(m252He.rings[4]).toEqual({ minM: 495, maxM: 2900 });

    const m252Smoke = getWeaponShellSpec('m252_81mm', 'smoke');
    expect(m252Smoke.rings[0]).toBeNull();
    expect(m252Smoke.rings[4]).toEqual({ minM: 430, maxM: 2400 });

    // Auto ring selection picks Ring 3 for 1900m M252 HE (max 2300m)
    expect(pickOptimalChargeRing(m252He, 1900)).toBe(3);

    // Manual Ring 1 (max 900m) flags 1414m as above_ring_max
    const ring1Over = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: 'm252_81mm',
      chargeRingsEnabled: true,
      chargeAutoSelect: false,
      chargeRing: 1,
    });
    expect(ring1Over.inRange).toBe(false);
    expect(ring1Over.rangeStatus).toBe('above_ring_max');
    expect(ring1Over.activeRingMinMeters).toBe(160);
    expect(ring1Over.activeRingMaxMeters).toBe(900);

    // Auto-select promotes to Ring 2 (275..1600m) and is in range
    const autoOk = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: 'm252_81mm',
      chargeRingsEnabled: true,
      chargeAutoSelect: true,
      chargeRing: 1,
    });
    expect(autoOk.chargeRing).toBe(2);
    expect(autoOk.inRange).toBe(true);
    expect(autoOk.rangeStatus).toBe('in_range');

    // Manual Ring 4 (min 495m) flags 300m target as below_ring_min
    const ring4Short = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: 'm252_81mm',
      chargeRingsEnabled: true,
      chargeAutoSelect: false,
      chargeRing: 4,
      mortarX: 5000,
      mortarY: 5000,
      targetX: 5300,
      targetY: 5000,
    });
    expect(ring4Short.inRange).toBe(false);
    expect(ring4Short.rangeStatus).toBe('below_ring_min');

    // Weapon-specific shell preset menus list Arsenal weights (M821/M819/M853A1/M879 vs O-832DU/D-832DU/S-832S)
    const m252Menu = getShellPresetsForWeapon('m252_81mm');
    const ruMenu = getShellPresetsForWeapon('2b14_82mm');
    expect(m252Menu.find((p) => p.id === 'he')?.nameEn).toContain('M821');
    expect(m252Menu.find((p) => p.id === 'training')?.nameEn).toContain('M879');
    expect(ruMenu.find((p) => p.id === 'training')).toBeUndefined();
    expect(ruMenu.find((p) => p.id === 'he')?.nameEn).toContain('O-832DU');
    expect(ruMenu.find((p) => p.id === 'smoke')?.nameEn).toContain('D-832DU');
    expect(getEstimatedMaxRangeKm(4.5, 'm252_81mm', 'he')).toBe(2.9);
    expect(getEstimatedMaxRangeKm(3.1, '2b14_82mm', 'he')).toBe(2.37);

    // Verified Arsenal weights & editable flags
    expect(MORTAR_WEAPON_PROFILES.m252_81mm.shells.flare.weightKg).toBe(4.0);
    expect(MORTAR_WEAPON_PROFILES.m252_81mm.shells.smoke.weightKg).toBe(4.85);
    expect(MORTAR_WEAPON_PROFILES.m252_81mm.shells.training?.weightKg).toBe(4.26);
    expect(MORTAR_WEAPON_PROFILES.m252_81mm.shells.he.weightKg).toBe(4.5);
    expect(MORTAR_WEAPON_PROFILES.m252_81mm.shells.he.weightEditable).toBe(true);

    expect(MORTAR_WEAPON_PROFILES['2b14_82mm'].shells.he.weightKg).toBe(3.1);
    expect(MORTAR_WEAPON_PROFILES['2b14_82mm'].shells.flare.weightKg).toBe(3.51);
    expect(MORTAR_WEAPON_PROFILES['2b14_82mm'].shells.smoke.weightEditable).toBe(true);
    expect(MORTAR_WEAPON_PROFILES['2b14_82mm'].shells.smoke.weightNoteAr).toContain('قابل للتعديل اليدوي');

    expect(formatWeightKg(4.0)).toBe('4.0');
    expect(formatWeightKg(4.85)).toBe('4.85');
    expect(formatWeightKg(4.26)).toBe('4.26');
    expect(formatWeightKg(3.51)).toBe('3.51');
    expect(formatWeightKg(4.5)).toBe('4.5');
    expect(formatWeightKg(3.1)).toBe('3.1');

    // Manual editing on M821 & D-832DU keeps preset identity and respects user mass
    const editedD832 = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: '2b14_82mm',
      shellPreset: 'smoke',
      shellWeightKg: 3.48,
    });
    expect(editedD832.shellPreset).toBe('smoke');
    expect(editedD832.ammoCode).toBe('D-832DU');
    expect(editedD832.shellWeightKg).toBe(3.48);
  });

  it('applies exact high-angle ΔH = Target - Mortar (arma-reforger00 physics: uphill decreases high-angle elev, downhill increases it)', () => {
    const sameRingInput = {
      ...baseInput,
      chargeRingsEnabled: true,
      chargeAutoSelect: false,
      chargeRing: 3 as const,
    };
    const flat = calculateUnifiedMortarSolution({
      ...sameRingInput,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
    });
    const uphill = calculateUnifiedMortarSolution({
      ...sameRingInput,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 350, // +250m peak
    });
    const downhill = calculateUnifiedMortarSolution({
      ...sameRingInput,
      mortarElevationOverrideM: 300,
      targetElevationOverrideM: 40, // -260m lake/valley
    });

    expect(flat.deltaHMeters).toBe(0);
    expect(uphill.deltaHMeters).toBe(250);
    expect(uphill.deltaHReachable).toBe(true);
    expect(uphill.finalElevationDeg).toBeLessThan(flat.finalElevationDeg);
    expect(downhill.deltaHMeters).toBe(-260);
    expect(downhill.deltaHReachable).toBe(true);
    expect(downhill.finalElevationDeg).toBeGreaterThan(flat.finalElevationDeg);
    expect(flat.peakAltM).toBeGreaterThan(flat.mortarEffectiveElevM);
    expect(flat.impactAngleDeg).toBeGreaterThan(45);

    // In Auto mode (Charge Rings OFF), steep +250m uphill at 1414m automatically steps up from Ring 2 -> Ring 3
    const autoUphill = calculateUnifiedMortarSolution({
      ...baseInput,
      chargeRingsEnabled: false,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 350,
    });
    expect(autoUphill.chargeRing).toBe(3);
    expect(autoUphill.deltaHReachable).toBe(true);
    expect(autoUphill.inRange).toBe(true);
  });

  it('computes headwind cos(angleDiff) elevation and crosswind sin(angleDiff) azimuth adjustments with explicit equation', () => {
    const noWind = calculateUnifiedMortarSolution({
      ...baseInput,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
      windSpeedMs: 0,
    });
    // Target is NE (45 deg). Pure crosswind from SE (135 deg -> angleDiff = +90 deg)
    const crossWind = calculateUnifiedMortarSolution({
      ...baseInput,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
      windSpeedMs: 10,
      windDirectionDeg: 135,
    });
    expect(Math.abs(crossWind.headwindMs)).toBeLessThan(0.1);
    expect(crossWind.crosswindMs).toBeGreaterThan(9.8);
    expect(crossWind.finalAzimuthDeg).toBeGreaterThan(noWind.finalAzimuthDeg);
    expect(crossWind.elevationEquation).toContain('=');
    expect(crossWind.azimuthEquation).toContain('Crosswind');
  });

  it('applies Forward Observer Add/Drop and Left/Right shifts accurately', () => {
    const base = calculateUnifiedMortarSolution(baseInput);
    const add100 = calculateUnifiedMortarSolution({
      ...baseInput,
      foRangeMeters: 100,
    });
    const drop100 = calculateUnifiedMortarSolution({
      ...baseInput,
      foRangeMeters: -100,
    });
    const right100 = calculateUnifiedMortarSolution({
      ...baseInput,
      foLateralMeters: 100,
    });

    expect(add100.rangeMeters).toBeGreaterThan(base.rangeMeters + 90);
    expect(drop100.rangeMeters).toBeLessThan(base.rangeMeters - 90);
    expect(right100.finalAzimuthDeg).toBeGreaterThan(base.finalAzimuthDeg);
  });

  it('matches all verified RU 2B14 O-832DU and US M252 M821 in-game anchor points at 100% precision', () => {
    const ruAnchors: Array<{ ring: 0 | 1 | 2 | 3 | 4; rangeM: number; mils: string; deg: number }> = [
      { ring: 0, rangeM: 450, mils: '1025 mils', deg: 61.5 },
      { ring: 0, rangeM: 500, mils: '0927 mils', deg: 55.6 },
      { ring: 1, rangeM: 500, mils: '1213 mils', deg: 72.8 },
      { ring: 1, rangeM: 600, mils: '1142 mils', deg: 68.5 },
      { ring: 1, rangeM: 700, mils: '1060 mils', deg: 63.6 },
      { ring: 2, rangeM: 1300, mils: '0917 mils', deg: 55.0 },
      { ring: 2, rangeM: 1400, mils: '0765 mils', deg: 45.9 },
      { ring: 3, rangeM: 1600, mils: '0993 mils', deg: 59.6 },
      { ring: 3, rangeM: 1700, mils: '0935 mils', deg: 56.1 },
      { ring: 3, rangeM: 1800, mils: '0855 mils', deg: 51.3 },
      { ring: 4, rangeM: 2200, mils: '0899 mils', deg: 53.9 },
      { ring: 4, rangeM: 2300, mils: '0825 mils', deg: 49.5 },
    ];

    for (const pt of ruAnchors) {
      const sol = calculateUnifiedMortarSolution({
        ...baseInput,
        weaponId: '2b14_82mm',
        shellWeightKg: 3.1,
        chargeRingsEnabled: true,
        chargeAutoSelect: false,
        chargeRing: pt.ring,
        mortarX: 3000,
        mortarY: 5000,
        targetX: 3000 + pt.rangeM,
        targetY: 5000,
        mortarElevationOverrideM: 100,
        targetElevationOverrideM: 100,
      });
      expect(sol.elevationMilsFormatted).toBe(pt.mils);
      expect(sol.displayElevationDeg).toBe(pt.deg);
    }

    const usAnchors: Array<{ ring: 1 | 3 | 4; rangeM: number; mils: string; deg: number }> = [
      { ring: 1, rangeM: 400, mils: '1379 mils', deg: 77.6 },
      { ring: 1, rangeM: 500, mils: '1317 mils', deg: 74.1 },
      { ring: 1, rangeM: 600, mils: '1250 mils', deg: 70.3 },
      { ring: 3, rangeM: 1100, mils: '1345 mils', deg: 75.7 },
      { ring: 3, rangeM: 1200, mils: '1319 mils', deg: 74.2 },
      { ring: 3, rangeM: 1300, mils: '1292 mils', deg: 72.7 },
      { ring: 4, rangeM: 1400, mils: '1347 mils', deg: 75.8 },
      { ring: 4, rangeM: 1500, mils: '1326 mils', deg: 74.6 },
      { ring: 4, rangeM: 1600, mils: '1305 mils', deg: 73.4 },
    ];

    for (const pt of usAnchors) {
      const sol = calculateUnifiedMortarSolution({
        ...baseInput,
        weaponId: 'm252_81mm',
        shellWeightKg: 4.5,
        chargeRingsEnabled: true,
        chargeAutoSelect: false,
        chargeRing: pt.ring,
        mortarX: 3000,
        mortarY: 5000,
        targetX: 3000 + pt.rangeM,
        targetY: 5000,
        mortarElevationOverrideM: 100,
        targetElevationOverrideM: 100,
      });
      expect(sol.elevationMilsFormatted).toBe(pt.mils);
      expect(sol.displayElevationDeg).toBe(pt.deg);
    }

    // Even when M821 reference weight is edited manually, calibrated anchor angles remain 100% intact
    const m821EditedAnchor = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: 'm252_81mm',
      shellPreset: 'he',
      shellWeightKg: 4.15,
      chargeRingsEnabled: true,
      chargeAutoSelect: false,
      chargeRing: 3,
      mortarX: 3000,
      mortarY: 5000,
      targetX: 4200,
      targetY: 5000,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
    });
    expect(m821EditedAnchor.shellWeightKg).toBe(4.15);
    expect(m821EditedAnchor.elevationMilsFormatted).toBe('1319 mils');
    expect(m821EditedAnchor.displayElevationDeg).toBe(74.2);

    // Charge Rings OFF auto-selects optimal Ring 4 at 2300m on 2B14 -> 0825 mils / 49.5°
    const autoOffRu2300 = calculateUnifiedMortarSolution({
      ...baseInput,
      weaponId: '2b14_82mm',
      shellWeightKg: 3.1,
      chargeRingsEnabled: false,
      mortarX: 3000,
      mortarY: 5000,
      targetX: 5300,
      targetY: 5000,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
    });
    expect(autoOffRu2300.chargeRing).toBe(4);
    expect(autoOffRu2300.elevationMilsFormatted).toBe('0825 mils');
    expect(autoOffRu2300.displayElevationDeg).toBe(49.5);
  });

  it('performs 20-point terrain obstruction detection, IDW elevation sampling, ±100m sight bracket, and 0 m/s default wind', () => {
    // Firing directly across Kolguyev caldera ridge at low elevation clears obstacle detection
    const blockedShot = calculateUnifiedMortarSolution({
      ...baseInput,
      terrainId: 'kolguyev',
      weaponId: '2b14_82mm',
      shellWeightKg: 3.1,
      chargeRingsEnabled: true,
      chargeAutoSelect: false,
      chargeRing: 2,
      mortarX: 5540,
      mortarY: 6480,
      targetX: 6940,
      targetY: 6480,
      mortarElevationOverrideM: 20,
      targetElevationOverrideM: 20,
    });
    expect(blockedShot.terrainClearance.sampleCount).toBe(20);
    expect(blockedShot.arcSamples.length).toBe(22);
    expect(blockedShot.terrainClearance.blocked).toBe(true);
    expect(blockedShot.terrainClearance.obstacleGroundM).toBeGreaterThan(250);
    expect(blockedShot.terrainClearance.obstacleX).not.toBeNull();
    expect(blockedShot.terrainClearance.recommendedRing).toBeGreaterThan(2);
    expect(blockedShot.autoStatus.terrainClearanceStatus).toBe('blocked');
    expect(blockedShot.autoStatus.windMode).toBe('zero_default');
    expect(blockedShot.sightBracket.map((s) => s.offsetM)).toEqual([-100, 0, 100]);

    // Check default wind is 0 m/s in ArmaReforgerWorkspace.tsx
    const wsSource = readFileSync(
      resolve(process.cwd(), 'src/components/ArmaReforgerWorkspace.tsx'),
      'utf-8',
    );
    expect(wsSource).toContain('useState<number>(0)');
    expect(wsSource).toContain('حالة الحساب التلقائي');
    expect(wsSource).toContain('⚠ عائق تضاريسي محتمل في منتصف المسار');
  });
});

describe('Arma Reforger Static Maps Priority, Dark-Grid Missing State & JSON Coordinates', () => {
  it('prioritizes static public/data/maps/ (.webp then .png) and falls back cleanly without fake green polygons', async () => {
    const mapsDir = resolve(process.cwd(), 'public/data/maps');
    const expectedFiles = [
      'everon/everon-locations.json',
      'arland/arland-locations.json',
      'kolguyev/kolguyev-locations.json',
      'arma-reforger-catalog.json',
    ];
    for (const file of expectedFiles) {
      expect(existsSync(resolve(mapsDir, file))).toBe(true);
    }

    expect(getStaticTerrainImageCandidates('everon')).toEqual([
      './data/maps/everon.webp',
      './data/maps/everon.png',
    ]);
    expect(getStaticTerrainImageCandidates('arland')).toEqual([
      './data/maps/arland.webp',
      './data/maps/arland.png',
    ]);
    expect(getStaticTerrainImageCandidates('kolguyev')).toEqual([
      './data/maps/kolguyev.webp',
      './data/maps/kolguyev.png',
    ]);

    // Legacy mock SVGs must not exist anymore
    expect(existsSync(resolve(mapsDir, 'everon.svg'))).toBe(false);

    // Resolves directly to live reforger.recoil.org Enfusion tiles without Local-Only lock
    const everonMedia = await resolveTerrainMapMedia('everon');
    expect(everonMedia).toMatchObject({
      kind: 'tiles',
      tileTemplate: 'https://reforger.recoil.org/map-tiles/everon/{z}/{x}/{y}/tile.jpg',
      maxNativeZoom: 5,
      isEnfusionLods: true,
      attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org',
    });

    const arlandMedia = await resolveTerrainMapMedia('arland');
    expect(arlandMedia).toMatchObject({
      kind: 'tiles',
      tileTemplate: 'https://reforger.recoil.org/map-tiles/arland/{z}/{x}/{y}/tile.jpg',
      maxNativeZoom: 4,
      isEnfusionLods: true,
      attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org',
    });

    const kolguyevMedia = await resolveTerrainMapMedia('kolguyev');
    expect(kolguyevMedia).toMatchObject({
      kind: 'tiles',
      tileTemplate: 'https://reforger.recoil.org/map-tiles/cain/{z}/{x}/{y}/tile.jpg',
      maxNativeZoom: 5,
      isEnfusionLods: true,
      attribution: 'APL-SA: EnfusionMapMaker / reforger.recoil.org',
    });

    const everonLocations = JSON.parse(
      readFileSync(resolve(mapsDir, 'everon/everon-locations.json'), 'utf-8'),
    );
    const montignac = everonLocations.labeledTownLocations.find(
      (loc: { name: string }) => loc.name === 'Montignac',
    );
    expect(montignac.gameCoords).toEqual([4776, 7087]);
    expect(everonLocations.labeledResourceLocations.length).toBe(5);
    expect(
      everonLocations.labeledMilitaryBaseLocations.some(
        (loc: { name: string }) => loc.name === 'Coastal Base Lamentin',
      ),
    ).toBe(true);

    const catalogRaw = readFileSync(resolve(mapsDir, 'arma-reforger-catalog.json'), 'utf-8');
    const parsed = parseArmaMapCatalogJson(catalogRaw);
    expect(parsed.ok).toBe(true);
    expect(parsed.matchedOfficialCount).toBe(3);
    expect(parsed.entries.map((e) => e.officialId)).toEqual(['everon', 'arland', 'kolguyev']);
    expect(DEFAULT_ARMA_CATALOG.length).toBe(3);
  });

  it('extracts Name, Author, Size km -> real meters, and all 5 layer flags from TacOps JSON formats', () => {
    const sampleCatalog = JSON.stringify({
      maps: [
        {
          name: 'Everon',
          author: 'Bohemia Interactive',
          sizeKm: 12.8,
          layers: {
            contourLines: true,
            hillshade: true,
            slope: false,
            roadNetwork: true,
            waterLevels: true,
          },
        },
        {
          name: 'Zarichne Custom',
          creator: 'Community Mapper',
          size_km: 8.5,
          layers: ['contour', 'roads', 'water'],
        },
      ],
    });

    const res = parseArmaMapCatalogJson(sampleCatalog);
    expect(res.ok).toBe(true);
    expect(res.matchedOfficialCount).toBe(1);
    expect(res.entries[0].author).toBe('Bohemia Interactive');
    expect(res.entries[0].sizeKm).toBe(12.8);
    expect(res.entries[0].worldSizeMeters).toBe(12800);
    expect(res.entries[0].layers).toEqual({
      contourLines: true,
      hillshade: true,
      slope: false,
      roadNetwork: true,
      waterLevels: true,
    });

    expect(res.entries[1].name).toBe('Zarichne Custom');
    expect(res.entries[1].author).toBe('Community Mapper');
    expect(res.entries[1].worldSizeMeters).toBe(8500);
    expect(res.entries[1].layers).toEqual({
      contourLines: true,
      hillshade: false,
      slope: false,
      roadNetwork: true,
      waterLevels: true,
    });
  });

  it('scales firing range proportionally when Size km overrides base terrain meters while preserving FO meter shifts', () => {
    const baseline = calculateUnifiedMortarSolution({
      terrainId: 'arland',
      weaponId: '2b14_82mm',
      chargeRing: 1,
      chargeRingsEnabled: false,
      shellPreset: 'he',
      shellWeightKg: 3.1,
      mortarX: 1000,
      mortarY: 1000,
      targetX: 2000,
      targetY: 1000,
      windSpeedMs: 0,
      windDirectionDeg: 0,
      foLateralMeters: 0,
      foRangeMeters: 0,
    });
    expect(baseline.rangeMeters).toBe(1000);

    // Override Arland from 4096m -> 8192m (2x scale)
    const doubled = calculateUnifiedMortarSolution({
      terrainId: 'arland',
      weaponId: '2b14_82mm',
      chargeRing: 1,
      chargeRingsEnabled: false,
      shellPreset: 'he',
      shellWeightKg: 3.1,
      mortarX: 1000,
      mortarY: 1000,
      targetX: 2000,
      targetY: 1000,
      windSpeedMs: 0,
      windDirectionDeg: 0,
      foLateralMeters: 0,
      foRangeMeters: 0,
      calibratedWorldSizeMeters: 8192,
    });
    expect(doubled.rangeMeters).toBe(2000);

    // FO ADD +100m must still add ~100 real meters at 2x calibrated scale
    const doubledAdd100 = calculateUnifiedMortarSolution({
      terrainId: 'arland',
      weaponId: '2b14_82mm',
      chargeRing: 1,
      chargeRingsEnabled: false,
      shellPreset: 'he',
      shellWeightKg: 3.1,
      mortarX: 1000,
      mortarY: 1000,
      targetX: 2000,
      targetY: 1000,
      windSpeedMs: 0,
      windDirectionDeg: 0,
      foLateralMeters: 0,
      foRangeMeters: 100,
      calibratedWorldSizeMeters: 8192,
    });
    expect(doubledAdd100.rangeMeters).toBe(2100);
  });
});

describe('ARMOZE-Map-Editor & EnfusionMapMaker Calibration + Tile Priority + CORS Probe', () => {
  it('parses single-map ARMOZE-Map-Editor JSON with worldSize, originOffset, invertY, gridSize, and markers', () => {
    const armozeJson = JSON.stringify({
      name: 'Everon Custom Calibration',
      worldSize: 12800,
      originOffset: { x: 250, y: -150 },
      invertY: true,
      gridSize: 1000,
      markers: [
        { id: 'm1', name: 'FOB Alpha', kind: 'base', x: 5100, y: 6200 },
        { id: 'm2', name: 'Tower Hill', kind: 'peak', position: [4200, 310, 7400] },
      ],
    });

    const res = parseArmaMapCatalogJson(armozeJson, 'everon');
    expect(res.ok).toBe(true);
    expect(res.entries.length).toBe(1);
    const entry = res.entries[0];
    expect(entry.officialId).toBe('everon');
    expect(entry.worldSizeMeters).toBe(12800);
    expect(entry.originOffset).toEqual({ x: 250, y: -150 });
    expect(entry.invertY).toBe(true);
    expect(entry.gridSizeMeters).toBe(1000);
    expect(entry.calibratedPois?.length).toBe(2);
    expect(entry.calibratedPois?.[0]).toMatchObject({
      id: 'm1',
      nameEn: 'FOB Alpha',
      kind: 'base',
      x: 5100,
      y: 6200,
    });
    expect(entry.calibratedPois?.[1]).toMatchObject({
      id: 'm2',
      nameEn: 'Tower Hill',
      kind: 'peak',
      x: 4200,
      y: 7400,
    });
  });

  it('parses EnfusionMapMaker JSON with worldBoundsMeters, labeledTownLocations, and tileTemplate + exports calibration.json', () => {
    const enfusionJson = JSON.stringify({
      worldBoundsMeters: [
        [0, 0],
        [4096, 4096],
      ],
      tileTemplate: './data/maps/arland/LODS/{z}/{x}/{y}/tile.jpg',
      labeledTownLocations: [
        { id: 'ar_beuregard', name: 'Beauregard', gameCoords: [1950, 2120] },
      ],
    });

    const parsed = parseArmaMapCatalogJson(enfusionJson, 'arland');
    expect(parsed.ok).toBe(true);
    expect(parsed.entries[0].officialId).toBe('arland');
    expect(parsed.entries[0].worldSizeMeters).toBe(4096);
    expect(parsed.entries[0].tileUrlTemplate).toBe(
      './data/maps/arland/LODS/{z}/{x}/{y}/tile.jpg',
    );
    expect(parsed.entries[0].calibratedPois?.[0]).toMatchObject({
      nameEn: 'Beauregard',
      x: 1950,
      y: 2120,
    });

    const exportedRaw = buildCalibrationJsonPayload(parsed.entries);
    const exportedObj = JSON.parse(exportedRaw);
    expect(exportedObj.schema).toBe('atlas-arma-calibration-v2');
    expect(exportedObj.compatibleWith).toEqual(['EnfusionMapMaker', 'ARMOZE-Map-Editor']);
    expect(exportedObj.maps[0].worldSize).toBe(4096);
    expect(exportedObj.maps[0].originOffset).toEqual({ x: 0, y: 0 });
    expect(exportedObj.maps[0].gridSize).toBe(1000);
  });

  it('converts game coordinates <-> CRS.Simple LatLng accurately with originOffset and invertY', () => {
    const offset = { x: 120, y: -40 };
    const worldSize = 12800;

    // Standard Enfusion Y-up (invertY = false)
    const llNormal = gameCoordsToLatLng(4800, 7200, worldSize, offset, false);
    expect(llNormal).toEqual([7160, 4920]);
    expect(latLngToGameCoords(llNormal[0], llNormal[1], worldSize, offset, false)).toEqual({
      x: 4800,
      y: 7200,
    });

    // Inverted Y (invertY = true)
    const llInverted = gameCoordsToLatLng(4800, 7200, worldSize, offset, true);
    expect(llInverted).toEqual([-40 + (12800 - 7200), 4920]);
    expect(latLngToGameCoords(llInverted[0], llInverted[1], worldSize, offset, true)).toEqual({
      x: 4800,
      y: 7200,
    });
  });

  it('orders tiled pyramid candidates (custom template -> tiles/ -> Enfusion LODS/) ahead of static images and validates CORS URLs', async () => {
    const cands = getStaticTerrainTileCandidates(
      'everon',
      './data/maps/everon/LODS/{z}/{x}/{y}/tile.jpg',
    );
    expect(cands[0].template).toBe('./data/maps/everon/LODS/{z}/{x}/{y}/tile.jpg');
    expect(cands[0].isEnfusionLods).toBe(true);
    expect(cands[1].template).toBe('./data/maps/everon/tiles/{z}/{x}/{y}.webp');
    expect(cands[2].template).toBe('./data/maps/everon/tiles/{z}/{x}/{y}.png');

    const badEmpty = await probeExternalCorsImageUrl('   ');
    expect(badEmpty.ok).toBe(false);

    const badSyntax = await probeExternalCorsImageUrl('not-a-valid-url');
    expect(badSyntax.ok).toBe(false);

    const badProtocol = await probeExternalCorsImageUrl('ftp://example.com/everon.png');
    expect(badProtocol.ok).toBe(false);
  });

  it('generates EnfusionMapMaker LODS/{z}/{x}/{y}/tile.jpg with InvertedY + zoomReverse and parses *-locations.js + *.html', () => {
    const armaCands = getArmaDirectoryTileCandidates('everon');
    expect(armaCands[0].template).toBe('./data/maps/arma/everon/LODS/{z}/{x}/{y}/tile.jpg');
    expect(armaCands[0].probeUrl).toBe('./data/maps/arma/everon/LODS/5/0/0/tile.jpg');
    expect(armaCands[0].isEnfusionLods).toBe(true);
    expect(armaCands[0].zoomReverse).toBe(true);
    expect(armaCands.some((c) => c.template === './data/maps/arma/everon/{lod}/{x}/{z}/tile.jpg')).toBe(
      true,
    );
    expect(armaCands.some((c) => c.template === './data/maps/arma/everon/Web/{lod}/{x}/{z}/tile.jpg')).toBe(
      true,
    );
    expect(armaCands.some((c) => c.template === './data/maps/arma/Everon/LODS/{z}/{x}/{y}/tile.jpg')).toBe(
      true,
    );

    // InvertedY & zoomReverse (MAX_ZOOM = 5): Leaflet z=0 -> LOD 5, z=5 -> LOD 0, y=-1 -> 0
    expect(computeEnfusionLodsTileCoords({ z: 0, x: 0, y: -1 }, 12800, 5, 50)).toEqual({
      lod: 5,
      x: 0,
      y: 0,
    });
    expect(computeEnfusionLodsTileCoords({ z: 5, x: 48, y: -119 }, 12800, 5, 50)).toEqual({
      lod: 0,
      x: 48,
      y: 118,
    });
    expect(computeEnfusionLodsTileCoords({ z: 0, x: 99, y: -1 }, 12800, 5, 50)).toBeNull();

    // Arland (maxZoom: 4, referenceZoom: 5): Leaflet z=1 -> LOD 4 (1600m/tile), z=5 -> LOD 0 (100m/tile)
    expect(computeEnfusionLodsTileCoords({ z: 1, x: 0, y: -1 }, 4096, 5, 50, 4)).toEqual({
      lod: 4,
      x: 0,
      y: 0,
    });
    expect(computeEnfusionLodsTileCoords({ z: 5, x: 20, y: -21 }, 4096, 5, 50, 4)).toEqual({
      lod: 0,
      x: 20,
      y: 20,
    });

    // Verify ArmaReforgerMapCanvas has no missing-local-tiles banner and no crossOrigin on L.TileLayer
    const canvasSource = readFileSync(
      resolve(process.cwd(), 'src/components/ArmaReforgerMapCanvas.tsx'),
      'utf-8',
    );
    expect(canvasSource).not.toContain('لا توجد بلاطات محلية');
    expect(canvasSource).not.toContain('arma-missing-image-notice');
    expect(canvasSource).toContain('APL-SA: EnfusionMapMaker / reforger.recoil.org');

    // Parse EnfusionMapMaker locations.js safely without eval
    const sampleEveronJs = `
      var locVilleneuve = [2847.008, 6339.848];
      var resourceDepotFarm = [5009.537, 9964.422];
      var coastalBaseLamentin = [1062.89, 6047.846];
      var labeledTownLocations = [{ name: "Villeneuve", gameCoords: locVilleneuve }];
      var labeledResourceLocations = [{ name: "Farm", gameCoords: resourceDepotFarm }];
      var labeledMilitaryBaseLocations = [{ name: "Coastal Base Lamentin", gameCoords: coastalBaseLamentin }];
    `;
    const parsedJsPois = parseEnfusionLocationsJs(sampleEveronJs, 'everon');
    expect(parsedJsPois.length).toBe(3);
    expect(parsedJsPois[0]).toMatchObject({ nameEn: 'Villeneuve', kind: 'town', x: 2847, y: 6340 });
    expect(parsedJsPois[1]).toMatchObject({ kind: 'resource', x: 5010, y: 9964 });
    expect(parsedJsPois[2]).toMatchObject({
      nameEn: 'Coastal Base Lamentin',
      kind: 'base',
      x: 1063,
      y: 6048,
    });

    // Parse everon.html / arland.html bounds & tile template
    const sampleHtml = `
      var mapBounds = gameCoordsToBounds([0,0], [4000, 4000]);
      map = makeMap('LODS/{z}/{x}/{y}/tile.jpg', 1, mapBounds, 0.1, {});
    `;
    expect(parseEnfusionHtmlConfig(sampleHtml, 'arland')).toEqual({
      tileTemplate: './data/maps/arma/arland/LODS/{z}/{x}/{y}/tile.jpg',
      worldSizeMeters: 4000,
    });

    expect(
      formatEnfusionTileUrl('./data/maps/arma/everon/{lod}/{x}/{z}/tile.jpg', {
        z: 3,
        x: 5,
        y: 2,
      }),
    ).toBe('./data/maps/arma/everon/3/5/2/tile.jpg');

    expect(
      formatEnfusionTileUrl('./data/maps/everon/LODS/{z}/{x}/{y}/tile.jpg', {
        z: 2,
        x: 1,
        y: 3,
      }),
    ).toBe('./data/maps/everon/LODS/2/1/3/tile.jpg');
  });
});

describe('Everon Airfield Field Fixes: World Clamping, Runway ASL Smoothing, Hysteresis & Mobile Badges', () => {
  it('strictly clamps (M) and (T) within [0, worldSizeMeters] and keeps default (M)/(T) inland', () => {
    expect(clampGameCoordsToWorld('everon', 4500, 12855)).toEqual({ x: 4500, y: 12800 });
    expect(clampGameCoordsToWorld('everon', -35, 13010)).toEqual({ x: 0, y: 12800 });
    expect(clampGameCoordsToWorld('kolguyev', 12999, -20)).toEqual({ x: 12800, y: 0 });
    expect(clampGameCoordsToWorld('arland', 4500, 4200)).toEqual({ x: 4096, y: 4096 });

    for (const mapSpec of ARMA_TERRAIN_LIST) {
      expect(mapSpec.defaultMortar.x).toBeGreaterThanOrEqual(0);
      expect(mapSpec.defaultMortar.x).toBeLessThanOrEqual(mapSpec.worldSizeMeters);
      expect(mapSpec.defaultMortar.y).toBeGreaterThanOrEqual(0);
      expect(mapSpec.defaultMortar.y).toBeLessThanOrEqual(mapSpec.worldSizeMeters);
      expect(isPointOnLand(mapSpec.id, mapSpec.defaultMortar.x, mapSpec.defaultMortar.y)).toBe(true);
      expect(isPointOnLand(mapSpec.id, mapSpec.defaultTarget.x, mapSpec.defaultTarget.y)).toBe(true);
    }

    // Everon northern airfield tarmac stays on land (not sea 0m)
    expect(isPointOnLand('everon', 4850, 11850)).toBe(true);
    expect(sampleTerrainElevationM('everon', 4850, 11850)).toBeGreaterThan(5);
  });

  it('produces smooth graded ASL elevations along Everon Airfield runway and flags estimated vs manual ASL', () => {
    const samples: number[] = [];
    for (let i = 0; i <= 8; i += 1) {
      const t = i / 8;
      const x = 4480 + (5280 - 4480) * t;
      const y = 11860 + (11740 - 11860) * t;
      const detail = sampleTerrainElevationDetailed('everon', x, y);
      expect(detail.isEstimatedElevation).toBe(true);
      samples.push(detail.elevM);
    }

    for (let i = 1; i < samples.length; i += 1) {
      expect(Math.abs(samples[i] - samples[i - 1])).toBeLessThanOrEqual(6);
    }

    const estSol = calculateUnifiedMortarSolution({
      terrainId: 'everon',
      weaponId: 'm252_81mm',
      chargeRing: 1,
      chargeRingsEnabled: false,
      shellPreset: 'he',
      shellWeightKg: 4.5,
      mortarX: 4300,
      mortarY: 11300,
      targetX: 4950,
      targetY: 11800,
      windSpeedMs: 0,
      windDirectionDeg: 0,
      foLateralMeters: 0,
      foRangeMeters: 0,
    });
    expect(estSol.autoStatus.mortarElevIsEstimated).toBe(true);
    expect(estSol.autoStatus.targetElevIsEstimated).toBe(true);
    expect(estSol.terrainClearance.blocked).toBe(false);

    const manualSol = calculateUnifiedMortarSolution({
      terrainId: 'everon',
      weaponId: 'm252_81mm',
      chargeRing: 1,
      chargeRingsEnabled: false,
      shellPreset: 'he',
      shellWeightKg: 4.5,
      mortarX: 4300,
      mortarY: 11300,
      targetX: 4950,
      targetY: 11800,
      mortarElevationOverrideM: 18,
      targetElevationOverrideM: 18,
      windSpeedMs: 0,
      windDirectionDeg: 0,
      foLateralMeters: 0,
      foRangeMeters: 0,
    });
    expect(manualSol.autoStatus.mortarElevIsEstimated).toBe(false);
    expect(manualSol.autoStatus.targetElevIsEstimated).toBe(false);
  });

  it('keeps elevation strictly monotonic within a ring across 546m..1008m and applies sticky auto-ring while inside bounds', () => {
    const m252He = getWeaponShellSpec('m252_81mm', 'he');
    expect(pickOptimalChargeRing(m252He, 880, 1)).toBe(1);
    // Sticky Auto-Ring: stays on Ring 2 anywhere inside Ring 2 bounds [275..1600], switching only on exit
    expect(pickOptimalChargeRing(m252He, 860, 2)).toBe(2);
    expect(pickOptimalChargeRing(m252He, 780, 2)).toBe(2);
    // Exiting bounds downshifts/upshifts smoothly (250m -> Ring 0 [71..400], 450m exiting Ring 4 -> Ring 1, 1650m -> Ring 3)
    expect(pickOptimalChargeRing(m252He, 250, 2)).toBe(0);
    expect(pickOptimalChargeRing(m252He, 450, 4)).toBe(1);
    expect(pickOptimalChargeRing(m252He, 1650, 2)).toBe(3);

    // Smooth monotonic decrease along runway 546m..1008m inside Ring 2 on M252 M821
    let prevDeg = 90;
    for (let dist = 546; dist <= 1008; dist += 42) {
      const sol = calculateUnifiedMortarSolution({
        terrainId: 'everon',
        weaponId: 'm252_81mm',
        chargeRing: 2,
        chargeRingsEnabled: true,
        chargeAutoSelect: false,
        shellPreset: 'he',
        shellWeightKg: 4.5,
        mortarX: 4400,
        mortarY: 11800,
        targetX: 4400 + dist,
        targetY: 11800,
        mortarElevationOverrideM: 18,
        targetElevationOverrideM: 18,
        windSpeedMs: 0,
        windDirectionDeg: 0,
        foLateralMeters: 0,
        foRangeMeters: 0,
      });
      expect(sol.terrainClearance.blocked).toBe(false);
      expect(sol.finalElevationDeg).toBeLessThanOrEqual(prevDeg);
      prevDeg = sol.finalElevationDeg;
    }
  });

  it('wires mobile weapon/ammo/charge badge, Est. ASL indicator, 1-click inline ASL edit, and real-time drag throttling', () => {
    const wsSource = readFileSync(
      resolve(process.cwd(), 'src/components/ArmaReforgerWorkspace.tsx'),
      'utf-8',
    );
    expect(wsSource).toContain('data-testid="mobile-weapon-ammo-badge"');
    expect(wsSource).toContain('data-testid="telemetry-weapon-ammo-badge"');
    expect(wsSource).toContain("'موحد'");
    expect(wsSource).toContain("'تقديري ✎'");
    expect(wsSource).toContain('inline-asl-input-');
    expect(wsSource).toContain('prevChargeHysteresisRef');

    const canvasSource = readFileSync(
      resolve(process.cwd(), 'src/components/ArmaReforgerMapCanvas.tsx'),
      'utf-8',
    );
    expect(canvasSource).toContain('clampGameCoordsToWorld');
    expect(canvasSource).toContain('draggingPinRef');
    expect(canvasSource).toContain('scheduleThrottledDrag');
    expect(canvasSource).toContain('}, 40);');
    expect(canvasSource).toContain('overlapsAttributionBox');
    expect(canvasSource).toContain('mortarLabelAbove');

    expect(wsSource).toContain("? 'متفجر HE'");
    expect(wsSource).toContain('data-testid="arma-fullscreen-btn"');
    expect(wsSource).toContain('data-testid="arma-landmark-search"');
    expect(wsSource).toContain('dir="ltr"');
    expect(wsSource).not.toContain('نسخ نداء الهاون للراديو');
  });
});

describe('arma-reforger00 Engine Parity: exactAltitudeCorrectionMils, Distance Circles & Personal Calibration', () => {
  const baseShot = {
    terrainId: 'everon' as const,
    weaponId: 'm252_81mm' as const,
    chargeRing: 4 as const,
    chargeRingsEnabled: true,
    chargeAutoSelect: false,
    shellPreset: 'he' as const,
    shellWeightKg: 4.5,
    mortarX: 3000,
    mortarY: 5000,
    targetX: 3000,
    targetY: 6500,
    mortarElevationOverrideM: 100,
    targetElevationOverrideM: 100,
    windSpeedMs: 0,
    windDirectionDeg: 0,
    foLateralMeters: 0,
    foRangeMeters: 0,
  };

  it('computes exactAltitudeCorrectionMils cleanly near max range and flags unreachable steep uphill', () => {
    const hillMils = exactAltitudeCorrectionMils(1500, 100, 2900, 6400);
    const valleyMils = exactAltitudeCorrectionMils(1500, -100, 2900, 6400);
    expect(hillMils).not.toBeNull();
    expect(valleyMils).not.toBeNull();
    expect(hillMils!).toBeLessThan(0);
    expect(valleyMils!).toBeGreaterThan(0);

    // Near 2900m ring edge (2840m) with small +20m ΔH stays solvable without jumping/vanishing
    const nearEdge = calculateUnifiedMortarSolution({
      ...baseShot,
      targetY: 5000 + 2840,
      targetElevationOverrideM: 120,
    });
    expect(nearEdge.deltaHReachable).toBe(true);
    expect(nearEdge.elevationMils).toBeGreaterThanOrEqual(800);

    // Extreme uphill (+250m) at 2890m exceeds Ring 4 vacuum reach
    expect(exactAltitudeCorrectionMils(2890, 250, 2900, 6400)).toBeNull();
    const unreachable = calculateUnifiedMortarSolution({
      ...baseShot,
      targetY: 5000 + 2890,
      targetElevationOverrideM: 350,
    });
    expect(unreachable.deltaHReachable).toBe(false);
    expect(unreachable.inRange).toBe(false);
  });

  it('applies personal weapon calibration (Range %, Elevation offset mils, Min elevation lock) without altering zero-tuning baselines', () => {
    const zeroTuned = calculateUnifiedMortarSolution({
      ...baseShot,
      tuning: DEFAULT_WEAPON_TUNING,
    });
    const std = calculateUnifiedMortarSolution(baseShot);
    expect(zeroTuned.elevationMils).toBe(std.elevationMils);

    // +5% range makes 1575m evaluate at the exact standard 1500m elevation
    const scaledShot = calculateUnifiedMortarSolution({
      ...baseShot,
      targetY: 5000 + 1575,
      tuning: { rangeScalePct: 5, elevationOffsetMils: 0, minElevationLockDeg: 0 },
    });
    expect(scaledShot.elevationMils).toBe(std.elevationMils);
    expect(scaledShot.weaponMaxRangeMeters).toBe(Math.round(2900 * 1.05));

    // +10 mil elevation offset shifts quadrant elevation cleanly by +10 mils
    const offsetShot = calculateUnifiedMortarSolution({
      ...baseShot,
      tuning: { rangeScalePct: 0, elevationOffsetMils: 10, minElevationLockDeg: 0 },
    });
    expect(offsetShot.elevationMils).toBe(std.elevationMils + 10);

    // Min elevation lock (75°) flags shots requiring lower angles as out of lock range
    const lockOk = calculateUnifiedMortarSolution({
      ...baseShot,
      targetY: 5000 + 1400, // ~75.8°
      tuning: { rangeScalePct: 0, elevationOffsetMils: 0, minElevationLockDeg: 75 },
    });
    expect(lockOk.inRange).toBe(true);

    const lockBlocked = calculateUnifiedMortarSolution({
      ...baseShot,
      targetY: 5000 + 2500, // < 75°
      tuning: { rangeScalePct: 0, elevationOffsetMils: 0, minElevationLockDeg: 75 },
    });
    expect(lockBlocked.inRange).toBe(false);
    expect(lockBlocked.minElevationLockActive).toBe(true);
    expect(lockBlocked.displayElevationDeg).toBeGreaterThanOrEqual(75);
  });

  it('implements compass distance circle spacing/weights and renders Calibration tab + Distance Circle controls + LTR map wrapper', () => {
    expect(pickCircleStep(0.05, 0)).toBe(1000);
    expect(pickCircleStep(0.2, 0)).toBe(250);
    expect(pickCircleStep(0.05, 500)).toBe(500);
    expect(circleWeight(1000)).toBe('strong');
    expect(circleWeight(500)).toBe('medium');
    expect(circleWeight(250)).toBe('light');
    expect(circleRadii(500, 2000)).toEqual([500, 1000, 1500, 2000]);
    expect(pixelsPerMeter(256, 12800, 2)).toBeCloseTo(0.08, 6);

    const wsSource = readFileSync(
      resolve(process.cwd(), 'src/components/ArmaReforgerWorkspace.tsx'),
      'utf-8',
    );
    expect(wsSource).toContain('data-testid="arma-calibration-panel"');
    expect(wsSource).toContain('data-testid="cal-range-pct-input"');
    expect(wsSource).toContain('data-testid="cal-elev-offset-input"');
    expect(wsSource).toContain('data-testid="cal-min-lock-toggle"');
    expect(wsSource).toContain('data-testid="arma-distance-circles-toggle"');
    expect(wsSource).toContain('data-testid="arma-distance-step-select"');
    expect(wsSource).toContain('desktop-tab-${tabKey}');
    expect(wsSource).toContain('mobile-tab-${tabKey}');
    expect(wsSource).toContain("'calibration'");
    expect(wsSource).not.toContain('نسخ نداء الهاون للراديو');
  });
});




