import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { GameEntry, LocaleCode, NewsArticle, NewsCategory } from '../types';
import { SafeImage } from './SafeImage';

interface NewsPageProps {
  t: TranslationMessages;
  locale: LocaleCode;
  articles: NewsArticle[];
  games: GameEntry[];
  filterGameId: string | null;
  onClearGameFilter: () => void;
  onOpenArticle: (articleId: string) => void;
}

const CATEGORIES: Array<'All' | NewsCategory> = [
  'All',
  'Patch Notes',
  'Events',
  'Developer Logs',
  'Community',
  'Esports',
  'Announcements',
];

export const NewsPage: React.FC<NewsPageProps> = ({
  t,
  locale,
  articles,
  games,
  filterGameId,
  onClearGameFilter,
  onOpenArticle,
}) => {
  const isAr = locale === 'ar';
  const [selectedCategory, setSelectedCategory] = useState<'All' | NewsCategory>('All');
  const [visibleCount, setVisibleCount] = useState(6);
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const publishedArticles = useMemo(
    () =>
      articles
        .filter((a) => a.status === 'published')
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
    [articles],
  );

  const filtered = useMemo(() => {
    return publishedArticles.filter((a) => {
      if (filterGameId && a.gameId !== filterGameId) return false;
      if (selectedCategory !== 'All' && a.category !== selectedCategory) return false;
      return true;
    });
  }, [publishedArticles, filterGameId, selectedCategory]);

  const featuredStory = filtered.find((a) => a.featured) || filtered[0] || null;
  const remaining = filtered.filter((a) => a.id !== featuredStory?.id).slice(0, visibleCount);

  const getGameName = (gameId: string) => {
    const found = games.find((g) => g.id === gameId);
    if (!found) return gameId;
    return isAr ? found.title.ar : found.title.en;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-24 md:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/20 pb-6">
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F3EE]">
            {t.news.title}
          </h1>
          <p className="text-sm text-[#9CA3AF] max-w-2xl">{t.news.subtitle}</p>
        </div>

        {filterGameId && (
          <button
            type="button"
            onClick={onClearGameFilter}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#151922] border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] transition-colors"
          >
            {getGameName(filterGameId)} ×
          </button>
        )}
      </div>

      {/* Category Filter Tabs (min-h-[44px], gap-3) */}
      <div className="flex flex-wrap items-center gap-3">
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 border ${
                active
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37] font-semibold'
                  : 'bg-[#11141B] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]/70'
              }`}
            >
              {t.news.categories[cat]}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl border border-[#D4AF37]/20 bg-[#11141B] text-center text-sm text-[#9CA3AF]">
          {t.news.emptyCategory}
        </div>
      ) : (
        <>
          {/* Featured Story Split Banner */}
          {featuredStory && (
            <article className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#11141B] items-stretch">
              <div className="lg:col-span-7 min-h-[260px] bg-[#0A0C10]">
                <SafeImage
                  src={featuredStory.coverImage}
                  alt={isAr ? featuredStory.title.ar : featuredStory.title.en}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono-telemetry">
                    <span className="text-[#D4AF37] font-semibold">{t.news.featuredLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.news.categories[featuredStory.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredStory.publishedAt}</span>
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F3EE] leading-snug text-balance">
                    {isAr
                      ? featuredStory.title.ar || featuredStory.title.en
                      : featuredStory.title.en || featuredStory.title.ar}
                  </h2>
                  <p className="text-sm text-[#9CA3AF] leading-relaxed line-clamp-3">
                    {isAr
                      ? featuredStory.excerpt.ar || featuredStory.excerpt.en
                      : featuredStory.excerpt.en || featuredStory.excerpt.ar}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenArticle(featuredStory.id)}
                  className="min-h-[46px] px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#0A0C10] font-semibold text-sm hover:bg-[#e2be4b] transition-colors flex items-center justify-center gap-2 w-full sm:w-fit"
                >
                  <span>{t.home.readMore}</span>
                  <ArrowIcon className="w-4 h-4" />
                </button>
              </div>
            </article>
          )}

          {/* 3-Column Editorial Article Grid */}
          {remaining.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {remaining.map((art) => (
                <article
                  key={art.id}
                  className="bg-[#11141B] border border-[#D4AF37]/25 hover:border-[#D4AF37] rounded-xl overflow-hidden transition-colors flex flex-col"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-[#0A0C10]">
                    <SafeImage
                      src={art.coverImage}
                      alt={isAr ? art.title.ar : art.title.en}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono-telemetry">
                        <span className="text-[#D4AF37]">{t.news.categories[art.category]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{art.publishedAt}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {art.readTimeMin} {t.news.minRead}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#F5F3EE] line-clamp-2">
                        {isAr ? art.title.ar || art.title.en : art.title.en || art.title.ar}
                      </h3>
                      <p className="text-sm text-[#9CA3AF] line-clamp-2">
                        {isAr ? art.excerpt.ar || art.excerpt.en : art.excerpt.en || art.excerpt.ar}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenArticle(art.id)}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#151922] border border-[#D4AF37]/35 text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors flex items-center justify-center gap-2"
                    >
                      <span>{t.home.readMore}</span>
                      <ArrowIcon className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {filtered.length - 1 > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 6)}
                className="min-h-[46px] px-6 py-2.5 rounded-lg border border-[#D4AF37]/50 bg-[#11141B] text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
              >
                {t.news.showMore}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
