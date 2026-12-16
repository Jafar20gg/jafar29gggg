import React from 'react';
import { Gamepad2, Home, Map, Newspaper, Shield } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { ViewRoute } from '../types';

interface MobileBottomBarProps {
  t: TranslationMessages;
  activeRoute: ViewRoute;
  onNavigate: (route: ViewRoute) => void;
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  t,
  activeRoute,
  onNavigate,
}) => {
  const items: Array<{ route: ViewRoute; label: string; icon: React.ReactNode }> = [
    { route: 'home', label: t.nav.home, icon: <Home className="w-4 h-4" /> },
    { route: 'games', label: t.nav.games, icon: <Gamepad2 className="w-4 h-4" /> },
    { route: 'news', label: t.nav.news, icon: <Newspaper className="w-4 h-4" /> },
    { route: 'map', label: t.nav.map, icon: <Map className="w-4 h-4" /> },
    { route: 'admin', label: t.nav.admin, icon: <Shield className="w-4 h-4" /> },
  ];

  const isActive = (route: ViewRoute) => {
    if (route === 'games' && activeRoute === 'game-details') return true;
    if (route === 'news' && activeRoute === 'article') return true;
    return activeRoute === route;
  };

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0A0C10]/96 backdrop-blur-md border-t border-[#D4AF37]/30 px-2 py-1.5"
    >
      <div className="grid grid-cols-5 gap-1">
        {items.map((item) => {
          const active = isActive(item.route);
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`min-h-[46px] flex flex-col items-center justify-center gap-1 rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'text-[#D4AF37] bg-[#151922]'
                  : 'text-[#9CA3AF] hover:text-[#F5F3EE]'
              }`}
            >
              {item.icon}
              <span className="text-[11px] font-semibold leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
