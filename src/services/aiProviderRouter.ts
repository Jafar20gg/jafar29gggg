import {
  extractHttpStatusFromError,
  formatGeminiFriendlyError,
  generateGeminiRestContent,
} from './geminiAdminService';

export type AiProviderId =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'anthropic'
  | 'xai'
  | 'openai';

export interface AiProviderMeta {
  id: AiProviderId;
  labelAr: string;
  labelEn: string;
  shortLabel: string;
  badgeClass: string;
}

export const AI_PROVIDER_META: Record<AiProviderId, AiProviderMeta> = {
  gemini: {
    id: 'gemini',
    labelAr: 'Google Gemini',
    labelEn: 'Google Gemini',
    shortLabel: 'Gemini',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  groq: {
    id: 'groq',
    labelAr: 'Groq',
    labelEn: 'Groq',
    shortLabel: 'Groq',
    badgeClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  },
  openrouter: {
    id: 'openrouter',
    labelAr: 'OpenRouter',
    labelEn: 'OpenRouter',
    shortLabel: 'OpenRouter',
    badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  },
  anthropic: {
    id: 'anthropic',
    labelAr: 'Anthropic Claude',
    labelEn: 'Anthropic Claude',
    shortLabel: 'Claude',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  xai: {
    id: 'xai',
    labelAr: 'xAI Grok',
    labelEn: 'xAI Grok',
    shortLabel: 'Grok',
    badgeClass: 'border-slate-400/40 bg-slate-500/20 text-slate-200',
  },
  openai: {
    id: 'openai',
    labelAr: 'OpenAI',
    labelEn: 'OpenAI',
    shortLabel: 'OpenAI',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
};

/**
 * Auto-detects the AI provider strictly from the API key prefix without exposing the key:
 * - `AIza...`   -> gemini
 * - `gsk_...`   -> groq
 * - `sk-or-...` -> openrouter
 * - `sk-ant-...`-> anthropic
 * - `xai-...`   -> xai
 * - `sk-...`    -> openai
 */
export function detectAiProviderFromKey(apiKey: string): AiProviderId {
  const clean = (apiKey || '').trim();
  if (clean.startsWith('AIza')) return 'gemini';
  if (clean.startsWith('gsk_')) return 'groq';
  if (clean.startsWith('sk-or-')) return 'openrouter';
  if (clean.startsWith('sk-ant-')) return 'anthropic';
  if (clean.startsWith('xai-')) return 'xai';
  if (clean.startsWith('sk-')) return 'openai';
  return 'gemini';
}

export function isKnownAiProviderPrefix(apiKey: string): boolean {
  const clean = (apiKey || '').trim();
  return (
    clean.startsWith('AIza') ||
    clean.startsWith('gsk_') ||
    clean.startsWith('sk-or-') ||
    clean.startsWith('sk-ant-') ||
    clean.startsWith('xai-') ||
    clean.startsWith('sk-')
  );
}

export function getAiProviderMeta(provider: AiProviderId): AiProviderMeta {
  return AI_PROVIDER_META[provider] || AI_PROVIDER_META.gemini;
}

export interface CallSingleKeyProviderParams {
  apiKey: string;
  provider?: AiProviderId;
  prompt: string;
  systemInstruction?: string;
  model?: string;
  jsonOutput?: boolean;
  responseSchema?: unknown;
}

export interface CallSingleKeyProviderResult {
  text: string;
  provider: AiProviderId;
  model: string;
}

async function discoverFreeOpenRouterBackupModel(apiKey: string): Promise<string | null> {
  if (typeof fetch !== 'function') return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(new Error('OpenRouter models lookup timed out after 10000ms')), 10_000) : null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      data?: Array<{
        id?: string;
        pricing?: { prompt?: string | number; completion?: string | number };
      }>;
    };
    const match = (payload?.data || []).find(
      (item) =>
        typeof item?.id === 'string' &&
        item.id !== 'openrouter/free' &&
        (item.id.endsWith(':free') ||
          (String(item.pricing?.prompt ?? '') === '0' &&
            String(item.pricing?.completion ?? '') === '0')),
    );
    return match?.id || null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callOpenAiCompatibleEndpoint(params: {
  provider: AiProviderId;
  providerLabel: string;
  endpoint: string;
  apiKey: string;
  models: string[];
  prompt: string;
  systemInstruction?: string;
  jsonOutput?: boolean;
  extraHeaders?: Record<string, string>;
}): Promise<CallSingleKeyProviderResult> {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const sysParts = [
    params.systemInstruction?.trim() || '',
    params.jsonOutput
      ? 'Return ONLY valid raw JSON without markdown fences or extra commentary.'
      : '',
  ].filter(Boolean);

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (sysParts.length > 0) {
    messages.push({ role: 'system', content: sysParts.join('\n\n') });
  }
  messages.push({ role: 'user', content: params.prompt });

  let lastErr: Error = new Error(`${params.providerLabel}: تعذر الحصول على استجابة.`);
  const diagnostics: string[] = [];
  const timeoutMs = params.provider === 'openrouter' ? 30_000 : 25_000;
  const modelQueue = [...params.models];
  let triedDynamicOpenRouterBackup = false;

  for (let idx = 0; idx < modelQueue.length; idx += 1) {
    const model = modelQueue[idx];
    let useJsonFormat = Boolean(params.jsonOutput);
    for (let fmtAttempt = 0; fmtAttempt < 2; fmtAttempt += 1) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl
        ? setTimeout(
            () => ctrl.abort(new Error(`Request timed out after ${timeoutMs}ms`)),
            timeoutMs,
          )
        : null;

      try {
        const res = await fetch(params.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.apiKey.trim()}`,
            ...(params.extraHeaders || {}),
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 0.2,
            ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
          }),
          ...(ctrl ? { signal: ctrl.signal } : {}),
        });

        if (!res.ok) {
          const rawBody = await res.text().catch(() => '');
          let detail = rawBody.slice(0, 200) || res.statusText || 'Request failed';
          try {
            const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
            if (parsed?.error?.message) detail = parsed.error.message.trim();
          } catch {
            // keep snippet
          }
          diagnostics.push(`${model} -> HTTP ${res.status}: ${detail.slice(0, 90)}`);
          lastErr = new Error(
            `${params.providerLabel} (HTTP ${res.status}): ${detail} [${diagnostics.join(' | ')}]`,
          );

          if (res.status === 400 && useJsonFormat) {
            useJsonFormat = false;
            continue;
          }
          if (res.status === 401 || res.status === 403 || res.status === 400) {
            throw lastErr;
          }
          // For 404, 429, 500, 502, 503, 504 try next model immediately
          break;
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (!text) {
          diagnostics.push(`${model} -> Empty reply`);
          lastErr = new Error(`${params.providerLabel} returned an empty reply (${model}).`);
          break;
        }

        return {
          text,
          provider: params.provider,
          model,
        };
      } catch (err) {
        if (err === lastErr && /HTTP (400|401|403)/.test(lastErr.message)) {
          throw lastErr;
        }
        const msg = err instanceof Error ? err.message : String(err);
        diagnostics.push(`${model} -> ${msg.slice(0, 90)}`);
        lastErr = new Error(
          `${params.providerLabel}: ${msg} [${diagnostics.join(' | ')}]`,
        );
        break;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    if (
      params.provider === 'openrouter' &&
      idx === modelQueue.length - 1 &&
      !triedDynamicOpenRouterBackup
    ) {
      triedDynamicOpenRouterBackup = true;
      const backupModel = await discoverFreeOpenRouterBackupModel(params.apiKey);
      if (backupModel && !modelQueue.includes(backupModel)) {
        modelQueue.push(backupModel);
      }
    }
  }

  throw lastErr;
}

async function callAnthropicEndpoint(params: {
  apiKey: string;
  model: string;
  prompt: string;
  systemInstruction?: string;
  jsonOutput?: boolean;
}): Promise<CallSingleKeyProviderResult> {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const sysText = [
    params.systemInstruction?.trim() || '',
    params.jsonOutput
      ? 'Return ONLY valid raw JSON without markdown fences or extra commentary.'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl
    ? setTimeout(() => ctrl.abort(new Error('Anthropic request timed out after 30000ms')), 30_000)
    : null;

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: 2048,
        ...(sysText ? { system: sysText } : {}),
        messages: [{ role: 'user', content: params.prompt }],
      }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });

    if (!res.ok) {
      const rawBody = await res.text().catch(() => '');
      let detail = rawBody.slice(0, 200) || res.statusText || 'Request failed';
      try {
        const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
        if (parsed?.error?.message) detail = parsed.error.message.trim();
      } catch {
        // keep snippet
      }
      throw new Error(`Anthropic Claude (HTTP ${res.status}): ${detail}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (data?.content || [])
      .map((block) => (typeof block?.text === 'string' ? block.text : ''))
      .join('')
      .trim();

    if (!text) {
      throw new Error('Anthropic Claude returned an empty reply.');
    }

    return {
      text,
      provider: 'anthropic',
      model: params.model,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Executes a prompt against a single API key by automatically routing to the matching provider:
 * - Gemini (`AIza`) -> /api/gemini/generate (server-side Gemini SDK)
 * - Groq (`gsk_`) -> api.groq.com/openai/v1/chat/completions
 * - OpenRouter (`sk-or-`) -> openrouter.ai/api/v1/chat/completions
 * - OpenAI (`sk-`) -> api.openai.com/v1/chat/completions
 * - xAI Grok (`xai-`) -> api.x.ai/v1/chat/completions
 * - Anthropic Claude (`sk-ant-`) -> api.anthropic.com/v1/messages
 */
export async function callSingleKeyByProvider(
  params: CallSingleKeyProviderParams,
): Promise<CallSingleKeyProviderResult> {
  const cleanKey = (params.apiKey || '').trim();
  if (cleanKey.length < 10) {
    throw new Error('يرجى إدخال مفتاح API صالح أولاً.');
  }

  const provider = params.provider || detectAiProviderFromKey(cleanKey);

  if (provider === 'gemini') {
    const res = await generateGeminiRestContent({
      apiKey: cleanKey,
      model: params.model,
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      jsonOutput: params.jsonOutput,
      responseSchema: params.responseSchema,
    });
    return {
      text: res.text,
      provider: 'gemini',
      model: res.model,
    };
  }

  if (provider === 'groq') {
    return callOpenAiCompatibleEndpoint({
      provider: 'groq',
      providerLabel: 'Groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: cleanKey,
      models: ['llama-3.3-70b-versatile', 'openai/gpt-oss-20b'],
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      jsonOutput: params.jsonOutput,
    });
  }

  if (provider === 'openrouter') {
    const referer =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://atlas-gamenews.pages.dev';
    const extraHeaders: Record<string, string> = {
      'HTTP-Referer': referer,
      'X-Title': 'Atlas GameNews',
    };
    return callOpenAiCompatibleEndpoint({
      provider: 'openrouter',
      providerLabel: 'OpenRouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: cleanKey,
      models: ['openrouter/free'],
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      jsonOutput: params.jsonOutput,
      extraHeaders,
    });
  }

  if (provider === 'openai') {
    return callOpenAiCompatibleEndpoint({
      provider: 'openai',
      providerLabel: 'OpenAI',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      apiKey: cleanKey,
      models: ['gpt-4o-mini'],
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      jsonOutput: params.jsonOutput,
    });
  }

  if (provider === 'xai') {
    return callOpenAiCompatibleEndpoint({
      provider: 'xai',
      providerLabel: 'xAI Grok',
      endpoint: 'https://api.x.ai/v1/chat/completions',
      apiKey: cleanKey,
      models: ['grok-3-mini'],
      prompt: params.prompt,
      systemInstruction: params.systemInstruction,
      jsonOutput: params.jsonOutput,
    });
  }

  return callAnthropicEndpoint({
    apiKey: cleanKey,
    model: 'claude-3-5-haiku-latest',
    prompt: params.prompt,
    systemInstruction: params.systemInstruction,
    jsonOutput: params.jsonOutput,
  });
}

export function formatMultiProviderError(err: unknown, provider?: AiProviderId): Error {
  if (!provider || provider === 'gemini') {
    return formatGeminiFriendlyError(err);
  }
  if (err instanceof Error) {
    const code = extractHttpStatusFromError(err);
    if (code && !err.message.includes(`HTTP ${code}`)) {
      return new Error(`${getAiProviderMeta(provider).labelEn} (HTTP ${code}): ${err.message}`);
    }
    return err;
  }
  return new Error(`${getAiProviderMeta(provider).labelEn}: ${String(err)}`);
}
