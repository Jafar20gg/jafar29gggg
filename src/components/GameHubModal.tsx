import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  X,
  Crosshair,
  Compass,
  LogIn,
  LogOut,
  Layers,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import { TERRAINS } from '../data/maps';
import { TerrainId } from '../types';
import {
  AdsConfig,
  AdSlotItem,
  GameDefinition,
  GameGenreCategory,
  GameId,
  GameNewsItem,
  PlatformLocale,
} from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import { getMarkerVerificationStatus, canonicalizeMapId } from '../services/gameIsolation';
import { getThemeCssVariables, resolveGameTheme } from '../services/gameThemeService';
import { sanitizeVisitorMapTitle } from '../services/mapImageService';
import {
  fetchMultiSourceMapFeeds,
  loadVisitorMarkers,
  loadVisitorRoutes,
  loadVisitorVotes,
  mergeExplorationRoutes,
  mergeMapMarkers,
} from '../services/staticDataService';
import { AdBannerBar } from './AdBannerBar';
import { LanguageSelector } from './LanguageSelector';
import { NewsFeedSection } from './NewsFeedSection';
import { PWAInstallButton } from './PWAStatusBar';

interface GamePreviewSummary {
  markersTotal: number;
  verifiedCount: number;
  secretsTreasuresCount: number;
  routesCount: number;
}

interface GameHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  games: GameDefinition[];
  newsItems: GameNewsItem[];
  activeGameId: GameId;
  activeArmaTerrainId: TerrainId;
  activeExploreMapId: string;
  onSelectArmaTerrain: (terrainId: TerrainId) => void;
  onSelectExploreMap: (gameId: GameId, mapId: string) => void;
  onQuickJumpGame: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
  adsConfig?: AdsConfig;
  adSlots?: AdSlotItem[];
  lang: PlatformLocale;
  onSelectLang: (next: PlatformLocale) => void;
  user: User | null;
  authBusy: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const GameHubModal: React.FC<GameHubModalProps> = ({
  isOpen,
  onClose,
  games,
  newsItems,
  activeGameId,
  activeArmaTerrainId,
  activeExploreMapId,
  onSelectArmaTerrain,
  onSelectExploreMap,
  onQuickJumpGame,
  adsConfig,
  adSlots,
  lang,
  onSelectLang,
  user,
  authBusy,
  authError = null,
  onClearAuthError,
  onSignIn,
  onSignOut,
}) => {
  const [previewsByGame, setPreviewsByGame] = useState<Record<string, GamePreviewSummary>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState<'all' | GameGenreCategory>('all');

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (genreFilter !== 'all' && (g.genre || 'open_world') !== genreFilter) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.nameAr.toLowerCase().includes(q) ||
        g.shortName.toLowerCase().includes(q) ||
        g.badgeText.toLowerCase().includes(q)
      );
    });
  }, [games, searchQuery, genreFilter]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const loadSummaries = async () => {
      const next: Record<string, GamePreviewSummary> = {};
      await Promise.all(
        games
          .filter((g) => g.mode === 'community_explore')
          .map(async (g) => {
            let markersTotal = 0;
            let verifiedCount = 0;
            let secretsTreasuresCount = 0;
            let routesCount = 0;

            await Promise.all(
              (g.maps || []).map(async (m) => {
                const feed = await fetchMultiSourceMapFeeds(
                  m.gameId,
                  m.mapId,
                  m.dataFile,
                  m.dataFiles,
                );
                const merged = mergeMapMarkers(
                  feed.markers,
                  [],
                  loadVisitorMarkers(m.gameId, m.mapId),
                  loadVisitorVotes(m.gameId, m.mapId),
                );
                markersTotal += merged.length;
                verifiedCount += merged.filter(
                  (mk) => getMarkerVerificationStatus(mk.confirmCount, mk.rejectCount) === 'verified',
                ).length;
                secretsTreasuresCount += merged.filter(
                  (mk) => mk.category === 'secret' || mk.category === 'treasure',
                ).length;
                const mergedRoutes = mergeExplorationRoutes(
                  feed.routes,
                  [],
                  loadVisitorRoutes(m.gameId, m.mapId),
                );
                routesCount += mergedRoutes.length;
              }),
            );

            next[g.id] = {
              markersTotal,
              verifiedCount,
              secretsTreasuresCount,
              routesCount,
            };
          }),
      );
      if (!cancelled) {
        setPreviewsByGame(next);
      }
    };

    void loadSummaries();
    return () => {
      cancelled = true;
    };
  }, [isOpen, games]);

  if (!isOpen) return null;
  const isRtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const armaTerrains = Object.values(TERRAINS);

  return (
    <div
      className="fixed inset-0 z-[1080] bg-slate-950/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-4xl max-h-[90vh] bg-[#0b1018]/95 border border-white/10 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">{t.hubTitle}</h2>
            <p className="text-xs text-slate-400">{t.hubSubtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                className="min-h-[40px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="max-w-[110px] truncate">
                  {user.displayName || t.hubSignOut}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="min-h-[40px] px-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-xs font-bold text-amber-300 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>{t.hubSignIn}</span>
              </button>
            )}

            <PWAInstallButton lang={lang} />
            <LanguageSelector locale={lang} onChange={onSelectLang} compact />

            <button
              type="button"
              onClick={onClose}
              aria-label={t.hubClose}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Game Cards Grid + Latest News */}
        <div className="p-4 sm:p-6 overflow-y-auto overflow-x-hidden flex-1 space-y-5">
          {authError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3"
            >
              <span>{authError}</span>
              {onClearAuthError && (
                <button
                  type="button"
                  onClick={onClearAuthError}
                  className="underline text-rose-300 shrink-0 cursor-pointer"
                >
                  {t.dismissLabel}
                </button>
              )}
            </div>
          )}

          {(adSlots || adsConfig) && (
            <AdBannerBar ads={adSlots} config={adsConfig} variant="game_hub" lang={lang} />
          )}

          {/* Search & Genre Filters for 16+ Game Library */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.topSearchPlaceholder}
                className="w-full min-h-[38px] ps-9 pe-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: t.genreAll },
                  { id: 'open_world', label: t.genreOpenWorld },
                  { id: 'action_rpg', label: t.genreActionRpg },
                  { id: 'survival_classic', label: t.genreSurvivalClassic },
                ] as const
              ).map((tab) => {
                const active = genreFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGenreFilter(tab.id)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-900 text-slate-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredGames.map((game) => {
              const isSelectedGame = game.id === activeGameId;
              const gTheme = resolveGameTheme(game);
              const gVars = getThemeCssVariables(gTheme);
              const accent = gTheme.accent;
              const isArma = game.mode === 'tactical_fcs';
              const summary = previewsByGame[game.id];

              return (
                <div
                  key={game.id}
                  data-double-frame={gTheme.isDoubleFrame ? 'true' : 'false'}
                  data-tactical-grid={gTheme.isTacticalGrid ? 'true' : 'false'}
                  style={{
                    ...gVars,
                    borderRadius: gTheme.radiusCard,
                    borderColor: isSelectedGame ? accent : gTheme.border,
                    backgroundColor: isSelectedGame ? gTheme.surfaceElevated : gTheme.surface,
                  }}
                  className="game-theme-card p-4 transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-9 h-9 flex items-center justify-center shrink-0 border border-white/10 bg-slate-950/70"
                          style={{ color: accent, borderRadius: gTheme.radiusControl }}
                        >
                          {isArma ? (
                            <Crosshair className="w-4 h-4" />
                          ) : (
                            <Compass className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-bold text-white break-words leading-snug">
                            {isRtl ? game.nameAr : game.name}
                          </h3>
                          <p className="text-[11px] text-slate-400 tabular-nums truncate">
                            {isArma
                              ? t.hubArmaMeta
                              : summary
                              ? `${summary.markersTotal} ${t.hubMarkersUnit} · ${summary.verifiedCount} ${t.hubVerifiedUnit} · ${summary.secretsTreasuresCount} ${t.hubSecretsUnit} · ${summary.routesCount} ${t.hubRoutesUnit}`
                              : `${game.maps?.length || 0} ${t.hubExploreMapsUnit}`}
                          </p>
                        </div>
                      </div>

                      {isSelectedGame && (
                        <span
                          className="text-[11px] font-bold shrink-0"
                          style={{ color: accent }}
                        >
                          {t.hubActiveLabel}
                        </span>
                      )}
                    </div>

                    {(isRtl ? game.descriptionAr || game.description : game.description) && (
                      <p className="text-xs text-slate-400 leading-relaxed pt-1">
                        {isRtl ? game.descriptionAr || game.description : game.description}
                      </p>
                    )}
                  </div>

                  {/* Sub-Maps Selection */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-400">
                      {t.hubSelectMap}
                    </div>

                    {isArma ? (
                      <div className="grid grid-cols-3 gap-2">
                        {armaTerrains.map((terrain) => {
                          const isCurrentMap =
                            isSelectedGame && activeArmaTerrainId === terrain.id;
                          return (
                            <button
                              key={terrain.id}
                              type="button"
                              onClick={() => {
                                onSelectArmaTerrain(terrain.id);
                                onClose();
                              }}
                              style={{
                                borderRadius: gTheme.radiusControl,
                                ...(isCurrentMap
                                  ? { backgroundColor: accent, color: '#090d14', borderColor: accent }
                                  : {}),
                              }}
                              className={`min-h-[44px] px-2.5 py-2 border text-xs font-bold transition-colors flex flex-col items-start justify-center cursor-pointer ${
                                isCurrentMap
                                  ? ''
                                  : 'bg-slate-950/75 hover:bg-slate-800 text-slate-200 border-white/10'
                              }`}
                            >
                              <span className="truncate w-full text-start">{terrain.name}</span>
                              <span
                                dir="ltr"
                                className={`text-[10px] font-mono tabular-nums ${
                                  isCurrentMap ? 'text-slate-900/80' : 'text-slate-400'
                                }`}
                              >
                                {terrain.worldSize === 4096 ? '4.1 km' : '12.8 km'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : game.maps && game.maps.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {Array.from(
                          game.maps
                            .reduce((acc, m) => {
                              const cId = canonicalizeMapId(game.id, m.mapId, m.name);
                              const isGta6Leonida = game.id === 'gta6' && cId === 'leonida';
                              if (!acc.has(cId)) {
                                acc.set(cId, {
                                  ...m,
                                  mapId: cId,
                                  ...(isGta6Leonida ? { name: 'Leonida', nameAr: 'ليونيدا' } : {}),
                                });
                              }
                              return acc;
                            }, new Map<string, (typeof game.maps)[number]>())
                            .values(),
                        ).map((m) => {
                          const isCurrentMap =
                            isSelectedGame &&
                            canonicalizeMapId(game.id, activeExploreMapId) === m.mapId;
                          return (
                            <button
                              key={m.mapId}
                              type="button"
                              onClick={() => {
                                onSelectExploreMap(game.id, m.mapId);
                                onClose();
                              }}
                              style={{
                                borderRadius: gTheme.radiusControl,
                                ...(isCurrentMap
                                  ? { backgroundColor: accent, color: '#090d14', borderColor: accent }
                                  : {}),
                              }}
                              className={`min-h-[44px] px-3 py-2 border text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                                isCurrentMap
                                  ? ''
                                  : 'bg-slate-950/75 hover:bg-slate-800 text-slate-200 border-white/10'
                              }`}
                            >
                              {m.sourceType === 'xyz_tiles' ? (
                                <Layers className="w-3.5 h-3.5 shrink-0" />
                              ) : m.sourceType === 'iframe_embed' ? (
                                <Compass className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {sanitizeVisitorMapTitle(
                                  isRtl ? m.nameAr : m.name,
                                  isRtl ? game.nameAr : game.name,
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500">{t.hubNoMaps}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Latest Game News & Events inside Game Hub */}
          <NewsFeedSection
            items={newsItems}
            games={games}
            locale={lang}
            variant="hub"
            onOpenGame={(gid, targetTab) => {
              onQuickJumpGame(gid, targetTab);
              onClose();
            }}
          />
        </div>

        {/* Clean Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-400">{t.footerIsolationNote}</p>
        </div>
      </div>
    </div>
  );
};
