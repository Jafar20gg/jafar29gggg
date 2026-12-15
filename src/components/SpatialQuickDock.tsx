import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Trash2, X } from 'lucide-react';
import { GameDefinition, PlatformLocale, TerrainId } from '../types';
import { isRtlLocale, pickLocalizedText } from '../i18n/platformI18n';
import { TERRAINS } from '../data/maps';
import {
  GlobalSearchEntry,
  loadBookmarkedSpots,
  loadRecentSpots,
  RecentSpotEntry,
  ResumePortalTab,
  SPOTS_UPDATED_EVENT,
  toggleBookmarkSpot,
} from '../services/sessionResumeService';
import { queryOpenGta6SearchEntries } from '../services/openGta6MapService';
import { resolveRelativeAssetUrl } from '../services/staticDataService';
import {
  IconBookmarkBeacon2039,
  IconCommandSearch2039,
  IconCrosshairCoords2039,
  IconFocusExit2039,
  IconFocusExpand2039,
  IconPortalGrid2039,
  IconQuickDock2039,
} from './ExclusiveIcons';

interface SpatialQuickDockProps {
  lang: PlatformLocale;
  games: GameDefinition[];
  activeGameId: string;
  activeMapId: string;
  inWorkspace: boolean;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onSelectGame: (gameId: string, mapId?: string) => void;
  onSelectArmaTerrain: (terrainId: TerrainId) => void;
  onJumpToSpot: (spot: {
    gameId: string;
    mapId?: string;
    markerId?: string;
    x: number;
    z: number;
    targetTab?: ResumePortalTab;
  }) => void;
  globalSearchItems: GlobalSearchEntry[];
  isSearchModalOpen: boolean;
  onSetSearchModalOpen: (open: boolean) => void;
  accentColor?: string;
  dockEnabled?: boolean;
}

const SEARCH_THUMB_BY_CATEGORY: Record<string, string> = {
  secret: './assets/items/item_secret_bunker.jpg',
  treasure: './assets/items/item_treasure_vault.jpg',
  mystery: './assets/items/item_mystery_anomaly.jpg',
  rare_vehicle: './assets/items/item_rare_vehicle.jpg',
  weapon: './assets/items/item_rare_vehicle.jpg',
  container_poi: './assets/items/item_treasure_vault.jpg',
  game_hub: './assets/previews/hero_maps.jpg',
  terrain: './assets/previews/hero_maps.jpg',
};

export const SpatialQuickDock: React.FC<SpatialQuickDockProps> = ({
  lang,
  games,
  activeGameId,
  activeMapId,
  inWorkspace,
  focusMode,
  onToggleFocusMode,
  onSelectGame,
  onSelectArmaTerrain,
  onJumpToSpot,
  globalSearchItems,
  isSearchModalOpen,
  onSetSearchModalOpen,
  accentColor = '#fbbf24',
  dockEnabled = false,
}) => {
  const isAr = isRtlLocale(lang);
  const JumpIcon = isAr ? ArrowLeft : ArrowRight;
  const [drawerOpen, setDrawerOpen] = useState<'none' | 'switcher' | 'bookmarks'>('none');
  const [recentSpots, setRecentSpots] = useState<RecentSpotEntry[]>(() => loadRecentSpots());
  const [bookmarkedSpots, setBookmarkedSpots] = useState<RecentSpotEntry[]>(() =>
    loadBookmarkedSpots(),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searchGameFilter, setSearchGameFilter] = useState<string>('all');
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const syncLists = () => {
      setRecentSpots(loadRecentSpots());
      setBookmarkedSpots(loadBookmarkedSpots());
    };
    syncLists();
    window.addEventListener(SPOTS_UPDATED_EVENT, syncLists);
    return () => window.removeEventListener(SPOTS_UPDATED_EVENT, syncLists);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onSetSearchModalOpen(!isSearchModalOpen);
        setDrawerOpen('none');
      } else if (e.key === 'Escape') {
        if (isSearchModalOpen) onSetSearchModalOpen(false);
        if (drawerOpen !== 'none') setDrawerOpen('none');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSearchModalOpen, drawerOpen, onSetSearchModalOpen]);

  const activeGameObj = useMemo(
    () => games.find((g) => g.id === activeGameId) || games[0],
    [games, activeGameId],
  );

  const filteredSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseMatches = globalSearchItems.filter((item) => {
      if (searchGameFilter !== 'all' && item.gameId !== searchGameFilter) return false;
      if (!q) return item.kind !== 'game_hub' || searchGameFilter !== 'all';
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        Boolean(item.searchKeywords?.includes(q)) ||
        item.gameName.toLowerCase().includes(q) ||
        item.gameNameAr.toLowerCase().includes(q)
      );
    });
    const includeOpenGta6 =
      searchGameFilter === 'gta6' || (q.length > 0 && searchGameFilter === 'all');
    if (!includeOpenGta6) {
      return baseMatches.slice(0, 24);
    }
    const ogta6Matches = queryOpenGta6SearchEntries(q, lang, undefined, 16, {
      allowEmptyQuery: searchGameFilter === 'gta6',
    });
    const seen = new Set(baseMatches.map((m) => m.id));
    const combined = [...baseMatches];
    for (const entry of ogta6Matches) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        combined.push(entry);
      }
    }
    return combined.slice(0, 24);
  }, [globalSearchItems, searchQuery, searchGameFilter, lang]);

  const totalSavedCount = bookmarkedSpots.length + recentSpots.length;

  function renderSearchModal() {
    if (!isSearchModalOpen) return null;
    const jumpLabel =
      lang === 'ar'
        ? 'انتقال'
        : lang === 'fr'
          ? 'Aller'
          : lang === 'es'
            ? 'Ir'
            : lang === 'tr'
              ? 'Git'
              : 'Jump';
    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="fixed inset-0 z-[1220] bg-[#060910]/82 backdrop-blur-md flex items-start justify-center p-3 sm:pt-16"
        onClick={() => onSetSearchModalOpen(false)}
      >
        <div
          className="w-full max-w-2xl rounded-2xl bg-[#0B1018]/98 border border-white/15 overflow-hidden shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-3 sm:p-4 border-b border-white/10 flex items-center gap-2.5">
            <IconCommandSearch2039 className="w-5 h-5 text-amber-300 shrink-0" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr
                  ? 'ابحث فوراً عن أي لعبة، خريطة، سر، أو مركبة نادرة...'
                  : 'Instant search across all games, maps, secrets & vehicles...'
              }
              className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder:text-slate-400 focus:outline-none min-h-[40px]"
            />
            <button
              type="button"
              onClick={() => onSetSearchModalOpen(false)}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setSearchGameFilter('all')}
              className={`min-h-[30px] px-2.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer ${
                searchGameFilter === 'all'
                  ? 'bg-amber-400 text-[#0B1018]'
                  : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
              }`}
            >
              {isAr ? 'كل الألعاب' : 'All Games'}
            </button>
            {games.slice(0, 8).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSearchGameFilter(g.id)}
                className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                  searchGameFilter === g.id
                    ? 'bg-white text-[#0B1018]'
                    : 'bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
                }`}
              >
                {isAr ? g.nameAr : g.name}
              </button>
            ))}
          </div>

          <div className="max-h-[62vh] overflow-y-auto divide-y divide-white/5">
            {filteredSearchResults.length === 0 ? (
              <div className="p-8 text-center text-xs sm:text-sm text-slate-400">
                {isAr
                  ? 'لا توجد نتائج مطابقة حالياً، جرّب كلمة أخرى.'
                  : 'No matching results found. Try a different keyword.'}
              </div>
            ) : (
              filteredSearchResults.map((item) => {
                const key = `${item.gameId}:${item.kind}:${item.id}`;
                const thumbRaw =
                  SEARCH_THUMB_BY_CATEGORY[item.category || item.kind] ||
                  './assets/items/item_secret_bunker.jpg';
                const thumbUrl = resolveRelativeAssetUrl(thumbRaw);
                const thumbFailed = Boolean(failedThumbIds[key]);

                return (
                  <div
                    key={key}
                    onClick={() => {
                      onJumpToSpot({
                        gameId: item.gameId,
                        mapId: item.mapId,
                        markerId: item.kind === 'community_marker' ? item.id : undefined,
                        x: item.x,
                        z: item.z,
                        targetTab: item.targetTab || 'maps',
                      });
                      onSetSearchModalOpen(false);
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900 border border-white/10 shrink-0 flex items-center justify-center">
                        {!thumbFailed ? (
                          <img
                            src={thumbUrl}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedThumbIds((prev) => ({ ...prev, [key]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <IconCrosshairCoords2039
                            className="w-5 h-5"
                            style={{ color: item.accentColor || accentColor }}
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                        <div
                          className="text-[10px] font-mono tabular-nums text-amber-300/90 mt-0.5"
                          dir="ltr"
                        >
                          X: {Math.round(item.x)} · Z: {Math.round(item.z)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToSpot({
                          gameId: item.gameId,
                          mapId: item.mapId,
                          markerId: item.kind === 'community_marker' ? item.id : undefined,
                          x: item.x,
                          z: item.z,
                          targetTab: item.targetTab || 'maps',
                        });
                        onSetSearchModalOpen(false);
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] text-xs font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>{jumpLabel}</span>
                      <JumpIcon className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  if (inWorkspace && focusMode) {
    return (
      <>
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="fixed bottom-4 inset-x-0 z-[1070] flex justify-center pointer-events-none px-4"
        >
          <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1.5 rounded-2xl spatial-dock-2039">
            <button
              type="button"
              onClick={onToggleFocusMode}
              className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <IconFocusExit2039 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span>{isAr ? 'إظهار القوائم' : 'Show Interface'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetSearchModalOpen(true)}
              aria-label={isAr ? 'بحث سريع' : 'Quick Search'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <IconCommandSearch2039 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleFocusMode();
                setDrawerOpen('bookmarks');
              }}
              aria-label={isAr ? 'النقاط المحفوظة' : 'Saved Spots'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <IconBookmarkBeacon2039 className="w-4 h-4" style={{ color: accentColor }} />
            </button>
          </div>
        </div>
        {renderSearchModal()}
      </>
    );
  }

  if (!dockEnabled) {
    return <>{renderSearchModal()}</>;
  }

  return (
    <>
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="hidden md:flex fixed bottom-4 inset-x-0 z-[1055] flex-col items-center gap-2 pointer-events-none px-3"
      >
        {drawerOpen === 'switcher' && (
          <div className="pointer-events-auto w-full max-w-xl rounded-2xl spatial-glass-2039 border border-white/15 p-3.5 space-y-3 shadow-2xl max-h-[60vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <IconPortalGrid2039 className="w-4 h-4" style={{ color: accentColor }} />
                <span>{isAr ? 'تبديل سريع بين الألعاب والخرائط' : 'Quick Game & Map Switcher'}</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen('none')}
                className="min-w-[32px] min-h-[32px] rounded-lg bg-white/[0.06] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {games.map((g) => {
                const isSelected = g.id === activeGameId;
                const gAccent = g.accentColor || '#fbbf24';
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      onSelectGame(g.id, g.maps?.[0]?.mapId);
                      setDrawerOpen('none');
                    }}
                    style={
                      isSelected
                        ? { borderColor: gAccent, backgroundColor: `${gAccent}1a` }
                        : undefined
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-start transition-colors cursor-pointer ${
                      isSelected
                        ? 'text-white'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-slate-200'
                    }`}
                  >
                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: isSelected ? gAccent : undefined }}
                    >
                      {isAr ? g.nameAr : g.name}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate font-mono">
                      {g.mode === 'tactical_fcs'
                        ? 'FCS · 3 terrains'
                        : `${g.maps?.length || 1} ${isAr ? 'خريطة' : 'map(s)'}`}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeGameObj && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400">
                  {isAr ? `خرائط ${activeGameObj.nameAr}:` : `${activeGameObj.name} Maps:`}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeGameObj.mode === 'tactical_fcs'
                    ? (['everon', 'arland', 'kolguyev'] as TerrainId[]).map((tid) => (
                        <button
                          key={tid}
                          type="button"
                          onClick={() => {
                            onSelectArmaTerrain(tid);
                            setDrawerOpen('none');
                          }}
                          className="min-h-[34px] px-3 rounded-lg border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-bold text-sky-200 cursor-pointer"
                        >
                          {TERRAINS[tid]?.name || tid}
                        </button>
                      ))
                    : (activeGameObj.maps || []).map((m) => (
                        <button
                          key={m.mapId}
                          type="button"
                          onClick={() => {
                            onSelectGame(activeGameObj.id, m.mapId);
                            setDrawerOpen('none');
                          }}
                          className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                            m.mapId === activeMapId
                              ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                              : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-slate-200'
                          }`}
                        >
                          {isAr ? m.nameAr || m.name : m.name}
                        </button>
                      ))}
                </div>
              </div>
            )}
          </div>
        )}

        {drawerOpen === 'bookmarks' && (
          <div className="pointer-events-auto w-full max-w-lg rounded-2xl spatial-glass-2039 border border-white/15 p-3.5 space-y-3 shadow-2xl max-h-[60vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <IconBookmarkBeacon2039 className="w-4 h-4" style={{ color: accentColor }} />
                <span>{isAr ? 'آخر النقاط المحفوظة والمستكشفة' : 'Saved & Recent Spots'}</span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen('none')}
                className="min-w-[32px] min-h-[32px] rounded-lg bg-white/[0.06] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {bookmarkedSpots.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-amber-300">
                  {isAr ? 'المفضلة المحفوظة' : 'Bookmarked'} ({bookmarkedSpots.length})
                </div>
                {bookmarkedSpots.map((spot) => (
                  <div
                    key={spot.id}
                    className="rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToSpot({
                          gameId: spot.gameId,
                          mapId: spot.mapId,
                          markerId: spot.markerId,
                          x: spot.x,
                          z: spot.z,
                        });
                        setDrawerOpen('none');
                      }}
                      className="flex-1 min-w-0 text-start cursor-pointer"
                    >
                      <div className="text-xs font-bold text-white truncate">
                        {pickLocalizedText(spot.localizedTitle, lang, spot.title)}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                        {isAr ? spot.gameNameAr : spot.gameName} · ({Math.round(spot.x)},{' '}
                        {Math.round(spot.z)})
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleBookmarkSpot(spot)}
                      aria-label={isAr ? 'إزالة من المفضلة' : 'Remove bookmark'}
                      className="p-1.5 text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-300">
                {isAr ? 'آخر المواقع التي زرتها' : 'Recently Viewed'} ({recentSpots.length})
              </div>
              {recentSpots.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">
                  {isAr
                    ? 'اضغط على أي سر أو علامة على الخريطة ليتم حفظها هنا للرجوع الفوري.'
                    : 'Tap any secret or marker on any map to keep a quick jump trail here.'}
                </p>
              ) : (
                recentSpots.slice(0, 8).map((spot) => (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() => {
                      onJumpToSpot({
                        gameId: spot.gameId,
                        mapId: spot.mapId,
                        markerId: spot.markerId,
                        x: spot.x,
                        z: spot.z,
                      });
                      setDrawerOpen('none');
                    }}
                    className="w-full rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-start cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {pickLocalizedText(spot.localizedTitle, lang, spot.title)}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {isAr ? spot.gameNameAr : spot.gameName}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-amber-300 shrink-0">
                      {Math.round(spot.x)}, {Math.round(spot.z)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        <nav
          aria-label={isAr ? 'شريط الوصول السريع' : 'Quick Access Dock'}
          className="pointer-events-auto inline-flex items-center gap-1 p-1.5 rounded-2xl spatial-dock-2039 max-w-[96vw] overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => (v === 'switcher' ? 'none' : 'switcher'))}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              drawerOpen === 'switcher'
                ? 'bg-amber-400 text-[#0B1018]'
                : 'bg-white/[0.05] hover:bg-white/[0.11] text-slate-100'
            }`}
          >
            <IconQuickDock2039 className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'تبديل سريع' : 'Switch Map'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => (v === 'bookmarks' ? 'none' : 'bookmarks'))}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              drawerOpen === 'bookmarks'
                ? 'bg-amber-400 text-[#0B1018]'
                : 'bg-white/[0.05] hover:bg-white/[0.11] text-slate-100'
            }`}
          >
            <IconBookmarkBeacon2039 className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'المحفوظات' : 'Saved Spots'}</span>
            {totalSavedCount > 0 && (
              <span
                className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                  drawerOpen === 'bookmarks' ? 'bg-black/20' : 'bg-white/10 text-amber-300'
                }`}
              >
                {totalSavedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setDrawerOpen('none');
              onSetSearchModalOpen(true);
            }}
            className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] text-slate-100 text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <IconCommandSearch2039 className="w-4 h-4 shrink-0 text-amber-300" />
            <span>{isAr ? 'بحث موحد' : 'Search All'}</span>
          </button>

          {inWorkspace && (
            <button
              type="button"
              onClick={() => {
                setDrawerOpen('none');
                onToggleFocusMode();
              }}
              className="min-h-[40px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] text-slate-100 text-xs font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              <IconFocusExpand2039 className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span className="hidden xs:inline sm:inline">
                {isAr ? 'تركيز كامل' : 'Focus Map'}
              </span>
            </button>
          )}
        </nav>
      </div>

      {renderSearchModal()}
    </>
  );
};
