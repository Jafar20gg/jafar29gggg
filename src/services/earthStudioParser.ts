import { normalizePinCategory } from '../components/TacticalIcons';
import type {
  CameraWaypoint,
  EarthFeature,
  EarthStudioSource,
  GeoCoordPoint,
  SpawnAvailability,
  TacticalPin,
} from '../types';

export interface ParseEarthSourceResult {
  ok: boolean;
  source?: EarthStudioSource;
  importedPins?: TacticalPin[];
  error?: string;
}

function clampGameCoord(v: number): number {
  if (!Number.isFinite(v)) return 500;
  return Math.max(-5000, Math.min(10000, Number(v.toFixed(2))));
}

function isEarthLikeRange(pts: GeoCoordPoint[]): boolean {
  if (pts.length === 0) return false;
  return pts.every(
    (p) => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && (p.lng < 0 || p.lat < 90),
  );
}

/**
 * Projects geographic coordinates (e.g. from external KML/Earth Studio exports)
 * cleanly into our [120..880] CRS.Simple game map grid so imported overlays always
 * land visibly inside the game canvas instead of off-grid.
 */
function normalizeCoordsToGameGrid(
  features: EarthFeature[],
  importedPins: TacticalPin[],
): void {
  const allPts: GeoCoordPoint[] = [];
  for (const f of features) {
    allPts.push(...f.coords);
  }
  for (const p of importedPins) {
    allPts.push({ lng: p.lng, lat: p.lat });
  }

  // If coordinates are already game-world [0..1000], leave untouched!
  const alreadyGameGrid =
    allPts.length > 0 &&
    allPts.every((p) => p.lng >= 0 && p.lng <= 1000 && p.lat >= 0 && p.lat <= 1000);
  if (alreadyGameGrid || !isEarthLikeRange(allPts)) return;

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const p of allPts) {
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }

  const spanLng = Math.max(0.0001, maxLng - minLng);
  const spanLat = Math.max(0.0001, maxLat - minLat);
  const projectLng = (lng: number) =>
    allPts.length === 1 || spanLng < 0.0002 ? 500 : Number((160 + ((lng - minLng) / spanLng) * 680).toFixed(2));
  const projectLat = (lat: number) =>
    allPts.length === 1 || spanLat < 0.0002 ? 500 : Number((160 + ((lat - minLat) / spanLat) * 680).toFixed(2));

  for (const f of features) {
    f.coords = f.coords.map((pt) => ({ lng: projectLng(pt.lng), lat: projectLat(pt.lat) }));
  }
  for (const pin of importedPins) {
    pin.lng = projectLng(pin.lng);
    pin.lat = projectLat(pin.lat);
  }
}

function computeBounds(features: EarthFeature[], cameraTrack: CameraWaypoint[]) {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  for (const feat of features) {
    for (const pt of feat.coords) {
      if (pt.lng < minLng) minLng = pt.lng;
      if (pt.lng > maxLng) maxLng = pt.lng;
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
    }
  }

  for (const cam of cameraTrack) {
    if (cam.lng < minLng) minLng = cam.lng;
    if (cam.lng > maxLng) maxLng = cam.lng;
    if (cam.lat < minLat) minLat = cam.lat;
    if (cam.lat > maxLat) maxLat = cam.lat;
  }

  if (!Number.isFinite(minLng)) {
    return { minLng: 0, minLat: 0, maxLng: 1000, maxLat: 1000 };
  }

  return {
    minLng: clampGameCoord(minLng),
    minLat: clampGameCoord(minLat),
    maxLng: clampGameCoord(maxLng),
    maxLat: clampGameCoord(maxLat),
  };
}

function parseKmlCoordString(raw: string): GeoCoordPoint[] {
  return raw
    .trim()
    .split(/\s+/)
    .map((tuple) => {
      const [lngStr, latStr] = tuple.split(',');
      const lng = Number(lngStr);
      const lat = Number(latStr);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
      return { lng: clampGameCoord(lng), lat: clampGameCoord(lat) };
    })
    .filter((pt): pt is GeoCoordPoint => pt !== null);
}

function parseKmlPayload(rawText: string, gameId: string, fileName: string): ParseEarthSourceResult {
  const features: EarthFeature[] = [];
  const placemarkRegex = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = placemarkRegex.exec(rawText)) !== null) {
    idx += 1;
    const block = match[1];
    const nameMatch = block.match(/<name>([\s\S]*?)<\/name>/i);
    const title = (nameMatch?.[1] || `KML Feature ${idx}`).replace(/<!\[CDATA\[|\]\]>/g, '').trim().slice(0, 100);

    const pointMatch = block.match(/<Point\b[^>]*>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/Point>/i);
    const lineMatch = block.match(/<LineString\b[^>]*>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/LineString>/i);
    const polyMatch = block.match(/<Polygon\b[^>]*>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/Polygon>/i);

    if (pointMatch) {
      const pts = parseKmlCoordString(pointMatch[1]);
      if (pts.length > 0) {
        features.push({
          id: `kml_pt_${idx}`,
          title,
          category: 'landmark',
          kind: 'point',
          coords: [pts[0]],
        });
      }
    }
    if (lineMatch) {
      const pts = parseKmlCoordString(lineMatch[1]);
      if (pts.length >= 2) {
        features.push({
          id: `kml_ln_${idx}`,
          title,
          category: 'route',
          kind: 'line',
          coords: pts.slice(0, 400),
        });
      }
    }
    if (polyMatch) {
      const pts = parseKmlCoordString(polyMatch[1]);
      if (pts.length >= 3) {
        features.push({
          id: `kml_pg_${idx}`,
          title,
          category: 'bank',
          kind: 'polygon',
          coords: pts.slice(0, 400),
        });
      }
    }
  }

  if (features.length === 0) {
    const bareCoords = /<coordinates>([\s\S]*?)<\/coordinates>/gi;
    let bareMatch: RegExpExecArray | null;
    while ((bareMatch = bareCoords.exec(rawText)) !== null) {
      const pts = parseKmlCoordString(bareMatch[1]);
      if (pts.length === 1) {
        features.push({ id: `kml_pt_${features.length + 1}`, title: `Point ${features.length + 1}`, category: 'landmark', kind: 'point', coords: pts });
      } else if (pts.length >= 2) {
        features.push({ id: `kml_ln_${features.length + 1}`, title: `Route ${features.length + 1}`, category: 'route', kind: 'line', coords: pts.slice(0, 400) });
      }
    }
  }

  if (features.length === 0) {
    return { ok: false, error: 'KML contains no valid <Point>, <LineString>, or <Polygon> coordinates.' };
  }

  const trimmed = features.slice(0, 200);
  normalizeCoordsToGameGrid(trimmed, []);
  return {
    ok: true,
    source: {
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      name: fileName || 'Imported KML Layer',
      format: 'kml',
      visible: true,
      featureCount: trimmed.length,
      bounds: computeBounds(trimmed, []),
      features: trimmed,
      cameraTrack: [],
      importedAt: Date.now(),
    },
  };
}

function extractRingCoords(rawRing: unknown): GeoCoordPoint[] {
  if (!Array.isArray(rawRing)) return [];
  return rawRing
    .map((pair) => {
      if (!Array.isArray(pair) || pair.length < 2) return null;
      const lng = Number(pair[0]);
      const lat = Number(pair[1]);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
      return { lng: clampGameCoord(lng), lat: clampGameCoord(lat) };
    })
    .filter((pt): pt is GeoCoordPoint => pt !== null);
}

function normalizeAvailability(raw?: unknown): SpawnAvailability {
  const s = String(raw || '').toLowerCase();
  if (s.includes('night') || s.includes('ليل')) return 'night';
  if (s.includes('day') || s.includes('نهار')) return 'day';
  if (s.includes('cond') || s.includes('fog') || s.includes('rain') || s.includes('طقس')) return 'conditional';
  return 'always';
}

function convertRawMarkerToPin(raw: any, gameId: string, idx: number): TacticalPin | null {
  const lat = Number(raw?.y ?? raw?.lat ?? raw?.latitude ?? raw?.coords?.[1] ?? raw?.geometry?.coordinates?.[1]);
  const lng = Number(raw?.x ?? raw?.lng ?? raw?.lon ?? raw?.longitude ?? raw?.coords?.[0] ?? raw?.geometry?.coordinates?.[0]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const props = raw?.properties && typeof raw.properties === 'object' ? raw.properties : raw;
  const titleEn = String(props?.title?.en || props?.titleEn || props?.name || props?.title || `Imported Marker ${idx + 1}`).slice(0, 120);
  const titleAr = String(props?.title?.ar || props?.titleAr || props?.nameAr || titleEn).slice(0, 120);
  const descEn = String(props?.description?.en || props?.descriptionEn || props?.description || `${titleEn} imported locally into Atlas GameNews.`).slice(0, 600);
  const descAr = String(props?.description?.ar || props?.descriptionAr || descEn).slice(0, 600);
  const category = normalizePinCategory(props?.category || props?.type || props?.icon);
  const availability = normalizeAvailability(props?.spawnTiming?.availability || props?.availability || props?.timeWindow || props?.timing);

  return {
    id: String(props?.id || `pin_imp_${Date.now()}_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
    gameId,
    title: { ar: titleAr, en: titleEn },
    category,
    lat: clampGameCoord(lat),
    lng: clampGameCoord(lng),
    sectorLabel: String(props?.sectorLabel || props?.region || props?.district || 'Imported Sector').slice(0, 80),
    description: { ar: descAr, en: descEn },
    spawnTiming: {
      availability,
      timingLabel: {
        ar: String(props?.spawnTiming?.timingLabel?.ar || props?.timingAr || (availability === 'night' ? 'ليلاً فقط (22:00–04:00)' : 'متاح دائماً 24/7')),
        en: String(props?.spawnTiming?.timingLabel?.en || props?.timingEn || (availability === 'night' ? 'Night Only (22:00–04:00)' : 'Always Available 24/7')),
      },
      respawnTimer: {
        ar: String(props?.spawnTiming?.respawnTimer?.ar || props?.respawnAr || 'إعادة الظهور: كل 30 دقيقة'),
        en: String(props?.spawnTiming?.respawnTimer?.en || props?.respawnEn || 'Respawn: Every 30 min'),
      },
      weatherCondition: {
        ar: String(props?.spawnTiming?.weatherCondition?.ar || props?.weatherAr || 'جميع الأحوال الجوية'),
        en: String(props?.spawnTiming?.weatherCondition?.en || props?.weatherEn || 'All Weather Conditions'),
      },
    },
    guide: {
      accessRoute: {
        ar: String(props?.guide?.accessRoute?.ar || props?.accessAr || descAr),
        en: String(props?.guide?.accessRoute?.en || props?.accessEn || descEn),
      },
      hazards: {
        ar: String(props?.guide?.hazards?.ar || props?.hazardsAr || 'دوريات حراسة محلية ومنحدرات مكشوفة'),
        en: String(props?.guide?.hazards?.en || props?.hazardsEn || 'Local patrol units and exposed approach angles'),
      },
      expectedReward: {
        ar: String(props?.guide?.expectedReward?.ar || props?.rewardAr || 'غنائم وموارد تكتيكية موثقة'),
        en: String(props?.guide?.expectedReward?.en || props?.rewardEn || 'Verified tactical loot and rare rewards'),
      },
    },
    discovered: false,
    status: 'published',
    updatedAt: Date.now(),
  };
}

function parseGeoJsonObject(parsed: any, gameId: string, fileName: string): ParseEarthSourceResult {
  const rawFeatures =
    parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)
      ? parsed.features
      : parsed?.type === 'Feature'
        ? [parsed]
        : [];

  const features: EarthFeature[] = [];
  const importedPins: TacticalPin[] = [];

  rawFeatures.forEach((feat: any, idx: number) => {
    const geom = feat?.geometry;
    if (!geom || typeof geom.type !== 'string') return;
    const props = feat?.properties && typeof feat.properties === 'object' ? feat.properties : {};
    const title = String(props.title || props.name || `Feature ${idx + 1}`).slice(0, 100);
    const category = String(props.category || 'route').slice(0, 36);

    if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const lng = clampGameCoord(Number(geom.coordinates[0]));
      const lat = clampGameCoord(Number(geom.coordinates[1]));
      features.push({ id: `gj_pt_${idx + 1}`, title, category, kind: 'point', coords: [{ lng, lat }] });
      const pin = convertRawMarkerToPin(feat, gameId, idx);
      if (pin) importedPins.push(pin);
    } else if (geom.type === 'LineString') {
      const coords = extractRingCoords(geom.coordinates);
      if (coords.length >= 2) {
        features.push({ id: `gj_ln_${idx + 1}`, title, category, kind: 'line', coords: coords.slice(0, 400) });
      }
    } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && geom.coordinates[0]) {
      const coords = extractRingCoords(geom.coordinates[0]);
      if (coords.length >= 3) {
        features.push({ id: `gj_pg_${idx + 1}`, title, category, kind: 'polygon', coords: coords.slice(0, 400) });
      }
    } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
      geom.coordinates.forEach((line: unknown, subIdx: number) => {
        const coords = extractRingCoords(line);
        if (coords.length >= 2) {
          features.push({ id: `gj_mln_${idx + 1}_${subIdx + 1}`, title, category, kind: 'line', coords: coords.slice(0, 400) });
        }
      });
    }
  });

  if (features.length === 0) {
    return { ok: false, error: 'GeoJSON contains no valid Point, LineString, or Polygon features.' };
  }

  const trimmed = features.slice(0, 200);
  const slicedPins = importedPins.slice(0, 150);
  normalizeCoordsToGameGrid(trimmed, slicedPins);
  return {
    ok: true,
    importedPins: slicedPins,
    source: {
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      name: fileName || 'Imported GeoJSON Layer',
      format: 'geojson',
      visible: true,
      featureCount: trimmed.length,
      bounds: computeBounds(trimmed, []),
      features: trimmed,
      cameraTrack: [],
      importedAt: Date.now(),
    },
  };
}

function parseRopkeMarkerArray(parsed: any, gameId: string, fileName: string): ParseEarthSourceResult {
  const rawList: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.markers)
      ? parsed.markers
      : Array.isArray(parsed?.locations)
        ? parsed.locations
        : Array.isArray(parsed?.pins)
          ? parsed.pins
          : [];

  if (rawList.length === 0) {
    return { ok: false, error: 'Marker JSON contains no readable x/y or lat/lng markers.' };
  }

  const importedPins: TacticalPin[] = [];
  const features: EarthFeature[] = [];

  rawList.slice(0, 150).forEach((item, idx) => {
    const pin = convertRawMarkerToPin(item, gameId, idx);
    if (pin) {
      importedPins.push(pin);
      features.push({
        id: `ropke_${idx + 1}`,
        title: pin.title.en,
        category: pin.category,
        kind: 'point',
        coords: [{ lng: pin.lng, lat: pin.lat }],
      });
    }
  });

  if (importedPins.length === 0) {
    return { ok: false, error: 'No valid coordinates found in marker JSON.' };
  }

  normalizeCoordsToGameGrid(features, importedPins);

  return {
    ok: true,
    importedPins,
    source: {
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      name: fileName || 'Unified Game Marker Catalog (JSON)',
      format: 'geojson',
      visible: true,
      featureCount: features.length,
      bounds: computeBounds(features, []),
      features,
      cameraTrack: [],
      importedAt: Date.now(),
    },
  };
}

function parseEarthStudioJson(parsed: any, gameId: string, fileName: string): ParseEarthSourceResult {
  const cameraTrack: CameraWaypoint[] = [];
  const features: EarthFeature[] = [];

  const rawTrack =
    Array.isArray(parsed?.cameraTrack)
      ? parsed.cameraTrack
      : Array.isArray(parsed?.trackPoints)
        ? parsed.trackPoints
        : Array.isArray(parsed?.keyframes)
          ? parsed.keyframes
          : [];

  for (const kp of rawTrack) {
    const pos = kp?.coordinate || kp?.position || kp;
    const lat = Number(pos?.latitude ?? pos?.lat ?? pos?.y);
    const lng = Number(pos?.longitude ?? pos?.lng ?? pos?.lon ?? pos?.x);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      cameraTrack.push({
        lat: clampGameCoord(lat),
        lng: clampGameCoord(lng),
        alt: Number(pos?.altitude ?? pos?.alt ?? 420) || 420,
        tilt: Number(kp?.tilt ?? kp?.pitch ?? 45) || 45,
        heading: Number(kp?.heading ?? kp?.rotation ?? 0) || 0,
      });
    }
  }

  const rawWaypoints = Array.isArray(parsed?.waypoints) ? parsed.waypoints : [];
  const importedPins: TacticalPin[] = [];
  rawWaypoints.forEach((wp: any, idx: number) => {
    const lat = Number(wp?.y ?? wp?.lat ?? wp?.latitude);
    const lng = Number(wp?.x ?? wp?.lng ?? wp?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      features.push({
        id: `esp_wp_${idx + 1}`,
        title: String(wp?.name || wp?.title || `Game Waypoint ${idx + 1}`).slice(0, 100),
        category: String(wp?.category || 'landmark').slice(0, 36),
        kind: 'point',
        coords: [{ lng: clampGameCoord(lng), lat: clampGameCoord(lat) }],
      });
      const pin = convertRawMarkerToPin(wp, gameId, idx);
      if (pin) importedPins.push(pin);
    }
  });

  if (cameraTrack.length >= 2) {
    features.unshift({
      id: 'esp_cam_path',
      title: `${fileName || 'Custom'} Route Track`,
      category: 'route',
      kind: 'line',
      coords: cameraTrack.map((c) => ({ lng: c.lng, lat: c.lat })),
    });
  } else if (cameraTrack.length === 1 && features.length === 0) {
    features.push({
      id: 'esp_cam_anchor',
      title: `${fileName || 'Custom'} Anchor`,
      category: 'landmark',
      kind: 'point',
      coords: [{ lng: cameraTrack[0].lng, lat: cameraTrack[0].lat }],
    });
  }

  if (features.length === 0 && cameraTrack.length === 0) {
    return {
      ok: false,
      error: 'Dataset payload has no readable coordinates, routes, or waypoints.',
    };
  }

  normalizeCoordsToGameGrid(features, importedPins);

  return {
    ok: true,
    importedPins: importedPins.length > 0 ? importedPins : undefined,
    source: {
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      name: fileName || 'Game Route Dataset',
      format: 'earth-studio',
      visible: true,
      featureCount: features.length,
      bounds: computeBounds(features, cameraTrack),
      features: features.slice(0, 200),
      cameraTrack: cameraTrack.slice(0, 100),
      importedAt: Date.now(),
    },
  };
}

export function parseAndValidateMapSource(
  rawText: string,
  gameId: string,
  fileName = 'Imported Source',
): ParseEarthSourceResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Source payload is empty.' };
  }

  if (trimmed.startsWith('<') || /\.kml$/i.test(fileName)) {
    return parseKmlPayload(trimmed, gameId, fileName);
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed?.type === 'FeatureCollection' || parsed?.type === 'Feature') {
      return parseGeoJsonObject(parsed, gameId, fileName);
    }
    if (
      Array.isArray(parsed) ||
      Array.isArray(parsed?.markers) ||
      Array.isArray(parsed?.locations) ||
      Array.isArray(parsed?.pins)
    ) {
      return parseRopkeMarkerArray(parsed, gameId, fileName);
    }
    return parseEarthStudioJson(parsed, gameId, fileName);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON/KML syntax: ${err.message}` : 'Invalid source syntax.',
    };
  }
}

export function earthSourcesToGeoJson(sources: EarthStudioSource[]) {
  const features: Array<{
    type: 'Feature';
    properties: { id: string; title: string; category: string; sourceName: string };
    geometry:
      | { type: 'Point'; coordinates: [number, number] }
      | { type: 'LineString'; coordinates: Array<[number, number]> }
      | { type: 'Polygon'; coordinates: Array<Array<[number, number]>> };
  }> = [];

  for (const src of sources) {
    if (!src.visible) continue;
    for (const feat of src.features) {
      if (feat.kind === 'point' && feat.coords[0]) {
        features.push({
          type: 'Feature',
          properties: {
            id: feat.id,
            title: feat.title,
            category: feat.category,
            sourceName: src.name,
          },
          geometry: {
            type: 'Point',
            coordinates: [feat.coords[0].lng, feat.coords[0].lat],
          },
        });
      } else if (feat.kind === 'line' && feat.coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: {
            id: feat.id,
            title: feat.title,
            category: feat.category,
            sourceName: src.name,
          },
          geometry: {
            type: 'LineString',
            coordinates: feat.coords.map((pt) => [pt.lng, pt.lat]),
          },
        });
      } else if (feat.kind === 'polygon' && feat.coords.length >= 3) {
        const ring: Array<[number, number]> = feat.coords.map((pt) => [pt.lng, pt.lat]);
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          ring.push([first[0], first[1]]);
        }
        features.push({
          type: 'Feature',
          properties: {
            id: feat.id,
            title: feat.title,
            category: feat.category,
            sourceName: src.name,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [ring],
          },
        });
      }
    }
  }

  return {
    type: 'FeatureCollection' as const,
    features,
  };
}
