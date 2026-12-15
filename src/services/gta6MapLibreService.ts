import type { Feature, FeatureCollection, LineString, Polygon, Point } from 'geojson';
import type { CommunityMarkerCategory, CommunityMarkerRecord } from '../types';
import { CATEGORY_META_BY_ID } from '../data/games';
import {
  mapOpenGta6KindToCategory,
  normalizeOpenGta6Bundle,
  OPEN_GTA6_ATTRIBUTION_EN,
  OPEN_GTA6_BASE_URL,
  resolveOpenGta6ScreenshotUrl,
  saveCachedOpenGta6Bundle,
  type OpenGta6CategoriesFile,
  type OpenGta6CompactLocation,
  type OpenGta6DistrictItem,
  type OpenGta6KindMeta,
  type OpenGta6RawLocation,
} from './openGta6MapService';
import { resolveRelativeAssetUrl } from './staticDataService';

export const OPEN_GTA6_WORLD_SIZE = 8192;
export const OPEN_GTA6_WORLD_OFFSET = 3072;
export const OPEN_GTA6_ZOOM_BIAS = 4; // Math.log2(8192 / 512)
export const OPEN_GTA6_LOCAL_DATA_BASE = './data/gta6';

export const OPEN_GTA6_INITIAL_VIEW = {
  zoom: -0.39,
  x: 403.8,
  y: 496.1,
} as const;

export const OPEN_GTA6_DEFAULT_LIBRE_ZOOM =
  OPEN_GTA6_INITIAL_VIEW.zoom + OPEN_GTA6_ZOOM_BIAS; // 3.61

export const OPEN_GTA6_MAP_BOUNDS = {
  minX: 160,
  minY: 160,
  maxX: 832,
  maxY: 800,
} as const;

export type OpenGta6GroupId =
  | 'all'
  | 'secrets'
  | 'Collectibles'
  | 'Activities'
  | 'Crime'
  | 'Places'
  | 'Other';

export interface OpenGta6RouteItem {
  ref: string;
  kind: 'interstate' | 'us' | 'state' | string;
  x: number;
  y: number;
}

export interface Gta6VectorPinFeatureProps {
  id: string;
  title: string;
  kind: string;
  kindName: string;
  group: string;
  communityCategory: CommunityMarkerCategory;
  district: string;
  area: string;
  region: string;
  description: string;
  accessGuide: string;
  screenshot: string;
  color: string;
  icon: string;
  x: number;
  y: number;
  isSecret: 0 | 1;
  isCommunity: 0 | 1;
  authorName: string;
  confirmCount: number;
  rejectCount: number;
}

export interface Gta6DistrictMeta {
  name: string;
  x: number;
  y: number;
  rings?: number[][][];
}

export type Gta6MapStyleMode = 'normal' | 'night' | 'terrain' | 'satellite';

export interface Gta6VectorDataset {
  styleNight: Record<string, unknown>;
  styleDay: Record<string, unknown>;
  styleTerrain: Record<string, unknown>;
  styleSatellite: Record<string, unknown>;
  landGeoJson: FeatureCollection<Polygon>;
  surfaceGeoJson: FeatureCollection<Polygon>;
  roadsGeoJson: FeatureCollection<LineString>;
  railsGeoJson: FeatureCollection<LineString>;
  districtsGeoJson: FeatureCollection<Polygon>;
  districtLabelsGeoJson: FeatureCollection<Point, { name: string }>;
  routesGeoJson: FeatureCollection<Point, { ref: string; kind: string }>;
  districts: Gta6DistrictMeta[];
  routes: OpenGta6RouteItem[];
  categories: OpenGta6CategoriesFile;
  kindMetaByKey: Record<string, OpenGta6KindMeta>;
  locations: OpenGta6CompactLocation[];
  allPins: Gta6VectorPinFeatureProps[];
  secretsCount: number;
  totalLocations: number;
  sourceMode: 'local' | 'live_refreshed';
  loadedAtMs: number;
}

export const GTA6_FOUND_PINS_STORAGE_KEY = 'gta6_found_pins_v1';
export const GTA6_HIDE_FOUND_STORAGE_KEY = 'gta6_hide_found_v1';
export const GTA6_MAP_STYLE_STORAGE_KEY = 'gta6_atlas_style_mode_v1';
export const GTA6_PROGRESS_UPDATED_EVENT = 'atlas-gta6-progress-updated';

export function detectWebGL2Support(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const gl = canvas.getContext('webgl2', {
      failIfMajorPerformanceCaveat: false,
    });
    return Boolean(gl);
  } catch {
    return false;
  }
}

function getGta6SafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function loadGta6FoundPinIds(): string[] {
  const storage = getGta6SafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(GTA6_FOUND_PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim()),
      ),
    );
  } catch {
    return [];
  }
}

export function saveGta6FoundPinIds(ids: string[]): void {
  const clean = Array.from(
    new Set(
      ids
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim()),
    ),
  );
  const storage = getGta6SafeStorage();
  if (storage) {
    try {
      storage.setItem(GTA6_FOUND_PINS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore quota failures
    }
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(GTA6_PROGRESS_UPDATED_EVENT, { detail: clean }));
  }
}

export function toggleGta6FoundPinId(pinId: string): string[] {
  const cleanId = pinId.trim();
  if (!cleanId) return loadGta6FoundPinIds();
  const current = new Set(loadGta6FoundPinIds());
  if (current.has(cleanId)) {
    current.delete(cleanId);
  } else {
    current.add(cleanId);
  }
  const next = Array.from(current);
  saveGta6FoundPinIds(next);
  return next;
}

export function loadGta6HideFound(): boolean {
  const storage = getGta6SafeStorage();
  if (!storage) return false;
  try {
    return storage.getItem(GTA6_HIDE_FOUND_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveGta6HideFound(hide: boolean): void {
  const storage = getGta6SafeStorage();
  if (!storage) return;
  try {
    storage.setItem(GTA6_HIDE_FOUND_STORAGE_KEY, hide ? '1' : '0');
  } catch {
    // ignore
  }
}

export function loadGta6MapStyleMode(): Gta6MapStyleMode {
  const storage = getGta6SafeStorage();
  if (!storage) return 'night';
  try {
    const raw = storage.getItem(GTA6_MAP_STYLE_STORAGE_KEY);
    if (raw === 'normal' || raw === 'night' || raw === 'terrain' || raw === 'satellite') {
      return raw;
    }
    if (raw === 'day') return 'normal';
    return 'night';
  } catch {
    return 'night';
  }
}

export function saveGta6MapStyleMode(mode: Gta6MapStyleMode): void {
  const storage = getGta6SafeStorage();
  if (!storage) return;
  try {
    storage.setItem(GTA6_MAP_STYLE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

/**
 * Converts Open GTA 6 [0..1000] map coordinates to MapLibre WGS84 [lng, lat].
 * Preserves north-up Mercator orientation matching fbritoferreira.github.io/gta6.
 */
export function gameCoordsToLngLat(x: number, y: number): [number, number] {
  const nx = (x + OPEN_GTA6_WORLD_OFFSET) / OPEN_GTA6_WORLD_SIZE;
  const ny = (y + OPEN_GTA6_WORLD_OFFSET) / OPEN_GTA6_WORLD_SIZE;
  const lng = nx * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * ny))) * (180 / Math.PI);
  return [lng, lat];
}

/**
 * Inverse transform from MapLibre WGS84 [lng, lat] back to Open GTA 6 [0..1000] coordinates.
 */
export function lngLatToGameCoords(lng: number, lat: number): { x: number; y: number } {
  const nx = (lng + 180) / 360;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const ny = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  const x = nx * OPEN_GTA6_WORLD_SIZE - OPEN_GTA6_WORLD_OFFSET;
  const y = ny * OPEN_GTA6_WORLD_SIZE - OPEN_GTA6_WORLD_OFFSET;
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
  };
}

export function openGta6ZoomToLibre(viewZoom: number): number {
  return Math.max(1.5, Math.min(11, viewZoom + OPEN_GTA6_ZOOM_BIAS));
}

export function libreZoomToOpenGta6(libreZoom: number): number {
  return Math.round((libreZoom - OPEN_GTA6_ZOOM_BIAS) * 100) / 100;
}

export function getOpenGta6MaxBounds(): [[number, number], [number, number]] {
  const sw = gameCoordsToLngLat(40, 960);
  const ne = gameCoordsToLngLat(960, 40);
  return [sw, ne];
}

function transformRing(ring: number[][]): [number, number][] {
  return ring.map((pt) => gameCoordsToLngLat(Number(pt[0]) || 0, Number(pt[1]) || 0));
}

export function convertLandToGeoJson(rawLand: unknown): FeatureCollection<Polygon> {
  if (!Array.isArray(rawLand)) {
    return { type: 'FeatureCollection', features: [] };
  }
  const features: Feature<Polygon>[] = [];
  for (let i = 0; i < rawLand.length; i += 1) {
    const polyRings = rawLand[i];
    if (!Array.isArray(polyRings) || polyRings.length === 0) continue;
    const rings = (polyRings as number[][][])
      .filter((r) => Array.isArray(r) && r.length >= 3)
      .map(transformRing);
    if (rings.length === 0) continue;
    features.push({
      type: 'Feature',
      id: i,
      properties: { id: i },
      geometry: {
        type: 'Polygon',
        coordinates: rings,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

function computeSurfaceExtrusionProps(
  layerName: string,
  rawOuterRing: number[][] | undefined,
  featureIndex: number,
): { layer: string; height?: number; baseHeight?: number } {
  if (layerName !== 'building' && layerName !== 'structure') {
    return { layer: layerName };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  if (Array.isArray(rawOuterRing)) {
    for (const pt of rawOuterRing) {
      const px = Number(pt?.[0]);
      const py = Number(pt?.[1]);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  const w = Number.isFinite(minX) ? Math.max(0.05, maxX - minX) : 0.6;
  const h = Number.isFinite(minY) ? Math.max(0.05, maxY - minY) : 0.6;
  const bboxArea = Math.max(0.04, w * h);
  const detVariance = ((featureIndex * 7919) % 100) / 100;
  const scaleFactor = Math.sqrt(bboxArea);
  const computedHeight = Math.round(
    Math.min(
      18_000,
      Math.max(1_800, 1_800 + scaleFactor * 3_200 + detVariance * (900 + scaleFactor * 1_400)),
    ),
  );
  return {
    layer: layerName,
    height: computedHeight,
    baseHeight: 0,
  };
}

export function convertSurfaceToGeoJson(rawSurface: unknown): FeatureCollection<Polygon> {
  const fc = rawSurface as { features?: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }> } | null;
  if (!fc || !Array.isArray(fc.features)) {
    return { type: 'FeatureCollection', features: [] };
  }
  const features: Feature<Polygon>[] = [];
  for (let i = 0; i < fc.features.length; i += 1) {
    const f = fc.features[i];
    const geom = f?.geometry;
    if (!geom || !Array.isArray(geom.coordinates)) continue;
    const layerName = String(f.properties?.layer || 'urban');
    if (geom.type === 'Polygon') {
      const rawRings = (geom.coordinates as number[][][]).filter(
        (r) => Array.isArray(r) && r.length >= 3,
      );
      const rings = rawRings.map(transformRing);
      if (rings.length > 0) {
        features.push({
          type: 'Feature',
          id: i,
          properties: computeSurfaceExtrusionProps(layerName, rawRings[0], i),
          geometry: { type: 'Polygon', coordinates: rings },
        });
      }
    } else if (geom.type === 'MultiPolygon') {
      const polys = geom.coordinates as number[][][][];
      for (let pIdx = 0; pIdx < polys.length; pIdx += 1) {
        const poly = polys[pIdx];
        const rawRings = poly.filter((r) => Array.isArray(r) && r.length >= 3);
        const rings = rawRings.map(transformRing);
        if (rings.length > 0) {
          features.push({
            type: 'Feature',
            properties: computeSurfaceExtrusionProps(layerName, rawRings[0], i * 17 + pIdx),
            geometry: { type: 'Polygon', coordinates: rings },
          });
        }
      }
    }
  }
  return { type: 'FeatureCollection', features };
}

export function convertLinesToGeoJson(
  rawLines: unknown,
  defaultKind = 'street',
): FeatureCollection<LineString> {
  const fc = rawLines as { features?: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }> } | null;
  if (!fc || !Array.isArray(fc.features)) {
    return { type: 'FeatureCollection', features: [] };
  }
  const features: Feature<LineString>[] = [];
  for (let i = 0; i < fc.features.length; i += 1) {
    const f = fc.features[i];
    const geom = f?.geometry;
    if (!geom || !Array.isArray(geom.coordinates)) continue;
    if (geom.type === 'LineString') {
      const coords = transformRing(geom.coordinates as number[][]);
      if (coords.length >= 2) {
        features.push({
          type: 'Feature',
          id: i,
          properties: { kind: String(f.properties?.kind || defaultKind) },
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
    } else if (geom.type === 'MultiLineString') {
      for (const line of geom.coordinates as number[][][]) {
        const coords = transformRing(line);
        if (coords.length >= 2) {
          features.push({
            type: 'Feature',
            properties: { kind: String(f.properties?.kind || defaultKind) },
            geometry: { type: 'LineString', coordinates: coords },
          });
        }
      }
    }
  }
  return { type: 'FeatureCollection', features };
}

export function convertDistrictsToGeoJson(rawDistricts: unknown): {
  geoJson: FeatureCollection<Polygon>;
  labels: Gta6DistrictMeta[];
} {
  if (!Array.isArray(rawDistricts)) {
    return { geoJson: { type: 'FeatureCollection', features: [] }, labels: [] };
  }
  const features: Feature<Polygon>[] = [];
  const labels: Gta6DistrictMeta[] = [];
  const seenNames = new Set<string>();

  for (const d of rawDistricts as OpenGta6DistrictItem[]) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());
    const cx = Number.isFinite(Number(d.x)) ? Number(d.x) : 500;
    const cy = Number.isFinite(Number(d.y)) ? Number(d.y) : 500;
    const ringsRaw = Array.isArray(d.rings) ? d.rings : [];
    const validRings = ringsRaw.filter((r) => Array.isArray(r) && r.length >= 3);
    labels.push({
      name,
      x: cx,
      y: cy,
      ...(validRings.length > 0 ? { rings: validRings } : {}),
    });

    for (const ring of validRings) {
      features.push({
        type: 'Feature',
        properties: { name, x: cx, y: cy },
        geometry: {
          type: 'Polygon',
          coordinates: [transformRing(ring)],
        },
      });
    }
  }
  return {
    geoJson: { type: 'FeatureCollection', features },
    labels,
  };
}

export function convertDistrictLabelsToGeoJson(
  labels: Gta6DistrictMeta[],
): FeatureCollection<Point, { name: string }> {
  const features: Feature<Point, { name: string }>[] = [];
  for (let i = 0; i < labels.length; i += 1) {
    const d = labels[i];
    if (!d?.name) continue;
    features.push({
      type: 'Feature',
      id: i,
      properties: { name: d.name },
      geometry: {
        type: 'Point',
        coordinates: gameCoordsToLngLat(d.x, d.y),
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function convertRoutesToGeoJson(
  rawRoutes: unknown,
): FeatureCollection<Point, { ref: string; kind: string }> {
  if (!Array.isArray(rawRoutes)) {
    return { type: 'FeatureCollection', features: [] };
  }
  const features: Feature<Point, { ref: string; kind: string }>[] = [];
  for (let i = 0; i < rawRoutes.length; i += 1) {
    const rt = rawRoutes[i] as OpenGta6RouteItem | undefined;
    const ref = typeof rt?.ref === 'string' ? rt.ref.trim() : '';
    const x = Number(rt?.x);
    const y = Number(rt?.y);
    if (!ref || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    features.push({
      type: 'Feature',
      id: i,
      properties: {
        ref,
        kind: typeof rt?.kind === 'string' && rt.kind.trim() ? rt.kind.trim() : 'state',
      },
      geometry: {
        type: 'Point',
        coordinates: gameCoordsToLngLat(x, y),
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function buildTerrainSatelliteStyle(
  baseStyle: Record<string, unknown>,
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(baseStyle)) as {
    name?: string;
    metadata?: Record<string, unknown>;
    layers?: Array<{ id?: string; paint?: Record<string, unknown> }>;
  };
  cloned.name = 'Open GTA 6 Terrain Satellite Atlas';
  cloned.metadata = {
    ...(cloned.metadata || {}),
    theme: 'terrain',
  };
  const terrainPaintById: Record<string, Record<string, unknown>> = {
    'ocean-bg': { 'background-color': '#0b3d59' },
    'surface-shallow': { 'fill-color': '#1a6f87', 'fill-opacity': 0.94 },
    'land-fill': { 'fill-color': '#2d5133', 'fill-outline-color': '#486e46' },
    'surface-sand': { 'fill-color': '#cfb07a', 'fill-opacity': 0.94 },
    'surface-park': { 'fill-color': '#1f5c2d', 'fill-opacity': 0.94 },
    'surface-urban': { 'fill-color': '#5a5649', 'fill-opacity': 0.93 },
    'surface-paved': { 'fill-color': '#45484a', 'fill-opacity': 0.94 },
    'surface-building': {
      'fill-color': '#807262',
      'fill-outline-color': '#2f2923',
      'fill-opacity': 0.93,
    },
    'roads-street': { 'line-color': '#e7e5e4', 'line-opacity': 0.65 },
    'roads-minor': { 'line-color': '#e5e0d5', 'line-opacity': 0.84 },
    'roads-main': { 'line-color': '#fde68a' },
    'roads-highway-casing': { 'line-color': '#78350f' },
    'roads-highway': { 'line-color': '#f59e0b' },
    'district-fill': { 'fill-color': '#fef08a', 'fill-opacity': 0.04 },
    'district-line': { 'line-color': '#fef08a', 'line-opacity': 0.72 },
    'districts-labels': {
      'text-color': '#fef9c3',
      'text-halo-color': '#0b2216',
      'text-halo-width': 2.5,
    },
  };
  if (Array.isArray(cloned.layers)) {
    cloned.layers = cloned.layers.map((layer) => {
      if (layer?.id && terrainPaintById[layer.id]) {
        return {
          ...layer,
          paint: {
            ...(layer.paint || {}),
            ...terrainPaintById[layer.id],
          },
        };
      }
      return layer;
    });
  }
  return cloned as unknown as Record<string, unknown>;
}

export function buildSatelliteStyle(
  baseStyle: Record<string, unknown>,
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(baseStyle)) as {
    name?: string;
    metadata?: Record<string, unknown>;
    light?: Record<string, unknown>;
    layers?: Array<{ id?: string; paint?: Record<string, unknown> }>;
  };
  cloned.name = 'Open GTA 6 Satellite Atlas';
  cloned.metadata = {
    ...(cloned.metadata || {}),
    theme: 'satellite',
  };
  cloned.light = {
    anchor: 'map',
    color: '#fff7ed',
    position: [1.4, 130, 34],
    intensity: 0.62,
  };
  const satPaintById: Record<string, Record<string, unknown>> = {
    'ocean-bg': { 'background-color': '#06293d' },
    'surface-shallow': { 'fill-color': '#0e6b82', 'fill-opacity': 0.94 },
    'land-fill': { 'fill-color': '#1d4627', 'fill-outline-color': '#38633d' },
    'surface-sand': { 'fill-color': '#d6ba82', 'fill-opacity': 0.96 },
    'surface-park': { 'fill-color': '#155225', 'fill-opacity': 0.96 },
    'surface-urban': { 'fill-color': '#4c4f47', 'fill-opacity': 0.94 },
    'surface-paved': { 'fill-color': '#3c4043', 'fill-opacity': 0.95 },
    'surface-building': {
      'fill-color': '#6c645a',
      'fill-outline-color': '#26231f',
      'fill-opacity': 0.92,
    },
    'buildings-3d': {
      'fill-extrusion-color': [
        'interpolate',
        ['linear'],
        ['coalesce', ['get', 'height'], 3200],
        2400,
        '#6d655b',
        6500,
        '#938b81',
        13000,
        '#c0bab0',
      ],
      'fill-extrusion-height': ['coalesce', ['get', 'height'], 3200],
      'fill-extrusion-base': ['coalesce', ['get', 'baseHeight'], 0],
      'fill-extrusion-opacity': 0.93,
      'fill-extrusion-vertical-gradient': true,
    },
    'roads-street': { 'line-color': '#f5f5f4', 'line-opacity': 0.68 },
    'roads-minor': { 'line-color': '#e7e5e4', 'line-opacity': 0.86 },
    'roads-main': { 'line-color': '#fde68a' },
    'roads-highway-casing': { 'line-color': '#451a03' },
    'roads-highway': { 'line-color': '#fbbf24' },
    'district-fill': { 'fill-color': '#fef08a', 'fill-opacity': 0.03 },
    'district-line': { 'line-color': '#fef08a', 'line-opacity': 0.78 },
    'districts-labels': {
      'text-color': '#fef9c3',
      'text-halo-color': '#051910',
      'text-halo-width': 2.6,
    },
  };
  if (Array.isArray(cloned.layers)) {
    cloned.layers = cloned.layers.map((layer) => {
      if (layer?.id && satPaintById[layer.id]) {
        return {
          ...layer,
          paint: {
            ...(layer.paint || {}),
            ...satPaintById[layer.id],
          },
        };
      }
      return layer;
    });
  }
  return cloned as unknown as Record<string, unknown>;
}

export function getLightSpecForMode(mode: Gta6MapStyleMode): {
  anchor: 'map' | 'viewport';
  color: string;
  position: [number, number, number];
  intensity: number;
} {
  if (mode === 'normal') {
    return { anchor: 'map', color: '#fff7ed', position: [1.35, 135, 38], intensity: 0.52 };
  }
  if (mode === 'terrain') {
    return { anchor: 'map', color: '#fef3c7', position: [1.35, 130, 36], intensity: 0.56 };
  }
  if (mode === 'satellite') {
    return { anchor: 'map', color: '#fff7ed', position: [1.4, 130, 34], intensity: 0.62 };
  }
  return { anchor: 'map', color: '#cbd5e1', position: [1.35, 145, 42], intensity: 0.42 };
}

export type UnifiedNextGta6StyleMode = 'normal' | 'night' | 'satellite';

/**
 * In Phase 2 `next` profile, folds legacy `'terrain'` into rich `'satellite'` (3D Satellite).
 */
export function normalizeNextGta6StyleMode(
  mode: Gta6MapStyleMode | string | null | undefined,
): UnifiedNextGta6StyleMode {
  if (mode === 'normal') return 'normal';
  if (mode === 'satellite' || mode === 'terrain') return 'satellite';
  return 'night';
}

/**
 * Applies Phase 2 runtime enhancements in memory when `next` profile is active
 * without mutating `public/data/stable/*` or breaking `stable` JSON tests:
 * - Raises highway shield minzoom (interstate >= 7.2, regional >= 8.2) so overview stays uncluttered
 * - Enforces non-overlapping symbol collision flags (`text-allow-overlap: false`, `icon-allow-overlap: false`)
 * - Enriches satellite 3D directional lighting & warm natural terrain tones
 */
export function applyNextPhase2StyleEnhancements(
  baseStyle: Record<string, unknown>,
  mode: UnifiedNextGta6StyleMode,
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(baseStyle)) as {
    name?: string;
    metadata?: Record<string, unknown>;
    light?: Record<string, unknown>;
    layers?: Array<{
      id?: string;
      type?: string;
      minzoom?: number;
      layout?: Record<string, unknown>;
      paint?: Record<string, unknown>;
    }>;
  };

  cloned.metadata = {
    ...(cloned.metadata || {}),
    profile: 'next',
    theme: mode,
    phase: 2,
  };
  cloned.light = getLightSpecForMode(mode);

  if (Array.isArray(cloned.layers)) {
    cloned.layers = cloned.layers.map((layer) => {
      if (!layer) return layer;
      const nextLayer = { ...layer };

      if (nextLayer.id === 'routes-shields-interstate') {
        nextLayer.minzoom = Math.max(7.2, Number(nextLayer.minzoom || 0));
      } else if (nextLayer.id === 'routes-shields-regional') {
        nextLayer.minzoom = Math.max(8.2, Number(nextLayer.minzoom || 0));
      }

      if (nextLayer.type === 'symbol') {
        nextLayer.layout = {
          ...(nextLayer.layout || {}),
          'text-allow-overlap': false,
          'icon-allow-overlap': false,
          'text-ignore-placement': false,
        };
      }

      if (mode === 'satellite' && nextLayer.id === 'land-fill') {
        nextLayer.paint = {
          ...(nextLayer.paint || {}),
          'fill-color': '#1f4d2b',
          'fill-outline-color': '#3f6e44',
        };
      }

      return nextLayer;
    });
  }

  return cloned as unknown as Record<string, unknown>;
}

function pointInRing(x: number, y: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i]?.[0]);
    const yi = Number(ring[i]?.[1]);
    const xj = Number(ring[j]?.[0]);
    const yj = Number(ring[j]?.[1]);
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) {
      continue;
    }
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const REGION_TO_DISTRICT_ALIAS: Record<string, string> = {
  vice: 'Vice City',
  vice_beach: 'Vice Beach',
  gellhorn: 'Port Gellhorn',
  ambrosia: 'Ambrosia',
  hamlet: 'Hamlet',
  watson: 'Watson Bay',
  capri: 'Capri',
  gloriana: 'Gloriana Key',
  keys: 'Key Lento',
  waning: 'Waning Sands',
};

export function resolvePinDistrict(
  x: number,
  y: number,
  area: string,
  region: string,
  districts?: Gta6DistrictMeta[],
): string {
  const cleanArea = (area || '').trim();
  const cleanAreaLower = cleanArea.toLowerCase();
  const cleanRegionLower = (region || '').trim().toLowerCase();
  const distList = districts || [];

  // 1. Exact or contained district name inside area (e.g. "Washington Beach, Vice Beach")
  if (cleanAreaLower && distList.length > 0) {
    for (const d of distList) {
      if (cleanAreaLower === d.name.toLowerCase() || cleanAreaLower.includes(d.name.toLowerCase())) {
        return d.name;
      }
    }
  }

  // 2. Ray-casting polygon containment against districts.json rings
  for (const d of distList) {
    if (!d.rings || d.rings.length === 0) continue;
    for (const ring of d.rings) {
      if (pointInRing(x, y, ring)) {
        return d.name;
      }
    }
  }

  // 3. Explicit region alias or nearest district centroid
  if (cleanRegionLower && REGION_TO_DISTRICT_ALIAS[cleanRegionLower]) {
    const alias = REGION_TO_DISTRICT_ALIAS[cleanRegionLower];
    if (cleanRegionLower === 'keys' && distList.length > 0) {
      const keyCandidates = distList.filter(
        (d) => d.name === 'Key Lento' || d.name === 'Gloriana Key',
      );
      if (keyCandidates.length > 0) {
        let bestKey = keyCandidates[0];
        let bestDist = Infinity;
        for (const k of keyCandidates) {
          const distSq = (k.x - x) * (k.x - x) + (k.y - y) * (k.y - y);
          if (distSq < bestDist) {
            bestDist = distSq;
            bestKey = k;
          }
        }
        return bestKey.name;
      }
    }
    return alias;
  }

  if (distList.length > 0) {
    let nearest = distList[0];
    let bestDistSq = Infinity;
    for (const d of distList) {
      const distSq = (d.x - x) * (d.x - x) + (d.y - y) * (d.y - y);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        nearest = d;
      }
    }
    if (bestDistSq <= 220 * 220) {
      return nearest.name;
    }
  }

  return cleanArea || (region || '').trim() || 'Leonida';
}

function resolvePinGroup(
  item: OpenGta6CompactLocation,
  kindMeta?: OpenGta6KindMeta,
): string {
  if (item.g) return item.g;
  if (kindMeta?.group) return kindMeta.group;
  if (item.k === 'easteregg') return 'Other';
  return 'Other';
}

export function mergeGta6AndCommunityPins(params: {
  compactLocations: OpenGta6CompactLocation[];
  communityMarkers: CommunityMarkerRecord[];
  kindMetaByKey: Record<string, OpenGta6KindMeta>;
  districts?: Gta6DistrictMeta[];
}): Gta6VectorPinFeatureProps[] {
  const out: Gta6VectorPinFeatureProps[] = [];
  const seenIds = new Set<string>();

  // Community / Admin markers placed first when custom (local/cloud) so player additions stand out
  for (const cm of params.communityMarkers) {
    if (cm.authorUid === 'open_gta6_map') continue;
    const id = cm.id;
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const catMeta = CATEGORY_META_BY_ID[cm.category];
    const isSec: 0 | 1 =
      cm.category === 'secret' || cm.category === 'mystery' || cm.category === 'treasure'
        ? 1
        : 0;
    const group =
      cm.category === 'secret' || cm.category === 'mystery'
        ? 'Other'
        : cm.category === 'treasure'
          ? 'Collectibles'
          : cm.category === 'weapon'
            ? 'Crime'
            : cm.category === 'rare_vehicle'
              ? 'Activities'
              : 'Places';
    const px = Math.max(0, Math.min(1000, Number(cm.x) || 500));
    const py = Math.max(0, Math.min(1000, Number(cm.z) || 500));
    const resolvedDistrict = resolvePinDistrict(px, py, '', 'Leonida', params.districts);

    out.push({
      id,
      title: cm.localizedTitle?.ar || cm.title,
      kind: cm.category,
      kindName: catMeta?.labelAr || cm.category,
      group,
      communityCategory: cm.category,
      district: resolvedDistrict,
      area: cm.mapId === 'open_gta6' ? `${resolvedDistrict} · مجتمع` : cm.mapId,
      region: 'Leonida',
      description: cm.localizedDescription?.ar || cm.description || '',
      accessGuide: cm.accessGuide || '',
      screenshot: cm.imageUrl || '',
      color: catMeta?.color || '#fbbf24',
      icon: '📌',
      x: px,
      y: py,
      isSecret: isSec,
      isCommunity: 1,
      authorName: cm.authorName || 'Explorer',
      confirmCount: cm.confirmCount || 1,
      rejectCount: cm.rejectCount || 0,
    });
  }

  for (const item of params.compactLocations) {
    if (!item.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    const meta = params.kindMetaByKey[item.k];
    const group = resolvePinGroup(item, meta);
    const isEasterEgg: 0 | 1 =
      item.k === 'easteregg' || item.s === 1 ? 1 : 0;
    const color =
      item.col ||
      meta?.colour ||
      CATEGORY_META_BY_ID[item.c]?.color ||
      '#fbbf24';
    const icon = item.ico || meta?.icon || '📍';
    const resolvedDistrict = resolvePinDistrict(
      item.x,
      item.y,
      item.a,
      item.r,
      params.districts,
    );
    const locCtx = [item.a || resolvedDistrict, item.r].filter(Boolean).join(' · ') || 'Leonida';

    out.push({
      id: item.id,
      title: item.t,
      kind: item.k,
      kindName: item.kn,
      group,
      communityCategory: item.c,
      district: resolvedDistrict,
      area: item.a || resolvedDistrict || 'Leonida',
      region: item.r || 'Leonida',
      description:
        item.d || `${item.kn} — ${locCtx} (${OPEN_GTA6_ATTRIBUTION_EN}).`,
      accessGuide: `${item.kn} · ${locCtx} (${Math.round(item.x)}, ${Math.round(item.y)})`,
      screenshot: item.img ? resolveOpenGta6ScreenshotUrl(item.img) : '',
      color,
      icon,
      x: item.x,
      y: item.y,
      isSecret: isEasterEgg,
      isCommunity: 0,
      authorName: OPEN_GTA6_ATTRIBUTION_EN,
      confirmCount: 1,
      rejectCount: 0,
    });
  }

  return out;
}

export function buildLocationsGeoJson(
  pins: Gta6VectorPinFeatureProps[],
  options?: {
    activeGroup?: OpenGta6GroupId;
    activeKind?: string | null;
    activeDistrict?: string | null;
    communityOnly?: boolean;
    hideFound?: boolean;
    foundPinIds?: ReadonlySet<string>;
    searchQuery?: string;
  },
): FeatureCollection<Point, Gta6VectorPinFeatureProps> {
  const group = options?.activeGroup || 'all';
  const kind = (options?.activeKind || '').trim().toLowerCase();
  const district = (options?.activeDistrict || '').trim().toLowerCase();
  const q = (options?.searchQuery || '').trim().toLowerCase();
  const communityOnly = Boolean(options?.communityOnly);
  const hideFound = Boolean(options?.hideFound);
  const foundPinIds = options?.foundPinIds;

  const features: Feature<Point, Gta6VectorPinFeatureProps>[] = [];
  for (let i = 0; i < pins.length; i += 1) {
    const p = pins[i];
    if (communityOnly && p.isCommunity !== 1) continue;
    if (hideFound && foundPinIds?.has(p.id)) continue;
    if (group === 'secrets') {
      if (p.kind !== 'easteregg' && p.isSecret !== 1 && p.communityCategory !== 'secret') {
        continue;
      }
    } else if (group !== 'all') {
      if (p.group !== group && p.isCommunity !== 1) continue;
    }
    if (kind && p.kind.toLowerCase() !== kind) continue;
    if (district && district !== 'all') {
      const pinDist = (p.district || '').toLowerCase();
      const pinArea = (p.area || '').toLowerCase();
      if (pinDist !== district && !pinArea.includes(district)) continue;
    }
    if (q) {
      const hay = `${p.title} ${p.kindName} ${p.district} ${p.area} ${p.region} ${p.description}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    features.push({
      type: 'Feature',
      id: i,
      properties: p,
      geometry: {
        type: 'Point',
        coordinates: gameCoordsToLngLat(p.x, p.y),
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

let cachedDataset: Gta6VectorDataset | null = null;
let inFlightDatasetPromise: Promise<Gta6VectorDataset> | null = null;

async function fetchJsonAsset<T>(path: string, timeoutMs = 15_000): Promise<T> {
  const url = path.startsWith('http') ? path : resolveRelativeAssetUrl(path);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'default',
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${path}`);
    }
    return (await res.json()) as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function loadGta6VectorDataset(options?: {
  forceLocalReload?: boolean;
  onLiveRefresh?: (updated: Gta6VectorDataset) => void;
}): Promise<Gta6VectorDataset> {
  if (cachedDataset && !options?.forceLocalReload) {
    return cachedDataset;
  }
  if (inFlightDatasetPromise && !options?.forceLocalReload) {
    return inFlightDatasetPromise;
  }

  const run = async (): Promise<Gta6VectorDataset> => {
    const base = OPEN_GTA6_LOCAL_DATA_BASE;
    const [
      styleNight,
      styleDay,
      styleTerrainFetched,
      styleSatelliteFetched,
      rawLand,
      rawSurface,
      rawRoads,
      rawRails,
      rawRoutes,
      rawDistricts,
      rawCategories,
      rawLocations,
      rawPlaces,
    ] = await Promise.all([
      fetchJsonAsset<Record<string, unknown>>(`${base}/style-night.json`),
      fetchJsonAsset<Record<string, unknown>>(`${base}/style-day.json`),
      fetchJsonAsset<Record<string, unknown>>(`${base}/style-terrain.json`).catch(() => null),
      fetchJsonAsset<Record<string, unknown>>(`${base}/style-satellite.json`).catch(() => null),
      fetchJsonAsset<unknown>(`${base}/land.json`),
      fetchJsonAsset<unknown>(`${base}/surface.json`),
      fetchJsonAsset<unknown>(`${base}/roads.json`),
      fetchJsonAsset<unknown>(`${base}/rails.json`),
      fetchJsonAsset<OpenGta6RouteItem[]>(`${base}/routes.json`),
      fetchJsonAsset<OpenGta6DistrictItem[]>(`${base}/districts.json`),
      fetchJsonAsset<OpenGta6CategoriesFile>(`${base}/categories.json`),
      fetchJsonAsset<OpenGta6RawLocation[]>(`${base}/locations.json`),
      fetchJsonAsset<OpenGta6RawLocation[]>(`${base}/places.json`),
    ]);

    const styleTerrain = styleTerrainFetched || buildTerrainSatelliteStyle(styleNight);
    const styleSatellite = styleSatelliteFetched || buildSatelliteStyle(styleNight);
    const landGeoJson = convertLandToGeoJson(rawLand);
    const surfaceGeoJson = convertSurfaceToGeoJson(rawSurface);
    const roadsGeoJson = convertLinesToGeoJson(rawRoads, 'street');
    const railsGeoJson = convertLinesToGeoJson(rawRails, 'rail');
    const { geoJson: districtsGeoJson, labels: districts } = convertDistrictsToGeoJson(rawDistricts);
    const districtLabelsGeoJson = convertDistrictLabelsToGeoJson(districts);
    const routes = Array.isArray(rawRoutes) ? rawRoutes : [];
    const routesGeoJson = convertRoutesToGeoJson(routes);

    const kindMetaByKey: Record<string, OpenGta6KindMeta> = {};
    for (const k of rawCategories?.kinds || []) {
      if (k?.key) kindMetaByKey[k.key.toLowerCase()] = k;
    }

    const bundle = normalizeOpenGta6Bundle(
      {
        categories: rawCategories,
        districts: rawDistricts,
        locations: rawLocations,
        places: rawPlaces,
      },
      { fetchedAtMs: Date.now() },
    );
    saveCachedOpenGta6Bundle(bundle);

    const allPins = mergeGta6AndCommunityPins({
      compactLocations: bundle.searchIndex,
      communityMarkers: [],
      kindMetaByKey,
      districts,
    });

    const dataset: Gta6VectorDataset = {
      styleNight,
      styleDay,
      styleTerrain,
      styleSatellite,
      landGeoJson,
      surfaceGeoJson,
      roadsGeoJson,
      railsGeoJson,
      districtsGeoJson,
      districtLabelsGeoJson,
      routesGeoJson,
      districts,
      routes,
      categories: rawCategories || { groups: [], kinds: [] },
      kindMetaByKey,
      locations: bundle.searchIndex,
      allPins,
      secretsCount: bundle.secretsCount,
      totalLocations: bundle.totalLocations,
      sourceMode: 'local',
      loadedAtMs: Date.now(),
    };
    cachedDataset = dataset;

    // Silent background live refresh from upstream Open GTA 6 Map (when online)
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void Promise.all([
        fetchJsonAsset<OpenGta6CategoriesFile>(`${OPEN_GTA6_BASE_URL}/data/categories.json`, 8000).catch(() => null),
        fetchJsonAsset<OpenGta6DistrictItem[]>(`${OPEN_GTA6_BASE_URL}/data/districts.json`, 8000).catch(() => null),
        fetchJsonAsset<OpenGta6RawLocation[]>(`${OPEN_GTA6_BASE_URL}/data/locations.json`, 12000).catch(() => null),
        fetchJsonAsset<OpenGta6RawLocation[]>(`${OPEN_GTA6_BASE_URL}/data/places.json`, 8000).catch(() => null),
      ]).then(([liveCats, liveDistricts, liveLocs, livePlaces]) => {
        if (!Array.isArray(liveLocs) || liveLocs.length === 0 || !cachedDataset) return;
        const catsToUse = liveCats || cachedDataset.categories;
        const distsToUse = Array.isArray(liveDistricts) && liveDistricts.length > 0 ? liveDistricts : rawDistricts;
        const placesToUse = Array.isArray(livePlaces) && livePlaces.length > 0 ? livePlaces : rawPlaces;

        const nextBundle = normalizeOpenGta6Bundle(
          {
            categories: catsToUse,
            districts: distsToUse,
            locations: liveLocs,
            places: placesToUse,
          },
          { fetchedAtMs: Date.now() },
        );
        saveCachedOpenGta6Bundle(nextBundle);

        const nextKindMeta: Record<string, OpenGta6KindMeta> = {};
        for (const k of catsToUse?.kinds || []) {
          if (k?.key) nextKindMeta[k.key.toLowerCase()] = k;
        }
        const nextDistricts =
          Array.isArray(liveDistricts) && liveDistricts.length > 0
            ? convertDistrictsToGeoJson(liveDistricts)
            : { geoJson: cachedDataset.districtsGeoJson, labels: cachedDataset.districts };

        const refreshedDataset: Gta6VectorDataset = {
          ...cachedDataset,
          districtsGeoJson: nextDistricts.geoJson,
          districtLabelsGeoJson: convertDistrictLabelsToGeoJson(nextDistricts.labels),
          districts: nextDistricts.labels,
          categories: catsToUse,
          kindMetaByKey: nextKindMeta,
          locations: nextBundle.searchIndex,
          allPins: mergeGta6AndCommunityPins({
            compactLocations: nextBundle.searchIndex,
            communityMarkers: [],
            kindMetaByKey: nextKindMeta,
            districts: nextDistricts.labels,
          }),
          secretsCount: nextBundle.secretsCount,
          totalLocations: nextBundle.totalLocations,
          sourceMode: 'live_refreshed',
          loadedAtMs: Date.now(),
        };
        cachedDataset = refreshedDataset;
        options?.onLiveRefresh?.(refreshedDataset);
      }).catch(() => {});
    }

    return dataset;
  };

  inFlightDatasetPromise = run().finally(() => {
    inFlightDatasetPromise = null;
  });
  return inFlightDatasetPromise;
}

export function clearGta6VectorDatasetCache(): void {
  cachedDataset = null;
}

export function mapOpenGta6CategoryToCommunity(
  kindRaw?: string,
  groupRaw?: string,
  typeRaw?: string,
): CommunityMarkerCategory {
  return mapOpenGta6KindToCategory(kindRaw, groupRaw, typeRaw);
}
