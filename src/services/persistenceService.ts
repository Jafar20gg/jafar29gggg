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
import { normalizePinCategory } from '../components/TacticalIcons';
import {
  getCategoryPreviewImage,
  STARTER_ARTICLES,
  STARTER_EARTH_SOURCES,
  STARTER_GAMES,
  STARTER_PINS,
} from '../data/starterData';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CustomMapOverlay,
  EarthStudioSource,
  GameEntry,
  NewsArticle,
  PinCategory,
  SpawnAvailability,
  TacticalPin,
} from '../types';

const KEYS = {
  games: 'vc_games_v2',
  articles: 'vc_articles_v1',
  earthSources: 'vc_earth_sources_v2',
  pins: 'vc_tactical_pins_v2',
  discoveredPins: 'vc_discovered_pins_v1',
  customOverlays: 'vc_custom_overlays_v1',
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

function normalizeAvailability(raw?: string): SpawnAvailability {
  if (raw === 'night' || raw === 'day' || raw === 'conditional') return raw;
  return 'always';
}

export function normalizePinShape(raw: Partial<TacticalPin> & { id: string }): TacticalPin {
  const category: PinCategory = normalizePinCategory(raw.category);
  const starterMatch = STARTER_PINS.find((p) => p.id === raw.id);
  const titleAr = raw.title?.ar || starterMatch?.title.ar || raw.title?.en || 'علامة سرية';
  const titleEn = raw.title?.en || starterMatch?.title.en || raw.title?.ar || 'Secret Marker';
  const descAr = raw.description?.ar || starterMatch?.description.ar || '';
  const descEn = raw.description?.en || starterMatch?.description.en || '';

  const mappedGameId =
    raw.gameId === 'leonida_protocol'
      ? 'gta6_leonida'
      : raw.gameId || starterMatch?.gameId || 'gta6_leonida';

  const parsedLat = Number(raw.lat);
  const parsedLng = Number(raw.lng);
  const isLegacyEarthCoord =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLng < 0 &&
    Math.abs(parsedLat) <= 90;

  const finalLat =
    Number.isFinite(parsedLat) && !isLegacyEarthCoord
      ? parsedLat
      : (starterMatch?.lat ?? 500);
  const finalLng =
    Number.isFinite(parsedLng) && !isLegacyEarthCoord
      ? parsedLng
      : (starterMatch?.lng ?? 500);

  return {
    id: raw.id,
    gameId: mappedGameId,
    title: { ar: titleAr, en: titleEn },
    category,
    lat: finalLat,
    lng: finalLng,
    sectorLabel: raw.sectorLabel || starterMatch?.sectorLabel || 'Sector 01',
    description: { ar: descAr, en: descEn },
    spawnTiming: {
      availability: normalizeAvailability(
        raw.spawnTiming?.availability || starterMatch?.spawnTiming.availability,
      ),
      timingLabel: {
        ar: raw.spawnTiming?.timingLabel?.ar || starterMatch?.spawnTiming.timingLabel.ar || 'متاح دائماً 24/7',
        en: raw.spawnTiming?.timingLabel?.en || starterMatch?.spawnTiming.timingLabel.en || 'Always Available 24/7',
      },
      respawnTimer: {
        ar: raw.spawnTiming?.respawnTimer?.ar || starterMatch?.spawnTiming.respawnTimer.ar || 'كل 15 دقيقة',
        en: raw.spawnTiming?.respawnTimer?.en || starterMatch?.spawnTiming.respawnTimer.en || 'Every 15 minutes',
      },
      weatherCondition: {
        ar: raw.spawnTiming?.weatherCondition?.ar || starterMatch?.spawnTiming.weatherCondition.ar || 'جميع الأحوال الجوية',
        en: raw.spawnTiming?.weatherCondition?.en || starterMatch?.spawnTiming.weatherCondition.en || 'Any Weather',
      },
    },
    guide: {
      accessRoute: {
        ar: raw.guide?.accessRoute?.ar || starterMatch?.guide.accessRoute.ar || descAr || 'توجّه مباشرة إلى الإحداثيات المحددة وافحص المداخل الجانبية.',
        en: raw.guide?.accessRoute?.en || starterMatch?.guide.accessRoute.en || descEn || 'Approach the pinned coordinates and inspect side entrances.',
      },
      hazards: {
        ar: raw.guide?.hazards?.ar || starterMatch?.guide.hazards.ar || 'دوريات استطلاع متقطعة في المحيط.',
        en: raw.guide?.hazards?.en || starterMatch?.guide.hazards.en || 'Intermittent perimeter patrols.',
      },
      expectedReward: {
        ar: raw.guide?.expectedReward?.ar || starterMatch?.guide.expectedReward.ar || 'عتاد نادر ومكافأة استكشاف.',
        en: raw.guide?.expectedReward?.en || starterMatch?.guide.expectedReward.en || 'Rare loot & exploration reward.',
      },
    },
    previewImage:
      raw.previewImage ||
      starterMatch?.previewImage ||
      getCategoryPreviewImage(category),
    discovered: Boolean(raw.discovered),
    status: raw.status === 'draft' ? 'draft' : 'published',
    updatedAt: Number(raw.updatedAt || Date.now()),
  };
}

export function loadDiscoveredPinIds(): string[] {
  const stored = readJsonStorage<unknown>(KEYS.discoveredPins, []);
  if (!Array.isArray(stored)) return [];
  return stored.filter((id): id is string => typeof id === 'string');
}

export function saveDiscoveredPinIds(ids: string[]): void {
  writeJsonStorage(KEYS.discoveredPins, Array.from(new Set(ids)));
}

export function toggleDiscoveredPinId(pinId: string): string[] {
  const current = new Set(loadDiscoveredPinIds());
  if (current.has(pinId)) current.delete(pinId);
  else current.add(pinId);
  const next = Array.from(current);
  saveDiscoveredPinIds(next);
  return next;
}

export function loadLocalGames(): GameEntry[] {
  const stored = readJsonStorage<GameEntry[] | null>(KEYS.games, null);
  const isValidGameList =
    Array.isArray(stored) &&
    stored.length > 0 &&
    stored.every((g) => Boolean(g?.defaultMap?.satelliteImage));
  if (!isValidGameList) {
    writeJsonStorage(KEYS.games, STARTER_GAMES);
    return STARTER_GAMES;
  }
  const starterMap = new Map(STARTER_GAMES.map((g) => [g.id, g]));
  let dirty = false;
  const refreshed = stored.map((g) => {
    const starter = starterMap.get(g.id);
    if (!starter) return g;
    const hasLegacyJargon =
      g.overview?.ar?.includes('CRS.Simple') ||
      g.overview?.en?.includes('CRS.Simple') ||
      g.keyFeatures?.ar?.some((f) => f.includes('CRS.Simple')) ||
      g.keyFeatures?.en?.some((f) => f.includes('CRS.Simple'));
    const hasOutdatedArt =
      (g.id === 'rdr2_frontier' || g.id === 'aetheria_chronicles') &&
      (g.heroImage !== starter.heroImage ||
        g.gallery?.some(
          (img) =>
            img.includes('game_aetherium_knight') || img.includes('hero_obsidian_citadel'),
        ));
    const hasOutdatedGtaCopy =
      g.id === 'gta6_leonida' &&
      (g.overview?.ar?.includes('9,640') || g.overview?.en?.includes('9,640'));
    const needsTotalSync =
      g.id === 'gta6_leonida' &&
      (g.communityPulse?.totalLocations !== starter.communityPulse.totalLocations ||
        g.communityPulse?.mappedPins === 214);
    if (hasLegacyJargon || hasOutdatedArt || hasOutdatedGtaCopy || needsTotalSync) {
      dirty = true;
      return {
        ...g,
        heroImage: hasOutdatedArt ? starter.heroImage : g.heroImage,
        gallery: hasOutdatedArt ? starter.gallery : g.gallery,
        overview: hasLegacyJargon || hasOutdatedGtaCopy ? starter.overview : g.overview,
        keyFeatures: hasLegacyJargon || hasOutdatedGtaCopy ? starter.keyFeatures : g.keyFeatures,
        communityPulse: needsTotalSync
          ? {
              ...g.communityPulse,
              mappedPins: starter.communityPulse.mappedPins,
              totalLocations: starter.communityPulse.totalLocations,
            }
          : g.communityPulse,
      };
    }
    return g;
  });
  const existingIds = new Set(refreshed.map((g) => g.id));
  const missingStarter = STARTER_GAMES.filter((g) => !existingIds.has(g.id));
  if (missingStarter.length > 0) {
    const merged = [...refreshed, ...missingStarter];
    writeJsonStorage(KEYS.games, merged);
    return merged;
  }
  if (dirty) {
    writeJsonStorage(KEYS.games, refreshed);
  }
  return refreshed;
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
  const starterMap = new Map(STARTER_ARTICLES.map((a) => [a.id, a]));
  let dirty = false;
  const refreshed = stored.map((a) => {
    const starter = starterMap.get(a.id);
    if (
      starter &&
      a.updatedAt <= starter.updatedAt &&
      (a.excerpt?.ar?.includes('CRS.Simple') ||
        a.excerpt?.en?.includes('CRS.Simple') ||
        a.body?.en?.includes('CRS.Simple') ||
        a.excerpt?.ar?.includes('9,640') ||
        (a.id === 'art_rdr2_frontier_gold' && a.coverImage !== starter.coverImage))
    ) {
      dirty = true;
      return starter;
    }
    return a;
  });
  if (dirty) {
    writeJsonStorage(KEYS.articles, refreshed);
  }
  return refreshed;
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
  const discoveredSet = new Set(loadDiscoveredPinIds());
  const stored = readJsonStorage<TacticalPin[] | null>(KEYS.pins, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    const initial = STARTER_PINS.map((p) => ({
      ...normalizePinShape(p),
      discovered: discoveredSet.has(p.id) || Boolean(p.discovered),
    }));
    writeJsonStorage(KEYS.pins, initial);
    return initial;
  }

  // Normalize existing pins and merge any missing new category starter pins cleanly
  const normalized = stored.map((p) => {
    const clean = normalizePinShape(p);
    return {
      ...clean,
      discovered: discoveredSet.has(clean.id) || Boolean(clean.discovered),
    };
  });
  const existingIds = new Set(normalized.map((p) => p.id));
  const missingStarter = STARTER_PINS.filter((s) => !existingIds.has(s.id)).map((s) => ({
    ...normalizePinShape(s),
    discovered: discoveredSet.has(s.id),
  }));
  const merged = [...normalized, ...missingStarter];
  if (missingStarter.length > 0) {
    writeJsonStorage(KEYS.pins, merged);
  }
  return merged;
}

export function saveLocalPins(pins: TacticalPin[]): void {
  writeJsonStorage(KEYS.pins, pins.map(normalizePinShape));
}

export function loadCustomOverlays(): CustomMapOverlay[] {
  const stored = readJsonStorage<CustomMapOverlay[] | null>(KEYS.customOverlays, null);
  if (!stored || !Array.isArray(stored)) return [];
  return stored;
}

export function saveCustomOverlays(overlays: CustomMapOverlay[]): void {
  writeJsonStorage(KEYS.customOverlays, overlays);
}

export async function loadPublicMarkersCatalog(): Promise<TacticalPin[] | null> {
  try {
    const res = await fetch('./data/markers.json');
    if (!res.ok) return null;
    const json = (await res.json()) as { markers?: Array<Partial<TacticalPin> & { id: string }> };
    if (!json || !Array.isArray(json.markers)) return null;
    const discoveredSet = new Set(loadDiscoveredPinIds());
    return json.markers
      .filter((m) => Boolean(m && m.id))
      .map((m) => ({
        ...normalizePinShape(m),
        discovered: discoveredSet.has(m.id),
      }));
  } catch {
    return null;
  }
}

export function clearAllLocalAndResetToStarter(): {
  games: GameEntry[];
  articles: NewsArticle[];
  earthSources: EarthStudioSource[];
  pins: TacticalPin[];
  customOverlays: CustomMapOverlay[];
} {
  const cleanPins = STARTER_PINS.map(normalizePinShape);
  writeJsonStorage(KEYS.games, STARTER_GAMES);
  writeJsonStorage(KEYS.articles, STARTER_ARTICLES);
  writeJsonStorage(KEYS.earthSources, STARTER_EARTH_SOURCES);
  writeJsonStorage(KEYS.pins, cleanPins);
  writeJsonStorage(KEYS.discoveredPins, []);
  writeJsonStorage(KEYS.customOverlays, []);
  return {
    games: STARTER_GAMES,
    articles: STARTER_ARTICLES,
    earthSources: STARTER_EARTH_SOURCES,
    pins: cleanPins,
    customOverlays: [],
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

    const discoveredSet = new Set(loadDiscoveredPinIds());
    const cloudPins: TacticalPin[] = pinSnap.docs
      .map((d) => ({ docId: d.id, data: d.data() }))
      .filter(({ docId, data }) => {
        if (docId.startsWith('pin_leonida_')) return false;
        const rawLat = Number(data.lat ?? 500);
        const rawLng = Number(data.lng ?? 500);
        if (rawLng < 0 && Math.abs(rawLat) <= 90) return false;
        return true;
      })
      .map(({ docId, data }) => {
        return normalizePinShape({
          id: String(data.id || docId),
          gameId: String(data.gameId || 'gta6_leonida'),
          title: { ar: String(data.titleAr || ''), en: String(data.titleEn || '') },
          category: normalizePinCategory(data.category),
          lat: Number(data.lat ?? 500),
          lng: Number(data.lng ?? 500),
          sectorLabel: String(data.sectorLabel || ''),
          description: { ar: String(data.descriptionAr || ''), en: String(data.descriptionEn || '') },
          spawnTiming: {
            availability: normalizeAvailability(data.spawnAvailability),
            timingLabel: {
              ar: String(data.timingAr || ''),
              en: String(data.timingEn || ''),
            },
            respawnTimer: {
              ar: String(data.respawnAr || ''),
              en: String(data.respawnEn || ''),
            },
            weatherCondition: {
              ar: String(data.weatherAr || ''),
              en: String(data.weatherEn || ''),
            },
          },
          guide: {
            accessRoute: {
              ar: String(data.accessAr || ''),
              en: String(data.accessEn || ''),
            },
            hazards: {
              ar: String(data.hazardsAr || ''),
              en: String(data.hazardsEn || ''),
            },
            expectedReward: {
              ar: String(data.rewardAr || ''),
              en: String(data.rewardEn || ''),
            },
          },
          discovered: discoveredSet.has(String(data.id || docId)),
          status: data.status === 'draft' ? 'draft' : 'published',
          updatedAt: Date.now(),
        });
      });

    const cloudSources: EarthStudioSource[] = srcSnap.docs
      .map((d) => ({ docId: d.id, data: d.data() }))
      .filter(({ docId, data }) => {
        if (docId.startsWith('es_leonida_')) return false;
        const b = data.bounds as { minLng?: number; minLat?: number } | undefined;
        if (b && Number(b.minLng) < 0 && Math.abs(Number(b.minLat ?? 0)) <= 90) return false;
        return true;
      })
      .map(({ docId, data }) => {
        const rawGameId = String(data.gameId || 'gta6_leonida');
        return {
          id: String(data.id || docId),
          gameId: rawGameId === 'leonida_protocol' ? 'gta6_leonida' : rawGameId,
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

export async function syncPinToFirestore(rawPin: TacticalPin): Promise<boolean> {
  if (!canWriteToFirestore() || !auth.currentUser) return false;
  const pin = normalizePinShape(rawPin);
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
      spawnAvailability: pin.spawnTiming.availability,
      timingAr: (pin.spawnTiming.timingLabel.ar || '').slice(0, 120),
      timingEn: (pin.spawnTiming.timingLabel.en || '').slice(0, 120),
      respawnAr: (pin.spawnTiming.respawnTimer.ar || '').slice(0, 120),
      respawnEn: (pin.spawnTiming.respawnTimer.en || '').slice(0, 120),
      weatherAr: (pin.spawnTiming.weatherCondition.ar || '').slice(0, 120),
      weatherEn: (pin.spawnTiming.weatherCondition.en || '').slice(0, 120),
      accessAr: (pin.guide.accessRoute.ar || '').slice(0, 600),
      accessEn: (pin.guide.accessRoute.en || '').slice(0, 600),
      hazardsAr: (pin.guide.hazards.ar || '').slice(0, 400),
      hazardsEn: (pin.guide.hazards.en || '').slice(0, 400),
      rewardAr: (pin.guide.expectedReward.ar || '').slice(0, 300),
      rewardEn: (pin.guide.expectedReward.en || '').slice(0, 300),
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
  mode: 'passcode_ready' | 'google_only' | 'unavailable';
  sessionValid: boolean;
}> {
  try {
    const statusRes = await fetch('/api/admin-auth/status');
    if (!statusRes.ok) return { mode: 'unavailable', sessionValid: false };
    const statusJson = (await statusRes.json()) as { mode?: string };
    const mode = statusJson.mode === 'passcode_ready' ? 'passcode_ready' : 'google_only';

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
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin-auth/login', {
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
