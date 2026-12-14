import React, { useMemo, useState, useRef, useEffect } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { GameThemeTokens, PlatformLocale, PlatformSearchResult } from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import { CATEGORY_META_BY_ID } from '../data/games';
import { getThemeCssVariables } from '../services/gameThemeService';
import type { GlobalSearchEntry } from '../services/sessionResumeService';
import { queryOpenGta6SearchEntries } from '../services/openGta6MapService';
import { LanguageSelector } from './LanguageSelector';
import {
  IconCommandSearch2039,
  IconCrosshairCoords2039,
  IconFocusExit2039,
  IconFocusExpand2039,
  IconHomePortal2039,
  IconPortalGrid2039,
  IconShieldSentinel2039,
} from './ExclusiveIcons';

interface GlassTopBarProps {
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
  gameName,
  mapName,
  accentColor = '#38bdf8',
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
  const effectiveAccent = themeTokens?.accent || accentColor;
  const themeVars = useMemo(
    () => (themeTokens ? getThemeCssVariables(themeTokens) : undefined),
    [themeTokens],
  );
  const [queryText, setQueryText] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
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
    return merged.slice(0, 12);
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
    setMobileSearchOpen(false);
  };

  return (
    <header
      ref={containerRef}
      style={themeVars}
      className="fixed top-2.5 inset-x-2.5 sm:top-3 sm:inset-x-4 z-[1060] pointer-events-none select-none"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="pointer-events-auto max-w-5xl mx-auto">
        <div
          data-double-frame={themeTokens?.isDoubleFrame ? 'true' : 'false'}
          data-tactical-grid={themeTokens?.isTacticalGrid ? 'true' : 'false'}
          style={
            themeTokens
              ? {
                  borderRadius: themeTokens.radiusCard,
                  borderColor: themeTokens.border,
                }
              : undefined
          }
          className="h-12 px-2 sm:px-3 rounded-2xl spatial-glass-2039 border border-white/12 flex items-center justify-between gap-2 sm:gap-3"
        >
          {/* 1. Home + Game Hub Triggers */}
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenLanding && (
              <button
                type="button"
                onClick={onOpenLanding}
                aria-label={t.topHomeAria}
                title={t.topHomeAria}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <IconHomePortal2039 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenGameHub}
              aria-label={t.topGamesBtn}
              className="min-h-[38px] min-w-[38px] px-2.5 sm:px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-white text-xs font-bold flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors cursor-pointer"
            >
              <IconPortalGrid2039 className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
              <span className="hidden xs:inline sm:inline">
                {t.topGamesBtn}
              </span>
            </button>
          </div>

          {/* 2. Current Game & Active Map Title */}
          <button
            type="button"
            onClick={onOpenGameHub}
            className="min-w-0 flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.06] transition-colors cursor-pointer"
            title={t.topSwitchHint}
          >
            <span className="text-xs sm:text-sm font-bold text-white truncate">
              {gameName}
            </span>
            <span className="text-slate-500 text-xs shrink-0" aria-hidden="true">
              ·
            </span>
            <span
              className="text-xs sm:text-sm font-bold truncate"
              style={{ color: effectiveAccent }}
            >
              {mapName}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {/* 3. Admin + Focus Mode + Language + Unified Quick Search */}
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleFocusMode && (
              <button
                type="button"
                onClick={onToggleFocusMode}
                aria-label={
                  focusMode
                    ? lang === 'ar'
                      ? 'إظهار القوائم'
                      : 'Exit Focus Mode'
                    : lang === 'ar'
                      ? 'وضع التركيز الكامل للخريطة'
                      : 'Fullscreen Map Focus'
                }
                title={
                  focusMode
                    ? lang === 'ar'
                      ? 'إظهار القوائم'
                      : 'Exit Focus Mode'
                    : lang === 'ar'
                      ? 'وضع التركيز الكامل للخريطة'
                      : 'Fullscreen Map Focus'
                }
                className="min-h-[38px] min-w-[38px] px-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-200 hover:text-white flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
              >
                {focusMode ? (
                  <IconFocusExit2039 className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
                ) : (
                  <IconFocusExpand2039 className="w-4 h-4 shrink-0" style={{ color: effectiveAccent }} />
                )}
                <span className="hidden xl:inline">
                  {lang === 'ar' ? 'تركيز' : 'Focus'}
                </span>
              </button>
            )}

            {isOwner && onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                aria-label={lang === 'ar' ? 'لوحة الإدارة' : 'Admin Panel'}
                title={lang === 'ar' ? 'لوحة الإدارة' : 'Admin Panel'}
                className="min-h-[38px] min-w-[38px] px-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-300 flex items-center justify-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                <IconShieldSentinel2039 className="w-4 h-4 shrink-0" />
                <span className="hidden lg:inline">
                  {lang === 'ar' ? 'الإدارة' : 'Admin'}
                </span>
              </button>
            )}
            {onSelectLang && (
              <div className="hidden md:block">
                <LanguageSelector locale={lang} onChange={onSelectLang} compact />
              </div>
            )}

            {showSearchBar && (
              <>
                <div className="hidden sm:flex items-center relative w-44 md:w-56 lg:w-64 shrink-0">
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
                    placeholder={
                      usingGlobal
                        ? lang === 'ar'
                          ? 'ابحث في كل الألعاب والأسرار...'
                          : 'Search all games & secrets...'
                        : t.topSearchPlaceholder
                    }
                    aria-label={t.topSearchPlaceholder}
                    className="w-full h-9 ps-8 pe-12 rounded-xl bg-slate-900/75 border border-white/10 focus:border-white/30 text-xs text-white placeholder:text-slate-400 focus:outline-none transition-colors"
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
                        className="hidden md:inline-flex items-center absolute end-2 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10px] font-mono text-slate-400 hover:text-white cursor-pointer"
                      >
                        ⌘K
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMobileSearchOpen((v) => !v);
                    setIsSearchFocused(true);
                  }}
                  aria-label={t.topSearchPlaceholder}
                  className="sm:hidden min-h-[38px] min-w-[38px] rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {mobileSearchOpen ? <X className="w-4 h-4" /> : <IconCommandSearch2039 className="w-4 h-4" />}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mobile Expanded Quick Search Input */}
        {showSearchBar && mobileSearchOpen && (
          <div className="sm:hidden mt-2 p-2 rounded-2xl spatial-glass-2039 border border-white/12">
            <div className="relative flex items-center">
              <IconCommandSearch2039 className="w-4 h-4 text-slate-400 absolute start-3 pointer-events-none" />
              <input
                type="search"
                autoFocus
                value={queryText}
                onFocus={() => setIsSearchFocused(true)}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setIsSearchFocused(true);
                }}
                placeholder={
                  usingGlobal
                    ? lang === 'ar'
                      ? 'ابحث في كل الألعاب والخرائط...'
                      : 'Search all games & maps...'
                    : t.topSearchMobilePlaceholder
                }
                className="w-full min-h-[44px] ps-9 pe-8 rounded-xl bg-slate-900/90 border border-white/10 text-base text-white placeholder:text-slate-400 focus:outline-none"
              />
              {queryText && (
                <button
                  type="button"
                  onClick={() => setQueryText('')}
                  className="absolute end-2.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Quick Search Results Dropdown */}
        {isSearchFocused && (queryText.trim().length > 0 || mobileSearchOpen) && (
          <div className="mt-2 rounded-2xl spatial-glass-2039 border border-white/12 overflow-hidden max-h-72 overflow-y-auto">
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
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {Math.round(item.x)}, {Math.round(item.z)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </header>
  );
};
