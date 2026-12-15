import React from 'react';
import { Compass, Home, Map as MapIcon, Newspaper } from 'lucide-react';
import type { PlatformLocale } from '../types';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';
import { isRtlLocale } from '../i18n/platformI18n';
import type { AppRoute } from '../services/appRouter';

interface MobileNavBarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  lang: PlatformLocale;
  hidden?: boolean;
}

/**
 * Unified mobile bottom navigation with strictly 4 icons:
 * Home (/), Maps (/maps), Secrets (/secrets), News (/news).
 */
export const MobileNavBar: React.FC<MobileNavBarProps> = ({
  activeRoute,
  onNavigate,
  lang,
  hidden = false,
}) => {
  if (hidden) return null;

  const isRtl = isRtlLocale(lang);
  const copy = getLuxuryPagesCopy(lang);

  const items: Array<{ id: Exclude<AppRoute, 'settings'>; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: copy.navHome, Icon: Home },
    { id: 'maps', label: copy.navMaps, Icon: MapIcon },
    { id: 'secrets', label: copy.navSecrets, Icon: Compass },
    { id: 'news', label: copy.navNews, Icon: Newspaper },
  ];

  return (
    <nav
      aria-label={copy.brandName}
      data-testid="mobile-bottom-nav"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="md:hidden fixed bottom-0 inset-x-0 z-[1055] bg-[#0B1018]/94 backdrop-blur-xl border-t border-white/10 pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-4 gap-1 px-2 py-1.5 max-w-md mx-auto">
        {items.map(({ id, label, Icon }) => {
          const isActive = activeRoute === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`mobile-nav-${id}`}
              onClick={() => onNavigate(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                isActive
                  ? 'text-amber-300 bg-amber-400/12 border border-amber-400/35'
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-1">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
