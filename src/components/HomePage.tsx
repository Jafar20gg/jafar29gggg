import React from 'react';
import { ArrowLeft, ArrowRight, Compass, Gamepad2, Map, Newspaper } from 'lucide-react';
import { ASSET_IMAGES } from '../data/starterData';
import { formatSecretPinsLabel, type TranslationMessages } from '../i18n';
import type { GameEntry, LocaleCode, NewsArticle, ViewRoute } from '../types';
import { SafeImage } from './SafeImage';

interface HomePageProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  articles: NewsArticle[];
  onNavigate: (route: ViewRoute) => void;
  onSelectGame: (gameId: string) => void;
  onOpenGameMap: (gameId: string) => void;
  onOpenArticle: (articleId: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  t,
  locale,
  games,
  articles,
  onNavigate,
  onSelectGame,
  onOpenGameMap,
  onOpenArticle,
}) => {
  const isAr = locale === 'ar';
  const featuredGames = games.filter((g) => g.featured).slice(0, 4);
  const displayFeatured = featuredGames.length > 0 ? featuredGames : games.slice(0, 4);
  const publishedNews = articles.filter((a) => a.status === 'published').slice(0, 3);
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const formatGameLocationsSummary = (game: GameEntry): string => {
    if (game.communityPulse.totalLocations) {
      return isAr
        ? `${t.games.highlightedPins}: ${game.communityPulse.mappedPins} · ${t.games.totalLocations}: ${game.communityPulse.totalLocations.toLocaleString('en-US')}+`
        : `${t.games.highlightedPins}: ${game.communityPulse.mappedPins} · ${t.games.totalLocations}: ${game.communityPulse.totalLocations.toLocaleString('en-US')}+`;
    }
    return formatSecretPinsLabel(game.communityPulse.mappedPins, locale);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-12 pb-16 md:pb-12">
      {/* Screen 01 Hero Banner (Desktop) & Screen 09 Welcome/Featured Card (Mobile) */}
      <section className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#11141B]">
        <div className="relative h-[340px] sm:h-[440px] lg:h-[500px] w-full">
          <SafeImage
            src={ASSET_IMAGES.heroCitadel}
            alt={t.home.heroTitle}
            className="w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0A0C10] via-[#0A0C10]/65 to-[#0A0C10]/20"
          />

          <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 lg:p-12 max-w-3xl space-y-4">
            <p className="text-xs sm:text-sm font-medium text-[#D4AF37] tracking-wide">
              {t.home.heroEyebrow}
            </p>
            <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold text-[#F5F3EE] leading-tight text-balance">
              {t.home.heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-[#F5F3EE]/80 leading-relaxed max-w-2xl">
              {t.home.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('games')}
                className="min-h-[46px] px-6 py-2.5 rounded-lg bg-[#D4AF37] text-[#0A0C10] font-semibold text-sm hover:bg-[#e2be4b] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Gamepad2 className="w-4 h-4" />
                <span>{t.home.exploreGames}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenGameMap(displayFeatured[0]?.id || 'gta6_leonida')}
                className="min-h-[46px] px-6 py-2.5 rounded-lg border border-[#D4AF37]/60 bg-[#0A0C10]/70 text-[#F5F3EE] font-semibold text-sm hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Map className="w-4 h-4 text-[#D4AF37]" />
                <span>{t.home.openMap}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Titles — Balanced 2-Column Desktop Grid (eliminates trailing gap) */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F3EE]">
              {t.home.featuredTitle}
            </h2>
            <p className="text-sm text-[#9CA3AF]">{t.home.featuredSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('games')}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#D4AF37] hover:text-[#F5F3EE] transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <span>{t.home.exploreGames}</span>
            <ArrowIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {displayFeatured.map((game) => (
            <article
              key={game.id}
              className="group bg-[#11141B] border border-[#D4AF37]/25 hover:border-[#D4AF37] rounded-xl overflow-hidden transition-colors flex flex-col"
            >
              <div className="aspect-[16/10] w-full overflow-hidden bg-[#0A0C10]">
                <SafeImage
                  src={game.heroImage}
                  alt={isAr ? game.title.ar : game.title.en}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF] font-mono-telemetry">
                    <span className="text-[#D4AF37]">
                      {isAr ? game.genreLabel.ar : game.genreLabel.en}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatGameLocationsSummary(game)}</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                    {isAr ? game.title.ar : game.title.en}
                  </h3>
                  <p className="text-sm text-[#9CA3AF] line-clamp-2 leading-relaxed">
                    {isAr ? game.subtitle.ar : game.subtitle.en}
                  </p>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectGame(game.id)}
                    className="flex-1 min-h-[44px] px-4 py-2 rounded-lg bg-[#151922] border border-[#D4AF37]/40 text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors whitespace-nowrap"
                  >
                    {t.home.viewDetails}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenGameMap(game.id)}
                    aria-label={t.games.openTacticalMap}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-[#D4AF37] text-[#0A0C10] hover:bg-[#e2be4b] transition-colors flex items-center justify-center shrink-0"
                  >
                    <Compass className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Editorial Hub Section: Latest Owner News + Balanced Full-Height Quick Links */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:items-stretch">
        <div className="lg:col-span-2 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
            <h2 className="font-display text-xl font-bold text-[#F5F3EE]">
              {t.home.latestNewsTitle}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="min-h-[44px] px-3 text-sm text-[#D4AF37] hover:text-[#F5F3EE] transition-colors flex items-center gap-1.5"
            >
              <span>{t.nav.news}</span>
              <ArrowIcon className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3 flex-1 flex flex-col justify-between">
            {publishedNews.map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => onOpenArticle(art.id)}
                className="w-full text-start p-4 rounded-xl bg-[#11141B] border border-[#D4AF37]/20 hover:border-[#D4AF37] transition-colors flex items-center gap-4"
              >
                <div className="w-24 h-18 rounded-lg overflow-hidden shrink-0 bg-[#0A0C10]">
                  <SafeImage
                    src={art.coverImage}
                    alt={isAr ? art.title.ar : art.title.en}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
                    <span className="text-[#D4AF37]">{t.news.categories[art.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-telemetry" dir="ltr">
                      {art.publishedAt}
                    </span>
                  </div>
                  <h3 className="font-semibold text-sm sm:text-base text-[#F5F3EE] line-clamp-1">
                    {isAr ? art.title.ar : art.title.en}
                  </h3>
                  <p className="text-xs text-[#9CA3AF] line-clamp-1">
                    {isAr ? art.excerpt.ar : art.excerpt.en}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Quick Links Panel — Stretched to match Latest News height */}
        <aside className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 flex flex-col justify-between h-full gap-5">
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-[#F5F3EE] border-b border-[#D4AF37]/20 pb-3">
              {t.home.quickLinks}
            </h2>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#151922] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-sm font-medium text-[#F5F3EE] flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Map className="w-4 h-4 text-[#D4AF37]" />
                  {t.nav.map}
                </span>
                <ArrowIcon className="w-4 h-4 text-[#9CA3AF]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('games')}
                className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#151922] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-sm font-medium text-[#F5F3EE] flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Gamepad2 className="w-4 h-4 text-[#D4AF37]" />
                  {t.games.directoryTitle}
                </span>
                <ArrowIcon className="w-4 h-4 text-[#9CA3AF]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('news')}
                className="min-h-[46px] px-4 py-2.5 rounded-lg bg-[#151922] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-sm font-medium text-[#F5F3EE] flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Newspaper className="w-4 h-4 text-[#D4AF37]" />
                  {t.news.title}
                </span>
                <ArrowIcon className="w-4 h-4 text-[#9CA3AF]" />
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-[#D4AF37]/20 grid grid-cols-2 gap-3 text-center">
            <button
              type="button"
              onClick={() => onOpenGameMap('arma_reforger')}
              className="p-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/25 hover:border-[#D4AF37] transition-colors space-y-0.5"
            >
              <div className="text-xs font-bold text-[#D4AF37]">Arma Reforger</div>
              <div className="text-[11px] text-[#9CA3AF]">
                {isAr ? 'حاسبة الهاون' : 'Mortar Solver'}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onOpenGameMap('gta6_leonida')}
              className="p-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/25 hover:border-[#D4AF37] transition-colors space-y-0.5"
            >
              <div className="text-xs font-bold text-[#D4AF37]">GTA 6</div>
              <div className="text-[11px] text-[#9CA3AF]" dir="ltr">
                9,640+ {isAr ? 'نقطة' : 'Points'}
              </div>
            </button>
          </div>
        </aside>
      </section>
    </div>
  );
};
