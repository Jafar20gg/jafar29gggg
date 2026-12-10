import {
  AtlasDriveSnapshot,
  CommunityMarkerRecord,
  DriveBackupFileEntry,
  GameDefinition,
  GameNewsItem,
  GameQuestionRecord,
  MediaCdnSettings,
} from '../types';

const MESH_DB_NAME = 'atlas_multi_storage_mesh_v1';
const MESH_STORE_NAME = 'snapshots';
const MESH_FALLBACK_LS_PREFIX = 'atlas_mesh_cache_';
const OWNER_MEDIA_CDN_STORAGE = 'multigame_owner_media_cdn_v1';
const DRIVE_FOLDER_NAME = 'GameAtlas_Backups';

export const DEFAULT_MEDIA_CDN_SETTINGS: MediaCdnSettings = {
  provider: 'none',
  imgbbApiKey: '',
  cloudinaryCloudName: '',
  cloudinaryUploadPreset: '',
};

export function loadOwnerMediaCdnSettings(): MediaCdnSettings {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(OWNER_MEDIA_CDN_STORAGE)
        : null;
    if (!raw) return { ...DEFAULT_MEDIA_CDN_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<MediaCdnSettings>;
    const provider =
      parsed.provider === 'imgbb' || parsed.provider === 'cloudinary'
        ? parsed.provider
        : 'none';
    return {
      provider,
      imgbbApiKey: typeof parsed.imgbbApiKey === 'string' ? parsed.imgbbApiKey.trim() : '',
      cloudinaryCloudName:
        typeof parsed.cloudinaryCloudName === 'string' ? parsed.cloudinaryCloudName.trim() : '',
      cloudinaryUploadPreset:
        typeof parsed.cloudinaryUploadPreset === 'string'
          ? parsed.cloudinaryUploadPreset.trim()
          : '',
    };
  } catch {
    return { ...DEFAULT_MEDIA_CDN_SETTINGS };
  }
}

export function saveOwnerMediaCdnSettings(next: MediaCdnSettings): MediaCdnSettings {
  const normalized: MediaCdnSettings = {
    provider:
      next.provider === 'imgbb' || next.provider === 'cloudinary' ? next.provider : 'none',
    imgbbApiKey: (next.imgbbApiKey || '').trim(),
    cloudinaryCloudName: (next.cloudinaryCloudName || '').trim(),
    cloudinaryUploadPreset: (next.cloudinaryUploadPreset || '').trim(),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OWNER_MEDIA_CDN_STORAGE, JSON.stringify(normalized));
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

// --- IndexedDB Offline-First Mesh Cache (Auto-Recovery Failover) ---

function openMeshDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(MESH_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MESH_STORE_NAME)) {
          db.createObjectStore(MESH_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeMeshCache<T>(key: string, payload: T): Promise<void> {
  const entry = {
    updatedAtMs: Date.now(),
    payload,
  };
  const db = await openMeshDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(MESH_STORE_NAME, 'readwrite');
        tx.objectStore(MESH_STORE_NAME).put(entry, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    return;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${MESH_FALLBACK_LS_PREFIX}${key}`, JSON.stringify(entry));
    }
  } catch {
    // ignore quota errors
  }
}

export async function readMeshCache<T>(key: string): Promise<T | null> {
  const db = await openMeshDb();
  if (db) {
    const val = await new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(MESH_STORE_NAME, 'readonly');
        const req = tx.objectStore(MESH_STORE_NAME).get(key);
        req.onsuccess = () => {
          const res = req.result as { payload?: T } | undefined;
          resolve(res?.payload ?? null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (val !== null) return val;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${MESH_FALLBACK_LS_PREFIX}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { payload?: T };
      return parsed?.payload ?? null;
    }
  } catch {
    // ignore
  }
  return null;
}

// --- WebP Image Compression + Silent Free Cloud Media CDN Router ---

function loadImageForWebp(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = objectUrl;
  });
}

export async function compressImageToWebpOrJpeg(
  file: File,
  maxDim = 720,
  maxDataUrlChars = 115000,
): Promise<{ dataUrl: string; mimeType: 'image/webp' | 'image/jpeg' }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not an image.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageForWebp(objectUrl);
    const natW = img.naturalWidth || 640;
    const natH = img.naturalHeight || 480;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const width = Math.max(80, Math.round(natW * scale));
    const height = Math.max(80, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const testWebp = canvas.toDataURL('image/webp', 0.8);
    const mimeType: 'image/webp' | 'image/jpeg' = testWebp.startsWith('data:image/webp')
      ? 'image/webp'
      : 'image/jpeg';

    let quality = 0.82;
    let dataUrl = canvas.toDataURL(mimeType, quality);
    while (dataUrl.length > maxDataUrlChars && quality > 0.35) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL(mimeType, quality);
    }

    if (dataUrl.length > maxDataUrlChars && mimeType === 'image/webp') {
      quality = 0.72;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > maxDataUrlChars && quality > 0.35) {
        quality -= 0.1;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      return { dataUrl, mimeType: 'image/jpeg' };
    }

    return { dataUrl, mimeType };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function dataUrlToBlob(dataUrl: string, mimeType: string): Blob {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export interface MediaUploadOutcome {
  url: string;
  storageLayer: 'imgbb' | 'cloudinary' | 'compressed_local';
}

/**
 * Compresses the image to WebP (or JPEG fallback) and silently uploads
 * to configured free Media CDN (ImgBB / Cloudinary), or falls back silently
 * to the compact compressed data URL with zero disruption to the user.
 */
export async function uploadImageWithWebpAndCdn(
  file: File,
  overrideSettings?: MediaCdnSettings,
): Promise<MediaUploadOutcome> {
  const { dataUrl, mimeType } = await compressImageToWebpOrJpeg(file);
  const cfg = overrideSettings || loadOwnerMediaCdnSettings();

  if (cfg.provider === 'imgbb' && cfg.imgbbApiKey) {
    try {
      const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const body = new FormData();
      body.append('image', b64);
      const res = await fetch(
        `https://api.imgbb.com/1/upload?key=${encodeURIComponent(cfg.imgbbApiKey)}`,
        { method: 'POST', body },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          success?: boolean;
          data?: { display_url?: string; url?: string };
        };
        const cdnUrl = json?.data?.display_url || json?.data?.url;
        if (json?.success && cdnUrl && cdnUrl.startsWith('https://')) {
          return { url: cdnUrl, storageLayer: 'imgbb' };
        }
      }
    } catch {
      // silent failover to compressed local payload
    }
  }

  if (
    cfg.provider === 'cloudinary' &&
    cfg.cloudinaryCloudName &&
    cfg.cloudinaryUploadPreset
  ) {
    try {
      const blob = dataUrlToBlob(dataUrl, mimeType);
      const form = new FormData();
      form.append('file', blob, `spot.${mimeType === 'image/webp' ? 'webp' : 'jpg'}`);
      form.append('upload_preset', cfg.cloudinaryUploadPreset);
      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudinaryCloudName)}/image/upload`,
        { method: 'POST', body: form },
      );
      if (res.ok) {
        const json = (await res.json()) as { secure_url?: string };
        if (json?.secure_url && json.secure_url.startsWith('https://')) {
          return { url: json.secure_url, storageLayer: 'cloudinary' };
        }
      }
    } catch {
      // silent failover to compressed local payload
    }
  }

  return {
    url: dataUrl,
    storageLayer: 'compressed_local',
  };
}

// --- Google Drive API v3 Owner Backup & Restore (In-Memory Bearer Token Only) ---

async function ensureDriveBackupFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!searchRes.ok) {
    throw new Error(`Google Drive lookup failed (${searchRes.status}).`);
  }
  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Could not create Drive backup folder (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export function buildAtlasDriveSnapshot(params: {
  games: GameDefinition[];
  newsItems: GameNewsItem[];
  markers: CommunityMarkerRecord[];
  questions: GameQuestionRecord[];
}): AtlasDriveSnapshot {
  return {
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    games: params.games,
    newsItems: params.newsItems,
    markers: params.markers,
    questions: params.questions,
  };
}

export async function exportSnapshotToGoogleDrive(
  accessToken: string,
  snapshot: AtlasDriveSnapshot,
): Promise<{ fileId: string; name: string }> {
  const folderId = await ensureDriveBackupFolder(accessToken);
  const stamp = snapshot.exportedAtIso.slice(0, 19).replace(/[:T]/g, '-');
  const fileName = `atlas_backup_${stamp}.json`;

  const boundary = `-------atlas_backup_${Date.now().toString(36)}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(snapshot, null, 2)}\r\n` +
    `--${boundary}--`;

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!uploadRes.ok) {
    throw new Error(`Google Drive backup upload failed (${uploadRes.status}).`);
  }
  const uploaded = (await uploadRes.json()) as { id: string; name: string };
  return { fileId: uploaded.id, name: uploaded.name || fileName };
}

export async function listDriveBackupSnapshots(
  accessToken: string,
): Promise<DriveBackupFileEntry[]> {
  const folderId = await ensureDriveBackupFolder(accessToken);
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=12&fields=files(id,name,modifiedTime,size)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to list Drive backups (${res.status}).`);
  }
  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string; size?: string }>;
  };
  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime || '',
    sizeBytes: Number(f.size || 0),
  }));
}

export async function downloadDriveSnapshot(
  accessToken: string,
  fileId: string,
): Promise<AtlasDriveSnapshot> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    throw new Error(`Failed to download Drive snapshot (${res.status}).`);
  }
  const parsed = (await res.json()) as Partial<AtlasDriveSnapshot>;
  if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.games)) {
    throw new Error('Selected Drive file is not a valid Atlas snapshot.');
  }
  return {
    schemaVersion: 1,
    exportedAtIso: parsed.exportedAtIso || new Date().toISOString(),
    games: parsed.games,
    newsItems: Array.isArray(parsed.newsItems) ? parsed.newsItems : [],
    markers: Array.isArray(parsed.markers) ? parsed.markers : [],
    questions: Array.isArray(parsed.questions) ? parsed.questions : [],
  };
}
