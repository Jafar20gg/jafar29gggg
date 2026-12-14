import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Play } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AdSlotItem,
  GameDefinition,
  GameGenreCategory,
  GameNewsItem,
  PlatformLocale,
} from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import { getThemeCssVariables, resolveGameTheme } from '../services/gameThemeService';
import { resolveRelativeAssetUrl } from '../services/staticDataService';
import { AdBannerBar } from './AdBannerBar';
import { LanguageSelector } from './LanguageSelector';
import { NewsFeedSection } from './NewsFeedSection';
import { GameNewsTickerBar } from './GameNewsTickerBar';
import { PWAInstallButton } from './PWAStatusBar';
import {
  AtlasLogoMark2039,
  IconCommandSearch2039,
  IconCrosshairCoords2039,
  IconOrbitalCompass2039,
  IconPortalGrid2039,
  IconQuickDock2039,
  IconRouteVector2039,
  IconShieldSentinel2039,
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
  onOpenAdmin?: () => void;
  user?: User | null;
  globalAppConfig?: GlobalAppConfig;
  hideAdminGate?: boolean;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  onSelectLang,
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
  onOpenAdmin,
  globalAppConfig,
  hideAdminGate = false,
}) => {
  const cfg = globalAppConfig || DEFAULT_GLOBAL_APP_CONFIG;
  const isRtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const heroImgUrl = useMemo(() => resolveRelativeAssetUrl('./assets/previews/hero_maps.jpg'), []);
  const EnterArrow = isRtl ? ArrowLeft : ArrowRight;

  const features = [
    {
      num: '01.',
      icon: IconOrbitalCompass2039,
      accent: '#fbbf24',
      title: t.pillar1Title,
      desc: t.pillar1Desc,
    },
    {
      num: '02.',
      icon: IconCrosshairCoords2039,
      accent: '#38bdf8',
      title: t.pillar2Title,
      desc: t.pillar2Desc,
    },
    {
      num: '03.',
      icon: IconRouteVector2039,
      accent: '#a855f7',
      title: t.pillar3Title,
      desc: t.pillar3Desc,
    },
    {
      num: '04.',
      icon: IconShieldSentinel2039,
      accent: '#10b981',
      title: t.pillar4Title,
      desc: t.pillar4Desc,
    },
  ];

  const [genreFilter, setGenreFilter] = useState<'all' | GameGenreCategory>('all');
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

  const featuredGames = games.slice(0, 6);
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
      className="min-h-dvh w-full bg-[#060911] spatial-grid-2039 text-slate-100 overflow-y-auto overflow-x-hidden flex flex-col"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Top 2039 Spatial Obsidian Glass Header */}
      <header className="w-full border-b border-white/10 spatial-glass-2039 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/12 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
              <AtlasLogoMark2039 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-sm sm:text-base font-bold text-white tracking-tight block truncate">
                {t.brandTitle}
              </span>
              <span className="text-[11px] text-slate-400 block truncate">
                {t.brandSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cfg.topSearchBarEnabled && onOpenGlobalSearch && (
              <button
                type="button"
                onClick={onOpenGlobalSearch}
                aria-label={isRtl ? 'بحث موحد في الألعاب' : 'Search all games'}
                className="min-h-[40px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-200 text-xs font-semibold hidden sm:flex items-center gap-2 cursor-pointer transition-colors"
              >
                <IconCommandSearch2039 className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{isRtl ? 'بحث سريع' : 'Quick Search'}</span>
                <kbd className="text-[10px] font-mono text-slate-400 px-1.5 py-0.5 rounded bg-white/5 border border-white/10">
                  ⌘K
                </kbd>
              </button>
            )}
            <PWAInstallButton lang={lang} accentColor={lastAccentColor} />
            <LanguageSelector locale={lang} onChange={onSelectLang} />

            <button
              type="button"
              onClick={onEnterHub}
              className="min-h-[40px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <IconPortalGrid2039 className="w-4 h-4 shrink-0" />
              <span>{t.mapHubBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10 pb-24">
        {/* Multi-Game Category News Ticker Bar (Updates, Fixes, Events, General) */}
        {cfg.sections.landingNews && (
          <GameNewsTickerBar
            lang={lang}
            newsItems={newsItems}
            games={games}
            onOpenGame={onQuickJumpGame}
          />
        )}

        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-6 space-y-5 min-w-0">
            <p className="text-xs font-mono uppercase tracking-[0.22em] text-amber-300 flex items-center gap-2">
              <IconQuickDock2039 className="w-3.5 h-3.5 shrink-0" />
              <span>{t.heroEyebrow}</span>
            </p>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-[1.15] tracking-tight">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              {t.heroSubtitle}
            </p>

            {/* Primary & Resume CTAs */}
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onResumeLastMap}
                style={{
                  borderColor: `${lastAccentColor}66`,
                  backgroundColor: `${lastAccentColor}18`,
                }}
                className="min-h-[50px] px-5 rounded-xl border text-slate-100 hover:brightness-110 text-xs sm:text-sm font-bold flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 shrink-0" style={{ color: lastAccentColor }} />
                <span className="truncate max-w-[270px]">
                  {`${t.resumeMapPrefix} ${lastGameName} · ${lastMapName}`}
                </span>
                {savedCoords && (
                  <span className="hidden sm:inline font-mono text-[11px] tabular-nums opacity-80">
                    ({Math.round(savedCoords.x)}, {Math.round(savedCoords.z)})
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onEnterHub}
                className="min-h-[50px] px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/15 whitespace-nowrap transition-colors cursor-pointer"
              >
                <span>{t.enterPlatformBtn}</span>
                <EnterArrow className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Quick Game Jumps (Unboxed Typographic Links) */}
            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span>{t.quickJumpLabel}</span>
              {featuredGames.map((g, i) => {
                const gTheme = resolveGameTheme(g);
                return (
                  <React.Fragment key={g.id}>
                    <button
                      type="button"
                      onClick={() => onQuickJumpGame(g.id)}
                      className="font-semibold text-slate-200 hover:opacity-85 transition-opacity cursor-pointer"
                      style={{ color: gTheme.accent }}
                    >
                      {isRtl ? g.nameAr : g.name}
                    </button>
                    {i < featuredGames.length - 1 && (
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
              {cfg.topSearchBarEnabled && onOpenGlobalSearch && (
                <>
                  <span className="text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={onOpenGlobalSearch}
                    className="sm:hidden inline-flex items-center gap-1 font-semibold text-slate-200 hover:text-amber-300 cursor-pointer"
                  >
                    <IconCommandSearch2039 className="w-3.5 h-3.5 text-amber-300" />
                    <span>{isRtl ? 'بحث في الكل' : 'Search All'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 16:9 Spatial Cartography Viewport Card */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-slate-900 shadow-2xl aspect-video spatial-card-2039">
              <img
                src={heroImgUrl}
                alt={t.brandTitle}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060911] via-[#060911]/25 to-transparent" />
              <div className="absolute top-3 end-3 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-white/15 backdrop-blur-md flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-200">
                <IconCrosshairCoords2039 className="w-3.5 h-3.5 text-amber-300" />
                <span>2039 SPATIAL ATLAS</span>
              </div>
              <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-mono text-amber-300 tabular-nums">
                    {games.length} {t.gamesReadySuffix}
                  </p>
                  <p className="text-sm sm:text-base font-bold text-white truncate">
                    {t.heroCaption}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Per-Game Themed Quick-Launch Catalog with Genre Filters */}
        {cfg.sections.landingCatalog && games.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {genreTabs.map((tab) => {
                  const active = genreFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setGenreFilter(tab.id)}
                      className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-white/[0.04] text-slate-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {filteredCatalogGames.map((g, idx) => {
                const gTheme = resolveGameTheme(g);
                const gVars = getThemeCssVariables(gTheme);
                const isArma = g.mode === 'tactical_fcs';
                const mapsCount = isArma ? 3 : g.maps?.length || 0;
                const featuredFirst = idx === 0 && genreFilter === 'all' && filteredCatalogGames.length >= 4;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onQuickJumpGame(g.id)}
                    data-double-frame={gTheme.isDoubleFrame ? 'true' : 'false'}
                    data-tactical-grid={gTheme.isTacticalGrid ? 'true' : 'false'}
                    style={{
                      ...gVars,
                      borderRadius: gTheme.radiusCard,
                      borderColor: gTheme.border,
                      backgroundColor: gTheme.surface,
                    }}
                    className={`game-theme-card spatial-card-2039 p-4 text-start hover:brightness-110 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                      featuredFirst ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="text-sm sm:text-base font-bold text-white break-words leading-snug"
                        style={{ color: gTheme.accent }}
                      >
                        {isRtl ? g.nameAr : g.name}
                      </span>
                      <EnterArrow className="w-4 h-4 shrink-0 text-slate-400 mt-0.5" />
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {isRtl ? g.descriptionAr || g.description : g.description}
                    </p>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                      <span>{isArma ? t.hubArmaMeta : `${mapsCount} ${t.hubExploreMapsUnit}`}</span>
                      {g.releaseYear && <span>{g.releaseYear}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Optional Landing Ad Slot */}
        {cfg.sections.landingAds && (
          <AdBannerBar
            ads={adSlots}
            variant="landing"
            lang={lang}
            dismissedIds={dismissedAdIds}
            onDismiss={onDismissAd}
          />
        )}

        {/* Latest Game News & Events Strip + Cards */}
        {cfg.sections.landingNews && (
          <NewsFeedSection
            items={newsItems}
            games={games}
            locale={lang}
            variant="landing"
            onOpenGame={onQuickJumpGame}
          />
        )}

        {/* 4 Platform Pillars */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {features.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.num}
                className="rounded-2xl spatial-card-2039 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold tabular-nums text-slate-400">
                    {feat.num}
                  </span>
                  <Icon className="w-4 h-4" style={{ color: feat.accent }} />
                </div>
                <h2 className="text-sm font-bold text-white leading-snug">{feat.title}</h2>
                <p className="text-xs text-slate-400 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </section>
      </main>

      {/* Clean Footer (Visitor-safe; zero public admin buttons or lock icons; 7 rapid taps on version opens hidden owner gate) */}
      <footer className="border-t border-white/10 bg-slate-950/70 py-4 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>{t.footerIsolationNote}</span>
          <div className="flex items-center gap-4">
            <a
              href="./privacy.html"
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              {lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </a>
            <a
              href="./terms.html"
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              {lang === 'ar' ? 'شروط الاستخدام' : 'Terms'}
            </a>
            <button
              type="button"
              onClick={handleFooterSecretTap}
              data-testid="footer-version-trigger"
              className="text-[11px] font-mono tabular-nums text-slate-600 hover:text-slate-500 select-none bg-transparent border-0 p-1 cursor-default"
            >
              v2.6.2
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
