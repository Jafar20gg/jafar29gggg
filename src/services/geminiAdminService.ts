import { GoogleGenAI, Type } from '@google/genai';
import {
  CommunityMarkerCategory,
  GameNewsItem,
  GeminiSuggestionResult,
  MapBackupSource,
  NewsCategory,
} from '../types';
import { sanitizeBackupSources } from './mapImageService';
import { normalizeNewsItem } from './staticDataService';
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

export const GEMINI_SELECTABLE_MODELS = [
  { id: 'auto', labelAr: 'تلقائي ذكي (يتفادى الضغط 503 تلقائياً)', labelEn: 'Smart Auto (503-resilient failover)' },
  { id: 'gemini-2.5-flash', labelAr: 'Gemini 2.5 Flash (الأساسي المستقر)', labelEn: 'Gemini 2.5 Flash (Primary Stable)' },
  { id: 'gemini-2.5-flash-lite', labelAr: 'Gemini 2.5 Flash Lite (خفيف وسريع)', labelEn: 'Gemini 2.5 Flash Lite (Fast & Lite)' },
  { id: 'gemini-4-hydrogen', labelAr: 'Gemini 4 Hydrogen (احتياطي مستقر)', labelEn: 'Gemini 4 Hydrogen (Stable Backup)' },
] as const;

const MODEL_COOLDOWN_MS = 45_000;
const MODEL_SWITCH_DELAY_MS = 800;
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

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const cleanKey = apiKey.trim();
  if (cleanKey.length < 10) {
    throw new Error('Please enter a valid Gemini API key first.');
  }
  return new GoogleGenAI({ apiKey: cleanKey });
}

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

export function isTransientGeminiOverload(err: unknown): boolean {
  const msg = extractGeminiErrorText(err).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily') ||
    msg.includes('econnreset') ||
    msg.includes('timeout') ||
    msg.includes('bad gateway') ||
    msg.includes('gateway timeout')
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
  const diagSuffix = diagnostics && diagnostics.length > 0 ? ` [${diagnostics.join(' | ')}]` : '';
  if (isNetworkFetchFailure(err)) {
    return new Error(
      `تعذر الوصول إلى خادم Google Gemini من المتصفح (تحقق من الإنترنت أو مانع الإعلانات/الشبكة).${diagSuffix}`,
    );
  }
  if (isTransientGeminiOverload(err)) {
    return new Error(
      `خادم Gemini يواجه ضغط طلبات مؤقت (503) حتى بعد المحاولة التلقائية بالبديل — انتظر ثوانٍ وأعد المحاولة. (Gemini temporary high demand 503; please retry shortly.)${diagSuffix}`,
    );
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new Error(
      `تم تجاوز حصة الطلبات المؤقتة لمفتاح Gemini (429). انتظر قليلاً أو فعّل الفوترة للمفتاح في إعدادات الذكاء الاصطناعي.${diagSuffix}`,
    );
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return new Error(
      `مفتاح Gemini API غير صالح أو يفتقر للصلاحية (401/403). تأكد من المفتاح في خزينة المالك.${diagSuffix}`,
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
  apiKey: string;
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
 * Direct browser-compatible call to the official Google Gemini REST API:
 * https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=...
 * On 503/429/404 it waits 800ms and switches silently to the next stable model on the SAME key.
 */
export async function generateGeminiRestContent(
  req: DirectGeminiRestRequest,
): Promise<DirectGeminiRestResponse> {
  const cleanKey = (req.apiKey || '').trim();
  if (cleanKey.length < 10) {
    throw new Error('Please enter a valid Gemini API key first.');
  }
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const orderedModels = buildOrderedGeminiModels(req.model, true);
  const defaultDelays = [0, 800, 800, 400, 400];

  let lastError: unknown = null;
  let priorityOverloadOrQuotaError: unknown = null;
  const attemptDiagnostics: string[] = [];
  let dropSchema = false;

  for (let i = 0; i < orderedModels.length; i += 1) {
    const model = orderedModels[i];
    const delayMs =
      i === 0
        ? 0
        : typeof req.delayBetweenModelsMs === 'number' && req.delayBetweenModelsMs >= 0
          ? req.delayBetweenModelsMs
          : (defaultDelays[i] ?? 400);
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    const isGemmaModel = model.toLowerCase().startsWith('gemma-');

    for (let schemaRetry = 0; schemaRetry < 2; schemaRetry += 1) {
      const effectivePrompt = isGemmaModel
        ? [
            req.systemInstruction?.trim() ? `[System Instructions]\n${req.systemInstruction.trim()}` : '',
            req.jsonOutput || req.responseSchema
              ? '[Format] Return ONLY valid raw JSON without markdown fences or extra commentary.'
              : '',
            req.prompt,
          ]
            .filter(Boolean)
            .join('\n\n')
        : req.prompt;

      const payload: Record<string, unknown> = {
        contents: [{ role: 'user', parts: [{ text: effectivePrompt }] }],
      };
      if (!isGemmaModel && req.systemInstruction && req.systemInstruction.trim()) {
        payload.systemInstruction = { parts: [{ text: req.systemInstruction.trim() }] };
      }
      const generationConfig: Record<string, unknown> = {};
      if (typeof req.temperature === 'number') {
        generationConfig.temperature = req.temperature;
      }
      if (typeof req.maxOutputTokens === 'number') {
        generationConfig.maxOutputTokens = req.maxOutputTokens;
      }
      if (!isGemmaModel && (req.jsonOutput || req.responseSchema)) {
        generationConfig.responseMimeType = 'application/json';
      }
      if (!isGemmaModel && !dropSchema && req.responseSchema) {
        generationConfig.responseSchema = req.responseSchema;
      }
      if (Object.keys(generationConfig).length > 0) {
        payload.generationConfig = generationConfig;
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 12_000) : null;

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          ...(ctrl ? { signal: ctrl.signal } : {}),
        });

        if (!res.ok) {
          const rawBody = await res.text().catch(() => '');
          let detail = rawBody.slice(0, 220);
          let apiStatus = '';
          try {
            const parsedErr = JSON.parse(rawBody) as { error?: { message?: string; status?: string; code?: number } };
            if (parsedErr?.error?.message) detail = parsedErr.error.message;
            if (parsedErr?.error?.status) apiStatus = parsedErr.error.status;
          } catch {
            // keep rawBody snippet
          }
          const err = new Error(`HTTP ${res.status} ${apiStatus}: ${detail}`.trim());
          lastError = err;
          attemptDiagnostics.push(`${model}:${res.status}`);

          if (res.status === 401 || res.status === 403 || isGeminiAuthError(err)) {
            throw formatGeminiFriendlyError(err, attemptDiagnostics);
          }

          if (
            res.status === 400 &&
            !dropSchema &&
            req.responseSchema &&
            (detail.toLowerCase().includes('schema') || detail.toLowerCase().includes('invalid') || apiStatus === 'INVALID_ARGUMENT')
          ) {
            dropSchema = true;
            continue;
          }

          if (
            res.status === 503 ||
            res.status === 429 ||
            res.status === 500 ||
            res.status === 502 ||
            res.status === 504 ||
            res.status === 404 ||
            isTransientGeminiOverload(err) ||
            isGeminiModelSkipImmediate(err)
          ) {
            if (res.status !== 404 && !priorityOverloadOrQuotaError) {
              priorityOverloadOrQuotaError = err;
            }
            markModelCoolingDown(model);
            break;
          }

          throw formatGeminiFriendlyError(err, attemptDiagnostics);
        }

        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = (data?.candidates?.[0]?.content?.parts || [])
          .map((part) => (typeof part?.text === 'string' ? part.text : ''))
          .join('')
          .trim();

        if (!text) {
          throw new Error('استجابة فارغة من النموذج.');
        }

        markModelHealthy(model);
        return { text, model };
      } catch (err) {
        lastError = err;
        if (isGeminiAuthError(err)) {
          throw formatGeminiFriendlyError(err, attemptDiagnostics);
        }
        if (isNetworkFetchFailure(err)) {
          attemptDiagnostics.push(`${model}:net`);
          if (!priorityOverloadOrQuotaError) {
            priorityOverloadOrQuotaError = err;
          }
          break;
        }
        if (isTransientGeminiOverload(err) || isGeminiModelSkipImmediate(err)) {
          attemptDiagnostics.push(`${model}:retry`);
          if (!priorityOverloadOrQuotaError) {
            priorityOverloadOrQuotaError = err;
          }
          markModelCoolingDown(model);
          break;
        }
        throw formatGeminiFriendlyError(err, attemptDiagnostics);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  throw formatGeminiFriendlyError(priorityOverloadOrQuotaError ?? lastError, attemptDiagnostics);
}

export async function generateContentWithResilientRetry(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'> & {
    model?: string;
  },
) {
  const orderedModels = buildOrderedGeminiModels(request.model);
  let lastError: unknown = null;
  let lastTransientError: unknown = null;
  let dropSchema = false;

  for (let i = 0; i < orderedModels.length; i += 1) {
    const model = orderedModels[i];
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, MODEL_SWITCH_DELAY_MS));
    }
    for (let schemaRetry = 0; schemaRetry < 2; schemaRetry += 1) {
      try {
        const effectiveConfig =
          dropSchema && request.config && typeof request.config === 'object'
            ? (() => {
                const { responseSchema: _omit, ...restConfig } = request.config as Record<string, unknown>;
                return restConfig;
              })()
            : request.config;

        const res = await ai.models.generateContent({
          ...request,
          ...(effectiveConfig ? { config: effectiveConfig } : {}),
          model,
        });
        markModelHealthy(model);
        return res;
      } catch (err) {
        lastError = err;
        if (isGeminiAuthError(err)) {
          throw formatGeminiFriendlyError(err);
        }
        const errText = extractGeminiErrorText(err).toLowerCase();
        if (!dropSchema && request.config && (errText.includes('400') || errText.includes('schema') || errText.includes('invalid_argument'))) {
          dropSchema = true;
          continue;
        }
        if (isTransientGeminiOverload(err) || isGeminiModelSkipImmediate(err)) {
          lastTransientError = err;
          markModelCoolingDown(model);
          break;
        }
        throw formatGeminiFriendlyError(err);
      }
    }
  }
  throw formatGeminiFriendlyError(lastTransientError ?? lastError);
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
    `You are an editorial assistant for an interactive game-maps platform.`,
    `Create ${count} crisp, headline-only game news/update items for "${params.gameName}" (gameId: "${params.gameId}").`,
    `Topic / Focus: ${params.topicPrompt || 'Recent secret locations, treasures, rare vehicles/mounts, and player map guides.'}`,
    `Date: ${today}.`,
    `Translate EVERY title and summary accurately into ALL 5 languages: ar (Arabic), en (English), fr (French), es (Spanish), tr (Turkish).`,
    `Keep titles under 70 characters (punchy headline style) and summaries as a single compact brief note under 95 characters (no long articles). Strictly omit linkUrl and never include external URLs.`,
    `Return valid JSON matching {"items": [{"category": "update|event|promo|secret|guide", "title": {"ar":"","en":"","fr":"","es":"","tr":""}, "summary": {"ar":"","en":"","fr":"","es":"","tr":""}}]}.`,
  ].join('\n');

  const { result, accountUsed } = await runChannelWithServerFallback('news_publish', promptText, {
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
              title: {
                type: Type.OBJECT,
                properties: {
                  ar: { type: Type.STRING },
                  en: { type: Type.STRING },
                  fr: { type: Type.STRING },
                  es: { type: Type.STRING },
                  tr: { type: Type.STRING },
                },
                required: ['ar', 'en', 'fr', 'es', 'tr'],
              },
              summary: {
                type: Type.OBJECT,
                properties: {
                  ar: { type: Type.STRING },
                  en: { type: Type.STRING },
                  fr: { type: Type.STRING },
                  es: { type: Type.STRING },
                  tr: { type: Type.STRING },
                },
                required: ['ar', 'en', 'fr', 'es', 'tr'],
              },
            },
            required: ['category', 'title', 'summary'],
          },
        },
      },
      required: ['items'],
    },
  });

  const parsed = JSON.parse(stripJsonCodeFence(result || '{}')) as {
    items?: Array<Record<string, unknown>>;
  };
  const rawList = Array.isArray(parsed.items) ? parsed.items : [];

  const out: GameNewsItem[] = [];
  rawList.forEach((raw, idx) => {
    const category = ALLOWED_NEWS_CATS.includes(raw.category as NewsCategory)
      ? (raw.category as NewsCategory)
      : 'update';
    const item = normalizeNewsItem(
      {
        id: `ai_${params.gameId}_${Date.now().toString(36)}_${idx}`,
        gameId: params.gameId,
        category,
        title: raw.title as GameNewsItem['title'],
        summary: raw.summary as GameNewsItem['summary'],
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
  recordExternalAiActivity({
    agentChannel: 'news_publish',
    summary: `نشر ${out.length} خبر بـ 5 لغات للعبة ${params.gameName} (${accountUsed})`,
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
    `Return valid JSON with suggestedMarkers (category in secret|treasure|mystery|rare_vehicle|weapon|container_poi) and optional suggestedSources (only well-known HTTPS community map URLs if relevant, otherwise empty array).`,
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
                enum: ['image_url', 'xyz_tiles', 'iframe_embed'],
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
      if (title.length < 2 || !Number.isFinite(rawX) || !Number.isFinite(rawZ)) return null;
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

  const suggestedSources = sanitizeBackupSources(parsed.suggestedSources || []);

  recordExternalAiActivity({
    agentChannel: 'data_secrets',
    summary: `اقتراح ${suggestedMarkers.length} علامة و ${suggestedSources.length} مصدر لخريطة ${params.mapName} (${accountUsed})`,
    content: suggestedMarkers.map((m) => m.title).join(' · '),
    status: 'completed',
  });

  return {
    suggestedMarkers,
    suggestedSources,
  };
}
