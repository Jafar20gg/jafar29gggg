import React from 'react';
import { Globe } from 'lucide-react';
import { PLATFORM_LOCALES } from '../i18n/platformI18n';
import { PlatformLocale } from '../types';

interface LanguageSelectorProps {
  locale: PlatformLocale;
  onChange: (next: PlatformLocale) => void;
  compact?: boolean;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  locale,
  onChange,
  compact = false,
}) => {
  return (
    <label
      className="relative inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-100 shrink-0 cursor-pointer transition-colors"
      title="Language"
    >
      <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
      <select
        aria-label="Select platform language"
        value={locale}
        onChange={(e) => onChange(e.target.value as PlatformLocale)}
        className="bg-transparent text-xs font-mono font-bold text-slate-100 focus:outline-none cursor-pointer pe-1"
      >
        {PLATFORM_LOCALES.map((opt) => (
          <option key={opt.code} value={opt.code} className="bg-slate-900 text-slate-100">
            {compact ? opt.shortLabel : `${opt.shortLabel} · ${opt.nativeLabel}`}
          </option>
        ))}
      </select>
    </label>
  );
};
