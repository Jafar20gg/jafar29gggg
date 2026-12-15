import { useEffect, useState } from 'react';
import type {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  GameDefinition,
  OwnerPlatformGuardrails,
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
import { GAMES_REGISTRY } from '../data/games';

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
  }
  if (typeof obj.attribution !== 'string' || obj.attribution.trim().length === 0) {
    errors.push('Missing required string "attribution"');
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
  const results: NextGameTemplateAuditEntry[] = [];
  for (const g of gamesList) {
    const errors: string[] = [];
    let configOk = false;
    let markersOk = false;
    let markersCount = 0;
    let verifiedSourcesCount = 0;
    let hasDemElevation = false;

    try {
      const cfgRes = await fetch(resolveUrl(`./data/next/${g.id}/config.json`), {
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

    try {
      const mkRes = await fetch(resolveUrl(`./data/next/${g.id}/markers.geojson`), {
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
        } else {
          errors.push(...check.errors.slice(0, 2));
        }
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }

    results.push({
      gameId: g.id,
      nameAr: g.nameAr || g.name,
      nameEn: g.name,
      configOk,
      markersOk,
      markersCount,
      verifiedSourcesCount,
      hasDemElevation,
      errors,
    });
  }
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
  loadUnifiedNextConfigSafely,
  loadUnifiedNextMarkersSafely,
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
