import { GoogleGenAI, type Schema } from '@google/genai';

export const GEMINI_OFFICIAL_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-4-hydrogen',
] as const;

export const GEMINI_RESCUE_MODEL_CHAIN = [
  'gemini-2.5-pro',
  'gemma-3-27b-it',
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
  'gemini-pro',
  'gemini-pro-vision',
]);

const MODEL_COOLDOWN_MS = 45_000;
const MODEL_SWITCH_DELAY_MS = 200;
const modelCooldownUntil = new Map<string, number>();
let lastHealthyModel: string | null = null;

export function sanitizeServerSecretKey(raw?: string | null): string {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (clean.length < 10) return '';
  if (
    clean.startsWith('__') ||
    clean.startsWith('MY_') ||
    clean.startsWith('YOUR_') ||
    clean.startsWith('PLACEHOLDER') ||
    clean === 'undefined' ||
    clean === 'null'
  ) {
    return '';
  }
  return clean;
}

export function normalizeServerGeminiModelId(model?: string): string {
  const clean = (model || '').trim();
  if (!clean || clean === 'auto' || DEPRECATED_OR_EXPERIMENTAL_MODELS.has(clean)) {
    return GEMINI_OFFICIAL_MODEL_CHAIN[0];
  }
  return clean;
}

export function resetServerGeminiModelHealthCache(): void {
  modelCooldownUntil.clear();
  lastHealthyModel = null;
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

export function createServerGeminiClient(apiKeyOverride?: string): GoogleGenAI | null {
  const apiKey =
    sanitizeServerSecretKey(apiKeyOverride) ||
    sanitizeServerSecretKey(process.env.GEMINI_API_KEY);
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorText(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function extractHttpStatusFromServerError(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const rec = err as { status?: unknown; code?: unknown };
    if (typeof rec.status === 'number' && rec.status >= 400 && rec.status <= 599) {
      return rec.status;
    }
    if (typeof rec.code === 'number' && rec.code >= 400 && rec.code <= 599) {
      return rec.code;
    }
  }
  const raw = extractErrorText(err);
  const m =
    raw.match(/\bHTTP\s+(4\d\d|5\d\d)\b/i) ||
    raw.match(/"code"\s*:\s*(4\d\d|5\d\d)/i) ||
    raw.match(/\bstatus\s*[:=]\s*(4\d\d|5\d\d)\b/i) ||
    raw.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  if (m && m[1]) return Number(m[1]);
  return null;
}

function isAuthFailure(err: unknown): boolean {
  const code = extractHttpStatusFromServerError(err);
  if (code === 401 || code === 403) return true;
  const lower = extractErrorText(err).toLowerCase();
  return (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  );
}

function isTransientOverload(err: unknown): boolean {
  const code = extractHttpStatusFromServerError(err);
  if (code === 400 || code === 401 || code === 403 || code === 404 || code === 429) {
    return false;
  }
  const lower = extractErrorText(err).toLowerCase();
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('invalid_argument') ||
    lower.includes('not_found') ||
    lower.includes('not found')
  ) {
    return false;
  }
  return (
    code === 503 ||
    code === 500 ||
    code === 502 ||
    code === 504 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily') ||
    lower.includes('timeout') ||
    lower.includes('econnreset')
  );
}

function isSkipImmediate(err: unknown): boolean {
  const code = extractHttpStatusFromServerError(err);
  if (code === 404 || code === 429) return true;
  const lower = extractErrorText(err).toLowerCase();
  return (
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('not found') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  );
}

export function buildOrderedServerGeminiModels(
  requested?: string,
  includeDeepRescue = true,
): string[] {
  const requestedModel = normalizeServerGeminiModelId(requested);
  const pool = includeDeepRescue
    ? [...GEMINI_OFFICIAL_MODEL_CHAIN, ...GEMINI_RESCUE_MODEL_CHAIN]
    : [...GEMINI_OFFICIAL_MODEL_CHAIN];
  const allCandidates = Array.from(new Set([requestedModel, ...pool]));
  const healthy = allCandidates.filter((m) => !isModelCoolingDown(m));
  const cooling = allCandidates.filter((m) => isModelCoolingDown(m));
  const ordered = [...healthy, ...cooling];

  if (lastHealthyModel && ordered.includes(lastHealthyModel) && isModelCoolingDown(requestedModel)) {
    const idx = ordered.indexOf(lastHealthyModel);
    if (idx > 0) {
      ordered.splice(idx, 1);
      ordered.unshift(lastHealthyModel);
    }
  }
  return ordered;
}

export interface ServerGeminiContentTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export interface ServerGeminiGenerateParams {
  apiKey?: string;
  model?: string;
  prompt?: string;
  contents?: string | ServerGeminiContentTurn[];
  systemInstruction?: string;
  jsonOutput?: boolean;
  responseSchema?: Schema | Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  delayBetweenModelsMs?: number;
  includeDeepRescue?: boolean;
  lang?: 'ar' | 'en';
}

export interface ServerGeminiGenerateResult {
  text: string;
  model: string;
  diagnostics: string[];
}

export class ServerGeminiError extends Error {
  status: number;
  code: string;
  diagnostics: string[];

  constructor(message: string, status: number, code: string, diagnostics: string[] = []) {
    super(message);
    this.name = 'ServerGeminiError';
    this.status = status;
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

export function classifyServerGeminiError(
  err: unknown,
  diagnostics: string[] = [],
  lang: 'ar' | 'en' = 'ar',
): ServerGeminiError {
  if (err instanceof ServerGeminiError) return err;

  const rawMessage = extractErrorText(err);
  const lower = rawMessage.toLowerCase();
  const parsedCode = extractHttpStatusFromServerError(err);

  let status = parsedCode ?? 500;
  let code = 'GEMINI_ERROR';

  if (isAuthFailure(err)) {
    status = parsedCode === 401 ? 401 : 403;
    code = parsedCode === 401 ? 'BAD_KEY' : 'PERMISSION_DENIED';
  } else if (parsedCode === 400 || lower.includes('invalid_argument')) {
    status = 400;
    code = lower.includes('api key') || lower.includes('api_key') ? 'BAD_KEY' : 'INVALID_ARGUMENT';
  } else if (parsedCode === 404 || lower.includes('not_found') || lower.includes('not found')) {
    status = 404;
    code = 'MODEL_NOT_FOUND';
  } else if (parsedCode === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    status = 429;
    code = 'RATE_LIMITED';
  } else if (isTransientOverload(err)) {
    status = 503;
    code = 'UNAVAILABLE';
  }

  const diagSuffix =
    diagnostics.length > 0
      ? ` [${diagnostics.join(' | ')}]`
      : rawMessage
        ? ` (${rawMessage.slice(0, 160)})`
        : '';

  const message =
    status === 401 || status === 403
      ? lang === 'ar'
        ? `مفتاح Gemini API غير صالح أو يفتقر للصلاحية (HTTP ${status}).${diagSuffix}`
        : `Gemini API key is invalid or lacks permission (HTTP ${status}).${diagSuffix}`
      : status === 400
        ? lang === 'ar'
          ? `رفض Google الطلب بسبب صيغة البيانات أو المفتاح (HTTP 400).${diagSuffix}`
          : `Google rejected the request payload or API key (HTTP 400).${diagSuffix}`
        : status === 404
          ? lang === 'ar'
            ? `النموذج المطلوب غير متاح لهذا المفتاح في Google (HTTP 404).${diagSuffix}`
            : `Requested Gemini model was not found for this key (HTTP 404).${diagSuffix}`
          : status === 429
            ? lang === 'ar'
              ? `تم تجاوز حد الطلبات المؤقت (429). يرجى المحاولة بعد قليل.${diagSuffix}`
              : `Rate limit exceeded (429). Please retry shortly.${diagSuffix}`
            : status === 503
              ? lang === 'ar'
                ? `خادم الذكاء الاصطناعي مزدحم مؤقتاً (503). أعد المحاولة بعد ثوانٍ.${diagSuffix}`
                : `AI service is temporarily experiencing high demand (503). Please retry shortly.${diagSuffix}`
              : `${rawMessage}${diagSuffix}`;

  return new ServerGeminiError(message, status, code, diagnostics);
}

/**
 * Shared resilient runner around GoogleGenAI.models.generateContent.
 * Handles model fallback chains, schema/systemInstruction compatibility retries,
 * and strict HTTP status preservation.
 */
export async function generateContentWithResilientRetry(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'> & {
    model?: string;
    delayBetweenModelsMs?: number;
    includeDeepRescue?: boolean;
  },
) {
  const orderedModels = buildOrderedServerGeminiModels(
    request.model,
    request.includeDeepRescue ?? false,
  );
  const switchDelay =
    typeof request.delayBetweenModelsMs === 'number' && request.delayBetweenModelsMs >= 0
      ? request.delayBetweenModelsMs
      : MODEL_SWITCH_DELAY_MS;

  let lastError: unknown = null;
  let lastNon404Error: unknown = null;
  const diagnostics: string[] = [];
  let dropSchema = false;

  for (let i = 0; i < orderedModels.length; i += 1) {
    const model = orderedModels[i];
    if (i > 0 && switchDelay > 0) {
      await new Promise((resolve) => setTimeout(resolve, switchDelay));
    }
    const isGemma = model.toLowerCase().startsWith('gemma-');

    for (let compatRetry = 0; compatRetry < 2; compatRetry += 1) {
      try {
        const baseConfig =
          request.config && typeof request.config === 'object'
            ? { ...(request.config as Record<string, unknown>) }
            : {};

        let effectiveContents = request.contents;

        if (isGemma) {
          const sysText =
            typeof baseConfig.systemInstruction === 'string'
              ? baseConfig.systemInstruction.trim()
              : '';
          delete baseConfig.systemInstruction;
          delete baseConfig.responseMimeType;
          delete baseConfig.responseSchema;
          if (sysText && typeof effectiveContents === 'string') {
            effectiveContents = `[System Instructions]\n${sysText}\n\n${effectiveContents}`;
          }
        } else if (dropSchema) {
          delete baseConfig.responseSchema;
        }

        const res = await ai.models.generateContent({
          contents: effectiveContents,
          ...(Object.keys(baseConfig).length > 0 ? { config: baseConfig } : {}),
          model,
        });
        markModelHealthy(model);
        return res;
      } catch (err) {
        lastError = err;
        const msg = extractErrorText(err);
        diagnostics.push(`${model} -> ${msg.slice(0, 90)}`);

        if (isAuthFailure(err)) {
          throw classifyServerGeminiError(err, diagnostics);
        }

        const lowerMsg = msg.toLowerCase();
        const code = extractHttpStatusFromServerError(err);
        if (
          !dropSchema &&
          request.config &&
          (code === 400 || lowerMsg.includes('schema') || lowerMsg.includes('invalid_argument'))
        ) {
          if (lowerMsg.includes('api key') || lowerMsg.includes('api_key')) {
            throw classifyServerGeminiError(err, diagnostics);
          }
          dropSchema = true;
          continue;
        }

        if (isTransientOverload(err) || isSkipImmediate(err)) {
          if (code !== 404) {
            lastNon404Error = err;
          }
          markModelCoolingDown(model);
          break;
        }

        throw classifyServerGeminiError(err, diagnostics);
      }
    }
  }

  throw classifyServerGeminiError(lastNon404Error ?? lastError, diagnostics);
}

export async function generateServerGeminiContent(
  params: ServerGeminiGenerateParams & { clientOverride?: GoogleGenAI },
): Promise<ServerGeminiGenerateResult> {
  const ai = params.clientOverride ?? createServerGeminiClient(params.apiKey);
  if (!ai) {
    throw new ServerGeminiError(
      params.lang === 'en'
        ? 'GEMINI_API_KEY is not configured in server Secrets.'
        : 'مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم (Secrets).',
      503,
      'MISSING_SERVER_KEY',
    );
  }

  const normalizedContents: string | ServerGeminiContentTurn[] =
    Array.isArray(params.contents) && params.contents.length > 0
      ? params.contents
      : typeof params.contents === 'string' && params.contents.trim()
        ? params.contents.trim()
        : (params.prompt || '').trim();

  if (
    !normalizedContents ||
    (Array.isArray(normalizedContents) && normalizedContents.length === 0)
  ) {
    throw new ServerGeminiError(
      params.lang === 'en' ? 'Prompt or contents is required.' : 'النص أو المحتوى مطلوب.',
      400,
      'MISSING_PROMPT',
    );
  }

  const orderedModels = buildOrderedServerGeminiModels(
    params.model,
    params.includeDeepRescue ?? true,
  );
  const switchDelay =
    typeof params.delayBetweenModelsMs === 'number' && params.delayBetweenModelsMs >= 0
      ? params.delayBetweenModelsMs
      : MODEL_SWITCH_DELAY_MS;

  let lastError: unknown = null;
  let lastNon404Error: unknown = null;
  const diagnostics: string[] = [];
  let dropSchema = false;
  let foldSystemInstruction = false;

  for (let i = 0; i < orderedModels.length; i += 1) {
    const model = orderedModels[i];
    if (i > 0 && switchDelay > 0) {
      await new Promise((resolve) => setTimeout(resolve, switchDelay));
    }

    const isGemmaModel = model.toLowerCase().startsWith('gemma-');

    for (let compatRetry = 0; compatRetry < 2; compatRetry += 1) {
      const shouldFold = isGemmaModel || foldSystemInstruction;
      const sysText = params.systemInstruction?.trim() || '';

      let effectiveContents: string | ServerGeminiContentTurn[] = normalizedContents;
      if (shouldFold) {
        const prefixParts = [
          sysText ? `[System Instructions]\n${sysText}` : '',
          params.jsonOutput || params.responseSchema
            ? '[Format] Return ONLY valid raw JSON without markdown fences or extra commentary.'
            : '',
        ].filter(Boolean);

        if (prefixParts.length > 0) {
          const prefix = `${prefixParts.join('\n\n')}\n\n`;
          if (typeof normalizedContents === 'string') {
            effectiveContents = `${prefix}${normalizedContents}`;
          } else {
            effectiveContents = normalizedContents.map((turn, idx) =>
              idx === 0 && turn.role === 'user'
                ? {
                    ...turn,
                    parts: [{ text: `${prefix}${turn.parts.map((p) => p.text).join('\n')}` }],
                  }
                : turn,
            );
          }
        }
      }

      const config: Record<string, unknown> = {};
      if (!shouldFold && sysText) {
        config.systemInstruction = sysText;
      }
      if (typeof params.temperature === 'number') {
        config.temperature = params.temperature;
      }
      if (typeof params.maxOutputTokens === 'number') {
        config.maxOutputTokens = params.maxOutputTokens;
      }
      if (!isGemmaModel && (params.jsonOutput || params.responseSchema)) {
        config.responseMimeType = 'application/json';
      }
      if (!isGemmaModel && !dropSchema && params.responseSchema) {
        config.responseSchema = params.responseSchema;
      }

      try {
        const response = await ai.models.generateContent({
          model,
          contents: effectiveContents,
          ...(Object.keys(config).length > 0 ? { config } : {}),
        });

        const text = response.text?.trim();
        if (!text) {
          throw new Error(
            params.lang === 'en'
              ? 'Model returned an empty response.'
              : 'أرجع النموذج استجابة فارغة، يرجى إعادة المحاولة.',
          );
        }

        markModelHealthy(model);
        return { text, model, diagnostics };
      } catch (err) {
        lastError = err;
        const msg = extractErrorText(err);
        const code = extractHttpStatusFromServerError(err);
        diagnostics.push(`${model} -> ${code ? `HTTP ${code}: ` : ''}${msg.slice(0, 90)}`);

        if (isAuthFailure(err)) {
          throw classifyServerGeminiError(err, diagnostics, params.lang);
        }

        const lowerDetail = msg.toLowerCase();
        if (code === 400 || lowerDetail.includes('invalid_argument')) {
          if (!dropSchema && params.responseSchema && (lowerDetail.includes('schema') || lowerDetail.includes('response_schema'))) {
            dropSchema = true;
            continue;
          }
          if (!foldSystemInstruction && sysText && (lowerDetail.includes('system') || lowerDetail.includes('instruction') || lowerDetail.includes('developer'))) {
            foldSystemInstruction = true;
            continue;
          }
          if (lowerDetail.includes('api key') || lowerDetail.includes('api_key')) {
            throw classifyServerGeminiError(err, diagnostics, params.lang);
          }
          lastNon404Error = err;
          break;
        }

        if (code === 404 || lowerDetail.includes('not_found') || lowerDetail.includes('not found')) {
          markModelCoolingDown(model);
          break;
        }

        if (isTransientOverload(err) || isSkipImmediate(err)) {
          lastNon404Error = err;
          markModelCoolingDown(model);
          break;
        }

        throw classifyServerGeminiError(err, diagnostics, params.lang);
      }
    }
  }

  throw classifyServerGeminiError(lastNon404Error ?? lastError, diagnostics, params.lang);
}

export async function* streamServerGeminiContent(
  params: ServerGeminiGenerateParams,
): AsyncGenerator<{ text: string; model: string }, void, unknown> {
  const ai = createServerGeminiClient(params.apiKey);
  if (!ai) {
    throw new ServerGeminiError(
      params.lang === 'en'
        ? 'GEMINI_API_KEY is not configured in server Secrets.'
        : 'مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم (Secrets).',
      503,
      'MISSING_SERVER_KEY',
    );
  }

  const normalizedContents: string | ServerGeminiContentTurn[] =
    Array.isArray(params.contents) && params.contents.length > 0
      ? params.contents
      : typeof params.contents === 'string' && params.contents.trim()
        ? params.contents.trim()
        : (params.prompt || '').trim();

  if (!normalizedContents) {
    throw new ServerGeminiError('Prompt or contents is required.', 400, 'MISSING_PROMPT');
  }

  const orderedModels = buildOrderedServerGeminiModels(params.model, false);
  const diagnostics: string[] = [];
  let lastError: unknown = null;

  for (const model of orderedModels) {
    try {
      const config: Record<string, unknown> = {};
      if (params.systemInstruction?.trim()) {
        config.systemInstruction = params.systemInstruction.trim();
      }
      if (typeof params.temperature === 'number') {
        config.temperature = params.temperature;
      }
      if (typeof params.maxOutputTokens === 'number') {
        config.maxOutputTokens = params.maxOutputTokens;
      }
      const stream = await ai.models.generateContentStream({
        model,
        contents: normalizedContents,
        ...(Object.keys(config).length > 0 ? { config } : {}),
      });
      for await (const chunk of stream) {
        const piece = chunk.text;
        if (piece) {
          yield { text: piece, model };
        }
      }
      markModelHealthy(model);
      return;
    } catch (err) {
      lastError = err;
      diagnostics.push(`${model} -> ${extractErrorText(err).slice(0, 90)}`);
      if (isAuthFailure(err)) {
        throw classifyServerGeminiError(err, diagnostics, params.lang);
      }
      markModelCoolingDown(model);
    }
  }

  throw classifyServerGeminiError(lastError, diagnostics, params.lang);
}
