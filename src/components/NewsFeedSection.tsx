import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  MapPin,
  Newspaper,
  Sparkles,
  X,
} from 'lucide-react';
import { GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import {
  formatNewsDate,
  getNewsCategoryLabel,
  getPlatformText,
  isRtlLocale,
  pickLocalizedText,
} from '../i18n/platformI18n';
import { resolveRelativeAssetUrl } from '../services/staticDataService';
import {
  GameNewsCategory,
  getFeedCategoryLabel,
  mapPlatformNewsCategoryToFeed,
  sanitizeNewsHeadline,
} from '../services/multiGameNewsFeed';

interface NewsFeedSectionProps {
  items: GameNewsItem[];
  games: GameDefinition[];
  locale: PlatformLocale;
  variant?: 'landing' | 'hub';
  fixedGameId?: string;
  onOpenGame: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
}

export const NewsFeedSection: React.FC<NewsFeedSectionProps> = ({
  items,
  games,
  locale,
  variant = 'landing',
  fixedGameId,
  onOpenGame,
}) => {
  const isRtl = isRtlLocale(locale);
  const t = getPlatformText(locale);
  const JumpArrow = isRtl ? ArrowLeft : ArrowRight;

  const [gameFilter, setGameFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<GameNewsCategory | 'all'>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeBriefItem, setActiveBriefItem] = useState<GameNewsItem | null>(null);

  const gameById = useMemo(
    () => Object.fromEntries(games.map((g) => [g.id, g])),
    [games],
  );

  const visibleItems = useMemo(() => {
    const effectiveFilter = fixedGameId || gameFilter;
    const filtered = items.filter((n) => {
      if (effectiveFilter !== 'all' && n.gameId !== effectiveFilter) return false;
      if (categoryFilter !== 'all') {
        const feedCat = mapPlatformNewsCategoryToFeed(
          n.category,
          `${n.title?.en || ''} ${n.title?.ar || ''} ${n.summary?.en || ''}`,
          n.feedCategory,
        );
        if (feedCat !== categoryFilter) return false;
      }
      return true;
    });
    return variant === 'hub' ? filtered.slice(0, 4) : filtered.slice(0, 6);
  }, [items, gameFilter, categoryFilter, fixedGameId, variant]);

  const filterGames = useMemo(() => {
    const presentIds = new Set(items.map((i) => i.gameId));
    return games.filter((g) => presentIds.has(g.id));
  }, [games, items]);

  if (items.length === 0) {
    return null;
  }

  const activeBriefGame = activeBriefItem ? gameById[activeBriefItem.gameId] : undefined;

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className={
        variant === 'hub'
          ? 'w-full max-w-full overflow-x-hidden space-y-3 pt-2 border-t border-white/10'
          : 'w-full max-w-full overflow-x-hidden space-y-4'
      }
    >
      {/* Header & Game Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
            <Newspaper className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              {variant === 'hub' ? t.hubNewsTitle : t.newsSectionTitle}
            </h2>
            {variant === 'landing' && (
              <p className="text-xs text-slate-400 truncate">{t.newsSectionSubtitle}</p>
            )}
          </div>
        </div>

        {!fixedGameId && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 max-w-full">
            <div className="flex items-center flex-wrap sm:flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar min-w-0">
              {(['all', 'updates', 'fixes', 'events', 'general'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    categoryFilter === cat
                      ? 'bg-sky-400 text-slate-950 border-sky-300'
                      : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {getFeedCategoryLabel(cat, locale)}
                </button>
              ))}
            </div>

            <div className="flex items-center flex-wrap sm:flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar min-w-0">
              <button
                type="button"
                onClick={() => setGameFilter('all')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  gameFilter === 'all'
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25'
                }`}
              >
                {t.newsAllGames}
              </button>
              {filterGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGameFilter(g.id)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    gameFilter === g.id
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {isRtl ? g.nameAr : g.shortName || g.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Headline-Only News Grid (In-Site Quick Brief, Zero External Redirects) */}
      {visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/50 border border-white/10 p-4 text-xs text-slate-400 text-center">
          {t.newsEmpty}
        </div>
      ) : (
        <div
          className={
            variant === 'hub'
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
              : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
          }
        >
          {visibleItems.map((item) => {
            const game = gameById[item.gameId];
            const accent = game?.accentColor || '#fbbf24';
            const gameTitle = game
              ? isRtl
                ? game.nameAr
                : game.shortName || game.name
              : item.gameId === 'general'
                ? isRtl
                  ? 'أخبار عامة'
                  : 'Gaming News'
                : item.gameId;
            const titleText = sanitizeNewsHeadline(pickLocalizedText(item.title, locale));
            const catLabel = item.feedCategory
              ? getFeedCategoryLabel(item.feedCategory, locale)
              : getNewsCategoryLabel(item.category, locale);
            const dateLabel = formatNewsDate(item.publishedAt, locale);
            const resolvedThumb =
              item.imageUrl && !failedImages[item.id]
                ? resolveRelativeAssetUrl(item.imageUrl)
                : '';

            return (
              <article
                key={item.id}
                className="rounded-2xl bg-slate-900/65 border border-white/10 hover:border-white/25 transition-colors flex flex-col justify-between overflow-hidden"
              >
                {resolvedThumb && variant === 'landing' && (
                  <button
                    type="button"
                    onClick={() => setActiveBriefItem(item)}
                    className="h-32 w-full bg-slate-950 overflow-hidden border-b border-white/10 block cursor-pointer"
                  >
                    <img
                      src={resolvedThumb}
                      alt={titleText}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                )}

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <span className="font-bold" style={{ color: accent }}>
                        {gameTitle}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-300">{catLabel}</span>
                      {dateLabel && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">{dateLabel}</span>
                        </>
                      )}
                      {item.aiGenerated && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-sky-300">
                            <Sparkles className="w-3 h-3" />
                            <span>{t.newsAiTag}</span>
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveBriefItem(item)}
                      className="text-start w-full cursor-pointer group"
                    >
                      <h3 className="text-sm font-bold text-white group-hover:text-amber-300 transition-colors leading-snug line-clamp-2">
                        {titleText}
                      </h3>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenGame(item.gameId, 'maps')}
                      className="text-xs font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>{t.newsOpenMap}</span>
                      <JumpArrow className="w-3.5 h-3.5 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveBriefItem(item)}
                      className="text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <span>{t.newsReadBrief}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Strictly In-Site Quick Brief Modal (Zero Outbound Links) */}
      {activeBriefItem && (
        <div
          className="fixed inset-0 z-[1090] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveBriefItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="w-full max-w-lg rounded-2xl bg-[#0d1420] border border-white/15 shadow-2xl overflow-hidden"
          >
            {activeBriefItem.imageUrl && !failedImages[activeBriefItem.id] && (
              <div className="aspect-video w-full bg-slate-950 border-b border-white/10 overflow-hidden">
                <img
                  src={resolveRelativeAssetUrl(activeBriefItem.imageUrl)}
                  alt={pickLocalizedText(activeBriefItem.title, locale)}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-400">
                    <span style={{ color: activeBriefGame?.accentColor || '#fbbf24' }}>
                      {activeBriefGame
                        ? isRtl
                          ? activeBriefGame.nameAr
                          : activeBriefGame.shortName || activeBriefGame.name
                        : activeBriefItem.gameId}
                    </span>
                    <span>·</span>
                    <span>{getNewsCategoryLabel(activeBriefItem.category, locale)}</span>
                    {activeBriefItem.publishedAt && (
                      <>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {formatNewsDate(activeBriefItem.publishedAt, locale)}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                    {sanitizeNewsHeadline(pickLocalizedText(activeBriefItem.title, locale))}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveBriefItem(null)}
                  aria-label={t.dismissLabel}
                  className="min-w-[36px] min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {(() => {
                const rawTitle = sanitizeNewsHeadline(pickLocalizedText(activeBriefItem.title, locale)).trim();
                const rawSummary = sanitizeNewsHeadline(pickLocalizedText(activeBriefItem.summary, locale)).trim();
                const distinctSummary =
                  rawSummary && rawSummary.toLowerCase() !== rawTitle.toLowerCase()
                    ? rawSummary
                    : isRtl
                      ? `متابعة ميدانية عبر ${activeBriefGame?.nameAr || activeBriefItem.gameId} (${getNewsCategoryLabel(activeBriefItem.category, locale)}) — افتح الخريطة التفاعلية أو قسم الأسرار لاستعراض الإحداثيات والتفاصيل.`
                      : `Atlas field brief for ${activeBriefGame?.shortName || activeBriefGame?.name || activeBriefItem.gameId} (${getNewsCategoryLabel(activeBriefItem.category, locale)}) — open the interactive map or secrets tab to inspect exact coordinates.`;
                return (
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed rounded-xl bg-slate-950/70 border border-white/10 p-3">
                    {distinctSummary}
                  </p>
                );
              })()}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {activeBriefGame?.mode !== 'tactical_fcs' && (
                  <button
                    type="button"
                    onClick={() => {
                      const gid = activeBriefItem.gameId;
                      setActiveBriefItem(null);
                      onOpenGame(gid, 'secrets');
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{t.newsGoToSecrets}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const gid = activeBriefItem.gameId;
                    setActiveBriefItem(null);
                    onOpenGame(gid, 'maps');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.newsOpenMap}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
