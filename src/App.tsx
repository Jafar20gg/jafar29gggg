import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ArticleReaderView } from './components/ArticleReaderView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { GameDetailsPage } from './components/GameDetailsPage';
import { GamesDirectoryPage } from './components/GamesDirectoryPage';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { MobileBottomBar } from './components/MobileBottomBar';
import { NewsPage } from './components/NewsPage';

const TacticalMapWorkspace = lazy(() =>
  import('./components/TacticalMapWorkspace').then((m) => ({ default: m.TacticalMapWorkspace })),
);
const OwnerAdminStudio = lazy(() =>
  import('./components/OwnerAdminStudio').then((m) => ({ default: m.OwnerAdminStudio })),
);
const OwnerGate = lazy(() =>
  import('./components/OwnerGate').then((m) => ({ default: m.OwnerGate })),
);
import {
  auth,
  signInOwnerWithGoogle,
  signOutOwnerFirebase,
  testConnection,
} from './firebase';
import { getInitialLocale, getLocaleDescriptor, persistLocale } from './i18n';
import { fetchLiveOpenGta6Count } from './services/openGta6Service';
import {
  authenticateAdminPasscode,
  BOOTSTRAPPED_OWNER_EMAIL,
  checkAdminServerStatus,
  clearAllLocalAndResetToStarter,
  deleteArticleFromFirestore,
  deleteEarthSourceFromFirestore,
  deletePinFromFirestore,
  fetchPublishedCatalogFromFirestore,
  loadCustomOverlays,
  loadLocalArticles,
  loadLocalEarthSources,
  loadLocalGames,
  loadLocalPins,
  loadPublicMarkersCatalog,
  saveCustomOverlays,
  saveLocalArticles,
  saveLocalEarthSources,
  saveLocalGames,
  saveLocalPins,
  setStoredAdminToken,
  syncArticleToFirestore,
  syncEarthSourceToFirestore,
  syncPinToFirestore,
  toggleDiscoveredPinId,
} from './services/persistenceService';
import type {
  CustomMapOverlay,
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  NewsArticle,
  OwnerAuthState,
  TacticalPin,
  ViewRoute,
} from './types';

function mergeById<T extends { id: string }>(localList: T[], incomingList: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of localList) map.set(item.id, item);
  for (const item of incomingList) map.set(item.id, item);
  return Array.from(map.values());
}

function mergeMissingStarterById<T extends { id: string }>(
  localList: T[],
  catalogList: T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of localList) map.set(item.id, item);
  for (const item of catalogList) {
    if (!map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function getInitialRoute(): ViewRoute {
  if (typeof window === 'undefined') return 'home';
  const params = new URLSearchParams(window.location.search);
  if (params.get('admin') === '1' || window.location.hash === '#admin') {
    return 'admin';
  }
  return 'home';
}

export function App() {
  const [locale, setLocale] = useState<LocaleCode>(() => getInitialLocale());
  const localeDesc = useMemo(() => getLocaleDescriptor(locale), [locale]);
  const t = localeDesc.messages;

  const [route, setRoute] = useState<ViewRoute>(() => getInitialRoute());
  const [games, setGames] = useState<GameEntry[]>(() => loadLocalGames());
  const [articles, setArticles] = useState<NewsArticle[]>(() => loadLocalArticles());
  const [earthSources, setEarthSources] = useState<EarthStudioSource[]>(() =>
    loadLocalEarthSources(),
  );
  const [pins, setPins] = useState<TacticalPin[]>(() => loadLocalPins());
  const [customOverlays, setCustomOverlays] = useState<CustomMapOverlay[]>(() =>
    loadCustomOverlays(),
  );

  const [selectedGameId, setSelectedGameId] = useState<string>(
    games[0]?.id || 'gta6_leonida',
  );
  const [activeMapGameId, setActiveMapGameId] = useState<string>(
    games[0]?.id || 'gta6_leonida',
  );
  const [newsGameFilterId, setNewsGameFilterId] = useState<string | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);

  const [authState, setAuthState] = useState<OwnerAuthState>({
    firebaseAuthenticated: false,
    firebaseEmail: null,
    firebaseUid: null,
    passcodeAuthenticated: false,
    passcodeMode: 'google_only',
    isOwnerVerified: false,
  });

  // Sync HTML dir="rtl" / "ltr", ?lang= query param, and browser popstate
  useEffect(() => {
    persistLocale(locale);
  }, [locale]);

  useEffect(() => {
    const onPopState = () => {
      const next = getInitialLocale();
      setLocale((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global hidden owner keyboard shortcut: Ctrl + Shift + L
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setRoute('admin');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Local-First markers.json + live GTA 6 dataset count hydration + Cloud Firestore sync + Auth listeners
  useEffect(() => {
    void fetchLiveOpenGta6Count().then((liveTotal) => {
      if (!Number.isFinite(liveTotal) || liveTotal <= 0) return;
      setGames((prev) => {
        const target = prev.find((g) => g.id === 'gta6_leonida');
        if (!target || target.communityPulse.totalLocations === liveTotal) return prev;
        const next = prev.map((g) =>
          g.id === 'gta6_leonida'
            ? {
                ...g,
                communityPulse: {
                  ...g.communityPulse,
                  totalLocations: liveTotal,
                },
              }
            : g,
        );
        saveLocalGames(next);
        return next;
      });
    });

    void loadPublicMarkersCatalog().then((catalogPins) => {
      if (!catalogPins || catalogPins.length === 0) return;
      setPins((prev) => {
        const merged = mergeMissingStarterById(prev, catalogPins);
        saveLocalPins(merged);
        return merged;
      });
    });

    void testConnection().then(async (reachable) => {
      if (!reachable) return;
      const cloud = await fetchPublishedCatalogFromFirestore();
      if (!cloud) return;
      if (cloud.articles.length > 0) {
        setArticles((prev) => {
          const merged = mergeById(prev, cloud.articles);
          saveLocalArticles(merged);
          return merged;
        });
      }
      if (cloud.earthSources.length > 0) {
        setEarthSources((prev) => {
          const merged = mergeById(prev, cloud.earthSources);
          saveLocalEarthSources(merged);
          return merged;
        });
      }
      if (cloud.pins.length > 0) {
        setPins((prev) => {
          const merged = mergeById(prev, cloud.pins);
          saveLocalPins(merged);
          return merged;
        });
      }
    });

    void checkAdminServerStatus().then((serverAuth) => {
      setAuthState((prev) => {
        const isFirebaseOwner =
          prev.firebaseAuthenticated && prev.firebaseEmail === BOOTSTRAPPED_OWNER_EMAIL;
        return {
          ...prev,
          passcodeMode: serverAuth.mode,
          passcodeAuthenticated: serverAuth.sessionValid,
          isOwnerVerified: isFirebaseOwner || serverAuth.sessionValid,
        };
      });
    });

    const unsub = onAuthStateChanged(auth, (user) => {
      const email = user?.email ?? null;
      const verifiedOwner = Boolean(user?.emailVerified && email === BOOTSTRAPPED_OWNER_EMAIL);
      setAuthState((prev) => ({
        ...prev,
        firebaseAuthenticated: Boolean(user),
        firebaseEmail: email,
        firebaseUid: user?.uid ?? null,
        isOwnerVerified: verifiedOwner || prev.passcodeAuthenticated,
      }));
    });

    return () => unsub();
  }, []);

  const handleToggleLocale = () => {
    setLocale((prev) => (prev === 'ar' ? 'en' : 'ar'));
  };

  const handleBackToPublicPortal = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('admin');
      if (url.hash === '#admin') url.hash = '';
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    setRoute('home');
  };

  const handleSelectGame = (gameId: string) => {
    setSelectedGameId(gameId);
    setRoute('game-details');
  };

  const handleOpenGameMap = (gameId: string) => {
    setActiveMapGameId(gameId);
    setRoute('map');
  };

  const handleViewGameNews = (gameId: string) => {
    setNewsGameFilterId(gameId);
    setRoute('news');
  };

  const handleOpenArticle = (articleId: string) => {
    setSelectedArticleId(articleId);
    setRoute('article');
  };

  const handleTogglePinDiscovered = (pinId: string) => {
    const discoveredIds = new Set(toggleDiscoveredPinId(pinId));
    setPins((prev) => {
      const next = prev.map((p) => ({
        ...p,
        discovered: discoveredIds.has(p.id),
      }));
      saveLocalPins(next);
      return next;
    });
  };

  const handleSaveArticle = async (article: NewsArticle) => {
    setArticles((prev) => {
      const exists = prev.some((a) => a.id === article.id);
      const next = exists ? prev.map((a) => (a.id === article.id ? article : a)) : [article, ...prev];
      saveLocalArticles(next);
      return next;
    });
    await syncArticleToFirestore(article).catch(() => false);
  };

  const handleDeleteArticle = async (articleId: string) => {
    setArticles((prev) => {
      const next = prev.filter((a) => a.id !== articleId);
      saveLocalArticles(next);
      return next;
    });
    await deleteArticleFromFirestore(articleId).catch(() => false);
  };

  const handleSaveEarthSource = async (source: EarthStudioSource) => {
    setEarthSources((prev) => {
      const exists = prev.some((s) => s.id === source.id);
      const next = exists ? prev.map((s) => (s.id === source.id ? source : s)) : [source, ...prev];
      saveLocalEarthSources(next);
      return next;
    });
    await syncEarthSourceToFirestore(source).catch(() => false);
  };

  const handleDeleteEarthSource = async (sourceId: string) => {
    setEarthSources((prev) => {
      const next = prev.filter((s) => s.id !== sourceId);
      saveLocalEarthSources(next);
      return next;
    });
    await deleteEarthSourceFromFirestore(sourceId).catch(() => false);
  };

  const handleSavePin = async (pin: TacticalPin) => {
    setPins((prev) => {
      const exists = prev.some((p) => p.id === pin.id);
      const next = exists ? prev.map((p) => (p.id === pin.id ? pin : p)) : [pin, ...prev];
      saveLocalPins(next);
      return next;
    });
    await syncPinToFirestore(pin).catch(() => false);
  };

  const handleImportPinsBatch = async (importedPins: TacticalPin[]) => {
    if (importedPins.length === 0) return;
    setPins((prev) => {
      const merged = mergeById(prev, importedPins);
      saveLocalPins(merged);
      return merged;
    });
    for (const pin of importedPins.slice(0, 60)) {
      await syncPinToFirestore(pin).catch(() => false);
    }
  };

  const handleDeletePin = async (pinId: string) => {
    setPins((prev) => {
      const next = prev.filter((p) => p.id !== pinId);
      saveLocalPins(next);
      return next;
    });
    await deletePinFromFirestore(pinId).catch(() => false);
  };

  const handleSaveCustomOverlay = (overlay: CustomMapOverlay) => {
    setCustomOverlays((prev) => {
      const next = prev.filter((o) => o.id !== overlay.id).map((o) =>
        o.gameId === overlay.gameId && overlay.enabled ? { ...o, enabled: false } : o,
      );
      const updated = [overlay, ...next];
      saveCustomOverlays(updated);
      return updated;
    });
  };

  const handleDeleteCustomOverlay = (overlayId: string) => {
    setCustomOverlays((prev) => {
      const updated = prev.filter((o) => o.id !== overlayId);
      saveCustomOverlays(updated);
      return updated;
    });
  };

  const handleGoogleSignIn = async () => {
    const cred = await signInOwnerWithGoogle();
    if (cred.user.email !== BOOTSTRAPPED_OWNER_EMAIL) {
      await signOutOwnerFirebase();
      throw new Error(
        locale === 'ar'
          ? 'هذا الحساب ليس بريد المالك المصرح له.'
          : 'This Google account is not authorized as the platform owner.',
      );
    }
  };

  const handlePasscodeSubmit = async (password: string) => {
    const res = await authenticateAdminPasscode(password);
    if (res.ok) {
      setAuthState((prev) => ({
        ...prev,
        passcodeMode: 'passcode_ready',
        passcodeAuthenticated: true,
        isOwnerVerified: true,
      }));
    }
    return res;
  };

  const handleOwnerSignOut = async () => {
    setStoredAdminToken(null);
    await signOutOwnerFirebase().catch(() => undefined);
    setAuthState((prev) => ({
      ...prev,
      firebaseAuthenticated: false,
      firebaseEmail: null,
      firebaseUid: null,
      passcodeAuthenticated: false,
      isOwnerVerified: false,
    }));
  };

  const handleResetStarter = () => {
    const fresh = clearAllLocalAndResetToStarter();
    setGames(fresh.games);
    setArticles(fresh.articles);
    setEarthSources(fresh.earthSources);
    setPins(fresh.pins);
    setCustomOverlays(fresh.customOverlays);
  };

  const selectedGame = games.find((g) => g.id === selectedGameId) || games[0];
  const selectedArticle =
    articles.find((a) => a.id === selectedArticleId) || articles[0] || null;

  return (
    <ErrorBoundary locale={locale}>
      <div className="min-h-screen bg-[#0A0C10] text-[#F5F3EE] flex flex-col">
        <Header
          t={t}
          locale={locale}
          activeRoute={route}
          onNavigate={setRoute}
          onToggleLocale={handleToggleLocale}
        />

        <div className="flex-1 pt-16">
          {route === 'home' && (
            <HomePage
              t={t}
              locale={locale}
              games={games}
              articles={articles}
              onNavigate={setRoute}
              onSelectGame={handleSelectGame}
              onOpenGameMap={handleOpenGameMap}
              onOpenArticle={handleOpenArticle}
            />
          )}

          {route === 'games' && (
            <GamesDirectoryPage
              t={t}
              locale={locale}
              games={games}
              onSelectGame={handleSelectGame}
              onOpenGameMap={handleOpenGameMap}
            />
          )}

          {route === 'game-details' && selectedGame && (
            <GameDetailsPage
              t={t}
              locale={locale}
              game={selectedGame}
              onBack={() => setRoute('games')}
              onOpenTacticalMap={handleOpenGameMap}
              onViewGameNews={handleViewGameNews}
            />
          )}

          {route === 'news' && (
            <NewsPage
              t={t}
              locale={locale}
              articles={articles}
              games={games}
              filterGameId={newsGameFilterId}
              onClearGameFilter={() => setNewsGameFilterId(null)}
              onOpenArticle={handleOpenArticle}
            />
          )}

          {route === 'article' && selectedArticle && (
            <ArticleReaderView
              t={t}
              locale={locale}
              article={selectedArticle}
              articles={articles}
              onBack={() => setRoute('news')}
              onOpenArticle={handleOpenArticle}
            />
          )}

          {route === 'map' && (
            <Suspense
              fallback={
                <div className="min-h-[60vh] flex items-center justify-center bg-[#0A0C10] text-sm text-[#D4AF37]">
                  {locale === 'ar' ? 'جارٍ تحميل الخريطة التفاعلية...' : 'Loading interactive map...'}
                </div>
              }
            >
              <TacticalMapWorkspace
                t={t}
                locale={locale}
                games={games}
                activeGameId={activeMapGameId}
                pins={pins}
                earthSources={earthSources}
                customOverlays={customOverlays}
                onChangeGame={setActiveMapGameId}
                onToggleDiscovered={handleTogglePinDiscovered}
              />
            </Suspense>
          )}

          {route === 'admin' && (
            <Suspense
              fallback={
                <div className="min-h-[60vh] flex items-center justify-center bg-[#0A0C10] text-sm text-[#D4AF37]">
                  {locale === 'ar' ? 'جارٍ فتح لوحة المالك...' : 'Loading Owner Studio...'}
                </div>
              }
            >
              {authState.isOwnerVerified ? (
                <OwnerAdminStudio
                  t={t}
                  locale={locale}
                  authState={authState}
                  games={games}
                  articles={articles}
                  pins={pins}
                  earthSources={earthSources}
                  customOverlays={customOverlays}
                  onSignOut={handleOwnerSignOut}
                  onBackToPortal={handleBackToPublicPortal}
                  onSaveArticle={handleSaveArticle}
                  onDeleteArticle={handleDeleteArticle}
                  onSaveEarthSource={handleSaveEarthSource}
                  onDeleteEarthSource={handleDeleteEarthSource}
                  onSavePin={handleSavePin}
                  onImportPinsBatch={handleImportPinsBatch}
                  onDeletePin={handleDeletePin}
                  onSaveCustomOverlay={handleSaveCustomOverlay}
                  onDeleteCustomOverlay={handleDeleteCustomOverlay}
                  onResetStarterData={handleResetStarter}
                />
              ) : (
                <OwnerGate
                  t={t}
                  authState={authState}
                  onGoogleSignIn={handleGoogleSignIn}
                  onPasscodeSubmit={handlePasscodeSubmit}
                  onBackToPortal={handleBackToPublicPortal}
                />
              )}
            </Suspense>
          )}
        </div>

        {route !== 'admin' && (
          <Footer
            t={t}
            locale={locale}
            activeRoute={route}
            onNavigate={setRoute}
            onToggleLocale={handleToggleLocale}
          />
        )}

        <MobileBottomBar t={t} activeRoute={route} onNavigate={setRoute} />
      </div>
    </ErrorBoundary>
  );
}

export default App;
