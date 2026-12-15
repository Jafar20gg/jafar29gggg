import { useEffect, useState } from 'react';
import type {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameDefinition,
  GameGenreCategory,
  OwnerPlatformGuardrails,
  PlatformLocale,
} from '../types';
import { ARMA_STORAGE_PREFIX, canonicalizeGameId } from './gameIsolation';
import {
  GlobalAppConfig,
  loadLocalGlobalAppConfig,
  saveLocalGlobalAppConfig,
} from './appConfigService';
import {
  loadPlatformGuardrails,
  normalizeGuardrails,
  savePlatformGuardrails,
} from './platformGuardrailsService';
import { CATEGORY_META_BY_ID, GAMES_REGISTRY } from '../data/games';
import { getCategoryLabel } from '../i18n/platformI18n';
import type { GlobalSearchEntry } from './sessionResumeService';

export type DataProfileId = 'stable' | 'next';

export const ACTIVE_DATA_PROFILE_KEY = 'atlas_active_data_profile_v1';
export const NEXT_PROFILE_OVERRIDES_KEY = 'atlas_next_profile_overrides_v1';
export const DATA_PROFILE_FALLBACKS_KEY = 'atlas_data_profile_fallbacks_v1';
export const DATA_PROFILE_UPDATED_EVENT = 'atlas:data-profile-updated';

export interface UnifiedNextZoomConfig {
  min: number;
  default: number;
  max: number;
}

export interface UnifiedNextVerifiedSource {
  name: string;
  url: string;
  extraUrls?: string[];
  license: string;
  format: string;
  cors: boolean;
  httpStatus: number;
  hasCoordinates: boolean;
  hasDemElevation: boolean;
  status: string;
  notesAr?: string;
}

export interface UnifiedNextGameConfig {
  schemaVersion: number;
  profile: 'next';
  id: string;
  name_ar: string;
  name_en: string;
  mode: 'tactical_fcs' | 'community_explore';
  defaultMapId: string;
  center: [number, number];
  zoom: UnifiedNextZoomConfig;
  styles: Array<Record<string, unknown>>;
  attribution: string;
  sourceType?: string;
  markersFile?: string;
  hasDemElevation?: boolean;
  coordWidth?: number;
  coordHeight?: number;
  description_ar?: string;
  description_en?: string;
  accentColor?: string;
  genre?: GameGenreCategory;
  verifiedSources?: UnifiedNextVerifiedSource[];
}

export interface UnifiedNextMarkerProperties {
  id: string;
  title_ar: string;
  title_en: string;
  category: string;
  district: string;
  description_ar: string;
  access_ar: string;
  coordinates: [number, number];
  mapId?: string;
  verified?: boolean;
}

export interface UnifiedNextMarkerFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: UnifiedNextMarkerProperties;
}

export interface UnifiedNextMarkersGeoJson {
  type: 'FeatureCollection';
  gameId?: string;
  profile?: string;
  generatedAtIso?: string;
  features: UnifiedNextMarkerFeature[];
}

export interface SchemaValidationResult<T> {
  valid: boolean;
  errors: string[];
  data?: T;
}

export interface ProfileFallbackEvent {
  id: string;
  timestampMs: number;
  gameId: string;
  resource: 'config' | 'markers' | 'catalog';
  reason: string;
  fallbackTarget: 'stable';
}

export interface NextProfileOverridesStore {
  configsByGame: Record<string, UnifiedNextGameConfig>;
  markersByGame: Record<string, UnifiedNextMarkersGeoJson>;
  updatedAtMs: number;
}

export interface NextGameTemplateAuditEntry {
  gameId: string;
  nameAr: string;
  nameEn: string;
  configOk: boolean;
  markersOk: boolean;
  markersCount: number;
  verifiedSourcesCount: number;
  hasDemElevation: boolean;
  missingArabicCount?: number;
  isCustomOverride?: boolean;
  errors: string[];
}

export interface OwnerIsolationBackupBundle {
  schemaVersion: 1;
  appName: 'AtlasInteractiveMaps';
  exportedAtIso: string;
  activeProfile: DataProfileId;
  platformSettings: {
    globalAppConfig: GlobalAppConfig;
    guardrails: OwnerPlatformGuardrails;
    adsConfig?: AdsConfig | null;
    adSlots?: AdSlotItem[];
  };
  nextData: NextProfileOverridesStore;
  localCommunityMarkers: Record<string, unknown>;
}

const ALLOWED_CATEGORIES: ReadonlySet<string> = new Set([
  'secret',
  'treasure',
  'mystery',
  'rare_vehicle',
  'weapon',
  'container_poi',
]);

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function resolveUrl(relativeOrAbsolute: string): string {
  const trimmed = relativeOrAbsolute.trim();
  if (!trimmed) return '';
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed;
  const baseUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : './';
  if (trimmed.startsWith('./')) return `${baseUrl}${trimmed.slice(2)}`;
  if (trimmed.startsWith('/')) return `${baseUrl}${trimmed.slice(1)}`;
  return `${baseUrl}${trimmed}`;
}

function emitProfileChange(profile: DataProfileId): void {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(DATA_PROFILE_UPDATED_EVENT, { detail: { profile } }),
      );
    }
  } catch {
    // ignore in non-DOM test environments
  }
}

export function getActiveDataProfile(): DataProfileId {
  try {
    const raw = getSafeStorage()?.getItem(ACTIVE_DATA_PROFILE_KEY);
    return raw === 'next' ? 'next' : 'stable';
  } catch {
    return 'stable';
  }
}

export function setActiveDataProfile(profile: DataProfileId): DataProfileId {
  const normalized: DataProfileId = profile === 'next' ? 'next' : 'stable';
  try {
    getSafeStorage()?.setItem(ACTIVE_DATA_PROFILE_KEY, normalized);
  } catch {
    // ignore storage write failures
  }
  emitProfileChange(normalized);
  return normalized;
}

export function getDataProfileLabelAr(profile: DataProfileId): string {
  return profile === 'next'
    ? 'البيانات الجديدة'
    : 'البيانات السابقة المستقرة';
}

/**
 * Resolves a legacy `./data/...` relative asset path against the selected profile.
 * In `stable`, prefers `./data/stable/...` while keeping `./data/...` as intact fallback.
 */
export function resolveProfileAssetCandidates(
  legacyPath: string,
  profile: DataProfileId = getActiveDataProfile(),
): string[] {
  const trimmed = legacyPath.trim();
  if (!trimmed) return [];
  if (!trimmed.startsWith('./data/') && !trimmed.startsWith('/data/')) {
    return [trimmed];
  }
  const suffix = trimmed.replace(/^(\.\/|\/)data\//, '');
  if (suffix.startsWith('stable/') || suffix.startsWith('next/')) {
    return [trimmed];
  }
  if (profile === 'stable') {
    return [`./data/stable/${suffix}`, `./data/${suffix}`];
  }
  return [`./data/next/${suffix}`, `./data/stable/${suffix}`, `./data/${suffix}`];
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

export function isSafeNextAssetUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^(javascript|vbscript):/i.test(trimmed)) return false;
  if (/^data:/i.test(trimmed) && !/^data:image\/(png|jpeg|jpg|webp|svg\+xml);/i.test(trimmed)) {
    return false;
  }
  if (/^(https?:\/\/|\/|\.\/)/i.test(trimmed)) {
    return true;
  }
  // Allow clean relative asset paths without colons/schemes
  return !/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed);
}

export function validateNextGameConfig(
  raw: unknown,
): SchemaValidationResult<UnifiedNextGameConfig> {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Config payload is not an object'] };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) {
    errors.push('Missing required string "id"');
  } else if (!/^[a-z0-9][a-z0-9_-]{1,48}$/i.test(obj.id.trim())) {
    errors.push('Invalid "id": expected 2-49 alphanumeric/underscore/hyphen characters');
  }
  if (typeof obj.name_ar !== 'string' || obj.name_ar.trim().length === 0) {
    errors.push('Missing required string "name_ar"');
  }
  if (typeof obj.name_en !== 'string' || obj.name_en.trim().length === 0) {
    errors.push('Missing required string "name_en"');
  }
  if (
    !Array.isArray(obj.center) ||
    obj.center.length !== 2 ||
    !obj.center.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    errors.push('Invalid "center": expected [number, number]');
  }
  const z = obj.zoom as Record<string, unknown> | undefined;
  if (
    !z ||
    typeof z !== 'object' ||
    typeof z.min !== 'number' ||
    !Number.isFinite(z.min) ||
    typeof z.default !== 'number' ||
    !Number.isFinite(z.default) ||
    typeof z.max !== 'number' ||
    !Number.isFinite(z.max) ||
    z.min > z.default ||
    z.default > z.max
  ) {
    errors.push('Invalid "zoom": expected finite { min <= default <= max }');
  }
  if (!Array.isArray(obj.styles) || obj.styles.length === 0) {
    errors.push('Invalid "styles": expected non-empty array');
  } else {
    obj.styles.forEach((st, idx) => {
      if (!st || typeof st !== 'object') {
        errors.push(`styles[${idx}] must be an object`);
        return;
      }
      const stObj = st as Record<string, unknown>;
      const urlCandidate =
        (typeof stObj.imageUrl === 'string' && stObj.imageUrl) ||
        (typeof stObj.styleUrl === 'string' && stObj.styleUrl) ||
        '';
      if (urlCandidate && !isSafeNextAssetUrl(urlCandidate)) {
        errors.push(`styles[${idx}] contains an unsafe or unsupported asset URL`);
      }
    });
  }
  if (typeof obj.attribution !== 'string' || obj.attribution.trim().length === 0) {
    errors.push('Missing required string "attribution"');
  }
  if (
    obj.coordWidth !== undefined &&
    (typeof obj.coordWidth !== 'number' || !Number.isFinite(obj.coordWidth) || obj.coordWidth < 100)
  ) {
    errors.push('Invalid "coordWidth": expected finite number >= 100');
  }
  if (
    obj.coordHeight !== undefined &&
    (typeof obj.coordHeight !== 'number' || !Number.isFinite(obj.coordHeight) || obj.coordHeight < 100)
  ) {
    errors.push('Invalid "coordHeight": expected finite number >= 100');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: raw as UnifiedNextGameConfig,
  };
}

export function validateNextMarkersGeoJson(
  raw: unknown,
): SchemaValidationResult<UnifiedNextMarkersGeoJson> {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['GeoJSON payload is not an object'] };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type !== 'FeatureCollection') {
    errors.push('GeoJSON "type" must be "FeatureCollection"');
  }
  if (!Array.isArray(obj.features)) {
    errors.push('GeoJSON "features" must be an array');
  } else {
    const seenFeatureIds = new Set<string>();
    obj.features.forEach((feat, idx) => {
      if (!feat || typeof feat !== 'object') {
        errors.push(`features[${idx}] is not an object`);
        return;
      }
      const f = feat as Record<string, unknown>;
      if (f.type !== 'Feature') {
        errors.push(`features[${idx}].type must be "Feature"`);
      }
      const geom = f.geometry as Record<string, unknown> | undefined;
      if (
        !geom ||
        geom.type !== 'Point' ||
        !Array.isArray(geom.coordinates) ||
        geom.coordinates.length < 2 ||
        typeof geom.coordinates[0] !== 'number' ||
        !Number.isFinite(geom.coordinates[0]) ||
        typeof geom.coordinates[1] !== 'number' ||
        !Number.isFinite(geom.coordinates[1])
      ) {
        errors.push(`features[${idx}].geometry must be Point with numeric [x, y]`);
      }
      const props = f.properties as Record<string, unknown> | undefined;
      if (!props || typeof props !== 'object') {
        errors.push(`features[${idx}].properties is missing`);
        return;
      }
      const requiredStrings = [
        'id',
        'title_ar',
        'title_en',
        'category',
        'district',
        'description_ar',
        'access_ar',
      ];
      for (const field of requiredStrings) {
        if (typeof props[field] !== 'string') {
          errors.push(`features[${idx}].properties.${field} must be a string`);
        }
      }
      const featId = typeof props.id === 'string' ? props.id.trim() : '';
      if (!featId) {
        errors.push(`features[${idx}].properties.id cannot be empty`);
      } else if (seenFeatureIds.has(featId)) {
        errors.push(`Duplicate marker id "${featId}" at features[${idx}]`);
      } else {
        seenFeatureIds.add(featId);
      }
      if (
        !Array.isArray(props.coordinates) ||
        props.coordinates.length < 2 ||
        typeof props.coordinates[0] !== 'number' ||
        !Number.isFinite(props.coordinates[0]) ||
        typeof props.coordinates[1] !== 'number' ||
        !Number.isFinite(props.coordinates[1])
      ) {
        errors.push(`features[${idx}].properties.coordinates must be numeric [x, y]`);
      }
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: raw as UnifiedNextMarkersGeoJson,
  };
}

export function countMissingNextArabicFields(
  geojson: UnifiedNextMarkersGeoJson,
): { missingCount: number; nonArabicTitleCount: number } {
  let missingCount = 0;
  let nonArabicTitleCount = 0;
  for (const feat of geojson.features || []) {
    const p = feat.properties;
    const tAr = (p.title_ar || '').trim();
    const dAr = (p.description_ar || '').trim();
    const aAr = (p.access_ar || '').trim();
    if (!tAr || !dAr || !aAr) {
      missingCount += 1;
    }
    if (!tAr || !ARABIC_CHAR_REGEX.test(tAr)) {
      nonArabicTitleCount += 1;
    }
  }
  return { missingCount, nonArabicTitleCount };
}

export function loadNextProfileOverrides(): NextProfileOverridesStore {
  try {
    const raw = getSafeStorage()?.getItem(NEXT_PROFILE_OVERRIDES_KEY);
    if (!raw) {
      return { configsByGame: {}, markersByGame: {}, updatedAtMs: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<NextProfileOverridesStore>;
    return {
      configsByGame:
        parsed.configsByGame && typeof parsed.configsByGame === 'object'
          ? parsed.configsByGame
          : {},
      markersByGame:
        parsed.markersByGame && typeof parsed.markersByGame === 'object'
          ? parsed.markersByGame
          : {},
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
    };
  } catch {
    return { configsByGame: {}, markersByGame: {}, updatedAtMs: 0 };
  }
}

let nextSearchCache: { key: string; entries: GlobalSearchEntry[] } | null = null;

export function invalidateNextSearchCache(): void {
  nextSearchCache = null;
}

export function saveNextProfileOverrides(
  nextStore: NextProfileOverridesStore,
): NextProfileOverridesStore {
  const sanitized: NextProfileOverridesStore = {
    configsByGame: nextStore.configsByGame || {},
    markersByGame: nextStore.markersByGame || {},
    updatedAtMs: Date.now(),
  };
  try {
    getSafeStorage()?.setItem(NEXT_PROFILE_OVERRIDES_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
  invalidateNextSearchCache();
  emitProfileChange(getActiveDataProfile());
  return sanitized;
}

export function loadProfileFallbackEvents(): ProfileFallbackEvent[] {
  try {
    const raw = getSafeStorage()?.getItem(DATA_PROFILE_FALLBACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function recordProfileFallback(
  entry: Omit<ProfileFallbackEvent, 'id' | 'timestampMs' | 'fallbackTarget'>,
): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    const current = loadProfileFallbackEvents();
    const record: ProfileFallbackEvent = {
      id: `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestampMs: Date.now(),
      fallbackTarget: 'stable',
      ...entry,
    };
    storage.setItem(
      DATA_PROFILE_FALLBACKS_KEY,
      JSON.stringify([record, ...current].slice(0, 30)),
    );
  } catch {
    // silent
  }
}

export function clearProfileFallbackEvents(): void {
  try {
    getSafeStorage()?.removeItem(DATA_PROFILE_FALLBACKS_KEY);
  } catch {
    // ignore
  }
}

export function convertNextFeatureToCommunityMarker(
  feature: UnifiedNextMarkerFeature,
  gameId: string,
  fallbackMapId: string,
): CommunityMarkerRecord {
  const props = feature.properties;
  const x = Number(props.coordinates?.[0] ?? feature.geometry.coordinates[0] ?? 0);
  const z = Number(props.coordinates?.[1] ?? feature.geometry.coordinates[1] ?? 0);
  const rawCat = String(props.category || 'secret').toLowerCase();
  const category: CommunityMarkerCategory = ALLOWED_CATEGORIES.has(rawCat)
    ? (rawCat as CommunityMarkerCategory)
    : 'secret';

  return {
    id: props.id,
    gameId,
    mapId: props.mapId || fallbackMapId,
    title: props.title_en || props.title_ar,
    localizedTitle: {
      en: props.title_en || props.title_ar,
      ar: props.title_ar || props.title_en,
    },
    description: props.description_ar || props.title_ar,
    localizedDescription: {
      ar: props.description_ar || props.title_ar,
      en: props.title_en || props.description_ar,
    },
    accessGuide: props.access_ar || '',
    category,
    x: Number.isFinite(x) ? x : 0,
    z: Number.isFinite(z) ? z : 0,
    pinned: Boolean(props.verified),
    authorUid: 'next_unified_schema',
    authorName: props.district || 'Verified Atlas',
    confirmCount: 5,
    rejectCount: 0,
    createdAtMs: 1765000000000,
    updatedAtMs: 1765000000000,
    sourceScope: 'static',
  };
}

/**
 * Loads `next` unified config for a game. Returns `{ ok: true, config }` if valid,
 * or `{ ok: false, fallbackToStable: true }` silently after logging the fallback diagnostic.
 */
export async function loadUnifiedNextConfigSafely(
  gameId: string,
  signal?: AbortSignal,
): Promise<
  | { ok: true; config: UnifiedNextGameConfig }
  | { ok: false; fallbackToStable: true; reason: string }
> {
  const canonId = canonicalizeGameId(gameId);
  const overrides = loadNextProfileOverrides();
  const overrideCfg = overrides.configsByGame[canonId];
  if (overrideCfg) {
    const check = validateNextGameConfig(overrideCfg);
    if (check.valid && check.data) {
      return { ok: true, config: check.data };
    }
    recordProfileFallback({
      gameId: canonId,
      resource: 'config',
      reason: `Local override invalid: ${check.errors[0] || 'schema error'}`,
    });
  }

  if (typeof fetch !== 'function') {
    return { ok: false, fallbackToStable: true, reason: 'fetch unavailable' };
  }

  try {
    const res = await fetch(resolveUrl(`./data/next/${canonId}/config.json`), {
      cache: 'no-cache',
      signal,
    });
    if (!res.ok) {
      const reason = `HTTP ${res.status} fetching next/${canonId}/config.json`;
      recordProfileFallback({ gameId: canonId, resource: 'config', reason });
      return { ok: false, fallbackToStable: true, reason };
    }
    const raw = await res.json();
    const check = validateNextGameConfig(raw);
    if (!check.valid || !check.data) {
      const reason = `Schema error in next/${canonId}/config.json: ${check.errors[0] || 'invalid'}`;
      recordProfileFallback({ gameId: canonId, resource: 'config', reason });
      return { ok: false, fallbackToStable: true, reason };
    }
    return { ok: true, config: check.data };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    recordProfileFallback({ gameId: canonId, resource: 'config', reason });
    return { ok: false, fallbackToStable: true, reason };
  }
}

/**
 * Loads `next` unified GeoJSON markers for a game. On any network, parse, or schema error,
 * records a silent diagnostic and instructs the caller to fall back cleanly to `stable`.
 */
export async function loadUnifiedNextMarkersSafely(
  gameId: string,
  mapId: string,
  signal?: AbortSignal,
): Promise<
  | { ok: true; markers: CommunityMarkerRecord[]; geojson: UnifiedNextMarkersGeoJson }
  | { ok: false; fallbackToStable: true; reason: string }
> {
  const canonId = canonicalizeGameId(gameId);
  const overrides = loadNextProfileOverrides();
  const overrideGeo = overrides.markersByGame[canonId];
  if (overrideGeo) {
    const check = validateNextMarkersGeoJson(overrideGeo);
    if (check.valid && check.data) {
      return {
        ok: true,
        geojson: check.data,
        markers: check.data.features
          .filter((f) => !f.properties.mapId || f.properties.mapId === mapId)
          .map((f) => convertNextFeatureToCommunityMarker(f, canonId, mapId)),
      };
    }
    recordProfileFallback({
      gameId: canonId,
      resource: 'markers',
      reason: `Local override markers invalid: ${check.errors[0] || 'schema error'}`,
    });
  }

  if (typeof fetch !== 'function') {
    return { ok: false, fallbackToStable: true, reason: 'fetch unavailable' };
  }

  try {
    const res = await fetch(resolveUrl(`./data/next/${canonId}/markers.geojson`), {
      cache: 'no-cache',
      signal,
    });
    if (!res.ok) {
      const reason = `HTTP ${res.status} fetching next/${canonId}/markers.geojson`;
      recordProfileFallback({ gameId: canonId, resource: 'markers', reason });
      return { ok: false, fallbackToStable: true, reason };
    }
    const raw = await res.json();
    const check = validateNextMarkersGeoJson(raw);
    if (!check.valid || !check.data) {
      const reason = `Schema error in next/${canonId}/markers.geojson: ${check.errors[0] || 'invalid'}`;
      recordProfileFallback({ gameId: canonId, resource: 'markers', reason });
      return { ok: false, fallbackToStable: true, reason };
    }
    return {
      ok: true,
      geojson: check.data,
      markers: check.data.features
        .filter((f) => !f.properties.mapId || f.properties.mapId === mapId)
        .map((f) => convertNextFeatureToCommunityMarker(f, canonId, mapId)),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    recordProfileFallback({ gameId: canonId, resource: 'markers', reason });
    return { ok: false, fallbackToStable: true, reason };
  }
}

export async function runNextTemplatesAudit(
  gamesList: GameDefinition[] = GAMES_REGISTRY,
): Promise<NextGameTemplateAuditEntry[]> {
  const overrides = loadNextProfileOverrides();
  const seenIds = new Set<string>();
  const auditTargets: Array<{ id: string; nameAr: string; nameEn: string; isCustomOverride: boolean }> = [];

  for (const g of gamesList) {
    seenIds.add(g.id);
    auditTargets.push({
      id: g.id,
      nameAr: g.nameAr || g.name,
      nameEn: g.name,
      isCustomOverride: Boolean(overrides.configsByGame[g.id]),
    });
  }

  for (const [id, cfg] of Object.entries(overrides.configsByGame)) {
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    auditTargets.push({
      id,
      nameAr: cfg.name_ar || cfg.name_en || id,
      nameEn: cfg.name_en || id,
      isCustomOverride: true,
    });
  }

  const results: NextGameTemplateAuditEntry[] = [];
  for (const target of auditTargets) {
    const errors: string[] = [];
    let configOk = false;
    let markersOk = false;
    let markersCount = 0;
    let verifiedSourcesCount = 0;
    let hasDemElevation = false;
    let missingArabicCount = 0;

    const overrideCfg = overrides.configsByGame[target.id];
    if (overrideCfg) {
      const check = validateNextGameConfig(overrideCfg);
      if (check.valid && check.data) {
        configOk = true;
        hasDemElevation = Boolean(check.data.hasDemElevation);
        verifiedSourcesCount = (check.data.verifiedSources || []).filter((s) =>
          String(s.status || '').startsWith('verified'),
        ).length;
      } else {
        errors.push(...check.errors.slice(0, 2));
      }
    } else {
      try {
        const cfgRes = await fetch(resolveUrl(`./data/next/${target.id}/config.json`), {
          cache: 'no-cache',
        });
        if (!cfgRes.ok) {
          errors.push(`config.json HTTP ${cfgRes.status}`);
        } else {
          const cfgJson = await cfgRes.json();
          const check = validateNextGameConfig(cfgJson);
          if (check.valid && check.data) {
            configOk = true;
            hasDemElevation = Boolean(check.data.hasDemElevation);
            verifiedSourcesCount = (check.data.verifiedSources || []).filter((s) =>
              String(s.status || '').startsWith('verified'),
            ).length;
          } else {
            errors.push(...check.errors.slice(0, 2));
          }
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }

    const overrideGeo = overrides.markersByGame[target.id];
    if (overrideGeo) {
      const check = validateNextMarkersGeoJson(overrideGeo);
      if (check.valid && check.data) {
        markersOk = true;
        markersCount = check.data.features.length;
        const arStats = countMissingNextArabicFields(check.data);
        missingArabicCount = arStats.missingCount + arStats.nonArabicTitleCount;
      } else {
        errors.push(...check.errors.slice(0, 2));
      }
    } else {
      try {
        const mkRes = await fetch(resolveUrl(`./data/next/${target.id}/markers.geojson`), {
          cache: 'no-cache',
        });
        if (!mkRes.ok) {
          errors.push(`markers.geojson HTTP ${mkRes.status}`);
        } else {
          const mkJson = await mkRes.json();
          const check = validateNextMarkersGeoJson(mkJson);
          if (check.valid && check.data) {
            markersOk = true;
            markersCount = check.data.features.length;
            const arStats = countMissingNextArabicFields(check.data);
            missingArabicCount = arStats.missingCount + arStats.nonArabicTitleCount;
          } else {
            errors.push(...check.errors.slice(0, 2));
          }
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }

    results.push({
      gameId: target.id,
      nameAr: target.nameAr,
      nameEn: target.nameEn,
      configOk,
      markersOk,
      markersCount,
      verifiedSourcesCount,
      hasDemElevation,
      missingArabicCount,
      isCustomOverride: target.isCustomOverride,
      errors,
    });
  }
  return results;
}

export interface UnifiedTemplateValidationSummary {
  valid: boolean;
  errors: string[];
  warnings: string[];
  config?: UnifiedNextGameConfig;
  markers?: UnifiedNextMarkersGeoJson;
  isDuplicateGameId: boolean;
  missingArabicCount: number;
}

export function validateUnifiedTemplateBundle(params: {
  configRaw: unknown;
  markersRaw: unknown;
  existingGameIds?: string[];
}): UnifiedTemplateValidationSummary {
  const errors: string[] = [];
  const warnings: string[] = [];

  const cfgRes = validateNextGameConfig(params.configRaw);
  if (!cfgRes.valid || !cfgRes.data) {
    errors.push(...cfgRes.errors.map((e) => `config.json: ${e}`));
  }

  const mkRes = validateNextMarkersGeoJson(params.markersRaw);
  if (!mkRes.valid || !mkRes.data) {
    errors.push(...mkRes.errors.map((e) => `markers.geojson: ${e}`));
  }

  let isDuplicateGameId = false;
  let missingArabicCount = 0;

  if (cfgRes.valid && cfgRes.data) {
    const canonId = canonicalizeGameId(cfgRes.data.id);
    if (canonId === 'arma_reforger' || cfgRes.data.mode === 'tactical_fcs') {
      errors.push('arma_reforger محجوزة ومعزولة بالكامل ولا يمكن استبدالها عبر القالب الموحد.');
    }
    if (params.existingGameIds?.some((id) => canonicalizeGameId(id) === canonId)) {
      isDuplicateGameId = true;
      warnings.push(`معرّف اللعبة "${canonId}" موجود مسبقاً — سيتم تحديث بياناتها داخل مسار next فقط دون لمس stable.`);
    }
  }

  if (mkRes.valid && mkRes.data) {
    if (mkRes.data.features.length === 0) {
      warnings.push('ملف markers.geojson لا يحتوي أي نقاط بعد (0 Features).');
    }
    const arAudit = countMissingNextArabicFields(mkRes.data);
    missingArabicCount = arAudit.missingCount + arAudit.nonArabicTitleCount;
    if (missingArabicCount > 0) {
      warnings.push(
        `يوجد ${missingArabicCount} سجل يفتقد عنواناً أو وصفاً عربياً كاملاً داخل markers.geojson.`,
      );
    }
  }

  return {
    valid: errors.length === 0 && Boolean(cfgRes.data) && Boolean(mkRes.data),
    errors,
    warnings,
    ...(cfgRes.data ? { config: cfgRes.data } : {}),
    ...(mkRes.data ? { markers: mkRes.data } : {}),
    isDuplicateGameId,
    missingArabicCount,
  };
}

export function saveCustomUnifiedNextGame(params: {
  config: UnifiedNextGameConfig;
  markers: UnifiedNextMarkersGeoJson;
}): {
  config: UnifiedNextGameConfig;
  markers: UnifiedNextMarkersGeoJson;
} {
  const canonId = canonicalizeGameId(params.config.id);
  if (canonId === 'arma_reforger' || params.config.mode === 'tactical_fcs') {
    throw new Error('Arma Reforger is strictly isolated and cannot be modified.');
  }

  const normalizedConfig: UnifiedNextGameConfig = {
    ...params.config,
    schemaVersion: params.config.schemaVersion || 1,
    profile: 'next',
    id: canonId,
    mode: 'community_explore',
    defaultMapId: params.config.defaultMapId?.trim() || 'world',
    coordWidth: Math.max(100, Number(params.config.coordWidth) || 8000),
    coordHeight: Math.max(100, Number(params.config.coordHeight) || 6000),
  };

  const normalizedMarkers: UnifiedNextMarkersGeoJson = {
    type: 'FeatureCollection',
    gameId: canonId,
    profile: 'next',
    generatedAtIso: params.markers.generatedAtIso || new Date().toISOString(),
    features: params.markers.features.map((f) => ({
      ...f,
      properties: {
        ...f.properties,
        mapId: f.properties.mapId || normalizedConfig.defaultMapId,
      },
    })),
  };

  const current = loadNextProfileOverrides();
  saveNextProfileOverrides({
    configsByGame: {
      ...current.configsByGame,
      [canonId]: normalizedConfig,
    },
    markersByGame: {
      ...current.markersByGame,
      [canonId]: normalizedMarkers,
    },
    updatedAtMs: Date.now(),
  });

  return { config: normalizedConfig, markers: normalizedMarkers };
}

export function deleteCustomUnifiedNextGame(gameId: string): void {
  const canonId = canonicalizeGameId(gameId);
  if (canonId === 'arma_reforger') return;
  const current = loadNextProfileOverrides();
  const nextConfigs = { ...current.configsByGame };
  const nextMarkers = { ...current.markersByGame };
  delete nextConfigs[canonId];
  delete nextMarkers[canonId];
  saveNextProfileOverrides({
    configsByGame: nextConfigs,
    markersByGame: nextMarkers,
    updatedAtMs: Date.now(),
  });
}

export function listCustomUnifiedNextGames(): UnifiedNextGameConfig[] {
  const store = loadNextProfileOverrides();
  return Object.values(store.configsByGame).filter(
    (cfg) => cfg && cfg.id && cfg.id !== 'arma_reforger',
  );
}

export function convertNextConfigToGameDefinition(
  cfg: UnifiedNextGameConfig,
): GameDefinition {
  const canonId = canonicalizeGameId(cfg.id);
  const mapId = (cfg.defaultMapId || 'world').trim() || 'world';
  const coordWidth = Math.max(100, Number(cfg.coordWidth) || 8000);
  const coordHeight = Math.max(100, Number(cfg.coordHeight) || 6000);

  const validImageStyles = (cfg.styles || [])
    .map((st, idx) => {
      const obj = st as Record<string, unknown>;
      const rawUrl = String(obj.imageUrl || obj.styleUrl || '').trim();
      const label = String(obj.label_ar || obj.label_en || `Style ${idx + 1}`).trim();
      return { rawUrl, label };
    })
    .filter((item) => item.rawUrl && isSafeNextAssetUrl(item.rawUrl));

  const primaryUrl = validImageStyles[0]?.rawUrl || './assets/maps/rdr2_world.svg';
  const backupSources = validImageStyles.slice(1).map((item) => ({
    sourceType: 'image_url' as const,
    sourceUrl: item.rawUrl,
    label: item.label,
  }));

  const mapConfig: ExploreMapConfig = {
    gameId: canonId,
    mapId,
    name: cfg.name_en,
    nameAr: cfg.name_ar,
    dataFile: cfg.markersFile || `./data/next/${canonId}/markers.geojson`,
    sourceType: 'image_url',
    imageUrl: primaryUrl,
    sourceUrl: primaryUrl,
    primaryMapUrl: primaryUrl,
    ...(backupSources.length > 0 ? { backupSources } : {}),
    coordWidth,
    coordHeight,
    minZoom: cfg.zoom.min,
    maxZoom: cfg.zoom.max,
    attribution: cfg.attribution,
    attributionAr: cfg.attribution,
    description: cfg.description_en || `${cfg.name_en} interactive unified MapLibre atlas`,
    descriptionAr:
      cfg.description_ar || `أطلس ${cfg.name_ar} التفاعلي على المحرك الموحد (next)`,
    isCustom: true,
    updatedAtMs: Date.now(),
  };

  return {
    id: canonId,
    name: cfg.name_en,
    nameAr: cfg.name_ar,
    shortName: cfg.name_en.slice(0, 20),
    badgeText: 'next Unified',
    description: cfg.description_en || `${cfg.name_en} added via Unified Template in next profile.`,
    descriptionAr:
      cfg.description_ar || `لعبة مضافة عبر القالب الموحد داخل مسار next التجريبي.`,
    accentColor: cfg.accentColor || '#38bdf8',
    genre: cfg.genre || 'open_world',
    sortOrder: 85,
    isBuiltIn: false,
    mode: 'community_explore',
    storageNamespace: `game_${canonId}`,
    maps: [mapConfig],
  };
}

export function buildSampleUnifiedTemplateBundle(opts?: {
  id?: string;
  nameAr?: string;
  nameEn?: string;
}): {
  config: UnifiedNextGameConfig;
  markers: UnifiedNextMarkersGeoJson;
} {
  const rawId = (opts?.id || 'custom_horizon_atlas').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
  const id = rawId && rawId !== 'arma_reforger' ? rawId : 'custom_horizon_atlas';
  const nameAr = opts?.nameAr?.trim() || 'عالم الاستكشاف التجريبي';
  const nameEn = opts?.nameEn?.trim() || 'Custom Frontier Atlas';

  const config: UnifiedNextGameConfig = {
    schemaVersion: 1,
    profile: 'next',
    id,
    name_ar: nameAr,
    name_en: nameEn,
    mode: 'community_explore',
    defaultMapId: 'world',
    center: [4000, 3000],
    zoom: { min: -3, default: 0, max: 3 },
    coordWidth: 8000,
    coordHeight: 6000,
    styles: [
      {
        id: 'primary',
        label_ar: 'الخريطة الأساسية',
        label_en: 'Primary Map',
        imageUrl: './assets/maps/rdr2_world_atlas.svg',
      },
      {
        id: 'mirror_night',
        label_ar: 'الخريطة الليلية',
        label_en: 'Night Layer',
        imageUrl: './assets/maps/rdr2_world_night.svg',
      },
    ],
    attribution: 'Atlas Games Explorer · Unified Template',
    sourceType: 'image_url',
    hasDemElevation: false,
    verifiedSources: [],
  };

  const markers: UnifiedNextMarkersGeoJson = {
    type: 'FeatureCollection',
    gameId: id,
    profile: 'next',
    generatedAtIso: new Date().toISOString(),
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [4000, 3000] },
        properties: {
          id: `${id}_central_vault`,
          title_ar: 'خزنة المعبد المركزي السرية',
          title_en: 'Central Sanctuary Secret Vault',
          category: 'secret',
          district: 'المنطقة الوسطى',
          description_ar: 'نقطة استكشافية مركزية تضم سلاحاً ومقتنيات نادرة في منتصف الخريطة.',
          access_ar: 'توجه إلى الإحداثيات (4000, 3000) وافحص المدخل الشرقي للبرج.',
          coordinates: [4000, 3000],
          mapId: 'world',
          verified: true,
        },
      },
    ],
  };

  return { config, markers };
}

export async function fetchExternalUnifiedTemplateJson(
  urlRaw: string,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const clean = urlRaw.trim();
  if (!clean) return { ok: false, error: 'الرابط فارغ.' };
  if (/^https?:\/\/(?:www\.)?google\.[^/]+\/url/i.test(clean)) {
    return { ok: false, error: 'يُمنع استخدام روابط تحويل Google؛ استخدم رابط JSON مباشر.' };
  }
  if (!isSafeNextAssetUrl(clean)) {
    return { ok: false, error: 'صيغة الرابط غير آمنة أو غير مدعومة.' };
  }
  if (typeof fetch !== 'function') {
    return { ok: false, error: 'واجهة fetch غير متاحة في هذه البيئة.' };
  }
  try {
    const res = await fetch(resolveUrl(clean), { cache: 'no-cache' });
    if (!res.ok) {
      return { ok: false, error: `فشل جلب الرابط بالحالة HTTP ${res.status}.` };
    }
    const parsed = await res.json();
    return { ok: true, data: parsed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تحليل استجابة JSON من الرابط الخارجي.',
    };
  }
}

/**
 * Loads all `next` profile GeoJSON markers (static files + local custom overrides)
 * across non-Arma exploration games to power Quick Search (⌘K) in active-profile mode.
 */
export async function loadNextProfileSearchEntries(
  games: GameDefinition[],
  lang: PlatformLocale,
): Promise<GlobalSearchEntry[]> {
  const overrides = loadNextProfileOverrides();
  const cacheKey = `${lang}|${overrides.updatedAtMs}|${games.map((g) => g.id).join(',')}`;
  if (nextSearchCache && nextSearchCache.key === cacheKey) {
    return nextSearchCache.entries;
  }

  const exploreGames = games.filter((g) => g.mode !== 'tactical_fcs' && g.id !== 'arma_reforger');
  const results: GlobalSearchEntry[] = [];

  await Promise.all(
    exploreGames.map(async (g) => {
      const canonId = canonicalizeGameId(g.id);
      const fallbackMapId = g.maps?.[0]?.mapId || 'world';
      const accent = g.accentColor || '#fbbf24';
      let geojson: UnifiedNextMarkersGeoJson | null = null;

      const overrideGeo = overrides.markersByGame[canonId];
      if (overrideGeo) {
        const check = validateNextMarkersGeoJson(overrideGeo);
        if (check.valid && check.data) geojson = check.data;
      }

      if (!geojson && typeof fetch === 'function') {
        try {
          const res = await fetch(resolveUrl(`./data/next/${canonId}/markers.geojson`), {
            cache: 'no-cache',
          });
          if (res.ok) {
            const raw = await res.json();
            const check = validateNextMarkersGeoJson(raw);
            if (check.valid && check.data) {
              geojson = check.data;
            }
          }
        } catch {
          // silent fallback to curated entries already in buildGlobalSearchCatalog
        }
      }

      if (!geojson) return;

      for (const feat of geojson.features) {
        const p = feat.properties;
        const x = Number(p.coordinates?.[0] ?? feat.geometry.coordinates[0] ?? 0);
        const z = Number(p.coordinates?.[1] ?? feat.geometry.coordinates[1] ?? 0);
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        const rawCat = String(p.category || 'secret').toLowerCase();
        const cat: CommunityMarkerCategory = ALLOWED_CATEGORIES.has(rawCat)
          ? (rawCat as CommunityMarkerCategory)
          : 'secret';
        const title = lang === 'ar' ? p.title_ar || p.title_en : p.title_en || p.title_ar;
        const catColor = CATEGORY_META_BY_ID[cat]?.color || accent;
        const catLabel = getCategoryLabel(cat, lang);
        const kw = [
          p.title_ar,
          p.title_en,
          p.description_ar,
          p.access_ar,
          p.district,
          g.name,
          g.nameAr,
          g.shortName,
          catLabel,
          cat,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        results.push({
          id: p.id,
          gameId: g.id,
          gameName: g.name,
          gameNameAr: g.nameAr,
          mapId: p.mapId || fallbackMapId,
          title,
          subtitle: `${lang === 'ar' ? g.nameAr : g.name} · ${p.district || catLabel}`,
          x,
          z,
          kind: 'community_marker',
          category: cat,
          accentColor: catColor,
          targetTab: 'maps',
          searchKeywords: kw,
        });
      }
    }),
  );

  nextSearchCache = { key: cacheKey, entries: results };
  return results;
}

function collectLocalCommunityMarkerEntries(storage: Storage | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!storage) return out;
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key) continue;
    if (key.startsWith(ARMA_STORAGE_PREFIX)) continue;
    if (
      (key.startsWith('game_') && key.includes('_map_')) ||
      key === 'multigame_local_custom_games_v1' ||
      key === 'multigame_local_custom_maps_v1'
    ) {
      const rawVal = storage.getItem(key);
      if (rawVal === null) continue;
      try {
        out[key] = JSON.parse(rawVal);
      } catch {
        out[key] = rawVal;
      }
    }
  }
  return out;
}

export function exportOwnerIsolationBackupJson(params?: {
  adsConfig?: AdsConfig | null;
  adSlots?: AdSlotItem[];
}): OwnerIsolationBackupBundle {
  const storage = getSafeStorage();
  let adsConfig = params?.adsConfig ?? null;
  let adSlots = params?.adSlots;
  if (!adsConfig && storage) {
    try {
      const rawAds = storage.getItem('multigame_ads_config_v1');
      if (rawAds) adsConfig = JSON.parse(rawAds) as AdsConfig;
    } catch {
      adsConfig = null;
    }
  }
  if (!adSlots && storage) {
    try {
      const rawSlots = storage.getItem('multigame_ads_slots_v1');
      if (rawSlots) adSlots = JSON.parse(rawSlots) as AdSlotItem[];
    } catch {
      adSlots = [];
    }
  }

  return {
    schemaVersion: 1,
    appName: 'AtlasInteractiveMaps',
    exportedAtIso: new Date().toISOString(),
    activeProfile: getActiveDataProfile(),
    platformSettings: {
      globalAppConfig: loadLocalGlobalAppConfig(),
      guardrails: loadPlatformGuardrails(),
      ...(adsConfig ? { adsConfig } : {}),
      ...(Array.isArray(adSlots) ? { adSlots } : {}),
    },
    nextData: loadNextProfileOverrides(),
    localCommunityMarkers: collectLocalCommunityMarkerEntries(storage),
  };
}

export function importOwnerIsolationBackupJson(rawText: string): {
  ok: boolean;
  error?: string;
  activeProfile?: DataProfileId;
  restoredCommunityKeys?: number;
  restoredNextGames?: number;
} {
  let parsed: Partial<OwnerIsolationBackupBundle>;
  try {
    parsed = JSON.parse(rawText) as Partial<OwnerIsolationBackupBundle>;
  } catch {
    return { ok: false, error: 'ملف JSON غير صالح أو تالف.' };
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.schemaVersion !== 1 ||
    (parsed.activeProfile !== 'stable' && parsed.activeProfile !== 'next')
  ) {
    return {
      ok: false,
      error: 'بنية النسخة الاحتياطية غير مطابقة (مطلوب schemaVersion: 1 و activeProfile).',
    };
  }

  // Validate next overrides before persisting
  const nextData = parsed.nextData || { configsByGame: {}, markersByGame: {}, updatedAtMs: 0 };
  const validConfigs: Record<string, UnifiedNextGameConfig> = {};
  const validMarkers: Record<string, UnifiedNextMarkersGeoJson> = {};

  for (const [gameId, cfg] of Object.entries(nextData.configsByGame || {})) {
    const check = validateNextGameConfig(cfg);
    if (!check.valid || !check.data) {
      return {
        ok: false,
        error: `فشل التحقق من إعدادات next للعبة ${gameId}: ${check.errors[0] || 'خطأ بنية'}`,
      };
    }
    validConfigs[gameId] = check.data;
  }

  for (const [gameId, fc] of Object.entries(nextData.markersByGame || {})) {
    const check = validateNextMarkersGeoJson(fc);
    if (!check.valid || !check.data) {
      return {
        ok: false,
        error: `فشل التحقق من علامات next للعبة ${gameId}: ${check.errors[0] || 'خطأ GeoJSON'}`,
      };
    }
    validMarkers[gameId] = check.data;
  }

  const storage = getSafeStorage();

  // 1. Restore platform settings
  if (parsed.platformSettings?.globalAppConfig) {
    saveLocalGlobalAppConfig(parsed.platformSettings.globalAppConfig);
  }
  if (parsed.platformSettings?.guardrails) {
    savePlatformGuardrails(normalizeGuardrails(parsed.platformSettings.guardrails));
  }
  if (storage && parsed.platformSettings?.adsConfig) {
    storage.setItem(
      'multigame_ads_config_v1',
      JSON.stringify(parsed.platformSettings.adsConfig),
    );
  }
  if (storage && Array.isArray(parsed.platformSettings?.adSlots)) {
    storage.setItem(
      'multigame_ads_slots_v1',
      JSON.stringify(parsed.platformSettings.adSlots),
    );
  }

  // 2. Restore next overrides
  saveNextProfileOverrides({
    configsByGame: validConfigs,
    markersByGame: validMarkers,
    updatedAtMs: Date.now(),
  });

  // 3. Restore local community markers cleanly (never touching arma_reforger_fcs_*)
  let restoredCommunityKeys = 0;
  if (storage && parsed.localCommunityMarkers && typeof parsed.localCommunityMarkers === 'object') {
    for (const [key, val] of Object.entries(parsed.localCommunityMarkers)) {
      if (key.startsWith(ARMA_STORAGE_PREFIX)) continue;
      if (
        (key.startsWith('game_') && key.includes('_map_')) ||
        key === 'multigame_local_custom_games_v1' ||
        key === 'multigame_local_custom_maps_v1'
      ) {
        storage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
        restoredCommunityKeys += 1;
      }
    }
  }

  // 4. Switch active profile last so subscribers re-read updated data
  const activeProfile = setActiveDataProfile(parsed.activeProfile);

  return {
    ok: true,
    activeProfile,
    restoredCommunityKeys,
    restoredNextGames: Object.keys(validConfigs).length + Object.keys(validMarkers).length,
  };
}

export const DataProfileManager = {
  getActiveProfile: getActiveDataProfile,
  setActiveProfile: setActiveDataProfile,
  resolveAssetCandidates: resolveProfileAssetCandidates,
  validateNextGameConfig,
  validateNextMarkersGeoJson,
  validateUnifiedTemplateBundle,
  saveCustomUnifiedNextGame,
  deleteCustomUnifiedNextGame,
  listCustomUnifiedNextGames,
  convertNextConfigToGameDefinition,
  loadUnifiedNextConfigSafely,
  loadUnifiedNextMarkersSafely,
  loadNextProfileSearchEntries,
  runNextTemplatesAudit,
  exportBackup: exportOwnerIsolationBackupJson,
  importBackup: importOwnerIsolationBackupJson,
  loadFallbacks: loadProfileFallbackEvents,
  clearFallbacks: clearProfileFallbackEvents,
};

export function useDataProfile(): {
  profile: DataProfileId;
  setProfile: (next: DataProfileId) => void;
  statusLabelAr: string;
  isStable: boolean;
  isNext: boolean;
} {
  const [profile, setProfileState] = useState<DataProfileId>(() => getActiveDataProfile());

  useEffect(() => {
    const sync = () => setProfileState(getActiveDataProfile());
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ profile?: DataProfileId }>).detail;
      if (detail?.profile === 'stable' || detail?.profile === 'next') {
        setProfileState(detail.profile);
      } else {
        sync();
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === ACTIVE_DATA_PROFILE_KEY) sync();
    };
    window.addEventListener(DATA_PROFILE_UPDATED_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DATA_PROFILE_UPDATED_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return {
    profile,
    setProfile: (next: DataProfileId) => setActiveDataProfile(next),
    statusLabelAr: getDataProfileLabelAr(profile),
    isStable: profile === 'stable',
    isNext: profile === 'next',
  };
}
