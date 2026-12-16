import type {
  ExploreMapConfig,
  MapBackupSource,
  MapBackupSourceType,
  MapSourceType,
} from '../types';
import {
  buildPriorityMapSourceList,
  resolveMapSourceWithCircuitBreaker,
} from './multiSourceService';

export const MAX_CHUNK_CHARS = 350000;
export const MAX_CHUNKS_PER_MAP = 20;

const resolvedBlobCache = new Map<string, string>();

const GOOGLE_REDIRECT_PATHS = new Set(['/url', '/amp/s']);

export function isGoogleRedirectUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isGoogleDomain = host === 'google.com' || host.endsWith('.google.com') || /^www\.google\.[a-z.]{2,}$/i.test(host);
    return isGoogleDomain && (GOOGLE_REDIRECT_PATHS.has(parsed.pathname) || parsed.pathname === '/url');
  } catch {
    return false;
  }
}

export function unwrapGoogleRedirectUrl(rawUrl: string, maxDepth = 3): { url: string; wasRedirectWrapper: boolean } {
  let current = rawUrl.trim();
  let wasRedirectWrapper = false;
  for (let i = 0; i < maxDepth; i += 1) {
    if (!isGoogleRedirectUrl(current)) break;
    wasRedirectWrapper = true;
    try {
      const parsed = new URL(current);
      const nextTarget = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
      if (!nextTarget || !nextTarget.trim()) {
        return { url: '', wasRedirectWrapper: true };
      }
      current = nextTarget.trim();
    } catch {
      return { url: '', wasRedirectWrapper: true };
    }
  }
  if (isGoogleRedirectUrl(current)) {
    return { url: '', wasRedirectWrapper: true };
  }
  return { url: current, wasRedirectWrapper };
}

export function sanitizeInternalOrDirectUrl(
  rawUrl: string,
  options: { allowHttp?: boolean; allowRelative?: boolean } = {},
): { valid: boolean; normalized: string; wasRedirectWrapper: boolean; error?: string } {
  const { allowHttp = false, allowRelative = true } = options;
  const unwrapped = unwrapGoogleRedirectUrl(rawUrl);
  const trimmed = unwrapped.url.trim();

  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      wasRedirectWrapper: unwrapped.wasRedirectWrapper,
      error: unwrapped.wasRedirectWrapper
        ? 'Blocked Google redirect wrapper URL without a valid destination.'
        : 'URL cannot be empty.',
    };
  }

  if (trimmed.length < 3 || trimmed.length > 1000) {
    return {
      valid: false,
      normalized: '',
      wasRedirectWrapper: unwrapped.wasRedirectWrapper,
      error: 'URL or path length must be between 3 and 1000 characters.',
    };
  }

  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed) || trimmed.includes('..')) {
    return {
      valid: false,
      normalized: '',
      wasRedirectWrapper: unwrapped.wasRedirectWrapper,
      error: 'Unsafe URI scheme or path traversal is not allowed.',
    };
  }

  const isRootRelativeAsset =
    allowRelative &&
    (trimmed.startsWith('/assets/') ||
      trimmed.startsWith('/maps/') ||
      trimmed.startsWith('/data/'));

  const isRelative =
    allowRelative &&
    (trimmed.startsWith('./') ||
      trimmed.startsWith('maps/') ||
      trimmed.startsWith('assets/') ||
      trimmed.startsWith('data/') ||
      isRootRelativeAsset);

  if (isRelative) {
    const normalized = trimmed.startsWith('./')
      ? trimmed
      : trimmed.startsWith('/')
        ? `.${trimmed}`
        : `./${trimmed}`;
    return { valid: true, normalized, wasRedirectWrapper: unwrapped.wasRedirectWrapper };
  }

  const schemeOk = allowHttp ? /^https?:\/\//i.test(trimmed) : /^https:\/\//i.test(trimmed);
  if (!schemeOk) {
    return {
      valid: false,
      normalized: '',
      wasRedirectWrapper: unwrapped.wasRedirectWrapper,
      error: allowHttp
        ? 'Use https:// URL or a relative path such as ./maps/... or ./assets/...'
        : 'Only https:// URLs or internal ./ paths are permitted.',
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (isDisallowedPrivateHost(parsed.hostname)) {
      return {
        valid: false,
        normalized: '',
        wasRedirectWrapper: unwrapped.wasRedirectWrapper,
        error: 'Private or loopback hosts are not allowed.',
      };
    }
    const normalizedUrl = parsed
      .toString()
      .replace(/%7Bz%7D/gi, '{z}')
      .replace(/%7Bx%7D/gi, '{x}')
      .replace(/%7By%7D/gi, '{y}');
    return {
      valid: true,
      normalized: normalizedUrl,
      wasRedirectWrapper: unwrapped.wasRedirectWrapper,
    };
  } catch {
    return {
      valid: false,
      normalized: '',
      wasRedirectWrapper: unwrapped.wasRedirectWrapper,
      error: 'Invalid URL format.',
    };
  }
}

export function validateExternalMapUrl(
  rawUrl: string,
  requireXyzPlaceholders = false,
): { valid: boolean; normalized: string; error?: string } {
  const checked = sanitizeInternalOrDirectUrl(rawUrl, { allowHttp: true, allowRelative: true });
  if (!checked.valid) {
    return { valid: false, normalized: '', error: checked.error };
  }
  const normalized = checked.normalized;

  if (requireXyzPlaceholders) {
    const hasZ = normalized.includes('{z}');
    const hasX = normalized.includes('{x}');
    const hasY = normalized.includes('{y}');
    if (!hasZ || !hasX || !hasY) {
      return {
        valid: false,
        normalized: '',
        error: 'XYZ Tile template must include {z}, {x}, and {y} placeholders.',
      };
    }
  }
  return { valid: true, normalized };
}

function isDisallowedPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(lower) || /^10\./.test(lower) || /^192\.168\./.test(lower)) {
    return true;
  }
  const m172 = lower.match(/^172\.(\d{1,3})\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  return false;
}

export function validateIframeEmbedUrl(
  rawUrl: string,
): { valid: boolean; normalized: string; error?: string } {
  const checked = sanitizeInternalOrDirectUrl(rawUrl, { allowHttp: false, allowRelative: false });
  if (!checked.valid) {
    return {
      valid: false,
      normalized: '',
      error: checked.error || 'Iframe embed URLs must use https:// for security.',
    };
  }
  if (checked.normalized.length < 10) {
    return {
      valid: false,
      normalized: '',
      error: 'Iframe URL must be at least 10 characters.',
    };
  }
  return { valid: true, normalized: checked.normalized };
}

const BLOCKED_EMBED_HOSTS = [
  'mapgenie.io',
  'www.mapgenie.io',
  'ign.com',
  'www.ign.com',
  'gamerguides.com',
  'www.gamerguides.com',
  'zeldadungeon.net',
  'www.zeldadungeon.net',
  'jeanropke.github.io',
  'mapchart.net',
  'map.gtadb.org',
  'gtadb.org',
  'www.gtadb.org',
];

export function isBlockedExternalEmbedSite(rawUrl: string): boolean {
  const unwrapped = unwrapGoogleRedirectUrl(rawUrl).url.trim();
  if (!/^https?:\/\//i.test(unwrapped)) return false;
  try {
    const parsed = new URL(unwrapped);
    const host = parsed.hostname.toLowerCase();
    return BLOCKED_EMBED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}

export function buildMapProxyUrl(rawUrl: string): string {
  const unwrapped = unwrapGoogleRedirectUrl(rawUrl).url.trim();
  if (!unwrapped || unwrapped.startsWith('/api/map-proxy')) return '';
  if (
    unwrapped.startsWith('./') ||
    unwrapped.startsWith('/') ||
    unwrapped.startsWith('data:') ||
    unwrapped.startsWith('blob:')
  ) {
    return '';
  }
  if (!/^https?:\/\//i.test(unwrapped)) return '';
  try {
    const parsed = new URL(unwrapped);
    if (isDisallowedPrivateHost(parsed.hostname)) return '';
    return `/api/map-proxy?url=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return '';
  }
}

export function buildDataUrlFromChunks(chunks: string[], mimeType = 'image/jpeg'): string {
  return `data:${mimeType};base64,${chunks.join('')}`;
}

export function computeNormalizedBounds(
  naturalWidth: number,
  naturalHeight: number,
  targetLongSide = 8000,
): { coordWidth: number; coordHeight: number } {
  const w = Math.max(100, Math.round(naturalWidth));
  const h = Math.max(100, Math.round(naturalHeight));
  const clampedLong = Math.min(9500, Math.max(1000, targetLongSide));

  if (w >= h) {
    return {
      coordWidth: clampedLong,
      coordHeight: Math.max(100, Math.round(clampedLong * (h / w))),
    };
  }
  return {
    coordWidth: Math.max(100, Math.round(clampedLong * (w / h))),
    coordHeight: clampedLong,
  };
}

export interface PreparedUploadedImage {
  chunks: string[];
  mimeType: string;
  naturalWidth: number;
  naturalHeight: number;
  coordWidth: number;
  coordHeight: number;
  byteLength: number;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = objectUrl;
  });
}

function canvasToBase64(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): string {
  const dataUrl = canvas.toDataURL(mimeType, quality);
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export async function prepareUploadedMapImage(file: File): Promise<PreparedUploadedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not a supported image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalWidth = img.naturalWidth || 2048;
    const naturalHeight = img.naturalHeight || 2048;
    const { coordWidth, coordHeight } = computeNormalizedBounds(naturalWidth, naturalHeight);

    const maxRenderDim = 3072;
    const scale = Math.min(1, maxRenderDim / Math.max(naturalWidth, naturalHeight));
    const targetW = Math.max(200, Math.round(naturalWidth * scale));
    const targetH = Math.max(200, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Try high-quality WebP first, fallback to JPEG if unsupported or too large
    const preferredMime = 'image/jpeg';
    let quality = 0.86;
    let base64 = canvasToBase64(canvas, preferredMime, quality);

    while (base64.length > MAX_CHUNK_CHARS * MAX_CHUNKS_PER_MAP && quality > 0.52) {
      quality -= 0.08;
      base64 = canvasToBase64(canvas, preferredMime, quality);
    }

    if (base64.length > MAX_CHUNK_CHARS * MAX_CHUNKS_PER_MAP) {
      throw new Error('Image is still too large after compression. Try a smaller resolution.');
    }

    const chunks: string[] = [];
    for (let i = 0; i < base64.length; i += MAX_CHUNK_CHARS) {
      chunks.push(base64.slice(i, i + MAX_CHUNK_CHARS));
    }

    return {
      chunks,
      mimeType: preferredMime,
      naturalWidth,
      naturalHeight,
      coordWidth,
      coordHeight,
      byteLength: Math.round((base64.length * 3) / 4),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function reassembleChunksToObjectUrl(
  cacheKey: string,
  chunks: string[],
  mimeType: string,
): string {
  const existing = resolvedBlobCache.get(cacheKey);
  if (existing) return existing;

  const fullBase64 = chunks.join('');
  const binary = atob(fullBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'image/jpeg' });
  const url = URL.createObjectURL(blob);
  resolvedBlobCache.set(cacheKey, url);
  return url;
}

export function getCachedMapBlobUrl(cacheKey: string): string | null {
  return resolvedBlobCache.get(cacheKey) || null;
}

export function clearResolvedMapBlobCache(mapIds?: string[]): void {
  const filterSet =
    Array.isArray(mapIds) && mapIds.length > 0
      ? new Set(mapIds.map((id) => id.trim()).filter(Boolean))
      : null;

  for (const [key, blobUrl] of Array.from(resolvedBlobCache.entries())) {
    if (filterSet) {
      const matched = Array.from(filterSet).some(
        (id) => key === id || key.startsWith(`${id}_`),
      );
      if (!matched) continue;
    }
    try {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(blobUrl);
      }
    } catch {
      // ignore object URL cleanup errors
    }
    resolvedBlobCache.delete(key);
  }
}

export function getExternalImageNaturalSize(
  imageUrl: string,
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}

export const MAX_MARKER_IMAGE_LENGTH = 120000;

export function validateMarkerImageUrl(
  rawUrl: string,
): { valid: boolean; normalized: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  if (trimmed.includes('..') || /^(javascript|vbscript|file):/i.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'Unsafe image URI is not allowed.',
    };
  }

  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length > MAX_MARKER_IMAGE_LENGTH) {
      return {
        valid: false,
        normalized: '',
        error: 'Compressed preview image exceeds size limit.',
      };
    }
    return { valid: true, normalized: trimmed };
  }

  const extCheck = validateExternalMapUrl(trimmed, false);
  if (!extCheck.valid) {
    return {
      valid: false,
      normalized: '',
      error: extCheck.error || 'Use an https:// image URL or upload a preview.',
    };
  }
  return { valid: true, normalized: extCheck.normalized };
}

export async function prepareMarkerThumbnailImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file is not an image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalWidth = img.naturalWidth || 640;
    const naturalHeight = img.naturalHeight || 480;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
    const targetW = Math.max(80, Math.round(naturalWidth * scale));
    const targetH = Math.max(80, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const tryWebp = canvas.toDataURL('image/webp', 0.8);
    const mimeType = tryWebp.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
    let quality = 0.82;
    let dataUrl = canvas.toDataURL(mimeType, quality);
    while (dataUrl.length > MAX_MARKER_IMAGE_LENGTH && quality > 0.35) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL(mimeType, quality);
    }

    if (dataUrl.length > MAX_MARKER_IMAGE_LENGTH && mimeType === 'image/webp') {
      quality = 0.72;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > MAX_MARKER_IMAGE_LENGTH && quality > 0.35) {
        quality -= 0.1;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
    }

    if (dataUrl.length > MAX_MARKER_IMAGE_LENGTH) {
      throw new Error('Image is still too large after compression.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const CROSS_GAME_ASSET_OWNER_RULES: ReadonlyArray<{ token: string; ownerGameId: string }> = [
  { token: 'elden_lands_between', ownerGameId: 'elden_ring' },
  { token: 'elden_shadow_realm', ownerGameId: 'elden_ring' },
  { token: 'rdr2_world', ownerGameId: 'rdr2' },
  { token: 'leonida_map_web', ownerGameId: 'gta6' },
  { token: 'gta6_leonida', ownerGameId: 'gta6' },
  { token: 'leonida_world', ownerGameId: 'gta6' },
  { token: 'zelda_hyrule', ownerGameId: 'zelda_totk' },
  { token: 'cyberpunk_night_city', ownerGameId: 'cyberpunk2077' },
  { token: 'gtav_los_santos', ownerGameId: 'gtav' },
  { token: 'gta_sa_san_andreas', ownerGameId: 'gta_sa' },
  { token: 'witcher3_continent', ownerGameId: 'witcher3' },
  { token: 'skyrim_tamriel', ownerGameId: 'skyrim' },
  { token: 'dayz_chernarus', ownerGameId: 'dayz' },
  { token: 'rust_island', ownerGameId: 'rust' },
  { token: 'starfield_systems', ownerGameId: 'starfield' },
  { token: 'tsushima_island', ownerGameId: 'ghost_of_tsushima' },
  { token: 'minecraft_overworld', ownerGameId: 'minecraft' },
  { token: 'ac_world', ownerGameId: 'assassins_creed' },
];

export function normalizePortableAssetPath(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/maps/') ||
    trimmed.startsWith('/data/')
  ) {
    return `.${trimmed}`;
  }
  if (
    trimmed.startsWith('assets/') ||
    trimmed.startsWith('maps/') ||
    trimmed.startsWith('data/')
  ) {
    return `./${trimmed}`;
  }
  return trimmed;
}

export function isCrossGameLeakageUrl(gameId: string, rawUrl: string): boolean {
  const lower = (rawUrl || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes('assets/items/') || lower.includes('assets/previews/')) {
    return true;
  }
  const normalizedGame = (gameId || '').trim().toLowerCase();
  for (const rule of CROSS_GAME_ASSET_OWNER_RULES) {
    if (lower.includes(rule.token) && normalizedGame && normalizedGame !== rule.ownerGameId) {
      return true;
    }
  }
  return false;
}

export function sanitizeBackupSources(rawList: unknown, gameId?: string): MapBackupSource[] {
  if (!Array.isArray(rawList)) return [];
  const out: MapBackupSource[] = [];
  const seen = new Set<string>();

  for (const item of rawList.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<MapBackupSource>;
    const kind: MapBackupSourceType =
      candidate.sourceType === 'xyz_tiles' ||
      candidate.sourceType === 'iframe_embed' ||
      candidate.sourceType === 'maplibre_vector'
        ? candidate.sourceType
        : 'image_url';
    const rawUrl = typeof candidate.sourceUrl === 'string' ? candidate.sourceUrl.trim() : '';
    if (!rawUrl) continue;

    const check =
      kind === 'iframe_embed'
        ? validateIframeEmbedUrl(rawUrl)
        : validateExternalMapUrl(rawUrl, kind === 'xyz_tiles');

    if (!check.valid || !check.normalized) continue;
    const normalized = normalizePortableAssetPath(check.normalized);
    if (isBlockedExternalEmbedSite(normalized)) continue;
    if (isCrossGameLeakageUrl(gameId || '', normalized)) continue;
    if (kind === 'iframe_embed') {
      // Blocked or unverified HTML portals are stripped from automatic backups
      if (/^https?:\/\/[^/]+\/?(#.*)?$/i.test(normalized) && !normalized.includes('embed')) {
        continue;
      }
    }
    const dedupKey = `${kind}:${normalized}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      sourceType: kind,
      sourceUrl: normalized,
      ...(typeof candidate.label === 'string' && candidate.label.trim()
        ? { label: candidate.label.trim().slice(0, 60) }
        : {}),
    });
  }
  return out;
}

export function probeImageSource(url: string, timeoutMs = 2500): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  if (typeof Image === 'undefined') {
    return Promise.resolve(validateExternalMapUrl(url, false).valid || url.startsWith('data:') || url.startsWith('blob:'));
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, timeoutMs);

    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img.naturalWidth > 0);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(false);
      }
    };
    img.src = url;
  });
}

export function normalizeXyzProbeUrl(templateUrl: string): string {
  return templateUrl
    .replace(/\{s\}/g, 'a')
    .replace(/\{z\}/g, '0')
    .replace(/\{x\}/g, '0')
    .replace(/\{y\}/g, '0');
}

export function probeXyzTileSource(templateUrl: string, timeoutMs = 2500): Promise<boolean> {
  const check = validateExternalMapUrl(templateUrl, true);
  if (!check.valid) return Promise.resolve(false);
  return probeImageSource(normalizeXyzProbeUrl(check.normalized), timeoutMs);
}

/**
 * Returns the dedicated, same-game fallback raster/vector map asset so a game NEVER falls back
 * to another game's artwork or promo thumbnail.
 */
export function getDefaultSameGameMapAsset(
  gameId: string,
  mapId?: string,
  genre?: string,
): string {
  switch (gameId) {
    case 'gta6':
      return './assets/maps/urban_grid.jpg';
    case 'rdr2':
      return './assets/maps/rdr2_world.jpg';
    case 'elden_ring':
      return mapId === 'shadow_realm'
        ? './assets/maps/elden_shadow_realm.jpg'
        : './assets/maps/elden_lands_between.jpg';
    case 'zelda_totk':
      return './assets/maps/zelda_hyrule.svg';
    case 'cyberpunk2077':
      return './assets/maps/cyberpunk_night_city.svg';
    case 'gtav':
      return './assets/maps/gtav_los_santos.svg';
    case 'gta_sa':
      return './assets/maps/gta_sa_san_andreas.svg';
    case 'witcher3':
      return './assets/maps/witcher3_continent.svg';
    case 'skyrim':
      return './assets/maps/skyrim_tamriel.svg';
    case 'dayz':
      return './assets/maps/dayz_chernarus.svg';
    case 'rust':
      return './assets/maps/rust_island.svg';
    case 'starfield':
      return './assets/maps/starfield_systems.svg';
    case 'ghost_of_tsushima':
      return './assets/maps/tsushima_island.svg';
    case 'minecraft':
      return './assets/maps/minecraft_overworld.svg';
    case 'assassins_creed':
      return './assets/maps/ac_world.svg';
    default:
      return genre === 'action_rpg'
        ? './assets/maps/medieval_continent.jpg'
        : './assets/maps/urban_grid.jpg';
  }
}

/**
 * Strips raw URLs, hostnames, or provider identifiers from visitor-visible map titles
 * so regular players never see underlying third-party source origins.
 */
export function sanitizeVisitorMapTitle(
  rawTitle: string | undefined,
  fallbackTitle = 'World Map',
): string {
  const withoutParenUrls = (rawTitle || '')
    .trim()
    .replace(/\s*\(https?:\/\/[^)]+\)/gi, '')
    .trim();
  if (!withoutParenUrls) return fallbackTitle;
  const looksLikeUrlOrDomain =
    /^https?:\/\//i.test(withoutParenUrls) ||
    /^www\./i.test(withoutParenUrls) ||
    /\b[a-z0-9-]+\.(com|net|org|io|gg|xyz|app|dev|tv|me|uk|de|fr|ru|info|top)(\/|$)/i.test(
      withoutParenUrls,
    );
  if (looksLikeUrlOrDomain) {
    return fallbackTitle;
  }
  return withoutParenUrls;
}

/**
 * Smart classifier for mixed source lists (image_url, xyz_tiles, iframe_embed).
 */
export function classifyMapSourceUrl(
  rawUrl: string,
  preferredKind?: MapBackupSourceType,
): {
  valid: boolean;
  sourceType: MapBackupSourceType;
  normalized: string;
  blocked: boolean;
  error?: string;
} {
  const unwrapped = unwrapGoogleRedirectUrl(rawUrl || '').url.trim();
  if (!unwrapped) {
    return {
      valid: false,
      sourceType: preferredKind || 'image_url',
      normalized: '',
      blocked: false,
      error: 'Empty source URL.',
    };
  }
  if (isBlockedExternalEmbedSite(unwrapped)) {
    return {
      valid: false,
      sourceType: preferredKind || 'iframe_embed',
      normalized: '',
      blocked: true,
      error: 'Blocked external portal (X-Frame-Options/CORS restricted).',
    };
  }
  const hasXyzPlaceholders =
    /\{z\}|\{x\}|\{y\}|%7Bz%7D|%7Bx%7D|%7By%7D/i.test(unwrapped);
  if (hasXyzPlaceholders) {
    const check = validateExternalMapUrl(unwrapped, true);
    return {
      valid: check.valid,
      sourceType: 'xyz_tiles',
      normalized: check.normalized,
      blocked: false,
      error: check.error,
    };
  }

  const isExplicitImagePath =
    unwrapped.startsWith('./') ||
    unwrapped.startsWith('/assets/') ||
    unwrapped.startsWith('/maps/') ||
    unwrapped.startsWith('/api/map-proxy') ||
    /\.(jpg|jpeg|png|webp|avif|gif|svg)(\?|#|$)/i.test(unwrapped);

  if (isExplicitImagePath) {
    const check = validateExternalMapUrl(unwrapped, false);
    return {
      valid: check.valid,
      sourceType: 'image_url',
      normalized: check.normalized,
      blocked: false,
      error: check.error,
    };
  }

  const isHtmlLike =
    /\.html?(\?|#|$)/i.test(unwrapped) || /#[^/]*,[^/]*,/.test(unwrapped);
  if (isHtmlLike || preferredKind === 'iframe_embed') {
    const check = validateIframeEmbedUrl(unwrapped);
    return {
      valid: check.valid,
      sourceType: 'iframe_embed',
      normalized: check.normalized,
      blocked: false,
      error: check.error,
    };
  }

  const imgCheck = validateExternalMapUrl(unwrapped, false);
  if (imgCheck.valid) {
    return {
      valid: true,
      sourceType: preferredKind || 'image_url',
      normalized: imgCheck.normalized,
      blocked: false,
    };
  }

  const iframeCheck = validateIframeEmbedUrl(unwrapped);
  return {
    valid: iframeCheck.valid,
    sourceType: 'iframe_embed',
    normalized: iframeCheck.normalized,
    blocked: false,
    error: iframeCheck.error || imgCheck.error,
  };
}

/**
 * Strict pre-flight iframe probe: rejects HTTP 404/403, blocked X-Frame-Options/CSP,
 * or slow timeouts instead of falsely passing blind no-cors requests.
 * Uses server-side /api/map-probe when Express runtime is active, else browser CORS HEAD check.
 */
export async function probeIframeSource(url: string, timeoutMs = 2500): Promise<boolean> {
  const check = validateIframeEmbedUrl(url);
  if (!check.valid) return false;
  if (isBlockedExternalEmbedSite(check.normalized)) return false;
  if (typeof fetch !== 'function') return false;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    if (!isStaticGitHubPagesHost() && typeof window !== 'undefined' && window.location?.origin) {
      try {
        const probeRes = await fetch(
          `/api/map-probe?url=${encodeURIComponent(check.normalized)}`,
          {
            method: 'GET',
            cache: 'no-cache',
            ...(controller ? { signal: controller.signal } : {}),
          },
        );
        if (probeRes.ok) {
          const ct = (probeRes.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('application/json')) {
            const payload = (await probeRes.json()) as {
              ok?: boolean;
              embeddable?: boolean;
            };
            if (typeof payload.embeddable === 'boolean') {
              return Boolean(payload.ok && payload.embeddable);
            }
          }
        }
      } catch {
        // Fall through to direct browser CORS HEAD probe (e.g. unit tests or static runtime)
      }
    }

    const res = await fetch(check.normalized, {
      method: 'HEAD',
      mode: 'cors',
      cache: 'no-cache',
      ...(controller ? { signal: controller.signal } : {}),
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface MapSourceVerificationResult {
  ok: boolean;
  normalizedType: MapSourceType;
  normalizedUrl: string;
  usedProxy: boolean;
  dimensions?: { width: number; height: number };
  reasonAr: string;
  reasonEn: string;
}

export function probeImageDimensions(
  url: string,
  timeoutMs = 3500,
): Promise<{ ok: boolean; width: number; height: number }> {
  if (!url) return Promise.resolve({ ok: false, width: 0, height: 0 });
  if (typeof Image === 'undefined') {
    const ok =
      validateExternalMapUrl(url, false).valid ||
      url.startsWith('data:') ||
      url.startsWith('blob:');
    return Promise.resolve({ ok, width: ok ? 2048 : 0, height: ok ? 2048 : 0 });
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, width: 0, height: 0 });
      }
    }, timeoutMs);

    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        const w = Number(img.naturalWidth) || 0;
        const h = Number(img.naturalHeight) || 0;
        resolve({ ok: w > 0, width: w, height: h });
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, width: 0, height: 0 });
      }
    };
    img.src = url;
  });
}

export function isStaticGitHubPagesHost(): boolean {
  try {
    if (typeof window === 'undefined' || !window.location) return false;
    const h = (window.location.hostname || '').toLowerCase();
    return h.endsWith('.github.io') || h.endsWith('.pages.dev') || h.endsWith('.netlify.app');
  } catch {
    return false;
  }
}

/**
 * Strict pre-flight verification before saving, importing, or uploading any map source.
 * Probes live accessibility (image decode / XYZ tile response / iframe header response),
 * rejects blocked external embed sites, HTML pages disguised as image_url, and dead links.
 */
export async function probeAndVerifyMapSource(params: {
  sourceType: MapSourceType;
  sourceUrl: string;
  resolveUrl?: (raw: string) => string;
  timeoutMs?: number;
}): Promise<MapSourceVerificationResult> {
  const { sourceType, timeoutMs = 4000 } = params;
  const rawInput = (params.sourceUrl || '').trim();
  const resolveUrl = params.resolveUrl || ((s: string) => s);

  if (sourceType === 'uploaded_image') {
    if (!rawInput.startsWith('data:image/') && !rawInput.startsWith('blob:')) {
      return {
        ok: false,
        normalizedType: sourceType,
        normalizedUrl: '',
        usedProxy: false,
        reasonAr: 'ملف الصورة المرفوعة غير صالح أو فارغ.',
        reasonEn: 'Uploaded map image payload is empty or invalid.',
      };
    }
    const dimCheck = await probeImageDimensions(rawInput, timeoutMs);
    if (!dimCheck.ok) {
      return {
        ok: false,
        normalizedType: sourceType,
        normalizedUrl: '',
        usedProxy: false,
        reasonAr: 'تعذر فك تشفير صورة الخريطة المرفوعة.',
        reasonEn: 'Uploaded map image failed to decode.',
      };
    }
    return {
      ok: true,
      normalizedType: sourceType,
      normalizedUrl: rawInput,
      usedProxy: false,
      ...(dimCheck.width > 0 ? { dimensions: { width: dimCheck.width, height: dimCheck.height } } : {}),
      reasonAr: 'تم فحص صورة الخريطة المرفوعة وهي تعمل بنجاح.',
      reasonEn: 'Uploaded map image verified successfully.',
    };
  }

  const check =
    sourceType === 'iframe_embed'
      ? validateIframeEmbedUrl(rawInput)
      : validateExternalMapUrl(rawInput, sourceType === 'xyz_tiles');

  if (!check.valid || !check.normalized) {
    return {
      ok: false,
      normalizedType: sourceType,
      normalizedUrl: '',
      usedProxy: false,
      reasonAr: check.error || 'رابط أو مسار مصدر الخريطة غير صالح.',
      reasonEn: check.error || 'Invalid map source URL or path.',
    };
  }

  const normalized = check.normalized;
  if (isBlockedExternalEmbedSite(normalized)) {
    return {
      ok: false,
      normalizedType: sourceType,
      normalizedUrl: '',
      usedProxy: false,
      reasonAr: 'هذا الموقع الخارجي محظور أو يمنع التضمين المباشر داخل الخرائط (استخدم رابط صورة مباشر أو رفع ملف).',
      reasonEn: 'Blocked external embed site (X-Frame-Options/CORS restricted). Use a direct image URL, XYZ tiles, or uploaded image.',
    };
  }

  if (sourceType === 'maplibre_vector') {
    const resolvedStyleUrl = resolveUrl(normalized);
    if (typeof fetch !== 'function') {
      return {
        ok: true,
        normalizedType: sourceType,
        normalizedUrl: normalized,
        usedProxy: false,
        reasonAr: 'مسار خريطة MapLibre المتجهية صالح.',
        reasonEn: 'MapLibre vector style path is valid.',
      };
    }
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(resolvedStyleUrl, {
        method: 'GET',
        cache: 'no-cache',
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (!res.ok) {
        return {
          ok: false,
          normalizedType: sourceType,
          normalizedUrl: '',
          usedProxy: false,
          reasonAr: `تعذر تحميل نمط MapLibre (${res.status}).`,
          reasonEn: `MapLibre style fetch failed (HTTP ${res.status}).`,
        };
      }
      const parsed = (await res.json()) as { version?: number; layers?: unknown[] };
      const validStyle = parsed?.version === 8 && Array.isArray(parsed?.layers) && parsed.layers.length > 0;
      return {
        ok: validStyle,
        normalizedType: sourceType,
        normalizedUrl: validStyle ? normalized : '',
        usedProxy: false,
        reasonAr: validStyle ? 'خريطة MapLibre المتجهية جاهزة.' : 'ملف نمط MapLibre غير مكتمل.',
        reasonEn: validStyle ? 'MapLibre vector style verified.' : 'Invalid MapLibre style JSON.',
      };
    } catch {
      return {
        ok: false,
        normalizedType: sourceType,
        normalizedUrl: '',
        usedProxy: false,
        reasonAr: 'تعذر الوصول إلى نمط خريطة MapLibre.',
        reasonEn: 'Failed to reach MapLibre style JSON.',
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (sourceType === 'iframe_embed') {
    const ok = await probeIframeSource(normalized, timeoutMs);
    if (!ok) {
      return {
        ok: false,
        normalizedType: sourceType,
        normalizedUrl: '',
        usedProxy: false,
        reasonAr: 'فشل اختبار رابط التضمين: الصفحة لا تستجيب أو تمنع العرض داخل الموقع (CORS/HTTP).',
        reasonEn: 'Iframe source failed live probe: unreachable or blocked from embedding.',
      };
    }
    return {
      ok: true,
      normalizedType: sourceType,
      normalizedUrl: normalized,
      usedProxy: false,
      reasonAr: 'رابط التضمين متاح ومفحوص.',
      reasonEn: 'Iframe embed source verified.',
    };
  }

  if (sourceType === 'xyz_tiles') {
    const probeCoords = [
      ['0', '0', '0'],
      ['1', '0', '0'],
      ['2', '1', '1'],
      ['1', '1', '1'],
    ];
    let dimCheck = { ok: false, width: 0, height: 0 };
    for (const [pz, px, py] of probeCoords) {
      const candidateTile = resolveUrl(
        normalized
          .replace(/\{s\}/g, 'a')
          .replace(/\{z\}/g, pz)
          .replace(/\{x\}/g, px)
          .replace(/\{y\}/g, py),
      );
      dimCheck = await probeImageDimensions(candidateTile, timeoutMs);
      if (dimCheck.ok) break;
    }
    if (!dimCheck.ok) {
      return {
        ok: false,
        normalizedType: sourceType,
        normalizedUrl: '',
        usedProxy: false,
        reasonAr: 'فشل اختبار بلاطات XYZ: لم يتم العثور على بلاطة صالحة عند المستويات الأساسية (0/0/0 أو 1/0/0 أو 2/1/1).',
        reasonEn: 'XYZ tile template failed live probe (base tiles did not load).',
      };
    }
    return {
      ok: true,
      normalizedType: sourceType,
      normalizedUrl: normalized,
      usedProxy: false,
      ...(dimCheck.width > 0 ? { dimensions: { width: dimCheck.width, height: dimCheck.height } } : {}),
      reasonAr: 'تم فحص مصدر بلاطات XYZ وهو يعمل بنجاح.',
      reasonEn: 'XYZ tile source verified successfully.',
    };
  }

  // sourceType === 'image_url'
  if (/\.html?(\?|#|$)/i.test(normalized) || /#[^/]*,[^/]*,/.test(normalized)) {
    return {
      ok: false,
      normalizedType: sourceType,
      normalizedUrl: '',
      usedProxy: false,
      reasonAr: 'الرابط يشير إلى صفحة ويب وليس ملف صورة خريطة مباشر.',
      reasonEn: 'URL points to a web page rather than a direct map image file.',
    };
  }

  const resolvedDirect = resolveUrl(normalized);
  const directCheck = await probeImageDimensions(resolvedDirect, timeoutMs);
  if (directCheck.ok) {
    return {
      ok: true,
      normalizedType: sourceType,
      normalizedUrl: normalized,
      usedProxy: false,
      ...(directCheck.width > 0
        ? { dimensions: { width: directCheck.width, height: directCheck.height } }
        : {}),
      reasonAr:
        directCheck.width > 0
          ? `تم فحص الصورة بنجاح (${directCheck.width}×${directCheck.height}).`
          : 'تم فحص مصدر الصورة بنجاح.',
      reasonEn:
        directCheck.width > 0
          ? `Map image verified (${directCheck.width}x${directCheck.height}).`
          : 'Map image source verified.',
    };
  }

  if (!isStaticGitHubPagesHost()) {
    const proxyUrl = buildMapProxyUrl(normalized);
    if (proxyUrl) {
      const proxyCheck = await probeImageDimensions(proxyUrl, timeoutMs);
      if (proxyCheck.ok) {
        return {
          ok: true,
          normalizedType: sourceType,
          normalizedUrl: normalized,
          usedProxy: true,
          ...(proxyCheck.width > 0
            ? { dimensions: { width: proxyCheck.width, height: proxyCheck.height } }
            : {}),
          reasonAr: 'تم التحقق من الصورة عبر البروكسي الآمن.',
          reasonEn: 'Map image verified via safe proxy.',
        };
      }
    }
  }

  return {
    ok: false,
    normalizedType: sourceType,
    normalizedUrl: '',
    usedProxy: false,
    reasonAr: 'تعذر تحميل صورة الخريطة: الرابط لا يعيد صورة صالحة أو غير متاح.',
    reasonEn: 'Map image source failed live check: URL unreachable or not a valid image.',
  };
}

export interface ResolvedFallbackSource {
  sourceType: MapSourceType;
  sourceUrl: string;
  usedBackupIndex: number; // -1 = primary, 0+ = backup index
}

export function buildOrderedRuntimeMapCandidates(
  mapConfig: ExploreMapConfig,
  resolveUrl: (raw: string) => string,
  primaryResolvedUrl?: string,
  activeGameGenre?: string,
): Array<{
  sourceType: MapSourceType;
  rawUrl: string;
  resolvedUrl: string;
  priorityIndex: number;
}> {
  const safeAsset = getDefaultSameGameMapAsset(mapConfig.gameId, mapConfig.mapId, activeGameGenre);
  const extraFallbacks = [
    ...(mapConfig.fallbackMapUrl ? [mapConfig.fallbackMapUrl] : []),
    safeAsset,
  ];
  const rawList = buildPriorityMapSourceList(
    mapConfig,
    resolveUrl,
    sanitizeBackupSources,
    primaryResolvedUrl,
    extraFallbacks,
  );
  return rawList
    .filter((item) => !isBlockedExternalEmbedSite(item.resolvedUrl))
    .map((item) => ({
      sourceType: item.sourceType,
      rawUrl: item.rawUrl,
      resolvedUrl: item.resolvedUrl,
      priorityIndex: item.priorityIndex,
    }));
}

export async function resolveBestMapSourceWithFallback(
  mapConfig: ExploreMapConfig,
  resolveUrl: (raw: string) => string,
  primaryResolvedUrl?: string,
  options?: { allowIframeEmbed?: boolean; activeGameGenre?: string },
): Promise<ResolvedFallbackSource | null> {
  const safeFallback = getDefaultSameGameMapAsset(
    mapConfig.gameId,
    mapConfig.mapId,
    options?.activeGameGenre,
  );
  const candidates = buildPriorityMapSourceList(
    mapConfig,
    resolveUrl,
    sanitizeBackupSources,
    primaryResolvedUrl,
    [safeFallback],
  ).filter((c) => options?.allowIframeEmbed !== false || c.sourceType !== 'iframe_embed');

  const result = await resolveMapSourceWithCircuitBreaker({
    candidates,
    gameId: mapConfig.gameId,
    mapId: mapConfig.mapId,
    probeCandidate: async (cand) => {
      if (cand.sourceType === 'uploaded_image') {
        return cand.resolvedUrl.startsWith('blob:') || cand.resolvedUrl.startsWith('data:');
      }
      if (cand.sourceType === 'maplibre_vector') {
        const res = await probeAndVerifyMapSource({
          sourceType: 'maplibre_vector',
          sourceUrl: cand.rawUrl,
          resolveUrl,
        });
        return res.ok;
      }
      if (cand.sourceType === 'xyz_tiles') {
        return probeXyzTileSource(cand.resolvedUrl);
      }
      if (cand.sourceType === 'iframe_embed') {
        return probeIframeSource(cand.resolvedUrl);
      }
      const directOk = await probeImageSource(cand.resolvedUrl);
      if (directOk) return true;
      if (!isStaticGitHubPagesHost()) {
        const proxyUrl = buildMapProxyUrl(cand.resolvedUrl);
        if (proxyUrl && (await probeImageSource(proxyUrl))) {
          cand.resolvedUrl = proxyUrl;
          return true;
        }
      }
      return false;
    },
  });

  if (!result) return null;
  return {
    sourceType: result.candidate.sourceType,
    sourceUrl: result.candidate.resolvedUrl,
    usedBackupIndex: result.candidate.priorityIndex,
  };
}



