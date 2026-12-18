import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import type { OpenGta6Item, OpenGta6RegionLabel } from '../services/openGta6Service';
import type { CustomMapOverlay, LocaleCode, MapTimeMode } from '../types';

export const OPEN_GTA6_TILES = {
  night: 'https://gta6.fbritoferreira.com/tiles/night/{z}/{z},{y},{x}.webp',
  day: 'https://gta6.fbritoferreira.com/tiles/day/{z}/{z},{y},{x}.webp',
} as const;

interface OpenGta6MapCanvasProps {
  locale: LocaleCode;
  timeMode: MapTimeMode;
  showRegions: boolean;
  center: { lat: number; lng: number; zoom: number };
  flyNonce: number;
  items: OpenGta6Item[];
  labels: OpenGta6RegionLabel[];
  discoveredIds: Set<string>;
  selectedItem: OpenGta6Item | null;
  routeTargetItem: OpenGta6Item | null;
  customOverlay?: CustomMapOverlay | null;
  onSelectItem: (itemId: string) => void;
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

export const OpenGta6MapCanvas: React.FC<OpenGta6MapCanvasProps> = ({
  locale,
  timeMode,
  showRegions,
  center,
  flyNonce,
  items,
  labels,
  discoveredIds,
  selectedItem,
  routeTargetItem,
  customOverlay = null,
  onSelectItem,
  onViewportTelemetry,
  mapControlRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const customOverlayGroupRef = useRef<L.LayerGroup | null>(null);
  const regionGroupRef = useRef<L.LayerGroup | null>(null);
  const canvasLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const calloutGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);

  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const discoveredRef = useRef(discoveredIds);
  discoveredRef.current = discoveredIds;
  const selectedIdRef = useRef(selectedItem?.id ?? null);
  selectedIdRef.current = selectedItem?.id ?? null;

  const isAr = locale === 'ar';
  const isArRef = useRef(isAr);
  isArRef.current = isAr;

  // Exact Leaflet L.CRS.Simple 1024x1024 grid at zoom 0 where lat = -y, lng = x
  const worldBounds = useMemo(
    () => L.latLngBounds([-1024, 0], [0, 1024]),
    [],
  );
  const tileBounds = useMemo(
    () => L.latLngBounds([-1023.99, 0.01], [-0.01, 1023.99]),
    [],
  );

  const redrawVisibleMarkersRef = useRef<() => void>(() => {});

  redrawVisibleMarkersRef.current = () => {
    const map = mapRef.current;
    const canvasGroup = canvasLayerGroupRef.current;
    const calloutGroup = calloutGroupRef.current;
    const renderer = canvasRendererRef.current;
    if (!map || !canvasGroup || !calloutGroup || !renderer) return;

    canvasGroup.clearLayers();
    calloutGroup.clearLayers();

    const currentZoom = map.getZoom();
    const viewBounds = map.getBounds().pad(0.2);
    const activeItems = itemsRef.current;
    const foundSet = discoveredRef.current;
    const activeSelId = selectedIdRef.current;

    const inView: OpenGta6Item[] = [];
    for (let i = 0; i < activeItems.length; i += 1) {
      const it = activeItems[i];
      if (viewBounds.contains([it.lat, it.lng])) {
        inView.push(it);
      }
    }

    // Use ultra-fast interactive L.canvas circleMarkers for dense zoomed-out views;
    // render crisp callouts when zoomed/filtered down (<= 48 items in viewport) + always for selected pin
    const useDetailedCallouts = inView.length <= 48 && currentZoom >= 2;

    const maxCanvasDraw = 2000;
    const step = inView.length > maxCanvasDraw ? Math.ceil(inView.length / maxCanvasDraw) : 1;

    for (let i = 0; i < inView.length; i += step) {
      const item = inView[i];
      const isSelected = item.id === activeSelId;
      const isFound = foundSet.has(item.id);
      if (isSelected) continue;
      const displayName = isArRef.current ? item.nameAr || item.name : item.name;

      if (useDetailedCallouts) {
        const iconHtml = `<div class="flex flex-col items-center cursor-pointer -translate-x-1/2 -translate-y-full">
          <span class="mb-1 px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap border shadow ${
            isFound
              ? 'bg-[#0A0C10]/85 text-[#9CA3AF] border-[#22C55E]/60 line-through'
              : 'bg-[#0A0C10]/92 text-[#F5F3EE] border-[#D4AF37]/75'
          }">${escapeHtml(displayName)}</span>
          <span class="w-7 h-7 rounded-full flex items-center justify-center border-2 text-xs shadow-md" style="background:#11141B;border-color:${
            isFound ? '#22C55E' : escapeHtml(item.colour)
          }">${escapeHtml(item.icon)}</span>
        </div>`;
        const icon = L.divIcon({
          className: 'atlas-div-icon',
          html: iconHtml,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        const m = L.marker([item.lat, item.lng], { icon });
        m.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          onSelectItemRef.current(item.id);
        });
        m.addTo(calloutGroup);
      } else {
        const circle = L.circleMarker([item.lat, item.lng], {
          renderer,
          radius: currentZoom >= 3 ? 6.5 : currentZoom >= 2 ? 5.5 : 4.2,
          color: isFound ? '#22C55E' : '#0A0C10',
          weight: 1.5,
          fillColor: isFound ? '#22C55E' : item.colour,
          fillOpacity: isFound ? 0.65 : 0.92,
        });
        circle.bindTooltip(escapeHtml(`${item.icon} ${displayName}`), {
          direction: 'top',
          offset: [0, -6],
        });
        circle.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          onSelectItemRef.current(item.id);
        });
        circle.addTo(canvasGroup);
      }
    }

    // Always draw selected pin on top as prominent Champagne Gold callout
    const selItem = activeItems.find((x) => x.id === activeSelId) || null;
    if (selItem) {
      const selDisplayName = isArRef.current ? selItem.nameAr || selItem.name : selItem.name;
      const selHtml = `<div class="flex flex-col items-center cursor-pointer -translate-x-1/2 -translate-y-full">
        <span class="mb-1 px-2.5 py-0.5 rounded text-[11px] font-bold bg-[#D4AF37] text-[#0A0C10] border border-[#F5F3EE] whitespace-nowrap shadow-lg">${escapeHtml(
          selDisplayName,
        )}</span>
        <span class="w-9 h-9 rounded-full flex items-center justify-center border-2 border-[#F5F3EE] bg-[#22C55E] text-sm shadow-xl scale-110">${escapeHtml(
          selItem.icon,
        )}</span>
      </div>`;
      const selIcon = L.divIcon({
        className: 'atlas-div-icon',
        html: selHtml,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      const marker = L.marker([selItem.lat, selItem.lng], { icon: selIcon, zIndexOffset: 1000 });
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectItemRef.current(selItem.id);
      });
      marker.addTo(calloutGroup);
    }
  };

  // Initialize Leaflet Map with Open GTA 6 L.CRS.Simple Tile Spec
  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: 0,
      maxZoom: 7,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      maxBounds: L.latLngBounds([-1140, -120], [120, 1140]),
      maxBoundsViscosity: 0.85,
      zoomControl: false,
      preferCanvas: true,
    });

    mapRef.current = map;
    canvasRendererRef.current = L.canvas({ padding: 0.5 });

    tileLayerRef.current = L.tileLayer(OPEN_GTA6_TILES.night, {
      tileSize: 256,
      minZoom: 0,
      maxZoom: 7,
      maxNativeZoom: 5,
      bounds: tileBounds,
      noWrap: true,
    }).addTo(map);

    customOverlayGroupRef.current = L.layerGroup().addTo(map);
    regionGroupRef.current = L.layerGroup().addTo(map);
    canvasLayerGroupRef.current = L.layerGroup().addTo(map);
    routeGroupRef.current = L.layerGroup().addTo(map);
    calloutGroupRef.current = L.layerGroup().addTo(map);

    map.setView([-512, 512], 1);

    const handleViewChange = () => {
      const c = map.getCenter();
      onViewportTelemetry?.({
        lat: Number((-c.lat).toFixed(1)), // Report intuitive Y coordinate
        lng: Number(c.lng.toFixed(1)), // X coordinate
        zoom: Number(map.getZoom().toFixed(2)),
      });
      redrawVisibleMarkersRef.current();
    };

    map.on('moveend zoomend', handleViewChange);

    // Lock CRS.Simple map layout immediately after load and whenever container resizes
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

    if (mapControlRef) {
      mapControlRef.current = {
        zoomIn: () => map.zoomIn(0.5),
        zoomOut: () => map.zoomOut(0.5),
        resetNorth: () => map.setView([-512, 512], 1, { animate: true }),
        fitBounds: (b) => {
          map.fitBounds(
            [
              [-Math.max(0, b.maxLat), Math.max(0, b.minLng)],
              [-Math.max(0, b.minLat), Math.min(1024, b.maxLng)],
            ],
            { padding: [24, 24], maxZoom: 4, animate: true },
          );
        },
      };
    }

    handleViewChange();

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', invalidate);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
    };
  }, [tileBounds]);

  // Switch between Night Tiles (default) and Day Tiles seamlessly
  useEffect(() => {
    const layer = tileLayerRef.current;
    if (!layer) return;
    const nextUrl = timeMode === 'day' ? OPEN_GTA6_TILES.day : OPEN_GTA6_TILES.night;
    layer.setUrl(nextUrl);
  }, [timeMode]);

  // Render Region Labels from labels.json (Arabic RTL + English LTR)
  useEffect(() => {
    const group = regionGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showRegions) return;

    for (const lbl of labels) {
      const displayName = escapeHtml(isAr ? lbl.nameAr : lbl.name);
      const secondaryName = isAr ? escapeHtml(lbl.name) : '';
      const safeLng = Math.max(76, Math.min(948, lbl.lng));
      const safeLat = Math.max(-984, Math.min(-40, lbl.lat));
      const html = `<div class="pointer-events-none select-none flex flex-col items-center -translate-x-1/2 -translate-y-1/2">
        <span class="px-2.5 py-0.5 rounded bg-[#0A0C10]/88 border border-[#D4AF37]/60 text-[11px] font-bold tracking-wide text-[#D4AF37] whitespace-nowrap shadow">${displayName}</span>
        ${
          secondaryName && secondaryName !== displayName
            ? `<span dir="ltr" class="mt-0.5 text-[9px] font-medium text-[#F5F3EE]/80 drop-shadow whitespace-nowrap">${secondaryName}</span>`
            : ''
        }
      </div>`;

      const icon = L.divIcon({
        className: 'atlas-sector-icon',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        html,
      });
      L.marker([safeLat, safeLng], { icon, interactive: false }).addTo(group);
    }
  }, [showRegions, labels, isAr]);

  // Render optional Owner Custom Overlay if active
  useEffect(() => {
    const group = customOverlayGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!customOverlay || !customOverlay.enabled || !customOverlay.sourceUrl) return;
    if (customOverlay.kind === 'image') {
      L.imageOverlay(customOverlay.sourceUrl, worldBounds, {
        opacity: customOverlay.opacity ?? 0.85,
      }).addTo(group);
    }
  }, [customOverlay, worldBounds]);

  // Redraw visible markers whenever dataset, discovered state, selection, or locale changes
  useEffect(() => {
    redrawVisibleMarkersRef.current();
  }, [items, discoveredIds, selectedItem, isAr]);

  // Render Tactical Route Line when user marks route to selected pin
  useEffect(() => {
    const group = routeGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();
    if (!routeTargetItem) return;

    const c = map.getCenter();
    L.polyline(
      [
        [c.lat, c.lng],
        [routeTargetItem.lat, routeTargetItem.lng],
      ],
      {
        color: '#22C55E',
        weight: 3,
        dashArray: '8, 6',
        opacity: 0.92,
      },
    ).addTo(group);
  }, [routeTargetItem, center.lat, center.lng, flyNonce]);

  // Fly to selected marker when user clicks "Jump" or resets view
  const initialFlyRef = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (initialFlyRef.current) {
      initialFlyRef.current = false;
      return;
    }
    map.flyTo([center.lat, center.lng], Math.max(0, Math.min(6, center.zoom)), {
      duration: 0.55,
    });
  }, [center.lat, center.lng, center.zoom, flyNonce]);

  return (
    <div
      dir="ltr"
      className="w-full h-full rounded-xl border border-[#D4AF37]/35 bg-[#0A0C10]"
      style={{
        isolation: 'isolate',
        position: 'relative',
        zIndex: 1,
        overflow: 'hidden',
        contain: 'layout style',
      }}
    >
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};
