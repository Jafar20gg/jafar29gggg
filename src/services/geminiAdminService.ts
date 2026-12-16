import { Type } from './geminiSchemaTypes';
import {
  CommunityMarkerCategory,
  GameNewsItem,
  GeminiSuggestionResult,
  MapBackupSource,
  NewsCategory,
} from '../types';
import {
  isBlockedExternalEmbedSite,
  probeAndVerifyMapSource,
  sanitizeBackupSources,
} from './mapImageService';
import {
  mapPlatformNewsCategoryToFeed,
  mergeIncomingGameNews,
  normalizeFeedNewsCategory,
  sanitizeNewsHeadline,
} from './multiGameNewsFeed';
import { normalizeNewsItem, resolveRelativeAssetUrl } from './staticDataService';
import { recordExternalAiActivity } from './aiWorkspaceService';
import {
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';

export const GEMINI_OFFICIAL_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-4-hydrogen',
] as const;

export const GEMINI_RESCUE_MODEL_CHAIN = [
  'gemini-2.5-pro',
  'gemma-3-27b-it',
] as const;

const GEMINI_FREE_MODEL = GEMINI_OFFICIAL_MODEL_CHAIN[0];
const GEMINI_FALLBACK_FREE_MODEL = GEMINI_OFFICIAL_MODEL_CHAIN[1];
const GEMINI_BACKUP_MODEL_CHAIN = [
  GEMINI_FALLBACK_FREE_MODEL,
  GEMINI_OFFICIAL_MODEL_CHAIN[2],
] as const;

const DEPRECATED_OR_EXPERIMENTAL_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-pro',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

export function normalizeGeminiModelId(model?: string): string {
  const clean = (model || '').trim();
  if (!clean || clean === 'auto' || DEPRECATED_OR_EXPERIMENTAL_MODELS.has(clean)) {
    return GEMINI_FREE_MODEL;
  }
  return clean;
}

export function isStaticHostingEnvironment(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host.endsWith('.pages.dev') ||
    host.endsWith('.github.io') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.surge.sh')
  );
}

/**
 * Returns true when `/api/map-proxy` is expected to be served by Express or Cloudflare Pages Functions.
 */
export function hasMapProxyEndpoint(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = (window.location.hostname || '').toLowerCase();
  if (!host) return false;
  return !(
    host.endsWith('.github.io') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.surge.sh')
  );
}

export const GEMINI_SELECTABLE_MODELS = [
  { id: 'auto', labelAr: 'تلقائي ذكي (يتفادى الضغط 503 تلقائياً)', labelEn: 'Smart Auto (503-resilient failover)' },
  { id: 'gemini-2.5-flash', labelAr: 'Gemini 2.5 Flash (الأساسي المستقر)', labelEn: 'Gemini 2.5 Flash (Primary Stable)' },
  { id: 'gemini-2.5-flash-lite', labelAr: 'Gemini 2.5 Flash Lite (خفيف وسريع)', labelEn: 'Gemini 2.5 Flash Lite (Fast & Lite)' },
  { id: 'gemini-4-hydrogen', labelAr: 'Gemini 4 Hydrogen (احتياطي مستقر)', labelEn: 'Gemini 4 Hydrogen (Stable Backup)' },
] as const;

const MODEL_COOLDOWN_MS = 45_000;
const MODEL_SWITCH_DELAY_MS = 200;
const modelCooldownUntil = new Map<string, number>();
let lastHealthyModel: string | null = null;

export function resetGeminiModelHealthCache(): void {
  modelCooldownUntil.clear();
  lastHealthyModel = null;
}

export function getLastHealthyGeminiModel(): string | null {
  return lastHealthyModel;
}

function isModelCoolingDown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function markModelCoolingDown(model: string): void {
  modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
  if (lastHealthyModel === model) {
    lastHealthyModel = null;
  }
}

function markModelHealthy(model: string): void {
  modelCooldownUntil.delete(model);
  lastHealthyModel = model;
}

const ALLOWED_CATEGORIES: readonly CommunityMarkerCategory[] = [
  'secret',
  'treasure',
  'mystery',
  'rare_vehicle',
  'weapon',
  'container_poi',
];

const ALLOWED_NEWS_CATS: readonly NewsCategory[] = [
  'update',
  'event',
  'promo',
  'secret',
  'guide',
];

function extractGeminiErrorText(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function isNetworkFetchFailure(err: unknown): boolean {
  const msg = extractGeminiErrorText(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('err_name_not_resolved') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('load failed') ||
    msg.includes('aborterror')
  );
}

export function extractHttpStatusFromError(err: unknown): number | null {
  const raw = extractGeminiErrorText(err);
  const m = raw.match(/\bHTTP\s+(4\d\d|5\d\d)\b/i) || raw.match(/"code"\s*:\s*(4\d\d|5\d\d)/i);
  if (m && m[1]) return Number(m[1]);
  return null;
}

export function isTransientGeminiOverload(err: unknown): boolean {
  const httpCode = extractHttpStatusFromError(err);
  if (httpCode === 400 || httpCode === 401 || httpCode === 403 || httpCode === 404 || httpCode === 429) {
    return false;
  }
  const msg = extractGeminiErrorText(err).toLowerCase();
  if (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('permission_denied') ||
    msg.includes('invalid_argument') ||
    msg.includes('not_found') ||
    msg.includes('not found')
  ) {
    return false;
  }
  return (
    httpCode === 503 ||
    httpCode === 500 ||
    httpCode === 502 ||
    httpCode === 504 ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('bad gateway') ||
    msg.includes('gateway timeout') ||
    msg.includes('unavailable')
  );
}

function isGeminiAuthError(err: unknown): boolean {
  const msg = extractGeminiErrorText(err).toLowerCase();
  return (
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('permission_denied')
  );
}

function isGeminiModelSkipImmediate(err: unknown): boolean {
  const msg = extractGeminiErrorText(err).toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota')
  );
}

export function formatGeminiFriendlyError(err: unknown, diagnostics?: string[]): Error {
  const raw = extractGeminiErrorText(err);
  const lower = raw.toLowerCase();
  const httpCode = extractHttpStatusFromError(err);
  const diagSuffix =
    diagnostics && diagnostics.length > 0
      ? ` [${diagnostics.join(' | ')}]`
      : raw && !raw.includes('خادم Gemini')
        ? ` [${raw.slice(0, 180)}]`
        : '';

  if (isNetworkFetchFailure(err)) {
    return new Error(
      `تعذر الوصول إلى خادم Gemini عبر الشبكة (تحقق من الاتصال أو الخادم).${diagSuffix}`,
    );
  }
  if (httpCode === 401 || httpCode === 403 || lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('permission_denied')) {
    return new Error(
      `مفتاح Gemini API غير صالح أو مرفوض الصلاحية (HTTP ${httpCode || 403}).${diagSuffix}`,
    );
  }
  if (httpCode === 400 || lower.includes('invalid_argument')) {
    return new Error(
      `رفض Google الطلب بسبب صيغة البيانات أو المفتاح (HTTP 400).${diagSuffix}`,
    );
  }
  if (httpCode === 404 || lower.includes('not_found') || lower.includes('not found')) {
    return new Error(
      `النموذج المطلوب غير متاح لهذا المفتاح في Google (HTTP 404).${diagSuffix}`,
    );
  }
  if (httpCode === 429 || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new Error(
      `تم تجاوز حصة الطلبات لمفتاح Gemini (HTTP 429).${diagSuffix}`,
    );
  }
  if (isTransientGeminiOverload(err)) {
    return new Error(
      `خادم Gemini يواجه ضغط طلبات مؤقت (503) حتى بعد المحاولة التلقائية بالبديل — انتظر ثوانٍ وأعد المحاولة.${diagSuffix}`,
    );
  }
  return err instanceof Error ? err : new Error(`${raw}${diagSuffix}`);
}

function buildOrderedGeminiModels(requested?: string, includeDeepRescue = false): string[] {
  const requestedModel = normalizeGeminiModelId(requested);
  const pool = includeDeepRescue
    ? [...GEMINI_OFFICIAL_MODEL_CHAIN, ...GEMINI_RESCUE_MODEL_CHAIN]
    : [...GEMINI_OFFICIAL_MODEL_CHAIN];
  const allCandidates = Array.from(new Set([requestedModel, ...pool]));
  const healthyCandidates = allCandidates.filter((m) => !isModelCoolingDown(m));
  const coolingCandidates = allCandidates.filter((m) => isModelCoolingDown(m));
  const orderedModels = [...healthyCandidates, ...coolingCandidates];

  if (lastHealthyModel && orderedModels.includes(lastHealthyModel) && isModelCoolingDown(requestedModel)) {
    const idx = orderedModels.indexOf(lastHealthyModel);
    if (idx > 0) {
      orderedModels.splice(idx, 1);
      orderedModels.unshift(lastHealthyModel);
    }
  }
  return orderedModels;
}

export interface DirectGeminiRestRequest {
  apiKey?: string;
  model?: string;
  prompt: string;
  systemInstruction?: string;
  jsonOutput?: boolean;
  responseSchema?: unknown;
  temperature?: number;
  maxOutputTokens?: number;
  delayBetweenModelsMs?: number;
}

export interface DirectGeminiRestResponse {
  text: string;
  model: string;
}

/**
 * Proxies Gemini generation requests through the server endpoint `/api/gemini/generate`.
 * Uses `process.env.GEMINI_API_KEY` on the server by default so every visitor can use AI features,
 * or forwards an explicit user/channel key when rotating admin keys.
 */
export async function generateGeminiRestContent(
  req: DirectGeminiRestRequest,
): Promise<DirectGeminiRestResponse> {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const cleanKey = (req.apiKey || '').trim();
  const requestedModel = normalizeGeminiModelId(req.model);

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 30_000) : null;

  try {
    const res = await fetch('/api/gemini/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(cleanKey.length >= 10 ? { apiKey: cleanKey } : {}),
        model: requestedModel,
        prompt: req.prompt,
        ...(req.systemInstruction?.trim() ? { systemInstruction: req.systemInstruction.trim() } : {}),
        jsonOutput: Boolean(req.jsonOutput || req.responseSchema),
        ...(req.responseSchema ? { responseSchema: req.responseSchema } : {}),
        ...(typeof req.temperature === 'number' ? { temperature: req.temperature } : {}),
        ...(typeof req.maxOutputTokens === 'number' ? { maxOutputTokens: req.maxOutputTokens } : {}),
      }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const payload = isJson
      ? ((await res.json().catch(() => ({}))) as {
          text?: string;
          model?: string;
          error?: string;
          status?: number;
          code?: string;
          diagnostics?: string[];
        })
      : null;

    if (!res.ok || !isJson || !payload) {
      const detail = payload?.error || (await res.text().catch(() => '')).slice(0, 220) || res.statusText;
      const status = payload?.status || res.status || 503;
      const err = new Error(`HTTP ${status}: ${detail}`.trim());
      throw formatGeminiFriendlyError(err, payload?.diagnostics);
    }

    const text = payload.text?.trim();
    if (!text) {
      throw new Error('استجابة فارغة من النموذج.');
    }

    const usedModel = payload.model || requestedModel;
    markModelHealthy(usedModel);
    return { text, model: usedModel };
  } catch (err) {
    throw formatGeminiFriendlyError(err);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function streamGeminiServerContent(
  req: DirectGeminiRestRequest,
  onChunk: (chunkText: string, model: string) => void,
): Promise<DirectGeminiRestResponse> {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const cleanKey = (req.apiKey || '').trim();
  const requestedModel = normalizeGeminiModelId(req.model);

  const res = await fetch('/api/gemini/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(cleanKey.length >= 10 ? { apiKey: cleanKey } : {}),
      model: requestedModel,
      prompt: req.prompt,
      ...(req.systemInstruction?.trim() ? { systemInstruction: req.systemInstruction.trim() } : {}),
      ...(typeof req.temperature === 'number' ? { temperature: req.temperature } : {}),
      ...(typeof req.maxOutputTokens === 'number' ? { maxOutputTokens: req.maxOutputTokens } : {}),
    }),
  });

  if (!res.ok || !res.body) {
    const fallback = await generateGeminiRestContent(req);
    onChunk(fallback.text, fallback.model);
    return fallback;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let usedModel = requestedModel;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';
    for (const evt of events) {
      const lines = evt.split('\n');
      const isErr = lines.some((l) => l.startsWith('event: error'));
      const dataLine = lines.find((l) => l.startsWith('data: '));
      if (!dataLine) continue;
      const raw = dataLine.slice(6).trim();
      if (raw === '[DONE]') continue;
      const parsed = JSON.parse(raw) as { text?: string; model?: string; error?: string; status?: number };
      if (isErr || parsed.error) {
        throw formatGeminiFriendlyError(new Error(`HTTP ${parsed.status || 500}: ${parsed.error || 'Stream failed'}`));
      }
      if (parsed.model) usedModel = parsed.model;
      if (parsed.text) {
        fullText += parsed.text;
        onChunk(parsed.text, usedModel);
      }
    }
  }

  if (!fullText.trim()) {
    throw new Error('استجابة فارغة من النموذج.');
  }
  return { text: fullText.trim(), model: usedModel };
}

export interface GenerateNewsParams {
  apiKey?: string;
  gameId: string;
  gameName: string;
  topicPrompt: string;
  count?: number;
}

export async function generateGameNewsWithGemini(
  params: GenerateNewsParams,
): Promise<GameNewsItem[]> {
  const count = Math.max(1, Math.min(4, params.count || 2));
  const today = new Date().toISOString().slice(0, 10);

  const promptText = [
    `You are an editorial assistant for a multi-game news & interactive atlas platform.`,
    `Create ${count} crisp, diverse game news/update items for "${params.gameName}" (gameId: "${params.gameId}").`,
    `Topic / Focus: ${params.topicPrompt || 'Latest game updates & patches, bug/crash/performance fixes, seasonal events & community challenges, and general gaming/hardware news (NOT limited to secret map spots).'}`,
    `Date: ${today}.`,
    `Translate EVERY title and summary accurately into ALL 6 languages: ar (Arabic), en (English), fr (French), es (Spanish), tr (Turkish), ru (Russian).`,
    `Keep titles under 75 characters (punchy 1-line headline style) and summaries as a single compact brief note under 105 characters. Strictly omit linkUrl and NEVER include external URLs or google.com/url.`,
    `Classify feedCategory accurately as one of: "updates" | "fixes" | "events" | "general".`,
    `Return valid JSON matching {"items": [{"category": "update|event|promo|secret|guide", "feedCategory": "updates|fixes|events|general", "title": {"ar":"","en":"","fr":"","es":"","tr":"","ru":""}, "summary": {"ar":"","en":"","fr":"","es":"","tr":"","ru":""}}]}.`,
  ].join('\n');

  let result = '';
  let accountUsed = 'owner_key';
  const directKey = (params.apiKey || '').trim();
  const wantsSearch = Boolean(params.topicPrompt && params.topicPrompt.trim().length > 0);

  if (directKey && wantsSearch && typeof fetch === 'function') {
    try {
      const searchRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(directKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            tools: [{ google_search: {} }],
          }),
        },
      );
      if (searchRes.ok) {
        const payload = await searchRes.json();
        const candidateText =
          payload?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text || '')
            .join('\n')
            .trim() || '';
        const parsedCheck = JSON.parse(stripJsonCodeFence(candidateText || '{}')) as { items?: unknown[] };
        if (Array.isArray(parsedCheck.items) && parsedCheck.items.length > 0) {
          result = candidateText;
          accountUsed = 'gemini_web_search';
        }
      }
    } catch {
      // Fall back cleanly to structured schema call below
    }
  }

  if (!result) {
    const fallbackRes = await runChannelWithServerFallback('news_publish', promptText, {
    model: GEMINI_FREE_MODEL,
    apiKeyOverride: params.apiKey,
    allowLegacyFallback: true,
    allowServerFallback: true,
    jsonOutput: true,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                enum: ['update', 'event', 'promo', 'secret', 'guide'],
              },
              feedCategory: {
                type: Type.STRING,
                enum: ['updates', 'fixes', 'events', 'general'],
              },
              title: {
                type: Type.OBJECT,
                properties: {
                  ar: { type: Type.STRING },
                  en: { type: Type.STRING },
                  fr: { type: Type.STRING },
                  es: { type: Type.STRING },
                  tr: { type: Type.STRING },
                  ru: { type: Type.STRING },
                },
                required: ['ar', 'en', 'fr', 'es', 'tr', 'ru'],
              },
              summary: {
                type: Type.OBJECT,
                properties: {
                  ar: { type: Type.STRING },
                  en: { type: Type.STRING },
                  fr: { type: Type.STRING },
                  es: { type: Type.STRING },
                  tr: { type: Type.STRING },
                  ru: { type: Type.STRING },
                },
                required: ['ar', 'en', 'fr', 'es', 'tr', 'ru'],
              },
            },
            required: ['category', 'feedCategory', 'title', 'summary'],
          },
        },
      },
      required: ['items'],
    },
  });
    result = fallbackRes.result;
    accountUsed = fallbackRes.accountUsed;
  }

  const parsed = JSON.parse(stripJsonCodeFence(result || '{}')) as {
    items?: Array<Record<string, unknown>>;
  };
  const rawList = Array.isArray(parsed.items) ? parsed.items : [];

  const out: GameNewsItem[] = [];
  rawList.forEach((raw, idx) => {
    const category = ALLOWED_NEWS_CATS.includes(raw.category as NewsCategory)
      ? (raw.category as NewsCategory)
      : 'update';
    const rawTitle = (raw.title || {}) as Record<string, string | undefined>;
    const rawSummary = (raw.summary || {}) as Record<string, string | undefined>;
    const resolvedFeedCategory = raw.feedCategory
      ? normalizeFeedNewsCategory(raw.feedCategory)
      : mapPlatformNewsCategoryToFeed(category, `${rawTitle.en || ''} ${rawTitle.ar || ''}`);

    const item = normalizeNewsItem(
      {
        id: `ai_${params.gameId}_${Date.now().toString(36)}_${idx}`,
        gameId: params.gameId,
        category,
        feedCategory: resolvedFeedCategory,
        title: {
          ar: sanitizeNewsHeadline(rawTitle.ar || rawTitle.en || ''),
          en: sanitizeNewsHeadline(rawTitle.en || rawTitle.ar || ''),
          fr: sanitizeNewsHeadline(rawTitle.fr || rawTitle.en || ''),
          es: sanitizeNewsHeadline(rawTitle.es || rawTitle.en || ''),
          tr: sanitizeNewsHeadline(rawTitle.tr || rawTitle.en || ''),
          ru: sanitizeNewsHeadline(rawTitle.ru || rawTitle.en || ''),
        },
        summary: {
          ar: sanitizeNewsHeadline(rawSummary.ar || rawSummary.en || ''),
          en: sanitizeNewsHeadline(rawSummary.en || rawSummary.ar || ''),
          fr: sanitizeNewsHeadline(rawSummary.fr || rawSummary.en || ''),
          es: sanitizeNewsHeadline(rawSummary.es || rawSummary.en || ''),
          tr: sanitizeNewsHeadline(rawSummary.tr || rawSummary.en || ''),
          ru: sanitizeNewsHeadline(rawSummary.ru || rawSummary.en || ''),
        },
        publishedAt: today,
        aiGenerated: true,
        sourceScope: 'local',
      },
      idx,
    );
    if (item) out.push(item);
  });

  if (out.length === 0) {
    throw new Error('Gemini returned no valid news items.');
  }

  if (params.gameId !== 'arma_reforger') {
    mergeIncomingGameNews(
      out.map((item) => ({
        id: item.id,
        gameId: item.gameId,
        gameName: sanitizeNewsHeadline(params.gameName || item.gameId),
        category: item.feedCategory || mapPlatformNewsCategoryToFeed(item.category, item.title.en),
        headline: item.title,
        summary: item.summary,
        updatedAt: today,
        aiGenerated: true,
      })),
    );
  }

  recordExternalAiActivity({
    agentChannel: 'news_publish',
    summary: `نشر ${out.length} خبر بـ 6 لغات للعبة ${params.gameName} (${accountUsed})`,
    content: out.map((x) => x.title.ar || x.title.en).join(' · '),
    status: 'completed',
  });
  return out;
}

export interface SuggestMapUpdatesParams {
  apiKey?: string;
  gameId: string;
  gameName: string;
  mapId: string;
  mapName: string;
  coordWidth: number;
  coordHeight: number;
  promptHint: string;
}

export async function suggestMarkersAndSourcesWithGemini(
  params: SuggestMapUpdatesParams,
): Promise<GeminiSuggestionResult> {
  const promptText = [
    `You assist the owner of a game discovery map platform.`,
    `Game: "${params.gameName}" (id: "${params.gameId}"), Map: "${params.mapName}" (id: "${params.mapId}").`,
    `Map coordinate space: x in [0, ${Math.min(10000, params.coordWidth)}], z in [0, ${Math.min(10000, params.coordHeight)}].`,
    `Owner request: ${params.promptHint || 'Suggest 3 to 5 interesting exploration markers (secrets, treasures, rare spots) with clear descriptions and how-to-reach guides.'}`,
    `Return valid JSON with suggestedMarkers (category in secret|treasure|mystery|rare_vehicle|weapon|container_poi) and optional suggestedSources (ONLY direct HTTPS map image files like .jpg/.png/.webp or XYZ tile URLs — NEVER return webpage/iframe portal URLs like mapgenie.io, ign.com, map.gtadb.org, or jeanropke.github.io).`,
  ].join('\n');

  const { result, accountUsed } = await runChannelWithServerFallback('data_secrets', promptText, {
    model: GEMINI_FREE_MODEL,
    apiKeyOverride: params.apiKey,
    allowLegacyFallback: true,
    allowServerFallback: true,
    jsonOutput: true,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        suggestedMarkers: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              accessGuide: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['secret', 'treasure', 'mystery', 'rare_vehicle', 'weapon', 'container_poi'],
              },
              x: { type: Type.NUMBER },
              z: { type: Type.NUMBER },
            },
            required: ['title', 'description', 'category', 'x', 'z'],
          },
        },
        suggestedSources: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sourceType: {
                type: Type.STRING,
                enum: ['image_url', 'xyz_tiles'],
              },
              sourceUrl: { type: Type.STRING },
              label: { type: Type.STRING },
            },
            required: ['sourceType', 'sourceUrl'],
          },
        },
      },
      required: ['suggestedMarkers'],
    },
  });

  const parsed = JSON.parse(stripJsonCodeFence(result || '{}')) as {
    suggestedMarkers?: Array<Record<string, unknown>>;
    suggestedSources?: MapBackupSource[];
  };

  const maxX = Math.max(100, Math.min(10000, params.coordWidth || 8000));
  const maxZ = Math.max(100, Math.min(10000, params.coordHeight || 8000));

  const suggestedMarkers = (Array.isArray(parsed.suggestedMarkers) ? parsed.suggestedMarkers : [])
    .slice(0, 10)
    .map((m) => {
      const title = typeof m.title === 'string' ? m.title.trim().slice(0, 100) : '';
      const rawCat = typeof m.category === 'string' ? (m.category as CommunityMarkerCategory) : 'secret';
      const category = ALLOWED_CATEGORIES.includes(rawCat) ? rawCat : 'secret';
      const rawX = Number(m.x);
      const rawZ = Number(m.z);
      if (
        title.length < 2 ||
        /https?:\/\/|<script|javascript:/i.test(title) ||
        !Number.isFinite(rawX) ||
        !Number.isFinite(rawZ)
      ) {
        return null;
      }
      return {
        title,
        description: typeof m.description === 'string' ? m.description.trim().slice(0, 600) : '',
        ...(typeof m.accessGuide === 'string' && m.accessGuide.trim()
          ? { accessGuide: m.accessGuide.trim().slice(0, 500) }
          : {}),
        category,
        x: Math.round(Math.max(0, Math.min(maxX, rawX)) * 100) / 100,
        z: Math.round(Math.max(0, Math.min(maxZ, rawZ)) * 100) / 100,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const candidateSources = sanitizeBackupSources(parsed.suggestedSources || []).filter(
    (s) => s.sourceType !== 'iframe_embed' && !isBlockedExternalEmbedSite(s.sourceUrl),
  );
  const suggestedSources: MapBackupSource[] = [];
  for (const src of candidateSources) {
    const check = await probeAndVerifyMapSource({
      sourceType: src.sourceType,
      sourceUrl: src.sourceUrl,
      resolveUrl: resolveRelativeAssetUrl,
      timeoutMs: 2500,
    });
    if (check.ok) {
      suggestedSources.push({
        ...src,
        sourceUrl: check.normalizedUrl || src.sourceUrl,
      });
    }
  }

  recordExternalAiActivity({
    agentChannel: 'data_secrets',
    summary: `اقتراح ${suggestedMarkers.length} علامة و ${suggestedSources.length} مصدر مفحوص لخريطة ${params.mapName} (${accountUsed})`,
    content: suggestedMarkers.map((m) => m.title).join(' · '),
    status: 'completed',
  });

  return {
    suggestedMarkers,
    suggestedSources,
  };
}
