import React from 'react';
import { Check, Eye, EyeOff, RotateCcw, Sparkles, X } from 'lucide-react';
import type { PlatformLocale } from '../types';
import { isRtlLocale } from '../i18n/platformI18n';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';

export type BottomSheetStyleOption = {
  id: string;
  labelAr: string;
  labelEn: string;
};

export type BottomSheetGroupOption = {
  id: string;
  labelAr: string;
  labelEn: string;
  count?: number;
};

interface MapFiltersBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lang: PlatformLocale;
  activeStyle: string;
  styleOptions: BottomSheetStyleOption[];
  onSelectStyle: (styleId: string) => void;
  districts: string[];
  activeDistrict: string | null;
  onSelectDistrict: (district: string | null) => void;
  groups: BottomSheetGroupOption[];
  activeGroup: string;
  onSelectGroup: (groupId: string) => void;
  hideFound: boolean;
  onToggleHideFound: () => void;
  onResetAll: () => void;
  districtSelectTestId?: string;
  resultCount?: number;
}

/**
 * Clean slide-up Bottom Sheet for Map Filters, 3 Map Styles (Standard, Night, 3D Satellite),
 * Districts, and Categories — keeps the map canvas 100dvh unobstructed.
 */
export const MapFiltersBottomSheet: React.FC<MapFiltersBottomSheetProps> = ({
  isOpen,
  onClose,
  lang,
  activeStyle,
  styleOptions,
  onSelectStyle,
  districts,
  activeDistrict,
  onSelectDistrict,
  groups,
  activeGroup,
  onSelectGroup,
  hideFound,
  onToggleHideFound,
  onResetAll,
  districtSelectTestId,
  resultCount,
}) => {
  if (!isOpen) return null;

  const isRtl = isRtlLocale(lang);
  const copy = getLuxuryPagesCopy(lang);

  const getStyleLabel = (id: string, fallbackAr: string, fallbackEn: string) => {
    if (id === 'normal') return copy.mapStyleNormal;
    if (id === 'night') return copy.mapStyleNight;
    if (id === 'satellite') return copy.mapStyleSatellite;
    return isRtl ? fallbackAr : fallbackEn;
  };

  return (
    <div
      className="fixed inset-0 z-[1140] bg-[#060910]/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="map-filters-bottom-sheet"
      onClick={onClose}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[85dvh] rounded-t-3xl sm:rounded-3xl bg-[#0B1018]/98 border-t sm:border border-white/15 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Drag Handle & Header */}
        <div className="pt-2.5 pb-3 px-5 border-b border-white/10 shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-white">
              {copy.mapFiltersBtn}
              {typeof resultCount === 'number' && (
                <span className="ms-2 text-xs font-mono text-amber-300 tabular-nums">
                  ({resultCount.toLocaleString('en-US')})
                </span>
              )}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label={isRtl ? 'إغلاق' : 'Close'}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* 1. Three Map Styles */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-amber-300">{copy.mapStyleTitle}</div>
            <div className="grid grid-cols-3 gap-2">
              {styleOptions.map((opt) => {
                const selected = activeStyle === opt.id;
                const grad =
                  opt.id === 'normal'
                    ? 'from-sky-300/25 to-amber-200/15'
                    : opt.id === 'satellite'
                      ? 'from-emerald-900/75 to-slate-900'
                      : 'from-slate-900 to-[#0B1018]';
                const dotColor =
                  opt.id === 'normal'
                    ? '#fbbf24'
                    : opt.id === 'satellite'
                      ? '#10b981'
                      : '#38bdf8';

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectStyle(opt.id)}
                    className={`min-h-[64px] p-2.5 rounded-xl border bg-gradient-to-br ${grad} flex flex-col justify-between items-start gap-1.5 cursor-pointer transition-all ${
                      selected
                        ? 'border-amber-400 ring-2 ring-amber-400/35'
                        : 'border-white/12 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      {selected && <Check className="w-3.5 h-3.5 text-amber-300" />}
                    </div>
                    <span className="text-[11px] font-bold text-white text-start leading-tight">
                      {getStyleLabel(opt.id, opt.labelAr, opt.labelEn)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Regions / Districts */}
          {districts.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-300">{copy.mapRegionsLabel}</span>
                {districtSelectTestId && (
                  <select
                    data-testid={districtSelectTestId}
                    aria-label={copy.mapRegionsLabel}
                    value={activeDistrict || ''}
                    onChange={(e) => onSelectDistrict(e.target.value || null)}
                    className="h-8 px-2.5 rounded-lg bg-slate-900 border border-white/15 text-[11px] text-slate-200 outline-none"
                  >
                    <option value="">{copy.mapAllRegions}</option>
                    {districts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectDistrict(null)}
                  className={`min-h-[34px] px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                    !activeDistrict
                      ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                      : 'bg-slate-900/90 text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {copy.mapAllRegions}
                </button>
                {districts.map((d) => {
                  const chosen = activeDistrict === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onSelectDistrict(chosen ? null : d)}
                      className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                        chosen
                          ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                          : 'bg-slate-900/90 text-slate-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Categories + Hide Discovered */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-200">{copy.mapCategoriesLabel}</div>
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => {
                const active = activeGroup === g.id;
                const isSec = g.id === 'secrets';
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onSelectGroup(g.id)}
                    className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? isSec
                          ? 'bg-emerald-400 text-[#0B1018] border-emerald-300'
                          : 'bg-amber-400 text-[#0B1018] border-amber-300'
                        : 'bg-slate-900/90 text-slate-200 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {isSec && <Sparkles className="w-3.5 h-3.5 shrink-0" />}
                    <span>{isRtl ? g.labelAr : g.labelEn}</span>
                    {typeof g.count === 'number' && (
                      <span className="text-[10px] font-mono tabular-nums opacity-80">
                        {g.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleHideFound}
              className={`w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer ${
                hideFound
                  ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                  : 'bg-slate-900/80 border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <span className="flex items-center gap-2">
                {hideFound ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span>{isRtl ? 'إخفاء المواقع المكتشفة' : 'Hide Discovered Spots'}</span>
              </span>
              <span className="font-mono text-[11px]">
                {hideFound ? (isRtl ? 'نشط' : 'ON') : isRtl ? 'إيقاف' : 'OFF'}
              </span>
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-white/10 bg-[#080c14] flex items-center gap-2 shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <button
            type="button"
            onClick={onResetAll}
            className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{copy.mapResetFilters}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] text-xs font-extrabold cursor-pointer"
          >
            {copy.mapApplyFilters}
          </button>
        </div>
      </div>
    </div>
  );
};
