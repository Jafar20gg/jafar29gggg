import type { CameraWaypoint, EarthFeature, EarthStudioSource, GeoCoordPoint } from '../types';

export interface ParseEarthSourceResult {
  ok: boolean;
  source?: EarthStudioSource;
  error?: string;
}

function clampLng(v: number): number {
  return Math.max(-180, Math.min(180, Number.isFinite(v) ? v : 0));
}

function clampLat(v: number): number {
  return Math.max(-90, Math.min(90, Number.isFinite(v) ? v : 0));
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
    return { minLng: -80.2, minLat: 25.75, maxLng: -80.12, maxLat: 25.79 };
  }

  return {
    minLng: clampLng(minLng),
    minLat: clampLat(minLat),
    maxLng: clampLng(maxLng),
    maxLat: clampLat(maxLat),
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
      return { lng: clampLng(lng), lat: clampLat(lat) };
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
          category: 'waypoint',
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
          category: 'zone',
          kind: 'polygon',
          coords: pts.slice(0, 400),
        });
      }
    }
  }

  // Also tolerate standalone <coordinates> blocks if no <Placemark> wrapper was included
  if (features.length === 0) {
    const bareCoords = /<coordinates>([\s\S]*?)<\/coordinates>/gi;
    let bareMatch: RegExpExecArray | null;
    while ((bareMatch = bareCoords.exec(rawText)) !== null) {
      const pts = parseKmlCoordString(bareMatch[1]);
      if (pts.length === 1) {
        features.push({ id: `kml_pt_${features.length + 1}`, title: `Point ${features.length + 1}`, category: 'waypoint', kind: 'point', coords: pts });
      } else if (pts.length >= 2) {
        features.push({ id: `kml_ln_${features.length + 1}`, title: `Route ${features.length + 1}`, category: 'route', kind: 'line', coords: pts.slice(0, 400) });
      }
    }
  }

  if (features.length === 0) {
    return { ok: false, error: 'KML contains no valid <Point>, <LineString>, or <Polygon> coordinates.' };
  }

  const trimmed = features.slice(0, 200);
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
      return { lng: clampLng(lng), lat: clampLat(lat) };
    })
    .filter((pt): pt is GeoCoordPoint => pt !== null);
}

function parseGeoJsonObject(parsed: any, gameId: string, fileName: string): ParseEarthSourceResult {
  const rawFeatures =
    parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)
      ? parsed.features
      : parsed?.type === 'Feature'
        ? [parsed]
        : [];

  const features: EarthFeature[] = [];
  rawFeatures.forEach((feat: any, idx: number) => {
    const geom = feat?.geometry;
    if (!geom || typeof geom.type !== 'string') return;
    const props = feat?.properties && typeof feat.properties === 'object' ? feat.properties : {};
    const title = String(props.title || props.name || `Feature ${idx + 1}`).slice(0, 100);
    const category = String(props.category || 'route').slice(0, 36);

    if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
      const lng = clampLng(Number(geom.coordinates[0]));
      const lat = clampLat(Number(geom.coordinates[1]));
      features.push({ id: `gj_pt_${idx + 1}`, title, category, kind: 'point', coords: [{ lng, lat }] });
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
  return {
    ok: true,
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

function parseEarthStudioJson(parsed: any, gameId: string, fileName: string): ParseEarthSourceResult {
  const cameraTrack: CameraWaypoint[] = [];
  const features: EarthFeature[] = [];

  // Format A: Direct cameraTrack / keyframes / trackPoints array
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
    const lat = Number(pos?.latitude ?? pos?.lat);
    const lng = Number(pos?.longitude ?? pos?.lng ?? pos?.lon);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      cameraTrack.push({
        lat: clampLat(lat),
        lng: clampLng(lng),
        alt: Number(pos?.altitude ?? pos?.alt ?? 420) || 420,
        tilt: Number(kp?.tilt ?? kp?.pitch ?? 45) || 45,
        heading: Number(kp?.heading ?? kp?.rotation ?? 0) || 0,
      });
    }
  }

  // Format B: Real Google Earth Studio .esp JSON with scenes[0].attributes (Position/Rotation)
  if (cameraTrack.length === 0 && Array.isArray(parsed?.scenes)) {
    const firstScene = parsed.scenes[0];
    const attrs = Array.isArray(firstScene?.attributes) ? firstScene.attributes : [];
    const latAttr = attrs.find((a: any) => /latitude/i.test(String(a?.type || a?.name || '')));
    const lngAttr = attrs.find((a: any) => /longitude/i.test(String(a?.type || a?.name || '')));
    const altAttr = attrs.find((a: any) => /altitude/i.test(String(a?.type || a?.name || '')));
    const kLat = Array.isArray(latAttr?.keyframes) ? latAttr.keyframes : [];
    const kLng = Array.isArray(lngAttr?.keyframes) ? lngAttr.keyframes : [];
    const len = Math.min(kLat.length, kLng.length, 100);
    for (let i = 0; i < len; i += 1) {
      const lat = Number(kLat[i]?.value);
      const lng = Number(kLng[i]?.value);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        cameraTrack.push({
          lat: clampLat(lat),
          lng: clampLng(lng),
          alt: Number(altAttr?.keyframes?.[i]?.value ?? 500) || 500,
          tilt: 48,
          heading: 0,
        });
      }
    }
  }

  // Optional embedded waypoints / markers
  const rawWaypoints = Array.isArray(parsed?.waypoints) ? parsed.waypoints : [];
  rawWaypoints.forEach((wp: any, idx: number) => {
    const lat = Number(wp?.lat ?? wp?.latitude);
    const lng = Number(wp?.lng ?? wp?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      features.push({
        id: `esp_wp_${idx + 1}`,
        title: String(wp?.name || wp?.title || `Earth Studio Waypoint ${idx + 1}`).slice(0, 100),
        category: String(wp?.category || 'waypoint').slice(0, 36),
        kind: 'point',
        coords: [{ lng: clampLng(lng), lat: clampLat(lat) }],
      });
    }
  });

  if (cameraTrack.length >= 2) {
    features.unshift({
      id: 'esp_cam_path',
      title: `${fileName || 'Earth Studio'} Camera Track`,
      category: 'route',
      kind: 'line',
      coords: cameraTrack.map((c) => ({ lng: c.lng, lat: c.lat })),
    });
  } else if (cameraTrack.length === 1 && features.length === 0) {
    features.push({
      id: 'esp_cam_anchor',
      title: `${fileName || 'Earth Studio'} Camera Anchor`,
      category: 'waypoint',
      kind: 'point',
      coords: [{ lng: cameraTrack[0].lng, lat: cameraTrack[0].lat }],
    });
  }

  if (features.length === 0 && cameraTrack.length === 0) {
    return {
      ok: false,
      error: 'Earth Studio payload has no readable camera keyframes or waypoints.',
    };
  }

  return {
    ok: true,
    source: {
      id: `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gameId,
      name: fileName || 'Google Earth Studio Project (.esp)',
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

/**
 * Validates and auto-merges KML, GeoJSON, or Google Earth Studio (.esp / .json) payloads.
 */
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
