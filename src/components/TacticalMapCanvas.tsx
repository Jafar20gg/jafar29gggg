import React, { useEffect, useMemo, useRef } from 'react';
import {
  GeoJSONSource,
  getWorkerUrl,
  Map as MapLibreMap,
  type MapMouseEvent,
  Marker,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { earthSourcesToGeoJson } from '../services/earthStudioParser';
import type {
  EarthStudioSource,
  LocaleCode,
  MapBasemapStyle,
  PinCategory,
  TacticalPin,
} from '../types';

function resolveWorkerAssetUrl(rawUrl: string): string {
  if (typeof window === 'undefined' || !rawUrl) return rawUrl;
  if (/^(https?:|blob:|data:)/i.test(rawUrl)) return rawUrl;
  if (rawUrl.startsWith('./')) {
    return new URL(rawUrl.slice(1), window.location.origin).href;
  }
  return new URL(rawUrl, window.location.origin).href;
}

function ensureMapLibreWorkerUrl(): void {
  if (typeof window === 'undefined' || !maplibreWorkerUrl) return;
  if (!getWorkerUrl()) {
    setWorkerUrl(resolveWorkerAssetUrl(maplibreWorkerUrl));
  }
}

ensureMapLibreWorkerUrl();

interface TacticalMapCanvasProps {
  locale: LocaleCode;
  basemap: MapBasemapStyle;
  is3D: boolean;
  center: { lat: number; lng: number; zoom: number };
  flyNonce: number;
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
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

function buildBasemapStyle(basemap: MapBasemapStyle): StyleSpecification {
  const sources: StyleSpecification['sources'] = {};
  const layers: StyleSpecification['layers'] = [
    {
      id: 'obsidian-canvas',
      type: 'background',
      paint: { 'background-color': '#0A0C10' },
    },
  ];

  if (basemap === 'satellite' || basemap === 'hybrid') {
    sources['esri-world-imagery'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Esri World Imagery',
    };
    layers.push({
      id: 'esri-world-imagery-layer',
      type: 'raster',
      source: 'esri-world-imagery',
      paint: {
        'raster-brightness-max': 0.92,
        'raster-contrast': 0.12,
        'raster-saturation': basemap === 'hybrid' ? -0.15 : 0.05,
      },
    });
  }

  if (basemap === 'hybrid') {
    sources['esri-hybrid-labels'] = {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Esri Boundaries',
    };
    layers.push({
      id: 'esri-hybrid-labels-layer',
      type: 'raster',
      source: 'esri-hybrid-labels',
      paint: { 'raster-opacity': 0.9 },
    });
  }

  if (basemap === 'topographic') {
    sources['topo-tiles'] = {
      type: 'raster',
      tiles: ['https://tile.opentopomap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 17,
      attribution: 'OpenTopoMap',
    };
    layers.push({
      id: 'topo-tiles-layer',
      type: 'raster',
      source: 'topo-tiles',
      paint: {
        'raster-brightness-max': 0.78,
        'raster-contrast': 0.25,
        'raster-saturation': -0.25,
      },
    });
  }

  return {
    version: 8,
    sources,
    layers,
  };
}

function getCategoryShortSvg(category: PinCategory): string {
  switch (category) {
    case 'car':
      return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17h14v-5l-2-5H7L5 12v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/></svg>`;
    case 'gold':
      return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="8" rx="7" ry="3"/><path d="M5 8v8c0 1.66 3.13 3 7 3s7-1.34 7-3V8"/></svg>`;
    case 'treasure':
      return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12l4 6-10 12L2 9l4-6z"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/></svg>`;
  }
}

export const TacticalMapCanvas: React.FC<TacticalMapCanvasProps> = ({
  locale,
  basemap,
  is3D,
  center,
  flyNonce,
  pins,
  earthSources,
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
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const draftMarkerRef = useRef<Marker | null>(null);
  const onClickCoordsRef = useRef(onMapClickCoordinates);
  const placementModeRef = useRef(placementMode);
  onClickCoordsRef.current = onMapClickCoordinates;
  placementModeRef.current = placementMode;

  const isAr = locale === 'ar';

  const mergedGeoJson = useMemo(() => earthSourcesToGeoJson(earthSources), [earthSources]);

  const routeGeoJson = useMemo(() => {
    if (!routeTargetPin) {
      return { type: 'FeatureCollection' as const, features: [] };
    }
    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { id: 'active-route' },
          geometry: {
            type: 'LineString' as const,
            coordinates: [
              [center.lng, center.lat],
              [routeTargetPin.lng, routeTargetPin.lat],
            ],
          },
        },
      ],
    };
  }, [routeTargetPin, center.lng, center.lat]);

  // Helper to attach/refresh Earth Studio GeoJSON & Route layers after any style load
  const syncGeoLayers = (map: MapLibreMap) => {
    if (!map.isStyleLoaded()) return;

    if (!map.getSource('earth-studio-layers')) {
      map.addSource('earth-studio-layers', {
        type: 'geojson',
        data: mergedGeoJson as any,
      });
      map.addLayer({
        id: 'earth-studio-polygons',
        type: 'fill',
        source: 'earth-studio-layers',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': '#D4AF37',
          'fill-opacity': 0.16,
        },
      });
      map.addLayer({
        id: 'earth-studio-lines',
        type: 'line',
        source: 'earth-studio-layers',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        paint: {
          'line-color': '#D4AF37',
          'line-width': 2.5,
          'line-opacity': 0.88,
        },
      });
    } else {
      (map.getSource('earth-studio-layers') as GeoJSONSource).setData(
        mergedGeoJson as any,
      );
    }

    if (!map.getSource('tactical-route')) {
      map.addSource('tactical-route', {
        type: 'geojson',
        data: routeGeoJson as any,
      });
      map.addLayer({
        id: 'tactical-route-line',
        type: 'line',
        source: 'tactical-route',
        paint: {
          'line-color': '#22C55E',
          'line-width': 3,
          'line-dasharray': [2, 1.5],
        },
      });
    } else {
      (map.getSource('tactical-route') as GeoJSONSource).setData(routeGeoJson as any);
    }
  };

  const initialBasemapRef = useRef(basemap);
  const initialFlyKeyRef = useRef(`${center.lat},${center.lng},${center.zoom},${flyNonce}`);
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;

  // Initialize MapLibre instance
  useEffect(() => {
    if (!containerRef.current) return;
    ensureMapLibreWorkerUrl();
    const map = new MapLibreMap({
      container: containerRef.current,
      style: buildBasemapStyle(basemap),
      center: [center.lng, center.lat],
      zoom: center.zoom,
      pitch: is3D ? 50 : 0,
      bearing: 0,
    });
    mapRef.current = map;

    map.on('load', () => syncGeoLayers(map));
    map.on('style.load', () => syncGeoLayers(map));
    map.on('error', (ev) => {
      if (ev?.error) {
        console.warn('[TacticalMapCanvas] MapLibre non-fatal event:', ev.error.message || ev.error);
      }
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      onViewportTelemetry?.({
        lat: Number(c.lat.toFixed(5)),
        lng: Number(c.lng.toFixed(5)),
        zoom: Number(map.getZoom().toFixed(2)),
      });
    });

    map.on('click', (e: MapMouseEvent) => {
      if (placementModeRef.current && onClickCoordsRef.current) {
        onClickCoordsRef.current(
          Number(e.lngLat.lat.toFixed(6)),
          Number(e.lngLat.lng.toFixed(6)),
        );
      }
    });

    if (mapControlRef) {
      mapControlRef.current = {
        zoomIn: () => map.zoomIn({ duration: 250 }),
        zoomOut: () => map.zoomOut({ duration: 250 }),
        resetNorth: () =>
          map.easeTo({ bearing: 0, pitch: is3DRef.current ? 50 : 0, duration: 350 }),
        fitBounds: (b) => {
          map.fitBounds(
            [
              [b.minLng, b.minLat],
              [b.maxLng, b.maxLat],
            ],
            { padding: 56, duration: 600, maxZoom: 15 },
          );
        },
      };
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      draftMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update basemap style cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (initialBasemapRef.current === basemap) {
      initialBasemapRef.current = null as unknown as MapBasemapStyle;
      return;
    }
    map.setStyle(buildBasemapStyle(basemap));
  }, [basemap]);

  // Update 2D / 3D pitch smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: is3D ? 52 : 0, duration: 400 });
  }, [is3D]);

  // Fly to requested target when center or flyNonce updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const key = `${center.lat},${center.lng},${center.zoom},${flyNonce}`;
    if (initialFlyKeyRef.current === key) {
      initialFlyKeyRef.current = '';
      return;
    }
    map.flyTo({
      center: [center.lng, center.lat],
      zoom: center.zoom,
      pitch: is3DRef.current ? 52 : 0,
      duration: 650,
    });
  }, [center.lat, center.lng, center.zoom, flyNonce]);

  // Sync GeoJSON sources whenever merged layers or active route change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      syncGeoLayers(map);
    }
  }, [mergedGeoJson, routeGeoJson]);

  // Sync directly-labeled HTML tactical markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const pin of pins) {
      const selected = pin.id === selectedPinId;
      const wrapper = document.createElement('button');
      wrapper.type = 'button';
      wrapper.setAttribute('aria-label', isAr ? pin.title.ar : pin.title.en);
      wrapper.className = 'group flex flex-col items-center cursor-pointer focus:outline-none';

      // Direct Title Label ABOVE Pin
      const label = document.createElement('span');
      label.textContent = isAr ? pin.title.ar : pin.title.en;
      label.className = `mb-1 px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap border shadow-md transition-colors ${
        selected
          ? 'bg-[#D4AF37] text-[#0A0C10] border-[#F5F3EE]'
          : 'bg-[#0A0C10]/90 text-[#F5F3EE] border-[#D4AF37]/60 group-hover:border-[#D4AF37]'
      }`;

      // Pin Hex Node
      const iconBox = document.createElement('span');
      iconBox.className = `w-8 h-8 rounded-lg flex items-center justify-center border shadow-lg transition-transform ${
        selected
          ? 'bg-[#22C55E] text-[#0A0C10] border-[#F5F3EE] scale-110'
          : 'bg-[#11141B] text-[#D4AF37] border-[#D4AF37] group-hover:scale-105'
      }`;
      iconBox.innerHTML = getCategoryShortSvg(pin.category);

      wrapper.appendChild(label);
      wrapper.appendChild(iconBox);
      wrapper.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelectPin(pin.id);
      });

      const marker = new Marker({ element: wrapper, anchor: 'bottom' })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [pins, selectedPinId, isAr]);

  // Sync Admin Studio Draft Placement Pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    draftMarkerRef.current?.remove();
    draftMarkerRef.current = null;

    if (!draftCoords) return;
    const el = document.createElement('div');
    el.className = 'flex flex-col items-center pointer-events-none';
    const tag = document.createElement('span');
    tag.textContent = draftCoords.title || (isAr ? 'علامة جديدة' : 'New Pin');
    tag.className =
      'mb-1 px-2 py-0.5 rounded text-[11px] font-bold bg-[#22C55E] text-[#0A0C10] border border-[#F5F3EE] whitespace-nowrap shadow-md';
    const dot = document.createElement('span');
    dot.className =
      'w-8 h-8 rounded-lg bg-[#22C55E]/25 border-2 border-[#22C55E] text-[#22C55E] flex items-center justify-center shadow-lg';
    dot.innerHTML = getCategoryShortSvg(draftCoords.category || 'tactical');
    el.appendChild(tag);
    el.appendChild(dot);

    draftMarkerRef.current = new Marker({ element: el, anchor: 'bottom' })
      .setLngLat([draftCoords.lng, draftCoords.lat])
      .addTo(map);
  }, [draftCoords, isAr]);

  return (
    <div
      className={`relative w-full h-full min-h-[380px] rounded-xl overflow-hidden border border-[#D4AF37]/30 bg-[#0A0C10] ${
        placementMode ? 'cursor-crosshair' : ''
      }`}
    >
      <div ref={containerRef} className="w-full h-full min-h-[380px]" />
    </div>
  );
};
