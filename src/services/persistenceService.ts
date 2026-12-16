import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  STARTER_ARTICLES,
  STARTER_EARTH_SOURCES,
  STARTER_GAMES,
  STARTER_PINS,
} from '../data/starterData';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { EarthStudioSource, GameEntry, NewsArticle, TacticalPin } from '../types';

const KEYS = {
  games: 'vc_games_v1',
  articles: 'vc_articles_v1',
  earthSources: 'vc_earth_sources_v1',
  pins: 'vc_tactical_pins_v1',
  adminToken: 'vc_owner_token_v1',
} as const;

export const BOOTSTRAPPED_OWNER_EMAIL = 'jafar20gg@gmail.com';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadLocalGames(): GameEntry[] {
  const stored = readJsonStorage<GameEntry[] | null>(KEYS.games, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    writeJsonStorage(KEYS.games, STARTER_GAMES);
    return STARTER_GAMES;
  }
  return stored;
}

export function saveLocalGames(games: GameEntry[]): void {
  writeJsonStorage(KEYS.games, games);
}

export function loadLocalArticles(): NewsArticle[] {
  const stored = readJsonStorage<NewsArticle[] | null>(KEYS.articles, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    writeJsonStorage(KEYS.articles, STARTER_ARTICLES);
    return STARTER_ARTICLES;
  }
  return stored;
}

export function saveLocalArticles(articles: NewsArticle[]): void {
  writeJsonStorage(KEYS.articles, articles);
}

export function loadLocalEarthSources(): EarthStudioSource[] {
  const stored = readJsonStorage<EarthStudioSource[] | null>(KEYS.earthSources, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    writeJsonStorage(KEYS.earthSources, STARTER_EARTH_SOURCES);
    return STARTER_EARTH_SOURCES;
  }
  return stored;
}

export function saveLocalEarthSources(sources: EarthStudioSource[]): void {
  writeJsonStorage(KEYS.earthSources, sources);
}

export function loadLocalPins(): TacticalPin[] {
  const stored = readJsonStorage<TacticalPin[] | null>(KEYS.pins, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    writeJsonStorage(KEYS.pins, STARTER_PINS);
    return STARTER_PINS;
  }
  return stored;
}

export function saveLocalPins(pins: TacticalPin[]): void {
  writeJsonStorage(KEYS.pins, pins);
}

export function clearAllLocalAndResetToStarter(): {
  games: GameEntry[];
  articles: NewsArticle[];
  earthSources: EarthStudioSource[];
  pins: TacticalPin[];
} {
  writeJsonStorage(KEYS.games, STARTER_GAMES);
  writeJsonStorage(KEYS.articles, STARTER_ARTICLES);
  writeJsonStorage(KEYS.earthSources, STARTER_EARTH_SOURCES);
  writeJsonStorage(KEYS.pins, STARTER_PINS);
  return {
    games: STARTER_GAMES,
    articles: STARTER_ARTICLES,
    earthSources: STARTER_EARTH_SOURCES,
    pins: STARTER_PINS,
  };
}

// ---- Cloud Firestore Sync (Published Read + Owner Verified Writes) ----
function canWriteToFirestore(): boolean {
  const u = auth.currentUser;
  return Boolean(u && u.emailVerified && u.email === BOOTSTRAPPED_OWNER_EMAIL);
}

export async function fetchPublishedCatalogFromFirestore(): Promise<{
  articles: NewsArticle[];
  earthSources: EarthStudioSource[];
  pins: TacticalPin[];
} | null> {
  try {
    const isAdminUser = canWriteToFirestore();

    const articlesQuery = isAdminUser
      ? query(collection(db, 'articles'), limit(50))
      : query(collection(db, 'articles'), where('status', '==', 'published'), limit(50));

    const pinsQuery = isAdminUser
      ? query(collection(db, 'tactical_pins'), limit(150))
      : query(collection(db, 'tactical_pins'), where('status', '==', 'published'), limit(150));

    const sourcesQuery = isAdminUser
      ? query(collection(db, 'earth_sources'), limit(40))
      : query(collection(db, 'earth_sources'), where('visible', '==', true), limit(40));

    const [artSnap, pinSnap, srcSnap] = await Promise.all([
      getDocs(articlesQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'articles')),
      getDocs(pinsQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'tactical_pins')),
      getDocs(sourcesQuery).catch((err) => handleFirestoreError(err, OperationType.LIST, 'earth_sources')),
    ]);

    const cloudArticles: NewsArticle[] = artSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        gameId: String(data.gameId || 'aetheria_chronicles'),
        category: data.category,
        languageMode: data.languageMode || 'both',
        title: { ar: String(data.titleAr || ''), en: String(data.titleEn || '') },
        author: String(data.author || 'Owner'),
        readTimeMin: Number(data.readTimeMin || 4),
        coverImage: String(data.coverImage || ''),
        excerpt: { ar: String(data.excerptAr || ''), en: String(data.excerptEn || '') },
        body: { ar: String(data.bodyAr || ''), en: String(data.bodyEn || '') },
        featured: Boolean(data.featured),
        status: data.status === 'draft' ? 'draft' : 'published',
        publishedAt: String(data.publishedAt || '2026-12-12'),
        updatedAt: Date.now(),
      };
    });

    const cloudPins: TacticalPin[] = pinSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        gameId: String(data.gameId || 'leonida_protocol'),
        title: { ar: String(data.titleAr || ''), en: String(data.titleEn || '') },
        category: data.category || 'tactical',
        lat: Number(data.lat || 0),
        lng: Number(data.lng || 0),
        sectorLabel: String(data.sectorLabel || ''),
        description: { ar: String(data.descriptionAr || ''), en: String(data.descriptionEn || '') },
        status: data.status === 'draft' ? 'draft' : 'published',
        updatedAt: Date.now(),
      };
    });

    const cloudSources: EarthStudioSource[] = srcSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        gameId: String(data.gameId || 'leonida_protocol'),
        name: String(data.name || 'Cloud Layer'),
        format: data.format || 'geojson',
        visible: Boolean(data.visible ?? true),
        featureCount: Number(data.featureCount || 0),
        bounds: data.bounds,
        features: Array.isArray(data.features) ? data.features : [],
        cameraTrack: Array.isArray(data.cameraTrack) ? data.cameraTrack : [],
        importedAt: Date.now(),
      };
    });

    return {
      articles: cloudArticles,
      pins: cloudPins,
      earthSources: cloudSources,
    };
  } catch {
    return null;
  }
}

export async function syncArticleToFirestore(article: NewsArticle): Promise<boolean> {
  if (!canWriteToFirestore() || !auth.currentUser) return false;
  const uid = auth.currentUser.uid;
  const safeId = article.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const path = `articles/${safeId}`;
  try {
    await setDoc(doc(db, 'articles', safeId), {
      id: safeId,
      gameId: article.gameId.slice(0, 48),
      category: article.category,
      languageMode: article.languageMode,
      titleAr: (article.title.ar || article.title.en || 'مقال').slice(0, 180),
      titleEn: (article.title.en || article.title.ar || 'Dispatch').slice(0, 180),
      author: (article.author || 'Platform Owner').slice(0, 80),
      readTimeMin: Math.max(1, Math.min(120, Math.round(article.readTimeMin || 3))),
      coverImage: (article.coverImage || '').slice(0, 145000),
      excerptAr: (article.excerpt.ar || '').slice(0, 400),
      excerptEn: (article.excerpt.en || '').slice(0, 400),
      bodyAr: (article.body.ar || '').slice(0, 24000),
      bodyEn: (article.body.en || '').slice(0, 24000),
      featured: Boolean(article.featured),
      status: article.status,
      publishedAt: (article.publishedAt || new Date().toISOString().slice(0, 10)).slice(0, 40),
      authorUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteArticleFromFirestore(articleId: string): Promise<boolean> {
  if (!canWriteToFirestore()) return false;
  const safeId = articleId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  try {
    await deleteDoc(doc(db, 'articles', safeId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `articles/${safeId}`);
  }
}

export async function syncEarthSourceToFirestore(source: EarthStudioSource): Promise<boolean> {
  if (!canWriteToFirestore() || !auth.currentUser) return false;
  const uid = auth.currentUser.uid;
  const safeId = source.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const path = `earth_sources/${safeId}`;
  try {
    await setDoc(doc(db, 'earth_sources', safeId), {
      id: safeId,
      gameId: source.gameId.slice(0, 48),
      name: source.name.slice(0, 120),
      format: source.format,
      visible: Boolean(source.visible),
      featureCount: source.features.length,
      bounds: source.bounds,
      features: source.features.slice(0, 200),
      cameraTrack: source.cameraTrack.slice(0, 100),
      authorUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteEarthSourceFromFirestore(sourceId: string): Promise<boolean> {
  if (!canWriteToFirestore()) return false;
  const safeId = sourceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  try {
    await deleteDoc(doc(db, 'earth_sources', safeId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `earth_sources/${safeId}`);
  }
}

export async function syncPinToFirestore(pin: TacticalPin): Promise<boolean> {
  if (!canWriteToFirestore() || !auth.currentUser) return false;
  const uid = auth.currentUser.uid;
  const safeId = pin.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const path = `tactical_pins/${safeId}`;
  try {
    await setDoc(doc(db, 'tactical_pins', safeId), {
      id: safeId,
      gameId: pin.gameId.slice(0, 48),
      titleAr: (pin.title.ar || pin.title.en || 'علامة').slice(0, 120),
      titleEn: (pin.title.en || pin.title.ar || 'Pin').slice(0, 120),
      category: pin.category,
      lat: Number(pin.lat),
      lng: Number(pin.lng),
      sectorLabel: (pin.sectorLabel || '').slice(0, 80),
      descriptionAr: (pin.description.ar || '').slice(0, 600),
      descriptionEn: (pin.description.en || '').slice(0, 600),
      status: pin.status,
      authorUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePinFromFirestore(pinId: string): Promise<boolean> {
  if (!canWriteToFirestore()) return false;
  const safeId = pinId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  try {
    await deleteDoc(doc(db, 'tactical_pins', safeId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tactical_pins/${safeId}`);
  }
}

// ---- Protected Owner Passcode Server API ----
export function getStoredAdminToken(): string | null {
  try {
    return localStorage.getItem(KEYS.adminToken);
  } catch {
    return null;
  }
}

export function setStoredAdminToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(KEYS.adminToken, token);
    else localStorage.removeItem(KEYS.adminToken);
  } catch {
    // ignore
  }
}

export async function checkAdminServerStatus(): Promise<{
  mode: 'needs_claim' | 'passcode_ready' | 'unavailable';
  sessionValid: boolean;
}> {
  try {
    const statusRes = await fetch('/api/admin-auth/status');
    if (!statusRes.ok) return { mode: 'unavailable', sessionValid: false };
    const statusJson = (await statusRes.json()) as { mode?: string };
    const mode = statusJson.mode === 'needs_claim' ? 'needs_claim' : 'passcode_ready';

    const token = getStoredAdminToken();
    if (!token) return { mode, sessionValid: false };

    const sessionRes = await fetch('/api/admin-auth/session', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!sessionRes.ok) {
      setStoredAdminToken(null);
      return { mode, sessionValid: false };
    }
    return { mode, sessionValid: true };
  } catch {
    return { mode: 'unavailable', sessionValid: false };
  }
}

export async function authenticateAdminPasscode(
  password: string,
  mode: 'needs_claim' | 'passcode_ready',
): Promise<{ ok: boolean; error?: string }> {
  try {
    const endpoint = mode === 'needs_claim' ? '/api/admin-auth/claim' : '/api/admin-auth/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const json = (await res.json()) as { token?: string; error?: string };
    if (!res.ok || !json.token) {
      return { ok: false, error: json.error || 'Authentication rejected.' };
    }
    setStoredAdminToken(json.token);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach Owner Auth server.' };
  }
}
