import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import type { CommunityMarkerRecord } from '../types';
import { CATEGORY_META_BY_ID } from '../data/games';
import { resolveRelativeAssetUrl } from './staticDataService';

export type UnifiedMapStyleMode = 'normal' | 'night' | 'satellite';

export const UNIFIED_STYLE_STORAGE_KEY = 'atlas_unified_map_style_v1';

export const UNIFIED_3_STYLE_OPTIONS: ReadonlyArray<{
  id: UnifiedMapStyleMode;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
}> = [
  {
    id: 'normal',
    ar: 'عادي',
    en: 'Normal',
    descAr: 'ألوان نهارية واضحة وشوارع بارزة',
    descEn: 'Clear daylight tones & crisp roads',
  },
  {
    id: 'night',
    ar: 'ليلي تكتيكي',
    en: 'Tactical Night',
    descAr: 'تباين ليلي عالٍ لإبراز الأسرار والمواقع',
    descEn: 'High-contrast dark map for secrets',
  },
  {
    id: 'satellite',
    ar: 'قمر صناعي 3D',
    en: 'Satellite 3D',
    descAr: 'تضاريس غنية ومنظور مجسم ثلاثي الأبعاد',
    descEn: 'Rich natural terrain & 3D perspective',
  },
];

function getSafeBrowserStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function normalizeUnifiedStyleMode(raw?: string | null): UnifiedMapStyleMode {
  if (raw === 'normal' || raw === 'day') return 'normal';
  if (raw === 'satellite' || raw === 'terrain') return 'satellite';
  if (raw === 'night') return 'night';
  return 'night';
}

export function loadUnifiedMapStyleMode(): UnifiedMapStyleMode {
  const storage = getSafeBrowserStorage();
  if (!storage) return 'night';
  try {
    return normalizeUnifiedStyleMode(storage.getItem(UNIFIED_STYLE_STORAGE_KEY));
  } catch {
    return 'night';
  }
}

export function saveUnifiedMapStyleMode(mode: UnifiedMapStyleMode): void {
  const storage = getSafeBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(UNIFIED_STYLE_STORAGE_KEY, normalizeUnifiedStyleMode(mode));
  } catch {
    // ignore storage quota errors
  }
}

export function getUnifiedLightSpec(mode: UnifiedMapStyleMode): {
  anchor: 'map' | 'viewport';
  color: string;
  position: [number, number, number];
  intensity: number;
} {
  if (mode === 'normal') {
    return { anchor: 'map', color: '#fff7ed', position: [1.35, 135, 38], intensity: 0.54 };
  }
  if (mode === 'satellite') {
    return { anchor: 'map', color: '#fff7ed', position: [1.4, 130, 34], intensity: 0.65 };
  }
  return { anchor: 'map', color: '#cbd5e1', position: [1.35, 145, 42], intensity: 0.44 };
}

export interface Safe3DAndTerrainOptions {
  enable3D: boolean;
  enableTerrain?: boolean;
  demSourceId?: string;
  buildingsLayerId?: string;
  exaggeration?: number;
  lightMode?: UnifiedMapStyleMode;
}

export interface Safe3DApplyResult {
  terrainApplied: boolean;
  buildingsExtruded: boolean;
  lightApplied: boolean;
}

/**
 * Safe Fallback guard for 3D buildings & terrain elevation.
 * Checks `map.getSource(...)` / `map.getLayer(...)` before enabling terrain or extrusion,
 * preventing any console/runtime errors for games without DEM or 3D building polygons.
 */
export function applySafe3DAndTerrain(
  map: Pick<
    MapLibreMap,
    'getSource' | 'getLayer' | 'setLayoutProperty' | 'setLight'
  > & {
    setTerrain?: (options: { source: string; exaggeration?: number } | null) => void;
    getTerrain?: () => unknown;
  },
  options: Safe3DAndTerrainOptions,
): Safe3DApplyResult {
  const demSourceId = options.demSourceId || 'terrain-dem';
  const buildingsLayerId = options.buildingsLayerId || 'buildings-3d';
  const exaggeration =
    typeof options.exaggeration === 'number' && Number.isFinite(options.exaggeration)
      ? Math.max(0.5, Math.min(2.5, options.exaggeration))
      : 1.35;

  let terrainApplied = false;
  let buildingsExtruded = false;
  let lightApplied = false;

  try {
    if (options.lightMode && typeof map.setLight === 'function') {
      map.setLight(getUnifiedLightSpec(options.lightMode));
      lightApplied = true;
    }
  } catch {
    // ignore light error
  }

  try {
    const wantsTerrain = Boolean(options.enableTerrain ?? options.enable3D);
    if (typeof map.setTerrain === 'function') {
      if (wantsTerrain && map.getSource?.(demSourceId)) {
        map.setTerrain({ source: demSourceId, exaggeration });
        terrainApplied = true;
      } else if (!wantsTerrain && map.getTerrain?.()) {
        map.setTerrain(null);
      }
    }
  } catch {
    terrainApplied = false;
  }

  try {
    if (map.getLayer?.(buildingsLayerId) && typeof map.setLayoutProperty === 'function') {
      map.setLayoutProperty(buildingsLayerId, 'visibility', 'visible');
      buildingsExtruded = true;
    }
  } catch {
    buildingsExtruded = false;
  }

  return {
    terrainApplied,
    buildingsExtruded,
    lightApplied,
  };
}

// Mercator world patch constants for arbitrary (coordWidth x coordHeight) explore games
// Keeps exact aspect ratio in Web Mercator near equator (~[-32deg, +32deg]) so 3D pitch works cleanly.
const WORLD_HALF_MERCATOR_SPAN = 0.09;

function getHalfNormSpans(coordWidth: number, coordHeight: number): {
  halfNormW: number;
  halfNormH: number;
} {
  const w = Math.max(100, Number(coordWidth) || 8000);
  const h = Math.max(100, Number(coordHeight) || 6000);
  const maxDim = Math.max(w, h);
  return {
    halfNormW: WORLD_HALF_MERCATOR_SPAN * (w / maxDim),
    halfNormH: WORLD_HALF_MERCATOR_SPAN * (h / maxDim),
  };
}

/**
 * Converts rectangular game world coordinates (x rightwards [0..coordWidth], z northwards [0..coordHeight])
 * matching CommunityExploreMap (Leaflet CRS.Simple bounds [[0,0], [coordHeight, coordWidth]])
 * into MapLibre WGS84 [lng, lat].
 */
export function gameRectCoordsToLngLat(
  x: number,
  z: number,
  coordWidth: number,
  coordHeight: number,
): [number, number] {
  const w = Math.max(100, Number(coordWidth) || 8000);
  const h = Math.max(100, Number(coordHeight) || 6000);
  const { halfNormW, halfNormH } = getHalfNormSpans(w, h);

  const clampedX = Math.max(0, Math.min(w, Number.isFinite(x) ? x : w / 2));
  const clampedZ = Math.max(0, Math.min(h, Number.isFinite(z) ? z : h / 2));

  const nx = 0.5 + (clampedX / w - 0.5) * 2 * halfNormW;
  const ny = 0.5 + (0.5 - clampedZ / h) * 2 * halfNormH;

  const lng = nx * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * ny))) * (180 / Math.PI);
  return [lng, lat];
}

/**
 * Inverse conversion from MapLibre WGS84 [lng, lat] back into rectangular game coordinates { x, z }.
 */
export function lngLatToGameRectCoords(
  lng: number,
  lat: number,
  coordWidth: number,
  coordHeight: number,
): { x: number; z: number } {
  const w = Math.max(100, Number(coordWidth) || 8000);
  const h = Math.max(100, Number(coordHeight) || 6000);
  const { halfNormW, halfNormH } = getHalfNormSpans(w, h);

  const nx = (lng + 180) / 360;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const ny = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);

  const rawX = ((nx - 0.5) / (2 * halfNormW) + 0.5) * w;
  const rawZ = (0.5 - (ny - 0.5) / (2 * halfNormH)) * h;

  return {
    x: Math.round(Math.max(0, Math.min(w, rawX)) * 10) / 10,
    z: Math.round(Math.max(0, Math.min(h, rawZ)) * 10) / 10,
  };
}

/**
 * Returns MapLibre ImageSource quad coordinates [topLeft, topRight, bottomRight, bottomLeft]
 * for a game world of size coordWidth x coordHeight.
 */
export function getWorldImageCorners(
  coordWidth: number,
  coordHeight: number,
): [[number, number], [number, number], [number, number], [number, number]] {
  const w = Math.max(100, Number(coordWidth) || 8000);
  const h = Math.max(100, Number(coordHeight) || 6000);
  return [
    gameRectCoordsToLngLat(0, h, w, h),
    gameRectCoordsToLngLat(w, h, w, h),
    gameRectCoordsToLngLat(w, 0, w, h),
    gameRectCoordsToLngLat(0, 0, w, h),
  ];
}

export function getWorldMaxBounds(
  coordWidth: number,
  coordHeight: number,
): [[number, number], [number, number]] {
  const w = Math.max(100, Number(coordWidth) || 8000);
  const h = Math.max(100, Number(coordHeight) || 6000);
  const sw = gameRectCoordsToLngLat(0, 0, w, h);
  const ne = gameRectCoordsToLngLat(w, h, w, h);
  const padLng = Math.abs(ne[0] - sw[0]) * 0.12;
  const padLat = Math.abs(ne[1] - sw[1]) * 0.12;
  return [
    [sw[0] - padLng, sw[1] - padLat],
    [ne[0] + padLng, ne[1] + padLat],
  ];
}

export function buildUnifiedTacticalGridGeoJson(
  coordWidth: number,
  coordHeight: number,
  divisions = 8,
): FeatureCollection<LineString> {
  const w = Math.max(100, Number(coordWidth) || 8000);
  const h = Math.max(100, Number(coordHeight) || 6000);
  const features: Feature<LineString>[] = [];
  const stepX = w / divisions;
  const stepZ = h / divisions;

  for (let i = 0; i <= divisions; i += 1) {
    const gx = Math.round(i * stepX);
    features.push({
      type: 'Feature',
      properties: { axis: 'x', index: i },
      geometry: {
        type: 'LineString',
        coordinates: [
          gameRectCoordsToLngLat(gx, 0, w, h),
          gameRectCoordsToLngLat(gx, h, w, h),
        ],
      },
    });
    const gz = Math.round(i * stepZ);
    features.push({
      type: 'Feature',
      properties: { axis: 'z', index: i },
      geometry: {
        type: 'LineString',
        coordinates: [
          gameRectCoordsToLngLat(0, gz, w, h),
          gameRectCoordsToLngLat(w, gz, w, h),
        ],
      },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function buildUnifiedWorldFrameGeoJson(
  coordWidth: number,
  coordHeight: number,
): FeatureCollection<Polygon> {
  const [tl, tr, br, bl] = getWorldImageCorners(coordWidth, coordHeight);
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { role: 'frame' },
        geometry: {
          type: 'Polygon',
          coordinates: [[tl, tr, br, bl, tl]],
        },
      },
    ],
  };
}

export interface UnifiedPinFeatureProps {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  district: string;
  description: string;
  accessGuide: string;
  imageUrl: string;
  color: string;
  x: number;
  z: number;
  isSecret: 0 | 1;
  pinned: 0 | 1;
  authorName: string;
  confirmCount: number;
  rejectCount: number;
}

export function buildUnifiedMarkersGeoJson(
  markers: CommunityMarkerRecord[],
  coordWidth: number,
  coordHeight: number,
  options?: {
    isAr?: boolean;
    activeCategory?: string | null;
    searchQuery?: string;
    hideFound?: boolean;
    foundIds?: ReadonlySet<string>;
    myMarkersOnly?: boolean;
    myUid?: string;
  },
): FeatureCollection<Point, UnifiedPinFeatureProps> {
  const isAr = Boolean(options?.isAr);
  const activeCat = (options?.activeCategory || '').trim().toLowerCase();
  const q = (options?.searchQuery || '').trim().toLowerCase();
  const hideFound = Boolean(options?.hideFound);
  const foundIds = options?.foundIds;
  const myMarkersOnly = Boolean(options?.myMarkersOnly);
  const myUid = options?.myUid || '';

  const features: Feature<Point, UnifiedPinFeatureProps>[] = [];
  for (let i = 0; i < markers.length; i += 1) {
    const m = markers[i];
    if (myMarkersOnly && myUid && m.authorUid !== myUid) continue;
    if (hideFound && foundIds?.has(m.id)) continue;
    if (activeCat && activeCat !== 'all' && m.category.toLowerCase() !== activeCat) continue;

    const title = isAr
      ? m.localizedTitle?.ar || m.title
      : m.localizedTitle?.en || m.title;
    const description = isAr
      ? m.localizedDescription?.ar || m.description || ''
      : m.localizedDescription?.en || m.description || '';
    const catMeta = CATEGORY_META_BY_ID[m.category];
    const categoryLabel = isAr
      ? catMeta?.labelAr || m.category
      : catMeta?.labelEn || m.category;
    const district = m.authorName || m.mapId || '';

    if (q) {
      const hay = `${title} ${description} ${m.accessGuide || ''} ${categoryLabel} ${district}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const isSecret: 0 | 1 =
      m.category === 'secret' || m.category === 'mystery' || m.category === 'treasure'
        ? 1
        : 0;

    features.push({
      type: 'Feature',
      id: i,
      properties: {
        id: m.id,
        title,
        category: m.category,
        categoryLabel,
        district,
        description,
        accessGuide: m.accessGuide || '',
        imageUrl: m.imageUrl || '',
        color: catMeta?.color || '#fbbf24',
        x: m.x,
        z: m.z,
        isSecret,
        pinned: m.pinned ? 1 : 0,
        authorName: m.authorName || 'Explorer',
        confirmCount: m.confirmCount || 0,
        rejectCount: m.rejectCount || 0,
      },
      geometry: {
        type: 'Point',
        coordinates: gameRectCoordsToLngLat(m.x, m.z, coordWidth, coordHeight),
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

export interface UnifiedStyleBuildParams {
  mode: UnifiedMapStyleMode;
  imageUrl?: string | null;
  coordWidth: number;
  coordHeight: number;
  centerLngLat: [number, number];
  zoom: number;
  accentColor?: string;
}

/**
 * Resolves the best map artwork URL for a given unified mode from `next/<game>/config.json` styles array.
 * Prefers mode-matching style (`topo`/`atlas`/`night`/`satellite`/`primary`) and resolves `./` paths cleanly.
 */
export function pickNextStyleImageUrl(
  styles: Array<Record<string, unknown>> | undefined,
  mode: UnifiedMapStyleMode,
  fallbackImageUrl?: string,
): string {
  const list = Array.isArray(styles) ? styles : [];
  const urls = list
    .map((s) => ({
      id: String(s?.id || '').toLowerCase(),
      url: String(s?.imageUrl || '').trim(),
    }))
    .filter((x) => Boolean(x.url));

  const pickMatch = (keywords: string[]): string => {
    const found = urls.find((entry) =>
      keywords.some((kw) => entry.id.includes(kw) || entry.url.toLowerCase().includes(kw)),
    );
    return found?.url || '';
  };

  let raw = '';
  if (mode === 'night') {
    raw = pickMatch(['night', 'dark', 'tactical', 'primary', 'world']);
  } else if (mode === 'satellite') {
    raw = pickMatch(['satellite', 'topo', 'terrain', 'primary', 'world']);
  } else {
    raw = pickMatch(['normal', 'day', 'atlas', 'primary', 'world']);
  }

  if (!raw) {
    raw = urls[0]?.url || (fallbackImageUrl || '').trim();
  }
  return raw ? resolveRelativeAssetUrl(raw) : '';
}

/**
 * Builds a complete MapLibre GL v8 StyleSpecification for any community_explore game
 * with the 3 unified visual styles (`normal`, `night`, `satellite`), GeoJSON clustering,
 * secret glow highlights, and optional raster backdrop.
 */
export function buildUnifiedGameMapStyleSpec(
  params: UnifiedStyleBuildParams,
): StyleSpecification {
  const { mode, coordWidth, coordHeight, centerLngLat, zoom } = params;
  const corners = getWorldImageCorners(coordWidth, coordHeight);
  const resolvedImg = (params.imageUrl || '').trim();

  const palette =
    mode === 'normal'
      ? {
          bg: '#cbd5e1',
          frameFill: '#e2e8f0',
          frameOutline: '#94a3b8',
          gridLine: '#64748b',
          gridOpacity: 0.28,
          rasterPaint: {
            'raster-opacity': 0.96,
            'raster-saturation': 0.08,
            'raster-contrast': 0.1,
            'raster-brightness-min': 0.04,
            'raster-brightness-max': 1.0,
          },
        }
      : mode === 'satellite'
        ? {
            bg: '#082534',
            frameFill: '#123824',
            frameOutline: '#38633d',
            gridLine: '#fde68a',
            gridOpacity: 0.16,
            rasterPaint: {
              'raster-opacity': 0.98,
              'raster-saturation': 0.32,
              'raster-contrast': 0.22,
              'raster-brightness-min': 0.02,
              'raster-brightness-max': 0.98,
            },
          }
        : {
            bg: '#06131f',
            frameFill: '#0b1829',
            frameOutline: '#1e3a5f',
            gridLine: '#38bdf8',
            gridOpacity: 0.18,
            rasterPaint: {
              'raster-opacity': 0.86,
              'raster-saturation': -0.35,
              'raster-contrast': 0.24,
              'raster-brightness-min': 0.0,
              'raster-brightness-max': 0.72,
            },
          };

  const sources: StyleSpecification['sources'] = {
    'world-frame': {
      type: 'geojson',
      data: buildUnifiedWorldFrameGeoJson(coordWidth, coordHeight),
    },
    'tactical-grid': {
      type: 'geojson',
      data: buildUnifiedTacticalGridGeoJson(coordWidth, coordHeight),
    },
    locations: {
      type: 'geojson',
      cluster: true,
      clusterMaxZoom: 6,
      clusterRadius: 48,
      clusterMinPoints: 2,
      data: { type: 'FeatureCollection', features: [] },
    },
  };

  if (resolvedImg) {
    sources['world-raster'] = {
      type: 'image',
      url: resolvedImg,
      coordinates: corners,
    };
  }

  const layers: StyleSpecification['layers'] = [
    {
      id: 'world-bg',
      type: 'background',
      paint: {
        'background-color': palette.bg,
      },
    },
    {
      id: 'world-frame-fill',
      type: 'fill',
      source: 'world-frame',
      paint: {
        'fill-color': palette.frameFill,
        'fill-outline-color': palette.frameOutline,
      },
    },
  ];

  if (resolvedImg) {
    layers.push({
      id: 'world-raster-layer',
      type: 'raster',
      source: 'world-raster',
      paint: palette.rasterPaint,
    });
  }

  layers.push(
    {
      id: 'tactical-grid-lines',
      type: 'line',
      source: 'tactical-grid',
      paint: {
        'line-color': palette.gridLine,
        'line-width': 1,
        'line-opacity': palette.gridOpacity,
        'line-dasharray': [3, 3],
      },
    },
    {
      id: 'locations-clusters',
      type: 'circle',
      source: 'locations',
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': [
          'step',
          ['get', 'point_count'],
          '#38bdf8',
          12,
          '#f59e0b',
          40,
          '#a855f7',
        ],
        'circle-radius': [
          'step',
          ['get', 'point_count'],
          16,
          12,
          20,
          40,
          24,
        ],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#090d14',
        'circle-opacity': 0.92,
      },
    },
    {
      id: 'locations-unclustered-glow',
      type: 'circle',
      source: 'locations',
      filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'isSecret'], 1]],
      paint: {
        'circle-color': params.accentColor || '#34d399',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 8, 5, 12, 8, 15],
        'circle-opacity': 0.28,
      },
    },
    {
      id: 'locations-unclustered',
      type: 'circle',
      source: 'locations',
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['coalesce', ['get', 'color'], '#fbbf24'],
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          2,
          ['case', ['==', ['get', 'isSecret'], 1], 5.5, 4.5],
          5,
          ['case', ['==', ['get', 'isSecret'], 1], 7.5, 6],
          8,
          ['case', ['==', ['get', 'isSecret'], 1], 9.5, 8],
        ],
        'circle-stroke-width': ['case', ['==', ['get', 'isSecret'], 1], 2.2, 1.5],
        'circle-stroke-color': '#090d14',
      },
    },
    {
      id: 'locations-selected-ring',
      type: 'circle',
      source: 'locations',
      filter: ['==', ['get', 'id'], '__none__'],
      paint: {
        'circle-color': 'transparent',
        'circle-radius': 14,
        'circle-stroke-width': 3,
        'circle-stroke-color': '#ffffff',
      },
    },
  );

  return {
    version: 8,
    name: `Atlas Unified (${mode})`,
    center: centerLngLat,
    zoom,
    light: getUnifiedLightSpec(mode),
    sources,
    layers,
  };
}
