import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookmarkCheck,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Filter,
  Info,
  Link2,
  MapPin,
  MoreVertical,
  PanelRight,
  RotateCcw,
  Route as RouteIcon,
  Ruler,
  Settings,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';
import {
  AppCustomizationSettings,
  InterfaceVisibilitySettings,
  MapOverlaySettings,
} from '../types';
import {
  ExploreQuickUiSettings,
  GameThemeTokens,
  GameWorkspaceMode,
  PlatformLocale,
  QuickMenuCorner,
} from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import {
  getThemeCssVariables,
  resolveGameTheme,
} from '../services/gameThemeService';
import {
  MAX_SCALE,
  MIN_SCALE,
  setWidgetLayout,
  useWidgetLayout,
} from '../services/widgetLayout';
import { TRANSLATIONS } from '../i18n/tacticalTranslations';
import { LanguageSelector } from './LanguageSelector';

interface ThreeDotMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  /** Workspace mode separation: Arma tactical FCS vs open-world community explore */
  mode?: GameWorkspaceMode;
  gameName?: string;
  themeTokens?: GameThemeTokens;
  platformLang?: PlatformLocale;
  onSelectPlatformLang?: (next: PlatformLocale) => void;
  /** Common Display Mode & Action Callbacks */
  onQuickMapOnly: () => void;
  onQuickShowAll: () => void;
  onQuickRestoreDefault: () => void;
  onToggleRuler: () => void;
  isRulerActive: boolean;
  onFitMission: () => void;
  lang: 'en' | 'ar';
  /** Arma Reforger Tactical Props (optional in Explore mode) */
  settings?: AppCustomizationSettings;
  onUpdateSettings?: (updated: Partial<AppCustomizationSettings>) => void;
  onOpenFullSettings?: () => void;
  onToggleFcs?: () => void;
  isFcsOpen?: boolean;
  onToggleWeather?: () => void;
  isWeatherOpen?: boolean;
  onToggleLang?: () => void;
  onOpenMortarInfo?: () => void;
  onOpenDiagnostics?: () => void;
  onOpenHelp?: () => void;
  failedTiles?: number;
  overlays?: MapOverlaySettings;
  onUpdateOverlays?: (patch: Partial<MapOverlaySettings>) => void;
  storageAllowed?: boolean;
  onSetStorage?: (allow: boolean) => void;
  /** Explore / Iframe Workspace Props */
  exploreUi?: ExploreQuickUiSettings;
  onUpdateExploreUi?: (patch: Partial<ExploreQuickUiSettings>) => void;
  isExploreFiltersOpen?: boolean;
  onToggleExploreFilters?: () => void;
  isMyMarkersOnly?: boolean;
  onToggleMyMarkers?: () => void;
  isExploreRoutesOpen?: boolean;
  onToggleExploreRoutes?: () => void;
  isExploreScoresOpen?: boolean;
  onToggleExploreScores?: () => void;
  onAiUpdateNow?: () => Promise<void> | void;
  aiUpdateBusy?: boolean;
  onAutoImportUrl?: (url: string) => Promise<void> | void;
  urlImportBusy?: boolean;
  isIframeWorkspace?: boolean;
  hasPortalTabs?: boolean;
  /** Owner-only quick actions (hidden for public visitors and Arma workspace) */
  isOwner?: boolean;
  onOwnerFetchSecrets?: () => void;
  isOwnerFetchBusy?: boolean;
  onOwnerOpenUrlImport?: () => void;
}

interface SwitchRowProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
  accentColor: string;
  controlRadius: string;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  label,
  checked,
  onToggle,
  accentColor,
  controlRadius,
}) => (
  <button
    type="button"
    onClick={onToggle}
    style={{ borderRadius: controlRadius }}
    className="w-full min-h-[40px] px-2.5 py-2 bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2 text-start transition-colors cursor-pointer"
  >
    <span className="text-xs text-slate-200 font-medium truncate">{label}</span>
    <span
      dir="ltr"
      style={checked ? { backgroundColor: accentColor } : undefined}
      className={`w-9 h-5 rounded-full p-0.5 flex items-center shrink-0 transition-colors ${
        checked ? 'justify-end' : 'bg-slate-700 justify-start'
      }`}
    >
      <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
    </span>
  </button>
);

const CompassControlRow: React.FC<{
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
  isAr: boolean;
  accentColor: string;
  controlRadius: string;
}> = ({ label, on, onChange, isAr, accentColor, controlRadius }) => {
  const layout = useWidgetLayout('compass');
  const pct = Math.round(layout.scale * 100);

  return (
    <div
      style={{ borderRadius: controlRadius }}
      className="px-2.5 py-2 bg-white/[0.03] border border-white/10 space-y-2"
    >
      <button
        type="button"
        onClick={() => onChange(!on)}
        className="w-full flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className="text-xs text-slate-200 font-semibold">{label}</span>
        <span
          dir="ltr"
          style={on ? { backgroundColor: accentColor } : undefined}
          className={`w-9 h-5 rounded-full p-0.5 flex items-center shrink-0 transition-colors ${
            on ? 'justify-end' : 'bg-slate-700 justify-start'
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
        </span>
      </button>

      {on && (
        <div className="flex items-center gap-2 pt-0.5" dir="ltr">
          <span className="text-[11px] text-slate-400 shrink-0">
            {isAr ? 'الحجم:' : 'Size:'}
          </span>
          <input
            type="range"
            min={MIN_SCALE}
            max={MAX_SCALE}
            step={0.05}
            value={layout.scale}
            onChange={(e) => setWidgetLayout('compass', { scale: Number(e.target.value) })}
            style={{ accentColor }}
            className="flex-1 cursor-pointer"
          />
          <span className="text-[11px] font-mono tabular-nums text-slate-200 w-10 text-end">
            {pct}%
          </span>
          <button
            type="button"
            onClick={() => setWidgetLayout('compass', { scale: 1 })}
            aria-label={isAr ? 'استعادة حجم البوصلة 100%' : 'Reset compass size to 100%'}
            title={isAr ? 'استعادة الحجم الافتراضي (100%)' : 'Reset size (100%)'}
            className="min-w-[28px] min-h-[28px] rounded bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};

export const ThreeDotMenu: React.FC<ThreeDotMenuProps> = ({
  isOpen,
  onToggle,
  onClose,
  mode = 'tactical_fcs',
  gameName,
  themeTokens,
  platformLang,
  onSelectPlatformLang,
  onQuickMapOnly,
  onQuickShowAll,
  onQuickRestoreDefault,
  onToggleRuler,
  isRulerActive,
  onFitMission,
  lang,
  settings,
  onUpdateSettings,
  onOpenFullSettings,
  onToggleFcs,
  isFcsOpen = false,
  onToggleWeather,
  isWeatherOpen = false,
  onToggleLang,
  onOpenMortarInfo,
  onOpenDiagnostics,
  onOpenHelp,
  failedTiles = 0,
  overlays,
  onUpdateOverlays,
  storageAllowed,
  onSetStorage,
  exploreUi,
  onUpdateExploreUi,
  isExploreFiltersOpen = false,
  onToggleExploreFilters,
  isMyMarkersOnly = false,
  onToggleMyMarkers,
  isExploreRoutesOpen = false,
  onToggleExploreRoutes,
  isExploreScoresOpen = false,
  onToggleExploreScores,
  onAiUpdateNow,
  aiUpdateBusy = false,
  onAutoImportUrl,
  urlImportBusy = false,
  isIframeWorkspace = false,
  hasPortalTabs = false,
  isOwner = false,
  onOwnerFetchSecrets,
  isOwnerFetchBusy = false,
  onOwnerOpenUrlImport,
}) => {
  const effectiveLocale: PlatformLocale = platformLang || lang;
  const pt = getPlatformText(effectiveLocale);
  const t = TRANSLATIONS[lang];
  const isRtl = isRtlLocale(effectiveLocale);
  const isAr = lang === 'ar' || effectiveLocale === 'ar';
  const isArma = mode === 'tactical_fcs';

  const resolvedTheme = useMemo(
    () =>
      themeTokens ||
      resolveGameTheme({
        id: isArma ? 'arma_reforger' : 'gta6',
        mode,
      }),
    [themeTokens, isArma, mode],
  );
  const themeVars = useMemo(() => getThemeCssVariables(resolvedTheme), [resolvedTheme]);

  // Confirmation state for accidental-tap protection on Restore Defaults
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [urlImportOpen, setUrlImportOpen] = useState(false);
  const [urlImportInput, setUrlImportInput] = useState('');
  const [urlImportError, setUrlImportError] = useState<string | null>(null);

  // Collapsible Accordion state: Map Elements open by default; Bars & Button Position collapsed to keep mobile uncluttered
  const [openMapGroup, setOpenMapGroup] = useState(true);
  const [openBarsGroup, setOpenBarsGroup] = useState(false);
  const [openPosGroup, setOpenPosGroup] = useState(false);

  const v = settings?.visibility;
  const pos: QuickMenuCorner = isArma
    ? v?.menuButtonPosition || 'top-right'
    : exploreUi?.menuButtonPosition || 'top-right';

  const exploreTopOffset = isArma
    ? v?.showHeader
      ? 'top-[74px] sm:top-[78px]'
      : 'top-[72px] sm:top-[76px]'
    : hasPortalTabs
      ? exploreUi?.showTopBar !== false
        ? 'top-[116px] sm:top-[120px]'
        : 'top-[62px] sm:top-[66px]'
      : 'top-[68px] sm:top-[72px]';

  const posClasses: Record<QuickMenuCorner, string> = {
    'top-right': `${exploreTopOffset} right-3 sm:right-4`,
    'top-left': `${exploreTopOffset} left-3 sm:left-4`,
    'bottom-right': isArma ? 'bottom-36 right-3 sm:bottom-4 sm:right-4' : 'bottom-20 right-3 sm:bottom-20 sm:right-4',
    'bottom-left': isArma ? 'bottom-36 left-3 sm:bottom-4 sm:left-4' : 'bottom-20 left-3 sm:bottom-20 sm:left-4',
  };

  const size = isArma ? v?.menuButtonSize || 'md' : exploreUi?.menuButtonSize || 'md';
  const sizeClasses = {
    sm: 'w-9 h-9 p-1.5',
    md: 'w-11 h-11 p-2.5',
    lg: 'w-12 h-12 p-3',
  }[size];
  const iconSizes = {
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-6 h-6',
  }[size];

  const updateArmaVis = (key: keyof InterfaceVisibilitySettings, val: unknown) => {
    if (!onUpdateSettings || !v) return;
    onUpdateSettings({
      visibility: {
        ...v,
        [key]: val,
      },
    });
  };

  const updateExploreCorner = (nextPos: QuickMenuCorner) => {
    if (isArma) {
      updateArmaVis('menuButtonPosition', nextPos);
    } else if (onUpdateExploreUi) {
      onUpdateExploreUi({ menuButtonPosition: nextPos });
    }
  };

  const updateButtonSize = (nextSize: 'sm' | 'md' | 'lg') => {
    if (isArma) {
      updateArmaVis('menuButtonSize', nextSize);
    } else if (onUpdateExploreUi) {
      onUpdateExploreUi({ menuButtonSize: nextSize });
    }
  };

  const handleLanguageChange = (next: PlatformLocale) => {
    if (onSelectPlatformLang) {
      onSelectPlatformLang(next);
      return;
    }
    if (onToggleLang && ((next === 'ar') !== (lang === 'ar'))) {
      onToggleLang();
    }
  };

  const headerTitle = gameName
    ? `${pt.qcTitle} · ${gameName}`
    : `${pt.qcTitle} · ${isArma ? 'Arma Reforger' : 'Explore'}`;

  return (
    <>
      {/* Unified Corner Floating Trigger Button */}
      <div
        style={themeVars}
        className={`fixed z-[1045] ${posClasses[pos]} pointer-events-auto`}
      >
        <button
          type="button"
          onClick={() => {
            setConfirmRestore(false);
            onToggle();
          }}
          style={{
            backgroundColor: resolvedTheme.surfaceElevated,
            borderColor: resolvedTheme.border,
            color: resolvedTheme.accent,
            borderRadius: isArma ? resolvedTheme.radiusControl : '9999px',
            boxShadow: resolvedTheme.cardShadow,
          }}
          className={`${sizeClasses} border backdrop-blur-md flex items-center justify-center transition-transform duration-150 active:scale-95 hover:brightness-110 focus:outline-none focus-visible:ring-2 cursor-pointer`}
          title={pt.qcTitle}
          aria-label={pt.qcTitle}
          aria-expanded={isOpen}
        >
          {isOpen ? <X className={iconSizes} /> : <MoreVertical className={iconSizes} />}
        </button>

        {!isOpen && isArma && failedTiles > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center pointer-events-none">
            {failedTiles > 9 ? '9+' : failedTiles}
          </span>
        )}
      </div>

      {/* Floating Quick Tactical Control Drawer */}
      {isOpen && (
        <div
          style={themeVars}
          className="fixed inset-0 z-[1055] bg-slate-950/50 backdrop-blur-xs flex items-start justify-end p-2 sm:p-4 overflow-y-auto"
          onClick={onClose}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            dir={isRtl ? 'rtl' : 'ltr'}
            data-double-frame={resolvedTheme.isDoubleFrame ? 'true' : undefined}
            data-tactical-grid={resolvedTheme.isTacticalGrid ? 'true' : undefined}
            style={{
              backgroundColor: resolvedTheme.surface,
              borderColor: resolvedTheme.border,
              borderRadius: resolvedTheme.radiusDrawer,
              boxShadow: resolvedTheme.cardShadow,
            }}
            className="game-theme-card w-full max-w-sm sm:max-w-md border backdrop-blur-xl text-slate-200 overflow-hidden mt-12 sm:mt-14 max-h-[85vh] flex flex-col"
          >
            {/* Header: Game Icon + Title + Single Synced 5-Lang Switcher + Close */}
            <div
              style={{
                backgroundColor: resolvedTheme.surfaceElevated,
                borderColor: resolvedTheme.borderSubtle,
              }}
              className="px-3.5 py-3 border-b flex items-center justify-between gap-2 shrink-0"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  style={{
                    backgroundColor: resolvedTheme.surfaceTint,
                    borderColor: resolvedTheme.border,
                    color: resolvedTheme.accent,
                    borderRadius: resolvedTheme.radiusControl,
                  }}
                  className="w-8 h-8 border flex items-center justify-center shrink-0"
                >
                  {isArma ? <Crosshair className="w-4 h-4" /> : <Compass className="w-4 h-4" />}
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                  {headerTitle}
                </h3>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <LanguageSelector
                  locale={effectiveLocale}
                  onChange={handleLanguageChange}
                  compact
                />
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.visibility.closeMenu}
                  title={t.visibility.closeMenu}
                  style={{ borderRadius: resolvedTheme.radiusControl }}
                  className="min-w-[38px] min-h-[38px] bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-3.5 space-y-4 overflow-y-auto flex-1">
              {/* 1. Quick Display Modes (Always Open) */}
              <section className="space-y-2">
                <div className="text-[11px] font-bold text-slate-400">
                  {pt.qcDisplayModesTitle}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onQuickShowAll();
                      onClose();
                    }}
                    style={{
                      borderRadius: resolvedTheme.radiusControl,
                      borderColor: resolvedTheme.border,
                      backgroundColor: resolvedTheme.surfaceTint,
                    }}
                    className="min-h-[40px] px-2.5 py-2 border text-xs font-bold text-white hover:brightness-110 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-all"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" style={{ color: resolvedTheme.accent }} />
                    <span className="truncate">{pt.qcFullViewBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onQuickMapOnly();
                      onClose();
                    }}
                    style={{ borderRadius: resolvedTheme.radiusControl }}
                    className="min-h-[40px] px-2.5 py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/15 text-xs font-bold text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <EyeOff className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span className="truncate">{pt.qcCleanMapBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmRestore((prev) => !prev)}
                    style={{ borderRadius: resolvedTheme.radiusControl }}
                    className="min-h-[40px] px-2.5 py-2 bg-white/[0.02] hover:bg-white/[0.07] border border-white/10 text-xs font-semibold text-slate-300 hover:text-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{pt.qcRestoreDefaultBtn}</span>
                  </button>
                </div>

                {/* Single-line accidental-reset confirmation bar */}
                {confirmRestore && (
                  <div
                    style={{
                      borderRadius: resolvedTheme.radiusControl,
                      borderColor: resolvedTheme.border,
                      backgroundColor: resolvedTheme.surfaceElevated,
                    }}
                    className="px-3 py-2 border flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-slate-200 truncate">
                      {pt.qcRestoreConfirmPrompt}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onQuickRestoreDefault();
                          setConfirmRestore(false);
                          onClose();
                        }}
                        style={{
                          backgroundColor: resolvedTheme.accent,
                          color: resolvedTheme.accentContrast,
                          borderRadius: resolvedTheme.radiusControl,
                        }}
                        className="min-h-[30px] px-2.5 font-bold cursor-pointer"
                      >
                        {pt.qcYes}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRestore(false)}
                        style={{ borderRadius: resolvedTheme.radiusControl }}
                        className="min-h-[30px] px-2.5 bg-white/10 hover:bg-white/15 text-slate-200 font-semibold cursor-pointer"
                      >
                        {pt.qcCancel}
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* 2. Instant Mission Tools (Always Open, strictly separated by game mode) */}
              <section
                style={{ borderColor: resolvedTheme.borderSubtle }}
                className="border-t pt-3.5 space-y-2.5"
              >
                <div className="text-[11px] font-bold text-slate-400">
                  {pt.qcToolsTitle}
                </div>

                {isArma ? (
                  <>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleFcs?.();
                          onClose();
                        }}
                        style={{
                          borderRadius: resolvedTheme.radiusControl,
                          ...(isFcsOpen
                            ? {
                                backgroundColor: resolvedTheme.accent,
                                color: resolvedTheme.accentContrast,
                                borderColor: resolvedTheme.accent,
                              }
                            : { borderColor: 'rgba(255,255,255,0.12)' }),
                        }}
                        className={`min-h-[42px] px-3 border flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                          isFcsOpen ? '' : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-100'
                        }`}
                      >
                        <Crosshair
                          className="w-4 h-4 shrink-0"
                          style={!isFcsOpen ? { color: resolvedTheme.accent } : undefined}
                        />
                        <span className="truncate">
                          {isAr ? 'لوحة الحاسبة' : 'FCS Calculator'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onToggleRuler();
                          onClose();
                        }}
                        style={{ borderRadius: resolvedTheme.radiusControl }}
                        className={`min-h-[42px] px-3 border flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                          isRulerActive
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/12 text-slate-100'
                        }`}
                      >
                        <Ruler
                          className={`w-4 h-4 shrink-0 ${
                            isRulerActive ? 'text-slate-950' : 'text-amber-400'
                          }`}
                        />
                        <span className="truncate">
                          {isAr ? 'مسطرة القياس' : 'Distance Ruler'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={onToggleWeather}
                        style={{
                          borderRadius: resolvedTheme.radiusControl,
                          ...(isWeatherOpen
                            ? {
                                backgroundColor: resolvedTheme.accent,
                                color: resolvedTheme.accentContrast,
                                borderColor: resolvedTheme.accent,
                              }
                            : { borderColor: 'rgba(255,255,255,0.12)' }),
                        }}
                        className={`min-h-[42px] px-3 border flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                          isWeatherOpen ? '' : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-100'
                        }`}
                      >
                        <Wind className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {isAr ? 'رصد الرياح' : 'Wind HUD'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onFitMission();
                          onClose();
                        }}
                        style={{ borderRadius: resolvedTheme.radiusControl }}
                        className="min-h-[42px] px-3 border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-slate-100 flex items-center gap-2 font-semibold transition-colors cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 shrink-0 text-slate-300" />
                        <span className="truncate">
                          {isAr ? 'توسيط المهمة' : 'Center Mission'}
                        </span>
                      </button>
                    </div>

                    {/* Arma Reference & Help Strip */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-slate-400 block">
                        {pt.qcReferenceLabel}
                      </span>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        {onOpenMortarInfo && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenMortarInfo();
                            }}
                            style={{
                              borderRadius: resolvedTheme.radiusControl,
                              borderColor: resolvedTheme.border,
                              backgroundColor: resolvedTheme.surfaceTint,
                            }}
                            className="min-h-[38px] px-2 border text-slate-100 hover:brightness-110 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <BookOpen
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: resolvedTheme.accent }}
                            />
                            <span className="truncate">
                              {isAr ? 'دليل الهاون' : 'Mortars'}
                            </span>
                          </button>
                        )}

                        {onOpenDiagnostics && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenDiagnostics();
                            }}
                            style={{ borderRadius: resolvedTheme.radiusControl }}
                            className={`min-h-[38px] px-2 border font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                              failedTiles > 0
                                ? 'border-red-500/60 bg-red-950/60 text-red-200'
                                : 'border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200'
                            }`}
                          >
                            <Activity className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {isAr ? 'تشخيص' : 'Status'}
                            </span>
                            {failedTiles > 0 && (
                              <span className="font-mono text-[10px] tabular-nums">
                                ({failedTiles})
                              </span>
                            )}
                          </button>
                        )}

                        {onOpenFullSettings && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenFullSettings();
                            }}
                            style={{ borderRadius: resolvedTheme.radiusControl }}
                            className="min-h-[38px] px-2 border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Settings className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {isAr ? 'إعدادات' : 'Settings'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Exploration Games Tools (GTA 6, RDR2, Elden Ring, Custom Maps) */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleExploreFilters?.();
                          onClose();
                        }}
                        style={{
                          borderRadius: resolvedTheme.radiusControl,
                          ...(isExploreFiltersOpen
                            ? {
                                backgroundColor: resolvedTheme.accent,
                                color: resolvedTheme.accentContrast,
                                borderColor: resolvedTheme.accent,
                              }
                            : { borderColor: 'rgba(255,255,255,0.12)' }),
                        }}
                        className={`min-h-[42px] px-3 border flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                          isExploreFiltersOpen
                            ? ''
                            : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-100'
                        }`}
                      >
                        <Filter
                          className="w-4 h-4 shrink-0"
                          style={!isExploreFiltersOpen ? { color: resolvedTheme.accent } : undefined}
                        />
                        <span className="truncate">{pt.qcFilterMarkersBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onToggleRuler();
                          onClose();
                        }}
                        style={{
                          borderRadius: resolvedTheme.radiusControl,
                          ...(isRulerActive
                            ? {
                                backgroundColor: resolvedTheme.accent,
                                color: resolvedTheme.accentContrast,
                                borderColor: resolvedTheme.accent,
                              }
                            : { borderColor: 'rgba(255,255,255,0.12)' }),
                        }}
                        className={`min-h-[42px] px-3 border flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                          isRulerActive
                            ? ''
                            : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-100'
                        }`}
                      >
                        <Ruler className="w-4 h-4 shrink-0" />
                        <span className="truncate">{pt.qcDistanceRulerBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onFitMission();
                          onClose();
                        }}
                        style={{ borderRadius: resolvedTheme.radiusControl }}
                        className="min-h-[42px] px-3 border border-white/12 bg-white/[0.04] hover:bg-white/[0.08] text-slate-100 flex items-center gap-2 font-semibold transition-colors cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 shrink-0 text-slate-300" />
                        <span className="truncate">{pt.qcCenterMapBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onToggleMyMarkers?.();
                          onClose();
                        }}
                        style={{
                          borderRadius: resolvedTheme.radiusControl,
                          ...(isMyMarkersOnly
                            ? {
                                backgroundColor: resolvedTheme.accent,
                                color: resolvedTheme.accentContrast,
                                borderColor: resolvedTheme.accent,
                              }
                            : { borderColor: 'rgba(255,255,255,0.12)' }),
                        }}
                        className={`min-h-[42px] px-3 border flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                          isMyMarkersOnly
                            ? ''
                            : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-100'
                        }`}
                      >
                        <BookmarkCheck className="w-4 h-4 shrink-0" />
                        <span className="truncate">{pt.qcMyMarkersBtn}</span>
                      </button>
                    </div>

                    {/* Explore Helper Row */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-slate-400 block">
                        {pt.qcReferenceLabel}
                      </span>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            onToggleExploreRoutes?.();
                            onClose();
                          }}
                          style={{
                            borderRadius: resolvedTheme.radiusControl,
                            ...(isExploreRoutesOpen
                              ? {
                                  borderColor: resolvedTheme.accent,
                                  backgroundColor: resolvedTheme.surfaceTint,
                                }
                              : { borderColor: 'rgba(255,255,255,0.12)' }),
                          }}
                          className="min-h-[38px] px-2.5 border bg-white/[0.03] hover:bg-white/[0.08] text-slate-100 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RouteIcon
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: resolvedTheme.accent }}
                          />
                          <span className="truncate">{pt.qcRoutesToolBtn}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onToggleExploreScores?.();
                            onClose();
                          }}
                          style={{
                            borderRadius: resolvedTheme.radiusControl,
                            ...(isExploreScoresOpen
                              ? {
                                  borderColor: resolvedTheme.accent,
                                  backgroundColor: resolvedTheme.surfaceTint,
                                }
                              : { borderColor: 'rgba(255,255,255,0.12)' }),
                          }}
                          className="min-h-[38px] px-2.5 border bg-white/[0.03] hover:bg-white/[0.08] text-slate-100 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                          <span className="truncate">{pt.qcExplorersToolBtn}</span>
                        </button>
                      </div>

                      {isOwner &&
                        !isArma &&
                        (onOwnerFetchSecrets ||
                          onAiUpdateNow ||
                          onAutoImportUrl ||
                          onOwnerOpenUrlImport) && (
                          <div className="space-y-2 pt-2 border-t border-white/10">
                            <div className="grid grid-cols-1 gap-2 text-xs">
                              {onOwnerFetchSecrets && (
                                <button
                                  type="button"
                                  disabled={isOwnerFetchBusy}
                                  onClick={() => {
                                    onOwnerFetchSecrets();
                                    onClose();
                                  }}
                                  style={{ borderRadius: resolvedTheme.radiusControl }}
                                  className="min-h-[38px] px-3 border border-emerald-400/35 bg-emerald-950/35 hover:bg-emerald-950/55 text-emerald-200 font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
                                >
                                  <Sparkles
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isOwnerFetchBusy ? 'animate-spin' : ''
                                    }`}
                                  />
                                  <span className="truncate">
                                    {isOwnerFetchBusy
                                      ? pt.secretsScanningBtn
                                      : pt.secretsScanNewBtn}
                                  </span>
                                </button>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {onAiUpdateNow && (
                                  <button
                                    type="button"
                                    disabled={aiUpdateBusy}
                                    onClick={() => {
                                      void onAiUpdateNow();
                                      onClose();
                                    }}
                                    style={{ borderRadius: resolvedTheme.radiusControl }}
                                    className="min-h-[38px] px-3 border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">
                                      {aiUpdateBusy
                                        ? isAr
                                          ? 'جاري التحديث...'
                                          : 'Updating...'
                                        : isAr
                                          ? 'تحديث الآن بالذكاء الاصطناعي'
                                          : 'AI Update Now'}
                                    </span>
                                  </button>
                                )}

                                {(onAutoImportUrl || onOwnerOpenUrlImport) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onAutoImportUrl) {
                                        setUrlImportOpen((v) => !v);
                                        setUrlImportError(null);
                                      } else if (onOwnerOpenUrlImport) {
                                        onOwnerOpenUrlImport();
                                        onClose();
                                      }
                                    }}
                                    style={{ borderRadius: resolvedTheme.radiusControl }}
                                    className={`min-h-[38px] px-3 border font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                                      urlImportOpen
                                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                        : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-slate-100'
                                    }`}
                                  >
                                    <Link2 className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                                    <span className="truncate">
                                      {isAr ? 'الاستيراد التلقائي من رابط' : 'Auto-Import URL'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {urlImportOpen && onAutoImportUrl && (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const clean = urlImportInput.trim();
                                  if (!clean || urlImportBusy) return;
                                  setUrlImportError(null);
                                  try {
                                    await onAutoImportUrl(clean);
                                    setUrlImportInput('');
                                    setUrlImportOpen(false);
                                    onClose();
                                  } catch (err) {
                                    setUrlImportError(
                                      err instanceof Error
                                        ? err.message
                                        : isAr
                                          ? 'تعذر الاستيراد التلقائي من الرابط.'
                                          : 'Failed to auto-import URL.',
                                    );
                                  }
                                }}
                                className="space-y-2 rounded-xl border border-white/10 bg-slate-950/75 p-2.5"
                              >
                                <input
                                  type="url"
                                  required
                                  dir="ltr"
                                  value={urlImportInput}
                                  onChange={(e) => setUrlImportInput(e.target.value)}
                                  placeholder="https://www.google.com/url?q=https://..."
                                  className="w-full min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                                />
                                {urlImportError && (
                                  <p className="text-[11px] text-rose-300">{urlImportError}</p>
                                )}
                                <button
                                  type="submit"
                                  disabled={urlImportBusy || !urlImportInput.trim()}
                                  className="w-full min-h-[34px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {urlImportBusy
                                    ? isAr
                                      ? 'جاري الاستيراد...'
                                      : 'Importing...'
                                    : isAr
                                      ? 'فك الرابط واستيراد'
                                      : 'Unwrap & Import'}
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                    </div>
                  </>
                )}
              </section>

              {/* 3. Accordion Interface Customization (A open, B & C collapsed by default) */}
              <section
                style={{ borderColor: resolvedTheme.borderSubtle }}
                className="border-t pt-3.5 space-y-2"
              >
                <div className="text-[11px] font-bold text-slate-400">
                  {pt.qcCustomizeTitle}
                </div>

                {/* Group A: Map & Navigation Elements (Expanded by default) */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenMapGroup((p) => !p)}
                    aria-expanded={openMapGroup}
                    style={{ borderRadius: resolvedTheme.radiusControl }}
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 flex items-center justify-between text-xs font-bold text-white cursor-pointer"
                  >
                    <span className="truncate">{pt.qcGroupMapElements}</span>
                    {openMapGroup ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {openMapGroup && (
                    <div className="space-y-1.5 pt-0.5">
                      {isArma && v ? (
                        <>
                          {overlays && onUpdateOverlays && (
                            <CompassControlRow
                              label={isAr ? 'البوصلة التكتيكية' : 'Tactical Compass'}
                              on={!!overlays.showCompass}
                              onChange={(val) => onUpdateOverlays({ showCompass: val })}
                              isAr={isAr}
                              accentColor={resolvedTheme.accent}
                              controlRadius={resolvedTheme.radiusControl}
                            />
                          )}
                          <SwitchRow
                            label={t.visibility.showZoomControls}
                            checked={!!v.showZoomControls}
                            onToggle={() => updateArmaVis('showZoomControls', !v.showZoomControls)}
                            accentColor={resolvedTheme.accent}
                            controlRadius={resolvedTheme.radiusControl}
                          />
                          <SwitchRow
                            label={t.visibility.showBottomCoordinatesHud}
                            checked={!!v.showBottomCoordinatesHud}
                            onToggle={() =>
                              updateArmaVis(
                                'showBottomCoordinatesHud',
                                !v.showBottomCoordinatesHud,
                              )
                            }
                            accentColor={resolvedTheme.accent}
                            controlRadius={resolvedTheme.radiusControl}
                          />
                          <SwitchRow
                            label={t.visibility.showMapTypeSelector}
                            checked={!!v.showMapTypeSelector}
                            onToggle={() =>
                              updateArmaVis('showMapTypeSelector', !v.showMapTypeSelector)
                            }
                            accentColor={resolvedTheme.accent}
                            controlRadius={resolvedTheme.radiusControl}
                          />
                          {onSetStorage && (
                            <SwitchRow
                              label={
                                isAr
                                  ? 'حفظ إعدادات أرما على المتصفح'
                                  : 'Save Arma Settings Locally'
                              }
                              checked={!!storageAllowed}
                              onToggle={() => onSetStorage(!storageAllowed)}
                              accentColor={resolvedTheme.accent}
                              controlRadius={resolvedTheme.radiusControl}
                            />
                          )}
                        </>
                      ) : exploreUi && onUpdateExploreUi ? (
                        <>
                          {!isIframeWorkspace && (
                            <SwitchRow
                              label={pt.qcShowZoomControls}
                              checked={exploreUi.showZoomControls}
                              onToggle={() =>
                                onUpdateExploreUi({
                                  showZoomControls: !exploreUi.showZoomControls,
                                })
                              }
                              accentColor={resolvedTheme.accent}
                              controlRadius={resolvedTheme.radiusControl}
                            />
                          )}
                          <SwitchRow
                            label={pt.qcShowFilterBar}
                            checked={exploreUi.showFilterBar}
                            onToggle={() =>
                              onUpdateExploreUi({ showFilterBar: !exploreUi.showFilterBar })
                            }
                            accentColor={resolvedTheme.accent}
                            controlRadius={resolvedTheme.radiusControl}
                          />
                          {!isIframeWorkspace && (
                            <SwitchRow
                              label={pt.qcShowRoutesBar}
                              checked={exploreUi.showRoutesBar}
                              onToggle={() =>
                                onUpdateExploreUi({ showRoutesBar: !exploreUi.showRoutesBar })
                              }
                              accentColor={resolvedTheme.accent}
                              controlRadius={resolvedTheme.radiusControl}
                            />
                          )}
                          <SwitchRow
                            label={pt.qcShowBottomBar}
                            checked={exploreUi.showBottomControls}
                            onToggle={() =>
                              onUpdateExploreUi({
                                showBottomControls: !exploreUi.showBottomControls,
                              })
                            }
                            accentColor={resolvedTheme.accent}
                            controlRadius={resolvedTheme.radiusControl}
                          />
                        </>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Group B: Bars & Panels (Collapsed by default to cut mobile scroll) */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenBarsGroup((p) => !p)}
                    aria-expanded={openBarsGroup}
                    style={{ borderRadius: resolvedTheme.radiusControl }}
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 flex items-center justify-between text-xs font-bold text-white cursor-pointer"
                  >
                    <span className="truncate">{pt.qcGroupBarsPanels}</span>
                    {openBarsGroup ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {openBarsGroup && (
                    <div className="space-y-1.5 pt-0.5">
                      {isArma && v ? (
                        <>
                          {(
                            [
                              { key: 'showHeader', label: t.visibility.showHeader },
                              { key: 'showTerrainTabs', label: t.visibility.showTerrainTabs },
                              { key: 'showMobileTabs', label: t.visibility.showMobileTabs },
                              {
                                key: 'showLiveSolutionPill',
                                label: t.visibility.showLiveSolutionPill,
                              },
                              { key: 'showMarkerControls', label: t.visibility.showMarkerControls },
                              { key: 'showMapTools', label: t.visibility.showMapTools },
                            ] as Array<{
                              key: keyof InterfaceVisibilitySettings;
                              label: string;
                            }>
                          ).map((item) => (
                            <SwitchRow
                              key={item.key}
                              label={item.label}
                              checked={!!v[item.key]}
                              onToggle={() => updateArmaVis(item.key, !v[item.key])}
                              accentColor={resolvedTheme.accent}
                              controlRadius={resolvedTheme.radiusControl}
                            />
                          ))}
                          {onOpenHelp && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenHelp();
                              }}
                              style={{ borderRadius: resolvedTheme.radiusControl }}
                              className="w-full min-h-[38px] px-2.5 bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2 cursor-pointer"
                            >
                              <Info className="w-3.5 h-3.5 text-slate-400" />
                              <span>{isAr ? 'دليل الاستخدام والمساعدة' : 'Help & Manual'}</span>
                            </button>
                          )}
                        </>
                      ) : exploreUi && onUpdateExploreUi ? (
                        <>
                          <SwitchRow
                            label={pt.qcShowTopBar}
                            checked={exploreUi.showTopBar}
                            onToggle={() =>
                              onUpdateExploreUi({ showTopBar: !exploreUi.showTopBar })
                            }
                            accentColor={resolvedTheme.accent}
                            controlRadius={resolvedTheme.radiusControl}
                          />
                          {isIframeWorkspace && (
                            <SwitchRow
                              label={pt.qcShowCompanionDrawer}
                              checked={exploreUi.showCompanionDrawer}
                              onToggle={() =>
                                onUpdateExploreUi({
                                  showCompanionDrawer: !exploreUi.showCompanionDrawer,
                                })
                              }
                              accentColor={resolvedTheme.accent}
                              controlRadius={resolvedTheme.radiusControl}
                            />
                          )}
                        </>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Group C: Floating Button Corner & Size (Collapsed by default) */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenPosGroup((p) => !p)}
                    aria-expanded={openPosGroup}
                    style={{ borderRadius: resolvedTheme.radiusControl }}
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 flex items-center justify-between text-xs font-bold text-white cursor-pointer"
                  >
                    <span className="truncate">{pt.qcGroupButtonPos}</span>
                    {openPosGroup ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>

                  {openPosGroup && (
                    <div className="space-y-2 pt-0.5">
                      <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
                        {(
                          [
                            { id: 'top-right', label: pt.qcPosTopRight },
                            { id: 'top-left', label: pt.qcPosTopLeft },
                            { id: 'bottom-right', label: pt.qcPosBottomRight },
                            { id: 'bottom-left', label: pt.qcPosBottomLeft },
                          ] as Array<{ id: QuickMenuCorner; label: string }>
                        ).map((corner) => {
                          const active = pos === corner.id;
                          return (
                            <button
                              key={corner.id}
                              type="button"
                              onClick={() => updateExploreCorner(corner.id)}
                              style={{
                                borderRadius: resolvedTheme.radiusControl,
                                ...(active
                                  ? {
                                      backgroundColor: resolvedTheme.surfaceTint,
                                      borderColor: resolvedTheme.accent,
                                      color: resolvedTheme.accent,
                                    }
                                  : { borderColor: 'rgba(255,255,255,0.1)' }),
                              }}
                              className={`min-h-[38px] px-2.5 border text-xs transition-colors cursor-pointer ${
                                active
                                  ? 'font-bold'
                                  : 'bg-white/[0.02] text-slate-300 hover:text-white'
                              }`}
                            >
                              {corner.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-xs font-mono">
                        {(['sm', 'md', 'lg'] as const).map((sz) => {
                          const active = size === sz;
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => updateButtonSize(sz)}
                              style={{
                                borderRadius: resolvedTheme.radiusControl,
                                ...(active
                                  ? {
                                      backgroundColor: resolvedTheme.accent,
                                      color: resolvedTheme.accentContrast,
                                      borderColor: resolvedTheme.accent,
                                    }
                                  : { borderColor: 'rgba(255,255,255,0.1)' }),
                              }}
                              className={`min-h-[34px] border font-bold uppercase cursor-pointer ${
                                active ? '' : 'bg-white/[0.02] text-slate-300 hover:text-white'
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Quiet Browser Persistence Footer */}
            <div
              style={{
                borderColor: resolvedTheme.borderSubtle,
                backgroundColor: resolvedTheme.surfaceElevated,
              }}
              className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2 text-[11px] text-slate-300 shrink-0"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Check
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: resolvedTheme.accent }}
                />
                <span className="truncate">{pt.qcSavedFooterNote}</span>
              </span>

              {isArma && onOpenFullSettings ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullSettings();
                  }}
                  style={{ color: resolvedTheme.accent }}
                  className="font-bold hover:underline shrink-0 cursor-pointer"
                >
                  {isAr ? 'كافة الإعدادات' : 'All Settings'}
                </button>
              ) : !isArma && isIframeWorkspace && onUpdateExploreUi ? (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateExploreUi({
                      showCompanionDrawer: !exploreUi?.showCompanionDrawer,
                    });
                    onClose();
                  }}
                  style={{ color: resolvedTheme.accent }}
                  className="font-bold hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <PanelRight className="w-3.5 h-3.5" />
                  <span>{pt.qcCompanionToolBtn}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
