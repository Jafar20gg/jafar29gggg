import React, { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  FolderOpen,
  Globe,
  LogOut,
  MapPin,
  Newspaper,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { ASSET_IMAGES } from '../data/starterData';
import type { TranslationMessages } from '../i18n';
import type {
  CustomMapOverlay,
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  NewsArticle,
  OwnerAuthState,
  TacticalPin,
} from '../types';
import { AdminMapStudio } from './AdminMapStudio';
import { AdminNewsWriter } from './AdminNewsWriter';
import { SafeImage } from './SafeImage';

interface OwnerAdminStudioProps {
  t: TranslationMessages;
  locale: LocaleCode;
  authState: OwnerAuthState;
  games: GameEntry[];
  articles: NewsArticle[];
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
  customOverlays: CustomMapOverlay[];
  onSignOut: () => Promise<void>;
  onBackToPortal: () => void;
  onSaveArticle: (article: NewsArticle) => Promise<void>;
  onDeleteArticle: (articleId: string) => Promise<void>;
  onSaveEarthSource: (source: EarthStudioSource) => Promise<void>;
  onDeleteEarthSource: (sourceId: string) => Promise<void>;
  onSavePin: (pin: TacticalPin) => Promise<void>;
  onImportPinsBatch: (pins: TacticalPin[]) => Promise<void>;
  onDeletePin: (pinId: string) => Promise<void>;
  onSaveCustomOverlay: (overlay: CustomMapOverlay) => void;
  onDeleteCustomOverlay: (overlayId: string) => void;
  onResetStarterData: () => void;
}

type StudioSection =
  | 'newsWriter'
  | 'earthMaps'
  | 'tacticalPins'
  | 'mediaLibrary'
  | 'analytics'
  | 'settings';

export const OwnerAdminStudio: React.FC<OwnerAdminStudioProps> = ({
  t,
  locale,
  authState,
  games,
  articles,
  pins,
  earthSources,
  customOverlays,
  onSignOut,
  onBackToPortal,
  onSaveArticle,
  onDeleteArticle,
  onSaveEarthSource,
  onDeleteEarthSource,
  onSavePin,
  onImportPinsBatch,
  onDeletePin,
  onSaveCustomOverlay,
  onDeleteCustomOverlay,
  onResetStarterData,
}) => {
  const isAr = locale === 'ar';
  const [section, setSection] = useState<StudioSection>('tacticalPins');

  const navButtons: Array<{ id: StudioSection; label: string; icon: React.ReactNode }> = [
    { id: 'newsWriter', label: t.admin.tabs.newsWriter, icon: <Newspaper className="w-4 h-4" /> },
    { id: 'earthMaps', label: t.admin.tabs.earthMaps, icon: <Globe className="w-4 h-4" /> },
    { id: 'tacticalPins', label: t.admin.tabs.tacticalPins, icon: <MapPin className="w-4 h-4" /> },
    { id: 'mediaLibrary', label: t.admin.tabs.mediaLibrary, icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'analytics', label: t.admin.tabs.analytics, icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: t.admin.tabs.settings, icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-[1520px] mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Owner Studio Sidebar */}
        <aside className="lg:col-span-3 bg-[#11141B] border border-[#D4AF37]/30 rounded-2xl p-5 space-y-4">
          <div className="border-b border-[#D4AF37]/20 pb-4 space-y-1">
            <div className="text-xs font-mono-telemetry text-[#22C55E]">
              {t.admin.ownerVerified}
            </div>
            <div className="font-display text-lg font-bold text-[#F5F3EE] truncate">
              {authState.firebaseEmail || 'Owner Session'}
            </div>
          </div>

          <nav className="flex flex-col gap-2">
            {navButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setSection(btn.id)}
                className={`min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors border ${
                  section === btn.id
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#F5F3EE]/85 border-[#D4AF37]/20 hover:border-[#D4AF37]'
                }`}
              >
                {btn.icon}
                <span className="truncate">{btn.label}</span>
              </button>
            ))}
          </nav>

          <div className="pt-2 space-y-3 border-t border-[#D4AF37]/20">
            <button
              type="button"
              onClick={onBackToPortal}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D4AF37]/35 bg-[#0A0C10] text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] transition-colors flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4 text-[#D4AF37]" />
              <span>{t.nav.backToPortal}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-red-500/40 bg-red-950/20 text-sm font-semibold text-red-200 hover:bg-red-950/40 transition-colors flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.admin.signOut}</span>
            </button>
          </div>
        </aside>

        {/* Active Studio Workspace */}
        <main className="lg:col-span-9 min-w-0">
          {section === 'newsWriter' && (
            <AdminNewsWriter
              t={t}
              locale={locale}
              games={games}
              articles={articles}
              onSaveArticle={onSaveArticle}
              onDeleteArticle={onDeleteArticle}
            />
          )}

          {(section === 'earthMaps' || section === 'tacticalPins') && (
            <AdminMapStudio
              t={t}
              locale={locale}
              games={games}
              pins={pins}
              earthSources={earthSources}
              customOverlays={customOverlays}
              onSaveEarthSource={onSaveEarthSource}
              onDeleteEarthSource={onDeleteEarthSource}
              onSavePin={onSavePin}
              onImportPinsBatch={onImportPinsBatch}
              onDeletePin={onDeletePin}
              onSaveCustomOverlay={onSaveCustomOverlay}
              onDeleteCustomOverlay={onDeleteCustomOverlay}
            />
          )}

          {section === 'mediaLibrary' && (
            <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#F5F3EE]">
                {t.admin.tabs.mediaLibrary}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.entries(ASSET_IMAGES).map(([key, path]) => (
                  <div
                    key={key}
                    className="rounded-xl overflow-hidden border border-[#D4AF37]/25 bg-[#0A0C10]"
                  >
                    <div className="aspect-[16/10]">
                      <SafeImage src={path} alt={key} className="w-full h-full object-cover" />
                    </div>
                    <div className="p-3 text-xs font-mono-telemetry text-[#9CA3AF] truncate">
                      {path}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'analytics' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: t.nav.games, value: games.length },
                { label: t.nav.news, value: articles.length },
                { label: t.map.earthSources, value: earthSources.length },
                { label: t.admin.tabs.tacticalPins, value: pins.length },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 space-y-2"
                >
                  <div className="text-xs text-[#9CA3AF]">{stat.label}</div>
                  <div className="font-mono-telemetry text-3xl font-bold text-[#D4AF37]">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {section === 'settings' && (
            <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 space-y-5">
              <h2 className="font-display text-xl font-bold text-[#F5F3EE]">
                {t.admin.tabs.settings}
              </h2>
              <p className="text-sm text-[#9CA3AF]">
                {isAr
                  ? 'التخزين المحلي الفوري (JSON + LocalStorage) والمزامنة السحابية للمالك مفعّلان بالكامل. يمكنك استعادة البيانات الافتراضية في أي وقت.'
                  : 'Instant local persistence (JSON + LocalStorage) and verified Owner Cloud Firestore sync are active. You may restore curated starter data below.'}
              </p>
              <button
                type="button"
                onClick={onResetStarterData}
                className="min-h-[46px] px-5 py-2.5 rounded-lg border border-[#D4AF37]/50 bg-[#151922] text-sm font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] transition-colors flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {isAr ? 'استعادة البيانات التجريبية الافتراضية' : 'Restore Curated Starter Data'}
                </span>
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
