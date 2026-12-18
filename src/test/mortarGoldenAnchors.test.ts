import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  doesPointOverlapAttributionBox,
  pickGridDetailLevels,
} from '../components/ArmaReforgerMapCanvas';
import {
  ARMA_REFORGER_MAPS,
  clampGameCoordsToWorld,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';
import {
  exactAltitudeCorrectionMils,
  LOCKED_MORTAR_TRUTH,
  LOCKED_TERRAIN_TRUTH,
  MORTAR_TRUTH_ATTRIBUTION,
} from '../data/mortarTruthConfig';
import { formatTotalLocationsBadge } from '../i18n';
import {
  calculateUnifiedMortarSolution,
  getWeaponShellSpec,
  type MortarChargeRing,
  pickOptimalChargeRing,
} from '../services/armaReforgerBallistics';

describe('Layer 1 Locked Source of Truth & Layer 3 Golden Anchors', () => {
  it('locks official terrain specs, Enfusion tile URLs, InvertedY, and 50m offset in one frozen config', () => {
    expect(LOCKED_TERRAIN_TRUTH.everon.worldSizeMeters).toBe(12800);
    expect(LOCKED_TERRAIN_TRUTH.everon.maxZoom).toBe(5);
    expect(LOCKED_TERRAIN_TRUTH.everon.tileTemplate).toBe(
      'https://reforger.recoil.org/map-tiles/everon/{z}/{x}/{y}/tile.jpg',
    );
    expect(LOCKED_TERRAIN_TRUTH.everon.invertY).toBe(true);
    expect(LOCKED_TERRAIN_TRUTH.everon.edgeToCenterOffsetMeters).toBe(50);

    expect(LOCKED_TERRAIN_TRUTH.kolguyev.worldSizeMeters).toBe(12800);
    expect(LOCKED_TERRAIN_TRUTH.kolguyev.maxZoom).toBe(5);
    expect(LOCKED_TERRAIN_TRUTH.kolguyev.tileFolder).toBe('cain');
    expect(LOCKED_TERRAIN_TRUTH.kolguyev.tileTemplate).toBe(
      'https://reforger.recoil.org/map-tiles/cain/{z}/{x}/{y}/tile.jpg',
    );
    expect(LOCKED_TERRAIN_TRUTH.kolguyev.edgeToCenterOffsetMeters).toBe(50);

    expect(LOCKED_TERRAIN_TRUTH.arland.worldSizeMeters).toBe(4096);
    expect(LOCKED_TERRAIN_TRUTH.arland.maxZoom).toBe(4);
    expect(LOCKED_TERRAIN_TRUTH.arland.tileTemplate).toBe(
      'https://reforger.recoil.org/map-tiles/arland/{z}/{x}/{y}/tile.jpg',
    );
    expect(LOCKED_TERRAIN_TRUTH.arland.edgeToCenterOffsetMeters).toBe(50);
    expect(MORTAR_TRUTH_ATTRIBUTION).toBe('APL-SA: EnfusionMapMaker / reforger.recoil.org');

    // Synced with runtime ARMA_REFORGER_MAPS
    expect(ARMA_REFORGER_MAPS.everon.worldSizeMeters).toBe(12800);
    expect(ARMA_REFORGER_MAPS.kolguyev.worldSizeMeters).toBe(12800);
    expect(ARMA_REFORGER_MAPS.arland.worldSizeMeters).toBe(4096);
  });

  it('strictly separates US M252 81mm (M67/6400) and RU 2B14 82mm (MPM-44M/6000) plus verified vs unverified shell weights', () => {
    const m252 = LOCKED_MORTAR_TRUTH.m252_81mm;
    const ru = LOCKED_MORTAR_TRUTH['2b14_82mm'];

    expect(m252.sightName).toBe('M67');
    expect(m252.milCircle).toBe(6400);
    expect(m252.minElevMils).toBe(800);
    expect(m252.maxElevMils).toBe(1515);
    expect(m252.shells.flare.weightKg).toBe(4.0);
    expect(m252.shells.flare.weightConfirmed).toBe(true);
    expect(m252.shells.smoke.weightKg).toBe(4.85);
    expect(m252.shells.smoke.weightConfirmed).toBe(true);
    expect(m252.shells.training?.weightKg).toBe(4.26);
    expect(m252.shells.training?.weightConfirmed).toBe(true);
    expect(m252.shells.he.weightConfirmed).toBe(false);
    expect(m252.shells.he.weightEditable).toBe(true);

    expect(ru.sightName).toBe('MPM-44M');
    expect(ru.milCircle).toBe(6000);
    expect(ru.minElevMils).toBe(748);
    expect(ru.maxElevMils).toBe(1415);
    expect(ru.shells.he.weightKg).toBe(3.1);
    expect(ru.shells.he.weightConfirmed).toBe(true);
    expect(ru.shells.flare.weightKg).toBe(3.51);
    expect(ru.shells.flare.weightConfirmed).toBe(true);
    expect(ru.shells.smoke.weightConfirmed).toBe(false);
    expect(ru.shells.smoke.weightEditable).toBe(true);
  });

  it('hits every US M252 81mm M821 HE golden anchor (Rings 1, 3, 4) within <= 1 mil at ΔH = 0', () => {
    const anchors = LOCKED_MORTAR_TRUTH.m252_81mm.shells.he.goldenAnchors!;
    for (const [ringStr, points] of Object.entries(anchors)) {
      const ring = Number(ringStr) as MortarChargeRing;
      for (const pt of points || []) {
        const sol = calculateUnifiedMortarSolution({
          terrainId: 'everon',
          weaponId: 'm252_81mm',
          chargeRing: ring,
          chargeRingsEnabled: true,
          chargeAutoSelect: false,
          shellPreset: 'he',
          shellWeightKg: 4.5,
          mortarX: 3000,
          mortarY: 5000,
          targetX: 3000 + pt.rangeM,
          targetY: 5000,
          mortarElevationOverrideM: 100,
          targetElevationOverrideM: 100,
          windSpeedMs: 0,
          windDirectionDeg: 0,
          foLateralMeters: 0,
          foRangeMeters: 0,
        });
        expect(Math.abs(sol.elevationMils - pt.mils)).toBeLessThanOrEqual(1);
        expect(Math.abs(sol.displayElevationDeg - pt.deg)).toBeLessThanOrEqual(0.2);
      }
    }
  });

  it('hits every RU 2B14 82mm O-832DU HE golden anchor (Rings 0..4) within <= 1 mil at ΔH = 0', () => {
    const anchors = LOCKED_MORTAR_TRUTH['2b14_82mm'].shells.he.goldenAnchors!;
    for (const [ringStr, points] of Object.entries(anchors)) {
      const ring = Number(ringStr) as MortarChargeRing;
      for (const pt of points || []) {
        const sol = calculateUnifiedMortarSolution({
          terrainId: 'everon',
          weaponId: '2b14_82mm',
          chargeRing: ring,
          chargeRingsEnabled: true,
          chargeAutoSelect: false,
          shellPreset: 'he',
          shellWeightKg: 3.1,
          mortarX: 3000,
          mortarY: 5000,
          targetX: 3000 + pt.rangeM,
          targetY: 5000,
          mortarElevationOverrideM: 100,
          targetElevationOverrideM: 100,
          windSpeedMs: 0,
          windDirectionDeg: 0,
          foLateralMeters: 0,
          foRangeMeters: 0,
        });
        expect(Math.abs(sol.elevationMils - pt.mils)).toBeLessThanOrEqual(1);
        expect(Math.abs(sol.displayElevationDeg - pt.deg)).toBeLessThanOrEqual(0.2);
      }
    }
  });

  it('preserves exactAltitudeCorrectionMils physical response and keeps sticky Auto-Ring inside active bounds', () => {
    const up = exactAltitudeCorrectionMils(1500, 100, 2900, 6400);
    const down = exactAltitudeCorrectionMils(1500, -100, 2900, 6400);
    expect(up).not.toBeNull();
    expect(down).not.toBeNull();
    expect(up!).toBeLessThan(0);
    expect(down!).toBeGreaterThan(0);

    const ru = getWeaponShellSpec('2b14_82mm', 'he');
    expect(pickOptimalChargeRing(ru, 500, 1)).toBe(1);
    expect(pickOptimalChargeRing(ru, 890, 1)).toBe(1);
    expect(pickOptimalChargeRing(ru, 950, 1)).toBe(2);
    expect(pickOptimalChargeRing(ru, 450, 2)).toBe(2);
    expect(pickOptimalChargeRing(ru, 200, 2)).toBe(0);
    expect(pickOptimalChargeRing(ru, 350, 4)).toBe(0);
    expect(pickOptimalChargeRing(ru, 600, 3)).toBe(3);
    expect(pickOptimalChargeRing(ru, 1900, 3)).toBe(4);
  });

  it('clamps coordinates to exact map bounds, grades Everon airfield tarmac smoothly, and enables 10m zoom grid', () => {
    expect(clampGameCoordsToWorld('everon', -25, 13050)).toEqual({ x: 0, y: 12800 });
    expect(clampGameCoordsToWorld('arland', 5000, -10)).toEqual({ x: 4096, y: 0 });

    // Sample across Everon airfield runway corridor & apron — continuous graded tarmac with no sudden 20m cliff
    const a = sampleTerrainElevationM('everon', 4500, 11850);
    const b = sampleTerrainElevationM('everon', 4750, 11850);
    const c = sampleTerrainElevationM('everon', 5000, 11850);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(4);
    expect(Math.abs(b - c)).toBeLessThanOrEqual(4);

    // Zoom-adaptive grid & widened Arland attribution guard
    expect(pickGridDetailLevels(1.5, 4096)).toEqual({
      show100m: false,
      show10m: false,
      labelEveryMeters: 1000,
    });
    expect(pickGridDetailLevels(2.5, 12800)).toEqual({
      show100m: true,
      show10m: false,
      labelEveryMeters: 1000,
    });
    expect(pickGridDetailLevels(4.5, 4096)).toEqual({
      show100m: true,
      show10m: true,
      labelEveryMeters: 1000,
    });
    expect(doesPointOverlapAttributionBox({ x: 520, y: 510 }, { x: 800, y: 560 })).toBe(true);
    expect(doesPointOverlapAttributionBox({ x: 100, y: 510 }, { x: 800, y: 560 })).toBe(false);
  });

  it('verifies UI safety invariants: Charge Rings OFF default, hidden Admin, zero CRS.Simple leaks, 7th wide card & Arabic pluralization', () => {
    const ws = readFileSync(resolve(process.cwd(), 'src/components/ArmaReforgerWorkspace.tsx'), 'utf8');
    const hdr = readFileSync(resolve(process.cwd(), 'src/components/Header.tsx'), 'utf8');
    const gd = readFileSync(resolve(process.cwd(), 'src/components/GamesDirectoryPage.tsx'), 'utf8');
    const gdet = readFileSync(resolve(process.cwd(), 'src/components/GameDetailsPage.tsx'), 'utf8');

    expect(ws).toContain('useState<boolean>(false)');
    expect(ws).not.toContain('نسخ نداء الهاون للراديو');
    expect(hdr).not.toContain("route: 'admin'");
    expect(gd).toContain('games-wide-featured-card');
    expect(gd).not.toContain('CRS.Simple');
    expect(gdet).not.toContain('CRS.Simple');

    expect(formatTotalLocationsBadge(10324, 'ar')).toBe('10,324 موقعاً');
    expect(formatTotalLocationsBadge(10324, 'en')).toBe('10,324 Locations');
    expect(formatTotalLocationsBadge(15, 'ar')).toBe('15 موقعاً');
    expect(formatTotalLocationsBadge(100, 'ar')).toBe('100 موقع');
  });
});
