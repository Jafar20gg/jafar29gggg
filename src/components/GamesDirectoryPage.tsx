import React, { useMemo, useState } from 'react';
import { Map, Search } from 'lucide-react';
import {
  formatShortPinsLabel,
  formatTotalLocationsBadge,
  type TranslationMessages,
} from '../i18n';
import type { GameEntry, GameGenre, LocaleCode } from '../types';
import { SafeImage } from './SafeImage';

interface GamesDirectoryPageProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  onSelectGame: (gameId: string) => void;
  onOpenGameMap: (gameId: string) => void;
}

const GENRES: Array<'all' | GameGenre> = [
  'all',
  'rpg',
  'strategy',
  'open_world',
  'shooter',
  'survival',
  'simulation',
];

export const GamesDirectoryPage: React.FC<GamesDirectoryPageProps> = ({
  t,
  locale,
  games,
  onSelectGame,
  onOpenGameMap,
}) => {
  const isAr = locale === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<'all' | GameGenre>('all');

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (selectedGenre !== 'all' && g.genre !== selectedGenre) return false;
      if (!q) return true;
      return (
        g.title.ar.toLowerCase().includes(q) ||
        g.title.en.toLowerCase().includes(q) ||
        g.subtitle.ar.toLowerCase().includes(q) ||
        g.subtitle.en.toLowerCase().includes(q)
      );
    });
  }, [games, searchQuery, selectedGenre]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-24 md:pb-12">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#D4AF37]/20 pb-6">
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F3EE]">
            {t.games.directoryTitle}
          </h1>
          <p className="text-sm text-[#9CA3AF] max-w-2xl">{t.games.directorySubtitle}</p>
        </div>

        {/* Search Input */}
        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.games.searchPlaceholder}
            className="w-full min-h-[44px] ps-10 pe-4 py-2 rounded-lg bg-[#11141B] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
      </div>

      {/* Interactive Genre Filter Tabs (gap >= 12px, min-h >= 44px) */}
      <div className="flex flex-wrap items-center gap-3">
        {GENRES.map((genre) => {
          const active = selectedGenre === genre;
          const label = genre === 'all' ? t.games.allGenres : t.games.genres[genre];
          return (
            <button
              key={genre}
              type="button"
              onClick={() => setSelectedGenre(genre)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 border ${
                active
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37] font-semibold'
                  : 'bg-[#11141B] text-[#F5F3EE]/85 border-[#D4AF37]/25 hover:border-[#D4AF37]/70'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Games Grid */}
      {filteredGames.length === 0 ? (
        <div className="p-12 rounded-xl border border-[#D4AF37]/20 bg-[#11141B] text-center text-sm text-[#9CA3AF]">
          {t.games.noMatches}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredGames.map((game, idx) => {
            const isFullWidthLastCard =
              filteredGames.length % 2 === 1 && idx === filteredGames.length - 1;
            return (
              <article
                key={game.id}
                data-testid={isFullWidthLastCard ? 'games-wide-featured-card' : undefined}
                className={`bg-[#11141B] border border-[#D4AF37]/25 hover:border-[#D4AF37] rounded-xl overflow-hidden transition-colors flex flex-col ${
                  isFullWidthLastCard ? 'md:col-span-2 md:flex-row' : ''
                }`}
              >
                <div
                  className={`relative aspect-[16/10] w-full overflow-hidden bg-[#0A0C10] ${
                    isFullWidthLastCard ? 'md:w-[46%] md:aspect-auto md:min-h-[260px] shrink-0' : ''
                  }`}
                >
                  <SafeImage
                    src={game.heroImage}
                    alt={isAr ? game.title.ar : game.title.en}
                    className="w-full h-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0C10]/60 via-transparent to-transparent"
                  />
                  <span className="absolute top-3 start-3 px-2.5 py-1 rounded-md bg-[#0A0C10]/90 border border-[#D4AF37]/45 text-[11px] font-semibold text-[#D4AF37] backdrop-blur-sm">
                    {game.communityPulse.totalLocations
                      ? formatTotalLocationsBadge(game.communityPulse.totalLocations, locale)
                      : formatShortPinsLabel(game.communityPulse.mappedPins, locale)}
                  </span>
                </div>
                <div
                  className={`p-5 flex-1 flex flex-col justify-between gap-4 ${
                    isFullWidthLastCard ? 'md:p-6' : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF] font-mono-telemetry">
                      <span className="text-[#D4AF37]">
                        {isAr ? game.genreLabel.ar : game.genreLabel.en}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr">v{game.communityPulse.latestPatch}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {game.communityPulse.totalLocations
                          ? `${t.games.highlightedPins} ${game.communityPulse.mappedPins} · ${formatTotalLocationsBadge(
                              game.communityPulse.totalLocations,
                              locale,
                            )}`
                          : formatShortPinsLabel(game.communityPulse.mappedPins, locale)}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-[#F5F3EE]">
                      {isAr ? game.title.ar : game.title.en}
                    </h2>
                    <p
                      className={`text-sm text-[#9CA3AF] ${
                        isFullWidthLastCard ? 'line-clamp-3' : 'line-clamp-2'
                      }`}
                    >
                      {isAr ? game.overview.ar : game.overview.en}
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
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-sm font-semibold hover:bg-[#e2be4b] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Map className="w-4 h-4" />
                      <span>{t.nav.map}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
