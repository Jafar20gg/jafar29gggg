import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ArticleReaderView } from './components/ArticleReaderView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GameDetailsPage } from './components/GameDetailsPage';
import { GamesDirectoryPage } from './components/GamesDirectoryPage';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { MobileBottomBar } from './components/MobileBottomBar';
import { NewsPage } from './components/NewsPage';
import { OwnerAdminStudio } from './components/OwnerAdminStudio';
import { OwnerGate } from './components/OwnerGate';
import { TacticalMapWorkspace } from './components/TacticalMapWorkspace';
import {
  auth,
  signInOwnerWithGoogle,
  signOutOwnerFirebase,
  testConnection,
} from './firebase';
import { getInitialLocale, getLocaleDescriptor, persistLocale } from './i18n';
import {
  authenticateAdminPasscode,
  BOOTSTRAPPED_OWNER_EMAIL,
  checkAdminServerStatus,
  clearAllLocalAndResetToStarter,
  deleteArticleFromFirestore,
  deleteEarthSourceFromFirestore,
  deletePinFromFirestore,
  fetchPublishedCatalogFromFirestore,
  loadLocalArticles,
  loadLocalEarthSources,
  loadLocalGames,
  loadLocalPins,
  saveLocalArticles,
  saveLocalEarthSources,
  saveLocalPins,
  setStoredAdminToken,
  syncArticleToFirestore,
  syncEarthSourceToFirestore,
  syncPinToFirestore,
} from './services/persistenceService';
import type {
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  NewsArticle,
  OwnerAuthState,
  TacticalPin,
  ViewRoute,
} from './types';

function mergeById<T extends { id: string }>(localList: T[], cloudList: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of localList) map.set(item.id, item);
  for (const item of cloudList) map.set(item.id, item);
  return Array.from(map.values());
}

export function App() {
  const [locale, setLocale] = useState<LocaleCode>(() => getInitialLocale());
  const localeDesc = useMemo(() => getLocaleDescriptor(locale), [locale]);
  const t = localeDesc.messages;

  const [route, setRoute] = useState<ViewRoute>('home');
  const [games, setGames] = useState<GameEntry[]>(() => loadLocalGames());
  const [articles, setArticles] = useState<NewsArticle[]>(() => loadLocalArticles());
  const [earthSources, setEarthSources] = useState<EarthStudioSource[]>(() =>
    loadLocalEarthSources(),
  );
  const [pins, setPins] = useState<TacticalPin[]>(() => loadLocalPins());

  const [selectedGameId, setSelectedGameId] = useState<string>(
    games[0]?.id || 'aetheria_chronicles',
  );
  const [activeMapGameId, setActiveMapGameId] = useState<string>(
    games[2]?.id || games[0]?.id || 'leonida_protocol',
  );
  const [newsGameFilterId, setNewsGameFilterId] = useState<string | null>(null);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);

  const [authState, setAuthState] = useState<OwnerAuthState>({
    firebaseAuthenticated: false,
    firebaseEmail: null,
    firebaseUid: null,
    passcodeAuthenticated: false,
    passcodeMode: 'unavailable',
    isOwnerVerified: false,
  });

  // Sync HTML dir="rtl" / "ltr" & lang on locale switch
  useEffect(() => {
    persistLocale(locale);
  }, [locale]);

  // Startup Firestore health probe + Auth listener + Server passcode session check
  useEffect(() => {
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
    setPins((prev) => {
      const next = prev.map((p) => (p.id === pinId ? { ...p, discovered: !p.discovered } : p));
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

  const handleDeletePin = async (pinId: string) => {
    setPins((prev) => {
      const next = prev.filter((p) => p.id !== pinId);
      saveLocalPins(next);
      return next;
    });
    await deletePinFromFirestore(pinId).catch(() => false);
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
    const mode = authState.passcodeMode === 'needs_claim' ? 'needs_claim' : 'passcode_ready';
    const res = await authenticateAdminPasscode(password, mode);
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
  };

  const selectedGame = games.find((g) => g.id === selectedGameId) || games[0];
  const selectedArticle =
    articles.find((a) => a.id === selectedArticleId) || articles[0] || null;

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#0A0C10] text-[#F5F3EE] flex flex-col">
        <Header
          t={t}
          locale={locale}
          activeRoute={route}
          onNavigate={setRoute}
          onToggleLocale={handleToggleLocale}
        />

        <div className="flex-1">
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
              onBack={() => setRoute('news')}
            />
          )}

          {route === 'map' && (
            <TacticalMapWorkspace
              t={t}
              locale={locale}
              games={games}
              activeGameId={activeMapGameId}
              pins={pins}
              earthSources={earthSources}
              onChangeGame={setActiveMapGameId}
              onToggleDiscovered={handleTogglePinDiscovered}
            />
          )}

          {route === 'admin' &&
            (authState.isOwnerVerified ? (
              <OwnerAdminStudio
                t={t}
                locale={locale}
                authState={authState}
                games={games}
                articles={articles}
                pins={pins}
                earthSources={earthSources}
                onSignOut={handleOwnerSignOut}
                onSaveArticle={handleSaveArticle}
                onDeleteArticle={handleDeleteArticle}
                onSaveEarthSource={handleSaveEarthSource}
                onDeleteEarthSource={handleDeleteEarthSource}
                onSavePin={handleSavePin}
                onDeletePin={handleDeletePin}
                onResetStarterData={handleResetStarter}
              />
            ) : (
              <OwnerGate
                t={t}
                authState={authState}
                onGoogleSignIn={handleGoogleSignIn}
                onPasscodeSubmit={handlePasscodeSubmit}
              />
            ))}
        </div>

        <MobileBottomBar t={t} activeRoute={route} onNavigate={setRoute} />
      </div>
    </ErrorBoundary>
  );
}

export default App;
