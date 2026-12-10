import React, { useEffect, useMemo, useState } from 'react';
import {
  discoverAndInjectNewSecrets,
  saveUnifiedGameMap,
  UnifiedGameMapPayload,
} from '../services/autoMapSecretsInjector';
import {
  buildMapProxyUrl,
  unwrapGoogleRedirectUrl,
} from '../services/mapImageService';
import { AutoSecretItem, MultiLangText } from '../services/universalGameAutoSync';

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
      proxyUrl: buildMapProxyUrl(unwrapped),
      isFallback,
    });
  };

  // 1. Primary map URL first
  pushUrl(`${mapData.gameId}-primary-url`, mapData.gameTitle, mapData.primaryMapUrl, false);

  // 2. Explicit image_overlay sources sorted by priority (never iframe_embed)
  const orderedSources = [...(mapData.sources || [])].sort(
    (a, b) => (a.priority ?? 99) - (b.priority ?? 99),
  );
  for (const src of orderedSources) {
    if (src?.type !== 'image_overlay' || !src.urlTemplate) continue;
    pushUrl(src.id, src.name, src.urlTemplate, (src.priority ?? 99) >= 90);
  }

  // 3. Explicit fallbackMapUrl (R2 / cloud mirror / local fallback)
  pushUrl(`${mapData.gameId}-fallback-url`, 'Fallback Map', mapData.fallbackMapUrl, true);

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
  className = '',
  heightClassName = 'h-[420px]',
}) => {
  const [sourceIndex, setSourceIndex] = useState(0);
  const [tryingProxy, setTryingProxy] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeMarker, setActiveMarker] = useState<AutoSecretItem | null>(null);
  const [scanning, setScanning] = useState(false);
  const [urlImportOpen, setUrlImportOpen] = useState(false);
  const [urlImportInput, setUrlImportInput] = useState('');
  const [statusNote, setStatusNote] = useState<string>('');
  const [statusIsError, setStatusIsError] = useState(false);
  const [foundIds, setFoundIds] = useState<string[]>(() => readFoundMarkerIds(mapData.gameId));

  // Reset per-game visual state cleanly when switching games or maps
  useEffect(() => {
    setSourceIndex(0);
    setTryingProxy(false);
    setImageBroken(false);
    setSelectedCategory('all');
    setActiveMarker(null);
    setStatusNote('');
    setFoundIds(readFoundMarkerIds(mapData.gameId));
  }, [mapData.gameId, mapData.mapId, mapData.primaryMapUrl, mapData.fallbackMapUrl]);

  const imageAttempts = useMemo(
    () => buildUnifiedMapImageAttempts(mapData),
    [mapData],
  );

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
    // Step 1: If direct external image failed (CORS / hotlink block), retry silently via /api/map-proxy
    if (!tryingProxy && activeSource?.proxyUrl) {
      setTryingProxy(true);
      setImageBroken(false);
      return;
    }
    // Step 2: Move to next mirror / fallbackMapUrl / local fallback image
    const nextIdx = sourceIndex + 1;
    if (nextIdx < imageAttempts.length) {
      setTryingProxy(false);
      setSourceIndex(nextIdx);
      setImageBroken(false);
      return;
    }
    // Step 3: Final safe fallback to clean SVG Coordinate Grid
    setTryingProxy(false);
    setImageBroken(true);
  };

  const isAr = lang === 'ar';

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

  const pickText = (t?: MultiLangText) =>
    t?.[lang] || t?.ar || t?.en || '';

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
      className={`space-y-3 rounded-2xl border border-slate-800 bg-slate-950 p-3 text-slate-100 ${className}`}
    >
      {/* شريط التحكم العلوي: فلاتر + زر جلب الأماكن السرية الجديدة */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'secret', 'treasure', 'vehicle', 'weapon', 'easter_egg'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                selectedCategory === cat
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {categoryLabel(cat)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleScanNewSecrets()}
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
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
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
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
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                urlImportOpen
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {isAr ? 'الاستيراد التلقائي من رابط' : 'Auto-Import from URL'}
            </button>
          )}
        </div>
      </div>

      {urlImportOpen && onAutoImportUrl && (
        <form
          onSubmit={(e) => void handleUrlImportSubmit(e)}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-2.5"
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

      {/* مساحة الخريطة والعلامات */}
      <div
        className={`relative ${heightClassName} w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900`}
      >
        {!imageBroken && activeImgSrc ? (
          <img
            src={activeImgSrc}
            alt={mapData.gameTitle}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className="h-full w-full object-cover opacity-85"
          />
        ) : (
          /* شبكة إحداثيات SVG نظيفة عند تعذر تحميل صورة الخريطة */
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
              {mapData.gameTitle} · {isAr ? 'شبكة إحداثيات SVG' : 'SVG Coordinate Grid'}
            </div>
          </div>
        )}

        {/* توزيع نقاط الأماكن السرية والمركبات على الخريطة */}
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

      {/* بطاقة تفاصيل المكان السري المختار */}
      {activeMarker && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-amber-300">
                {pickText(activeMarker.title)}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                {activeMarker.category}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">
                ({Math.round(activeMarker.x)}, {Math.round(activeMarker.y)})
              </span>
            </div>
            <p className="text-xs text-slate-300">{pickText(activeMarker.description)}</p>
          </div>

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
      )}
    </div>
  );
};
