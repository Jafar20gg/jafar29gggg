import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Newspaper,
  Pause,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import {
  formatNewsDate,
  getNewsCategoryLabel,
  getPlatformText,
  isRtlLocale,
  normalizeBriefHeadline,
  pickLocalizedText,
} from '../i18n/platformI18n';
import { resolveRelativeAssetUrl } from '../services/staticDataService';

interface NewsHeadlinesTickerProps {
  items: GameNewsItem[];
  games: GameDefinition[];
  locale: PlatformLocale;
  onOpenGame: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
}

export const NewsHeadlinesTicker: React.FC<NewsHeadlinesTickerProps> = ({
  items,
  games,
  locale,
  onOpenGame,
}) => {
  const isRtl = isRtlLocale(locale);
  const t = getPlatformText(locale);
  const [isPaused, setIsPaused] = useState(false);
  const [mobileCursor, setMobileCursor] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const gameById = useMemo(
    () => Object.fromEntries(games.map((g) => [g.id, g])),
    [games],
  );

  const headlineItems = useMemo(() => items.slice(0, 12), [items]);
  const safeMobileCursor =
    headlineItems.length > 0 ? mobileCursor % headlineItems.length : 0;
  const mobileItem = headlineItems[safeMobileCursor] || null;
  const mobileGame = mobileItem ? gameById[mobileItem.gameId] : undefined;

  const activeItem =
    activeIndex !== null && headlineItems[activeIndex] ? headlineItems[activeIndex] : null;
  const activeGame = activeItem ? gameById[activeItem.gameId] : undefined;

  useEffect(() => {
    if (headlineItems.length <= 1 || isPaused || activeIndex !== null) return;
    const timer = window.setInterval(() => {
      setMobileCursor((prev) => (prev + 1) % headlineItems.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [headlineItems.length, isPaused, activeIndex]);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveIndex(null);
      } else if (e.key === 'ArrowRight' && headlineItems.length > 1) {
        setActiveIndex((prev) =>
          prev === null
            ? 0
            : isRtl
            ? (prev - 1 + headlineItems.length) % headlineItems.length
            : (prev + 1) % headlineItems.length,
        );
      } else if (e.key === 'ArrowLeft' && headlineItems.length > 1) {
        setActiveIndex((prev) =>
          prev === null
            ? 0
            : isRtl
            ? (prev + 1) % headlineItems.length
            : (prev - 1 + headlineItems.length) % headlineItems.length,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, headlineItems.length, isRtl]);

  if (headlineItems.length === 0) {
    return null;
  }

  const stepMobilePrev = () => {
    setMobileCursor((prev) => (prev - 1 + headlineItems.length) % headlineItems.length);
  };

  const stepMobileNext = () => {
    setMobileCursor((prev) => (prev + 1) % headlineItems.length);
  };

  const renderHeadlineStripItem = (item: GameNewsItem, idx: number, isClone: boolean) => {
    const game = gameById[item.gameId];
    const accent = game?.accentColor || '#fbbf24';
    const gameTitle = game ? (isRtl ? game.nameAr : game.shortName || game.name) : item.gameId;
    const rawHeadline = pickLocalizedText(item.title, locale);
    const headlineText = normalizeBriefHeadline(rawHeadline, 64);

    return (
      <div
        key={`${isClone ? 'clone' : 'orig'}-${item.id}`}
        className="inline-flex items-center shrink-0"
      >
        <button
          type="button"
          tabIndex={isClone ? -1 : 0}
          onClick={() => setActiveIndex(idx)}
          className="min-h-[38px] px-3 py-1 rounded-lg hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 inline-flex items-center gap-2 text-xs whitespace-nowrap transition-colors cursor-pointer group"
        >
          <span className="font-bold shrink-0" style={{ color: accent }}>
            {gameTitle}
          </span>
          <span className="text-slate-600 shrink-0" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-100 group-hover:text-amber-300 font-medium transition-colors">
            {headlineText}
          </span>
          {item.publishedAt && (
            <>
              <span className="text-slate-600 shrink-0" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                {formatNewsDate(item.publishedAt, locale)}
              </span>
            </>
          )}
        </button>
        <span className="text-slate-700 px-1.5 select-none shrink-0" aria-hidden="true">
          /
        </span>
      </div>
    );
  };

  const mobileGameTitle = mobileGame
    ? isRtl
      ? mobileGame.nameAr
      : mobileGame.shortName || mobileGame.name
    : mobileItem?.gameId || '';
  const mobileHeadlineText = mobileItem
    ? normalizeBriefHeadline(pickLocalizedText(mobileItem.title, locale), 60)
    : '';

  return (
    <>
      <section
        dir={isRtl ? 'rtl' : 'ltr'}
        aria-label={t.newsHeadlinesTitle}
        className="rounded-2xl bg-slate-900/85 border border-white/10 overflow-hidden"
      >
        {/* Mobile Layout: Clean Unclipped Single-Headline Reader with 44px Prev/Next Touch Controls */}
        {mobileItem && (
          <div className="md:hidden p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <Newspaper className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="text-[11px] font-bold text-amber-300 truncate">
                  {t.newsHeadlinesTitle}
                </span>
                <span className="text-slate-600 shrink-0" aria-hidden="true">
                  ·
                </span>
                <span
                  className="text-[11px] font-bold truncate"
                  style={{ color: mobileGame?.accentColor || '#fbbf24' }}
                >
                  {mobileGameTitle}
                </span>
              </div>

              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                {safeMobileCursor + 1} / {headlineItems.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              {headlineItems.length > 1 && (
                <button
                  type="button"
                  onClick={stepMobilePrev}
                  aria-label={isRtl ? 'الخبر السابق' : 'Previous headline'}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  {isRtl ? (
                    <ChevronRight className="w-4 h-4" />
                  ) : (
                    <ChevronLeft className="w-4 h-4" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveIndex(safeMobileCursor)}
                data-testid="mobile-headline-btn"
                className="min-w-0 flex-1 min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-950/60 hover:bg-slate-950 border border-white/10 text-start flex items-center overflow-hidden cursor-pointer transition-colors"
              >
                <span className="text-xs font-semibold text-slate-100 block w-full min-w-0 truncate">
                  {mobileHeadlineText}
                </span>
              </button>

              {headlineItems.length > 1 && (
                <button
                  type="button"
                  onClick={stepMobileNext}
                  aria-label={isRtl ? 'الخبر التالي' : 'Next headline'}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  {isRtl ? (
                    <ChevronLeft className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Desktop Layout: Smooth Horizontal Ticker with Normalized Brief Titles */}
        <div className="hidden md:flex px-3 py-1.5 items-center gap-2.5 overflow-hidden">
          <div className="flex items-center gap-2 pe-2.5 border-e border-white/10 shrink-0">
            <Newspaper className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-xs font-bold text-white whitespace-nowrap">
              {t.newsHeadlinesTitle}
            </span>
          </div>

          <div className="news-marquee-viewport flex-1 min-w-0 overflow-hidden relative">
            <div
              className="news-marquee-track items-center"
              data-rtl={isRtl ? 'true' : 'false'}
              data-paused={isPaused || activeIndex !== null ? 'true' : 'false'}
            >
              <div className="flex items-center shrink-0">
                {headlineItems.map((item, idx) => renderHeadlineStripItem(item, idx, false))}
              </div>
              <div className="flex items-center shrink-0" aria-hidden="true">
                {headlineItems.map((item, idx) => renderHeadlineStripItem(item, idx, true))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsPaused((prev) => !prev)}
            aria-label={isPaused ? t.newsResumeScroll : t.newsPauseScroll}
            title={isPaused ? t.newsResumeScroll : t.newsPauseScroll}
            className="min-w-[36px] min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
        </div>
      </section>

      {/* In-App Full News Modal (Zero External Redirects) */}
      {activeItem && (
        <div
          className="fixed inset-0 z-[1095] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="headline-modal-title"
          onClick={() => setActiveIndex(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="w-full max-w-lg rounded-2xl bg-[#0d1420] border border-white/15 shadow-2xl overflow-hidden"
          >
            {activeItem.imageUrl && !failedImages[activeItem.id] ? (
              <div className="aspect-video w-full bg-slate-950 border-b border-white/10 overflow-hidden relative">
                <img
                  src={resolveRelativeAssetUrl(activeItem.imageUrl)}
                  alt={pickLocalizedText(activeItem.title, locale)}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [activeItem.id]: true }))
                  }
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d1420] via-transparent to-transparent" />
              </div>
            ) : (
              <div className="h-20 w-full bg-gradient-to-br from-slate-900 via-[#0d1420] to-slate-950 border-b border-white/10 flex items-center px-5 gap-3">
                <Newspaper className="w-5 h-5 text-amber-300 shrink-0" />
                <span className="text-xs font-semibold text-slate-300 truncate">
                  {activeGame
                    ? isRtl
                      ? activeGame.nameAr
                      : activeGame.shortName || activeGame.name
                    : activeItem.gameId}
                </span>
              </div>
            )}

            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-400">
                    <span style={{ color: activeGame?.accentColor || '#fbbf24' }}>
                      {activeGame
                        ? isRtl
                          ? activeGame.nameAr
                          : activeGame.shortName || activeGame.name
                        : activeItem.gameId}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getNewsCategoryLabel(activeItem.category, locale)}</span>
                    {activeItem.publishedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatNewsDate(activeItem.publishedAt, locale)}
                        </span>
                      </>
                    )}
                    {activeItem.aiGenerated && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-sky-300">
                          <Sparkles className="w-3 h-3" />
                          <span>{t.newsAiTag}</span>
                        </span>
                      </>
                    )}
                  </div>
                  <h3
                    id="headline-modal-title"
                    className="text-base sm:text-lg font-bold text-white leading-snug"
                  >
                    {pickLocalizedText(activeItem.title, locale)}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveIndex(null)}
                  aria-label={t.dismissLabel}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
                {(() => {
                  const titleStr = pickLocalizedText(activeItem.title, locale).trim();
                  const summaryStr = pickLocalizedText(activeItem.summary, locale).trim();
                  if (summaryStr && summaryStr.toLowerCase() !== titleStr.toLowerCase()) {
                    return summaryStr;
                  }
                  return isRtl
                    ? `تفاصيل ${getNewsCategoryLabel(activeItem.category, locale)} ضمن ${activeGame ? activeGame.nameAr : activeItem.gameId} — يمكنك الانتقال مباشرة إلى الخريطة أو قسم الأسرار لاستعراض الموقع.`
                    : `${getNewsCategoryLabel(activeItem.category, locale)} dispatch for ${activeGame ? activeGame.shortName || activeGame.name : activeItem.gameId} — jump straight to the interactive map or secrets directory.`;
                })()}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {headlineItems.length > 1 ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIndex((prev) =>
                          prev === null
                            ? 0
                            : (prev - 1 + headlineItems.length) % headlineItems.length,
                        )
                      }
                      aria-label={isRtl ? 'الخبر السابق' : 'Previous headline'}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      {isRtl ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronLeft className="w-4 h-4" />
                      )}
                    </button>
                    <span className="text-xs font-mono tabular-nums text-slate-400 px-1.5">
                      {(activeIndex ?? 0) + 1} / {headlineItems.length}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIndex((prev) =>
                          prev === null ? 0 : (prev + 1) % headlineItems.length,
                        )
                      }
                      aria-label={isRtl ? 'الخبر التالي' : 'Next headline'}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      {isRtl ? (
                        <ChevronLeft className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                ) : (
                  <span />
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {activeGame?.mode !== 'tactical_fcs' && (
                    <button
                      type="button"
                      onClick={() => {
                        const gid = activeItem.gameId;
                        setActiveIndex(null);
                        onOpenGame(gid, 'secrets');
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{t.newsGoToSecrets}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const gid = activeItem.gameId;
                      setActiveIndex(null);
                      onOpenGame(gid, 'maps');
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.newsOpenMap}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
