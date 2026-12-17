import type { ArmaLandmarkPoi, ArmaTerrainId } from '../data/armaReforgerMaps';

export interface ArmaCatalogLayers {
  contourLines: boolean;
  hillshade: boolean;
  slope: boolean;
  roadNetwork: boolean;
  waterLevels: boolean;
}

export interface ArmaOriginOffset {
  x: number;
  y: number;
}

export interface ArmaCatalogEntry {
  id: string;
  officialId?: ArmaTerrainId;
  name: string;
  nameAr?: string;
  author: string;
  sizeKm: number;
  worldSizeMeters: number;
  originOffset: ArmaOriginOffset;
  invertY: boolean;
  gridSizeMeters: number;
  landAreaKm2?: number;
  localImageUrl?: string;
  tileUrlTemplate?: string;
  calibratedPois?: ArmaLandmarkPoi[];
  layers: ArmaCatalogLayers;
  importedAt: number;
}

const CATALOG_STORAGE_KEY = 'atlas_arma_map_catalog_v2';
export const ARMA_CATALOG_EVENT = 'atlas-arma-catalog-updated';

export const DEFAULT_ARMA_CATALOG: ArmaCatalogEntry[] = [
  {
    id: 'everon',
    officialId: 'everon',
    name: 'Everon',
    nameAr: 'إيفرون (Everon)',
    author: 'Bohemia Interactive',
    sizeKm: 12.8,
    worldSizeMeters: 12800,
    originOffset: { x: 0, y: 0 },
    invertY: false,
    gridSizeMeters: 1000,
    landAreaKm2: 51,
    localImageUrl: './data/maps/everon.png',
    layers: {
      contourLines: true,
      hillshade: true,
      slope: true,
      roadNetwork: true,
      waterLevels: true,
    },
    importedAt: 0,
  },
  {
    id: 'arland',
    officialId: 'arland',
    name: 'Arland',
    nameAr: 'أرلاند (Arland)',
    author: 'Bohemia Interactive',
    sizeKm: 4.096,
    worldSizeMeters: 4096,
    originOffset: { x: 0, y: 0 },
    invertY: false,
    gridSizeMeters: 1000,
    landAreaKm2: 10,
    localImageUrl: './data/maps/arland.png',
    layers: {
      contourLines: true,
      hillshade: true,
      slope: true,
      roadNetwork: true,
      waterLevels: true,
    },
    importedAt: 0,
  },
  {
    id: 'kolguyev',
    officialId: 'kolguyev',
    name: 'Kolguyev (1.6)',
    nameAr: 'كولغوييف (تحديث 1.6)',
    author: 'Bohemia Interactive',
    sizeKm: 12.8,
    worldSizeMeters: 12800,
    originOffset: { x: 0, y: 0 },
    invertY: false,
    gridSizeMeters: 1000,
    landAreaKm2: 50,
    localImageUrl: './data/maps/kolguyev.png',
    layers: {
      contourLines: true,
      hillshade: true,
      slope: true,
      roadNetwork: true,
      waterLevels: true,
    },
    importedAt: 0,
  },
];

function matchOfficialId(rawIdOrName: string): ArmaTerrainId | undefined {
  const s = rawIdOrName.toLowerCase().trim();
  if (s.includes('everon')) return 'everon';
  if (s.includes('arland')) return 'arland';
  if (s.includes('kolguyev') || s.includes('kolgujev')) return 'kolguyev';
  return undefined;
}

function parseNumberOrMetric(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const m = val.match(/(-?\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function extractPositiveSizeKm(rec: Record<string, unknown>, fallbackKm: number): number {
  const kmCandidates = [
    rec.sizeKm,
    rec.size_km,
    rec.worldSizeKm,
    rec.world_size_km,
    rec.mapSizeKm,
    rec.sideKm,
    rec.km,
  ];
  for (const cand of kmCandidates) {
    const n = parseNumberOrMetric(cand);
    if (n !== null && n > 0) {
      return n > 100 ? Number((n / 1000).toFixed(3)) : Number(n.toFixed(3));
    }
  }

  const mCandidates = [
    rec.worldSizeMeters,
    rec.worldSize,
    rec.sizeMeters,
    rec.size_m,
    rec.size,
    rec.width,
  ];
  for (const cand of mCandidates) {
    const n = parseNumberOrMetric(cand);
    if (n !== null && n > 0) {
      return n > 100 ? Number((n / 1000).toFixed(3)) : Number(n.toFixed(3));
    }
  }

  // EnfusionMapMaker worldBoundsMeters: [[minX, minY], [maxX, maxY]]
  if (Array.isArray(rec.worldBoundsMeters) && rec.worldBoundsMeters.length >= 2) {
    const upper = rec.worldBoundsMeters[1];
    if (Array.isArray(upper) && upper.length >= 1) {
      const n = parseNumberOrMetric(upper[0]);
      if (n !== null && n > 0) {
        return n > 100 ? Number((n / 1000).toFixed(3)) : Number(n.toFixed(3));
      }
    }
  }

  if (Array.isArray(rec.dimensions) && rec.dimensions.length > 0) {
    const n = parseNumberOrMetric(rec.dimensions[0]);
    if (n !== null && n > 0) {
      return n > 100 ? Number((n / 1000).toFixed(3)) : Number(n.toFixed(3));
    }
  }

  return fallbackKm;
}

function extractOriginOffset(
  rec: Record<string, unknown>,
  fallback: ArmaOriginOffset,
): ArmaOriginOffset {
  const raw = rec.originOffset ?? rec.origin_offset ?? rec.offset;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const x = parseNumberOrMetric(obj.x ?? obj[0]);
    const y = parseNumberOrMetric(obj.y ?? obj[1]);
    return {
      x: x !== null ? Math.round(x) : fallback.x,
      y: y !== null ? Math.round(y) : fallback.y,
    };
  }
  if (Array.isArray(raw) && raw.length >= 2) {
    const x = parseNumberOrMetric(raw[0]);
    const y = parseNumberOrMetric(raw[1]);
    return {
      x: x !== null ? Math.round(x) : fallback.x,
      y: y !== null ? Math.round(y) : fallback.y,
    };
  }
  return fallback;
}

function extractPoisFromRecord(
  rec: Record<string, unknown>,
  idPrefix: string,
): ArmaLandmarkPoi[] | undefined {
  const combined: ArmaLandmarkPoi[] = [];

  const pushLocArray = (arr: unknown, defaultKind: ArmaLandmarkPoi['kind']) => {
    if (!Array.isArray(arr)) return;
    arr.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const item = rawItem as Record<string, unknown>;
      const nameEn = String(
        item.nameEn || item.name || item.title || item.label || `POI ${idx + 1}`,
      ).trim();
      const nameAr = String(item.nameAr || nameEn).trim();

      let x: number | null = null;
      let y: number | null = null;

      if (Array.isArray(item.gameCoords) && item.gameCoords.length >= 2) {
        x = parseNumberOrMetric(item.gameCoords[0]);
        y = parseNumberOrMetric(item.gameCoords[1]);
      } else if (Array.isArray(item.coords) && item.coords.length >= 2) {
        x = parseNumberOrMetric(item.coords[0]);
        y = parseNumberOrMetric(item.coords[1]);
      } else if (Array.isArray(item.position) && item.position.length >= 2) {
        x = parseNumberOrMetric(item.position[0]);
        // Enfusion [X, ElevY, Z] vs 2D [X, Y]
        y = parseNumberOrMetric(item.position.length >= 3 ? item.position[2] : item.position[1]);
      } else {
        x = parseNumberOrMetric(item.x ?? item.lng ?? item.easting);
        y = parseNumberOrMetric(item.y ?? item.z ?? item.lat ?? item.northing);
      }

      if (x === null || y === null) return;
      const buildingH = parseNumberOrMetric(item.buildingHeightM ?? item.roofHeight);

      combined.push({
        id: String(item.id || `${idPrefix}_poi_${idx}`),
        nameEn,
        nameAr,
        kind:
          item.kind === 'town' ||
          item.kind === 'airfield' ||
          item.kind === 'peak' ||
          item.kind === 'base' ||
          item.kind === 'harbor' ||
          item.kind === 'valley'
            ? item.kind
            : defaultKind,
        x: Math.round(x),
        y: Math.round(y),
        ...(buildingH !== null && buildingH > 0 ? { buildingHeightM: Math.round(buildingH) } : {}),
      });
    });
  };

  pushLocArray(rec.labeledTownLocations, 'town');
  pushLocArray(rec.labeledMilitaryBaseLocations, 'base');
  pushLocArray(rec.pois ?? rec.locations ?? rec.markers ?? rec.zones, 'town');

  return combined.length > 0 ? combined : undefined;
}

function hasLayerFlag(
  layersObj: Record<string, unknown> | null,
  layerArr: string[],
  rootObj: Record<string, unknown>,
  keys: string[],
  arrNeedles: string[],
  fallback: boolean,
): boolean {
  for (const k of keys) {
    if (layersObj && k in layersObj && typeof layersObj[k] === 'boolean') {
      return layersObj[k] as boolean;
    }
    if (layersObj && k in layersObj && layersObj[k] && typeof layersObj[k] === 'object') {
      const nested = layersObj[k] as Record<string, unknown>;
      if (typeof nested.available === 'boolean') return nested.available;
      if (typeof nested.enabled === 'boolean') return nested.enabled;
      return true;
    }
    if (k in rootObj && typeof rootObj[k] === 'boolean') {
      return rootObj[k] as boolean;
    }
  }
  if (layerArr.length > 0) {
    return layerArr.some((item) => arrNeedles.some((needle) => item.includes(needle)));
  }
  return fallback;
}

export interface ParsedCatalogResult {
  ok: boolean;
  entries: ArmaCatalogEntry[];
  matchedOfficialCount: number;
  error?: string;
}

/**
 * Parses TacOps Map Catalog JSON, Atlas calibration.json, ARMOZE-Map-Editor calibration JSON,
 * and EnfusionMapMaker location/LODS exports locally.
 */
export function parseArmaMapCatalogJson(
  rawText: string,
  fallbackTerrainId?: ArmaTerrainId,
): ParsedCatalogResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { ok: false, entries: [], matchedOfficialCount: 0, error: 'Empty JSON payload.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, entries: [], matchedOfficialCount: 0, error: 'Invalid JSON syntax.' };
  }

  let rawItems: Array<{ keyHint?: string; data: Record<string, unknown> }> = [];
  if (Array.isArray(parsed)) {
    rawItems = parsed
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((data) => ({ data }));
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const list = obj.maps || obj.terrains || obj.data || obj.items;
    if (Array.isArray(list)) {
      rawItems = list
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((data) => ({ data }));
    } else if (
      'worldSize' in obj ||
      'worldSizeMeters' in obj ||
      'originOffset' in obj ||
      'invertY' in obj ||
      'gridSize' in obj ||
      'worldBoundsMeters' in obj ||
      'labeledTownLocations' in obj ||
      'labeledMilitaryBaseLocations' in obj ||
      'pois' in obj ||
      'markers' in obj ||
      'zones' in obj
    ) {
      // Single-map ARMOZE-Map-Editor or EnfusionMapMaker JSON object
      rawItems = [{ keyHint: fallbackTerrainId, data: obj }];
    } else {
      rawItems = Object.entries(obj)
        .filter(([, v]) => Boolean(v && typeof v === 'object' && !Array.isArray(v)))
        .map(([keyHint, v]) => ({ keyHint, data: v as Record<string, unknown> }));
    }
  }

  if (rawItems.length === 0) {
    return {
      ok: false,
      entries: [],
      matchedOfficialCount: 0,
      error: 'No map or calibration records found in JSON.',
    };
  }

  const now = Date.now();
  const entries: ArmaCatalogEntry[] = [];
  const seenIds = new Set<string>();
  let matchedOfficialCount = 0;

  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const { keyHint, data } = rawItems[idx];
    const fallbackDef = fallbackTerrainId
      ? DEFAULT_ARMA_CATALOG.find((d) => d.officialId === fallbackTerrainId)
      : undefined;

    const rawId = String(
      data.id || data.slug || data.terrainId || keyHint || data.name || data.mapName || '',
    ).trim();
    const rawName = String(
      data.name ||
        data.mapName ||
        data.title ||
        data.terrainName ||
        fallbackDef?.name ||
        keyHint ||
        `Map ${idx + 1}`,
    ).trim();

    const officialId = matchOfficialId(rawId) || matchOfficialId(rawName) || fallbackTerrainId;
    const id = officialId || rawId.toLowerCase().replace(/[^a-z0-9_]+/g, '_') || `map_${idx}`;

    if (seenIds.has(id)) continue;
    seenIds.add(id);
    if (officialId) matchedOfficialCount += 1;

    const officialDefault = officialId
      ? DEFAULT_ARMA_CATALOG.find((d) => d.officialId === officialId)
      : undefined;

    const author = String(
      data.author ||
        data.creator ||
        data.authorName ||
        data.by ||
        data.publisher ||
        officialDefault?.author ||
        'Community Author',
    ).trim();

    const sizeKm = extractPositiveSizeKm(data, officialDefault?.sizeKm ?? 10);
    const worldSizeMeters = Math.max(500, Math.round(sizeKm * 1000));
    const originOffset = extractOriginOffset(
      data,
      officialDefault?.originOffset ?? { x: 0, y: 0 },
    );
    const invertY =
      typeof data.invertY === 'boolean'
        ? data.invertY
        : typeof data.invert_y === 'boolean'
        ? data.invert_y
        : officialDefault?.invertY ?? false;
    const parsedGrid = parseNumberOrMetric(data.gridSize ?? data.gridSizeMeters ?? data.grid_size);
    const gridSizeMeters =
      parsedGrid !== null && parsedGrid >= 100
        ? Math.round(parsedGrid)
        : officialDefault?.gridSizeMeters ?? 1000;

    const areaVal = parseNumberOrMetric(data.landAreaKm2 ?? data.areaKm2 ?? data.area);

    const tileUrlTemplate =
      typeof data.tileTemplate === 'string'
        ? data.tileTemplate.trim()
        : typeof data.tileUrlTemplate === 'string'
        ? data.tileUrlTemplate.trim()
        : undefined;

    const calibratedPois = extractPoisFromRecord(data, id);

    const rawLayers = data.layers ?? data.availableLayers ?? data.features;
    const layersObj =
      rawLayers && typeof rawLayers === 'object' && !Array.isArray(rawLayers)
        ? (rawLayers as Record<string, unknown>)
        : null;
    const layerArr = Array.isArray(rawLayers)
      ? rawLayers.map((x) => String(x).toLowerCase())
      : [];

    const layers: ArmaCatalogLayers = {
      contourLines: hasLayerFlag(
        layersObj,
        layerArr,
        data,
        ['contourLines', 'contour_lines', 'contours', 'contour', 'hasContours'],
        ['contour'],
        officialDefault?.layers.contourLines ?? true,
      ),
      hillshade: hasLayerFlag(
        layersObj,
        layerArr,
        data,
        ['hillshade', 'hill_shade', 'hillShade', 'hasHillshade'],
        ['hillshade', 'shade'],
        officialDefault?.layers.hillshade ?? true,
      ),
      slope: hasLayerFlag(
        layersObj,
        layerArr,
        data,
        ['slope', 'slopeAnalysis', 'slope_analysis', 'hasSlope'],
        ['slope'],
        officialDefault?.layers.slope ?? false,
      ),
      roadNetwork: hasLayerFlag(
        layersObj,
        layerArr,
        data,
        ['roadNetwork', 'road_network', 'roads', 'hasRoads'],
        ['road'],
        officialDefault?.layers.roadNetwork ?? true,
      ),
      waterLevels: hasLayerFlag(
        layersObj,
        layerArr,
        data,
        ['waterLevels', 'water_levels', 'water', 'bathymetry', 'hasWater'],
        ['water'],
        officialDefault?.layers.waterLevels ?? true,
      ),
    };

    entries.push({
      id,
      ...(officialId ? { officialId } : {}),
      name: rawName,
      ...(typeof data.nameAr === 'string'
        ? { nameAr: data.nameAr }
        : officialDefault?.nameAr
        ? { nameAr: officialDefault.nameAr }
        : {}),
      author,
      sizeKm,
      worldSizeMeters,
      originOffset,
      invertY,
      gridSizeMeters,
      ...(areaVal !== null && areaVal > 0
        ? { landAreaKm2: areaVal }
        : officialDefault?.landAreaKm2
        ? { landAreaKm2: officialDefault.landAreaKm2 }
        : {}),
      ...(officialDefault?.localImageUrl ? { localImageUrl: officialDefault.localImageUrl } : {}),
      ...(tileUrlTemplate ? { tileUrlTemplate } : {}),
      ...(calibratedPois ? { calibratedPois } : {}),
      layers,
      importedAt: now,
    });
  }

  return { ok: true, entries, matchedOfficialCount };
}

function normalizeEntry(item: Partial<ArmaCatalogEntry>): ArmaCatalogEntry {
  const officialId = item.officialId || (item.id ? matchOfficialId(item.id) : undefined);
  const def = officialId
    ? DEFAULT_ARMA_CATALOG.find((d) => d.officialId === officialId)
    : undefined;
  return {
    id: officialId || item.id || 'custom_map',
    ...(officialId ? { officialId } : {}),
    name: item.name || def?.name || 'Custom Terrain',
    ...(item.nameAr || def?.nameAr ? { nameAr: item.nameAr || def?.nameAr } : {}),
    author: item.author || def?.author || 'Bohemia Interactive',
    sizeKm: item.sizeKm || def?.sizeKm || 12.8,
    worldSizeMeters: item.worldSizeMeters || def?.worldSizeMeters || 12800,
    originOffset: item.originOffset || def?.originOffset || { x: 0, y: 0 },
    invertY: typeof item.invertY === 'boolean' ? item.invertY : def?.invertY ?? false,
    gridSizeMeters: item.gridSizeMeters || def?.gridSizeMeters || 1000,
    ...(item.landAreaKm2 || def?.landAreaKm2
      ? { landAreaKm2: item.landAreaKm2 || def?.landAreaKm2 }
      : {}),
    ...(item.localImageUrl || def?.localImageUrl
      ? { localImageUrl: item.localImageUrl || def?.localImageUrl }
      : {}),
    ...(item.tileUrlTemplate ? { tileUrlTemplate: item.tileUrlTemplate } : {}),
    ...(item.calibratedPois ? { calibratedPois: item.calibratedPois } : {}),
    layers: item.layers || def?.layers || DEFAULT_ARMA_CATALOG[0].layers,
    importedAt: item.importedAt ?? 0,
  };
}

export function loadArmaCatalog(): ArmaCatalogEntry[] {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return DEFAULT_ARMA_CATALOG;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_ARMA_CATALOG;
    return (parsed as Partial<ArmaCatalogEntry>[]).map(normalizeEntry);
  } catch {
    return DEFAULT_ARMA_CATALOG;
  }
}

export function saveArmaCatalog(incoming: ArmaCatalogEntry[]): ArmaCatalogEntry[] {
  const byId = new Map<string, ArmaCatalogEntry>();
  for (const base of loadArmaCatalog()) byId.set(base.id, base);
  for (const item of incoming) {
    const key = item.officialId || item.id;
    const prev = byId.get(key);
    byId.set(
      key,
      normalizeEntry(prev ? { ...prev, ...item, id: key, officialId: prev.officialId } : item),
    );
  }
  const merged = Array.from(byId.values());
  try {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(merged));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ARMA_CATALOG_EVENT, { detail: merged }));
    }
  } catch {
    // Ignore storage quota errors
  }
  return merged;
}

export function resetArmaCatalogToDefault(): ArmaCatalogEntry[] {
  try {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(DEFAULT_ARMA_CATALOG));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(ARMA_CATALOG_EVENT, { detail: DEFAULT_ARMA_CATALOG }),
      );
    }
  } catch {
    // Ignore
  }
  return DEFAULT_ARMA_CATALOG;
}

export function getCalibratedCatalogForTerrain(terrainId: ArmaTerrainId): ArmaCatalogEntry {
  const catalog = loadArmaCatalog();
  return normalizeEntry(
    catalog.find((c) => c.officialId === terrainId || c.id === terrainId) ||
      DEFAULT_ARMA_CATALOG.find((d) => d.id === terrainId) ||
      DEFAULT_ARMA_CATALOG[0],
  );
}

/**
 * Hydrates default calibration from public/data/maps/calibration.json if available
 * and no newer local calibration override was saved by the Owner.
 */
export async function hydrateCatalogFromPublicCalibration(): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  try {
    const hasLocalEdits = Boolean(localStorage.getItem(CATALOG_STORAGE_KEY));
    if (hasLocalEdits) return;
    const res = await fetch('./data/maps/calibration.json', { cache: 'no-store' });
    if (!res.ok) return;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.includes('json')) return;
    const raw = await res.text();
    const parsed = parseArmaMapCatalogJson(raw);
    if (parsed.ok && parsed.entries.length > 0) {
      saveArmaCatalog(parsed.entries);
    }
  } catch {
    // Ignore network or parse fallback cleanly
  }
}

export function buildCalibrationJsonPayload(entries: ArmaCatalogEntry[]): string {
  const payload = {
    schema: 'atlas-arma-calibration-v2',
    compatibleWith: ['EnfusionMapMaker', 'ARMOZE-Map-Editor'],
    exportedAt: new Date().toISOString(),
    maps: entries.map((e) => ({
      id: e.officialId || e.id,
      name: e.name,
      nameAr: e.nameAr,
      author: e.author,
      sizeKm: e.sizeKm,
      worldSize: e.worldSizeMeters,
      originOffset: e.originOffset,
      invertY: e.invertY,
      gridSize: e.gridSizeMeters,
      landAreaKm2: e.landAreaKm2,
      imageUrl: e.localImageUrl || `./data/maps/${e.officialId || e.id}.png`,
      tileTemplate: e.tileUrlTemplate || `./data/maps/${e.officialId || e.id}/tiles/{z}/{x}/{y}.png`,
      locationsJson: `./data/maps/${e.officialId || e.id}/${e.officialId || e.id}-locations.json`,
      ...(e.calibratedPois && e.calibratedPois.length > 0
        ? {
            pois: e.calibratedPois.map((p) => ({
              id: p.id,
              name: p.nameEn,
              nameAr: p.nameAr,
              kind: p.kind,
              x: p.x,
              y: p.y,
              ...(p.buildingHeightM ? { buildingHeightM: p.buildingHeightM } : {}),
            })),
          }
        : {}),
      layers: e.layers,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Primary public image paths in public/data/maps/ (.webp preferred if present, then .png).
 */
export function getStaticTerrainImageCandidates(terrainId: ArmaTerrainId): [string, string] {
  return [`./data/maps/${terrainId}.webp`, `./data/maps/${terrainId}.png`];
}

export function getStaticTerrainTileCandidates(
  terrainId: ArmaTerrainId,
  customTemplate?: string,
): Array<{ template: string; probeUrl: string; isEnfusionLods: boolean }> {
  const candidates: Array<{ template: string; probeUrl: string; isEnfusionLods: boolean }> = [];
  if (customTemplate && customTemplate.trim()) {
    const clean = customTemplate.trim();
    const isLods = clean.toUpperCase().includes('LODS');
    const probeUrl = clean
      .replace('{z}', '0')
      .replace('{x}', '0')
      .replace('{y}', '0');
    candidates.push({ template: clean, probeUrl, isEnfusionLods: isLods });
  }
  candidates.push(
    {
      template: `./data/maps/${terrainId}/tiles/{z}/{x}/{y}.webp`,
      probeUrl: `./data/maps/${terrainId}/tiles/0/0/0.webp`,
      isEnfusionLods: false,
    },
    {
      template: `./data/maps/${terrainId}/tiles/{z}/{x}/{y}.png`,
      probeUrl: `./data/maps/${terrainId}/tiles/0/0/0.png`,
      isEnfusionLods: false,
    },
    {
      template: `./data/maps/${terrainId}/LODS/{z}/{x}/{y}/tile.jpg`,
      probeUrl: `./data/maps/${terrainId}/LODS/0/0/0/tile.jpg`,
      isEnfusionLods: true,
    },
    {
      template: `./data/maps/${terrainId}/LODS/{z}/{x}/{y}/tile.png`,
      probeUrl: `./data/maps/${terrainId}/LODS/0/0/0/tile.png`,
      isEnfusionLods: true,
    },
  );
  return candidates;
}
