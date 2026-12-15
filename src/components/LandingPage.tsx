import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, Play, Search } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AdSlotItem,
  GameDefinition,
  GameGenreCategory,
  GameNewsItem,
  PlatformLocale,
} from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';
import { getThemeCssVariables, resolveGameTheme } from '../services/gameThemeService';
import { resolveRelativeAssetUrl } from '../services/staticDataService';
import { AdBannerBar } from './AdBannerBar';
import { NewsFeedSection } from './NewsFeedSection';
import {
  IconCommandSearch2039,
  IconCrosshairCoords2039,
  IconPortalGrid2039,
} from './ExclusiveIcons';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  GlobalAppConfig,
} from '../services/appConfigService';

interface LandingPageProps {
  lang: PlatformLocale;
  onSelectLang: (next: PlatformLocale) => void;
  games: GameDefinition[];
  newsItems: GameNewsItem[];
  lastGameName: string;
  lastMapName: string;
  lastAccentColor: string;
  savedCoords?: { x: number; z: number; zoom: number } | null;
  adSlots: AdSlotItem[];
  dismissedAdIds: string[];
  onDismissAd: (adId?: string) => void;
  onEnterHub: () => void;
  onResumeLastMap: () => void;
  onQuickJumpGame: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
  onOpenGlobalSearch?: () => void;
  onOpenAllNews?: () => void;
  onOpenAdmin?: () => void;
  user?: User | null;
  globalAppConfig?: GlobalAppConfig;
  hideAdminGate?: boolean;
}

const GAME_THUMB_BY_ID: Record<string, string> = {
  gta6: './assets/previews/vice_city.jpg',
  rdr2: './assets/items/item_frontier_mount.jpg',
  elden_ring: './assets/items/item_treasure_vault.jpg',
  cyberpunk2077: './assets/items/item_rare_vehicle.jpg',
  arma_reforger: './assets/previews/hero_maps.jpg',
  starfield: './assets/items/item_starship_gear.jpg',
};

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  games,
  newsItems,
  lastGameName,
  lastMapName,
  lastAccentColor,
  savedCoords = null,
  adSlots,
  dismissedAdIds,
  onDismissAd,
  onEnterHub,
  onResumeLastMap,
  onQuickJumpGame,
  onOpenGlobalSearch,
  onOpenAllNews,
  onOpenAdmin,
  globalAppConfig,
  hideAdminGate = false,
}) => {
  const cfg = globalAppConfig || DEFAULT_GLOBAL_APP_CONFIG;
  const isRtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const copy = getLuxuryPagesCopy(lang);
  const heroImgUrl = useMemo(() => resolveRelativeAssetUrl('./assets/previews/hero_maps.jpg'), []);
  const EnterArrow = isRtl ? ArrowLeft : ArrowRight;

  const [genreFilter, setGenreFilter] = useState<'all' | GameGenreCategory>('all');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [failedGameThumbs, setFailedGameThumbs] = useState<Record<string, boolean>>({});
  const [footerTapCount, setFooterTapCount] = useState(0);
  const [footerTapDeadline, setFooterTapDeadline] = useState(0);

  const handleFooterSecretTap = () => {
    if (!onOpenAdmin || hideAdminGate) return;
    const now = Date.now();
    const nextCount = now <= footerTapDeadline ? footerTapCount + 1 : 1;
    if (nextCount >= 7) {
      setFooterTapCount(0);
      setFooterTapDeadline(0);
      onOpenAdmin();
    } else {
      setFooterTapCount(nextCount);
      setFooterTapDeadline(now + 2500);
    }
  };

  const featuredPrimaryGame = games.find((g) => g.id === 'gta6') || games[0];
  const filteredCatalogGames = useMemo(
    () =>
      genreFilter === 'all'
        ? games
        : games.filter((g) => (g.genre || 'open_world') === genreFilter),
    [games, genreFilter],
  );

  const genreTabs: Array<{ id: 'all' | GameGenreCategory; label: string }> = [
    { id: 'all', label: t.genreAll },
    { id: 'open_world', label: t.genreOpenWorld },
    { id: 'action_rpg', label: t.genreActionRpg },
    { id: 'survival_classic', label: t.genreSurvivalClassic },
  ];

  return (
    <div
      className="flex-1 w-full bg-[#0B1018] spatial-grid-2039 text-slate-100 overflow-y-auto overflow-x-hidden flex flex-col"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-8 pb-28 md:pb-12">
        {/* Featured Game Hero Banner (Single Clean Focal Point) */}
        <section className="relative rounded-3xl overflow-hidden border border-white/12 bg-[#0F1724] shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-center space-y-4">
              <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
                <Compass className="w-4 h-4 shrink-0" />
                <span>{copy.homeFeaturedBadge} · {featuredPrimaryGame ? (isRtl ? featuredPrimaryGame.nameAr : featuredPrimaryGame.name) : t.heroEyebrow}</span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-extrabold text-white leading-[1.18] tracking-tight">
                {t.heroTitle}
              </h1>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                {t.heroSubtitle}
              </p>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    featuredPrimaryGame
                      ? onQuickJumpGame(featuredPrimaryGame.id, 'maps')
                      : onEnterHub()
                  }
                  className="min-h-[48px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/15 transition-colors cursor-pointer"
                >
                  <span>{copy.homeExploreNow}</span>
                  <EnterArrow className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={onResumeLastMap}
                  style={{
                    borderColor: `${lastAccentColor}55`,
                    backgroundColor: `${lastAccentColor}14`,
                  }}
                  className="min-h-[48px] px-4 rounded-xl border text-slate-100 hover:brightness-110 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 shrink-0" style={{ color: lastAccentColor }} />
                  <span className="truncate max-w-[230px]">
                    {`${t.resumeMapPrefix} ${lastGameName} · ${lastMapName}`}
                  </span>
                  {savedCoords && (
                    <span className="hidden sm:inline font-mono text-[11px] tabular-nums opacity-75" dir="ltr">
                      ({Math.round(savedCoords.x)}, {Math.round(savedCoords.z)})
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onEnterHub}
                  className="min-h-[48px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <IconPortalGrid2039 className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{t.mapHubBtn}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[200px] sm:min-h-[260px] bg-slate-950 border-t lg:border-t-0 lg:border-s border-white/10 overflow-hidden">
              {!heroImgFailed ? (
                <img
                  src={heroImgUrl}
                  alt={t.brandTitle}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#0F1724] via-[#0B1018] to-[#13221a] flex items-center justify-center p-6">
                  <IconCrosshairCoords2039 className="w-12 h-12 text-amber-300/70" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1018] via-[#0B1018]/25 to-transparent" />
              <div className="absolute bottom-3 inset-x-4 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-mono text-amber-300 tabular-nums">
                    {games.length} {t.gamesReadySuffix}
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                    {t.heroCaption}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Single Clean Unified Search Bar Trigger */}
        {cfg.topSearchBarEnabled && onOpenGlobalSearch && (
          <section aria-label={copy.navQuickSearch}>
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="w-full min-h-[50px] px-4 rounded-2xl bg-[#111827]/90 hover:bg-[#151f32] border border-white/12 hover:border-amber-400/45 flex items-center justify-between gap-3 text-start transition-colors cursor-pointer shadow-lg"
            >
              <span className="flex items-center gap-3 min-w-0">
                <Search className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-xs sm:text-sm text-slate-300 truncate">
                  {isRtl
                    ? 'ابحث في جميع الخرائط، الأسرار، المركبات النادرة، وإحداثيات الألعاب...'
                    : 'Search across all game maps, secrets, rare vehicles, and coordinates...'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <IconCommandSearch2039 className="w-4 h-4 text-slate-400 sm:hidden" />
                <kbd className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-mono text-amber-300">
                  ⌘K
                </kbd>
              </span>
            </button>
          </section>
        )}

        {/* 2-Column Mobile / 4-Column Desktop Compact Game Grid */}
        {cfg.sections.landingCatalog && games.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  {copy.homeGamesTitle}
                </h2>
                <p className="text-xs text-slate-400">{copy.homeGamesSubtitle}</p>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {genreTabs.map((tab) => {
                  const active = genreFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setGenreFilter(tab.id)}
                      className={`min-h-[34px] px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                          : 'bg-white/[0.04] text-slate-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {filteredCatalogGames.map((g) => {
                const gTheme = resolveGameTheme(g);
                const gVars = getThemeCssVariables(gTheme);
                const isArma = g.mode === 'tactical_fcs';
                const mapsCount = isArma ? 3 : g.maps?.length || 0;
                const thumbRaw =
                  GAME_THUMB_BY_ID[g.id] ||
                  (g.maps?.[0]?.imageUrl && !g.maps[0].imageUrl.endsWith('.svg')
                    ? g.maps[0].imageUrl
                    : './assets/items/item_secret_bunker.jpg');
                const thumbUrl = resolveRelativeAssetUrl(thumbRaw);
                const thumbFailed = Boolean(failedGameThumbs[g.id]);

                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onQuickJumpGame(g.id, 'maps')}
                    style={{
                      ...gVars,
                      borderColor: gTheme.border,
                    }}
                    className="group rounded-2xl bg-[#101826]/90 hover:bg-[#141f31] border border-white/10 overflow-hidden text-start transition-all cursor-pointer flex flex-col justify-between shadow-lg"
                  >
                    <div className="aspect-[16/9] w-full bg-slate-950 relative overflow-hidden border-b border-white/10">
                      {!thumbFailed ? (
                        <img
                          src={thumbUrl}
                          alt={isRtl ? g.nameAr : g.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedGameThumbs((prev) => ({ ...prev, [g.id]: true }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 to-[#0B1018]">
                          <Compass className="w-6 h-6" style={{ color: gTheme.accent }} />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B1018] via-transparent to-transparent" />
                      {isArma && (
                        <span className="absolute top-2 end-2 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-300">
                          FCS
                        </span>
                      )}
                    </div>

                    <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
                      <div className="flex items-start justify-between gap-1.5">
                        <span
                          className="text-xs sm:text-sm font-extrabold leading-snug line-clamp-2"
                          style={{ color: gTheme.accent }}
                        >
                          {isRtl ? g.nameAr : g.name}
                        </span>
                        <EnterArrow className="w-3.5 h-3.5 shrink-0 text-slate-400 group-hover:text-white mt-0.5" />
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums flex items-center justify-between gap-1 pt-1.5 border-t border-white/5">
                        <span className="truncate">
                          {isArma ? t.hubArmaMeta : `${mapsCount} ${t.hubExploreMapsUnit}`}
                        </span>
                        {g.releaseYear && <span className="shrink-0">{g.releaseYear}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Optional Ad Banner */}
        {cfg.sections.landingAds && (
          <AdBannerBar
            ads={adSlots}
            variant="landing"
            lang={lang}
            dismissedIds={dismissedAdIds}
            onDismiss={onDismissAd}
          />
        )}

        {/* Strictly Latest 3 News Cards with "View All" -> /news */}
        {cfg.sections.landingNews && (
          <NewsFeedSection
            items={newsItems}
            games={games}
            locale={lang}
            variant="landing"
            onOpenGame={onQuickJumpGame}
            onViewAllNews={onOpenAllNews}
          />
        )}
      </main>

      {/* Clean Visitor-Safe Footer (Preserves v2.7.0 7-tap owner trigger cleanly) */}
      <footer className="border-t border-white/10 bg-[#080c14] py-4 px-4 sm:px-6 pb-24 md:pb-5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>{t.footerIsolationNote}</span>
          <div className="flex items-center gap-4">
            <a
              href="./privacy.html"
              className="text-slate-400 hover:text-slate-200 transition-colors"
            >
              {copy.homePrivacy}
            </a>
            <a
              href="./terms.html"
              className="text-slate-400 hover:text-slate-200 transition-colors"
            >
              {copy.homeTerms}
            </a>
            <button
              type="button"
              onClick={handleFooterSecretTap}
              data-testid="footer-version-trigger"
              className="text-[11px] font-mono tabular-nums text-slate-600 hover:text-slate-400 select-none bg-transparent border-0 p-1 cursor-default"
            >
              v2.7.0
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
