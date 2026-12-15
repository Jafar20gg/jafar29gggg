import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Compass,
  Database,
  Globe,
  Layers,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { GameDefinition, PlatformLocale } from '../types';
import { isRtlLocale, PLATFORM_LOCALES } from '../i18n/platformI18n';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';
import { ARMA_STORAGE_PREFIX } from '../services/gameIsolation';

export type VisitorDefaultMapStyle = 'normal' | 'night' | 'satellite';

export const VISITOR_DEFAULT_MAP_STYLE_KEY = 'atlas_visitor_default_map_style_v1';
export const VISITOR_GAME_ALERTS_KEY = 'atlas_visitor_game_alerts_v1';

export function loadVisitorDefaultMapStyle(): VisitorDefaultMapStyle {
  try {
    const raw = window.localStorage.getItem(VISITOR_DEFAULT_MAP_STYLE_KEY);
    if (raw === 'normal' || raw === 'night' || raw === 'satellite') return raw;
  } catch {
    // ignore
  }
  return 'night';
}

function saveVisitorDefaultMapStyle(style: VisitorDefaultMapStyle): void {
  try {
    window.localStorage.setItem(VISITOR_DEFAULT_MAP_STYLE_KEY, style);
  } catch {
    // ignore
  }
}

interface VisitorSettingsViewProps {
  lang: PlatformLocale;
  onSelectLang: (next: PlatformLocale) => void;
  games: GameDefinition[];
}

function countDiscoveredAndCacheSize(): {
  foundSpotsCount: number;
  estimatedCacheKb: number;
} {
  let foundSpotsCount = 0;
  let totalBytes = 0;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { foundSpotsCount: 0, estimatedCacheKb: 0 };
    }
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key.startsWith(ARMA_STORAGE_PREFIX)) continue;
      const val = window.localStorage.getItem(key) || '';
      if (
        key.includes('found') ||
        key.includes('discovered') ||
        key === 'atlas_bookmarked_spots_v1'
      ) {
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) foundSpotsCount += parsed.length;
        } catch {
          // ignore
        }
      }
      if (
        key.includes('cache') ||
        key.includes('mesh') ||
        key.includes('viewport') ||
        key.includes('atlas_recent_spots')
      ) {
        totalBytes += key.length + val.length;
      }
    }
  } catch {
    // ignore
  }
  return {
    foundSpotsCount,
    estimatedCacheKb: Math.max(1, Math.round(totalBytes / 1024)),
  };
}

/**
 * Clean Visitor Settings Page (/settings) — strictly separated from the Owner Control Room.
 */
export const VisitorSettingsView: React.FC<VisitorSettingsViewProps> = ({
  lang,
  onSelectLang,
  games,
}) => {
  const isRtl = isRtlLocale(lang);
  const copy = getLuxuryPagesCopy(lang);
  const [defaultStyle, setDefaultStyle] = useState<VisitorDefaultMapStyle>(() =>
    loadVisitorDefaultMapStyle(),
  );
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(VISITOR_GAME_ALERTS_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [stats, setStats] = useState(() => countDiscoveredAndCacheSize());
  const [cacheNotice, setCacheNotice] = useState<string>('');
  const [confirmResetProgress, setConfirmResetProgress] = useState(false);

  useEffect(() => {
    setStats(countDiscoveredAndCacheSize());
  }, [lang]);

  const handleClearCache = async () => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const toRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (!key) continue;
          if (key.startsWith(ARMA_STORAGE_PREFIX)) continue;
          if (
            key.includes('cache') ||
            key.includes('mesh') ||
            key.includes('viewport')
          ) {
            toRemove.push(key);
          }
        }
        toRemove.forEach((k) => window.localStorage.removeItem(k));
      }
      if (typeof caches !== 'undefined') {
        const names = await caches.keys();
        await Promise.all(
          names
            .filter((n) => n.includes('atlas-json-feeds') || n.includes('atlas-map-assets'))
            .map((n) => caches.delete(n)),
        );
      }
    } catch {
      // ignore cache errors
    }
    setStats(countDiscoveredAndCacheSize());
    setCacheNotice(copy.settingsCacheCleared);
    setTimeout(() => setCacheNotice(''), 3000);
  };

  const handleResetProgress = () => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const toRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (!key) continue;
          if (key.startsWith(ARMA_STORAGE_PREFIX)) continue;
          if (key.includes('found') || key.includes('discovered')) {
            toRemove.push(key);
          }
        }
        toRemove.forEach((k) => window.localStorage.removeItem(k));
      }
    } catch {
      // ignore
    }
    setConfirmResetProgress(false);
    setStats(countDiscoveredAndCacheSize());
  };

  const styleOptions: Array<{
    id: VisitorDefaultMapStyle;
    label: string;
    bg: string;
    accent: string;
  }> = [
    { id: 'normal', label: copy.mapStyleNormal, bg: 'from-sky-300/20 to-amber-200/10', accent: '#fbbf24' },
    { id: 'night', label: copy.mapStyleNight, bg: 'from-slate-900 to-[#0B1018]', accent: '#38bdf8' },
    { id: 'satellite', label: copy.mapStyleSatellite, bg: 'from-emerald-950 to-slate-900', accent: '#10b981' },
  ];

  const totalCatalogSecretsEstimate = Math.max(
    60,
    games.reduce((acc, g) => acc + (g.secrets?.length || 12), 0),
  );
  const progressPct = Math.min(
    100,
    Math.round((stats.foundSpotsCount / totalCatalogSecretsEstimate) * 100),
  );

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="flex-1 w-full bg-[#0B1018] spatial-grid-2039 text-slate-100 overflow-y-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 md:pb-12"
    >
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            {copy.settingsPageTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {copy.settingsPageSubtitle}
          </p>
        </div>

        {/* 1. Interface Language */}
        <section className="rounded-2xl bg-[#101826]/95 border border-white/10 p-4 sm:p-5 space-y-3 shadow-lg">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Globe className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{copy.settingsLanguageLabel}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {PLATFORM_LOCALES.map((loc) => {
              const active = loc.code === lang;
              return (
                <button
                  key={loc.code}
                  type="button"
                  onClick={() => onSelectLang(loc.code)}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                      : 'bg-slate-900/80 text-slate-200 border-white/10 hover:border-white/25'
                  }`}
                >
                  <span>{loc.nativeLabel}</span>
                  <span className="font-mono text-[10px] opacity-75">{loc.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Default Map Style */}
        <section className="rounded-2xl bg-[#101826]/95 border border-white/10 p-4 sm:p-5 space-y-3 shadow-lg">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{copy.settingsDefaultStyleLabel}</span>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {styleOptions.map((opt) => {
              const active = defaultStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDefaultStyle(opt.id);
                    saveVisitorDefaultMapStyle(opt.id);
                  }}
                  className={`min-h-[68px] p-3 rounded-xl border bg-gradient-to-br ${opt.bg} flex flex-col justify-between items-start gap-2 cursor-pointer transition-all ${
                    active
                      ? 'border-amber-400 ring-2 ring-amber-400/35'
                      : 'border-white/12 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: opt.accent }}
                    />
                    {active && <Check className="w-3.5 h-3.5 text-amber-300" />}
                  </div>
                  <span className="text-xs font-bold text-white">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Saved Exploration Progress */}
        <section className="rounded-2xl bg-[#101826]/95 border border-white/10 p-4 sm:p-5 space-y-3 shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{copy.settingsProgressLabel}</span>
              </div>
              <p className="text-xs text-slate-400">{copy.settingsProgressDesc}</p>
            </div>
            <span className="text-sm font-mono font-extrabold text-emerald-300 tabular-nums shrink-0">
              {stats.foundSpotsCount} ({progressPct}%)
            </span>
          </div>

          <div className="h-2.5 rounded-full bg-slate-950 border border-white/10 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {!confirmResetProgress ? (
            <button
              type="button"
              onClick={() => setConfirmResetProgress(true)}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/35 text-xs font-bold text-slate-300 hover:text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{copy.settingsResetProgressBtn}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetProgress}
                className="min-h-[38px] px-3.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold cursor-pointer"
              >
                {isRtl ? 'تأكيد التصفير' : 'Confirm Reset'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetProgress(false)}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.06] text-slate-300 text-xs font-bold cursor-pointer"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          )}
        </section>

        {/* 4. Cache Storage + Alerts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section className="rounded-2xl bg-[#101826]/95 border border-white/10 p-4 space-y-3 shadow-lg flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-sm font-bold text-white">
                <span className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{copy.settingsCacheLabel}</span>
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums" dir="ltr">
                  {stats.estimatedCacheKb} KB
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{copy.settingsCacheDesc}</p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleClearCache()}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-xs font-bold text-slate-100 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-amber-300" />
                <span>{copy.settingsClearCacheBtn}</span>
              </button>
              {cacheNotice && (
                <p className="text-[11px] font-semibold text-emerald-300 text-center">
                  {cacheNotice}
                </p>
              )}
            </div>
          </section>

          <section className="rounded-2xl bg-[#101826]/95 border border-white/10 p-4 space-y-3 shadow-lg flex flex-col justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Bell className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{copy.settingsAlertsLabel}</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{copy.settingsAlertsDesc}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !alertsEnabled;
                setAlertsEnabled(next);
                try {
                  window.localStorage.setItem(VISITOR_GAME_ALERTS_KEY, String(next));
                } catch {
                  // ignore
                }
              }}
              aria-pressed={alertsEnabled}
              className={`w-full min-h-[42px] px-4 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer transition-colors ${
                alertsEnabled
                  ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                  : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              <span>
                {alertsEnabled
                  ? isRtl
                    ? 'مفعّل'
                    : 'Enabled'
                  : isRtl
                    ? 'متوقف'
                    : 'Disabled'}
              </span>
              <span
                className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${
                  alertsEnabled ? 'bg-emerald-400 justify-end' : 'bg-slate-700 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#0B1018]" />
              </span>
            </button>
          </section>
        </div>

        {/* 5. Legal & Privacy Links */}
        <section className="rounded-2xl bg-[#101826]/80 border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{copy.settingsLegalTitle}</span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <a href="./privacy.html" className="text-amber-300 hover:text-amber-200 font-semibold">
              {copy.homePrivacy}
            </a>
            <a href="./terms.html" className="text-amber-300 hover:text-amber-200 font-semibold">
              {copy.homeTerms}
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};
