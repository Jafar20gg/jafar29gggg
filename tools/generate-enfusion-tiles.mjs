import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ARMA_REFORGER_MAPS,
  sampleTerrainElevationM,
} from '../src/data/armaReforgerMaps.ts';

const MAPS_DIR = resolve(process.cwd(), 'public/data/maps');

function writeEnfusionLocationsJson(terrainId) {
  const spec = ARMA_REFORGER_MAPS[terrainId];
  const outDir = resolve(MAPS_DIR, terrainId);
  mkdirSync(outDir, { recursive: true });

  const towns = spec.pois
    .filter(
      (p) =>
        p.kind === 'town' ||
        p.kind === 'airfield' ||
        p.kind === 'harbor' ||
        p.kind === 'peak',
    )
    .map((p) => ({
      id: p.id,
      name: p.nameEn,
      nameAr: p.nameAr,
      kind: p.kind,
      gameCoords: [p.x, p.y],
      elevM: sampleTerrainElevationM(terrainId, p.x, p.y),
    }));

  const bases = spec.pois
    .filter((p) => p.kind === 'base' || p.kind === 'valley')
    .map((p) => ({
      id: p.id,
      name: p.nameEn,
      nameAr: p.nameAr,
      kind: p.kind,
      gameCoords: [p.x, p.y],
      elevM: sampleTerrainElevationM(terrainId, p.x, p.y),
    }));

  const payload = {
    sourceReference: 'https://github.com/nickludlam/EnfusionMapMaker',
    terrainId,
    name: spec.nameEn,
    nameAr: spec.nameAr,
    worldBoundsMeters: [
      [0, 0],
      [spec.worldSizeMeters, spec.worldSizeMeters],
    ],
    staticImageCandidates: [
      `./data/maps/${terrainId}.webp`,
      `./data/maps/${terrainId}.png`,
    ],
    labeledTownLocations: towns,
    labeledMilitaryBaseLocations: bases,
  };

  writeFileSync(
    resolve(outDir, `${terrainId}-locations.json`),
    JSON.stringify(payload, null, 2),
    'utf-8',
  );
}

for (const terrainId of ['everon', 'arland', 'kolguyev']) {
  writeEnfusionLocationsJson(terrainId);
  console.log(`Synced EnfusionMapMaker locations JSON for ${terrainId}`);
}

// Remove any legacy mock SVG map files if present
for (const oldFile of [
  'everon.svg',
  'everon_sat.svg',
  'everon_dark.svg',
  'arland.svg',
  'arland_sat.svg',
  'arland_dark.svg',
  'kolguyev.svg',
  'kolguyev_sat.svg',
  'kolguyev_dark.svg',
]) {
  const full = resolve(MAPS_DIR, oldFile);
  if (existsSync(full)) {
    rmSync(full, { force: true });
  }
}
