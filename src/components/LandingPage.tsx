import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Crosshair,
  Layers,
  Play,
  Route,
  ShieldCheck,
} from 'lucide-react';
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
import { NewsHeadlinesTicker } from './NewsHeadlinesTicker';
import { PWAInstallButton } from './PWAStatusBar';

interface LandingPageProps {
  lang: PlatformLocale;
  onSelectLang: (next: PlatformLocale) => void;
  games: GameDefinition[];
  newsItems: GameNewsItem[];
  lastGameName: string;
  lastMapName: string;
  lastAccentColor: string;
  adSlots: AdSlotItem[];
  dismissedAdIds: string[];
  onDismissAd: (adId?: string) => void;
  onEnterHub: () => void;
  onResumeLastMap: () => void;
  onQuickJumpGame: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
  onOpenAdmin?: () => void;
  user?: User | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  onSelectLang,
  games,
  newsItems,
  lastGameName,
  lastMapName,
  lastAccentColor,
  adSlots,
  dismissedAdIds,
  onDismissAd,
  onEnterHub,
  onResumeLastMap,
  onQuickJumpGame,
  onOpenAdmin,
}) => {
  const isRtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const heroImgUrl = useMemo(() => resolveRelativeAssetUrl('./assets/previews/hero_maps.jpg'), []);
  const EnterArrow = isRtl ? ArrowLeft : ArrowRight;

  const features = [
    {
      num: '01.',
      icon: Compass,
      accent: '#fbbf24',
      title: t.pillar1Title,
      desc: t.pillar1Desc,
    },
    {
      num: '02.',
      icon: Crosshair,
      accent: '#38bdf8',
      title: t.pillar2Title,
      desc: t.pillar2Desc,
    },
    {
      num: '03.',
      icon: Route,
      accent: '#a855f7',
      title: t.pillar3Title,
      desc: t.pillar3Desc,
    },
    {
      num: '04.',
      icon: ShieldCheck,
      accent: '#10b981',
      title: t.pillar4Title,
      desc: t.pillar4Desc,
    },
  ];

  const [genreFilter, setGenreFilter] = useState<'all' | GameGenreCategory>('all');
  const [footerTapCount, setFooterTapCount] = useState(0);
  const [footerTapDeadline, setFooterTapDeadline] = useState(0);

  const handleFooterSecretTap = () => {
    if (!onOpenAdmin) return;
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
      className="min-h-dvh w-full bg-[#070b11] text-slate-100 overflow-y-auto flex flex-col"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Top Minimal Header */}
      <header className="w-full border-b border-white/10 bg-[#070b11]/85 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
              <Layers className="w-4 h-4" />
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
            <PWAInstallButton lang={lang} accentColor={lastAccentColor} />
            <LanguageSelector locale={lang} onChange={onSelectLang} />

            <button
              type="button"
              onClick={onEnterHub}
              className="min-h-[40px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <span>{t.mapHubBtn}</span>
              <EnterArrow className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Compact Auto-Scrolling Brief News Headlines */}
        <NewsHeadlinesTicker
          items={newsItems}
          games={games}
          locale={lang}
          onOpenGame={onQuickJumpGame}
        />

        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-mono uppercase tracking-widest text-amber-300">
              {t.heroEyebrow}
            </p>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-[1.15] tracking-tight">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              {t.heroSubtitle}
            </p>

            {/* Primary & Resume CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onEnterHub}
                className="min-h-[48px] px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/15 whitespace-nowrap transition-colors cursor-pointer"
              >
                <span>{t.enterPlatformBtn}</span>
                <EnterArrow className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={onResumeLastMap}
                style={{ borderColor: `${lastAccentColor}55` }}
                className="min-h-[48px] px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 shrink-0" style={{ color: lastAccentColor }} />
                <span className="truncate max-w-[230px]">
                  {`${t.resumeMapPrefix} ${lastGameName} · ${lastMapName}`}
                </span>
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
            </div>
          </div>

          {/* 16:9 Visual Cartography Card */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-slate-900 shadow-2xl aspect-video">
              <img
                src={heroImgUrl}
                alt={t.brandTitle}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#070b11] via-[#070b11]/25 to-transparent" />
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
        {games.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {genreTabs.map((tab) => {
                const active = genreFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGenreFilter(tab.id)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-900/75 text-slate-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {filteredCatalogGames.map((g) => {
                const gTheme = resolveGameTheme(g);
                const gVars = getThemeCssVariables(gTheme);
                const isArma = g.mode === 'tactical_fcs';
                const mapsCount = isArma ? 3 : g.maps?.length || 0;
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
                    className="game-theme-card p-4 text-start hover:brightness-110 transition-all cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-bold text-white truncate"
                        style={{ color: gTheme.accent }}
                      >
                        {isRtl ? g.nameAr : g.name}
                      </span>
                      <EnterArrow className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                      {isRtl ? g.descriptionAr || g.description : g.description}
                    </p>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums flex items-center justify-between gap-2">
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
        <AdBannerBar
          ads={adSlots}
          variant="landing"
          lang={lang}
          dismissedIds={dismissedAdIds}
          onDismiss={onDismissAd}
        />

        {/* Latest Game News & Events Strip + Cards */}
        <NewsFeedSection
          items={newsItems}
          games={games}
          locale={lang}
          variant="landing"
          onOpenGame={onQuickJumpGame}
        />

        {/* 4 Platform Pillars */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {features.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.num}
                className="rounded-2xl bg-slate-900/60 border border-white/10 p-5 space-y-3"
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

      {/* Clean Footer (Visitor-safe; zero public admin buttons or lock icons; 7 rapid taps on v2.6.0 opens hidden owner gate) */}
      <footer className="border-t border-white/10 bg-slate-950/60 py-4 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>{t.footerIsolationNote}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleFooterSecretTap}
              data-testid="footer-version-trigger"
              className="text-[11px] font-mono tabular-nums text-slate-600 hover:text-slate-500 select-none bg-transparent border-0 p-1 cursor-default"
            >
              v2.6.0
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
