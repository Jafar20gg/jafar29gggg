import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { earthSourcesToGeoJson } from '../services/earthStudioParser';
import { fetchPmtilesTileObjectUrl } from '../services/pmtilesProtocol';
import type {
  BilingualText,
  CustomMapOverlay,
  EarthStudioSource,
  LocaleCode,
  MapBasemapStyle,
  MapTimeMode,
  PinCategory,
  TacticalPin,
} from '../types';
import { getCategoryIconSvgString } from './TacticalIcons';

export const GAME_WORLD_MIN = 0;
export const GAME_WORLD_MAX = 1000;

interface TacticalMapCanvasProps {
  locale: LocaleCode;
  basemap: MapBasemapStyle;
  timeMode?: MapTimeMode;
  showRegions?: boolean;
  is3D: boolean;
  gameMapImage: string;
  gameTopoImage?: string;
  sectors?: Array<{
    label: BilingualText;
    lat: number;
    lng: number;
    radius?: number;
    kind?: 'district' | 'island' | 'highway';
  }>;
  center: { lat: number; lng: number; zoom: number };
  flyNonce: number;
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
  customOverlay?: CustomMapOverlay | null;
  selectedPinId: string | null;
  routeTargetPin: TacticalPin | null;
  placementMode?: boolean;
  draftCoords?: { lat: number; lng: number; title?: string; category?: PinCategory } | null;
  onSelectPin: (pinId: string) => void;
  onMapClickCoordinates?: (lat: number, lng: number) => void;
  onViewportTelemetry?: (info: { lat: number; lng: number; zoom: number }) => void;
  mapControlRef?: React.MutableRefObject<{
    zoomIn: () => void;
    zoomOut: () => void;
    resetNorth: () => void;
    fitBounds: (b: { minLng: number; minLat: number; maxLng: number; maxLat: number }) => void;
  } | null>;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createProceduralFallbackSvgUrl(): string {
  const lines: string[] = [];
  for (let i = 100; i < 1000; i += 100) {
    lines.push(
      `<line x1="${i}" y1="0" x2="${i}" y2="1000" stroke="#D4AF37" stroke-opacity="0.16" stroke-width="1"/>`,
    );
    lines.push(
      `<line x1="0" y1="${i}" x2="1000" y2="${i}" stroke="#D4AF37" stroke-opacity="0.16" stroke-width="1"/>`,
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
    <rect width="1000" height="1000" fill="#0A0C10"/>
    <path d="M 160 880 C 240 620 420 540 620 420 C 760 320 840 180 880 110" fill="none" stroke="#D4AF37" stroke-opacity="0.35" stroke-width="3"/>
    <circle cx="500" cy="500" r="240" fill="#11141B" stroke="#D4AF37" stroke-opacity="0.24" stroke-width="2"/>
    ${lines.join('')}
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const PROCEDURAL_FALLBACK_URL = createProceduralFallbackSvgUrl();

export const TacticalMapCanvas: React.FC<TacticalMapCanvasProps> = ({
  locale,
  basemap,
  timeMode = 'day',
  showRegions = true,
  is3D,
  gameMapImage,
  gameTopoImage,
  sectors = [],
  center,
  flyNonce,
  pins,
  earthSources,
  customOverlay = null,
  selectedPinId,
  routeTargetPin,
  placementMode = false,
  draftCoords = null,
  onSelectPin,
  onMapClickCoordinates,
  onViewportTelemetry,
  mapControlRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const customOverlayGroupRef = useRef<L.LayerGroup | null>(null);
  const gridGroupRef = useRef<L.LayerGroup | null>(null);
  const regionGroupRef = useRef<L.LayerGroup | null>(null);
  const geoGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const markerGroupRef = useRef<L.LayerGroup | null>(null);
  const draftGroupRef = useRef<L.LayerGroup | null>(null);

  const onClickCoordsRef = useRef(onMapClickCoordinates);
  const onSelectPinRef = useRef(onSelectPin);
  const placementModeRef = useRef(placementMode);
  onClickCoordsRef.current = onMapClickCoordinates;
  onSelectPinRef.current = onSelectPin;
  placementModeRef.current = placementMode;

  const isAr = locale === 'ar';
  const mergedGeoJson = useMemo(() => earthSourcesToGeoJson(earthSources), [earthSources]);

  const worldBounds = useMemo(
    () =>
      L.latLngBounds(
        [GAME_WORLD_MIN, GAME_WORLD_MIN],
        [GAME_WORLD_MAX, GAME_WORLD_MAX],
      ),
    [],
  );

  // Initialize Leaflet CRS.Simple Video Game Map Engine (Zero Earth Map!)
  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -1.5,
      maxZoom: 3,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      maxBounds: L.latLngBounds([-150, -150], [1150, 1150]),
      maxBoundsViscosity: 0.85,
      zoomControl: false,
    });

    mapRef.current = map;
    baseLayerGroupRef.current = L.layerGroup().addTo(map);
    customOverlayGroupRef.current = L.layerGroup().addTo(map);
    gridGroupRef.current = L.layerGroup().addTo(map);
    regionGroupRef.current = L.layerGroup().addTo(map);
    geoGroupRef.current = L.layerGroup().addTo(map);
    routeGroupRef.current = L.layerGroup().addTo(map);
    markerGroupRef.current = L.layerGroup().addTo(map);
    draftGroupRef.current = L.layerGroup().addTo(map);

    map.fitBounds(worldBounds, { padding: [0, 0] });

    map.on('moveend zoomend', () => {
      const c = map.getCenter();
      onViewportTelemetry?.({
        lat: Number(c.lat.toFixed(1)),
        lng: Number(c.lng.toFixed(1)),
        zoom: Number(map.getZoom().toFixed(2)),
      });
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (placementModeRef.current && onClickCoordsRef.current) {
        const y = Math.max(GAME_WORLD_MIN, Math.min(GAME_WORLD_MAX, Number(ev.latlng.lat.toFixed(2))));
        const x = Math.max(GAME_WORLD_MIN, Math.min(GAME_WORLD_MAX, Number(ev.latlng.lng.toFixed(2))));
        onClickCoordsRef.current(y, x);
      }
    });

    if (mapControlRef) {
      mapControlRef.current = {
        zoomIn: () => map.zoomIn(0.5),
        zoomOut: () => map.zoomOut(0.5),
        resetNorth: () => map.fitBounds(worldBounds, { padding: [0, 0], animate: true }),
        fitBounds: (b) => {
          const safeMinLat = Math.max(GAME_WORLD_MIN, Math.min(GAME_WORLD_MAX, b.minLat));
          const safeMaxLat = Math.max(GAME_WORLD_MIN, Math.min(GAME_WORLD_MAX, b.maxLat));
          const safeMinLng = Math.max(GAME_WORLD_MIN, Math.min(GAME_WORLD_MAX, b.minLng));
          const safeMaxLng = Math.max(GAME_WORLD_MIN, Math.min(GAME_WORLD_MAX, b.maxLng));
          map.fitBounds(
            [
              [safeMinLat, safeMinLng],
              [safeMaxLat, safeMaxLng],
            ],
            { padding: [36, 36], maxZoom: 2, animate: true },
          );
        },
      };
    }

    // Lock CRS.Simple map frame after load and on container resize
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
      window.removeEventListener('resize', invalidate);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [worldBounds]);

  // Render Game World Basemap Image (Satellite / Sectors & Grid / Tactical Blueprint)
  useEffect(() => {
    const group = baseLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const targetUrl =
      basemap === 'topographic'
        ? gameTopoImage || PROCEDURAL_FALLBACK_URL
        : gameMapImage || PROCEDURAL_FALLBACK_URL;

    const overlay = L.imageOverlay(targetUrl, worldBounds, {
      opacity: basemap === 'topographic' ? 0.94 : 1,
      errorOverlayUrl: PROCEDURAL_FALLBACK_URL,
    });
    overlay.addTo(group);
  }, [basemap, gameMapImage, gameTopoImage, worldBounds]);

  // Apply Day / Night lighting on Leaflet tile & overlay pane
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const overlayPane = map.getPane('overlayPane');
    const tilePane = map.getPane('tilePane');
    const applyCls = (el?: HTMLElement) => {
      if (!el) return;
      el.classList.remove('atlas-night-pane', 'atlas-day-pane');
      el.classList.add(timeMode === 'night' ? 'atlas-night-pane' : 'atlas-day-pane');
    };
    applyCls(overlayPane);
    applyCls(tilePane);
  }, [timeMode]);

  // Layer 1B: Coordinate Grid Lines (Hybrid / Topographic modes)
  useEffect(() => {
    const group = gridGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (basemap === 'hybrid' || basemap === 'topographic') {
      const gridOpacity = basemap === 'topographic' ? 0.3 : 0.18;
      for (let coord = 100; coord < 1000; coord += 100) {
        L.polyline(
          [
            [0, coord],
            [1000, coord],
          ],
          { color: '#D4AF37', weight: 1, opacity: gridOpacity, interactive: false },
        ).addTo(group);
        L.polyline(
          [
            [coord, 0],
            [coord, 1000],
          ],
          { color: '#D4AF37', weight: 1, opacity: gridOpacity, interactive: false },
        ).addTo(group);
      }
    }
  }, [basemap]);

  // Layer 2: Toggleable Transparent Region Boundaries, Districts & Street Callouts
  useEffect(() => {
    const group = regionGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showRegions) return;

    for (const sector of sectors) {
      if (sector.radius && sector.kind !== 'highway') {
        L.circle([sector.lat, sector.lng], {
          radius: sector.radius,
          color: sector.kind === 'island' ? '#F5F3EE' : '#D4AF37',
          weight: 1.3,
          dashArray: '6, 6',
          opacity: 0.42,
          fillColor: '#D4AF37',
          fillOpacity: 0.05,
          interactive: false,
        }).addTo(group);
      }

      const text = escapeHtml(isAr ? sector.label.ar : sector.label.en);
      const isHighway = sector.kind === 'highway';
      const labelHtml = isHighway
        ? `<div class="pointer-events-none select-none px-2 py-0.5 rounded bg-[#0A0C10]/65 border border-[#F5F3EE]/35 text-[10px] font-medium tracking-wide text-[#F5F3EE]/90 text-center whitespace-nowrap">${text}</div>`
        : `<div class="pointer-events-none select-none px-2.5 py-0.5 rounded bg-[#0A0C10]/78 border border-[#D4AF37]/50 text-[11px] font-bold tracking-wider text-[#D4AF37] text-center whitespace-nowrap shadow">${text}</div>`;

      const icon = L.divIcon({
        className: 'atlas-sector-icon',
        iconSize: [180, 26],
        iconAnchor: [90, 13],
        html: labelHtml,
      });
      L.marker([sector.lat, sector.lng], { icon, interactive: false }).addTo(group);
    }
  }, [showRegions, sectors, isAr]);

  // Render Owner Custom Overlay (Local Map Image, XYZ Game Tiles, or .pmtiles Archive)
  useEffect(() => {
    const group = customOverlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!customOverlay || !customOverlay.enabled || !customOverlay.sourceUrl) return;

    const { minLng, minLat, maxLng, maxLat } = customOverlay.bounds;
    const ovBounds = L.latLngBounds(
      [
        Number.isFinite(minLat) ? minLat : 0,
        Number.isFinite(minLng) ? minLng : 0,
      ],
      [
        Number.isFinite(maxLat) && maxLat > minLat ? maxLat : 1000,
        Number.isFinite(maxLng) && maxLng > minLng ? maxLng : 1000,
      ],
    );
    const opacity = Math.max(0.15, Math.min(1, customOverlay.opacity ?? 0.92));

    if (customOverlay.kind === 'image') {
      L.imageOverlay(customOverlay.sourceUrl, ovBounds, { opacity }).addTo(group);
    } else if (customOverlay.sourceUrl.includes('{x}') && customOverlay.sourceUrl.includes('{y}')) {
      L.tileLayer(customOverlay.sourceUrl, {
        noWrap: true,
        bounds: ovBounds,
        opacity,
        minZoom: 0,
        maxZoom: 5,
      }).addTo(group);
    } else if (customOverlay.kind === 'pmtiles') {
      const cleanedArchiveUrl = customOverlay.sourceUrl.replace(/\/+$/, '');
      const PmtilesLayer = L.GridLayer.extend({
        createTile(coords: L.Coords, done: L.DoneCallback) {
          const img = document.createElement('img');
          img.alt = '';
          img.style.opacity = String(opacity);
          if (coords.z < 0 || coords.x < 0 || coords.y < 0) {
            done(undefined, img);
            return img;
          }
          void fetchPmtilesTileObjectUrl(cleanedArchiveUrl, coords.z, coords.x, coords.y).then(
            (objUrl) => {
              if (objUrl) {
                img.onload = () => {
                  URL.revokeObjectURL(objUrl);
                  done(undefined, img);
                };
                img.onerror = () => done(undefined, img);
                img.src = objUrl;
              } else {
                done(undefined, img);
              }
            },
          );
          return img;
        },
      });
      const layer = new (PmtilesLayer as unknown as new (opts: L.GridLayerOptions) => L.GridLayer)({
        tileSize: 256,
        bounds: ovBounds,
        noWrap: true,
      });
      layer.addTo(group);
    }
  }, [customOverlay]);

  // Sync Imported Game Routes / GeoJSON Overlays
  useEffect(() => {
    const group = geoGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (mergedGeoJson.features.length === 0) return;

    L.geoJSON(mergedGeoJson as GeoJSON.FeatureCollection, {
      style: (feat) => {
        const isPoly = feat?.geometry?.type === 'Polygon';
        return {
          color: '#D4AF37',
          weight: isPoly ? 2 : 2.5,
          opacity: 0.85,
          fillColor: '#D4AF37',
          fillOpacity: isPoly ? 0.14 : 0,
        };
      },
      pointToLayer: () =>
        L.circleMarker([0, 0], {
          radius: 4,
          color: '#D4AF37',
          fillColor: '#D4AF37',
          fillOpacity: 0.8,
        }),
    }).addTo(group);
  }, [mergedGeoJson]);

  // Sync Tactical Active Route Line
  useEffect(() => {
    const group = routeGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    if (!routeTargetPin) return;
    const mapCenter = map.getCenter();
    L.polyline(
      [
        [mapCenter.lat, mapCenter.lng],
        [routeTargetPin.lat, routeTargetPin.lng],
      ],
      {
        color: '#22C55E',
        weight: 3,
        dashArray: '8, 6',
        opacity: 0.92,
      },
    ).addTo(group);
  }, [routeTargetPin, center.lat, center.lng, flyNonce]);

  // Fly / Fit Edge-to-Edge Game Map on Selection or Game Switch
  const initialMountRef = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (initialMountRef.current) {
      initialMountRef.current = false;
      map.fitBounds(worldBounds, { padding: [0, 0] });
      return;
    }
    if (center.zoom <= 0.1 && center.lat === 500 && center.lng === 500) {
      map.fitBounds(worldBounds, { padding: [0, 0], animate: true });
    } else {
      map.flyTo([center.lat, center.lng], Math.max(0.5, Math.min(2.5, center.zoom)), {
        duration: 0.55,
      });
    }
  }, [center.lat, center.lng, center.zoom, flyNonce, worldBounds]);

  // Render Direct-Labeled Luxury Gold Markers (Cars, Treasures, Gold, Banks, Wildlife, Landmarks)
  useEffect(() => {
    const group = markerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const pin of pins) {
      const selected = pin.id === selectedPinId;
      const isNightPin = pin.spawnTiming?.availability === 'night';
      const isNightMode = timeMode === 'night';
      const rawTitle = isAr ? pin.title.ar : pin.title.en;
      const displayTitle = escapeHtml(isNightPin ? `☽ ${rawTitle}` : rawTitle);

      const labelCls = selected
        ? 'bg-[#D4AF37] text-[#0A0C10] border-[#F5F3EE]'
        : pin.discovered
          ? 'bg-[#0A0C10]/85 text-[#9CA3AF] border-[#22C55E]/60'
          : isNightMode && isNightPin
            ? 'bg-[#11141B]/95 text-[#F5F3EE] border-[#D4AF37] shadow-[0_0_12px_rgba(212,175,55,0.45)]'
            : 'bg-[#0A0C10]/92 text-[#F5F3EE] border-[#D4AF37]/70 hover:border-[#D4AF37]';

      const iconCls = selected
        ? 'bg-[#22C55E] text-[#0A0C10] border-[#F5F3EE] scale-110'
        : pin.discovered
          ? 'bg-[#11141B]/90 text-[#22C55E] border-[#22C55E]/75'
          : 'bg-[#11141B] text-[#D4AF37] border-[#D4AF37]';

      const html = `<div class="flex flex-col items-center cursor-pointer -translate-x-1/2 -translate-y-full">
        <span class="mb-1 px-2.5 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap border shadow-md ${labelCls}">${displayTitle}</span>
        <span class="w-9 h-9 rounded-lg flex items-center justify-center border shadow-lg transition-transform ${iconCls}">
          ${getCategoryIconSvgString(pin.category)}
        </span>
      </div>`;

      const icon = L.divIcon({
        className: 'atlas-div-icon',
        html,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([pin.lat, pin.lng], { icon });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectPinRef.current(pin.id);
      });
      marker.addTo(group);
    }
  }, [pins, selectedPinId, isAr, timeMode]);

  // Render Admin Studio Draft Placement Crosshair Pin
  useEffect(() => {
    const group = draftGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!draftCoords) return;

    const draftLabel = escapeHtml(draftCoords.title || (isAr ? 'علامة جديدة' : 'New Pin'));
    const html = `<div class="flex flex-col items-center pointer-events-none -translate-x-1/2 -translate-y-full">
      <span class="mb-1 px-2.5 py-0.5 rounded text-[11px] font-bold bg-[#22C55E] text-[#0A0C10] border border-[#F5F3EE] whitespace-nowrap shadow-md">${draftLabel}</span>
      <span class="w-9 h-9 rounded-lg bg-[#22C55E]/25 border-2 border-[#22C55E] text-[#22C55E] flex items-center justify-center shadow-lg">
        ${getCategoryIconSvgString(draftCoords.category || 'landmark')}
      </span>
    </div>`;

    const icon = L.divIcon({
      className: 'atlas-div-icon',
      html,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
    L.marker([draftCoords.lat, draftCoords.lng], { icon, interactive: false }).addTo(group);
  }, [draftCoords, isAr]);

  return (
    <div
      dir="ltr"
      className={`w-full h-full rounded-xl border border-[#D4AF37]/35 bg-[#0A0C10] ${
        placementMode ? 'cursor-crosshair' : ''
      }`}
      style={{
        isolation: 'isolate',
        position: 'relative',
        zIndex: 1,
        overflow: 'hidden',
        contain: 'layout style',
      }}
    >
      <div
        ref={containerRef}
        className="w-full h-full transition-transform duration-300"
        style={{
          transform: is3D ? 'perspective(1200px) rotateX(15deg) scale(1.03)' : 'none',
          transformOrigin: 'center center',
        }}
      />
    </div>
  );
};
