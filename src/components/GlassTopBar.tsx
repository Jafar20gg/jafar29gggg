import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Compass, Home, Map as MapIcon, Newspaper, Settings, X } from 'lucide-react';
import { GameThemeTokens, PlatformLocale, PlatformSearchResult } from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';
import { CATEGORY_META_BY_ID } from '../data/games';
import { getThemeCssVariables } from '../services/gameThemeService';
import type { GlobalSearchEntry } from '../services/sessionResumeService';
import type { AppRoute } from '../services/appRouter';
import { queryOpenGta6SearchEntries } from '../services/openGta6MapService';
import { LanguageSelector } from './LanguageSelector';
import {
  IconCommandSearch2039,
  IconCrosshairCoords2039,
  IconFocusExit2039,
  IconFocusExpand2039,
  IconShieldSentinel2039,
} from './ExclusiveIcons';

interface GlassTopBarProps {
  activeRoute?: AppRoute;
  onNavigateRoute?: (route: AppRoute) => void;
  gameName: string;
  mapName: string;
  accentColor?: string;
  themeTokens?: GameThemeTokens;
  lang: PlatformLocale;
  onSelectLang?: (next: PlatformLocale) => void;
  onOpenGameHub: () => void;
  onOpenLanding?: () => void;
  isOwner?: boolean;
  onOpenAdmin?: () => void;
  searchItems: PlatformSearchResult[];
  onSelectSearchResult: (item: PlatformSearchResult) => void;
  globalSearchItems?: GlobalSearchEntry[];
  onSelectGlobalResult?: (item: GlobalSearchEntry) => void;
  onOpenCommandSearch?: () => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  showSearchBar?: boolean;
}

export const GlassTopBar: React.FC<GlassTopBarProps> = ({
  activeRoute = 'home',
  onNavigateRoute,
  gameName,
  accentColor = '#fbbf24',
  themeTokens,
  lang,
  onSelectLang,
  onOpenGameHub,
  onOpenLanding,
  isOwner = false,
  onOpenAdmin,
  searchItems,
  onSelectSearchResult,
  globalSearchItems,
  onSelectGlobalResult,
  onOpenCommandSearch,
  focusMode = false,
  onToggleFocusMode,
  showSearchBar = true,
}) => {
  const isRtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const copy = getLuxuryPagesCopy(lang);
  const effectiveAccent = themeTokens?.accent || accentColor;
  const themeVars = useMemo(
    () => (themeTokens ? getThemeCssVariables(themeTokens) : undefined),
    [themeTokens],
  );
  const [queryText, setQueryText] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const usingGlobal = Boolean(globalSearchItems && globalSearchItems.length > 0 && onSelectGlobalResult);

  const filteredResults = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const sourceList: Array<PlatformSearchResult | GlobalSearchEntry> =
      usingGlobal && q ? globalSearchItems! : searchItems;
    if (!q) return searchItems.slice(0, 6);
    const baseMatches = sourceList.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        ('searchKeywords' in item && Boolean(item.searchKeywords?.includes(q))) ||
        ('gameName' in item &&
          (item.gameName.toLowerCase().includes(q) || item.gameNameAr.toLowerCase().includes(q))),
    );
    if (!usingGlobal) return baseMatches.slice(0, 10);
    const ogta6Matches = queryOpenGta6SearchEntries(q, lang, undefined, 8);
    const merged: Array<PlatformSearchResult | GlobalSearchEntry> = [...baseMatches];
    const seen = new Set(merged.map((m) => m.id));
    for (const entry of ogta6Matches) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        merged.push(entry);
      }
    }
    return merged.slice(0, 10);
  }, [queryText, searchItems, globalSearchItems, usingGlobal, lang]);

  useEffect(() => {
    const handleOutsideClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleChoose = (item: PlatformSearchResult | GlobalSearchEntry) => {
    if ('gameId' in item) {
      onSelectGlobalResult?.(item);
    } else {
      onSelectSearchResult(item);
    }
    setQueryText('');
    setIsSearchFocused(false);
  };

  const navItems: Array<{
    id: Exclude<AppRoute, 'settings'>;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: copy.navHome, Icon: Home },
    { id: 'maps', label: copy.navMaps, Icon: MapIcon },
    { id: 'secrets', label: copy.navSecrets, Icon: Compass },
    { id: 'news', label: copy.navNews, Icon: Newspaper },
  ];

  const handleRouteClick = (id: AppRoute) => {
    if (onNavigateRoute) {
      onNavigateRoute(id);
      return;
    }
    if (id === 'home') onOpenLanding?.();
    if (id === 'maps') onOpenGameHub();
  };

  return (
    <header
      ref={containerRef}
      style={themeVars}
      className="sticky top-0 inset-x-0 z-[1060] bg-[#0B1018]/92 backdrop-blur-xl border-b border-white/10 select-none shrink-0"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2 sm:gap-4">
        {/* 1. Brand Emblem + Game Switcher */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => handleRouteClick('home')}
            className="flex items-center gap-2.5 cursor-pointer group shrink-0"
          >
            <span className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shadow-inner">
              <Compass className="w-4 h-4" />
            </span>
            <span className="text-sm font-extrabold tracking-tight text-white group-hover:text-amber-300 transition-colors">
              {copy.brandName}
            </span>
          </button>

          {activeRoute === 'maps' && (
            <button
              type="button"
              onClick={onOpenGameHub}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs font-bold text-slate-200 truncate max-w-[200px] cursor-pointer"
              title={t.topSwitchHint}
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: effectiveAccent }} />
              <span className="truncate">{gameName}</span>
            </button>
          )}
        </div>

        {/* 2. Desktop Single-Row 4-Section Navigation */}
        <nav
          aria-label={copy.brandName}
          className="hidden md:flex items-center gap-1 bg-slate-900/70 border border-white/10 rounded-xl p-1"
        >
          {navItems.map(({ id, label, Icon }) => {
            const isActive = activeRoute === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`desktop-nav-${id}`}
                onClick={() => handleRouteClick(id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-amber-400 text-[#0B1018] shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* 3. Quick Search (⌘K), Language, Visitor Settings, Owner Shield */}
        <div className="flex items-center gap-1.5 shrink-0">
          {showSearchBar && (
            <div className="hidden lg:flex items-center relative w-52 xl:w-64 shrink-0">
              <IconCommandSearch2039 className="w-3.5 h-3.5 text-slate-400 absolute start-3 pointer-events-none" />
              <input
                type="search"
                value={queryText}
                onFocus={() => setIsSearchFocused(true)}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setIsSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsSearchFocused(false);
                  }
                }}
                placeholder={copy.navQuickSearch}
                aria-label={copy.navQuickSearch}
                className="w-full h-9 ps-8 pe-11 rounded-xl bg-slate-900/90 border border-white/10 focus:border-amber-400/50 text-xs text-white placeholder:text-slate-400 focus:outline-none transition-colors"
              />
              {queryText ? (
                <button
                  type="button"
                  onClick={() => setQueryText('')}
                  aria-label={t.dismissLabel}
                  className="absolute end-2.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                onOpenCommandSearch && (
                  <button
                    type="button"
                    onClick={onOpenCommandSearch}
                    title="Ctrl + K"
                    className="inline-flex items-center absolute end-2 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10px] font-mono text-slate-400 hover:text-white cursor-pointer"
                  >
                    ⌘K
                  </button>
                )
              )}
            </div>
          )}

          {showSearchBar && onOpenCommandSearch && (
            <button
              type="button"
              onClick={onOpenCommandSearch}
              aria-label={copy.navQuickSearch}
              className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <IconCommandSearch2039 className="w-4 h-4" />
            </button>
          )}

          {onToggleFocusMode && activeRoute === 'maps' && (
            <button
              type="button"
              onClick={onToggleFocusMode}
              aria-label={focusMode ? 'Exit Focus Mode' : 'Fullscreen Focus'}
              className="hidden sm:flex min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-slate-200 items-center justify-center cursor-pointer"
            >
              {focusMode ? (
                <IconFocusExit2039 className="w-4 h-4" style={{ color: effectiveAccent }} />
              ) : (
                <IconFocusExpand2039 className="w-4 h-4" style={{ color: effectiveAccent }} />
              )}
            </button>
          )}

          {onSelectLang && <LanguageSelector locale={lang} onChange={onSelectLang} compact />}

          <button
            type="button"
            data-testid="topbar-settings-btn"
            onClick={() => handleRouteClick('settings')}
            aria-label={copy.navSettings}
            title={copy.navSettings}
            className={`min-h-[38px] min-w-[38px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
              activeRoute === 'settings'
                ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {isOwner && onOpenAdmin && (
            <button
              type="button"
              data-testid="topbar-owner-btn"
              onClick={onOpenAdmin}
              aria-label={copy.navOwner}
              title={copy.navOwner}
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer transition-colors"
            >
              <IconShieldSentinel2039 className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline">{copy.navOwner}</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Search Dropdown */}
      {isSearchFocused && queryText.trim().length > 0 && (
        <div className="max-w-xl mx-auto px-3 pb-2">
          <div className="rounded-2xl bg-[#0B1018]/98 border border-white/15 shadow-2xl overflow-hidden max-h-72 overflow-y-auto">
            {filteredResults.length === 0 ? (
              <div className="px-4 py-3 text-xs text-slate-400 text-center">
                {t.topSearchNoResults}
              </div>
            ) : (
              filteredResults.map((item) => {
                const rawItemAccent =
                  'accentColor' in item && typeof item.accentColor === 'string'
                    ? item.accentColor
                    : undefined;
                const catColor: string =
                  rawItemAccent ||
                  (item.category ? CATEGORY_META_BY_ID[item.category]?.color : undefined) ||
                  accentColor;
                return (
                  <button
                    key={`${'gameId' in item ? item.gameId : 'cur'}:${item.id}`}
                    type="button"
                    onClick={() => handleChoose(item)}
                    className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-3 text-start hover:bg-white/[0.06] border-b border-white/5 last:border-b-0 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconCrosshairCoords2039 className="w-4 h-4 shrink-0" style={{ color: catColor }} />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-amber-300 shrink-0" dir="ltr">
                      {Math.round(item.x)}, {Math.round(item.z)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </header>
  );
};
