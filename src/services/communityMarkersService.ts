import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, db, isFirestoreCloudEnabled } from '../firebase';
import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExplorationRoute,
  MarkerTipRecord,
  ModerationStatus,
  PlatformLocale,
  VoteChoice,
} from '../types';
import { shouldAutoDeleteMarker } from './gameIsolation';
import { incrementLocalAutoDeletedCount } from './staticDataService';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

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

function sanitizeIdPart(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 32);
}

function mapDocToMarkerRecord(id: string, d: Record<string, unknown>, fallbackGame = '', fallbackMap = ''): CommunityMarkerRecord {
  const moderationStatus: ModerationStatus | undefined =
    d.moderationStatus === 'verified' ||
    d.moderationStatus === 'pending_review' ||
    d.moderationStatus === 'rejected'
      ? d.moderationStatus
      : undefined;

  return {
    id,
    gameId: String(d.gameId || fallbackGame),
    mapId: String(d.mapId || fallbackMap),
    title: String(d.title || ''),
    description: String(d.description || ''),
    accessGuide: typeof d.accessGuide === 'string' ? d.accessGuide : '',
    imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : '',
    pinned: Boolean(d.pinned),
    tipsCount: Number(d.tipsCount) || 0,
    category: (d.category as CommunityMarkerCategory) || 'secret',
    x: Number(d.x) || 0,
    z: Number(d.z) || 0,
    authorUid: String(d.authorUid || ''),
    authorName: String(d.authorName || 'Explorer'),
    confirmCount: Number(d.confirmCount) || 0,
    rejectCount: Number(d.rejectCount) || 0,
    ...(moderationStatus ? { moderationStatus } : {}),
    ...(typeof d.moderationReason === 'string' && d.moderationReason
      ? { moderationReason: d.moderationReason }
      : {}),
    ...(d.localizedTitle && typeof d.localizedTitle === 'object'
      ? { localizedTitle: d.localizedTitle as Partial<Record<PlatformLocale, string>> }
      : {}),
    ...(d.localizedDescription && typeof d.localizedDescription === 'object'
      ? { localizedDescription: d.localizedDescription as Partial<Record<PlatformLocale, string>> }
      : {}),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt),
    sourceScope: 'cloud',
  };
}

export function subscribeToMapMarkers(
  gameId: string,
  mapId: string,
  onUpdate: (markers: CommunityMarkerRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate([]);
    return () => {};
  }
  const path = 'community_markers';
  const q = query(
    collection(db, path),
    where('gameId', '==', gameId),
    where('mapId', '==', mapId),
    limit(200),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CommunityMarkerRecord[] = [];
      snapshot.forEach((docSnap) => {
        items.push(
          mapDocToMarkerRecord(docSnap.id, docSnap.data() as Record<string, unknown>, gameId, mapId),
        );
      });
      items.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.createdAtMs - a.createdAtMs;
      });
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    },
  );
}

export async function fetchAllCloudMarkersForAnalytics(): Promise<CommunityMarkerRecord[]> {
  if (!isFirestoreCloudEnabled()) return [];
  const path = 'community_markers';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    const items: CommunityMarkerRecord[] = [];
    snap.forEach((docSnap) => {
      items.push(mapDocToMarkerRecord(docSnap.id, docSnap.data() as Record<string, unknown>));
    });
    return items;
  } catch {
    return [];
  }
}

export interface CreateCommunityMarkerInput {
  gameId: string;
  mapId: string;
  title: string;
  description: string;
  accessGuide?: string;
  imageUrl?: string;
  category: CommunityMarkerCategory;
  x: number;
  z: number;
  moderationStatus?: ModerationStatus;
  moderationReason?: string;
}

export async function createCommunityMarker(
  input: CreateCommunityMarkerInput,
  user: User,
): Promise<string> {
  const markerId = `mk_${sanitizeIdPart(input.gameId)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `community_markers/${markerId}`;
  const cleanTitle = input.title.trim().slice(0, 100);
  const cleanDesc = input.description.trim().slice(0, 600);
  const cleanGuide = (input.accessGuide || '').trim().slice(0, 500);
  const cleanImage = (input.imageUrl || '').trim().slice(0, 120000);
  const cleanAuthor = (user.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer';
  const clampedX = Math.round(Math.max(0, Math.min(10000, input.x)) * 100) / 100;
  const clampedZ = Math.round(Math.max(0, Math.min(10000, input.z)) * 100) / 100;

  try {
    await setDoc(doc(db, 'community_markers', markerId), {
      gameId: input.gameId,
      mapId: input.mapId,
      title: cleanTitle,
      description: cleanDesc,
      accessGuide: cleanGuide,
      imageUrl: cleanImage,
      pinned: false,
      tipsCount: 0,
      category: input.category,
      x: clampedX,
      z: clampedZ,
      authorUid: user.uid,
      authorName: cleanAuthor,
      confirmCount: 0,
      rejectCount: 0,
      ...(input.moderationStatus ? { moderationStatus: input.moderationStatus } : {}),
      ...(input.moderationReason
        ? { moderationReason: input.moderationReason.trim().slice(0, 200) }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return markerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function importCommunityMarkersBatch(
  gameId: string,
  mapId: string,
  items: Array<{
    title: string;
    description: string;
    accessGuide?: string;
    imageUrl?: string;
    pinned?: boolean;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
  }>,
  user: User,
): Promise<number> {
  const cleanAuthor = (user.displayName || 'Explorer').trim().slice(0, 80) || 'Explorer';
  const path = 'community_markers';
  try {
    const batch = writeBatch(db);
    items.slice(0, 150).forEach((item, index) => {
      const markerId = `mk_${sanitizeIdPart(gameId)}_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
      batch.set(doc(db, 'community_markers', markerId), {
        gameId,
        mapId,
        title: item.title.trim().slice(0, 100),
        description: item.description.trim().slice(0, 600),
        accessGuide: (item.accessGuide || '').trim().slice(0, 500),
        imageUrl: (item.imageUrl || '').trim().slice(0, 120000),
        pinned: Boolean(item.pinned),
        tipsCount: 0,
        category: item.category,
        x: Math.round(Math.max(0, Math.min(10000, item.x)) * 100) / 100,
        z: Math.round(Math.max(0, Math.min(10000, item.z)) * 100) / 100,
        authorUid: user.uid,
        authorName: cleanAuthor,
        confirmCount: 0,
        rejectCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return Math.min(150, items.length);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserVoteForMarker(
  markerId: string,
  userId: string,
): Promise<VoteChoice | null> {
  const path = `community_markers/${markerId}/votes/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'community_markers', markerId, 'votes', userId));
    if (!snap.exists()) return null;
    const vote = snap.data()?.vote;
    return vote === 'confirm' || vote === 'reject' ? vote : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function castSingleVote(
  marker: CommunityMarkerRecord,
  userId: string,
  choice: VoteChoice,
): Promise<{ vote: VoteChoice; autoDeleted: boolean }> {
  const path = `community_markers/${marker.id}/votes/${userId}`;
  const markerRef = doc(db, 'community_markers', marker.id);
  const voteRef = doc(db, 'community_markers', marker.id, 'votes', userId);

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const markerSnap = await tx.get(markerRef);
      if (!markerSnap.exists()) {
        throw new Error('Marker no longer exists.');
      }
      const voteSnap = await tx.get(voteRef);
      if (voteSnap.exists()) {
        throw new Error('DUPLICATE_VOTE_LOCKED');
      }

      const markerData = markerSnap.data();
      let confirmCount = Number(markerData.confirmCount) || 0;
      let rejectCount = Number(markerData.rejectCount) || 0;
      const isPinned = Boolean(markerData.pinned);

      if (choice === 'confirm') confirmCount += 1;
      else rejectCount += 1;

      if (choice === 'reject' && shouldAutoDeleteMarker(confirmCount, rejectCount, isPinned)) {
        tx.delete(markerRef);
        return { vote: choice, autoDeleted: true };
      }

      tx.set(voteRef, {
        userId,
        markerId: marker.id,
        gameId: marker.gameId,
        mapId: marker.mapId,
        vote: choice,
        updatedAt: serverTimestamp(),
      });

      tx.update(markerRef, {
        confirmCount,
        rejectCount,
        updatedAt: serverTimestamp(),
      });

      return { vote: choice, autoDeleted: false };
    });

    if (outcome.autoDeleted) {
      incrementLocalAutoDeletedCount(1);
    }

    return outcome;
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_VOTE_LOCKED') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteOwnCommunityMarker(markerId: string): Promise<void> {
  const path = `community_markers/${markerId}`;
  try {
    await deleteDoc(doc(db, 'community_markers', markerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminUpdateCommunityMarker(
  markerId: string,
  patch: {
    title?: string;
    description?: string;
    accessGuide?: string;
    pinned?: boolean;
    category?: CommunityMarkerCategory;
    moderationStatus?: ModerationStatus;
    moderationReason?: string;
    localizedTitle?: Partial<Record<PlatformLocale, string>>;
    localizedDescription?: Partial<Record<PlatformLocale, string>>;
  },
): Promise<void> {
  const path = `community_markers/${markerId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.title !== undefined) updatePayload.title = patch.title.trim().slice(0, 100);
    if (patch.description !== undefined) updatePayload.description = patch.description.trim().slice(0, 600);
    if (patch.accessGuide !== undefined) updatePayload.accessGuide = patch.accessGuide.trim().slice(0, 500);
    if (patch.pinned !== undefined) updatePayload.pinned = Boolean(patch.pinned);
    if (patch.category !== undefined) updatePayload.category = patch.category;
    if (patch.moderationStatus !== undefined) updatePayload.moderationStatus = patch.moderationStatus;
    if (patch.moderationReason !== undefined) {
      updatePayload.moderationReason = patch.moderationReason.trim().slice(0, 200);
    }
    if (patch.localizedTitle !== undefined) updatePayload.localizedTitle = patch.localizedTitle;
    if (patch.localizedDescription !== undefined) {
      updatePayload.localizedDescription = patch.localizedDescription;
    }
    await updateDoc(doc(db, 'community_markers', markerId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export const updateMarkerModerationCloud = adminUpdateCommunityMarker;

export function subscribeToMarkerTips(
  markerId: string,
  onUpdate: (tips: MarkerTipRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate([]);
    return () => {};
  }
  const path = `community_markers/${markerId}/tips`;
  const q = query(collection(db, 'community_markers', markerId, 'tips'), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const items: MarkerTipRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          markerId: String(d.markerId || markerId),
          gameId: String(d.gameId || ''),
          mapId: String(d.mapId || ''),
          authorUid: String(d.authorUid || ''),
          authorName: String(d.authorName || 'Explorer'),
          text: String(d.text || ''),
          createdAtMs: toMillis(d.createdAt),
          sourceScope: 'cloud',
        });
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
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

export async function createCloudMarkerTip(
  marker: CommunityMarkerRecord,
  text: string,
  user: User,
): Promise<string> {
  const tipId = `tip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `community_markers/${marker.id}/tips/${tipId}`;
  const cleanText = text.trim().slice(0, 280);
  const cleanAuthor = (user.displayName || 'Explorer').trim().slice(0, 60) || 'Explorer';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'community_markers', marker.id, 'tips', tipId), {
      markerId: marker.id,
      gameId: marker.gameId,
      mapId: marker.mapId,
      authorUid: user.uid,
      authorName: cleanAuthor,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'community_markers', marker.id), {
      tipsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return tipId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToExplorationRoutes(
  gameId: string,
  mapId: string,
  onUpdate: (routes: ExplorationRoute[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirestoreCloudEnabled()) {
    onUpdate([]);
    return () => {};
  }
  const path = 'exploration_routes';
  const q = query(
    collection(db, path),
    where('gameId', '==', gameId),
    where('mapId', '==', mapId),
    limit(50),
  );

  return onSnapshot(
    q,
    (snap) => {
      const items: ExplorationRoute[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        items.push({
          id: docSnap.id,
          gameId: String(d.gameId || gameId),
          mapId: String(d.mapId || mapId),
          title: String(d.title || 'Route'),
          description: String(d.description || ''),
          markerIds: Array.isArray(d.markerIds)
            ? d.markerIds.filter((x): x is string => typeof x === 'string').slice(0, 5)
            : [],
          authorUid: String(d.authorUid || ''),
          authorName: String(d.authorName || 'Explorer'),
          createdAtMs: toMillis(d.createdAt),
          sourceScope: 'cloud',
        });
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(items);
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

export async function createCloudExplorationRoute(
  input: {
    gameId: string;
    mapId: string;
    title: string;
    description: string;
    markerIds: string[];
  },
  user: User,
): Promise<string> {
  const routeId = `rt_${sanitizeIdPart(input.gameId)}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `exploration_routes/${routeId}`;
  const cleanTitle = input.title.trim().slice(0, 90);
  const cleanDesc = input.description.trim().slice(0, 280);
  const cleanAuthor = (user.displayName || 'Explorer').trim().slice(0, 60) || 'Explorer';
  const uniqueIds = Array.from(new Set(input.markerIds.map((id) => id.trim()).filter(Boolean))).slice(0, 5);

  try {
    await setDoc(doc(db, 'exploration_routes', routeId), {
      gameId: input.gameId,
      mapId: input.mapId,
      title: cleanTitle,
      description: cleanDesc,
      markerIds: uniqueIds,
      authorUid: user.uid,
      authorName: cleanAuthor,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return routeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudExplorationRoute(routeId: string): Promise<void> {
  const path = `exploration_routes/${routeId}`;
  try {
    await deleteDoc(doc(db, 'exploration_routes', routeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
