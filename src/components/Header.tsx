import React from 'react';
import { Globe, Shield } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { LocaleCode, ViewRoute } from '../types';

interface HeaderProps {
  t: TranslationMessages;
  locale: LocaleCode;
  activeRoute: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  onToggleLocale: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  t,
  locale,
  activeRoute,
  onNavigate,
  onToggleLocale,
}) => {
  const navItems: Array<{ route: ViewRoute; label: string }> = [
    { route: 'home', label: t.nav.home },
    { route: 'games', label: t.nav.games },
    { route: 'news', label: t.nav.news },
    { route: 'map', label: t.nav.map },
    { route: 'admin', label: t.nav.admin },
  ];

  const isActive = (route: ViewRoute) => {
    if (route === 'games' && activeRoute === 'game-details') return true;
    if (route === 'news' && activeRoute === 'article') return true;
    return activeRoute === route;
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-[#0A0C10]/95 backdrop-blur-md border-b border-[#D4AF37]/25">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="min-h-[44px] flex items-center gap-3 text-start whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D4AF37] rounded-md px-1"
        >
          <span className="w-8 h-8 rounded-md border border-[#D4AF37]/50 bg-[#11141B] flex items-center justify-center shrink-0">
            <span className="w-2.5 h-2.5 rotate-45 bg-[#D4AF37]" />
          </span>
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#F5F3EE]">
            {t.brand.name}
          </span>
        </button>

        {/* Zone 2: Single-Row Desktop Navigation */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-4 lg:gap-6 shrink-0"
        >
          {navItems.map((item) => {
            const active = isActive(item.route);
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`min-h-[44px] px-3 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  active
                    ? 'text-[#D4AF37] border-[#D4AF37]'
                    : 'text-[#F5F3EE]/80 border-transparent hover:text-[#F5F3EE] hover:border-[#D4AF37]/40'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language Switcher & Mobile Owner Shortcut */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleLocale}
            aria-label={locale === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/45 bg-[#11141B] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-[#D4AF37]" />
            <span>{locale === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('admin')}
            aria-label={t.nav.admin}
            className="md:hidden min-h-[44px] min-w-[44px] rounded-lg border border-[#D4AF37]/35 bg-[#11141B] flex items-center justify-center text-[#D4AF37] hover:border-[#D4AF37] transition-colors shrink-0"
          >
            <Shield className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
