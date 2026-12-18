import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ARMA_REFORGER_MAPS,
  type ArmaLandmarkPoi,
  type ArmaTerrainId,
  clampGameCoordsToWorld,
  sampleTerrainElevationM,
} from '../data/armaReforgerMaps';
import {
  type ArmaOriginOffset,
  discoverArmaFolderMetadata,
  formatEnfusionTileUrl,
} from '../services/armaCatalogService';
import {
  getPrimaryRemoteTerrainMedia,
  type ResolvedTerrainMedia,
  resolveTerrainMapMedia,
} from '../services/armaPreviewDb';
import type { MortarFiringSolution } from '../services/armaReforgerBallistics';
import type { LocaleCode } from '../types';

export type ArmaBasemapStyle = 'topographic' | 'tactical_dark' | 'satellite';
export type ArmaPlacementTarget = 'target' | 'mortar';

interface ArmaReforgerMapCanvasProps {
  locale: LocaleCode;
  terrainId: ArmaTerrainId;
  basemap: ArmaBasemapStyle;
  showGrid: boolean;
  showPois: boolean;
  showDistanceCircles?: boolean;
  distanceCircleStep?: number;
  placementTarget: ArmaPlacementTarget;
  mortarPos: { x: number; y: number };
  targetPos: { x: number; y: number };
  solution: MortarFiringSolution;
  calibratedWorldSizeMeters?: number;
  originOffset?: ArmaOriginOffset;
  invertY?: boolean;
  gridSizeMeters?: number;
  calibratedPois?: ArmaLandmarkPoi[];
  tileUrlTemplate?: string;
  mediaRevision?: number;
  onMediaResolved?: (media: ResolvedTerrainMedia) => void;
  onSetMortarPos: (x: number, y: number, buildingHeightM?: number) => void;
  onSetTargetPos: (x: number, y: number, buildingHeightM?: number) => void;
  onHoverCoords?: (coords: { x: number; y: number; elevM: number } | null) => void;
  onSelectPoi?: (poi: { name: string; elevM: number; x: number; y: number } | null) => void;
  mapControlRef?: React.MutableRefObject<{
    zoomIn: () => void;
    zoomOut: () => void;
    fitIsland: () => void;
    focusSolution: () => void;
    flyToPoint: (x: number, y: number) => void;
  } | null>;
}

interface EnfusionJsonLocation {
  id: string;
  name: string;
  nameAr?: string;
  kind?: ArmaLandmarkPoi['kind'];
  gameCoords: [number, number];
  elevM?: number;
}

interface EnfusionLocationsFile {
  labeledTownLocations?: EnfusionJsonLocation[];
  labeledResourceLocations?: EnfusionJsonLocation[];
  labeledMilitaryBaseLocations?: EnfusionJsonLocation[];
}

export function computeEnfusionLodsTileCoords(
  coords: { z: number; x: number; y: number },
  worldSizeMeters: number,
  referenceZoom = 5,
  edgeToCenterOffsetMeters = 50,
  maxLod = referenceZoom,
): { lod: number; x: number; y: number } | null {
  const lod = Math.max(0, Math.min(maxLod, referenceZoom - Math.round(coords.z)));
  const rawInvertedY = -(coords.y + 1);
  const invertedY = rawInvertedY === 0 ? 0 : rawInvertedY;
  const metersPerTile = 100 * Math.pow(2, lod);
  const maxTileIndex = Math.max(
    0,
    Math.ceil((worldSizeMeters + edgeToCenterOffsetMeters) / metersPerTile) - 1,
  );
  if (coords.x < 0 || invertedY < 0 || coords.x > maxTileIndex || invertedY > maxTileIndex) {
    return null;
  }
  return { lod, x: coords.x, y: invertedY };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * ARMOZE-Map-Editor & EnfusionMapMaker Calibration Helpers:
 * Maps metric game coordinates (gx, gy) <-> Leaflet CRS.Simple [lat, lng]
 * honoring worldSize, originOffset (ox, oy), and invertY.
 */
export function gameCoordsToLatLng(
  gx: number,
  gy: number,
  worldSize: number,
  originOffset: ArmaOriginOffset,
  invertY: boolean,
): [number, number] {
  const lng = originOffset.x + gx;
  const lat = invertY ? originOffset.y + (worldSize - gy) : originOffset.y + gy;
  return [lat, lng];
}

export function latLngToGameCoords(
  lat: number,
  lng: number,
  worldSize: number,
  originOffset: ArmaOriginOffset,
  invertY: boolean,
): { x: number; y: number } {
  const gx = Math.round(lng - originOffset.x);
  const gy = Math.round(invertY ? originOffset.y + worldSize - lat : lat - originOffset.y);
  return { x: gx, y: gy };
}

export type CircleWeight = 'light' | 'medium' | 'strong';

/**
 * Spacing (m) between horizontal distance circles around (M):
 * uses `preferred` (> 0, e.g. 500 or 1000) or the smallest step keeping rings >= 46px apart.
 */
export function pickCircleStep(pxPerMeter: number, preferred = 0): number {
  if (preferred > 0) return preferred;
  return [100, 250, 500, 1000, 2000].find((s) => s * pxPerMeter >= 46) ?? 2000;
}

/** Light lines for fine steps, medium at 500m, strong at 1000m (from Jafar20gg/arma-reforger00). */
export function circleWeight(radius: number): CircleWeight {
  if (radius % 1000 === 0) return 'strong';
  if (radius % 500 === 0) return 'medium';
  return 'light';
}

export function circleRadii(step: number, maxRadius: number, maxCount = 60): number[] {
  const out: number[] = [];
  if (step <= 0) return out;
  for (let r = step; r <= maxRadius && out.length < maxCount; r += step) {
    out.push(r);
  }
  return out;
}

export function pixelsPerMeter(tileSize: number, worldSize: number, zoom: number): number {
  return (tileSize * Math.pow(2, zoom)) / Math.max(1, worldSize);
}

export const ArmaReforgerMapCanvas: React.FC<ArmaReforgerMapCanvasProps> = ({
  locale,
  terrainId,
  basemap,
  showGrid,
  showPois,
  showDistanceCircles = true,
  distanceCircleStep = 0,
  placementTarget,
  mortarPos,
  targetPos,
  solution,
  calibratedWorldSizeMeters,
  originOffset = { x: 0, y: 0 },
  invertY = false,
  gridSizeMeters = 1000,
  calibratedPois,
  tileUrlTemplate,
  mediaRevision = 0,
  onMediaResolved,
  onSetMortarPos,
  onSetTargetPos,
  onHoverCoords,
  onSelectPoi,
  mapControlRef,
}) => {
  const isAr = locale === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  const imageOverlayRef = useRef<L.ImageOverlay | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const gridGroupRef = useRef<L.LayerGroup | null>(null);
  const poiGroupRef = useRef<L.LayerGroup | null>(null);
  const ballisticGroupRef = useRef<L.LayerGroup | null>(null);
  const pinGroupRef = useRef<L.LayerGroup | null>(null);
  const mortarMarkerRef = useRef<L.Marker | null>(null);
  const targetMarkerRef = useRef<L.Marker | null>(null);
  const correctedMarkerRef = useRef<L.Marker | null>(null);
  const draggingPinRef = useRef<'mortar' | 'target' | null>(null);
  const dragThrottleTimerRef = useRef<number | null>(null);
  const pendingDragCoordsRef = useRef<{ pin: 'mortar' | 'target'; x: number; y: number } | null>(null);

  const [currentZoom, setCurrentZoom] = useState<number>(0);
  const [clickedPoiId, setClickedPoiId] = useState<string | null>(null);
  const [jsonPois, setJsonPois] = useState<ArmaLandmarkPoi[] | null>(null);
  const [resolvedMedia, setResolvedMedia] = useState<ResolvedTerrainMedia>(() =>
    getPrimaryRemoteTerrainMedia(terrainId),
  );

  const terrain = useMemo(
    () => ARMA_REFORGER_MAPS[terrainId] || ARMA_REFORGER_MAPS.everon,
    [terrainId],
  );

  const activeWorldSize =
    calibratedWorldSizeMeters && calibratedWorldSizeMeters > 0
      ? calibratedWorldSizeMeters
      : terrain.worldSizeMeters;
  const activeOffsetX = Number.isFinite(originOffset?.x) ? originOffset.x : 0;
  const activeOffsetY = Number.isFinite(originOffset?.y) ? originOffset.y : 0;
  const activeInvertY = Boolean(invertY);
  const activeGridStep =
    gridSizeMeters && gridSizeMeters >= 100 ? gridSizeMeters : terrain.metersPerMajorGrid;

  const worldBounds = useMemo(
    () =>
      L.latLngBounds(
        [activeOffsetY, activeOffsetX],
        [activeOffsetY + activeWorldSize, activeOffsetX + activeWorldSize],
      ),
    [activeOffsetX, activeOffsetY, activeWorldSize],
  );

  const placementTargetRef = useRef(placementTarget);
  const onSetMortarRef = useRef(onSetMortarPos);
  const onSetTargetRef = useRef(onSetTargetPos);
  const onHoverRef = useRef(onHoverCoords);
  const onSelectPoiRef = useRef(onSelectPoi);
  const onMediaResolvedRef = useRef(onMediaResolved);
  const terrainIdRef = useRef(terrainId);
  const mortarPosRef = useRef(mortarPos);
  const targetPosRef = useRef(targetPos);
  const calibrationRef = useRef({
    worldSize: activeWorldSize,
    offset: { x: activeOffsetX, y: activeOffsetY },
    invertY: activeInvertY,
  });

  placementTargetRef.current = placementTarget;
  onSetMortarRef.current = onSetMortarPos;
  onSetTargetRef.current = onSetTargetPos;
  onHoverRef.current = onHoverCoords;
  onSelectPoiRef.current = onSelectPoi;
  onMediaResolvedRef.current = onMediaResolved;
  terrainIdRef.current = terrainId;
  mortarPosRef.current = mortarPos;
  targetPosRef.current = targetPos;
  calibrationRef.current = {
    worldSize: activeWorldSize,
    offset: { x: activeOffsetX, y: activeOffsetY },
    invertY: activeInvertY,
  };

  // Load EnfusionMapMaker JSON locations from public/data/maps/arma/<terrainId>/ or <terrainId>-locations.json
  useEffect(() => {
    let active = true;
    setClickedPoiId(null);
    setJsonPois(null);

    if (calibratedPois && calibratedPois.length > 0) {
      setJsonPois(calibratedPois);
      return () => {
        active = false;
      };
    }

    void (async () => {
      try {
        const armaMeta = await discoverArmaFolderMetadata(terrain.id);
        if (!active) return;
        if (armaMeta?.pois && armaMeta.pois.length > 0) {
          setJsonPois(armaMeta.pois);
          return;
        }
      } catch {
        // Fallback to standard locations JSON
      }

      fetch(`./data/maps/${terrain.id}/${terrain.id}-locations.json`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: EnfusionLocationsFile | null) => {
          if (!active || !data) return;
          const mergedRaw = [
            ...(data.labeledTownLocations || []),
            ...(data.labeledResourceLocations || []),
            ...(data.labeledMilitaryBaseLocations || []),
          ];
          if (mergedRaw.length === 0) return;

          const baseById = new Map(terrain.pois.map((p) => [p.id, p]));
          const parsed: ArmaLandmarkPoi[] = mergedRaw.map((item, idx) => {
            const fallback = baseById.get(item.id);
            return {
              id: item.id || `${terrain.id}_json_${idx}`,
              nameEn: item.name,
              nameAr: item.nameAr || fallback?.nameAr || item.name,
              kind: item.kind || fallback?.kind || 'town',
              x: Math.round(item.gameCoords[0]),
              y: Math.round(item.gameCoords[1]),
              elevM: typeof item.elevM === 'number' ? Math.round(item.elevM) : fallback?.elevM,
              buildingHeightM: fallback?.buildingHeightM,
            };
          });
          setJsonPois(parsed);
        })
        .catch(() => {
          // Fallback smoothly to embedded terrain.pois when running offline or in unit tests
        });
    })();

    return () => {
      active = false;
    };
  }, [terrain, calibratedPois]);

  const activePois = useMemo(() => {
    if (calibratedPois && calibratedPois.length > 0) return calibratedPois;
    return jsonPois ?? terrain.pois;
  }, [calibratedPois, jsonPois, terrain.pois]);

  const activePoisRef = useRef<ArmaLandmarkPoi[]>(activePois);
  activePoisRef.current = activePois;

  const useEnfusionLodsCrs =
    resolvedMedia.kind === 'tiles' && Boolean(resolvedMedia.isEnfusionLods);
  const enfusionDivisor =
    resolvedMedia.kind === 'tiles' && resolvedMedia.enfusionScaleDivisor
      ? resolvedMedia.enfusionScaleDivisor
      : 12.501;
  const enfusionEdgeOffset =
    resolvedMedia.kind === 'tiles' && typeof resolvedMedia.edgeToCenterOffsetMeters === 'number'
      ? resolvedMedia.edgeToCenterOffsetMeters
      : 50;

  // 1. Resolve Primary Live Tiles (or Owner Preview Override)
  useEffect(() => {
    let cancelled = false;
    const immediate = getPrimaryRemoteTerrainMedia(terrain.id);
    setResolvedMedia(immediate);
    void resolveTerrainMapMedia(terrain.id, { tileTemplate: tileUrlTemplate }).then((media) => {
      if (cancelled) return;
      setResolvedMedia(media);
      onMediaResolvedRef.current?.(media);
    });
    return () => {
      cancelled = true;
    };
  }, [terrain.id, tileUrlTemplate, mediaRevision]);

  // 2. Initialize Leaflet (EnfusionMapMaker CustomSimple CRS when LODS tiles exist, or Normalized CRS.Simple)
  useEffect(() => {
    if (!containerRef.current) return;
    const maxW = activeWorldSize;
    const pad = Math.round(maxW * 0.04);

    let activeCrs: L.CRS;
    let mapMinZoom = -1;
    let mapMaxZoom = 6;

    if (useEnfusionLodsCrs) {
      // Exact EnfusionMapMaker reforger-map.js L.CRS.CustomSimple (1/12.501 scale + 50m LOD0 center offset)
      activeCrs = L.Util.extend({}, L.CRS.Simple, {
        transformation: new L.Transformation(
          1 / enfusionDivisor,
          (enfusionEdgeOffset - activeOffsetX) / enfusionDivisor,
          -1 / enfusionDivisor,
          -(enfusionEdgeOffset - activeOffsetY) / enfusionDivisor,
        ),
      }) as L.CRS;
      mapMinZoom = -1;
      mapMaxZoom = 6;
    } else {
      const basePxPerMeter = 256 / maxW;
      activeCrs = L.Util.extend({}, L.CRS.Simple, {
        transformation: new L.Transformation(
          basePxPerMeter,
          -basePxPerMeter * activeOffsetX,
          -basePxPerMeter,
          basePxPerMeter * (maxW + activeOffsetY),
        ),
      }) as L.CRS;
    }

    const map = L.map(containerRef.current, {
      crs: activeCrs,
      minZoom: mapMinZoom,
      maxZoom: mapMaxZoom,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      zoomControl: false,
      maxBounds: L.latLngBounds(
        [activeOffsetY - pad, activeOffsetX - pad],
        [activeOffsetY + maxW + pad, activeOffsetX + maxW + pad],
      ),
      maxBoundsViscosity: 0.85,
    });

    // Dedicated z-index panes: Base map at 200 (crisp rendering), (M) & (T) on top at 750
    const baseImagePane = map.createPane('armaBaseImagePane');
    baseImagePane.style.zIndex = '200';
    baseImagePane.classList.add('arma-crisp-pane');

    const gridPane = map.createPane('armaGridPane');
    gridPane.style.zIndex = '360';
    gridPane.style.pointerEvents = 'none';

    const poiPane = map.createPane('armaPoiPane');
    poiPane.style.zIndex = '460';

    const ballisticPane = map.createPane('armaBallisticPane');
    ballisticPane.style.zIndex = '540';
    ballisticPane.style.pointerEvents = 'none';

    const tacticalPinsPane = map.createPane('armaTacticalPinsPane');
    tacticalPinsPane.style.zIndex = '750';

    mapRef.current = map;
    gridGroupRef.current = L.layerGroup().addTo(map);
    poiGroupRef.current = L.layerGroup().addTo(map);
    ballisticGroupRef.current = L.layerGroup().addTo(map);
    pinGroupRef.current = L.layerGroup().addTo(map);

    map.fitBounds(worldBounds, { padding: [0, 0] });
    setCurrentZoom(map.getZoom());

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const cal = calibrationRef.current;
      const g = latLngToGameCoords(
        ev.latlng.lat,
        ev.latlng.lng,
        cal.worldSize,
        cal.offset,
        cal.invertY,
      );
      const clamped = clampGameCoordsToWorld(terrainIdRef.current, g.x, g.y, cal.worldSize);
      setClickedPoiId(null);
      onSelectPoiRef.current?.(null);
      if (placementTargetRef.current === 'mortar') {
        onSetMortarRef.current(clamped.x, clamped.y, 0);
      } else {
        onSetTargetRef.current(clamped.x, clamped.y, 0);
      }
    });

    map.on('mousemove', (ev: L.LeafletMouseEvent) => {
      const cal = calibrationRef.current;
      const g = latLngToGameCoords(
        ev.latlng.lat,
        ev.latlng.lng,
        cal.worldSize,
        cal.offset,
        cal.invertY,
      );
      if (g.x >= 0 && g.x <= cal.worldSize && g.y >= 0 && g.y <= cal.worldSize) {
        const elevM = sampleTerrainElevationM(
          terrainIdRef.current,
          g.x,
          g.y,
          activePoisRef.current,
        );
        onHoverRef.current?.({ x: g.x, y: g.y, elevM });
      } else {
        onHoverRef.current?.(null);
      }
    });

    map.on('mouseout', () => {
      onHoverRef.current?.(null);
    });

    if (mapControlRef) {
      mapControlRef.current = {
        zoomIn: () => map.zoomIn(0.5),
        zoomOut: () => map.zoomOut(0.5),
        fitIsland: () => map.fitBounds(worldBounds, { padding: [10, 10], animate: true }),
        focusSolution: () => {
          const cal = calibrationRef.current;
          const mLL = gameCoordsToLatLng(
            mortarPosRef.current.x,
            mortarPosRef.current.y,
            cal.worldSize,
            cal.offset,
            cal.invertY,
          );
          const tLL = gameCoordsToLatLng(
            targetPosRef.current.x,
            targetPosRef.current.y,
            cal.worldSize,
            cal.offset,
            cal.invertY,
          );
          const bounds = L.latLngBounds(mLL, tLL).pad(0.35);
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 3, animate: true });
        },
        flyToPoint: (x, y) => {
          const cal = calibrationRef.current;
          const pt = gameCoordsToLatLng(x, y, cal.worldSize, cal.offset, cal.invertY);
          map.setView(pt, Math.max(map.getZoom(), 2.5), { animate: true });
        },
      };
    }

    const invalidate = () => {
      if (mapRef.current) {
        mapRef.current.invalidateSize({ animate: false });
      }
    };
    const rafId = requestAnimationFrame(invalidate);
    const timerId = window.setTimeout(invalidate, 150);
    window.addEventListener('resize', invalidate);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(() => invalidate());
      ro.observe(containerRef.current);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (dragThrottleTimerRef.current !== null) {
        window.clearTimeout(dragThrottleTimerRef.current);
        dragThrottleTimerRef.current = null;
      }
      pendingDragCoordsRef.current = null;
      draggingPinRef.current = null;
      mortarMarkerRef.current = null;
      targetMarkerRef.current = null;
      correctedMarkerRef.current = null;
      window.removeEventListener('resize', invalidate);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      imageOverlayRef.current = null;
      tileLayerRef.current = null;
    };
  }, [
    terrain.id,
    activeWorldSize,
    activeOffsetX,
    activeOffsetY,
    worldBounds,
    mapControlRef,
    useEnfusionLodsCrs,
    enfusionDivisor,
    enfusionEdgeOffset,
  ]);

  // 3. Attach Active TileLayer.InvertedY / ImageOverlay matching resolvedMedia
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let cancelled = false;

    const clearBaseLayers = () => {
      if (imageOverlayRef.current) {
        map.removeLayer(imageOverlayRef.current);
        imageOverlayRef.current = null;
      }
      if (tileLayerRef.current) {
        map.removeLayer(tileLayerRef.current);
        tileLayerRef.current = null;
      }
    };

    const applyFilter = (el: HTMLElement | null | undefined) => {
      if (!el) return;
      if (basemap === 'tactical_dark') {
        el.style.filter = 'contrast(1.08) brightness(0.9)';
      } else if (basemap === 'satellite') {
        el.style.filter = 'saturate(1.08) contrast(1.04)';
      } else {
        el.style.filter = 'none';
      }
    };

    clearBaseLayers();

    if (
      resolvedMedia.kind === 'static' ||
      resolvedMedia.kind === 'owner_preview' ||
      resolvedMedia.kind === 'external_url'
    ) {
      const overlay = L.imageOverlay(resolvedMedia.url, worldBounds, {
        pane: 'armaBaseImagePane',
        opacity: 1,
        ...(resolvedMedia.kind === 'external_url' ? { crossOrigin: 'anonymous' } : {}),
      });
      overlay.on('error', () => {
        if (cancelled || mapRef.current !== map) return;
        clearBaseLayers();
        const fallbackState: ResolvedTerrainMedia =
          resolvedMedia.kind === 'external_url'
            ? {
                kind: 'cors_error',
                url: resolvedMedia.url,
                error:
                  'External image blocked by CORS or failed to render. Save locally in public/data/maps/.',
              }
            : getPrimaryRemoteTerrainMedia(terrain.id);
        setResolvedMedia(fallbackState);
        onMediaResolvedRef.current?.(fallbackState);
      });
      overlay.on('load', () => {
        applyFilter(overlay.getElement());
      });
      overlay.addTo(map);
      imageOverlayRef.current = overlay;
      applyFilter(overlay.getElement());
    } else if (resolvedMedia.kind === 'tiles') {
      const emptyTileDataUri =
        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

      const useInvertedLods = Boolean(resolvedMedia.isEnfusionLods);
      const terrainMaxLod = resolvedMedia.maxNativeZoom ?? 5;
      const referenceZoom = 5;
      const layerMinNativeZoom = useInvertedLods
        ? Math.max(0, referenceZoom - terrainMaxLod)
        : 0;
      const layerMaxNativeZoom = useInvertedLods ? referenceZoom : terrainMaxLod;
      const layerEdgeOffset = resolvedMedia.edgeToCenterOffsetMeters ?? 50;

      // Exact EnfusionMapMaker L.TileLayer.InvertedY without crossOrigin (quiet dark grid behind empty/ocean tiles)
      const TileCls = L.TileLayer.extend({
        getTileUrl(coords: L.Coords) {
          if (useInvertedLods) {
            const mapped = computeEnfusionLodsTileCoords(
              coords,
              activeWorldSize,
              referenceZoom,
              layerEdgeOffset,
              terrainMaxLod,
            );
            if (!mapped) return emptyTileDataUri;
            return formatEnfusionTileUrl(resolvedMedia.tileTemplate, {
              z: mapped.lod,
              x: mapped.x,
              y: mapped.y,
            });
          }

          const z = Math.max(0, coords.z);
          const maxTileIndex = Math.max(0, Math.pow(2, z) - 1);
          if (
            coords.x < 0 ||
            coords.y < 0 ||
            coords.x > maxTileIndex ||
            coords.y > maxTileIndex
          ) {
            return emptyTileDataUri;
          }
          return formatEnfusionTileUrl(resolvedMedia.tileTemplate, {
            z,
            x: coords.x,
            y: coords.y,
          });
        },
      });

      const layer = new (TileCls as unknown as new (
        url: string,
        opts: L.TileLayerOptions,
      ) => L.TileLayer)(resolvedMedia.tileTemplate, {
        pane: 'armaBaseImagePane',
        minZoom: -1,
        maxZoom: 6,
        minNativeZoom: layerMinNativeZoom,
        maxNativeZoom: layerMaxNativeZoom,
        zoomReverse: Boolean(resolvedMedia.zoomReverse ?? useInvertedLods),
        tileSize: 256,
        bounds: worldBounds,
        noWrap: true,
        keepBuffer: 4,
        updateWhenIdle: false,
        errorTileUrl: emptyTileDataUri,
      });
      layer.on('load', () => {
        applyFilter(layer.getContainer());
      });
      layer.addTo(map);
      tileLayerRef.current = layer;
      applyFilter(layer.getContainer());
    }

    return () => {
      cancelled = true;
    };
  }, [terrain.id, activeWorldSize, resolvedMedia, worldBounds, basemap, useEnfusionLodsCrs]);

  // 3. Render Major 1km Grid + Auto 100m Sub-Grid at High Zoom (>= 2.25) + Spaced Edge Coordinates
  useEffect(() => {
    const group = gridGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showGrid) return;

    const maxW = activeWorldSize;
    const majorStep = activeGridStep;
    const minorStep = Math.max(50, Math.round(majorStep / 10));
    const showMinorSubGrid = currentZoom >= 2.25;
    const labelEveryMeters = maxW >= 10000 ? (currentZoom >= 1.75 ? majorStep : majorStep * 2) : majorStep;

    L.rectangle(worldBounds, {
      pane: 'armaGridPane',
      color: '#D4AF37',
      weight: 1.4,
      opacity: 0.55,
      fill: false,
      interactive: false,
    }).addTo(group);

    // Auto 100m sub-grid strictly when zoomed in high so overview stays pristine
    if (showMinorSubGrid) {
      for (let m = minorStep; m < maxW; m += minorStep) {
        if (m % majorStep === 0) continue;
        L.polyline(
          [
            gameCoordsToLatLng(m, 0, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
            gameCoordsToLatLng(m, maxW, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
          ],
          {
            pane: 'armaGridPane',
            color: '#D4AF37',
            weight: 0.45,
            opacity: 0.16,
            dashArray: '2 4',
            interactive: false,
          },
        ).addTo(group);

        L.polyline(
          [
            gameCoordsToLatLng(0, m, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
            gameCoordsToLatLng(maxW, m, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
          ],
          {
            pane: 'armaGridPane',
            color: '#D4AF37',
            weight: 0.45,
            opacity: 0.16,
            dashArray: '2 4',
            interactive: false,
          },
        ).addTo(group);
      }
    }

    for (let v = majorStep; v < maxW; v += majorStep) {
      L.polyline(
        [
          gameCoordsToLatLng(v, 0, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
          gameCoordsToLatLng(v, maxW, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
        ],
        {
          pane: 'armaGridPane',
          color: '#D4AF37',
          weight: 0.85,
          opacity: 0.28,
          dashArray: '3 5',
          interactive: false,
        },
      ).addTo(group);

      L.polyline(
        [
          gameCoordsToLatLng(0, v, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
          gameCoordsToLatLng(maxW, v, maxW, { x: activeOffsetX, y: activeOffsetY }, activeInvertY),
        ],
        {
          pane: 'armaGridPane',
          color: '#D4AF37',
          weight: 0.85,
          opacity: 0.28,
          dashArray: '3 5',
          interactive: false,
        },
      ).addTo(group);

      if (v % labelEveryMeters === 0) {
        const labelKm = String(Math.floor(v / 100)).padStart(3, '0');
        const bottomMargin = Math.round(maxW * (currentZoom < 1.25 ? 0.048 : 0.03));
        const sideMargin = Math.round(maxW * 0.026);
        const map = mapRef.current;
        const size = map ? map.getSize() : null;

        const overlapsAttributionBox = (ll: [number, number]): boolean => {
          if (!map || !size) return false;
          const pt = map.latLngToContainerPoint(ll);
          if (pt.y < size.y - 44) return false;
          return pt.x >= size.x - 335;
        };

        const bottomGridLL = gameCoordsToLatLng(
          v,
          bottomMargin,
          maxW,
          { x: activeOffsetX, y: activeOffsetY },
          activeInvertY,
        );
        if (!overlapsAttributionBox(bottomGridLL)) {
          L.marker(bottomGridLL, {
            pane: 'armaGridPane',
            interactive: false,
            icon: L.divIcon({
              className: 'atlas-sector-icon',
              html: `<span dir="ltr" style="display:inline-block;color:#D4AF37;font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;letter-spacing:0.04em;background:rgba(10,12,16,0.88);padding:1px 5px;border-radius:3px;pointer-events:none;">${labelKm}</span>`,
              iconSize: [30, 14],
              iconAnchor: [15, 7],
            }),
          }).addTo(group);
        }

        const sideGridLL = gameCoordsToLatLng(
          sideMargin,
          v,
          maxW,
          { x: activeOffsetX, y: activeOffsetY },
          activeInvertY,
        );
        if (!overlapsAttributionBox(sideGridLL)) {
          L.marker(sideGridLL, {
            pane: 'armaGridPane',
            interactive: false,
            icon: L.divIcon({
              className: 'atlas-sector-icon',
              html: `<span dir="ltr" style="display:inline-block;color:#D4AF37;font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;letter-spacing:0.04em;background:rgba(10,12,16,0.88);padding:1px 5px;border-radius:3px;pointer-events:none;">${labelKm}</span>`,
              iconSize: [30, 14],
              iconAnchor: [15, 7],
            }),
          }).addTo(group);
        }
      }
    }
  }, [
    showGrid,
    worldBounds,
    currentZoom,
    isAr,
    activeWorldSize,
    activeOffsetX,
    activeOffsetY,
    activeInvertY,
    activeGridStep,
  ]);

  // 4. Render Clean 8px POI Dots (Name + ASL Only on Click or High Zoom >= 2.25, with screen-space collision avoidance)
  useEffect(() => {
    const group = poiGroupRef.current;
    const map = mapRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showPois) return;

    const showHighZoomLabels = currentZoom >= 2.25;
    const calOffset = { x: activeOffsetX, y: activeOffsetY };

    type ScreenBox = { x1: number; y1: number; x2: number; y2: number };
    const occupiedBoxes: ScreenBox[] = [];
    const boxesOverlap = (a: ScreenBox, b: ScreenBox) =>
      !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);

    if (map) {
      const mPt = map.latLngToContainerPoint(
        gameCoordsToLatLng(mortarPos.x, mortarPos.y, activeWorldSize, calOffset, activeInvertY),
      );
      const tPt = map.latLngToContainerPoint(
        gameCoordsToLatLng(targetPos.x, targetPos.y, activeWorldSize, calOffset, activeInvertY),
      );
      occupiedBoxes.push({ x1: mPt.x - 46, y1: mPt.y - 42, x2: mPt.x + 46, y2: mPt.y + 34 });
      occupiedBoxes.push({ x1: tPt.x - 46, y1: tPt.y - 42, x2: tPt.x + 46, y2: tPt.y + 34 });
    }

    const handlePoiClick = (poi: ArmaLandmarkPoi, elevM: number) => {
      setClickedPoiId(poi.id);
      onSelectPoiRef.current?.({
        name: isAr ? poi.nameAr : poi.nameEn,
        elevM,
        x: poi.x,
        y: poi.y,
      });
      if (placementTargetRef.current === 'mortar') {
        onSetMortarRef.current(poi.x, poi.y, poi.buildingHeightM || 0);
      } else {
        onSetTargetRef.current(poi.x, poi.y, poi.buildingHeightM || 0);
      }
    };

    // Prioritize clicked POI first, then airfields/harbors/peaks/towns so key landmarks win label placement
    const kindPriority: Record<string, number> = {
      airfield: 5,
      harbor: 4,
      peak: 4,
      town: 3,
      resource: 2,
      valley: 1,
    };
    const orderedPois = [...activePois].sort((a, b) => {
      if (a.id === clickedPoiId) return -1;
      if (b.id === clickedPoiId) return 1;
      return (kindPriority[b.kind] || 0) - (kindPriority[a.kind] || 0);
    });

    for (const poi of orderedPois) {
      const elevM = sampleTerrainElevationM(terrain.id, poi.x, poi.y, activePois);
      const label = isAr ? poi.nameAr : poi.nameEn;
      const isSelected = clickedPoiId === poi.id;
      let showLabel = isSelected || showHighZoomLabels;

      const dotColor =
        poi.kind === 'peak'
          ? '#F59E0B'
          : poi.kind === 'resource'
          ? '#22C55E'
          : poi.kind === 'valley' || poi.kind === 'harbor'
          ? '#38BDF8'
          : poi.kind === 'airfield'
          ? '#D4AF37'
          : '#F5F3EE';

      const dotSize = isSelected ? 10 : 8;
      const markerLatLng = gameCoordsToLatLng(
        poi.x,
        poi.y,
        activeWorldSize,
        calOffset,
        activeInvertY,
      );

      if (showLabel && map) {
        const pt = map.latLngToContainerPoint(markerLatLng);
        const estWidth = Math.min(200, Math.max(76, label.length * 7 + 62));
        const candidateBox: ScreenBox = {
          x1: pt.x + 8,
          y1: pt.y - 12,
          x2: pt.x + 14 + estWidth,
          y2: pt.y + 12,
        };
        if (!isSelected && occupiedBoxes.some((b) => boxesOverlap(b, candidateBox))) {
          showLabel = false;
        } else {
          occupiedBoxes.push(candidateBox);
        }
      }

      const marker = L.marker(markerLatLng, {
        pane: 'armaPoiPane',
        zIndexOffset: isSelected ? 300 : 0,
        icon: L.divIcon({
          className: 'atlas-sector-icon',
          html: `<div style="position:relative;width:${dotSize}px;height:${dotSize}px;cursor:pointer;">
            <span style="display:block;width:${dotSize}px;height:${dotSize}px;border-radius:9999px;background:${dotColor};border:1.5px solid #0A0C10;box-shadow:0 0 0 1px rgba(212,175,55,0.55),0 2px 4px rgba(0,0,0,0.65);"></span>
            ${
              showLabel
                ? `<span style="position:absolute;left:12px;top:-6px;white-space:nowrap;padding:1px 6px;border-radius:4px;background:rgba(10,12,16,0.94);border:1px solid rgba(212,175,55,0.45);color:${dotColor};font-family:'Cairo','Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:600;line-height:1.3;box-shadow:0 2px 6px rgba(0,0,0,0.6);pointer-events:none;">${escapeHtml(label)} · <span dir="ltr" style="color:#D4AF37;font-family:'JetBrains Mono',monospace;">${elevM}m ASL</span></span>`
                : ''
            }
          </div>`,
          iconSize: [dotSize, dotSize],
          iconAnchor: [dotSize / 2, dotSize / 2],
        }),
      });

      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        handlePoiClick(poi, elevM);
      });
      marker.addTo(group);
    }
  }, [
    terrain.id,
    activePois,
    showPois,
    isAr,
    currentZoom,
    clickedPoiId,
    mortarPos.x,
    mortarPos.y,
    targetPos.x,
    targetPos.y,
    activeWorldSize,
    activeOffsetX,
    activeOffsetY,
    activeInvertY,
  ]);

  // 5. Render 1:1 Metric Distance Rings (500m/1000m), Weapon/Charge Range Circles, Target Dispersion, and Trajectory Arc
  useEffect(() => {
    const group = ballisticGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const calOffset = { x: activeOffsetX, y: activeOffsetY };
    const mx = mortarPos.x;
    const my = mortarPos.y;
    const tx = solution.correctedTargetX;
    const ty = solution.correctedTargetY;

    const mLatLng = gameCoordsToLatLng(mx, my, activeWorldSize, calOffset, activeInvertY);
    const tRawLatLng = gameCoordsToLatLng(
      targetPos.x,
      targetPos.y,
      activeWorldSize,
      calOffset,
      activeInvertY,
    );
    const tLatLng = gameCoordsToLatLng(tx, ty, activeWorldSize, calOffset, activeInvertY);

    const scaleRatio = activeWorldSize / terrain.worldSizeMeters;

    // 1:1 Concentric Horizontal Distance Circles around Mortar (M) (500m / 1000m / Auto zoom-adaptive)
    if (showDistanceCircles) {
      const pxPerM = useEnfusionLodsCrs
        ? Math.pow(2, currentZoom) / Math.max(1, enfusionDivisor)
        : pixelsPerMeter(256, activeWorldSize, currentZoom);
      const step = pickCircleStep(pxPerM, distanceCircleStep);
      const maxRefRingM = Math.min(
        4000,
        Math.max(2000, Math.ceil(solution.weaponMaxRangeMeters / 500) * 500),
      );
      const ringStyles: Record<
        CircleWeight,
        { color: string; weight: number; opacity: number; dashArray: string }
      > = {
        strong: { color: '#D4AF37', weight: 1.45, opacity: 0.42, dashArray: '5 5' },
        medium: { color: '#38BDF8', weight: 1.05, opacity: 0.28, dashArray: '4 6' },
        light: { color: '#9CA3AF', weight: 0.75, opacity: 0.16, dashArray: '2 5' },
      };

      circleRadii(step, maxRefRingM, 40).forEach((r) => {
        const w = circleWeight(r);
        const st = ringStyles[w];
        const mapRadius = r / scaleRatio;
        L.circle(mLatLng, {
          pane: 'armaBallisticPane',
          radius: mapRadius,
          fill: false,
          interactive: false,
          ...st,
        }).addTo(group);

        if (r % 500 === 0 || r === step) {
          const labelY = my + mapRadius;
          if (labelY <= activeWorldSize - 35 && labelY >= 35) {
            const labelTxt = r >= 1000 && r % 1000 === 0 ? `${r / 1000} km` : `${r} m`;
            const labelLL = gameCoordsToLatLng(mx, labelY, activeWorldSize, calOffset, activeInvertY);
            L.marker(labelLL, {
              pane: 'armaBallisticPane',
              interactive: false,
              icon: L.divIcon({
                className: 'atlas-sector-icon',
                html: `<span dir="ltr" style="display:inline-block;transform:translate(-50%,-50%);color:${st.color};font-family:'JetBrains Mono',monospace;font-size:9.5px;font-weight:700;background:rgba(10,12,16,0.84);border:1px solid rgba(212,175,55,0.22);padding:0 4px;border-radius:3px;white-space:nowrap;pointer-events:none;">${labelTxt}</span>`,
                iconSize: [0, 0],
              }),
            }).addTo(group);
          }
        }
      });
    }

    // Weapon / Charge Ring Range Boundary Circles around Mortar (M)
    if (solution.chargeRingsEnabled) {
      // Optional full weapon max envelope (subtle outer boundary if active ring is shorter)
      if (solution.activeRingMaxMeters < solution.weaponMaxRangeMeters) {
        L.circle(mLatLng, {
          pane: 'armaBallisticPane',
          radius: solution.weaponMaxRangeMeters / scaleRatio,
          color: '#9CA3AF',
          weight: 1,
          opacity: 0.28,
          dashArray: '3 6',
          fill: false,
          interactive: false,
        }).addTo(group);
      }

      // Dashed inner minimum range circle for active Charge Ring
      L.circle(mLatLng, {
        pane: 'armaBallisticPane',
        radius: solution.activeRingMinMeters / scaleRatio,
        color: solution.rangeStatus === 'below_ring_min' ? '#F59E0B' : '#38BDF8',
        weight: 1.5,
        opacity: 0.8,
        dashArray: '5 5',
        fill: false,
        interactive: false,
      }).addTo(group);

      // Solid outer maximum range circle for active Charge Ring
      L.circle(mLatLng, {
        pane: 'armaBallisticPane',
        radius: solution.activeRingMaxMeters / scaleRatio,
        color: solution.inRange ? '#22C55E' : '#F59E0B',
        weight: 1.8,
        opacity: 0.78,
        fill: false,
        interactive: false,
      }).addTo(group);
    } else {
      // Charge Rings OFF -> single clear max range circle for selected weapon + shell
      L.circle(mLatLng, {
        pane: 'armaBallisticPane',
        radius: solution.weaponMaxRangeMeters / scaleRatio,
        color: solution.inRange ? '#22C55E' : '#F59E0B',
        weight: 1.8,
        opacity: 0.78,
        fill: false,
        interactive: false,
      }).addTo(group);
    }

    // Weapon-specific 1:1 Target Dispersion Circle around corrected Target (T)
    const dispersionColor = solution.weaponId === 'm252_81mm' ? '#38BDF8' : '#F59E0B';
    L.circle(tLatLng, {
      pane: 'armaBallisticPane',
      radius: solution.dispersionMeters / scaleRatio,
      color: dispersionColor,
      weight: 1.6,
      opacity: 0.85,
      fillColor: dispersionColor,
      fillOpacity: 0.16,
      interactive: false,
    }).addTo(group);

    const hasFoOffset = Math.abs(targetPos.x - tx) > 2 || Math.abs(targetPos.y - ty) > 2;
    if (hasFoOffset) {
      L.polyline([tRawLatLng, tLatLng], {
        pane: 'armaBallisticPane',
        color: '#38BDF8',
        weight: 2,
        dashArray: '4 4',
        opacity: 0.9,
        interactive: false,
      }).addTo(group);
    }

    L.polyline([mLatLng, tLatLng], {
      pane: 'armaBallisticPane',
      color: '#D4AF37',
      weight: 1.5,
      dashArray: '6 5',
      opacity: 0.5,
      interactive: false,
    }).addTo(group);

    const dx = tx - mx;
    const dy = ty - my;
    const dist = Math.hypot(dx, dy);
    const curvePoints: Array<[number, number]> = [];
    const arcBow = Math.min(activeWorldSize * 0.12, Math.max(80, dist * 0.16));
    const midX = (mx + tx) / 2;
    const midY = (my + ty) / 2 + arcBow;
    const segs = 24;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const px = (1 - t) * (1 - t) * mx + 2 * (1 - t) * t * midX + t * t * tx;
      const py = (1 - t) * (1 - t) * my + 2 * (1 - t) * t * midY + t * t * ty;
      curvePoints.push(
        gameCoordsToLatLng(px, py, activeWorldSize, calOffset, activeInvertY),
      );
    }
    L.polyline(curvePoints, {
      pane: 'armaBallisticPane',
      color: solution.terrainClearance.blocked ? '#F59E0B' : '#D4AF37',
      weight: 2.8,
      opacity: 0.95,
      interactive: false,
    }).addTo(group);

    // Highlight highest terrain obstruction point along firing line when blocked
    if (
      solution.terrainClearance.blocked &&
      solution.terrainClearance.obstacleX !== null &&
      solution.terrainClearance.obstacleY !== null
    ) {
      const obsLL = gameCoordsToLatLng(
        solution.terrainClearance.obstacleX,
        solution.terrainClearance.obstacleY,
        activeWorldSize,
        calOffset,
        activeInvertY,
      );
      L.circleMarker(obsLL, {
        pane: 'armaTacticalPinsPane',
        radius: 9,
        color: '#EF4444',
        weight: 2,
        fillColor: '#F59E0B',
        fillOpacity: 0.32,
        interactive: false,
      }).addTo(group);

      const obsGround = solution.terrainClearance.obstacleGroundM ?? 0;
      const obsArc = solution.terrainClearance.obstacleArcM ?? 0;
      L.marker(obsLL, {
        pane: 'armaTacticalPinsPane',
        interactive: false,
        zIndexOffset: 980,
        icon: L.divIcon({
          className: 'atlas-div-icon',
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-13px);pointer-events:none;">
            <div style="width:24px;height:24px;border-radius:9999px;background:#EF4444;border:2px solid #F59E0B;color:#0A0C10;display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:900;box-shadow:0 0 12px rgba(239,68,68,0.65);">⚠</div>
            <span style="margin-top:2px;padding:1px 5px;border-radius:4px;background:rgba(10,12,16,0.94);border:1px solid rgba(245,158,11,0.75);color:#F59E0B;font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;white-space:nowrap;">▲ ${obsGround}m / Arc ${obsArc}m</span>
          </div>`,
          iconSize: [110, 44],
          iconAnchor: [55, 22],
        }),
      }).addTo(group);
    }
  }, [
    mortarPos,
    targetPos,
    solution,
    terrain.worldSizeMeters,
    activeWorldSize,
    activeOffsetX,
    activeOffsetY,
    activeInvertY,
    showDistanceCircles,
    distanceCircleStep,
    currentZoom,
    useEnfusionLodsCrs,
    enfusionDivisor,
  ]);

  // 6. Render Draggable (M) Mortar & (T) Target Pins in Top-Most Dedicated Tactical Pane with 40ms Real-Time Clamped Drag
  useEffect(() => {
    const group = pinGroupRef.current;
    if (!group) return;

    const calOffset = { x: activeOffsetX, y: activeOffsetY };
    const clampedM = clampGameCoordsToWorld(terrainId, mortarPos.x, mortarPos.y, activeWorldSize);
    const clampedT = clampGameCoordsToWorld(terrainId, targetPos.x, targetPos.y, activeWorldSize);

    const buildPinIcon = (pin: 'M' | 'T', elevM: number, placeAbove = false) => {
      const bg = pin === 'M' ? '#991B1B' : '#0F4C81';
      const glow = pin === 'M' ? 'rgba(212,175,55,0.5)' : 'rgba(56,189,248,0.5)';
      const labelColor = pin === 'M' ? '#F5F3EE' : '#D4AF37';
      const badge = `<span data-pin-elev dir="ltr" style="${
        placeAbove ? 'margin-bottom:3px;' : 'margin-top:3px;'
      }padding:1px 5px;border-radius:4px;background:rgba(10,12,16,0.94);border:1px solid rgba(212,175,55,0.55);color:${labelColor};font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;white-space:nowrap;">${elevM}m ASL</span>`;
      const circle = `<div style="width:32px;height:32px;border-radius:9999px;background:${bg};border:2.5px solid #D4AF37;color:#F5F3EE;display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:800;box-shadow:0 0 14px ${glow};">${pin}</div>`;
      return L.divIcon({
        className: 'atlas-div-icon',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(${
          placeAbove ? '-33px' : '-14px'
        });">${placeAbove ? `${badge}${circle}` : `${circle}${badge}`}</div>`,
        iconSize: [72, 56],
        iconAnchor: [36, 30],
      });
    };

    const flushPendingDrag = () => {
      if (dragThrottleTimerRef.current !== null) {
        window.clearTimeout(dragThrottleTimerRef.current);
        dragThrottleTimerRef.current = null;
      }
      const pending = pendingDragCoordsRef.current;
      if (!pending) return;
      pendingDragCoordsRef.current = null;
      if (pending.pin === 'mortar') {
        onSetMortarRef.current(pending.x, pending.y, 0);
      } else {
        onSetTargetRef.current(pending.x, pending.y, 0);
      }
    };

    const scheduleThrottledDrag = (pin: 'mortar' | 'target', x: number, y: number) => {
      pendingDragCoordsRef.current = { pin, x, y };
      if (dragThrottleTimerRef.current !== null) return;
      dragThrottleTimerRef.current = window.setTimeout(() => {
        dragThrottleTimerRef.current = null;
        const latest = pendingDragCoordsRef.current;
        if (!latest) return;
        pendingDragCoordsRef.current = null;
        if (latest.pin === 'mortar') {
          onSetMortarRef.current(latest.x, latest.y, 0);
        } else {
          onSetTargetRef.current(latest.x, latest.y, 0);
        }
      }, 40);
    };

    const handleLiveMarkerDrag = (pin: 'mortar' | 'target', marker: L.Marker) => {
      const cal = calibrationRef.current;
      const ll = marker.getLatLng();
      const raw = latLngToGameCoords(ll.lat, ll.lng, cal.worldSize, cal.offset, cal.invertY);
      const clamped = clampGameCoordsToWorld(terrainIdRef.current, raw.x, raw.y, cal.worldSize);
      if (clamped.x !== raw.x || clamped.y !== raw.y) {
        marker.setLatLng(
          gameCoordsToLatLng(clamped.x, clamped.y, cal.worldSize, cal.offset, cal.invertY),
        );
      }
      scheduleThrottledDrag(pin, clamped.x, clamped.y);
    };

    const handleMarkerDragEnd = (pin: 'mortar' | 'target', marker: L.Marker) => {
      const cal = calibrationRef.current;
      const ll = marker.getLatLng();
      const raw = latLngToGameCoords(ll.lat, ll.lng, cal.worldSize, cal.offset, cal.invertY);
      const clamped = clampGameCoordsToWorld(terrainIdRef.current, raw.x, raw.y, cal.worldSize);
      marker.setLatLng(
        gameCoordsToLatLng(clamped.x, clamped.y, cal.worldSize, cal.offset, cal.invertY),
      );
      pendingDragCoordsRef.current = { pin, x: clamped.x, y: clamped.y };
      flushPendingDrag();
      draggingPinRef.current = null;
    };

    const mortarLatLng = gameCoordsToLatLng(
      clampedM.x,
      clampedM.y,
      activeWorldSize,
      calOffset,
      activeInvertY,
    );
    const targetLatLng = gameCoordsToLatLng(
      clampedT.x,
      clampedT.y,
      activeWorldSize,
      calOffset,
      activeInvertY,
    );

    // Flip upper pin's ASL badge above its circle when M & T are close in screen space so 487m ASL & 497m ASL never overlap
    let mortarLabelAbove = false;
    let targetLabelAbove = false;
    const activeMap = mapRef.current;
    if (activeMap) {
      const mp = activeMap.latLngToContainerPoint(mortarLatLng);
      const tp = activeMap.latLngToContainerPoint(targetLatLng);
      if (Math.abs(mp.x - tp.x) < 84 && Math.abs(mp.y - tp.y) < 58) {
        if (mp.y <= tp.y) {
          mortarLabelAbove = true;
        } else {
          targetLabelAbove = true;
        }
      }
    }

    if (!mortarMarkerRef.current || !group.hasLayer(mortarMarkerRef.current)) {
      const marker = L.marker(mortarLatLng, {
        pane: 'armaTacticalPinsPane',
        draggable: true,
        zIndexOffset: 1000,
        icon: buildPinIcon('M', solution.mortarEffectiveElevM, mortarLabelAbove),
      });
      marker.on('dragstart', () => {
        draggingPinRef.current = 'mortar';
      });
      marker.on('drag', () => {
        handleLiveMarkerDrag('mortar', marker);
      });
      marker.on('dragend', () => {
        handleMarkerDragEnd('mortar', marker);
      });
      marker.addTo(group);
      mortarMarkerRef.current = marker;
    } else if (draggingPinRef.current !== 'mortar') {
      mortarMarkerRef.current.setLatLng(mortarLatLng);
      mortarMarkerRef.current.setIcon(
        buildPinIcon('M', solution.mortarEffectiveElevM, mortarLabelAbove),
      );
    } else {
      const elevSpan = mortarMarkerRef.current.getElement()?.querySelector('[data-pin-elev]');
      if (elevSpan) {
        elevSpan.textContent = `${solution.mortarEffectiveElevM}m ASL`;
      }
    }

    if (!targetMarkerRef.current || !group.hasLayer(targetMarkerRef.current)) {
      const marker = L.marker(targetLatLng, {
        pane: 'armaTacticalPinsPane',
        draggable: true,
        zIndexOffset: 1050,
        icon: buildPinIcon('T', solution.targetEffectiveElevM, targetLabelAbove),
      });
      marker.on('dragstart', () => {
        draggingPinRef.current = 'target';
      });
      marker.on('drag', () => {
        handleLiveMarkerDrag('target', marker);
      });
      marker.on('dragend', () => {
        handleMarkerDragEnd('target', marker);
      });
      marker.addTo(group);
      targetMarkerRef.current = marker;
    } else if (draggingPinRef.current !== 'target') {
      targetMarkerRef.current.setLatLng(targetLatLng);
      targetMarkerRef.current.setIcon(
        buildPinIcon('T', solution.targetEffectiveElevM, targetLabelAbove),
      );
    } else {
      const elevSpan = targetMarkerRef.current.getElement()?.querySelector('[data-pin-elev]');
      if (elevSpan) {
        elevSpan.textContent = `${solution.targetEffectiveElevM}m ASL`;
      }
    }

    const hasFoPin =
      Math.abs(clampedT.x - solution.correctedTargetX) > 2 ||
      Math.abs(clampedT.y - solution.correctedTargetY) > 2;
    if (hasFoPin) {
      const foLatLng = gameCoordsToLatLng(
        solution.correctedTargetX,
        solution.correctedTargetY,
        activeWorldSize,
        calOffset,
        activeInvertY,
      );
      if (!correctedMarkerRef.current || !group.hasLayer(correctedMarkerRef.current)) {
        const foMarker = L.marker(foLatLng, {
          pane: 'armaTacticalPinsPane',
          interactive: false,
          zIndexOffset: 1080,
          icon: L.divIcon({
            className: 'atlas-div-icon',
            html: `<div style="width:26px;height:26px;border-radius:9999px;background:rgba(212,175,55,0.22);border:2px dashed #D4AF37;color:#D4AF37;display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:800;">T'</div>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
        });
        foMarker.addTo(group);
        correctedMarkerRef.current = foMarker;
      } else {
        correctedMarkerRef.current.setLatLng(foLatLng);
      }
    } else if (correctedMarkerRef.current) {
      group.removeLayer(correctedMarkerRef.current);
      correctedMarkerRef.current = null;
    }
  }, [terrainId, mortarPos, targetPos, solution, activeWorldSize, activeOffsetX, activeOffsetY, activeInvertY]);

  return (
    <div dir="ltr" className="relative w-full h-full bg-[#0A0C10]">
      <div
        ref={containerRef}
        dir="ltr"
        aria-label={isAr ? 'خريطة أرما ريفورجر المعايرة' : 'Arma Reforger Calibrated Map'}
        className="w-full h-full cursor-crosshair select-none bg-[#0A0C10]"
      />

      {resolvedMedia.kind === 'cors_error' && (
        <div
          data-testid="arma-cors-error-notice"
          className="pointer-events-none absolute inset-x-3 bottom-10 z-[600] flex justify-center"
        >
          <div className="max-w-lg rounded-xl bg-red-950/90 border border-red-400/55 px-4 py-2.5 text-center shadow-xl font-arabic">
            <div className="text-xs font-bold text-red-200">
              {isAr
                ? 'تعذر تحميل رابط الصورة الخارجي (حظر CORS من المصدر)'
                : 'External Image Blocked by CORS Policy'}
            </div>
            <div className="text-[11px] font-mono-telemetry text-red-200/85 mt-0.5" dir="ltr">
              {resolvedMedia.error}
            </div>
          </div>
        </div>
      )}

      {resolvedMedia.kind === 'owner_preview' && (
        <div className="pointer-events-none absolute top-3 inset-x-3 z-[600] flex justify-center">
          <div className="rounded-lg bg-[#0A0C10]/90 border border-[#38BDF8]/55 px-3 py-1 text-[11px] font-arabic text-[#38BDF8]">
            {isAr ? (
              <>
                معاينة مالك مؤقتة (
                <span className="font-mono-telemetry" dir="ltr">
                  IndexedDB
                </span>
                ) لـ{' '}
                <span className="font-mono-telemetry" dir="ltr">
                  {terrain.id}
                </span>{' '}
                — نزّلها وارفَعها لـ{' '}
                <span className="font-mono-telemetry" dir="ltr">
                  public/data/maps/arma/
                </span>{' '}
                لنشرها للزوار
              </>
            ) : (
              <span className="font-mono-telemetry">
                Owner Temporary IndexedDB Preview ({terrain.id}) — Local Session Only
              </span>
            )}
          </div>
        </div>
      )}

      {/* Permanent APL-SA: EnfusionMapMaker / reforger.recoil.org Corner Attribution */}
      <div
        data-testid="arma-enfusion-attribution"
        dir="ltr"
        className="pointer-events-none absolute bottom-2 end-2 z-[610] rounded-md bg-[#0A0C10]/88 border border-[#D4AF37]/25 px-2.5 py-1 text-[10px] font-mono-telemetry text-[#9CA3AF] flex items-center gap-1.5"
      >
        <span className="text-[#D4AF37] font-semibold">APL-SA:</span>
        <span>EnfusionMapMaker / reforger.recoil.org</span>
        {resolvedMedia.kind === 'tiles' && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#F5F3EE]">LOD 0–{resolvedMedia.maxNativeZoom}</span>
          </>
        )}
      </div>
    </div>
  );
};
