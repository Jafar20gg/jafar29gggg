import type {
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameDefinition,
  GameSecretGuide,
} from '../types';
import {
  hasMapProxyEndpoint,
} from './geminiAdminService';
import {
  getDefaultSameGameMapAsset,
  isBlockedExternalEmbedSite,
  isGoogleRedirectUrl,
  unwrapGoogleRedirectUrl,
  validateExternalMapUrl,
} from './mapImageService';
import {
  importLocalGameSecretsBatch,
  importVisitorMarkersBatch,
  isValidCommunityMarker,
  isValidGameSecretGuide,
  resolveRelativeAssetUrl,
} from './staticDataService';
import {
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';
import { supervisorInspectAndDispatch } from './supervisorAgent';
import { recordExternalAiActivity } from './aiWorkspaceService';
import {
  AutoSecretItem,
  MultiLangText,
  communityMarkerToAutoSecret,
  mapAutoSecretCategoryToCommunity,
  normalizeSecretCoord,
  secretGuideToAutoSecret,
} from './universalGameAutoSync';

export interface MapSourceConfig {
  id: string;
  name: string;
  type: 'image_overlay' | 'xyz_tiles';
  urlTemplate: string;
  minZoom?: number;
  maxZoom?: number;
  priority?: number;
}

export interface UnifiedGameMapPayload {
  gameId: string;
  mapId?: string;
  gameTitle: string;
  coordWidth?: number;
  coordHeight?: number;
  primaryMapUrl?: string;
  fallbackMapUrl?: string;
  sources: MapSourceConfig[];
  markers: AutoSecretItem[];
  lastAutoScanAt?: string;
}

const MAP_PAYLOAD_PREFIX = 'unified_game_map_v1_';
const GAME_IMPORTANCE_BOOSTS_KEY = 'atlas_game_importance_boosts_v1';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function loadLocalGameImportanceBoosts(): Record<string, number> {
  try {
    const raw = getSafeStorage()?.getItem(GAME_IMPORTANCE_BOOSTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (k && k !== 'arma_reforger' && typeof v === 'number' && Number.isFinite(v)) {
        clean[k] = Math.max(0, Math.min(200, v));
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function bumpGameImportanceScore(gameId: string, delta = 4): number {
  if (!gameId || gameId === 'arma_reforger') return 0;
  const boosts = loadLocalGameImportanceBoosts();
  const nextVal = Math.max(0, Math.min(200, (boosts[gameId] || 0) + Math.max(1, delta)));
  boosts[gameId] = nextVal;
  try {
    getSafeStorage()?.setItem(GAME_IMPORTANCE_BOOSTS_KEY, JSON.stringify(boosts));
  } catch {
    // ignore storage errors
  }
  return nextVal;
}

function isCleanSecretTitle(raw: string): boolean {
  const clean = raw.trim();
  if (clean.length < 2) return false;
  if (/https?:\/\/|<script|javascript:/i.test(clean)) return false;
  return true;
}

function normalizeTitleMatch(raw?: string): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function mergeMultiLangFields(
  base: MultiLangText,
  incoming?: MultiLangText,
): MultiLangText {
  if (!incoming) return base;
  const pick = (a?: string, b?: string) => {
    const ca = (a || '').trim();
    const cb = (b || '').trim();
    return cb.length > ca.length ? cb : ca || cb || undefined;
  };
  const ar = pick(base.ar, incoming.ar) || base.en || incoming.en || '';
  const en = pick(base.en, incoming.en) || ar;
  const es = pick(base.es, incoming.es);
  const fr = pick(base.fr, incoming.fr);
  const ru = pick(base.ru, incoming.ru);
  const tr = pick(base.tr, incoming.tr);
  return {
    ar,
    en,
    ...(es ? { es } : {}),
    ...(fr ? { fr } : {}),
    ...(ru ? { ru } : {}),
    ...(tr ? { tr } : {}),
  };
}

export function dedupeAutoSecretItems(items: AutoSecretItem[]): AutoSecretItem[] {
  const merged: AutoSecretItem[] = [];
  const seenIds = new Set<string>();
  let seq = 1;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (!Number.isFinite(Number(item.x)) || !Number.isFinite(Number(item.y))) continue;
    const rawTitle = (item.title?.en || item.title?.ar || '').trim();
    if (!isCleanSecretTitle(rawTitle)) continue;

    const itemTitleEn = normalizeTitleMatch(item.title?.en);
    const itemTitleAr = normalizeTitleMatch(item.title?.ar);

    const existingIdx = merged.findIndex((existing) => {
      const dist = Math.hypot(existing.x - item.x, existing.y - item.y);
      const exEn = normalizeTitleMatch(existing.title?.en);
      const exAr = normalizeTitleMatch(existing.title?.ar);
      const titleMatched =
        (itemTitleEn && exEn && itemTitleEn === exEn) ||
        (itemTitleAr && exAr && itemTitleAr === exAr) ||
        normalizeTitleMatch(rawTitle) === normalizeTitleMatch(existing.title?.en || existing.title?.ar);

      if (titleMatched && dist < 1.5) return true;
      if (titleMatched && Math.round(existing.x) === Math.round(item.x) && Math.round(existing.y) === Math.round(item.y)) {
        return true;
      }
      return dist < 0.75 && (!itemTitleEn || !exEn || itemTitleEn === exEn);
    });

    if (existingIdx >= 0) {
      const existing = merged[existingIdx];
      merged[existingIdx] = {
        ...existing,
        title: mergeMultiLangFields(existing.title, item.title),
        description: mergeMultiLangFields(existing.description, item.description),
        ...(existing.accessGuide || item.accessGuide
          ? {
              accessGuide: mergeMultiLangFields(
                existing.accessGuide || { ar: '', en: '' },
                item.accessGuide,
              ),
            }
          : {}),
      };
      continue;
    }

    let uniqueId =
      typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `sec-${seq++}`;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${item.id || 'sec'}-${seq++}`;
    }
    seenIds.add(uniqueId);
    merged.push(uniqueId === item.id ? item : { ...item, id: uniqueId });
  }

  return merged;
}

export function loadUnifiedGameMap(gameId: string): UnifiedGameMapPayload | null {
  if (!gameId || gameId === 'arma_reforger') return null;
  try {
    const raw = getSafeStorage()?.getItem(`${MAP_PAYLOAD_PREFIX}${gameId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UnifiedGameMapPayload;
    return {
      ...parsed,
      markers: Array.isArray(parsed.markers) ? dedupeAutoSecretItems(parsed.markers) : [],
    };
  } catch {
    return null;
  }
}

export function saveUnifiedGameMap(payload: UnifiedGameMapPayload): void {
  if (!payload.gameId || payload.gameId === 'arma_reforger') return;
  try {
    const cleanPayload: UnifiedGameMapPayload = {
      ...payload,
      markers: Array.isArray(payload.markers) ? dedupeAutoSecretItems(payload.markers) : [],
    };
    getSafeStorage()?.setItem(`${MAP_PAYLOAD_PREFIX}${payload.gameId}`, JSON.stringify(cleanPayload));
  } catch {
    // ignore storage errors
  }
}

async function runSecretsDiscoveryPrompt(
  prompt: string,
  gameTitle: string,
): Promise<{ result: string; accountUsed: string }> {
  return runChannelWithServerFallback('data_secrets', prompt, {
    jsonOutput: true,
    agentName: 'Maps & Secrets Scout',
    domainScope: 'data_secrets',
    systemInstruction: `Discover newly added secret locations, treasures, and hidden vehicles for ${gameTitle} and return strict JSON only.`,
    allowLegacyFallback: true,
    allowServerFallback: true,
  });
}

/**
 * Builds a UnifiedGameMapPayload from a GameDefinition, ExploreMapConfig, and current markers/secrets,
 * merging any previously auto-discovered markers stored in localStorage.
 */
export function buildUnifiedMapPayload(params: {
  game: GameDefinition;
  mapConfig?: ExploreMapConfig | null;
  markers?: CommunityMarkerRecord[];
  lang?: keyof MultiLangText;
}): UnifiedGameMapPayload {
  const { game, mapConfig, markers = [], lang = 'ar' } = params;
  const saved = loadUnifiedGameMap(game.id);

  const sources: MapSourceConfig[] = [];
  if (mapConfig) {
    const primaryType = mapConfig.sourceType === 'xyz_tiles' ? 'xyz_tiles' : 'image_overlay';
    const rawPrimary = (mapConfig.primaryMapUrl || mapConfig.sourceUrl || mapConfig.imageUrl || '').trim();
    const primaryValid =
      rawPrimary &&
      mapConfig.sourceType !== 'iframe_embed' &&
      !isGoogleRedirectUrl(rawPrimary) &&
      !isBlockedExternalEmbedSite(rawPrimary) &&
      validateExternalMapUrl(rawPrimary, primaryType === 'xyz_tiles').valid;
    if (primaryValid) {
      sources.push({
        id: `${mapConfig.mapId}-primary`,
        name: mapConfig.name || mapConfig.mapId,
        type: primaryType,
        urlTemplate: rawPrimary.startsWith('./') ? resolveRelativeAssetUrl(rawPrimary) : rawPrimary,
        minZoom: mapConfig.minZoom,
        maxZoom: mapConfig.maxZoom,
        priority: 1,
      });
    }
    const rawFallback = (mapConfig.fallbackMapUrl || '').trim();
    if (
      rawFallback &&
      !isGoogleRedirectUrl(rawFallback) &&
      !isBlockedExternalEmbedSite(rawFallback) &&
      validateExternalMapUrl(rawFallback, false).valid
    ) {
      sources.push({
        id: `${mapConfig.mapId}-fallback-url`,
        name: 'Cloud Fallback Map',
        type: 'image_overlay',
        urlTemplate: rawFallback.startsWith('./')
          ? resolveRelativeAssetUrl(rawFallback)
          : rawFallback,
        priority: 2,
      });
    }
    (mapConfig.backupSources || []).forEach((b, idx) => {
      if (b.sourceType === 'iframe_embed') return;
      const bUrl = (b.sourceUrl || '').trim();
      if (
        !bUrl ||
        isGoogleRedirectUrl(bUrl) ||
        isBlockedExternalEmbedSite(bUrl) ||
        !validateExternalMapUrl(bUrl, b.sourceType === 'xyz_tiles').valid
      ) {
        return;
      }
      sources.push({
        id: `${mapConfig.mapId}-backup-${idx}`,
        name: b.label || `Backup ${idx + 1}`,
        type: b.sourceType === 'xyz_tiles' ? 'xyz_tiles' : 'image_overlay',
        urlTemplate: bUrl.startsWith('./') ? resolveRelativeAssetUrl(bUrl) : bUrl,
        priority: idx + 3,
      });
    });
  }

  // Always include safe same-game fallback image at lowest priority
  const localGenreFallback = getDefaultSameGameMapAsset(
    game.id,
    mapConfig?.mapId,
    game.genre,
  );

  const resolvedFallbackUrl = mapConfig?.fallbackMapUrl
    ? mapConfig.fallbackMapUrl.startsWith('./')
      ? resolveRelativeAssetUrl(mapConfig.fallbackMapUrl)
      : mapConfig.fallbackMapUrl
    : resolveRelativeAssetUrl(localGenreFallback);

  sources.push({
    id: `${game.id}-local-fallback`,
    name: 'Local Tactical Map',
    type: 'image_overlay',
    urlTemplate: resolveRelativeAssetUrl(localGenreFallback),
    priority: 90,
  });

  const combinedRaw: AutoSecretItem[] = [
    ...markers.map((m) => communityMarkerToAutoSecret(m)),
    ...(game.secrets || []).map((s) => secretGuideToAutoSecret(s)),
    ...(saved?.markers || []),
  ];

  const resolvedPrimaryUrl =
    sources.find((s) => s.type === 'image_overlay' && s.priority === 1)?.urlTemplate ||
    sources[0]?.urlTemplate;

  return {
    gameId: game.id,
    mapId: mapConfig?.mapId || game.maps?.[0]?.mapId || 'main',
    gameTitle: lang === 'ar' ? game.nameAr || game.name : game.name || game.nameAr,
    coordWidth: mapConfig?.coordWidth || saved?.coordWidth || 1000,
    coordHeight: mapConfig?.coordHeight || saved?.coordHeight || 1000,
    ...(resolvedPrimaryUrl ? { primaryMapUrl: resolvedPrimaryUrl } : {}),
    fallbackMapUrl: resolvedFallbackUrl,
    sources,
    markers: dedupeAutoSecretItems(combinedRaw),
    ...(saved?.lastAutoScanAt ? { lastAutoScanAt: saved.lastAutoScanAt } : {}),
  };
}

export const CATALOG_UPDATED_EVENT = 'atlas:catalog-updated';

function emitCatalogUpdated() {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT));
    }
  } catch {
    // ignore
  }
}

export function persistDiscoveredSecretsToGameStores(
  params: {
    gameId: string;
    mapId: string;
    items: AutoSecretItem[];
    coordWidth?: number;
    coordHeight?: number;
  },
  opts?: { emitEvent?: boolean },
): void {
  const { gameId, mapId, items, coordWidth = 8000, coordHeight = 8000 } = params;
  if (!gameId || gameId === 'arma_reforger' || items.length === 0) return;

  const markerInputs = items.map((item) => {
    const mappedCategory = mapAutoSecretCategoryToCommunity(item.category);
    const x = normalizeSecretCoord(item.x, coordWidth);
    const z = normalizeSecretCoord(item.y, coordHeight);
    const titleEn = (item.title.en || item.title.ar || 'Secret').trim();
    const titleAr = (item.title.ar || item.title.en || 'مكان سري').trim();
    const descEn = (item.description.en || item.description.ar || '').trim();
    const descAr = (item.description.ar || item.description.en || '').trim();
    return {
      id: item.id,
      title: titleEn,
      description: descEn,
      accessGuide: item.accessGuide?.ar || item.accessGuide?.en || '',
      category: mappedCategory,
      x,
      z,
      moderationStatus: 'verified' as const,
      localizedTitle: {
        en: titleEn,
        ar: titleAr,
        ...(item.title.es ? { es: item.title.es } : {}),
        ...(item.title.fr ? { fr: item.title.fr } : {}),
        ...(item.title.ru ? { ru: item.title.ru } : {}),
      },
      localizedDescription: {
        en: descEn,
        ar: descAr,
        ...(item.description.es ? { es: item.description.es } : {}),
        ...(item.description.fr ? { fr: item.description.fr } : {}),
        ...(item.description.ru ? { ru: item.description.ru } : {}),
      },
    };
  });

  const validMarkers: typeof markerInputs = [];
  const validItems: AutoSecretItem[] = [];
  for (let i = 0; i < markerInputs.length; i += 1) {
    const m = markerInputs[i];
    if (
      isValidCommunityMarker(
        {
          id: m.id,
          gameId,
          mapId,
          title: m.title,
          description: m.description,
          category: m.category,
          x: m.x,
          z: m.z,
          moderationStatus: m.moderationStatus,
          localizedTitle: m.localizedTitle,
        } as CommunityMarkerRecord,
        coordWidth,
        coordHeight,
      )
    ) {
      validMarkers.push(m);
      validItems.push(items[i]);
    }
  }
  if (validMarkers.length === 0) return;

  importVisitorMarkersBatch(gameId, mapId, validMarkers, 'AI Secrets Scout', { mode: 'merge' });

  const guideItems: GameSecretGuide[] = validMarkers
    .map((m, idx) => {
      const srcItem = validItems[idx];
      return {
        id: m.id,
        title: m.localizedTitle.en || m.title,
        titleAr: m.localizedTitle.ar || m.title,
        description: m.localizedDescription.en || m.description,
        descriptionAr: m.localizedDescription.ar || m.description,
        unlockSteps: srcItem?.accessGuide?.en || m.accessGuide || '',
        unlockStepsAr: srcItem?.accessGuide?.ar || m.accessGuide || '',
        difficulty: 'medium' as const,
        category: m.category,
        mapId,
        x: m.x,
        z: m.z,
        verified: true,
      };
    })
    .filter((g) => isValidGameSecretGuide(g));

  importLocalGameSecretsBatch(gameId, guideItems, 'merge');
  bumpGameImportanceScore(gameId, validMarkers.length * 3);
  if (opts?.emitEvent !== false) {
    emitCatalogUpdated();
  }
}

function normalizeMultiLangField(
  raw: unknown,
  fallbackText: string,
): MultiLangText {
  if (typeof raw === 'string' && raw.trim()) {
    return { ar: raw.trim(), en: raw.trim() };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const ar = typeof obj.ar === 'string' && obj.ar.trim() ? obj.ar.trim() : '';
    const en = typeof obj.en === 'string' && obj.en.trim() ? obj.en.trim() : '';
    return {
      ar: ar || en || fallbackText,
      en: en || ar || fallbackText,
      ...(typeof obj.es === 'string' && obj.es.trim() ? { es: obj.es.trim() } : {}),
      ...(typeof obj.fr === 'string' && obj.fr.trim() ? { fr: obj.fr.trim() } : {}),
      ...(typeof obj.ru === 'string' && obj.ru.trim() ? { ru: obj.ru.trim() } : {}),
    };
  }
  return { ar: fallbackText, en: fallbackText };
}

export interface ProxyExtractCoord {
  title: string;
  x: number;
  y: number;
  category?: string;
}

export interface ProxyExtractResult {
  ok: boolean;
  finalUrl: string;
  kind?: 'json' | 'html' | 'text';
  title: string;
  description: string;
  textExcerpt: string;
  extractedCoords: ProxyExtractCoord[];
  links: string[];
  error?: string;
}

/**
 * Safely extracts clean JSON or sanitized text/coordinates from an external URL
 * via `/api/map-proxy?mode=extract&url=...` (supported on Express & Cloudflare Pages).
 */
export async function fetchExtractedContentViaProxy(
  rawUrl: string,
  opts?: { timeoutMs?: number },
): Promise<ProxyExtractResult> {
  const unwrapped = unwrapGoogleRedirectUrl(rawUrl || '');
  const cleanUrl = (unwrapped.url || rawUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return {
      ok: false,
      finalUrl: cleanUrl,
      title: '',
      description: '',
      textExcerpt: '',
      extractedCoords: [],
      links: [],
      error: 'Invalid source URL.',
    };
  }

  if (typeof fetch !== 'function' || !hasMapProxyEndpoint()) {
    return {
      ok: false,
      finalUrl: cleanUrl,
      title: '',
      description: '',
      textExcerpt: '',
      extractedCoords: [],
      links: [],
      error: 'Map proxy extract endpoint unavailable on current static host.',
    };
  }

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), opts?.timeoutMs || 8_500) : null;

  try {
    const endpoint = `/api/map-proxy?mode=extract&url=${encodeURIComponent(cleanUrl)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        finalUrl: cleanUrl,
        title: '',
        description: '',
        textExcerpt: '',
        extractedCoords: [],
        links: [],
        error: `Non-JSON proxy response (${res.status})`,
      };
    }
    const payload = (await res.json()) as Partial<ProxyExtractResult> & { error?: string };
    if (!res.ok || !payload.ok) {
      return {
        ok: false,
        finalUrl: cleanUrl,
        title: '',
        description: '',
        textExcerpt: '',
        extractedCoords: [],
        links: [],
        error: payload.error || `Proxy extract HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      finalUrl: payload.finalUrl || cleanUrl,
      kind: payload.kind,
      title: (payload.title || '').slice(0, 160),
      description: (payload.description || '').slice(0, 320),
      textExcerpt: (payload.textExcerpt || '').slice(0, 12_000),
      extractedCoords: Array.isArray(payload.extractedCoords) ? payload.extractedCoords.slice(0, 40) : [],
      links: Array.isArray(payload.links) ? payload.links.slice(0, 20) : [],
    };
  } catch (err) {
    return {
      ok: false,
      finalUrl: cleanUrl,
      title: '',
      description: '',
      textExcerpt: '',
      extractedCoords: [],
      links: [],
      error: err instanceof Error ? err.message : 'Proxy extract failed',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// يبحث عن الأماكن السرية الجديدة للعبة ويضيفها مباشرة إلى قائمة النقاط على الخريطة
export async function discoverAndInjectNewSecrets(
  currentMap: UnifiedGameMapPayload,
  language: keyof MultiLangText = 'ar',
  opts?: { customInstruction?: string; sourceUrl?: string },
): Promise<{ updatedMap: UnifiedGameMapPayload; addedCount: number; newMarkers: AutoSecretItem[] }> {
  if (!currentMap.gameId || currentMap.gameId === 'arma_reforger') {
    return { updatedMap: currentMap, addedCount: 0, newMarkers: [] };
  }

  let extractedSourceContext = '';
  if (opts?.sourceUrl?.trim()) {
    const extracted = await fetchExtractedContentViaProxy(opts.sourceUrl.trim());
    if (extracted.ok && (extracted.textExcerpt || extracted.extractedCoords.length > 0)) {
      extractedSourceContext = [
        `\nبيانات مستخرجة حقيقية من المصدر (${extracted.finalUrl}):`,
        extracted.title ? `العنوان: ${extracted.title}` : '',
        extracted.extractedCoords.length > 0
          ? `إحداثيات مستخرجة: ${JSON.stringify(extracted.extractedCoords.slice(0, 15))}`
          : '',
        extracted.textExcerpt ? `مقتطف المحتوى:\n${extracted.textExcerpt.slice(0, 4000)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
  }

  const existingTitles = currentMap.markers
    .map((m) => m.title[language] || m.title.en || m.title.ar)
    .slice(-40);

  const hasCustomBounds =
    typeof currentMap.coordWidth === 'number' &&
    currentMap.coordWidth >= 1000 &&
    typeof currentMap.coordHeight === 'number' &&
    currentMap.coordHeight >= 1000;

  const maxW = Math.round((currentMap.coordWidth || 8000) - 100);
  const maxH = Math.round((currentMap.coordHeight || 8000) - 100);
  const coordHint = hasCustomBounds
    ? `إحداثيات (x) بين 100 و ${maxW}، وإحداثيات (y) بين 100 و ${maxH}`
    : `إحداثيات (x, y) ضمن نطاق [-450, 450]`;

  const focusHint = opts?.customInstruction?.trim()
    ? `\nطلب المسؤول الإضافي: "${opts.customInstruction.trim()}"`
    : '';

  const sampleX = hasCustomBounds ? Math.min(2400, Math.round((currentMap.coordWidth || 1000) * 0.45)) : 240;
  const sampleY = hasCustomBounds ? Math.min(1800, Math.round((currentMap.coordHeight || 1000) * 0.45)) : -160;

  const prompt = `أنت كشاف أماكن سرية وكنوز ومركبات مخفية للعبة "${currentMap.gameTitle}" (${currentMap.gameId}).
النقاط الموجودة حالياً على الخريطة (لا تكررها، وتحاشَ أي موقع يبعد أقل من 1.5 وحدة عن نقطة موجودة بنفس العنوان): ${JSON.stringify(existingTitles)}${focusHint}${extractedSourceContext}

ابحث عن أحدث الأماكن السرية أو الكنوز أو المركبات المخفية الجديدة الخاصة بهذه اللعبة (3 إلى 5 نقاط جديدة)، وأضفها فوراً إلى الخريطة مع معلومات الوصول لها.
الشروط:
- أعد نقاطاً جديدة فقط غير موجودة في القائمة السابقة.
- أعطِ كل نقطة ${coordHint}، ونوعها من التصنيفات الخمسة: (secret / treasure / vehicle / weapon / easter_egg).
- اكتب العنوان والوصف وشرح طريقة الوصول (accessGuide) باللغة العربية الفصحى الواضحة (مثل: "ماذا يوجد هنا؟") وبجميع اللغات الخمس: ar و en و es و fr و ru.

أعد JSON فقط:
{
  "newMarkers": [
    {
      "id": "${currentMap.gameId}-new-${Date.now()}",
      "category": "secret",
      "x": ${sampleX},
      "y": ${sampleY},
      "title": { "ar": "...", "en": "...", "es": "...", "fr": "...", "ru": "..." },
      "description": { "ar": "...", "en": "...", "es": "...", "fr": "...", "ru": "..." },
      "accessGuide": { "ar": "...", "en": "...", "es": "...", "fr": "...", "ru": "..." }
    }
  ]
}`;

  try {
    const { result: rawResult, accountUsed } = await runSecretsDiscoveryPrompt(
      prompt,
      currentMap.gameTitle,
    );
    const parsed = JSON.parse(stripJsonCodeFence(rawResult)) as {
      newMarkers?: Array<Record<string, unknown>>;
      markers?: Array<Record<string, unknown>>;
      secrets?: Array<Record<string, unknown>>;
    };
    const rawList = Array.isArray(parsed.newMarkers)
      ? parsed.newMarkers
      : Array.isArray(parsed.markers)
        ? parsed.markers
        : Array.isArray(parsed.secrets)
          ? parsed.secrets
          : [];

    const seenKeys = new Set(
      currentMap.markers.map(
        (m) => `${(m.title.en || m.title.ar).toLowerCase().trim()}_${Math.round(m.x)}_${Math.round(m.y)}`,
      ),
    );
    const seenIds = new Set(currentMap.markers.map((m) => m.id));

    const uniqueNew: AutoSecretItem[] = [];
    for (let idx = 0; idx < rawList.length; idx += 1) {
      const rawItem = rawList[idx];
      if (!rawItem || typeof rawItem !== 'object') continue;
      const numX = Number(rawItem.x);
      const numY = Number(rawItem.y ?? rawItem.z);
      if (!Number.isFinite(numX) || !Number.isFinite(numY)) continue;
      if (hasCustomBounds) {
        if (numX < 0 || numX > (currentMap.coordWidth || 10000) || numY < 0 || numY > (currentMap.coordHeight || 10000)) {
          continue;
        }
      } else if (Math.abs(numX) > 2000 || Math.abs(numY) > 2000) {
        continue;
      }

      const rawTitleObj = rawItem.title as Record<string, unknown> | string | undefined;
      const rawTitleStr =
        typeof rawTitleObj === 'string'
          ? rawTitleObj.trim()
          : rawTitleObj && typeof rawTitleObj === 'object'
            ? String(rawTitleObj.ar || rawTitleObj.en || '').trim()
            : '';
      if (!isCleanSecretTitle(rawTitleStr)) continue;

      const safeTitle = normalizeMultiLangField(rawItem.title, 'New Secret Spot');
      if (!isCleanSecretTitle(safeTitle.ar) || !isCleanSecretTitle(safeTitle.en)) continue;

      const safeDesc = normalizeMultiLangField(rawItem.description, '');
      const safeGuide = rawItem.accessGuide
        ? normalizeMultiLangField(rawItem.accessGuide, '')
        : undefined;

      const nearDuplicate = [...currentMap.markers, ...uniqueNew].some((m) => {
        const dist = Math.hypot(m.x - numX, m.y - numY);
        const sameTitle =
          normalizeTitleMatch(m.title.en) === normalizeTitleMatch(safeTitle.en) ||
          normalizeTitleMatch(m.title.ar) === normalizeTitleMatch(safeTitle.ar);
        return sameTitle && dist < 1.5;
      });
      const key = `${(safeTitle.en || safeTitle.ar).toLowerCase().trim()}_${Math.round(numX)}_${Math.round(numY)}`;
      if (!nearDuplicate && !seenKeys.has(key)) {
        seenKeys.add(key);
        const rawCat = typeof rawItem.category === 'string' ? rawItem.category : 'secret';
        const category = (
          rawCat === 'treasure' ||
          rawCat === 'vehicle' ||
          rawCat === 'weapon' ||
          rawCat === 'easter_egg'
            ? rawCat
            : rawCat === 'rare_vehicle'
              ? 'vehicle'
              : rawCat === 'mystery'
                ? 'easter_egg'
                : 'secret'
        ) as AutoSecretItem['category'];

        const candidateId =
          typeof rawItem.id === 'string' && rawItem.id.trim() ? rawItem.id.trim() : '';
        const itemId =
          candidateId && !seenIds.has(candidateId)
            ? candidateId
            : `${currentMap.gameId}-sec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        seenIds.add(itemId);

        uniqueNew.push({
          id: itemId,
          category,
          x: numX,
          y: numY,
          title: safeTitle,
          description: safeDesc,
          ...(safeGuide ? { accessGuide: safeGuide } : {}),
        });
      }
    }

    const updatedMap: UnifiedGameMapPayload = {
      ...currentMap,
      markers: dedupeAutoSecretItems([...currentMap.markers, ...uniqueNew]),
      lastAutoScanAt: new Date().toISOString(),
    };

    saveUnifiedGameMap(updatedMap);

    if (uniqueNew.length > 0 && currentMap.mapId) {
      persistDiscoveredSecretsToGameStores({
        gameId: currentMap.gameId,
        mapId: currentMap.mapId,
        items: uniqueNew,
        coordWidth: currentMap.coordWidth,
        coordHeight: currentMap.coordHeight,
      });
    }

    recordExternalAiActivity({
      agentChannel: 'data_secrets',
      summary: `استكشاف ${uniqueNew.length} سر/كنز جديد للعبة ${currentMap.gameTitle} (${accountUsed})`,
      content: uniqueNew.map((u) => u.title.ar || u.title.en).join(' · ') || 'No new secrets added',
      status: 'completed',
    });

    return { updatedMap, addedCount: uniqueNew.length, newMarkers: uniqueNew };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'فشل اكتشاف الأماكن السرية الجديدة للخريطة';
    recordExternalAiActivity({
      agentChannel: 'data_secrets',
      summary: `تعذر جلب أسرار ${currentMap.gameTitle}: ${errMsg.slice(0, 100)}`,
      content: errMsg,
      status: 'error',
    });
    void supervisorInspectAndDispatch({
      domain: 'secrets_maps',
      sourceChannelOrKey: `discoverAndInjectNewSecrets:${currentMap.gameId}`,
      errorMessage: errMsg,
      autoTriggerFix: false,
    });
    throw err instanceof Error ? err : new Error(errMsg);
  }
}

export function isDataSecretsActionPrompt(message: string): boolean {
  const clean = message.trim().toLowerCase();
  if (!clean) return false;
  return /(جلب|جيب|اسرار|أسرار|اماكن|أماكن|ماكن|سرية|سريه|كنوز|مركبات|سيارات|مواقع|بيانات|معلومات|اكتشاف|ابحث|استيراد|اضف|أضف|fetch|scan|discover|find|import|add|secret|treasure|vehicle|location|spot|marker)/i.test(
    clean,
  );
}

export async function runDataSecretsAction(params: {
  instruction?: string;
  games: GameDefinition[];
  targetGameId?: string;
  targetMapId?: string;
  lang?: keyof MultiLangText;
}): Promise<{
  totalAdded: number;
  gamesProcessed: string[];
  titlesPreview: string[];
}> {
  const exploreGames = params.games.filter(
    (g) => g.mode === 'community_explore' && g.id !== 'arma_reforger',
  );
  if (exploreGames.length === 0) {
    throw new Error('لا توجد ألعاب استكشاف متاحة لجلب الأماكن السرية.');
  }

  const instruction = (params.instruction || '').trim();
  const lower = instruction.toLowerCase();
  const wantsAll =
    /كل\s*الألعاب|كل\s*الالعاب|جميع\s*الألعاب|جميع\s*الالعاب|all\s*games/i.test(lower);

  let selectedTargets: GameDefinition[] = [];
  if (wantsAll) {
    selectedTargets = exploreGames.slice(0, 3);
  } else if (instruction) {
    const matched = exploreGames.find(
      (g) =>
        lower.includes(g.id.toLowerCase()) ||
        lower.includes(g.name.toLowerCase()) ||
        lower.includes((g.nameAr || '').toLowerCase()) ||
        lower.includes((g.shortName || '').toLowerCase()) ||
        (g.id === 'gta6' && /gta\s*6|جي\s*تي\s*اي\s*6|ليونيدا/i.test(lower)) ||
        (g.id === 'gta5' && /gta\s*5|gta\s*v|جي\s*تي\s*اي\s*5/i.test(lower)) ||
        (g.id === 'rdr2' && /rdr\s*2|red\s*dead|ريد\s*ديد/i.test(lower)) ||
        (g.id === 'elden_ring' && /elden|إلدن|الدن/i.test(lower)),
    );
    if (matched) selectedTargets = [matched];
  }

  if (selectedTargets.length === 0 && params.targetGameId) {
    const preferred = exploreGames.find((g) => g.id === params.targetGameId);
    if (preferred) selectedTargets = [preferred];
  }

  if (selectedTargets.length === 0) {
    selectedTargets = [exploreGames[0]];
  }

  const langKey: keyof MultiLangText = params.lang || 'ar';
  let totalAdded = 0;
  const gamesProcessed: string[] = [];
  const titlesPreview: string[] = [];

  for (const game of selectedTargets) {
    const targetMap =
      (params.targetMapId && game.maps?.find((m) => m.mapId === params.targetMapId)) ||
      game.maps?.find((m) => m.sourceType !== 'iframe_embed') ||
      game.maps?.[0] ||
      null;
    const payload = buildUnifiedMapPayload({
      game,
      mapConfig: targetMap,
      markers: [],
      lang: langKey,
    });
    const res = await discoverAndInjectNewSecrets(payload, langKey, {
      customInstruction: instruction || undefined,
    });
    totalAdded += res.addedCount;
    gamesProcessed.push(langKey === 'ar' ? game.nameAr || game.name : game.name);
    res.newMarkers.forEach((m) => {
      titlesPreview.push(m.title[langKey] || m.title.ar || m.title.en);
    });
  }

  return {
    totalAdded,
    gamesProcessed,
    titlesPreview,
  };
}
