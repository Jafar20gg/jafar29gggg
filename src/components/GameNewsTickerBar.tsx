import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Newspaper,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  GameDefinition,
  GameNewsItem as PlatformGameNewsItem,
  PlatformLocale,
} from '../types';
import { formatNewsDate, getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import {
  filterGameNews,
  GameNewsCategory,
  GameNewsItem,
  getFeedCategoryLabel,
  getStoredGameNews,
  MULTI_GAME_NEWS_EVENT,
  MultiGameHeadlineMap,
  platformNewsToFeedItems,
  sanitizeNewsHeadline,
} from '../services/multiGameNewsFeed';

interface GameNewsTickerBarProps {
  lang?: PlatformLocale | 'ru';
  newsItems?: PlatformGameNewsItem[];
  games?: GameDefinition[];
  onOpenGame?: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
  onRefreshNews?: () => void;
  isRefreshing?: boolean;
}

const CATEGORY_ORDER: Array<GameNewsCategory | 'all'> = [
  'all',
  'updates',
  'fixes',
  'events',
  'general',
];

function pickFromHeadlineMap(map: MultiGameHeadlineMap, lang: string): string {
  const raw =
    lang === 'ar'
      ? map.ar
      : lang === 'en'
        ? map.en
        : lang === 'fr'
          ? map.fr
          : lang === 'es'
            ? map.es
            : lang === 'tr'
              ? map.tr
              : lang === 'ru'
                ? map.ru
                : map.en;
  return sanitizeNewsHeadline(raw || map.ar || map.en || '');
}

function pickFeedHeadline(item: GameNewsItem, lang: string): string {
  return pickFromHeadlineMap(item.headline, lang);
}

function pickFeedSummary(item: GameNewsItem, lang: string): string {
  if (!item.summary) return pickFeedHeadline(item, lang);
  return pickFromHeadlineMap(item.summary, lang) || pickFeedHeadline(item, lang);
}

export const GameNewsTickerBar: React.FC<GameNewsTickerBarProps> = ({
  lang = 'ar',
  newsItems,
  games = [],
  onOpenGame,
  onRefreshNews,
  isRefreshing = false,
}) => {
  const isRtl = lang === 'ar' || isRtlLocale((lang === 'ru' ? 'en' : lang) as PlatformLocale);
  const safeLocale = (lang === 'ru' ? 'en' : lang) as PlatformLocale;
  const t = getPlatformText(safeLocale);

  const [storedTick, setStoredTick] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<GameNewsCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [activeItem, setActiveItem] = useState<GameNewsItem | null>(null);

  useEffect(() => {
    const onUpdated = () => setStoredTick((n) => n + 1);
    window.addEventListener(MULTI_GAME_NEWS_EVENT, onUpdated);
    return () => window.removeEventListener(MULTI_GAME_NEWS_EVENT, onUpdated);
  }, []);

  const combinedNews = useMemo(() => {
    const stored = getStoredGameNews();
    if (!newsItems || newsItems.length === 0) {
      return stored;
    }
    const bridged = platformNewsToFeedItems(newsItems, games, safeLocale);
    const seenIds = new Set<string>();
    const seenTexts = new Set<string>();
    const out: GameNewsItem[] = [];

    for (const item of [...bridged, ...stored]) {
      const keyEn = item.headline.en.toLowerCase();
      const keyAr = item.headline.ar.toLowerCase();
      if (seenIds.has(item.id) || (keyEn && seenTexts.has(keyEn)) || (keyAr && seenTexts.has(keyAr))) {
        continue;
      }
      seenIds.add(item.id);
      if (keyEn) seenTexts.add(keyEn);
      if (keyAr) seenTexts.add(keyAr);
      out.push(item);
    }

    return out.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }, [newsItems, games, safeLocale, storedTick]);

  const filteredNews = useMemo(
    () => filterGameNews(combinedNews, selectedCategory, searchQuery),
    [combinedNews, selectedCategory, searchQuery],
  );

  const safeCursor = filteredNews.length > 0 ? cursor % filteredNews.length : 0;
  const currentItem = filteredNews[safeCursor] || null;

  useEffect(() => {
    setCursor(0);
  }, [selectedCategory, searchQuery]);

  useEffect(() => {
    if (filteredNews.length <= 1 || isPaused || activeItem) return;
    const timer = window.setInterval(() => {
      setCursor((prev) => (prev + 1) % filteredNews.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [filteredNews.length, isPaused, activeItem]);

  useEffect(() => {
    if (!activeItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem]);

  const gameById = useMemo(
    () => Object.fromEntries(games.map((g) => [g.id, g])),
    [games],
  );

  const activeGame = activeItem?.gameId ? gameById[activeItem.gameId] : undefined;
  const canJumpToActiveMap = Boolean(
    onOpenGame &&
      activeItem?.gameId &&
      activeItem.gameId !== 'general' &&
      activeItem.gameId !== 'arma_reforger' &&
      activeGame,
  );

  const stepPrev = () => {
    if (filteredNews.length <= 1) return;
    setCursor((prev) => (prev - 1 + filteredNews.length) % filteredNews.length);
  };

  const stepNext = () => {
    if (filteredNews.length <= 1) return;
    setCursor((prev) => (prev + 1) % filteredNews.length);
  };

  return (
    <>
      <section
        dir={isRtl ? 'rtl' : 'ltr'}
        aria-label={t.newsHeadlinesTitle}
        data-testid="multi-game-news-ticker"
        className="w-full max-w-full rounded-2xl bg-slate-900/85 border border-white/10 p-3 sm:p-3.5 space-y-2.5 overflow-hidden"
      >
        {/* Row 1: Category Filter Tabs + Search Input + Optional Refresh */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center flex-wrap sm:flex-nowrap gap-1.5 overflow-x-auto pb-0.5 no-scrollbar min-w-0 max-w-full">
            <span className="inline-flex items-center gap-1.5 pe-2 border-e border-white/10 text-xs font-bold text-amber-300 shrink-0 whitespace-nowrap">
              <Newspaper className="w-3.5 h-3.5 shrink-0" />
              <span>{t.newsHeadlinesTitle}</span>
            </span>

            {CATEGORY_ORDER.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-950/60 text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {getFeedCategoryLabel(cat, lang)}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="relative flex-1 lg:w-52 min-w-0">
              <Search
                className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                  isRtl ? 'right-2.5' : 'left-2.5'
                }`}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث باسم اللعبة أو الخبر...' : 'Search game or headline...'}
                aria-label={lang === 'ar' ? 'تصفية الأخبار' : 'Filter news'}
                className={`w-full min-h-[36px] rounded-lg bg-slate-950/80 border border-white/10 focus:border-amber-400/60 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500 ${
                  isRtl ? 'pr-8 pl-2.5' : 'pl-8 pr-2.5'
                }`}
              />
            </label>

            {onRefreshNews && (
              <button
                type="button"
                onClick={onRefreshNews}
                disabled={isRefreshing}
                aria-label={lang === 'ar' ? 'تحديث الأخبار' : 'Refresh news'}
                className="min-h-[36px] px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {lang === 'ar' ? 'تحديث' : 'Refresh'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Clean 1-Line Ticker Reader with Prev/Next & Pause Controls */}
        {currentItem ? (
          <div className="flex items-center gap-1.5 min-w-0">
            {filteredNews.length > 1 && (
              <button
                type="button"
                onClick={stepPrev}
                aria-label={isRtl ? 'الخبر السابق' : 'Previous headline'}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveItem(currentItem)}
              data-testid="multi-game-ticker-headline-btn"
              className="min-w-0 flex-1 min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-950/70 hover:bg-slate-950 border border-white/10 text-start flex items-center gap-2 overflow-hidden cursor-pointer transition-colors group"
            >
              <span className="text-xs font-bold text-amber-300 shrink-0 whitespace-nowrap">
                {currentItem.gameName}
              </span>
              <span className="text-slate-600 shrink-0" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] font-semibold text-sky-300 shrink-0 hidden sm:inline whitespace-nowrap">
                {getFeedCategoryLabel(currentItem.category, lang)}
              </span>
              <span className="text-slate-600 shrink-0 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs sm:text-[13px] font-medium text-slate-100 group-hover:text-amber-200 min-w-0 flex-1 truncate">
                {pickFeedHeadline(currentItem, lang)}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0 hidden md:inline">
                {safeCursor + 1}/{filteredNews.length}
              </span>
            </button>

            {filteredNews.length > 1 && (
              <button
                type="button"
                onClick={stepNext}
                aria-label={isRtl ? 'الخبر التالي' : 'Next headline'}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            )}

            {filteredNews.length > 1 && (
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                aria-label={isPaused ? t.newsResumeScroll : t.newsPauseScroll}
                title={isPaused ? t.newsResumeScroll : t.newsPauseScroll}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        ) : (
          <div className="min-h-[44px] px-3 rounded-xl bg-slate-950/60 border border-white/10 flex items-center justify-center text-xs text-slate-400">
            {t.newsEmpty}
          </div>
        )}
      </section>

      {/* Strictly In-Site Quick Brief Modal (Zero Outbound Links / Zero google.com/url) */}
      {activeItem && (
        <div
          className="fixed inset-0 z-[1095] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="multi-game-news-modal-title"
          onClick={() => setActiveItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="w-full max-w-lg rounded-2xl bg-[#0d1420] border border-white/15 shadow-2xl overflow-hidden p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-400">
                  <span className="text-amber-300 font-bold">{activeItem.gameName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-sky-300">{getFeedCategoryLabel(activeItem.category, lang)}</span>
                  {activeItem.updatedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatNewsDate(activeItem.updatedAt, safeLocale)}
                      </span>
                    </>
                  )}
                  {activeItem.aiGenerated && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <Sparkles className="w-3 h-3" />
                        <span>{t.newsAiTag}</span>
                      </span>
                    </>
                  )}
                </div>

                <h3
                  id="multi-game-news-modal-title"
                  className="text-base sm:text-lg font-bold text-white leading-snug"
                >
                  {pickFeedHeadline(activeItem, lang)}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setActiveItem(null)}
                aria-label={t.dismissLabel}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
              {pickFeedSummary(activeItem, lang)}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {canJumpToActiveMap && activeItem.gameId && onOpenGame && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const gid = activeItem.gameId!;
                      setActiveItem(null);
                      onOpenGame(gid, 'secrets');
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{t.newsGoToSecrets}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const gid = activeItem.gameId!;
                      setActiveItem(null);
                      onOpenGame(gid, 'maps');
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.newsOpenMap}</span>
                  </button>
                </>
              )}

              {!canJumpToActiveMap && (
                <button
                  type="button"
                  onClick={() => setActiveItem(null)}
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 text-xs font-bold cursor-pointer"
                >
                  {t.dismissLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
