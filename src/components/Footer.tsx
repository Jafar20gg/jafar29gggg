import React from 'react';
import { Globe } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { LocaleCode, ViewRoute } from '../types';

interface FooterProps {
  t: TranslationMessages;
  locale: LocaleCode;
  activeRoute: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
  onToggleLocale: () => void;
}

export const Footer: React.FC<FooterProps> = ({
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
  ];

  const handleLinkClick = (route: ViewRoute) => {
    onNavigate(route);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <footer className="shrink-0 relative z-10 border-t border-[#D4AF37]/25 bg-[#0A0C10] text-[#9CA3AF] pb-20 md:pb-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded border border-[#D4AF37]/50 bg-[#11141B] flex items-center justify-center shrink-0">
              <span className="w-2 h-2 rotate-45 bg-[#D4AF37]" />
            </span>
            <span className="font-display text-sm font-bold text-[#F5F3EE]">
              {t.brand.name}
            </span>
          </div>
          <p className="text-xs text-[#9CA3AF]">{t.footer.copyright}</p>
        </div>

        <nav
          aria-label={t.footer.quickLinks}
          className="flex flex-wrap items-center gap-2 sm:gap-4"
        >
          {navItems.map((item) => {
            const active =
              activeRoute === item.route ||
              (item.route === 'games' && activeRoute === 'game-details') ||
              (item.route === 'news' && activeRoute === 'article');
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleLinkClick(item.route)}
                className={`min-h-[38px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#D4AF37] bg-[#11141B] border border-[#D4AF37]/40'
                    : 'text-[#F5F3EE]/80 hover:text-[#D4AF37]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onToggleLocale}
          aria-label={t.footer.switchLanguage}
          className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#11141B] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>{locale === 'ar' ? 'EN · English' : 'AR · العربية'}</span>
        </button>
      </div>
    </footer>
  );
};
