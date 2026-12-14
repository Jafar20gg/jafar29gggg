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

export interface Gta6VectorDataset {
  styleNight: Record<string, unknown>;
  styleDay: Record<string, unknown>;
  landGeoJson: FeatureCollection<Polygon>;
  surfaceGeoJson: FeatureCollection<Polygon>;
  roadsGeoJson: FeatureCollection<LineString>;
  railsGeoJson: FeatureCollection<LineString>;
  districtsGeoJson: FeatureCollection<Polygon>;
  districts: Array<{ name: string; x: number; y: number }>;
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
    if (geom.type === 'Polygon') {
      const rings = (geom.coordinates as number[][][])
        .filter((r) => Array.isArray(r) && r.length >= 3)
        .map(transformRing);
      if (rings.length > 0) {
        features.push({
          type: 'Feature',
          id: i,
          properties: { layer: String(f.properties?.layer || 'urban') },
          geometry: { type: 'Polygon', coordinates: rings },
        });
      }
    } else if (geom.type === 'MultiPolygon') {
      const polys = geom.coordinates as number[][][][];
      for (const poly of polys) {
        const rings = poly
          .filter((r) => Array.isArray(r) && r.length >= 3)
          .map(transformRing);
        if (rings.length > 0) {
          features.push({
            type: 'Feature',
            properties: { layer: String(f.properties?.layer || 'urban') },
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
  labels: Array<{ name: string; x: number; y: number }>;
} {
  if (!Array.isArray(rawDistricts)) {
    return { geoJson: { type: 'FeatureCollection', features: [] }, labels: [] };
  }
  const features: Feature<Polygon>[] = [];
  const labels: Array<{ name: string; x: number; y: number }> = [];
  const seenNames = new Set<string>();

  for (const d of rawDistricts as OpenGta6DistrictItem[]) {
    const name = typeof d?.name === 'string' ? d.name.trim() : '';
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());
    const cx = Number.isFinite(Number(d.x)) ? Number(d.x) : 500;
    const cy = Number.isFinite(Number(d.y)) ? Number(d.y) : 500;
    labels.push({ name, x: cx, y: cy });

    const ringsRaw = Array.isArray(d.rings) ? d.rings : [];
    for (const ring of ringsRaw) {
      if (!Array.isArray(ring) || ring.length < 3) continue;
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

    out.push({
      id,
      title: cm.localizedTitle?.ar || cm.title,
      kind: cm.category,
      kindName: catMeta?.labelAr || cm.category,
      group,
      communityCategory: cm.category,
      area: cm.mapId === 'open_gta6' ? 'Leonida · مجتمع' : cm.mapId,
      region: 'Leonida',
      description: cm.localizedDescription?.ar || cm.description || '',
      accessGuide: cm.accessGuide || '',
      screenshot: cm.imageUrl || '',
      color: catMeta?.color || '#fbbf24',
      icon: '📌',
      x: Math.max(0, Math.min(1000, Number(cm.x) || 500)),
      y: Math.max(0, Math.min(1000, Number(cm.z) || 500)),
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
    const locCtx = [item.a, item.r].filter(Boolean).join(' · ') || 'Leonida';

    out.push({
      id: item.id,
      title: item.t,
      kind: item.k,
      kindName: item.kn,
      group,
      communityCategory: item.c,
      area: item.a || 'Leonida',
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
    communityOnly?: boolean;
    searchQuery?: string;
  },
): FeatureCollection<Point, Gta6VectorPinFeatureProps> {
  const group = options?.activeGroup || 'all';
  const kind = (options?.activeKind || '').trim().toLowerCase();
  const q = (options?.searchQuery || '').trim().toLowerCase();
  const communityOnly = Boolean(options?.communityOnly);

  const features: Feature<Point, Gta6VectorPinFeatureProps>[] = [];
  for (let i = 0; i < pins.length; i += 1) {
    const p = pins[i];
    if (communityOnly && p.isCommunity !== 1) continue;
    if (group === 'secrets') {
      if (p.kind !== 'easteregg' && p.isSecret !== 1 && p.communityCategory !== 'secret') {
        continue;
      }
    } else if (group !== 'all') {
      if (p.group !== group && p.isCommunity !== 1) continue;
    }
    if (kind && p.kind.toLowerCase() !== kind) continue;
    if (q) {
      const hay = `${p.title} ${p.kindName} ${p.area} ${p.region} ${p.description}`.toLowerCase();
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

    const landGeoJson = convertLandToGeoJson(rawLand);
    const surfaceGeoJson = convertSurfaceToGeoJson(rawSurface);
    const roadsGeoJson = convertLinesToGeoJson(rawRoads, 'street');
    const railsGeoJson = convertLinesToGeoJson(rawRails, 'rail');
    const { geoJson: districtsGeoJson, labels: districts } = convertDistrictsToGeoJson(rawDistricts);
    const routes = Array.isArray(rawRoutes) ? rawRoutes : [];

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
    });

    const dataset: Gta6VectorDataset = {
      styleNight,
      styleDay,
      landGeoJson,
      surfaceGeoJson,
      roadsGeoJson,
      railsGeoJson,
      districtsGeoJson,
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
          districts: nextDistricts.labels,
          categories: catsToUse,
          kindMetaByKey: nextKindMeta,
          locations: nextBundle.searchIndex,
          allPins: mergeGta6AndCommunityPins({
            compactLocations: nextBundle.searchIndex,
            communityMarkers: [],
            kindMetaByKey: nextKindMeta,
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
