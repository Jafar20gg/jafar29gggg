import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  discoverAndInjectNewSecrets,
  saveUnifiedGameMap,
  UnifiedGameMapPayload,
} from '../services/autoMapSecretsInjector';
import {
  buildMapProxyUrl,
  getDefaultSameGameMapAsset,
  isStaticGitHubPagesHost,
  sanitizeVisitorMapTitle,
  unwrapGoogleRedirectUrl,
} from '../services/mapImageService';
import { AutoSecretItem, MultiLangText } from '../services/universalGameAutoSync';
import {
  isSpotBookmarked,
  loadCanvasViewportSnapshot,
  recordRecentSpot,
  saveCanvasViewportSnapshot,
  toggleBookmarkSpot,
} from '../services/sessionResumeService';
import { IconBookmarkBeacon2039 } from './ExclusiveIcons';

export interface UnifiedMapSourceAttempt {
  id: string;
  name: string;
  directUrl: string;
  proxyUrl: string;
  isFallback: boolean;
}

export function buildUnifiedMapImageAttempts(
  mapData: UnifiedGameMapPayload,
): UnifiedMapSourceAttempt[] {
  const attempts: UnifiedMapSourceAttempt[] = [];
  const seen = new Set<string>();

  const pushUrl = (id: string, name: string, rawUrl: string | undefined, isFallback: boolean) => {
    const raw = (rawUrl || '').trim();
    if (!raw) return;
    const unwrapped = unwrapGoogleRedirectUrl(raw).url.trim() || raw;
    if (!unwrapped || seen.has(unwrapped)) return;
    seen.add(unwrapped);
    attempts.push({
      id,
      name,
      directUrl: unwrapped,
      proxyUrl: isStaticGitHubPagesHost() ? '' : buildMapProxyUrl(unwrapped),
      isFallback,
    });
  };

  pushUrl(`${mapData.gameId}-primary-url`, mapData.gameTitle, mapData.primaryMapUrl, false);

  const orderedSources = [...(mapData.sources || [])].sort(
    (a, b) => (a.priority ?? 99) - (b.priority ?? 99),
  );
  for (const src of orderedSources) {
    if (src?.type !== 'image_overlay' || !src.urlTemplate) continue;
    pushUrl(src.id, src.name, src.urlTemplate, (src.priority ?? 99) >= 90);
  }

  pushUrl(`${mapData.gameId}-fallback-url`, 'Fallback Map', mapData.fallbackMapUrl, true);
  if (!attempts.some((a) => a.directUrl.startsWith('./assets/') || a.directUrl.startsWith('/assets/'))) {
    pushUrl(
      `${mapData.gameId}-same-game-safe`,
      mapData.gameTitle,
      getDefaultSameGameMapAsset(mapData.gameId, mapData.mapId),
      true,
    );
  }

  return attempts;
}

interface UnifiedGameMapCanvasProps {
  mapData: UnifiedGameMapPayload;
  lang?: keyof MultiLangText;
  onMapChange?: (updated: UnifiedGameMapPayload) => void;
  onAiUpdateNow?: () => Promise<void> | void;
  aiUpdateBusy?: boolean;
  onAutoImportUrl?: (url: string) => Promise<void> | void;
  urlImportBusy?: boolean;
  showFilterBar?: boolean;
  showAiControls?: boolean;
  className?: string;
  heightClassName?: string;
}

function readFoundMarkerIds(gameId: string): string[] {
  try {
    const raw = localStorage.getItem(`found_markers_${gameId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const UnifiedGameMapCanvas: React.FC<UnifiedGameMapCanvasProps> = ({
  mapData,
  lang = 'ar',
  onMapChange,
  onAiUpdateNow,
  aiUpdateBusy = false,
  onAutoImportUrl,
  urlImportBusy = false,
  showFilterBar = false,
  showAiControls = false,
  className = '',
  heightClassName = 'h-[420px]',
}) => {
  const savedCanvas = useMemo(
    () => loadCanvasViewportSnapshot(mapData.gameId, mapData.mapId || 'main'),
    [mapData.gameId, mapData.mapId],
  );

  const [sourceIndex, setSourceIndex] = useState(0);
  const [tryingProxy, setTryingProxy] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    () => savedCanvas?.selectedCategory || 'all',
  );
  const [activeMarker, setActiveMarker] = useState<AutoSecretItem | null>(() => {
    if (!savedCanvas?.activeMarkerId) return null;
    return mapData.markers.find((m) => m.id === savedCanvas.activeMarkerId) || null;
  });
  const [zoomScale, setZoomScale] = useState<number>(() => savedCanvas?.zoomScale || 1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>(() => ({
    x: savedCanvas?.panX || 0,
    y: savedCanvas?.panY || 0,
  }));
  const [isBookmarked, setIsBookmarked] = useState(false);
  const dragOriginRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);

  const [scanning, setScanning] = useState(false);
  const [urlImportOpen, setUrlImportOpen] = useState(false);
  const [urlImportInput, setUrlImportInput] = useState('');
  const [statusNote, setStatusNote] = useState<string>('');
  const [statusIsError, setStatusIsError] = useState(false);
  const [foundIds, setFoundIds] = useState<string[]>(() => readFoundMarkerIds(mapData.gameId));

  useEffect(() => {
    const restored = loadCanvasViewportSnapshot(mapData.gameId, mapData.mapId || 'main');
    setSourceIndex(0);
    setTryingProxy(false);
    setImageBroken(false);
    setSelectedCategory(restored?.selectedCategory || 'all');
    setActiveMarker(
      restored?.activeMarkerId
        ? mapData.markers.find((m) => m.id === restored.activeMarkerId) || null
        : null,
    );
    setZoomScale(restored?.zoomScale || 1);
    setPanOffset({ x: restored?.panX || 0, y: restored?.panY || 0 });
    setStatusNote('');
    setFoundIds(readFoundMarkerIds(mapData.gameId));
  }, [mapData.gameId, mapData.mapId, mapData.primaryMapUrl, mapData.fallbackMapUrl]);

  // Persist pan/zoom/filter/selected marker continuously + on pagehide
  useEffect(() => {
    const flushCanvasState = () => {
      saveCanvasViewportSnapshot(mapData.gameId, mapData.mapId || 'main', {
        zoomScale,
        panX: panOffset.x,
        panY: panOffset.y,
        selectedCategory,
        activeMarkerId: activeMarker?.id,
      });
    };
    flushCanvasState();
    window.addEventListener('pagehide', flushCanvasState);
    return () => {
      flushCanvasState();
      window.removeEventListener('pagehide', flushCanvasState);
    };
  }, [mapData.gameId, mapData.mapId, zoomScale, panOffset.x, panOffset.y, selectedCategory, activeMarker?.id]);

  useEffect(() => {
    if (!activeMarker) {
      setIsBookmarked(false);
      return;
    }
    setIsBookmarked(isSpotBookmarked(mapData.gameId, mapData.mapId || 'main', activeMarker.id));
    recordRecentSpot({
      gameId: mapData.gameId,
      gameName: mapData.gameTitle,
      gameNameAr: mapData.gameTitle,
      mapId: mapData.mapId || 'main',
      markerId: activeMarker.id,
      title: activeMarker.title.en || activeMarker.title.ar || activeMarker.id,
      localizedTitle: activeMarker.title,
      category: activeMarker.category,
      x: activeMarker.x,
      z: activeMarker.y,
      accentColor: '#fbbf24',
    });
  }, [activeMarker, mapData.gameId, mapData.gameTitle, mapData.mapId]);

  const imageAttempts = useMemo(() => buildUnifiedMapImageAttempts(mapData), [mapData]);

  const activeSource =
    sourceIndex >= 0 && sourceIndex < imageAttempts.length ? imageAttempts[sourceIndex] : undefined;
  const activeImgSrc = activeSource
    ? tryingProxy && activeSource.proxyUrl
      ? activeSource.proxyUrl
      : activeSource.directUrl
    : '';

  const visibleMarkers = useMemo(() => {
    const seen = new Set<string>();
    const deduped = (mapData.markers || []).filter((m) => {
      if (!m?.id || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
    if (selectedCategory === 'all') return deduped;
    return deduped.filter((m) => {
      const cat = (m.category || '').toLowerCase();
      if (selectedCategory === 'vehicle') return cat === 'vehicle' || cat === 'rare_vehicle';
      if (selectedCategory === 'easter_egg') return cat === 'easter_egg' || cat === 'mystery';
      if (selectedCategory === 'weapon') return cat === 'weapon' || cat === 'container_poi';
      return cat === selectedCategory;
    });
  }, [mapData.markers, selectedCategory]);

  const isWorldBounds = useMemo(() => {
    const w = mapData.coordWidth ?? 1000;
    const h = mapData.coordHeight ?? 1000;
    if (w > 1000 || h > 1000) return true;
    return mapData.markers.some((m) => m.x > 500 || m.y > 500);
  }, [mapData.coordWidth, mapData.coordHeight, mapData.markers]);

  const handleImageError = () => {
    if (!tryingProxy && !isStaticGitHubPagesHost() && activeSource?.proxyUrl) {
      setTryingProxy(true);
      setImageBroken(false);
      return;
    }
    const nextIdx = sourceIndex + 1;
    if (nextIdx < imageAttempts.length) {
      setTryingProxy(false);
      setSourceIndex(nextIdx);
      setImageBroken(false);
      return;
    }
    setTryingProxy(false);
    setImageBroken(true);
  };

  const isAr = lang === 'ar';
  const pickText = (t?: MultiLangText) => t?.[lang] || t?.ar || t?.en || '';

  const handleScanNewSecrets = async () => {
    setScanning(true);
    setStatusNote('');
    setStatusIsError(false);
    try {
      const { updatedMap, addedCount, newMarkers } = await discoverAndInjectNewSecrets(mapData, lang);
      onMapChange?.(updatedMap);
      const preview = newMarkers
        .slice(0, 4)
        .map((m) => pickText(m.title))
        .join(' · ');
      setStatusNote(
        addedCount > 0
          ? isAr
            ? `تم اكتشاف وإضافة ${addedCount} مكان سري جديد على الخريطة (${preview}).`
            : `Discovered and added ${addedCount} new secret spot(s) to the map (${preview}).`
          : isAr
            ? 'تم الفحص؛ لا توجد أماكن سرية جديدة إضافية حالياً.'
            : 'Scan complete; no additional new secrets found right now.',
      );
    } catch (err) {
      setStatusIsError(true);
      setStatusNote(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر جلب الأماكن السرية الجديدة للخريطة.'
            : 'Failed to scan for new secret spots.',
      );
    } finally {
      setScanning(false);
    }
  };

  const handleToggleFound = (markerId: string) => {
    const key = `found_markers_${mapData.gameId}`;
    const current = readFoundMarkerIds(mapData.gameId);
    const next = current.includes(markerId)
      ? current.filter((id) => id !== markerId)
      : [...current, markerId];
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setFoundIds(next);
    saveUnifiedGameMap(mapData);
  };

  const handleUrlImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = urlImportInput.trim();
    if (!rawUrl || !onAutoImportUrl || urlImportBusy) return;
    setStatusNote('');
    setStatusIsError(false);
    try {
      await onAutoImportUrl(rawUrl);
      setUrlImportInput('');
      setUrlImportOpen(false);
      setStatusNote(
        isAr
          ? 'تم فك الرابط واستيراد بيانات اللعبة والخريطة تلقائياً.'
          : 'URL unwrapped and imported into the game map.',
      );
    } catch (err) {
      setStatusIsError(true);
      setStatusNote(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر الاستيراد التلقائي من الرابط.'
            : 'Failed to auto-import from URL.',
      );
    }
  };

  const categoryLabel = (cat: string) => {
    if (!isAr) {
      if (cat === 'all') return `All (${mapData.markers.length})`;
      if (cat === 'weapon') return 'Weapons';
      if (cat === 'easter_egg') return 'Easter Egg';
      return cat.charAt(0).toUpperCase() + cat.slice(1);
    }
    switch (cat) {
      case 'all':
        return `الكل (${mapData.markers.length})`;
      case 'secret':
        return 'أسرار';
      case 'treasure':
        return 'كنوز';
      case 'vehicle':
        return 'مركبات';
      case 'weapon':
        return 'أسلحة';
      case 'easter_egg':
        return 'ألغاز';
      default:
        return cat;
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`space-y-3 rounded-2xl spatial-glass-2039 border border-white/10 p-3 text-slate-100 ${className}`}
    >
      {/* Top Filters + AI Action Buttons (Gated by Admin Room Global Switches) */}
      {(showFilterBar || showAiControls) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {showFilterBar ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'secret', 'treasure', 'vehicle', 'weapon', 'easter_egg'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-xl px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                    selectedCategory === cat
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  {categoryLabel(cat)}
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          {showAiControls && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={scanning}
                onClick={() => void handleScanNewSecrets()}
                className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                {scanning
                  ? isAr
                    ? 'جاري البحث عن أسرار جديدة...'
                    : 'Scanning for new secrets...'
                  : isAr
                    ? '+ جلب وإضافة أماكن سرية جديدة'
                    : '+ Scan & Add New Secrets'}
              </button>

              {onAiUpdateNow && (
                <button
                  type="button"
                  disabled={aiUpdateBusy}
                  onClick={() => void onAiUpdateNow()}
                  className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {aiUpdateBusy
                    ? isAr
                      ? 'جاري التحديث بالذكاء الاصطناعي...'
                      : 'Updating with AI...'
                    : isAr
                      ? 'تحديث الآن بالذكاء الاصطناعي'
                      : 'AI Update Now'}
                </button>
              )}

              {onAutoImportUrl && (
                <button
                  type="button"
                  onClick={() => setUrlImportOpen((v) => !v)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    urlImportOpen
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1]'
                  }`}
                >
                  {isAr ? 'الاستيراد التلقائي من رابط' : 'Auto-Import from URL'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {showAiControls && urlImportOpen && onAutoImportUrl && (
        <form
          onSubmit={(e) => void handleUrlImportSubmit(e)}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-900/90 p-2.5"
        >
          <input
            type="url"
            required
            dir="ltr"
            value={urlImportInput}
            onChange={(e) => setUrlImportInput(e.target.value)}
            placeholder="https://www.google.com/url?q=https://..."
            className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-sky-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={urlImportBusy || !urlImportInput.trim()}
            className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            {urlImportBusy
              ? isAr
                ? 'جاري الاستيراد...'
                : 'Importing...'
              : isAr
                ? 'فك الرابط واستيراد'
                : 'Unwrap & Import'}
          </button>
        </form>
      )}

      {statusNote && (
        <div
          role={statusIsError ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2 text-xs ${
            statusIsError
              ? 'border-rose-700/70 bg-rose-950/40 text-rose-200'
              : 'border-emerald-800/60 bg-emerald-950/30 text-emerald-300'
          }`}
        >
          {statusNote}
        </div>
      )}

      {/* Interactive Pan/Zoom Map & Marker Viewport */}
      <div
        className={`relative ${heightClassName} w-full overflow-hidden rounded-xl border border-white/10 bg-slate-900 select-none touch-none`}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragOriginRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            panX: panOffset.x,
            panY: panOffset.y,
          };
        }}
        onPointerMove={(e) => {
          if (!dragOriginRef.current) return;
          const dx = e.clientX - dragOriginRef.current.startX;
          const dy = e.clientY - dragOriginRef.current.startY;
          setPanOffset({
            x: Math.max(-280, Math.min(280, dragOriginRef.current.panX + dx)),
            y: Math.max(-220, Math.min(220, dragOriginRef.current.panY + dy)),
          });
        }}
        onPointerUp={() => {
          dragOriginRef.current = null;
        }}
        onPointerCancel={() => {
          dragOriginRef.current = null;
        }}
      >
        <div
          style={{
            transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
            transformOrigin: 'center center',
            transition: dragOriginRef.current ? 'none' : 'transform 140ms ease-out',
          }}
          className="relative h-full w-full"
        >
          {!imageBroken && activeImgSrc ? (
            <img
              src={activeImgSrc}
              alt={sanitizeVisitorMapTitle(mapData.gameTitle, 'Map')}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth === 0) {
                  handleImageError();
                }
              }}
              onError={handleImageError}
              draggable={false}
              className="h-full w-full object-cover opacity-85"
            />
          ) : (
            <div className="h-full w-full relative bg-[#0b1220]">
              <svg
                aria-hidden="true"
                className="h-full w-full block"
                viewBox="0 0 800 400"
                preserveAspectRatio="none"
              >
                <defs>
                  <pattern id="atlas-svg-grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="0.75" />
                  </pattern>
                  <pattern id="atlas-svg-grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
                    <rect width="100" height="100" fill="url(#atlas-svg-grid-minor)" />
                    <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(56,189,248,0.22)" strokeWidth="1.2" />
                  </pattern>
                </defs>
                <rect width="800" height="400" fill="url(#atlas-svg-grid-major)" />
                <line x1="400" y1="0" x2="400" y2="400" stroke="rgba(251,191,36,0.2)" strokeDasharray="6 6" />
                <line x1="0" y1="200" x2="800" y2="200" stroke="rgba(251,191,36,0.2)" strokeDasharray="6 6" />
              </svg>
              <div className="absolute bottom-2.5 start-3 rounded-md border border-slate-700/70 bg-slate-950/85 px-2.5 py-1 text-[11px] font-mono text-slate-300">
                {sanitizeVisitorMapTitle(mapData.gameTitle, 'Map')}
              </div>
            </div>
          )}

          {visibleMarkers.map((marker) => {
            const leftPct = isWorldBounds
              ? Math.min(92, Math.max(8, (marker.x / Math.max(100, mapData.coordWidth || 8000)) * 100))
              : Math.min(92, Math.max(8, ((marker.x + 500) / 1000) * 100));
            const topPct = isWorldBounds
              ? Math.min(92, Math.max(8, (marker.y / Math.max(100, mapData.coordHeight || 8000)) * 100))
              : Math.min(92, Math.max(8, ((marker.y + 500) / 1000) * 100));
            const isSelected = activeMarker?.id === marker.id;
            const isFound = foundIds.includes(marker.id);

            return (
              <button
                key={marker.id}
                type="button"
                onClick={() => setActiveMarker(marker)}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                title={pickText(marker.title)}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-2 py-0.5 text-[11px] font-bold shadow transition cursor-pointer ${
                  isSelected
                    ? 'z-20 scale-110 border-white bg-amber-400 text-slate-950'
                    : isFound
                      ? 'z-10 border-emerald-400/80 bg-emerald-950/90 text-emerald-300 hover:scale-105'
                      : 'z-10 border-amber-300/70 bg-slate-950/90 text-amber-300 hover:scale-105'
                }`}
              >
                {isFound ? '✓' : '●'} {pickText(marker.title).slice(0, 18)}
              </button>
            );
          })}
        </div>

        {/* Floating Zoom Controls (Preserved Across Exit/Reopen) */}
        <div className="absolute top-3 end-3 z-20 flex flex-col gap-1 p-1 rounded-xl spatial-dock-2039">
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.min(3, Math.round((z + 0.35) * 100) / 100))}
            aria-label={isAr ? 'تكبير الخريطة' : 'Zoom in'}
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-white text-sm font-bold cursor-pointer"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.max(1, Math.round((z - 0.35) * 100) / 100))}
            aria-label={isAr ? 'تصغير الخريطة' : 'Zoom out'}
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-white text-sm font-bold cursor-pointer"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => {
              setZoomScale(1);
              setPanOffset({ x: 0, y: 0 });
            }}
            aria-label={isAr ? 'إعادة ضبط العرض' : 'Reset zoom'}
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-[10px] font-mono font-bold text-amber-300 cursor-pointer"
          >
            {Math.round(zoomScale * 100)}%
          </button>
        </div>
      </div>

      {/* Selected Marker Card */}
      {activeMarker && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/80 p-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-amber-300">
                {pickText(activeMarker.title)}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                {activeMarker.category}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums font-mono">
                ({Math.round(activeMarker.x)}, {Math.round(activeMarker.y)})
              </span>
            </div>
            <p className="text-xs text-slate-300">{pickText(activeMarker.description)}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const res = toggleBookmarkSpot({
                  gameId: mapData.gameId,
                  gameName: mapData.gameTitle,
                  gameNameAr: mapData.gameTitle,
                  mapId: mapData.mapId || 'main',
                  markerId: activeMarker.id,
                  title: activeMarker.title.en || activeMarker.title.ar || activeMarker.id,
                  localizedTitle: activeMarker.title,
                  category: activeMarker.category,
                  x: activeMarker.x,
                  z: activeMarker.y,
                  accentColor: '#fbbf24',
                });
                setIsBookmarked(res.bookmarked);
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                isBookmarked
                  ? 'border-amber-400/60 bg-amber-400/20 text-amber-300'
                  : 'border-white/15 bg-slate-950 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <IconBookmarkBeacon2039 className="w-3.5 h-3.5" />
              <span>{isBookmarked ? (isAr ? 'محفوظة' : 'Saved') : (isAr ? 'حفظ' : 'Save')}</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleFound(activeMarker.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                foundIds.includes(activeMarker.id)
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-700 bg-slate-950 hover:bg-slate-800 text-slate-200'
              }`}
            >
              {foundIds.includes(activeMarker.id)
                ? isAr
                  ? '✓ تم الاكتشاف'
                  : '✓ Discovered'
                : isAr
                  ? 'تحديد كـ مكتشف'
                  : 'Mark as Discovered'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
