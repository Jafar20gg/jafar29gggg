import type { ArmaTerrainId } from '../data/armaReforgerMaps';
import {
  ARMA_CATALOG_EVENT,
  getRemoteEnfusionTileConfig,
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
      zoomReverse?: boolean;
      edgeToCenterOffsetMeters?: number;
      enfusionScaleDivisor?: number;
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

export function getPrimaryRemoteTerrainMedia(terrainId: ArmaTerrainId): ResolvedTerrainMedia {
  const cfg = getRemoteEnfusionTileConfig(terrainId);
  return {
    kind: 'tiles',
    tileTemplate: cfg.template,
    isEnfusionLods: cfg.isEnfusionLods,
    maxNativeZoom: cfg.maxZoom,
    sourceKind: 'lods',
    zoomReverse: cfg.zoomReverse,
    edgeToCenterOffsetMeters: cfg.edgeToCenterOffsetMeters,
    enfusionScaleDivisor: cfg.enfusionScaleDivisor,
    attribution: cfg.attribution,
  };
}

/**
 * Primary Live Tile Resolution (No Local-Only Lock & No crossOrigin HEAD Probe):
 * 1. Temporary Owner IndexedDB Preview (only when explicitly enabled in Owner session)
 * 2. Optional Owner External HTTPS Image URL (CORS validated)
 * 3. Custom Remote HTTPS Tile Template override (if explicitly provided)
 * 4. Primary Direct EnfusionMapMaker Tiles from https://reforger.recoil.org/map-tiles/
 *    (Everon maxZoom 5, Arland maxZoom 4, Kolguyev/Cain maxZoom 5)
 */
export async function resolveTerrainMapMedia(
  terrainId: ArmaTerrainId,
  options?: { tileTemplate?: string },
): Promise<ResolvedTerrainMedia> {
  // 1. Temporary IndexedDB Preview (only if Owner explicitly uploaded and enabled)
  const previewUrl = await getOwnerPreviewBlobUrl(terrainId);
  if (previewUrl) {
    return { kind: 'owner_preview', url: previewUrl };
  }

  // 2. Optional Direct HTTPS Image URL (Owner session only, CORS checked)
  const externalUrl = getOwnerExternalImageUrl(terrainId);
  if (externalUrl) {
    const corsCheck = await probeExternalCorsImageUrl(externalUrl);
    if (corsCheck.ok) {
      return { kind: 'external_url', url: corsCheck.url };
    }
    return { kind: 'cors_error', url: externalUrl, error: corsCheck.error };
  }

  // 3. Explicit custom remote tile template override (ignore legacy relative ./ paths)
  const customTpl = options?.tileTemplate?.trim();
  if (customTpl && /^https?:\/\//i.test(customTpl)) {
    const flags = inferTileCandidateFlags(customTpl);
    const defaultCfg = getRemoteEnfusionTileConfig(terrainId);
    const maxNativeZoom = customTpl.includes('reforger.recoil.org')
      ? defaultCfg.maxZoom
      : flags.enfusionMaxZoom ?? defaultCfg.maxZoom;
    return {
      kind: 'tiles',
      tileTemplate: customTpl,
      isEnfusionLods: flags.isEnfusionLods,
      maxNativeZoom,
      sourceKind: 'custom',
      zoomReverse: flags.zoomReverse,
      edgeToCenterOffsetMeters: flags.edgeToCenterOffsetMeters ?? 50,
      enfusionScaleDivisor: flags.enfusionScaleDivisor ?? 12.501,
      attribution: defaultCfg.attribution,
    };
  }

  // 4. Primary Direct EnfusionMapMaker Live Tiles (reforger.recoil.org)
  // Returned directly without fetch HEAD probing so Leaflet <img> loads tiles without CORS preflight blocks.
  return getPrimaryRemoteTerrainMedia(terrainId);
}

