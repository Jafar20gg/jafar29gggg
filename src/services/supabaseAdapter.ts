import { BACKEND_CONFIG, isSupabaseConfigured } from '../config/backendConfig';
import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  VoteChoice,
} from '../types';

function buildHeaders(): Record<string, string> {
  return {
    apikey: BACKEND_CONFIG.supabase.anonKey,
    Authorization: `Bearer ${BACKEND_CONFIG.supabase.anonKey}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchSupabaseMapMarkers(
  gameId: string,
  mapId: string,
): Promise<CommunityMarkerRecord[]> {
  if (!isSupabaseConfigured()) return [];

  const table = encodeURIComponent(BACKEND_CONFIG.supabase.markersTable);
  const url =
    `${BACKEND_CONFIG.supabase.url}/rest/v1/${table}` +
    `?game_id=eq.${encodeURIComponent(gameId)}` +
    `&map_id=eq.${encodeURIComponent(mapId)}` +
    `&order=created_at.desc&limit=250`;

  const res = await fetch(url, { headers: buildHeaders() });
  if (!res.ok) {
    throw new Error(`Supabase fetch failed (${res.status})`);
  }
  const rows = (await res.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(rows)) return [];

  return rows.map((r) => ({
    id: String(r.id || ''),
    gameId: String(r.game_id || gameId),
    mapId: String(r.map_id || mapId),
    title: String(r.title || ''),
    description: String(r.description || ''),
    accessGuide: typeof r.access_guide === 'string' ? r.access_guide : '',
    imageUrl: typeof r.image_url === 'string' ? r.image_url : '',
    pinned: Boolean(r.pinned),
    category: (r.category as CommunityMarkerCategory) || 'secret',
    x: Number(r.x) || 0,
    z: Number(r.z) || 0,
    authorUid: String(r.author_uid || 'supabase'),
    authorName: String(r.author_name || 'Explorer'),
    confirmCount: Number(r.confirm_count) || 0,
    rejectCount: Number(r.reject_count) || 0,
    createdAtMs: r.created_at ? new Date(String(r.created_at)).getTime() : Date.now(),
    updatedAtMs: r.updated_at ? new Date(String(r.updated_at)).getTime() : Date.now(),
    sourceScope: 'supabase',
  }));
}

export async function createSupabaseMarker(input: {
  id: string;
  gameId: string;
  mapId: string;
  title: string;
  description: string;
  accessGuide?: string;
  imageUrl?: string;
  category: CommunityMarkerCategory;
  x: number;
  z: number;
  authorUid: string;
  authorName: string;
}): Promise<void> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured.');
  }

  const table = encodeURIComponent(BACKEND_CONFIG.supabase.markersTable);
  const url = `${BACKEND_CONFIG.supabase.url}/rest/v1/${table}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...buildHeaders(),
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      id: input.id,
      game_id: input.gameId,
      map_id: input.mapId,
      title: input.title,
      description: input.description,
      ...(input.accessGuide ? { access_guide: input.accessGuide } : {}),
      ...(input.imageUrl ? { image_url: input.imageUrl } : {}),
      category: input.category,
      x: input.x,
      z: input.z,
      author_uid: input.authorUid,
      author_name: input.authorName,
      confirm_count: 0,
      reject_count: 0,
    }),
  });

  if (!res.ok) {
    throw new Error(`Supabase insert failed (${res.status})`);
  }
}

export async function updateSupabaseMarkerVoteCounts(
  markerId: string,
  confirmCount: number,
  rejectCount: number,
  _choice: VoteChoice | null,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const table = encodeURIComponent(BACKEND_CONFIG.supabase.markersTable);
  const url = `${BACKEND_CONFIG.supabase.url}/rest/v1/${table}?id=eq.${encodeURIComponent(markerId)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      ...buildHeaders(),
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      confirm_count: Math.max(0, Math.round(confirmCount)),
      reject_count: Math.max(0, Math.round(rejectCount)),
      updated_at: new Date().toISOString(),
    }),
  });

  if (!res.ok) {
    throw new Error(`Supabase vote update failed (${res.status})`);
  }
}

export type SupabaseStateNamespace =
  | 'agent_chat'
  | 'probe_reports'
  | 'user_discovery'
  | 'dynamic_catalog';

/**
 * Non-blocking key/value state sync to optional `atlas_platform_state` table in Supabase.
 * Automatically falls back cleanly (no uncaught errors) when Supabase env is unset or unreachable.
 */
export async function syncSupabaseStateRecord(
  namespace: SupabaseStateNamespace,
  recordId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const url = `${BACKEND_CONFIG.supabase.url}/rest/v1/atlas_platform_state`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        ...buildHeaders(),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        id: `${namespace}:${recordId}`,
        namespace,
        record_id: recordId,
        payload,
        updated_at: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchSupabaseStateRecords<T = Record<string, unknown>>(
  namespace: SupabaseStateNamespace,
  limit = 50,
): Promise<Array<{ recordId: string; payload: T; updatedAt: string }>> {
  if (!isSupabaseConfigured()) return [];
  try {
    const url =
      `${BACKEND_CONFIG.supabase.url}/rest/v1/atlas_platform_state` +
      `?namespace=eq.${encodeURIComponent(namespace)}` +
      `&order=updated_at.desc&limit=${Math.min(200, Math.max(1, limit))}`;
    const res = await fetch(url, { headers: buildHeaders() });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      record_id?: unknown;
      payload?: unknown;
      updated_at?: unknown;
    }>;
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((row) => row && typeof row.record_id === 'string' && row.payload)
      .map((row) => ({
        recordId: String(row.record_id),
        payload: row.payload as T,
        updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export async function syncSupabaseUserDiscovery(
  clientOrUid: string,
  gameId: string,
  discoveredIds: string[],
): Promise<boolean> {
  if (!clientOrUid.trim() || !gameId.trim() || gameId === 'arma_reforger') return false;
  return syncSupabaseStateRecord('user_discovery', `${clientOrUid}:${gameId}`, {
    uid: clientOrUid,
    gameId,
    discoveredIds: discoveredIds.slice(0, 500),
  });
}
