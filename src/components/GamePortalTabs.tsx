import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  Copy,
  HelpCircle,
  Menu,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  IconCommsNode2039,
  IconCrosshairCoords2039,
  IconOrbitalCompass2039,
  IconPulseRadar2039,
  IconSpatialMap2039,
  IconTelemetrySliders2039,
} from './ExclusiveIcons';
import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  GameDefinition,
  GameNewsItem,
  GameQuestionRecord,
  GameSecretGuide,
  GameThemeTokens,
  PlatformLocale,
  SettingsPresetKey,
} from '../types';
import {
  getCategoryLabel,
  getPlatformText,
  isRtlLocale,
  pickLocalizedText,
} from '../i18n/platformI18n';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';
import { checkBrowserSubmissionRateLimit } from '../services/aiModeratorService';
import { getMarkerVerificationStatus } from '../services/gameIsolation';
import { buildLocationShareUrl } from '../services/sessionResumeService';
import { resolveRelativeAssetUrl } from '../services/staticDataService';
import {
  buildUnifiedMapPayload,
  discoverAndInjectNewSecrets,
} from '../services/autoMapSecretsInjector';
import { NewsFeedSection } from './NewsFeedSection';
import { NewsHeadlinesTicker } from './NewsHeadlinesTicker';
import type { GlobalAppSectionsConfig } from '../services/appConfigService';

export type GamePortalTabId = 'maps' | 'secrets' | 'settings' | 'news' | 'qa';

interface GamePortalTabBarProps {
  activeTab: GamePortalTabId;
  onSelectTab: (tab: GamePortalTabId) => void;
  lang: PlatformLocale;
  themeTokens: GameThemeTokens;
  showTopBar: boolean;
  secretsCount: number;
  qaCount: number;
  sectionsConfig?: GlobalAppSectionsConfig;
}

export const GamePortalTabBar: React.FC<GamePortalTabBarProps> = ({
  activeTab,
  onSelectTab,
  lang,
  themeTokens,
  showTopBar,
  secretsCount,
  qaCount,
  sectionsConfig,
}) => {
  const t = getPlatformText(lang);
  const rtl = isRtlLocale(lang);
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const allTabs: Array<{
    id: GamePortalTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'maps', label: t.portalTabMaps, icon: IconSpatialMap2039 },
    { id: 'secrets', label: t.portalTabSecrets, icon: IconOrbitalCompass2039, count: secretsCount },
    { id: 'settings', label: t.portalTabSettings, icon: IconTelemetrySliders2039 },
    { id: 'news', label: t.portalTabNews, icon: IconPulseRadar2039 },
    { id: 'qa', label: t.portalTabQa, icon: IconCommsNode2039, count: qaCount },
  ];

  const tabs = allTabs.filter((item) => {
    if (!sectionsConfig) return true;
    if (item.id === 'secrets') return sectionsConfig.secretsTab;
    if (item.id === 'settings') return sectionsConfig.settingsTab;
    if (item.id === 'news') return sectionsConfig.newsTab;
    if (item.id === 'qa') return sectionsConfig.qaTab;
    return true;
  });

  const activeTabItem = tabs.find((item) => item.id === activeTab) || tabs[0];
  const ActiveIcon = activeTabItem.icon;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  const handleSelect = (nextTab: GamePortalTabId) => {
    onSelectTab(nextTab);
    setMenuOpen(false);
  };

  return (
    <nav
      ref={containerRef}
      dir={rtl ? 'rtl' : 'ltr'}
      aria-label={rtl ? 'أقسام بوابة اللعبة' : 'Game Portal Sections'}
      style={{
        backgroundColor: themeTokens.surface,
        borderColor: themeTokens.borderSubtle,
      }}
      className={`relative ${
        showTopBar ? 'pt-[62px] sm:pt-[64px]' : 'pt-2'
      } pb-2 px-2.5 sm:px-4 border-b shrink-0 z-[1040] spatial-glass-2039`}
    >
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="portal-drawer-toggle"
          aria-expanded={menuOpen}
          aria-controls="portal-sections-drawer"
          onClick={() => setMenuOpen((prev) => !prev)}
          style={
            menuOpen
              ? {
                  backgroundColor: themeTokens.accent,
                  color: themeTokens.accentContrast,
                  borderColor: themeTokens.accent,
                  borderRadius: themeTokens.radiusControl,
                }
              : {
                  borderRadius: themeTokens.radiusControl,
                }
          }
          className={`min-h-[40px] px-3.5 py-1.5 border text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
            menuOpen
              ? 'shadow-md'
              : 'bg-white/[0.05] hover:bg-white/[0.09] text-slate-100 border-white/15'
          }`}
        >
          {menuOpen ? (
            <X className="w-4 h-4 shrink-0" />
          ) : (
            <Menu className="w-4 h-4 shrink-0" style={{ color: themeTokens.accent }} />
          )}
          <span className="whitespace-nowrap">{t.portalMenuBtn}</span>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <ActiveIcon className="w-4 h-4 shrink-0" />
            <span className="truncate">{activeTabItem.label}</span>
          </span>
          {typeof activeTabItem.count === 'number' && activeTabItem.count > 0 && (
            <span
              className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                menuOpen ? 'bg-black/20' : 'bg-white/10 text-slate-300'
              }`}
            >
              {activeTabItem.count}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {menuOpen && (
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="min-h-[38px] px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer shrink-0"
          >
            {t.portalCloseMenu}
          </button>
        )}
      </div>

      {menuOpen && (
        <div
          id="portal-sections-drawer"
          data-testid="portal-drawer-menu"
          style={{
            backgroundColor: '#0b1019',
            borderColor: themeTokens.borderSubtle,
          }}
          className="absolute inset-x-0 top-full z-[1055] border-b shadow-2xl px-3 sm:px-6 py-3 backdrop-blur-xl"
        >
          <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`portal-tab-${tab.id}`}
                  onClick={() => handleSelect(tab.id)}
                  style={
                    active
                      ? {
                          backgroundColor: themeTokens.accent,
                          color: themeTokens.accentContrast,
                          borderColor: themeTokens.accent,
                          borderRadius: themeTokens.radiusControl,
                        }
                      : {
                          borderRadius: themeTokens.radiusControl,
                        }
                  }
                  className={`min-h-[44px] px-3.5 py-2 border text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                    active
                      ? 'shadow-md'
                      : 'bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 border-white/10'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {typeof tab.count === 'number' && tab.count > 0 && (
                      <span
                        className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                          active ? 'bg-black/20' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </nav>
  );
};

/* ---------- TAB 2: SECRETS & TREASURES ---------- */

interface SecretsTabViewProps {
  activeGame: GameDefinition;
  allGames?: GameDefinition[];
  onSelectGame?: (gameId: string) => void;
  markers: CommunityMarkerRecord[];
  lang: PlatformLocale;
  themeTokens: GameThemeTokens;
  onViewOnMap: (target: { mapId: string; x: number; z: number; markerId?: string }) => void;
  onSecretsUpdated?: () => void;
  canUseAiTools?: boolean;
}

const CATEGORY_FALLBACK_IMAGE: Record<CommunityMarkerCategory, string> = {
  rare_vehicle: './assets/items/item_rare_vehicle.jpg',
  weapon: './assets/items/item_rare_vehicle.jpg',
  treasure: './assets/items/item_treasure_vault.jpg',
  secret: './assets/items/item_secret_bunker.jpg',
  mystery: './assets/items/item_mystery_anomaly.jpg',
  container_poi: './assets/items/item_treasure_vault.jpg',
};

const SECRET_CATEGORIES: readonly CommunityMarkerCategory[] = [
  'secret',
  'treasure',
  'mystery',
  'rare_vehicle',
  'weapon',
  'container_poi',
];

function splitIntoNumberedSteps(raw: string, fallbackDesc: string, rtl: boolean): string[] {
  const cleaned = (raw || '').trim();
  if (!cleaned) {
    return rtl
      ? [
          'افتح الخريطة التفاعلية وانتقل إلى الإحداثيات المحددة.',
          fallbackDesc ? `تحقق من المعلم: ${fallbackDesc.slice(0, 90)}` : 'ابحث حول المنطقة المحيطة بالعلامة الذهبية.',
          'فعّل علامة «تم العثور عليه» لحفظ تقدمك.',
        ]
      : [
          'Open the interactive map and navigate to the highlighted coordinates.',
          fallbackDesc ? `Inspect the landmark: ${fallbackDesc.slice(0, 90)}` : 'Search the immediate perimeter around the gold pin.',
          'Mark the location as discovered to track your progress.',
        ];
  }
  const parts = cleaned
    .split(/(?:\r?\n|(?:\s*[•·؛;]\s*)|(?:\s*\d+[\.\)]\s+)|(?:\.\s+(?=[^\d])))/)
    .map((s) => s.replace(/^\d+[\.\)\-:\s]+/, '').trim())
    .filter((s) => s.length >= 6);
  if (parts.length >= 2) return parts.slice(0, 4);
  return [cleaned];
}

export const SecretsTabView: React.FC<SecretsTabViewProps> = ({
  activeGame,
  allGames,
  onSelectGame,
  markers,
  lang,
  themeTokens,
  onViewOnMap,
  onSecretsUpdated,
  canUseAiTools = false,
}) => {
  const rtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const copy = getLuxuryPagesCopy(lang);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CommunityMarkerCategory>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [failedFallbacks, setFailedFallbacks] = useState<Record<string, boolean>>({});
  const [scanningSecrets, setScanningSecrets] = useState(false);
  const [scanStatusNote, setScanStatusNote] = useState('');
  const [scanStatusIsError, setScanStatusIsError] = useState(false);
  const [visibleCount, setVisibleCount] = useState(36);
  const [copiedSpotId, setCopiedSpotId] = useState<string | null>(null);

  useEffect(() => {
    setVisibleCount(36);
    setRegionFilter('all');
  }, [activeGame.id, searchQuery, categoryFilter, difficultyFilter]);

  const handleScanSecrets = async () => {
    if (activeGame.id === 'arma_reforger' || scanningSecrets) return;
    setScanningSecrets(true);
    setScanStatusNote('');
    setScanStatusIsError(false);
    try {
      const langKey = lang === 'tr' ? 'en' : lang;
      const payload = buildUnifiedMapPayload({
        game: activeGame,
        mapConfig:
          activeGame.maps?.find((m) => m.sourceType !== 'iframe_embed') ||
          activeGame.maps?.[0] ||
          null,
        markers,
        lang: langKey,
      });
      const { addedCount, newMarkers } = await discoverAndInjectNewSecrets(payload, langKey);
      if (addedCount > 0) {
        onSecretsUpdated?.();
        const titlesPreview = newMarkers
          .slice(0, 4)
          .map((m) => m.title[langKey] || m.title.ar || m.title.en)
          .join(' · ');
        setScanStatusNote(
          lang === 'ar'
            ? `تم اكتشاف وإضافة ${addedCount} مكان سري جديد إلى القائمة والخريطة (${titlesPreview}).`
            : `Discovered and added ${addedCount} new secret(s) to the list and map (${titlesPreview}).`,
        );
      } else {
        setScanStatusNote(
          lang === 'ar'
            ? 'تم الفحص؛ لا توجد أماكن سرية جديدة إضافية حالياً.'
            : 'Scan complete; no additional new secrets found right now.',
        );
      }
    } catch (err) {
      setScanStatusIsError(true);
      setScanStatusNote(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذر جلب الأماكن السرية الجديدة حالياً.'
            : 'Failed to scan for new secret locations.',
      );
    } finally {
      setScanningSecrets(false);
    }
  };

  const curatedSecrets: GameSecretGuide[] = useMemo(
    () => activeGame.secrets || [],
    [activeGame.secrets],
  );

  const liveSecrets: GameSecretGuide[] = useMemo(() => {
    const existingIds = new Set(curatedSecrets.map((s) => s.id));
    const existingTitles = new Set(curatedSecrets.map((s) => s.title.toLowerCase()));
    return markers
      .filter((m) => !existingIds.has(m.id) && !existingTitles.has(m.title.toLowerCase()))
      .map((m) => ({
        id: m.id,
        title: m.title,
        titleAr: pickLocalizedText(
          m.localizedTitle as { en: string; ar: string } | undefined,
          'ar',
          m.title,
        ),
        description: m.description,
        descriptionAr: pickLocalizedText(
          m.localizedDescription as { en: string; ar: string } | undefined,
          'ar',
          m.description,
        ),
        unlockSteps: m.accessGuide || '',
        unlockStepsAr: m.accessGuide || '',
        ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
        difficulty: 'medium' as const,
        category: m.category,
        mapId: m.mapId,
        x: m.x,
        z: m.z,
        verified:
          m.moderationStatus === 'verified' ||
          getMarkerVerificationStatus(m.confirmCount, m.rejectCount) === 'verified',
      }));
  }, [markers, curatedSecrets]);

  const combined = useMemo(() => [...curatedSecrets, ...liveSecrets], [curatedSecrets, liveSecrets]);

  const availableRegions = useMemo(() => {
    const mapNames = (activeGame.maps || []).map((m) => (rtl ? m.nameAr || m.name : m.name)).filter(Boolean);
    const set = new Set<string>(mapNames);
    for (const m of markers) {
      if (m.authorName && m.authorName !== 'Verified Atlas' && m.authorName !== 'Open GTA 6') {
        set.add(m.authorName);
      }
    }
    return Array.from(set).slice(0, 8);
  }, [activeGame.maps, markers, rtl]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combined.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (difficultyFilter !== 'all' && item.difficulty !== difficultyFilter) return false;
      if (regionFilter !== 'all') {
        const hay = `${item.mapId || ''} ${item.title} ${item.titleAr} ${item.description} ${item.descriptionAr}`.toLowerCase();
        if (!hay.includes(regionFilter.toLowerCase())) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.titleAr.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.descriptionAr.toLowerCase().includes(q)
      );
    });
  }, [combined, categoryFilter, difficultyFilter, regionFilter, searchQuery]);

  const uniqueFiltered = useMemo(() => {
    const seen = new Set<string>();
    const out: GameSecretGuide[] = [];
    for (const item of filtered) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }, [filtered]);

  const visibleFiltered = useMemo(
    () => uniqueFiltered.slice(0, visibleCount),
    [uniqueFiltered, visibleCount],
  );

  const formatGameCategoryLabel = (cat: CommunityMarkerCategory) => {
    if (cat === 'rare_vehicle' && activeGame.id === 'rdr2') {
      return rtl ? 'خيول نادرة' : 'Rare Horses';
    }
    return getCategoryLabel(cat, lang);
  };

  const difficultyLabel = (d: GameSecretGuide['difficulty']) =>
    d === 'easy'
      ? t.secretsDifficultyEasy
      : d === 'hard'
      ? t.secretsDifficultyHard
      : t.secretsDifficultyMedium;

  const selectableGames = useMemo(
    () => (allGames || []).filter((g) => g.mode !== 'tactical_fcs'),
    [allGames],
  );

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="flex-1 overflow-y-auto bg-[#0B1018] spatial-grid-2039 px-4 sm:px-6 py-6 pb-28 md:pb-12">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Independent Game Switcher Bar on /secrets */}
        {selectableGames.length > 1 && onSelectGame && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {selectableGames.map((g) => {
              const selected = g.id === activeGame.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGame(g.id)}
                  className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                      : 'bg-[#101826] text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {rtl ? g.nameAr : g.shortName || g.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-white">
              {t.secretsTitle} · {rtl ? activeGame.nameAr : activeGame.name}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">{t.secretsSubtitle}</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.secretsSearchPlaceholder}
                className="min-h-[38px] ps-9 pe-3 rounded-lg bg-slate-900 border border-white/10 text-xs text-white w-full sm:w-64 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-white/10">
              {(['all', 'easy', 'medium', 'hard'] as const).map((diff) => {
                const active = difficultyFilter === diff;
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setDifficultyFilter(diff)}
                    style={
                      active
                        ? { backgroundColor: themeTokens.accent, color: themeTokens.accentContrast }
                        : undefined
                    }
                    className={`min-h-[30px] px-2.5 rounded text-xs font-bold whitespace-nowrap cursor-pointer ${
                      active ? '' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {diff === 'all' ? t.secretsDifficultyAll : difficultyLabel(diff)}
                  </button>
                );
              })}
            </div>

            {canUseAiTools && activeGame.id !== 'arma_reforger' && (
              <button
                type="button"
                disabled={scanningSecrets}
                onClick={() => void handleScanSecrets()}
                className="min-h-[38px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {scanningSecrets ? t.secretsScanningBtn : t.secretsScanNewBtn}
                </span>
              </button>
            )}
          </div>
        </div>

        {scanStatusNote && (
          <div
            role={scanStatusIsError ? 'alert' : 'status'}
            className={`rounded-xl border px-3.5 py-2 text-xs ${
              scanStatusIsError
                ? 'border-rose-700/70 bg-rose-950/40 text-rose-200'
                : 'border-emerald-800/60 bg-emerald-950/30 text-emerald-300'
            }`}
          >
            {scanStatusNote}
          </div>
        )}

        {/* Category Filter Strip (Secrets, Treasures, Mysteries, Rare Vehicles, POIs) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            style={
              categoryFilter === 'all'
                ? { backgroundColor: themeTokens.accent, color: themeTokens.accentContrast, borderColor: themeTokens.accent }
                : undefined
            }
            className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              categoryFilter === 'all'
                ? ''
                : 'bg-slate-900/75 text-slate-300 border-white/10 hover:border-white/25'
            }`}
          >
            {t.secretsCategoryAll}
          </button>
          {SECRET_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                style={
                  active
                    ? { backgroundColor: themeTokens.accent, color: themeTokens.accentContrast, borderColor: themeTokens.accent }
                    : undefined
                }
                className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? ''
                    : 'bg-slate-900/75 text-slate-300 border-white/10 hover:border-white/25'
                }`}
              >
                {formatGameCategoryLabel(cat)}
              </button>
            );
          })}
        </div>

        {/* Optional Region Filter Row */}
        {availableRegions.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setRegionFilter('all')}
              className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                regionFilter === 'all'
                  ? 'bg-emerald-400 text-[#0B1018] border-emerald-300'
                  : 'bg-[#101826] text-slate-300 border-white/10 hover:border-white/25'
              }`}
            >
              {copy.secretsAllRegions}
            </button>
            {availableRegions.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setRegionFilter(reg)}
                className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  regionFilter === reg
                    ? 'bg-emerald-400 text-[#0B1018] border-emerald-300'
                    : 'bg-[#101826] text-slate-300 border-white/10 hover:border-white/25'
                }`}
              >
                {reg}
              </button>
            ))}
          </div>
        )}

        {uniqueFiltered.length === 0 ? (
          <div className="rounded-2xl bg-[#101826]/80 border border-white/10 p-8 text-center text-sm text-slate-400">
            {t.secretsEmpty}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleFiltered.map((item) => {
              const title = rtl ? item.titleAr || item.title : item.title;
              const desc = rtl ? item.descriptionAr || item.description : item.description;
              const stepsText = rtl ? item.unlockStepsAr || item.unlockSteps : item.unlockSteps;
              const numberedSteps = splitIntoNumberedSteps(stepsText || '', desc || '', rtl);
              const fallbackVisual = CATEGORY_FALLBACK_IMAGE[item.category] || './assets/items/item_secret_bunker.jpg';
              const rawImage = !failedImages[item.id] && item.imageUrl ? item.imageUrl : fallbackVisual;
              const resolvedImage = resolveRelativeAssetUrl(rawImage);

              return (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[#101826]/95 border border-white/10 hover:border-amber-400/35 overflow-hidden flex flex-col justify-between shadow-lg transition-colors"
                >
                  <div className="aspect-video w-full bg-slate-950 border-b border-white/10 overflow-hidden relative">
                    {failedFallbacks[item.id] ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#131d2e] via-[#0B1018] to-[#0f241c] px-4 text-center">
                        <div
                          className="w-11 h-11 rounded-2xl border border-white/15 flex items-center justify-center"
                          style={{ backgroundColor: `${themeTokens.accent}18`, color: themeTokens.accent }}
                        >
                          <IconOrbitalCompass2039 className="w-6 h-6" />
                        </div>
                        <span className="text-xs font-bold text-slate-200">
                          {formatGameCategoryLabel(item.category)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {t.fallbackVisualBadge}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={resolvedImage}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => {
                          if (!failedImages[item.id]) {
                            setFailedImages((prev) => ({ ...prev, [item.id]: true }));
                          } else {
                            setFailedFallbacks((prev) => ({ ...prev, [item.id]: true }));
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B1018]/75 via-transparent to-transparent" />
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span style={{ color: themeTokens.accent }}>
                          {formatGameCategoryLabel(item.category)} · {difficultyLabel(item.difficulty)}
                        </span>
                        {item.verified && (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>{t.secretsVerifiedTag}</span>
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">{title}</h3>

                      {desc && (
                        <div className="rounded-xl bg-[#0B1018]/80 border border-white/10 p-3 space-y-1">
                          <div className="text-[11px] font-bold text-amber-300">
                            {copy.secretsWhatIsPlace}
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">{desc}</p>
                        </div>
                      )}

                      <div className="rounded-xl bg-[#0B1018]/90 border border-white/10 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-emerald-300">
                          {copy.secretsAccessSteps}
                        </div>
                        <ol className="space-y-1.5">
                          {numberedSteps.map((step, sIdx) => (
                            <li key={sIdx} className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
                              <span className="w-5 h-5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[10px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                                {sIdx + 1}
                              </span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        X:{Math.round(item.x)} · Z:{Math.round(item.z)}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const targetMapId =
                              item.mapId || activeGame.maps?.[0]?.mapId || 'open_gta6';
                            const url = buildLocationShareUrl({
                              gameId: activeGame.id,
                              mapId: targetMapId,
                              x: item.x,
                              z: item.z,
                              markerId: item.id,
                              lang,
                            });
                            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                              void navigator.clipboard.writeText(url).catch(() => {});
                            }
                            setCopiedSpotId(item.id);
                            setTimeout(() => {
                              setCopiedSpotId((prev) => (prev === item.id ? null : prev));
                            }, 2000);
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                        >
                          {copiedSpotId === item.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="text-emerald-300">
                                {rtl ? 'تم النسخ' : 'Copied'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                              <span>{rtl ? 'نسخ رابط الموقع' : 'Copy Link'}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onViewOnMap({
                              mapId: item.mapId,
                              x: item.x,
                              z: item.z,
                              markerId: curatedSecrets.some((s) => s.id === item.id) ? undefined : item.id,
                            })
                          }
                          style={{
                            backgroundColor: themeTokens.accent,
                            color: themeTokens.accentContrast,
                            borderRadius: themeTokens.radiusControl,
                          }}
                          className="min-h-[34px] px-3 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer hover:brightness-105"
                        >
                          <IconCrosshairCoords2039 className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.secretsViewOnMap}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
            </div>
            {uniqueFiltered.length > visibleFiltered.length && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 36)}
                  style={{
                    borderColor: themeTokens.borderSubtle,
                    borderRadius: themeTokens.radiusControl,
                  }}
                  className="min-h-[40px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 border text-xs font-bold text-slate-100 cursor-pointer transition-colors"
                >
                  {rtl
                    ? `عرض المزيد (${uniqueFiltered.length - visibleFiltered.length} متبقي)`
                    : `Show more (${uniqueFiltered.length - visibleFiltered.length} remaining)`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

/* ---------- TAB 3: RECOMMENDED SETTINGS & PERFORMANCE ---------- */

interface SettingsGuideTabViewProps {
  activeGame: GameDefinition;
  lang: PlatformLocale;
  themeTokens: GameThemeTokens;
}

export const SettingsGuideTabView: React.FC<SettingsGuideTabViewProps> = ({
  activeGame,
  lang,
  themeTokens,
}) => {
  const rtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const [preset, setPreset] = useState<SettingsPresetKey>('max_fps');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const entries = activeGame.settingsGuide || [];
  const presets: Array<{ id: SettingsPresetKey; label: string }> = [
    { id: 'max_fps', label: t.settingsPresetMaxFps },
    { id: 'best_visuals', label: t.settingsPresetBestVisuals },
    { id: 'console', label: t.settingsPresetConsole },
    { id: 'low_spec', label: t.settingsPresetLowSpec },
  ];

  const groupLabel = (g: 'graphics' | 'sensitivity' | 'audio' | 'controls') => {
    if (g === 'sensitivity') return t.settingsGroupSensitivity;
    if (g === 'audio') return t.settingsGroupAudio;
    if (g === 'controls') return t.settingsGroupControls;
    return t.settingsGroupGraphics;
  };

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="flex-1 overflow-y-auto bg-[#070b11] px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-white">{t.settingsTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-400">{t.settingsSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-white/10">
            {presets.map((p) => {
              const active = preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreset(p.id)}
                  style={
                    active
                      ? { backgroundColor: themeTokens.accent, color: themeTokens.accentContrast }
                      : undefined
                  }
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active ? '' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {entries.map((entry) => {
            const label = rtl ? entry.labelAr || entry.label : entry.label;
            const explanation = rtl ? entry.explanationAr || entry.explanation : entry.explanation;
            const value = entry.presets[preset] || entry.presets.max_fps;
            const isCopied = copiedId === entry.id;

            return (
              <div
                key={entry.id}
                style={{
                  backgroundColor: themeTokens.surface,
                  borderColor: themeTokens.borderSubtle,
                  borderRadius: themeTokens.radiusCard,
                }}
                className="border p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider" style={{ color: themeTokens.accent }}>
                    {groupLabel(entry.group)}
                  </div>
                  <h3 className="text-sm font-bold text-white">{label}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{explanation}</p>
                </div>

                <div className="rounded-xl bg-slate-950/90 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold text-slate-100 tabular-nums">
                    {value}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(entry.id, `${label}: ${value}`)}
                    className="min-h-[30px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? t.settingsCopiedLabel : t.settingsCopyBtn}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ---------- TAB 4: GAME NEWS ---------- */

export const GameNewsTabView: React.FC<{
  activeGame: GameDefinition;
  newsItems: GameNewsItem[];
  games: GameDefinition[];
  lang: PlatformLocale;
  onOpenMaps: () => void;
  onOpenSecrets?: () => void;
  isOwner?: boolean;
  onAiRefreshNews?: () => Promise<void> | void;
  aiRefreshing?: boolean;
}> = ({
  activeGame,
  newsItems,
  games,
  lang,
  onOpenMaps,
  onOpenSecrets,
  isOwner = false,
  onAiRefreshNews,
  aiRefreshing = false,
}) => {
  const rtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const scopedItems = useMemo(
    () => newsItems.filter((n) => n.gameId === activeGame.id),
    [newsItems, activeGame.id],
  );

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="flex-1 overflow-y-auto bg-[#070b11] px-4 sm:px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-5">
        {isOwner && onAiRefreshNews && activeGame.id !== 'arma_reforger' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-emerald-200">
              {t.newsAiAgentReady}
            </span>
            <button
              type="button"
              disabled={aiRefreshing}
              onClick={() => void onAiRefreshNews()}
              className="min-h-[34px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {aiRefreshing ? t.newsAiUpdatingBtn : t.newsAiRefreshBtn}
              </span>
            </button>
          </div>
        )}
        {newsItems.length > 0 && (
          <NewsHeadlinesTicker
            items={scopedItems.length > 0 ? scopedItems : newsItems}
            games={games}
            locale={lang}
            onOpenGame={(_gid, targetTab) => {
              if (targetTab === 'secrets' && onOpenSecrets) {
                onOpenSecrets();
              } else {
                onOpenMaps();
              }
            }}
          />
        )}
        {scopedItems.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-8 text-center text-sm text-slate-400">
            {t.newsEmpty}
          </div>
        ) : (
          <NewsFeedSection
            items={scopedItems}
            games={games}
            locale={lang}
            fixedGameId={activeGame.id}
            variant="landing"
            onOpenGame={(_gid, targetTab) => {
              if (targetTab === 'secrets' && onOpenSecrets) {
                onOpenSecrets();
              } else {
                onOpenMaps();
              }
            }}
          />
        )}
      </div>
    </div>
  );
};

/* ---------- TAB 5: COMMUNITY Q&A HUB ---------- */

interface GameQaTabViewProps {
  activeGame: GameDefinition;
  questions: GameQuestionRecord[];
  lang: PlatformLocale;
  themeTokens: GameThemeTokens;
  user: User | null;
  helpfulVotedIds: string[];
  onAskQuestion: (questionText: string) => Promise<void> | void;
  onPostAnswer: (questionId: string, answerText: string) => Promise<void> | void;
  onUpvoteQuestion: (questionId: string) => Promise<void> | void;
  isOwner?: boolean;
  onAiDraftAnswer?: (question: GameQuestionRecord) => Promise<void> | void;
  aiDraftingId?: string | null;
}

export const GameQaTabView: React.FC<GameQaTabViewProps> = ({
  activeGame,
  questions,
  lang,
  themeTokens,
  helpfulVotedIds,
  onAskQuestion,
  onPostAnswer,
  onUpvoteQuestion,
  isOwner = false,
  onAiDraftAnswer,
  aiDraftingId = null,
}) => {
  const rtl = isRtlLocale(lang);
  const t = getPlatformText(lang);

  const [searchText, setSearchText] = useState('');
  const [questionDraft, setQuestionDraft] = useState('');
  const [answerDraftById, setAnswerDraftById] = useState<Record<string, string>>({});
  const [rateNotice, setRateNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filteredQuestions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return questions;
    return questions.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answers.some((a) => a.text.toLowerCase().includes(q)),
    );
  }, [questions, searchText]);

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = questionDraft.trim();
    if (clean.length < 5) return;
    const gate = checkBrowserSubmissionRateLimit(4, 60_000);
    if (!gate.allowed) {
      setRateNotice(`${t.qaCooldownNotice} (${gate.retryAfterSec}s)`);
      return;
    }
    setRateNotice(null);
    setBusy(true);
    try {
      await onAskQuestion(clean);
      setQuestionDraft('');
    } finally {
      setBusy(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent, qId: string) => {
    e.preventDefault();
    const clean = (answerDraftById[qId] || '').trim();
    if (clean.length < 3) return;
    const gate = checkBrowserSubmissionRateLimit(4, 60_000);
    if (!gate.allowed) {
      setRateNotice(`${t.qaCooldownNotice} (${gate.retryAfterSec}s)`);
      return;
    }
    setRateNotice(null);
    await onPostAnswer(qId, clean);
    setAnswerDraftById((prev) => ({ ...prev, [qId]: '' }));
  };

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="flex-1 overflow-y-auto bg-[#070b11] px-4 sm:px-6 py-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-white">{t.qaTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-400">{t.qaSubtitle}</p>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t.qaSearchPlaceholder}
              className="min-h-[38px] ps-9 pe-3 rounded-lg bg-slate-900 border border-white/10 text-xs text-white w-full sm:w-64 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Post Question Form */}
        <form
          onSubmit={(e) => void handleSubmitQuestion(e)}
          style={{
            backgroundColor: themeTokens.surface,
            borderColor: themeTokens.borderSubtle,
            borderRadius: themeTokens.radiusCard,
          }}
          className="border p-3.5 flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            maxLength={300}
            value={questionDraft}
            onChange={(e) => setQuestionDraft(e.target.value)}
            placeholder={t.qaAskPlaceholder}
            className="flex-1 min-h-[42px] px-3 rounded-lg bg-slate-950 border border-white/10 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            disabled={busy || questionDraft.trim().length < 5}
            style={{
              backgroundColor: themeTokens.accent,
              color: themeTokens.accentContrast,
              borderRadius: themeTokens.radiusControl,
            }}
            className="min-h-[42px] px-4 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>{t.qaAskBtn}</span>
          </button>
        </form>

        {rateNotice && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2 text-xs text-amber-200">
            {rateNotice}
          </div>
        )}

        {filteredQuestions.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-8 text-center text-sm text-slate-400">
            {t.qaEmpty}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredQuestions.map((item) => {
              const voted = helpfulVotedIds.includes(item.id);
              return (
                <article
                  key={item.id}
                  style={{
                    backgroundColor: themeTokens.surface,
                    borderColor: themeTokens.borderSubtle,
                    borderRadius: themeTokens.radiusCard,
                  }}
                  className="border p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] text-slate-400">{item.authorName}</div>
                      <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                        {item.question}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isOwner && onAiDraftAnswer && activeGame.id !== 'arma_reforger' && (
                        <button
                          type="button"
                          disabled={aiDraftingId === item.id}
                          onClick={() => void onAiDraftAnswer(item)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-bold text-sky-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {aiDraftingId === item.id ? t.qaAiDraftingBtn : t.qaAiAnswerBtn}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={voted}
                        onClick={() => void onUpvoteQuestion(item.id)}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 shrink-0 tabular-nums cursor-pointer disabled:opacity-60 ${
                          voted
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                            : 'bg-slate-950 hover:bg-slate-800 border-white/10 text-slate-300'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>
                          {t.qaHelpfulBtn} ({item.helpfulCount})
                        </span>
                      </button>
                    </div>
                  </div>

                  {item.answers.length > 0 && (
                    <div className="space-y-2 ps-3 border-s border-white/10">
                      {item.answers.map((ans) => (
                        <div
                          key={ans.id}
                          className="rounded-lg bg-slate-950/75 border border-white/10 p-2.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span className="font-bold text-slate-200">{ans.authorName}</span>
                            {ans.isVerified && (
                              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                <ShieldCheck className="w-3 h-3" />
                                <span>{t.qaVerifiedBadge}</span>
                              </span>
                            )}
                            {ans.isAiAssisted && (
                              <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                                <Sparkles className="w-3 h-3" />
                                <span>{t.qaAiBadge}</span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">{ans.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={(e) => void handleReplySubmit(e, item.id)} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={700}
                      value={answerDraftById[item.id] || ''}
                      onChange={(e) =>
                        setAnswerDraftById((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder={t.qaAnswerPlaceholder}
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-slate-950 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={(answerDraftById[item.id] || '').trim().length < 3}
                      className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-3 h-3" />
                      <span>{t.qaAnswerBtn}</span>
                    </button>
                  </form>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
