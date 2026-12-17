import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ARMA_REFORGER_MAPS,
  ARMA_TERRAIN_LIST,
  formatArmaGridCoord,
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
  computeEnfusionLodsTileCoords,
  gameCoordsToLatLng,
  latLngToGameCoords,
} from '../components/ArmaReforgerMapCanvas';
import {
  calculateUnifiedMortarSolution,
  getEstimatedMaxRangeKm,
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

    // Metric grid coordinate formatting
    const grid = formatArmaGridCoord(4750, 7020);
    expect(grid.easting4).toBe('0475');
    expect(grid.northing4).toBe('0702');
  });
});

describe('Unified Mortar Ballistics Engine (M252 = 2B14, Charge 0..4, Shell Weight, ΔH, Wind, FO)', () => {
  const baseInput = {
    terrainId: 'everon' as const,
    weaponId: '2b14_82mm' as const,
    chargeRing: 1 as const,
    shellWeightKg: 4.2,
    mortarX: 4750,
    mortarY: 7020,
    targetX: 5750,
    targetY: 8020,
    windSpeedMs: 0,
    windDirectionDeg: 0,
    foLateralMeters: 0,
    foRangeMeters: 0,
  };

  it('guarantees full ballistic parity across US M252 (81mm), RU 2B14 (82mm), and Charge Rings 0..4 without Out-of-Range locks', () => {
    const sol2b14 = calculateUnifiedMortarSolution({ ...baseInput, weaponId: '2b14_82mm' });
    const solM252 = calculateUnifiedMortarSolution({ ...baseInput, weaponId: 'm252_81mm' });
    expect(solM252.displayElevationDeg).toBe(sol2b14.displayElevationDeg);
    expect(solM252.displayAzimuthDeg).toBe(sol2b14.displayAzimuthDeg);
    expect(solM252.rangeMeters).toBe(sol2b14.rangeMeters);
    expect(solM252.tofSeconds).toBe(sol2b14.tofSeconds);
    expect(solM252.inRange).toBe(true);

    for (const ring of UNIFIED_CHARGE_RINGS) {
      const solRing = calculateUnifiedMortarSolution({ ...baseInput, chargeRing: ring });
      expect(solRing.finalElevationDeg).toBe(sol2b14.finalElevationDeg);
      expect(solRing.finalAzimuthDeg).toBe(sol2b14.finalAzimuthDeg);
      expect(solRing.inRange).toBe(true);
    }

    // Extreme cross-island diagonal shot (~17km) still solves smoothly without Out of Range error
    const longShot = calculateUnifiedMortarSolution({
      ...baseInput,
      mortarX: 500,
      mortarY: 500,
      targetX: 12300,
      targetY: 12300,
    });
    expect(longShot.inRange).toBe(true);
    expect(longShot.finalElevationDeg).toBeGreaterThanOrEqual(45);
    expect(longShot.finalElevationDeg).toBeLessThanOrEqual(88);
  });

  it('varies distance reach, arc elevation, and TOF solely by shell weight (2.8 vs 4.2 vs 5.6 kg)', () => {
    expect(getEstimatedMaxRangeKm(2.8)).toBeGreaterThan(getEstimatedMaxRangeKm(4.2));
    expect(getEstimatedMaxRangeKm(4.2)).toBeGreaterThan(getEstimatedMaxRangeKm(5.6));

    const flare = calculateUnifiedMortarSolution({ ...baseInput, shellWeightKg: 2.8 });
    const he = calculateUnifiedMortarSolution({ ...baseInput, shellWeightKg: 4.2 });
    const smoke = calculateUnifiedMortarSolution({ ...baseInput, shellWeightKg: 5.6 });

    expect(flare.tofSeconds).toBeLessThan(he.tofSeconds);
    expect(he.tofSeconds).toBeLessThan(smoke.tofSeconds);
    expect(flare.finalElevationDeg).not.toBe(he.finalElevationDeg);
    expect(he.finalElevationDeg).not.toBe(smoke.finalElevationDeg);

    // Custom modded shell weight (kg) smoothly interpolates between 2.0 and 8.0 kg
    const lightMod = calculateUnifiedMortarSolution({ ...baseInput, shellWeightKg: 2.3 });
    const heavyMod = calculateUnifiedMortarSolution({ ...baseInput, shellWeightKg: 7.4 });
    expect(lightMod.tofSeconds).toBeLessThan(heavyMod.tofSeconds);
    expect(getEstimatedMaxRangeKm(2.3)).toBeGreaterThan(getEstimatedMaxRangeKm(7.4));
  });

  it('applies ΔH = Target - Mortar accurately for uphill peaks (+) and downhill valleys (-)', () => {
    const flat = calculateUnifiedMortarSolution({
      ...baseInput,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 100,
    });
    const uphill = calculateUnifiedMortarSolution({
      ...baseInput,
      mortarElevationOverrideM: 100,
      targetElevationOverrideM: 350, // +250m peak
    });
    const downhill = calculateUnifiedMortarSolution({
      ...baseInput,
      mortarElevationOverrideM: 300,
      targetElevationOverrideM: 40, // -260m lake/valley
    });

    expect(flat.deltaHMeters).toBe(0);
    expect(uphill.deltaHMeters).toBe(250);
    expect(uphill.finalElevationDeg).toBeGreaterThan(flat.finalElevationDeg);
    expect(downhill.deltaHMeters).toBe(-260);
    expect(downhill.finalElevationDeg).toBeLessThan(flat.finalElevationDeg);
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
      shellWeightKg: 4.2,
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
      shellWeightKg: 4.2,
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
      shellWeightKg: 4.2,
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



