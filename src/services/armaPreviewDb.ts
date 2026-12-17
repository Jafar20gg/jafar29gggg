import type { ArmaTerrainId } from '../data/armaReforgerMaps';
import {
  ARMA_CATALOG_EVENT,
  discoverArmaFolderMetadata,
  formatEnfusionTileUrl,
  getArmaDirectoryTileCandidates,
  getStaticTerrainImageCandidates,
  getStaticTerrainTileCandidates,
  inferTileCandidateFlags,
  type TerrainTileCandidate,
} from './armaCatalogService';

const DB_NAME = 'atlas_arma_preview_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'terrain_previews';
const PREVIEW_SESSION_KEY = 'atlas_arma_owner_preview_active_v1';
const EXTERNAL_URL_SESSION_KEY = 'atlas_arma_owner_external_url_v1';

export interface ArmaPreviewImageRecord {
  terrainId: ArmaTerrainId;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  blob: Blob;
  updatedAt: number;
}

export interface ArmaPreviewSummary {
  terrainId: ArmaTerrainId;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  updatedAt: number;
  previewEnabled: boolean;
}

const activeObjectUrls = new Map<ArmaTerrainId, string>();

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openPreviewDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'terrainId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function getPreviewSessionMap(): Partial<Record<ArmaTerrainId, boolean>> {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(PREVIEW_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function setPreviewSessionFlag(terrainId: ArmaTerrainId, enabled: boolean): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const current = getPreviewSessionMap();
    if (enabled) {
      current[terrainId] = true;
    } else {
      delete current[terrainId];
    }
    sessionStorage.setItem(PREVIEW_SESSION_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota / security errors
  }
}

export function isOwnerPreviewEnabled(terrainId: ArmaTerrainId): boolean {
  return Boolean(getPreviewSessionMap()[terrainId]);
}

export function setOwnerPreviewEnabled(terrainId: ArmaTerrainId, enabled: boolean): void {
  setPreviewSessionFlag(terrainId, enabled);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ARMA_CATALOG_EVENT));
  }
}

function getExternalUrlMap(): Partial<Record<ArmaTerrainId, string>> {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(EXTERNAL_URL_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getOwnerExternalImageUrl(terrainId: ArmaTerrainId): string {
  return getExternalUrlMap()[terrainId] || '';
}

export function setOwnerExternalImageUrl(terrainId: ArmaTerrainId, url: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const current = getExternalUrlMap();
    const cleaned = url.trim();
    if (cleaned) {
      current[terrainId] = cleaned;
    } else {
      delete current[terrainId];
    }
    sessionStorage.setItem(EXTERNAL_URL_SESSION_KEY, JSON.stringify(current));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ARMA_CATALOG_EVENT));
    }
  } catch {
    // Ignore storage errors
  }
}

function revokeCachedUrl(terrainId: ArmaTerrainId): void {
  const existing = activeObjectUrls.get(terrainId);
  if (existing) {
    URL.revokeObjectURL(existing);
    activeObjectUrls.delete(terrainId);
  }
}

async function readImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  if (typeof Image === 'undefined') return { width: 0, height: 0 };
  const tempUrl = URL.createObjectURL(blob);
  try {
    const dims = await new Promise<{ width: number; height: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve({ width: 0, height: 0 });
      img.src = tempUrl;
    });
    return dims;
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

export async function saveOwnerPreviewImage(
  terrainId: ArmaTerrainId,
  file: File,
): Promise<ArmaPreviewSummary> {
  const mimeType =
    file.type || (file.name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png');
  const { width, height } = await readImageDimensions(file);
  const record: ArmaPreviewImageRecord = {
    terrainId,
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
    width,
    height,
    blob: file,
    updatedAt: Date.now(),
  };

  const db = await openPreviewDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store preview image'));
  });
  db.close();

  revokeCachedUrl(terrainId);
  setPreviewSessionFlag(terrainId, true);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ARMA_CATALOG_EVENT));
  }

  return {
    terrainId,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    width: record.width,
    height: record.height,
    updatedAt: record.updatedAt,
    previewEnabled: true,
  };
}

export async function getOwnerPreviewRecord(
  terrainId: ArmaTerrainId,
): Promise<ArmaPreviewImageRecord | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openPreviewDb();
    const record = await new Promise<ArmaPreviewImageRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(terrainId);
      req.onsuccess = () => resolve(req.result as ArmaPreviewImageRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record || null;
  } catch {
    return null;
  }
}

export async function getOwnerPreviewBlobUrl(terrainId: ArmaTerrainId): Promise<string | null> {
  if (!isOwnerPreviewEnabled(terrainId)) return null;
  const record = await getOwnerPreviewRecord(terrainId);
  if (!record || !record.blob) return null;
  revokeCachedUrl(terrainId);
  const url = URL.createObjectURL(record.blob);
  activeObjectUrls.set(terrainId, url);
  return url;
}

export async function listOwnerPreviewSummaries(): Promise<
  Partial<Record<ArmaTerrainId, ArmaPreviewSummary>>
> {
  const result: Partial<Record<ArmaTerrainId, ArmaPreviewSummary>> = {};
  if (!isIndexedDbAvailable()) return result;
  try {
    const db = await openPreviewDb();
    const all = await new Promise<ArmaPreviewImageRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as ArmaPreviewImageRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const rec of all) {
      result[rec.terrainId] = {
        terrainId: rec.terrainId,
        fileName: rec.fileName,
        mimeType: rec.mimeType,
        sizeBytes: rec.sizeBytes,
        width: rec.width,
        height: rec.height,
        updatedAt: rec.updatedAt,
        previewEnabled: isOwnerPreviewEnabled(rec.terrainId),
      };
    }
  } catch {
    // Ignore IndexedDB unavailability
  }
  return result;
}

export async function clearOwnerPreviewImage(terrainId: ArmaTerrainId): Promise<void> {
  revokeCachedUrl(terrainId);
  setPreviewSessionFlag(terrainId, false);
  if (isIndexedDbAvailable()) {
    try {
      const db = await openPreviewDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(terrainId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // Ignore delete error
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(ARMA_CATALOG_EVENT));
  }
}

export async function probeImageUrlValid(url: string): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // Reject SPA HTML fallback responses cleanly
    if (ct && !ct.startsWith('image/')) return false;
  } catch {
    return false;
  }

  if (typeof Image === 'undefined') return true;
  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

/**
 * Validates an optional Owner-supplied external HTTPS image URL with CORS enabled.
 * Returns clear error reason if remote host blocks CORS or image decode fails.
 */
export async function probeExternalCorsImageUrl(
  rawUrl: string,
): Promise<{ ok: true; url: string; width: number; height: number } | { ok: false; error: string }> {
  const cleaned = rawUrl.trim();
  if (!cleaned) {
    return { ok: false, error: 'Empty URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return { ok: false, error: 'Invalid URL syntax.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only HTTPS/HTTP image URLs are supported.' };
  }
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(cleaned, { method: 'HEAD', mode: 'cors', cache: 'no-store' });
      if (!res.ok) {
        return { ok: false, error: `HTTP ${res.status} when loading external image.` };
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct && !ct.startsWith('image/')) {
        return { ok: false, error: `URL returned "${ct}" instead of an image.` };
      }
    } catch {
      return {
        ok: false,
        error:
          'CORS blocked external fetch (remote server lacks Access-Control-Allow-Origin). Download the file and place it inside public/data/maps/.',
      };
    }
  }

  if (typeof Image === 'undefined') {
    return { ok: true, url: cleaned, width: 0, height: 0 };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ ok: true, url: cleaned, width: img.naturalWidth, height: img.naturalHeight });
      } else {
        resolve({ ok: false, error: 'Image loaded with zero dimensions.' });
      }
    };
    img.onerror = () => {
      resolve({
        ok: false,
        error:
          'External image blocked by CORS or failed to decode. Save locally inside public/data/maps/.',
      });
    };
    img.src = cleaned;
  });
}

export type ResolvedTerrainMedia =
  | {
      kind: 'tiles';
      tileTemplate: string;
      isEnfusionLods: boolean;
      maxNativeZoom: number;
      sourceKind?: TerrainTileCandidate['sourceKind'];
      attribution: string;
    }
  | {
      kind: 'static';
      url: string;
    }
  | {
      kind: 'owner_preview';
      url: string;
    }
  | {
      kind: 'external_url';
      url: string;
    }
  | {
      kind: 'cors_error';
      url: string;
      error: string;
    }
  | {
      kind: 'missing';
      expectedFiles: [string, string];
      expectedTilePaths?: string[];
    };

async function probeMaxAvailableLod(
  template: string,
  isEnfusionLods: boolean,
  explicitMaxLod?: number,
): Promise<number> {
  if (typeof explicitMaxLod === 'number' && explicitMaxLod >= 0 && explicitMaxLod <= 8) {
    return explicitMaxLod;
  }
  const lodsToCheck = [1, 2, 3, 4, 5, 6];
  const results = await Promise.all(
    lodsToCheck.map(async (z) => {
      const yCoord = isEnfusionLods ? Math.pow(2, z) - 1 : 0;
      const probeA = formatEnfusionTileUrl(template, { z, x: 0, y: 0 });
      if (await probeImageUrlValid(probeA)) return z;
      if (yCoord !== 0) {
        const probeB = formatEnfusionTileUrl(template, { z, x: 0, y: yCoord });
        if (await probeImageUrlValid(probeB)) return z;
      }
      return -1;
    }),
  );
  let maxLod = 0;
  for (const r of results) {
    if (r > maxLod) maxLod = r;
  }
  return maxLod > 0 ? maxLod : 4;
}

/**
 * Priority Order:
 * 1. Optional manifest / JSON metadata inside public/data/maps/arma/
 * 2. Local EnfusionMapMaker Tile Pyramids inside public/data/maps/arma/{terrain}/ ({lod}/{x}/{z}/tile.jpg, Web/, LODS/, tiles/)
 * 3. Legacy Tile Pyramids in public/data/maps/{terrain}/ (tiles/{z}/{x}/{y} or LODS/{z}/{x}/{y})
 * 4. Static High-Res Image in public/data/maps/ (.webp then .png)
 * 5. Temporary IndexedDB Preview inside Owner Studio session
 * 6. Optional Direct HTTPS Image URL (with explicit CORS error status if blocked)
 * 7. Clean Dark Coordinate Grid ('missing' — zero fake green islands)
 */
export async function resolveTerrainMapMedia(
  terrainId: ArmaTerrainId,
  options?: { tileTemplate?: string },
): Promise<ResolvedTerrainMedia> {
  const manifest = await discoverArmaFolderMetadata(terrainId);

  const orderedCandidates: TerrainTileCandidate[] = [];
  const seenTemplates = new Set<string>();
  const pushUnique = (cand: TerrainTileCandidate) => {
    if (!seenTemplates.has(cand.template)) {
      seenTemplates.add(cand.template);
      orderedCandidates.push(cand);
    }
  };

  if (manifest?.tileTemplate) {
    const flags = inferTileCandidateFlags(manifest.tileTemplate);
    pushUnique({
      template: manifest.tileTemplate,
      probeUrl: formatEnfusionTileUrl(manifest.tileTemplate, { z: 0, x: 0, y: 0 }),
      isEnfusionLods: manifest.isEnfusionLods ?? flags.isEnfusionLods,
      coordOrder: manifest.coordOrder ?? flags.coordOrder,
      sourceKind: flags.sourceKind,
    });
  }

  if (options?.tileTemplate && options.tileTemplate.trim()) {
    const clean = options.tileTemplate.trim();
    const flags = inferTileCandidateFlags(clean);
    pushUnique({
      template: clean,
      probeUrl: formatEnfusionTileUrl(clean, { z: 0, x: 0, y: 0 }),
      ...flags,
      sourceKind: 'custom',
    });
  }

  for (const armaCand of getArmaDirectoryTileCandidates(terrainId)) {
    pushUnique(armaCand);
  }
  for (const legacyCand of getStaticTerrainTileCandidates(terrainId)) {
    pushUnique(legacyCand);
  }

  const localTileCandidates = orderedCandidates.filter(
    (c) => c.probeUrl.startsWith('./') || c.probeUrl.startsWith('/'),
  );

  // Probe in parallel batches of 8 while respecting strict priority order
  for (let i = 0; i < localTileCandidates.length; i += 8) {
    const batch = localTileCandidates.slice(i, i + 8);
    const hits = await Promise.all(batch.map((cand) => probeImageUrlValid(cand.probeUrl)));
    const firstHitIdx = hits.findIndex(Boolean);
    if (firstHitIdx !== -1) {
      const matched = batch[firstHitIdx];
      const maxNativeZoom = await probeMaxAvailableLod(
        matched.template,
        matched.isEnfusionLods,
        manifest?.maxNativeZoom,
      );
      return {
        kind: 'tiles',
        tileTemplate: matched.template,
        isEnfusionLods: matched.isEnfusionLods,
        maxNativeZoom,
        sourceKind: matched.sourceKind,
        attribution: 'APL-SA: EnfusionMapMaker',
      };
    }
  }

  // 2. Single Full-Res Image (.webp / .png / .jpg) in public/data/maps/arma/ or public/data/maps/
  const imageCandidates = getStaticTerrainImageCandidates(terrainId);
  const allStaticCandidates = [
    `./data/maps/arma/${terrainId}.webp`,
    `./data/maps/arma/${terrainId}.png`,
    `./data/maps/arma/${terrainId}.jpg`,
    ...imageCandidates,
  ];
  for (const candidateUrl of allStaticCandidates) {
    const valid = await probeImageUrlValid(candidateUrl);
    if (valid) {
      return { kind: 'static', url: candidateUrl };
    }
  }

  // 3. Temporary IndexedDB Preview (Owner session only)
  const previewUrl = await getOwnerPreviewBlobUrl(terrainId);
  if (previewUrl) {
    return { kind: 'owner_preview', url: previewUrl };
  }

  // 4. Optional Direct HTTPS Image URL (Owner session only, CORS checked)
  const externalUrl = getOwnerExternalImageUrl(terrainId);
  if (externalUrl) {
    const corsCheck = await probeExternalCorsImageUrl(externalUrl);
    if (corsCheck.ok) {
      return { kind: 'external_url', url: corsCheck.url };
    }
    return { kind: 'cors_error', url: externalUrl, error: corsCheck.error };
  }

  return {
    kind: 'missing',
    expectedFiles: imageCandidates,
    expectedTilePaths: [
      `./data/maps/arma/${terrainId}/{lod}/{x}/{z}/tile.jpg`,
      `./data/maps/arma/${terrainId}/Web/{lod}/{x}/{z}/tile.jpg`,
      `./data/maps/${terrainId}/LODS/{z}/{x}/{y}/tile.jpg`,
    ],
  };
}

