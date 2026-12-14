import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, isFirestoreCloudEnabled } from '../firebase';
import { isOwnerAdminEmail } from '../config/backendConfig';
import { canonicalizeGameId, canonicalizeMapId } from './gameIsolation';
import {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExplorationRoute,
  ExploreMapConfig,
  GameAnswerRecord,
  GameDefinition,
  GameGenreCategory,
  GameNewsItem,
  GameQuestionRecord,
  GameSecretGuide,
  GameThemePreset,
  MapBackupSource,
  MapSourceType,
  PlatformLocale,
  PlatformStats,
  StaticGamesCatalogFile,
  StaticMapFile,
} from '../types';

const VALID_THEME_PRESETS: readonly GameThemePreset[] = [
  'auto',
  'arma_tactical',
  'gta_vice',
  'rdr_frontier',
  'elden_gold',
  'witcher_steel',
  'cyberpunk_amber',
  'skyrim_nordic',
  'zelda_zonai',
  'survival_tactical',
];

function sanitizeThemePreset(raw: unknown): GameThemePreset | undefined {
  return typeof raw === 'string' && VALID_THEME_PRESETS.includes(raw as GameThemePreset)
    ? (raw as GameThemePreset)
    : undefined;
}

function sanitizeGenre(raw: unknown): GameGenreCategory | undefined {
  return raw === 'open_world' || raw === 'action_rpg' || raw === 'survival_classic'
    ? raw
    : undefined;
}
import { handleFirestoreError, OperationType } from './communityMarkersService';
import {
  getCachedMapBlobUrl,
  getDefaultSameGameMapAsset,
  isBlockedExternalEmbedSite,
  normalizePortableAssetPath,
  PreparedUploadedImage,
  reassembleChunksToObjectUrl,
  sanitizeBackupSources,
} from './mapImageService';
import {
  adsConfigToSlotList,
  adSlotsToAdsConfig,
  getStaticMapJsonPath,
  isValidCommunityMarker,
  normalizeAdSlots,
  normalizeNewsItem,
  pruneBrokenExploreMapsAndSecrets,
  resolveRelativeAssetUrl,
  sanitizeDirectLinkUrl,
  sanitizeExploreMapConfig,
} from './staticDataService';

const LOCAL_GAME_ORDER_KEY = 'multigame_local_game_order_v1';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function slugifyId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const base = cleaned || fallbackPrefix;
  return `${base}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 40);
}

export function loadLocalGameOrder(): string[] {
  try {
    const storage =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
    if (!storage) return [];
    const raw = storage.getItem(LOCAL_GAME_ORDER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveLocalGameOrder(order: string[]): void {
  try {
    const storage =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
    if (!storage) return;
    storage.setItem(LOCAL_GAME_ORDER_KEY, JSON.stringify(order.slice(0, 100)));
  } catch {
    // ignore storage errors
  }
}

export function subscribeToCustomGames(
  onUpdate: (games: GameDefinition[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate([]);
    return () => {};
  }
  const path = 'custom_games';
  const q = query(collection(db, path), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const list: GameDefinition[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const themePreset = sanitizeThemePreset(d.themePreset);
        const genre = sanitizeGenre(d.genre);
        const releaseYear = Number.isFinite(Number(d.releaseYear)) ? Number(d.releaseYear) : undefined;
        list.push({
          id: String(d.gameId || docSnap.id),
          name: String(d.name || 'Custom Game'),
          nameAr: String(d.nameAr || d.name || 'لعبة مخصصة'),
          shortName: String(d.shortName || d.name || 'Game'),
          badgeText: String(d.badgeText || 'Map'),
          description: String(d.description || ''),
          descriptionAr: String(d.descriptionAr || ''),
          accentColor: String(d.accentColor || '#fbbf24'),
          ...(themePreset ? { themePreset } : {}),
          ...(genre ? { genre } : {}),
          ...(releaseYear ? { releaseYear } : {}),
          sortOrder: Number.isFinite(Number(d.sortOrder)) ? Number(d.sortOrder) : 50,
          isBuiltIn: false,
          authorUid: String(d.authorUid || ''),
          mode: 'community_explore',
          storageNamespace: `game_${String(d.gameId || docSnap.id)}`,
          maps: [],
        });
      });
      list.sort((a, b) => (a.sortOrder ?? 50) - (b.sortOrder ?? 50));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToCustomMaps(
  onUpdate: (maps: ExploreMapConfig[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate([]);
    return () => {};
  }
  const path = 'custom_maps';
  const q = query(collection(db, path), limit(200));

  return onSnapshot(
    q,
    (snap) => {
      const list: ExploreMapConfig[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const sourceType = (d.sourceType as MapSourceType) || 'image_url';
        const sourceUrl = String(d.sourceUrl || '');
        const backupSources = sanitizeBackupSources(d.backupSources);
        const dataFiles = Array.isArray(d.dataFiles)
          ? d.dataFiles.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 8)
          : [];
        const canonGame = canonicalizeGameId(String(d.gameId || 'gta6'));
        const rawName = String(d.name || 'Custom Map');
        const canonMap = canonicalizeMapId(canonGame, String(d.mapId || docSnap.id), rawName);
        const isGta6Leonida = canonGame === 'gta6' && canonMap === 'leonida';
        const sanitizedMap = sanitizeExploreMapConfig({
          mapId: canonMap,
          gameId: canonGame,
          name: isGta6Leonida ? 'Leonida' : rawName,
          nameAr: isGta6Leonida ? 'ليونيدا' : String(d.nameAr || rawName || 'خريطة مخصصة'),
          description: String(d.description || ''),
          descriptionAr: String(d.descriptionAr || ''),
          sourceType,
          sourceUrl,
          imageUrl: sourceUrl,
          ...(backupSources.length > 0 ? { backupSources } : {}),
          ...(dataFiles.length > 0 ? { dataFiles } : {}),
          coordWidth: Number(d.coordWidth) || 5000,
          coordHeight: Number(d.coordHeight) || 5000,
          minZoom: Number.isFinite(Number(d.minZoom)) ? Number(d.minZoom) : -3,
          maxNativeZoom: Number.isFinite(Number(d.maxNativeZoom)) ? Number(d.maxNativeZoom) : 4,
          maxZoom: Number.isFinite(Number(d.maxZoom)) ? Number(d.maxZoom) : 6,
          tileSize: Number.isFinite(Number(d.tileSize)) ? Number(d.tileSize) : 256,
          chunkCount: Number(d.chunkCount) || 0,
          mimeType: String(d.mimeType || 'image/jpeg'),
          isCustom: true,
          authorUid: String(d.authorUid || ''),
          updatedAtMs: toMillis(d.updatedAt),
        });
        if (sanitizedMap) {
          list.push(sanitizedMap);
        }
      });
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToCatalogOrder(
  onUpdate: (order: string[]) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate(loadLocalGameOrder());
    return () => {};
  }
  const ref = doc(db, 'platform_config', 'catalog');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(loadLocalGameOrder());
        return;
      }
      const raw = snap.data()?.gameOrder;
      if (Array.isArray(raw)) {
        const cleaned = raw.filter((x): x is string => typeof x === 'string');
        saveLocalGameOrder(cleaned);
        onUpdate(cleaned);
      }
    },
    () => {
      // Fallback gracefully to local ordering if offline or rule prevents read
      onUpdate(loadLocalGameOrder());
    },
  );
}

export async function saveCatalogGameOrder(
  gameOrder: string[],
  user: User | null,
): Promise<{ cloudSaved: boolean }> {
  const cleaned = gameOrder.slice(0, 100);
  saveLocalGameOrder(cleaned);

  if (!isFirestoreCloudEnabled() || !user || !isOwnerAdminEmail(user.email)) {
    return { cloudSaved: false };
  }

  const path = 'platform_config/catalog';
  try {
    await setDoc(doc(db, 'platform_config', 'catalog'), {
      gameOrder: cleaned,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return { cloudSaved: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SaveCustomGameInput {
  gameId?: string;
  name: string;
  nameAr: string;
  shortName: string;
  badgeText: string;
  description: string;
  descriptionAr: string;
  accentColor: string;
  themePreset?: GameThemePreset;
  genre?: GameGenreCategory;
  releaseYear?: number;
  sortOrder: number;
}

export async function saveCustomGame(
  input: SaveCustomGameInput,
  user: User,
): Promise<string> {
  const isEdit = Boolean(input.gameId);
  const gameId = input.gameId || slugifyId(input.name, 'game');
  const path = `custom_games/${gameId}`;
  const themePreset = sanitizeThemePreset(input.themePreset) || 'auto';
  const genre = sanitizeGenre(input.genre) || 'open_world';

  try {
    if (isEdit) {
      const existingSnap = await getDoc(doc(db, 'custom_games', gameId));
      if (!existingSnap.exists()) {
        throw new Error('Game not found.');
      }
      const existing = existingSnap.data();
      await setDoc(doc(db, 'custom_games', gameId), {
        gameId,
        name: input.name.trim().slice(0, 80),
        nameAr: (input.nameAr || input.name).trim().slice(0, 80),
        shortName: (input.shortName || input.name).trim().slice(0, 30),
        badgeText: (input.badgeText || 'Map').trim().slice(0, 24),
        description: input.description.trim().slice(0, 300),
        descriptionAr: input.descriptionAr.trim().slice(0, 300),
        accentColor: /^#[0-9a-fA-F]{3,8}$/.test(input.accentColor) ? input.accentColor : '#fbbf24',
        themePreset,
        genre,
        ...(input.releaseYear ? { releaseYear: Math.round(input.releaseYear) } : {}),
        sortOrder: Math.max(0, Math.min(10000, Math.round(input.sortOrder))),
        authorUid: existing.authorUid,
        createdAt: existing.createdAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'custom_games', gameId), {
        gameId,
        name: input.name.trim().slice(0, 80),
        nameAr: (input.nameAr || input.name).trim().slice(0, 80),
        shortName: (input.shortName || input.name).trim().slice(0, 30),
        badgeText: (input.badgeText || 'Map').trim().slice(0, 24),
        description: input.description.trim().slice(0, 300),
        descriptionAr: input.descriptionAr.trim().slice(0, 300),
        accentColor: /^#[0-9a-fA-F]{3,8}$/.test(input.accentColor) ? input.accentColor : '#fbbf24',
        themePreset,
        genre,
        ...(input.releaseYear ? { releaseYear: Math.round(input.releaseYear) } : {}),
        sortOrder: Math.max(0, Math.min(10000, Math.round(input.sortOrder))),
        authorUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return gameId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCustomGame(gameId: string): Promise<void> {
  const path = `custom_games/${gameId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'custom_games', gameId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CreateExternalMapInput {
  gameId: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  sourceType: 'image_url' | 'xyz_tiles' | 'iframe_embed';
  sourceUrl: string;
  backupSources?: MapBackupSource[];
  dataFiles?: string[];
  coordWidth: number;
  coordHeight: number;
  minZoom: number;
  maxNativeZoom: number;
  maxZoom: number;
  tileSize: number;
}

export async function createExternalCustomMap(
  input: CreateExternalMapInput,
  user: User,
): Promise<string> {
  if (isBlockedExternalEmbedSite(input.sourceUrl)) {
    throw new Error('Blocked external embed URL cannot be saved as a map source.');
  }
  const mapId = slugifyId(input.name, 'map');
  const path = `custom_maps/${mapId}`;
  const cleanBackups = sanitizeBackupSources(input.backupSources || []);
  const cleanDataFiles = Array.isArray(input.dataFiles)
    ? input.dataFiles
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.includes('..') && (/^https?:\/\//i.test(s) || s.startsWith('./')))
        .slice(0, 8)
    : [];

  try {
    await setDoc(doc(db, 'custom_maps', mapId), {
      mapId,
      gameId: input.gameId,
      name: input.name.trim().slice(0, 80),
      nameAr: (input.nameAr || input.name).trim().slice(0, 80),
      description: input.description.trim().slice(0, 300),
      descriptionAr: input.descriptionAr.trim().slice(0, 300),
      sourceType: input.sourceType,
      sourceUrl: input.sourceUrl.trim().slice(0, 1000),
      ...(cleanBackups.length > 0 ? { backupSources: cleanBackups } : {}),
      ...(cleanDataFiles.length > 0 ? { dataFiles: cleanDataFiles } : {}),
      coordWidth: Math.max(100, Math.min(10000, Math.round(input.coordWidth))),
      coordHeight: Math.max(100, Math.min(10000, Math.round(input.coordHeight))),
      minZoom: Math.max(-6, Math.min(4, Math.round(input.minZoom))),
      maxNativeZoom: Math.max(0, Math.min(22, Math.round(input.maxNativeZoom))),
      maxZoom: Math.max(0, Math.min(22, Math.round(input.maxZoom))),
      tileSize: Math.max(128, Math.min(1024, Math.round(input.tileSize))),
      chunkCount: 0,
      mimeType: '',
      authorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return mapId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCustomGameCloud(
  input: Omit<SaveCustomGameInput, 'sortOrder'> & { gameId: string; sortOrder?: number },
  user: User,
): Promise<string> {
  const gameId = canonicalizeGameId(input.gameId || input.name) || 'custom_game';
  if (gameId === 'arma_reforger') {
    throw new Error('Arma Reforger is isolated and cannot be overwritten via custom catalog.');
  }
  const path = `custom_games/${gameId}`;
  const themePreset = sanitizeThemePreset(input.themePreset) || 'auto';
  const genre = sanitizeGenre(input.genre) || 'open_world';
  const sortOrder = Math.max(0, Math.min(10000, Math.round(input.sortOrder ?? 40)));

  try {
    const ref = doc(db, 'custom_games', gameId);
    const existingSnap = await getDoc(ref);
    const existing = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      gameId,
      name: input.name.trim().slice(0, 80),
      nameAr: (input.nameAr || input.name).trim().slice(0, 80),
      shortName: (input.shortName || input.name).trim().slice(0, 30),
      badgeText: (input.badgeText || 'Map').trim().slice(0, 24),
      description: (input.description || '').trim().slice(0, 300),
      descriptionAr: (input.descriptionAr || '').trim().slice(0, 300),
      accentColor: /^#[0-9a-fA-F]{3,8}$/.test(input.accentColor) ? input.accentColor : '#fbbf24',
      themePreset,
      genre,
      ...(input.releaseYear ? { releaseYear: Math.round(input.releaseYear) } : {}),
      sortOrder,
      authorUid: existing?.authorUid || user.uid,
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return gameId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCustomMapCloud(
  input: {
    gameId: string;
    mapId: string;
    name: string;
    nameAr: string;
    description?: string;
    descriptionAr?: string;
    sourceType?: MapSourceType;
    sourceUrl: string;
    backupSources?: MapBackupSource[];
    dataFiles?: string[];
    coordWidth: number;
    coordHeight: number;
    minZoom?: number;
    maxNativeZoom?: number;
    maxZoom?: number;
    tileSize?: number;
  },
  user: User,
): Promise<string> {
  const gameId = canonicalizeGameId(input.gameId || 'custom_game');
  if (gameId === 'arma_reforger') {
    throw new Error('Arma Reforger maps are isolated and cannot be overwritten via custom catalog.');
  }
  const mapId = canonicalizeMapId(gameId, input.mapId || 'world', input.name);
  const path = `custom_maps/${mapId}`;
  const cleanBackups = sanitizeBackupSources(input.backupSources || []);
  const cleanDataFiles = Array.isArray(input.dataFiles)
    ? input.dataFiles
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.includes('..') && (/^https?:\/\//i.test(s) || s.startsWith('./')))
        .slice(0, 8)
    : [];
  const sourceType: 'image_url' | 'xyz_tiles' | 'iframe_embed' =
    input.sourceType === 'xyz_tiles' || input.sourceType === 'iframe_embed'
      ? input.sourceType
      : 'image_url';
  const rawUrl = (input.sourceUrl || getDefaultSameGameMapAsset(gameId, mapId)).trim().slice(0, 1000);
  if (isBlockedExternalEmbedSite(rawUrl)) {
    throw new Error('Blocked external embed URL cannot be saved to cloud custom maps.');
  }
  const sourceUrl = rawUrl;

  try {
    const ref = doc(db, 'custom_maps', mapId);
    const existingSnap = await getDoc(ref);
    const existing = existingSnap.exists() ? existingSnap.data() : null;
    await setDoc(ref, {
      mapId,
      gameId,
      name: input.name.trim().slice(0, 80),
      nameAr: (input.nameAr || input.name).trim().slice(0, 80),
      description: (input.description || '').trim().slice(0, 300),
      descriptionAr: (input.descriptionAr || '').trim().slice(0, 300),
      sourceType,
      sourceUrl,
      ...(cleanBackups.length > 0 ? { backupSources: cleanBackups } : {}),
      ...(cleanDataFiles.length > 0 ? { dataFiles: cleanDataFiles } : {}),
      coordWidth: Math.max(100, Math.min(10000, Math.round(input.coordWidth || 8192))),
      coordHeight: Math.max(100, Math.min(10000, Math.round(input.coordHeight || 8192))),
      minZoom: Math.max(-6, Math.min(4, Math.round(input.minZoom ?? -3))),
      maxNativeZoom: Math.max(0, Math.min(22, Math.round(input.maxNativeZoom ?? 4))),
      maxZoom: Math.max(0, Math.min(22, Math.round(input.maxZoom ?? 6))),
      tileSize: Math.max(128, Math.min(1024, Math.round(input.tileSize ?? 256))),
      chunkCount: 0,
      mimeType: '',
      authorUid: existing?.authorUid || user.uid,
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return mapId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CreateUploadedMapInput {
  gameId: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  prepared: PreparedUploadedImage;
}

export async function createUploadedCustomMap(
  input: CreateUploadedMapInput,
  user: User,
): Promise<string> {
  const mapId = slugifyId(input.name, 'upmap');
  const path = `custom_maps/${mapId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'custom_maps', mapId), {
      mapId,
      gameId: input.gameId,
      name: input.name.trim().slice(0, 80),
      nameAr: (input.nameAr || input.name).trim().slice(0, 80),
      description: input.description.trim().slice(0, 300),
      descriptionAr: input.descriptionAr.trim().slice(0, 300),
      sourceType: 'uploaded_image',
      sourceUrl: '',
      coordWidth: input.prepared.coordWidth,
      coordHeight: input.prepared.coordHeight,
      minZoom: -4,
      maxNativeZoom: 3,
      maxZoom: 4,
      tileSize: 256,
      chunkCount: input.prepared.chunks.length,
      mimeType: input.prepared.mimeType,
      authorUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    input.prepared.chunks.forEach((chunkData, idx) => {
      const chunkId = `chunk_${String(idx).padStart(2, '0')}`;
      batch.set(doc(db, 'custom_maps', mapId, 'chunks', chunkId), {
        mapId,
        index: idx,
        data: chunkData,
        authorUid: user.uid,
      });
    });

    await batch.commit();
    return mapId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomMap(mapId: string): Promise<void> {
  const path = `custom_maps/${mapId}`;
  try {
    const chunksSnap = await getDocs(
      query(collection(db, 'custom_maps', mapId, 'chunks'), limit(30)),
    );
    const batch = writeBatch(db);
    chunksSnap.forEach((c) => {
      batch.delete(c.ref);
    });
    batch.delete(doc(db, 'custom_maps', mapId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function resolveMapRenderUrl(mapConfig: ExploreMapConfig): Promise<string> {
  if (mapConfig.sourceType === 'uploaded_image') {
    const direct = mapConfig.sourceUrl || mapConfig.imageUrl;
    if (direct && (direct.startsWith('data:') || direct.startsWith('blob:'))) {
      return direct;
    }
  }

  if (mapConfig.sourceType !== 'uploaded_image') {
    return resolveRelativeAssetUrl(mapConfig.sourceUrl || mapConfig.imageUrl);
  }

  const cacheKey = `${mapConfig.mapId}_${mapConfig.updatedAtMs || 0}`;
  const cached = getCachedMapBlobUrl(cacheKey);
  if (cached) return cached;

  const path = `custom_maps/${mapConfig.mapId}/chunks`;
  try {
    const snap = await getDocs(
      query(collection(db, 'custom_maps', mapConfig.mapId, 'chunks'), limit(24)),
    );
    const chunks: Array<{ index: number; data: string }> = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      chunks.push({
        index: Number(d.index) || 0,
        data: String(d.data || ''),
      });
    });
    chunks.sort((a, b) => a.index - b.index);
    if (chunks.length === 0) {
      throw new Error('Map image data not found in cloud.');
    }
    return reassembleChunksToObjectUrl(
      cacheKey,
      chunks.map((c) => c.data),
      mapConfig.mimeType || 'image/jpeg',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface MarkerExportBundle {
  schemaVersion: 1;
  exportedAt: string;
  gameId: string;
  mapId: string;
  markers: Array<{
    title: string;
    description: string;
    accessGuide?: string;
    imageUrl?: string;
    pinned?: boolean;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
  }>;
}

export function buildMarkersExportJson(
  gameId: string,
  mapId: string,
  markers: CommunityMarkerRecord[],
): string {
  const payload: MarkerExportBundle = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    gameId,
    mapId,
    markers: markers.map((m) => ({
      title: m.title,
      description: m.description,
      ...(m.accessGuide ? { accessGuide: m.accessGuide } : {}),
      ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
      ...(m.pinned ? { pinned: true } : {}),
      category: m.category,
      x: m.x,
      z: m.z,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildStaticGamesCatalogJson(
  games: GameDefinition[],
  gameOrder: string[],
  adsConfig?: AdsConfig,
  adSlots?: AdSlotItem[],
): string {
  const slots = adSlots || (adsConfig ? adsConfigToSlotList(adsConfig) : undefined);
  const cleanedGames = games.map((g) => pruneBrokenExploreMapsAndSecrets(g));
  const payload: StaticGamesCatalogFile = {
    schemaVersion: 1,
    gameOrder: gameOrder.length > 0 ? gameOrder : cleanedGames.map((g) => g.id),
    games: cleanedGames.map((g, idx) => ({
      id: g.id,
      name: g.name,
      nameAr: g.nameAr,
      shortName: g.shortName,
      badgeText: g.badgeText,
      description: g.description || '',
      descriptionAr: g.descriptionAr || '',
      accentColor: g.accentColor || (g.mode === 'tactical_fcs' ? '#38bdf8' : '#fbbf24'),
      ...(g.themePreset ? { themePreset: g.themePreset } : {}),
      ...(g.genre ? { genre: g.genre } : {}),
      ...(g.releaseYear ? { releaseYear: g.releaseYear } : {}),
      sortOrder: idx,
      isBuiltIn: Boolean(g.isBuiltIn),
      mode: g.mode,
      storageNamespace: g.storageNamespace,
      ...(g.secrets && g.secrets.length > 0 ? { secrets: g.secrets } : {}),
      ...(g.maps
        ? {
            maps: g.maps.map((m) => {
              const primaryImgUrl = normalizePortableAssetPath(m.sourceUrl || m.imageUrl);
              const cleanDataFile = normalizePortableAssetPath(
                getStaticMapJsonPath(m.gameId, m.mapId, m.dataFile),
              );
              const cleanDataFiles =
                m.dataFiles && m.dataFiles.length > 0
                  ? m.dataFiles.map((d) => normalizePortableAssetPath(d)).filter(Boolean)
                  : undefined;
              const cleanBackups =
                m.backupSources && m.backupSources.length > 0
                  ? sanitizeBackupSources(m.backupSources, m.gameId)
                  : [];
              return {
                gameId: m.gameId,
                mapId: m.mapId,
                name: m.name,
                nameAr: m.nameAr,
                dataFile: cleanDataFile,
                ...(cleanDataFiles && cleanDataFiles.length > 0 ? { dataFiles: cleanDataFiles } : {}),
                sourceType: m.sourceType || 'image_url',
                imageUrl: primaryImgUrl,
                sourceUrl: primaryImgUrl,
                ...(cleanBackups.length > 0 ? { backupSources: cleanBackups } : {}),
                coordWidth: m.coordWidth,
                coordHeight: m.coordHeight,
                ...(m.minZoom !== undefined ? { minZoom: m.minZoom } : {}),
                ...(m.maxNativeZoom !== undefined ? { maxNativeZoom: m.maxNativeZoom } : {}),
                ...(m.maxZoom !== undefined ? { maxZoom: m.maxZoom } : {}),
                ...(m.tileSize !== undefined ? { tileSize: m.tileSize } : {}),
                description: m.description,
                descriptionAr: m.descriptionAr,
              };
            }),
          }
        : {}),
    })),
    ...(adsConfig ? { adsConfig } : {}),
    ...(slots ? { ads: slots } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildStaticMapFileJson(
  mapConfig: ExploreMapConfig,
  markers: CommunityMarkerRecord[],
  routes?: ExplorationRoute[],
): string {
  const sanitizedMap = sanitizeExploreMapConfig(mapConfig) || mapConfig;
  const maxW = Math.max(100, sanitizedMap.coordWidth || 8000);
  const maxH = Math.max(100, sanitizedMap.coordHeight || 8000);
  const validMarkers = markers.filter((m) => isValidCommunityMarker(m, maxW, maxH));
  const validMarkerIds = new Set(validMarkers.map((m) => m.id));
  const primaryImgUrl = normalizePortableAssetPath(sanitizedMap.sourceUrl || sanitizedMap.imageUrl);
  const cleanDataFile = normalizePortableAssetPath(
    getStaticMapJsonPath(sanitizedMap.gameId, sanitizedMap.mapId, sanitizedMap.dataFile),
  );
  const cleanDataFiles =
    sanitizedMap.dataFiles && sanitizedMap.dataFiles.length > 0
      ? sanitizedMap.dataFiles.map((d) => normalizePortableAssetPath(d)).filter(Boolean)
      : undefined;
  const cleanBackups =
    sanitizedMap.backupSources && sanitizedMap.backupSources.length > 0
      ? sanitizeBackupSources(sanitizedMap.backupSources, sanitizedMap.gameId)
      : [];
  const payload: StaticMapFile = {
    schemaVersion: 1,
    gameId: sanitizedMap.gameId,
    mapId: sanitizedMap.mapId,
    mapConfig: {
      gameId: sanitizedMap.gameId,
      mapId: sanitizedMap.mapId,
      name: sanitizedMap.name,
      nameAr: sanitizedMap.nameAr,
      dataFile: cleanDataFile,
      ...(cleanDataFiles && cleanDataFiles.length > 0 ? { dataFiles: cleanDataFiles } : {}),
      sourceType: sanitizedMap.sourceType || 'image_url',
      imageUrl: primaryImgUrl,
      sourceUrl: primaryImgUrl,
      ...(cleanBackups.length > 0 ? { backupSources: cleanBackups } : {}),
      coordWidth: sanitizedMap.coordWidth,
      coordHeight: sanitizedMap.coordHeight,
      ...(sanitizedMap.minZoom !== undefined ? { minZoom: sanitizedMap.minZoom } : {}),
      ...(sanitizedMap.maxNativeZoom !== undefined ? { maxNativeZoom: sanitizedMap.maxNativeZoom } : {}),
      ...(sanitizedMap.maxZoom !== undefined ? { maxZoom: sanitizedMap.maxZoom } : {}),
      ...(sanitizedMap.tileSize !== undefined ? { tileSize: sanitizedMap.tileSize } : {}),
      description: sanitizedMap.description,
      descriptionAr: sanitizedMap.descriptionAr,
    },
    markers: validMarkers.map((m) => ({
      id: m.id,
      gameId: sanitizedMap.gameId,
      mapId: sanitizedMap.mapId,
      title: m.title,
      description: m.description,
      ...(m.accessGuide ? { accessGuide: m.accessGuide } : {}),
      ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
      ...(m.pinned ? { pinned: true } : {}),
      ...(m.tipsCount ? { tipsCount: m.tipsCount } : {}),
      category: m.category,
      x: m.x,
      z: m.z,
      authorUid: m.authorUid,
      authorName: m.authorName,
      confirmCount: m.confirmCount,
      rejectCount: m.rejectCount,
      createdAtMs: m.createdAtMs,
      updatedAtMs: m.updatedAtMs,
      sourceScope: 'static',
    })),
    ...(routes && routes.length > 0
      ? {
          routes: routes
            .map((r) => ({
              ...r,
              markerIds: (r.markerIds || []).filter((id) => validMarkerIds.has(id)),
            }))
            .filter((r) => r.markerIds.length >= 2)
            .map((r) => ({
              id: r.id,
              gameId: sanitizedMap.gameId,
              mapId: sanitizedMap.mapId,
              title: r.title,
              description: r.description,
              markerIds: r.markerIds,
              authorUid: r.authorUid,
              authorName: r.authorName,
              createdAtMs: r.createdAtMs,
              sourceScope: 'static',
            })),
        }
      : {}),
  };
  return JSON.stringify(payload, null, 2);
}

const ALLOWED_CATEGORIES: readonly CommunityMarkerCategory[] = [
  'secret',
  'treasure',
  'mystery',
  'rare_vehicle',
  'weapon',
  'container_poi',
];

export function parseImportedMarkersJson(
  rawText: string,
): Array<{
  title: string;
  description: string;
  accessGuide?: string;
  imageUrl?: string;
  pinned?: boolean;
  category: CommunityMarkerCategory;
  x: number;
  z: number;
}> {
  const parsed = JSON.parse(rawText);
  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray(parsed.markers)
    ? parsed.markers
    : null;

  if (!rawList) {
    throw new Error('Invalid JSON structure: expected a markers array.');
  }

  const out: Array<{
    title: string;
    description: string;
    accessGuide?: string;
    imageUrl?: string;
    pinned?: boolean;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
  }> = [];

  for (const item of rawList.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 100) : '';
    const x = Number(item.x);
    const z = Number(item.z);
    if (title.length < 2 || !Number.isFinite(x) || !Number.isFinite(z)) continue;

    const category = ALLOWED_CATEGORIES.includes(item.category as CommunityMarkerCategory)
      ? (item.category as CommunityMarkerCategory)
      : 'secret';

    out.push({
      title,
      description: typeof item.description === 'string' ? item.description.trim().slice(0, 600) : '',
      ...(typeof item.accessGuide === 'string' && item.accessGuide.trim()
        ? { accessGuide: item.accessGuide.trim().slice(0, 500) }
        : {}),
      ...(typeof item.imageUrl === 'string' && item.imageUrl.trim()
        ? { imageUrl: item.imageUrl.trim().slice(0, 120000) }
        : {}),
      ...(item.pinned ? { pinned: true } : {}),
      category,
      x: Math.round(Math.max(0, Math.min(10000, x)) * 100) / 100,
      z: Math.round(Math.max(0, Math.min(10000, z)) * 100) / 100,
    });
  }

  if (out.length === 0) {
    throw new Error('No valid markers found in the imported file.');
  }

  return out;
}

export type BulkImportCategoryMode = 'auto' | 'secret' | 'treasure';

export interface BulkSecretsTreasuresImportResult {
  gameId: string;
  mapId: string;
  markers: CommunityMarkerRecord[];
  secretGuides: GameSecretGuide[];
  routes: ExplorationRoute[];
  mapConfigPatch?: Partial<ExploreMapConfig>;
  breakdown: {
    totalParsed: number;
    secretsCount: number;
    treasuresCount: number;
    mysteriesCount: number;
    vehiclesCount: number;
    poiCount: number;
    guidesCount: number;
    routesCount: number;
    skippedCount: number;
  };
}

function pickString(obj: Record<string, unknown>, keys: readonly string[]): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function sanitizeSafeMediaUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.startsWith('//')) return '';
  if (/^(https?:\/\/|\.\/|\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(trimmed)) {
    return trimmed.slice(0, 120000);
  }
  return '';
}

function inferBulkCategory(
  rawItem: Record<string, unknown>,
  bucketHint: CommunityMarkerCategory,
  mode: BulkImportCategoryMode,
): CommunityMarkerCategory {
  if (mode === 'secret') return 'secret';
  if (mode === 'treasure') return 'treasure';

  const rawCat = pickString(rawItem, ['category', 'type', 'kind', 'group']).toLowerCase();
  if (ALLOWED_CATEGORIES.includes(rawCat as CommunityMarkerCategory)) {
    return rawCat as CommunityMarkerCategory;
  }
  if (
    rawCat.includes('treasure') ||
    rawCat.includes('chest') ||
    rawCat.includes('vault') ||
    rawCat.includes('gold') ||
    rawCat.includes('loot') ||
    rawCat.includes('collect') ||
    rawCat.includes('stash') ||
    rawCat.includes('cache')
  ) {
    return 'treasure';
  }
  if (
    rawCat.includes('vehicle') ||
    rawCat.includes('car') ||
    rawCat.includes('boat') ||
    rawCat.includes('plane') ||
    rawCat.includes('heli') ||
    rawCat.includes('bike') ||
    rawCat.includes('mount')
  ) {
    return 'rare_vehicle';
  }
  if (
    rawCat.includes('mystery') ||
    rawCat.includes('easter') ||
    rawCat.includes('ufo') ||
    rawCat.includes('anomaly') ||
    rawCat.includes('myth') ||
    rawCat.includes('ghost')
  ) {
    return 'mystery';
  }
  if (
    rawCat.includes('weapon') ||
    rawCat.includes('gun') ||
    rawCat.includes('rifle') ||
    rawCat.includes('arsenal') ||
    rawCat.includes('ammo') ||
    rawCat.includes('sword')
  ) {
    return 'weapon';
  }
  if (
    rawCat.includes('poi') ||
    rawCat.includes('boss') ||
    rawCat.includes('landmark') ||
    rawCat.includes('container')
  ) {
    return 'container_poi';
  }
  if (
    rawCat.includes('secret') ||
    rawCat.includes('hidden') ||
    rawCat.includes('bunker')
  ) {
    return 'secret';
  }
  return bucketHint;
}

function extractItemCoordinates(
  rawItem: Record<string, unknown>,
  coordWidth: number,
  coordHeight: number,
): { x: number; z: number } | null {
  let rawX: unknown = rawItem.x ?? rawItem.posX ?? rawItem.lng;
  let rawZ: unknown = rawItem.z ?? rawItem.y ?? rawItem.posZ ?? rawItem.posY ?? rawItem.lat;
  let isPercent =
    rawItem.isPercent === true ||
    rawItem.coordUnit === 'percent' ||
    rawItem.unit === 'percent';

  if (
    (rawItem.xPct !== undefined || rawItem.percentX !== undefined) &&
    (rawItem.zPct !== undefined || rawItem.yPct !== undefined || rawItem.percentY !== undefined)
  ) {
    rawX = rawItem.xPct ?? rawItem.percentX;
    rawZ = rawItem.zPct ?? rawItem.yPct ?? rawItem.percentY;
    isPercent = true;
  }

  const nested = rawItem.coords ?? rawItem.coordinates ?? rawItem.position ?? rawItem.pos;
  if ((rawX === undefined || rawZ === undefined) && nested) {
    if (Array.isArray(nested) && nested.length >= 2) {
      rawX = nested[0];
      rawZ = nested[1];
    } else if (typeof nested === 'object') {
      const nObj = nested as Record<string, unknown>;
      rawX = nObj.x ?? nObj.lng ?? rawX;
      rawZ = nObj.z ?? nObj.y ?? nObj.lat ?? rawZ;
      if (nObj.unit === 'percent' || nObj.isPercent === true) {
        isPercent = true;
      }
    }
  }

  let numX = Number(rawX);
  let numZ = Number(rawZ);
  if (!Number.isFinite(numX) || !Number.isFinite(numZ)) {
    return null;
  }

  if (isPercent && coordWidth > 0 && coordHeight > 0 && numX >= 0 && numX <= 100 && numZ >= 0 && numZ <= 100) {
    numX = (numX / 100) * coordWidth;
    numZ = (numZ / 100) * coordHeight;
  }

  return {
    x: Math.round(Math.max(0, Math.min(10000, numX)) * 100) / 100,
    z: Math.round(Math.max(0, Math.min(10000, numZ)) * 100) / 100,
  };
}

function makeImportSlug(input: string): string {
  const cleaned = input.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned ? cleaned.slice(0, 28) : 'entry';
}

export function parseBulkSecretsAndTreasuresJson(
  rawText: string,
  options: {
    defaultGameId: string;
    defaultMapId: string;
    coordWidth?: number;
    coordHeight?: number;
    categoryMode?: BulkImportCategoryMode;
    authorName?: string;
    nowMs?: number;
  },
): BulkSecretsTreasuresImportResult {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || (typeof parsed !== 'object' && !Array.isArray(parsed))) {
    throw new Error('Invalid JSON: expected an array or game secrets/treasures object.');
  }

  const rootObj = !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  const nestedGame =
    rootObj?.game && typeof rootObj.game === 'object'
      ? (rootObj.game as Record<string, unknown>)
      : null;

  const resolvedGameId = (
    pickString(rootObj || {}, ['gameId']) ||
    pickString(nestedGame || {}, ['id', 'gameId']) ||
    options.defaultGameId
  )
    .trim()
    .slice(0, 48);

  if (!resolvedGameId || resolvedGameId === 'arma_reforger') {
    throw new Error('Arma Reforger tactical workspace is isolated and cannot be targeted by bulk map imports.');
  }

  const rootMapConfig =
    rootObj?.mapConfig && typeof rootObj.mapConfig === 'object'
      ? (rootObj.mapConfig as Record<string, unknown>)
      : null;

  const resolvedMapId = (
    pickString(rootObj || {}, ['mapId']) ||
    pickString(rootMapConfig || {}, ['mapId']) ||
    options.defaultMapId
  )
    .trim()
    .slice(0, 48);

  if (!resolvedMapId) {
    throw new Error('Target map ID is required for bulk Secrets & Treasures import.');
  }

  const coordWidth = Number(rootMapConfig?.coordWidth) || options.coordWidth || 8000;
  const coordHeight = Number(rootMapConfig?.coordHeight) || options.coordHeight || 8000;
  const categoryMode: BulkImportCategoryMode = options.categoryMode || 'auto';
  const now = options.nowMs || Date.now();
  const authorName = (options.authorName || 'Atlas Importer').trim().slice(0, 60) || 'Atlas Importer';

  const buckets: Array<{ list: unknown[]; hint: CommunityMarkerCategory }> = [];
  if (Array.isArray(parsed)) {
    buckets.push({ list: parsed, hint: 'secret' });
  } else if (rootObj) {
    if (Array.isArray(rootObj.secrets)) buckets.push({ list: rootObj.secrets, hint: 'secret' });
    if (Array.isArray(rootObj.treasures)) buckets.push({ list: rootObj.treasures, hint: 'treasure' });
    if (Array.isArray(rootObj.mysteries)) buckets.push({ list: rootObj.mysteries, hint: 'mystery' });
    if (Array.isArray(rootObj.vehicles)) buckets.push({ list: rootObj.vehicles, hint: 'rare_vehicle' });
    if (Array.isArray(rootObj.rareVehicles)) buckets.push({ list: rootObj.rareVehicles, hint: 'rare_vehicle' });
    if (Array.isArray(rootObj.pois)) buckets.push({ list: rootObj.pois, hint: 'container_poi' });
    if (Array.isArray(rootObj.markers)) buckets.push({ list: rootObj.markers, hint: 'secret' });
    if (Array.isArray(rootObj.locations)) buckets.push({ list: rootObj.locations, hint: 'secret' });
    if (Array.isArray(rootObj.items)) buckets.push({ list: rootObj.items, hint: 'secret' });
    if (Array.isArray(rootObj.data)) buckets.push({ list: rootObj.data, hint: 'secret' });
    if (nestedGame && Array.isArray(nestedGame.secrets)) {
      buckets.push({ list: nestedGame.secrets, hint: 'secret' });
    }
  }

  if (buckets.length === 0) {
    throw new Error(
      'Invalid JSON structure: expected an array or keys like secrets, treasures, markers, locations, or items.',
    );
  }

  const markers: CommunityMarkerRecord[] = [];
  const secretGuides: GameSecretGuide[] = [];
  const markerCoordDedup = new Set<string>();
  const guideKeyDedup = new Set<string>();

  let skippedCount = 0;
  let secretsCount = 0;
  let treasuresCount = 0;
  let mysteriesCount = 0;
  let vehiclesCount = 0;
  let poiCount = 0;

  let seqIdx = 0;
  for (const bucket of buckets) {
    for (const entry of bucket.list) {
      if (markers.length >= 300 && secretGuides.length >= 300) break;
      if (!entry || typeof entry !== 'object') {
        skippedCount += 1;
        continue;
      }

      const raw = entry as Record<string, unknown>;
      const inlineTitleObj =
        raw.title && typeof raw.title === 'object'
          ? (raw.title as Partial<Record<PlatformLocale, string>>)
          : undefined;
      const inlineDescObj =
        raw.description && typeof raw.description === 'object'
          ? (raw.description as Partial<Record<PlatformLocale, string>>)
          : undefined;
      const localizedTitleObj =
        raw.localizedTitle && typeof raw.localizedTitle === 'object'
          ? (raw.localizedTitle as Partial<Record<PlatformLocale, string>>)
          : inlineTitleObj;
      const localizedDescObj =
        raw.localizedDescription && typeof raw.localizedDescription === 'object'
          ? (raw.localizedDescription as Partial<Record<PlatformLocale, string>>)
          : inlineDescObj;

      const title = (
        pickString(raw, ['title', 'name', 'label', 'titleEn']) ||
        (typeof localizedTitleObj?.en === 'string' ? localizedTitleObj.en.trim() : '') ||
        pickString(raw, ['titleAr']) ||
        (typeof localizedTitleObj?.ar === 'string' ? localizedTitleObj.ar.trim() : '')
      ).slice(0, 100);

      const titleAr = (
        pickString(raw, ['titleAr', 'nameAr']) ||
        (typeof localizedTitleObj?.ar === 'string' ? localizedTitleObj.ar.trim() : '') ||
        title
      ).slice(0, 100);

      if (title.length < 2) {
        skippedCount += 1;
        continue;
      }

      const description = (
        pickString(raw, ['description', 'whatsHere', 'summary', 'desc', 'details', 'descriptionEn']) ||
        (typeof localizedDescObj?.en === 'string' ? localizedDescObj.en.trim() : '') ||
        pickString(raw, ['descriptionAr'])
      ).slice(0, 600);

      const descriptionAr = (
        pickString(raw, ['descriptionAr', 'whatsHereAr', 'summaryAr']) ||
        (typeof localizedDescObj?.ar === 'string' ? localizedDescObj.ar.trim() : '') ||
        description
      ).slice(0, 600);

      const specialtyStr = pickString(raw, ['specialty', 'region', 'badge']).slice(0, 140);
      const accessGuide = (
        pickString(raw, [
          'accessGuide',
          'unlockSteps',
          'howToGet',
          'guide',
          'instructions',
          'access',
          'unlockStepsEn',
        ]) || specialtyStr
      ).slice(0, 500);

      const unlockStepsAr = (
        pickString(raw, ['unlockStepsAr', 'accessGuideAr', 'howToGetAr']) ||
        specialtyStr ||
        accessGuide
      ).slice(0, 500);

      const coords = extractItemCoordinates(raw, coordWidth, coordHeight);
      if (!coords && !accessGuide && !description) {
        skippedCount += 1;
        continue;
      }

      const itemMapId = (pickString(raw, ['mapId']) || resolvedMapId).slice(0, 48);
      const category = inferBulkCategory(raw, bucket.hint, categoryMode);
      const imageUrl = sanitizeSafeMediaUrl(raw.imageUrl ?? raw.image ?? raw.thumbnail ?? raw.img);
      const difficultyRaw = pickString(raw, ['difficulty']).toLowerCase();
      const difficulty: GameSecretGuide['difficulty'] =
        difficultyRaw === 'easy' || difficultyRaw === 'hard' ? difficultyRaw : 'medium';
      const verified = raw.verified === true || raw.moderationStatus === 'verified';
      const pinned = Boolean(raw.pinned) || category === 'treasure' || verified;

      const rawId = pickString(raw, ['id']);
      const baseSlug = makeImportSlug(title);
      const markerId =
        rawId && /^[a-zA-Z0-9_-]{3,64}$/.test(rawId)
          ? rawId
          : `imp_${resolvedGameId}_${itemMapId}_${baseSlug}_${seqIdx}`;

      const finalX = coords ? coords.x : Math.round(coordWidth / 2);
      const finalZ = coords ? coords.z : Math.round(coordHeight / 2);

      if (coords) {
        const coordKey = `${itemMapId}|${title.toLowerCase()}|${Math.round(finalX)}|${Math.round(finalZ)}`;
        if (!markerCoordDedup.has(coordKey)) {
          markerCoordDedup.add(coordKey);
          const mergedLocalizedTitle: Partial<Record<PlatformLocale, string>> = {
            ...(localizedTitleObj || {}),
            en: title,
            ar: titleAr,
          };
          const mergedLocalizedDesc: Partial<Record<PlatformLocale, string>> = {
            ...(localizedDescObj || {}),
            en: description,
            ar: descriptionAr,
          };

          markers.push({
            id: markerId,
            gameId: resolvedGameId,
            mapId: itemMapId,
            title,
            description,
            ...(accessGuide ? { accessGuide } : {}),
            ...(imageUrl ? { imageUrl } : {}),
            pinned,
            tipsCount: 0,
            category,
            x: finalX,
            z: finalZ,
            authorUid: 'admin_bulk_importer',
            authorName: pickString(raw, ['authorName']) || authorName,
            confirmCount: verified ? 5 : 1,
            rejectCount: 0,
            ...(verified ? { moderationStatus: 'verified' as const } : {}),
            localizedTitle: mergedLocalizedTitle,
            localizedDescription: mergedLocalizedDesc,
            createdAtMs: now - seqIdx,
            updatedAtMs: now,
            sourceScope: 'local',
          });
        }
      }

      const guideKey = `${itemMapId}|${title.toLowerCase()}|${Math.round(finalX)}|${Math.round(finalZ)}`;
      if (!guideKeyDedup.has(guideKey)) {
        guideKeyDedup.add(guideKey);
        secretGuides.push({
          id: markerId.startsWith('sec_') ? markerId : `sec_${markerId}`,
          title,
          titleAr,
          description,
          descriptionAr,
          unlockSteps: accessGuide,
          unlockStepsAr,
          ...(imageUrl ? { imageUrl } : {}),
          difficulty,
          category,
          mapId: itemMapId,
          x: finalX,
          z: finalZ,
          ...(verified ? { verified: true } : {}),
        });
      }

      if (category === 'treasure') treasuresCount += 1;
      else if (category === 'mystery') mysteriesCount += 1;
      else if (category === 'rare_vehicle') vehiclesCount += 1;
      else if (category === 'container_poi') poiCount += 1;
      else secretsCount += 1;

      seqIdx += 1;
    }
  }

  const routes: ExplorationRoute[] = [];
  if (rootObj && Array.isArray(rootObj.routes)) {
    rootObj.routes.slice(0, 40).forEach((rawRoute, idx) => {
      if (!rawRoute || typeof rawRoute !== 'object') return;
      const r = rawRoute as Record<string, unknown>;
      const rTitle = pickString(r, ['title', 'name']).slice(0, 90);
      if (rTitle.length < 2) return;
      const markerIds = Array.isArray(r.markerIds)
        ? r.markerIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 8)
        : [];
      const rId = pickString(r, ['id']);
      routes.push({
        id: rId && /^[a-zA-Z0-9_-]{3,64}$/.test(rId) ? rId : `rt_imp_${resolvedGameId}_${now}_${idx}`,
        gameId: resolvedGameId,
        mapId: (pickString(r, ['mapId']) || resolvedMapId).slice(0, 48),
        title: rTitle,
        description: pickString(r, ['description', 'summary']).slice(0, 280),
        markerIds,
        authorUid: 'admin_bulk_importer',
        authorName,
        createdAtMs: now - idx,
        sourceScope: 'local',
      });
    });
  }

  if (markers.length === 0 && secretGuides.length === 0 && routes.length === 0) {
    throw new Error('No valid Secrets or Treasures entries found in the uploaded JSON.');
  }

  let mapConfigPatch: Partial<ExploreMapConfig> | undefined;
  if (rootMapConfig) {
    const patch: Partial<ExploreMapConfig> = {};
    const mName = pickString(rootMapConfig, ['name']);
    const mNameAr = pickString(rootMapConfig, ['nameAr']);
    const mDesc = pickString(rootMapConfig, ['description']);
    const mDescAr = pickString(rootMapConfig, ['descriptionAr']);
    const mImg = sanitizeSafeMediaUrl(rootMapConfig.imageUrl);
    if (mName) patch.name = mName.slice(0, 80);
    if (mNameAr) patch.nameAr = mNameAr.slice(0, 80);
    if (mDesc) patch.description = mDesc.slice(0, 400);
    if (mDescAr) patch.descriptionAr = mDescAr.slice(0, 400);
    if (mImg) patch.imageUrl = mImg;
    if (Number(rootMapConfig.coordWidth) > 0) patch.coordWidth = Number(rootMapConfig.coordWidth);
    if (Number(rootMapConfig.coordHeight) > 0) patch.coordHeight = Number(rootMapConfig.coordHeight);
    if (Object.keys(patch).length > 0) {
      mapConfigPatch = patch;
    }
  }

  return {
    gameId: resolvedGameId,
    mapId: resolvedMapId,
    markers,
    secretGuides,
    routes,
    ...(mapConfigPatch ? { mapConfigPatch } : {}),
    breakdown: {
      totalParsed: Math.max(markers.length, secretGuides.length),
      secretsCount,
      treasuresCount,
      mysteriesCount,
      vehiclesCount,
      poiCount,
      guidesCount: secretGuides.length,
      routesCount: routes.length,
      skippedCount,
    },
  };
}

/**
 * Safely extracts validated Google AdSense client (`ca-pub-...`) and numeric slot ID
 * from either raw IDs or a pasted AdSense `<ins>` snippet without allowing HTML injection.
 */
export function parseAdSenseSnippet(rawText: string): { adClient: string; adSlot: string } | null {
  const clientMatch = rawText.match(/ca-pub-[0-9]{10,20}/i);
  const slotMatch =
    rawText.match(/data-ad-slot=["']?([0-9]{6,20})["']?/i) ||
    rawText.match(/\b([0-9]{8,16})\b/);
  if (!clientMatch && !slotMatch) return null;
  return {
    adClient: clientMatch ? clientMatch[0] : '',
    adSlot: slotMatch ? slotMatch[1] : '',
  };
}

export function subscribeToAdsConfig(
  onUpdate: (config: AdsConfig) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    return () => {};
  }
  const ref = doc(db, 'platform_config', 'ads');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const placement =
        d.placement === 'landing' || d.placement === 'top_strip' || d.placement === 'game_hub'
          ? d.placement
          : 'bottom_strip';
      const slots = Array.isArray(d.ads) ? normalizeAdSlots(d.ads) : undefined;
      const base: AdsConfig = {
        enabled: Boolean(d.enabled),
        mode: d.mode === 'adsense' ? 'adsense' : 'banner',
        placement,
        title: typeof d.title === 'string' ? d.title : '',
        imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '',
        linkUrl: sanitizeDirectLinkUrl(d.linkUrl),
        adClient: typeof d.adClient === 'string' ? d.adClient : '',
        adSlot: typeof d.adSlot === 'string' ? d.adSlot : '',
        ...(slots ? { ads: slots } : {}),
        updatedAtMs: toMillis(d.updatedAt),
      };
      onUpdate(base);
    },
    () => {
      // Fallback silently to local/static ads config
    },
  );
}

export async function saveAdsConfigToCloud(
  config: AdsConfig,
  user: User | null,
): Promise<{ cloudSaved: boolean }> {
  if (!isFirestoreCloudEnabled() || !user || !isOwnerAdminEmail(user.email)) {
    return { cloudSaved: false };
  }
  const path = 'platform_config/ads';
  const slots: AdSlotItem[] = adsConfigToSlotList(config).slice(0, 12).map((s): AdSlotItem => ({
    id: s.id.slice(0, 40),
    enabled: Boolean(s.enabled),
    mode: s.mode === 'adsense' ? 'adsense' : 'banner',
    placement:
      s.placement === 'landing' || s.placement === 'top_strip' || s.placement === 'game_hub'
        ? s.placement
        : 'bottom_strip',
    title: (s.title || '').trim().slice(0, 120),
    imageUrl: (s.imageUrl || '').trim().slice(0, 1000),
    linkUrl: sanitizeDirectLinkUrl(s.linkUrl),
    adClient: (s.adClient || '').trim().slice(0, 40),
    adSlot: (s.adSlot || '').trim().slice(0, 40),
  }));
  const primary = adSlotsToAdsConfig(slots);

  try {
    await setDoc(doc(db, 'platform_config', 'ads'), {
      enabled: Boolean(primary.enabled),
      mode: primary.mode === 'adsense' ? 'adsense' : 'banner',
      placement: primary.placement,
      title: (primary.title || '').trim().slice(0, 120),
      imageUrl: (primary.imageUrl || '').trim().slice(0, 1000),
      linkUrl: sanitizeDirectLinkUrl(primary.linkUrl),
      adClient: (primary.adClient || '').trim().slice(0, 40),
      adSlot: (primary.adSlot || '').trim().slice(0, 40),
      ads: slots,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return { cloudSaved: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAdSlotsToCloud(
  slots: AdSlotItem[],
  user: User | null,
): Promise<{ cloudSaved: boolean; config: AdsConfig }> {
  const config = adSlotsToAdsConfig(slots);
  const res = await saveAdsConfigToCloud(config, user);
  return { cloudSaved: res.cloudSaved, config };
}

export function subscribeToPlatformStats(
  onUpdate: (stats: PlatformStats) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    return () => {};
  }
  const ref = doc(db, 'platform_config', 'stats');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      onUpdate({
        visitsCount: Number(d.visitsCount) || 0,
        autoDeletedCount: Number(d.autoDeletedCount) || 0,
        updatedAtMs: toMillis(d.updatedAt),
      });
    },
    () => {
      // Non-blocking stats fallback
    },
  );
}

export async function incrementCloudVisitCount(user: User | null): Promise<void> {
  if (!isFirestoreCloudEnabled() || !user || !user.emailVerified) return;
  const ref = doc(db, 'platform_config', 'stats');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        visitsCount: 1,
        autoDeletedCount: 0,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = snap.data();
      await setDoc(ref, {
        visitsCount: (Number(prev.visitsCount) || 0) + 1,
        autoDeletedCount: Number(prev.autoDeletedCount) || 0,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking telemetry update
  }
}

export function subscribeToNewsFeed(
  onUpdate: (items: GameNewsItem[]) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    return () => {};
  }
  const ref = doc(db, 'platform_config', 'news');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const rawItems = snap.data()?.items;
      if (!Array.isArray(rawItems)) return;
      const cleaned = rawItems
        .slice(0, 40)
        .map((item, idx) => normalizeNewsItem({ ...item, sourceScope: 'cloud' }, idx))
        .filter((x): x is GameNewsItem => Boolean(x));
      onUpdate(cleaned);
    },
    () => {
      // Non-blocking news fallback
    },
  );
}

export async function saveNewsFeedToCloud(
  items: GameNewsItem[],
  user: User | null,
): Promise<{ cloudSaved: boolean }> {
  if (!isFirestoreCloudEnabled() || !user || !isOwnerAdminEmail(user.email)) {
    return { cloudSaved: false };
  }
  const path = 'platform_config/news';
  const cleaned = items
    .slice(0, 40)
    .map((item, idx) => normalizeNewsItem(item, idx))
    .filter((x): x is GameNewsItem => Boolean(x))
    .map((n) => ({
      id: n.id,
      gameId: n.gameId,
      category: n.category,
      title: n.title,
      summary: n.summary,
      imageUrl: n.imageUrl || '',
      linkUrl: n.linkUrl || '',
      publishedAt: n.publishedAt,
      pinned: Boolean(n.pinned),
      aiGenerated: Boolean(n.aiGenerated),
    }));

  try {
    await setDoc(doc(db, 'platform_config', 'news'), {
      items: cleaned,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return { cloudSaved: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Cloud Community Q&A Hub (Firestore `game_questions`) ---

export function subscribeToGameQuestions(
  gameId: string,
  onUpdate: (questions: GameQuestionRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate([]);
    return () => {};
  }
  const path = 'game_questions';
  const q = query(collection(db, path), where('gameId', '==', gameId), limit(60));

  return onSnapshot(
    q,
    (snap) => {
      const list: GameQuestionRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const rawAnswers = Array.isArray(d.answers) ? (d.answers as Partial<GameAnswerRecord>[]) : [];
        const answers: GameAnswerRecord[] = rawAnswers
          .filter((a) => Boolean(a && typeof a.text === 'string' && a.text.trim()))
          .slice(0, 30)
          .map((a, idx) => ({
            id: typeof a.id === 'string' && a.id ? a.id : `ans_${idx}`,
            text: String(a.text || '').slice(0, 900),
            authorUid: String(a.authorUid || ''),
            authorName: String(a.authorName || 'Explorer').slice(0, 40),
            isVerified: Boolean(a.isVerified),
            isAiAssisted: Boolean(a.isAiAssisted),
            createdAtMs: Number(a.createdAtMs) || toMillis(d.updatedAt),
          }));

        list.push({
          id: docSnap.id,
          gameId: String(d.gameId || gameId),
          question: String(d.question || '').slice(0, 320),
          authorUid: String(d.authorUid || ''),
          authorName: String(d.authorName || 'Explorer').slice(0, 40),
          answers,
          helpfulCount: Math.max(0, Number(d.helpfulCount) || 0),
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
          sourceScope: 'cloud',
        });
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCloudGameQuestion(
  gameId: string,
  questionText: string,
  user: User,
): Promise<string> {
  const qId = `q_${gameId.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 20)}_${Date.now().toString(36)}`;
  if (!isFirestoreCloudEnabled()) {
    return qId;
  }
  const path = `game_questions/${qId}`;
  try {
    await setDoc(doc(db, 'game_questions', qId), {
      gameId,
      question: questionText.trim().slice(0, 320),
      authorUid: user.uid,
      authorName: (user.displayName || 'Explorer').trim().slice(0, 40) || 'Explorer',
      answers: [],
      helpfulCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return qId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addCloudGameAnswer(
  questionId: string,
  text: string,
  user: User,
  opts?: { isVerified?: boolean; isAiAssisted?: boolean },
): Promise<void> {
  if (!isFirestoreCloudEnabled()) return;
  const path = `game_questions/${questionId}`;
  try {
    const snap = await getDoc(doc(db, 'game_questions', questionId));
    if (!snap.exists()) return;
    const prev = Array.isArray(snap.data()?.answers) ? snap.data().answers : [];
    const nextAns: GameAnswerRecord = {
      id: `ans_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      text: text.trim().slice(0, 900),
      authorUid: user.uid,
      authorName: (user.displayName || 'Explorer').trim().slice(0, 40) || 'Explorer',
      isVerified: Boolean(opts?.isVerified),
      isAiAssisted: Boolean(opts?.isAiAssisted),
      createdAtMs: Date.now(),
    };
    await updateDoc(doc(db, 'game_questions', questionId), {
      answers: [...prev.slice(-29), nextAns],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upvoteCloudGameQuestion(questionId: string): Promise<void> {
  if (!isFirestoreCloudEnabled()) return;
  const path = `game_questions/${questionId}`;
  try {
    await updateDoc(doc(db, 'game_questions', questionId), {
      helpfulCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}



