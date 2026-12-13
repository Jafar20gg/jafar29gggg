export interface AiGatewayEnv {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  APP_URL?: string;
  [key: string]: unknown;
}

export interface AiGatewayPagesContext {
  request: Request;
  env?: AiGatewayEnv;
}

export interface AiGatewayMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiGatewayRequestBody {
  prompt?: string;
  systemInstruction?: string;
  messages?: AiGatewayMessage[];
  jsonOutput?: boolean;
  temperature?: number;
  maxTokens?: number;
  model?: string;
}

export interface AiGatewaySuccessResponse {
  ok: true;
  text: string;
  reply: string;
  provider: 'gemini' | 'groq' | 'openrouter';
  model: string;
  diagnostics: string[];
}

export interface AiGatewayErrorResponse {
  ok: false;
  error: string;
  code: string;
  diagnostics: string[];
}

export const AI_GATEWAY_OPENROUTER_MODEL = 'openrouter/free';
export const AI_GATEWAY_GROQ_MODEL = 'llama-3.3-70b-versatile';
export const AI_GATEWAY_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
] as const;
export const AI_GATEWAY_TIMEOUT_MS = 30_000;

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin');
  return {
    'Access-Control-Allow-Origin': origin && /^https?:\/\//i.test(origin) ? origin : '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
}

function isPlaceholderSecret(val: string): boolean {
  return (
    val.length < 10 ||
    val.startsWith('__') ||
    val.startsWith('MY_') ||
    val.startsWith('YOUR_') ||
    val.startsWith('PLACEHOLDER') ||
    val === 'undefined' ||
    val === 'null'
  );
}

function readSecret(env: AiGatewayEnv | undefined, key: string): string {
  const fromEnv = env && typeof env[key] === 'string' ? (env[key] as string).trim() : '';
  if (fromEnv && !isPlaceholderSecret(fromEnv)) return fromEnv;
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = (process.env[key] || '').trim();
    if (fromProcess && !isPlaceholderSecret(fromProcess)) return fromProcess;
  }
  return '';
}

function buildMessages(body: AiGatewayRequestBody): {
  systemInstruction: string;
  messages: AiGatewayMessage[];
} {
  const systemParts: string[] = [];
  if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
    systemParts.push(body.systemInstruction.trim());
  }

  const messages: AiGatewayMessage[] = [];
  if (Array.isArray(body.messages)) {
    for (const msg of body.messages) {
      if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
      if (msg.role === 'system') {
        systemParts.push(msg.content.trim());
      } else if (msg.role === 'assistant' || msg.role === 'user') {
        messages.push({ role: msg.role, content: msg.content.trim().slice(0, 8000) });
      }
    }
  }

  if (typeof body.prompt === 'string' && body.prompt.trim()) {
    messages.push({ role: 'user', content: body.prompt.trim().slice(0, 8000) });
  }

  return {
    systemInstruction: systemParts.join('\n\n'),
    messages,
  };
}

async function fetchWithExplicitTimeout(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = AI_GATEWAY_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Upstream timeout after ${timeoutMs}ms`));
  }, timeoutMs);
  try {
    return await fetcher(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiServer(
  apiKey: string,
  systemInstruction: string,
  messages: AiGatewayMessage[],
  jsonOutput: boolean,
  temperature: number,
  maxTokens: number,
  fetcher: typeof fetch,
  diagnostics: string[],
): Promise<{ text: string; model: string } | null> {
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  for (const model of AI_GATEWAY_GEMINI_MODELS) {
    try {
      const res = await fetchWithExplicitTimeout(
        fetcher,
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(systemInstruction
              ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
              : {}),
            contents,
            generationConfig: {
              temperature,
              maxOutputTokens: maxTokens,
              ...(jsonOutput ? { responseMimeType: 'application/json' } : {}),
            },
          }),
        },
        AI_GATEWAY_TIMEOUT_MS,
      );

      if (!res.ok) {
        diagnostics.push(`gemini:${model}:HTTP_${res.status}`);
        continue;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        payload?.candidates?.[0]?.content?.parts
          ?.map((p) => (typeof p?.text === 'string' ? p.text : ''))
          .join('')
          .trim() || '';
      if (text) {
        return { text, model };
      }
      diagnostics.push(`gemini:${model}:EMPTY`);
    } catch (err) {
      diagnostics.push(
        `gemini:${model}:${err instanceof Error ? err.message : 'ERROR'}`,
      );
    }
  }
  return null;
}

async function callGroqServer(
  apiKey: string,
  systemInstruction: string,
  messages: AiGatewayMessage[],
  jsonOutput: boolean,
  temperature: number,
  maxTokens: number,
  fetcher: typeof fetch,
  diagnostics: string[],
): Promise<{ text: string; model: string } | null> {
  const formattedMessages: AiGatewayMessage[] = [
    ...(systemInstruction ? [{ role: 'system' as const, content: systemInstruction }] : []),
    ...messages,
  ];
  try {
    const res = await fetchWithExplicitTimeout(
      fetcher,
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: AI_GATEWAY_GROQ_MODEL,
          messages: formattedMessages,
          temperature,
          max_tokens: maxTokens,
          ...(jsonOutput ? { response_format: { type: 'json_object' } } : {}),
        }),
      },
      AI_GATEWAY_TIMEOUT_MS,
    );

    if (!res.ok) {
      diagnostics.push(`groq:${AI_GATEWAY_GROQ_MODEL}:HTTP_${res.status}`);
      return null;
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload?.choices?.[0]?.message?.content?.trim() || '';
    if (!text) {
      diagnostics.push(`groq:${AI_GATEWAY_GROQ_MODEL}:EMPTY`);
      return null;
    }
    return { text, model: AI_GATEWAY_GROQ_MODEL };
  } catch (err) {
    diagnostics.push(
      `groq:${AI_GATEWAY_GROQ_MODEL}:${err instanceof Error ? err.message : 'ERROR'}`,
    );
    return null;
  }
}

async function discoverFreeOpenRouterFallbackModel(
  apiKey: string,
  fetcher: typeof fetch,
): Promise<string | null> {
  try {
    const res = await fetchWithExplicitTimeout(
      fetcher,
      'https://openrouter.ai/api/v1/models',
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      },
      12_000,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        pricing?: { prompt?: string | number; completion?: string | number };
      }>;
    };
    const match = (data?.data || []).find(
      (item) =>
        typeof item?.id === 'string' &&
        item.id !== AI_GATEWAY_OPENROUTER_MODEL &&
        (item.id.endsWith(':free') ||
          (String(item.pricing?.prompt ?? '') === '0' &&
            String(item.pricing?.completion ?? '') === '0')),
    );
    return match?.id || null;
  } catch {
    return null;
  }
}

async function callOpenRouterServer(
  apiKey: string,
  referer: string,
  systemInstruction: string,
  messages: AiGatewayMessage[],
  jsonOutput: boolean,
  temperature: number,
  maxTokens: number,
  fetcher: typeof fetch,
  diagnostics: string[],
): Promise<{ text: string; model: string } | null> {
  const formattedMessages: AiGatewayMessage[] = [
    ...(systemInstruction ? [{ role: 'system' as const, content: systemInstruction }] : []),
    ...messages,
  ];

  const attemptModel = async (modelId: string): Promise<{ text: string; model: string } | null> => {
    try {
      const res = await fetchWithExplicitTimeout(
        fetcher,
        'https://openrouter.ai/api/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': referer,
            'X-Title': 'Atlas GameNews',
          },
          body: JSON.stringify({
            model: modelId,
            messages: formattedMessages,
            temperature,
            max_tokens: maxTokens,
            ...(jsonOutput ? { response_format: { type: 'json_object' } } : {}),
          }),
        },
        AI_GATEWAY_TIMEOUT_MS,
      );

      if (!res.ok) {
        diagnostics.push(`openrouter:${modelId}:HTTP_${res.status}`);
        return null;
      }

      const payload = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload?.choices?.[0]?.message?.content?.trim() || '';
      if (!text) {
        diagnostics.push(`openrouter:${modelId}:EMPTY`);
        return null;
      }
      return { text, model: payload?.model || modelId };
    } catch (err) {
      diagnostics.push(
        `openrouter:${modelId}:${err instanceof Error ? err.message : 'ERROR'}`,
      );
      return null;
    }
  };

  const primaryResult = await attemptModel(AI_GATEWAY_OPENROUTER_MODEL);
  if (primaryResult) return primaryResult;

  const discoveredModel = await discoverFreeOpenRouterFallbackModel(apiKey, fetcher);
  if (discoveredModel) {
    return attemptModel(discoveredModel);
  }
  return null;
}

export async function handleAiGatewayRequest(
  request: Request,
  env?: AiGatewayEnv,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const headers = corsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }
  if (request.method === 'GET') {
    const hasGemini = Boolean(readSecret(env, 'GEMINI_API_KEY'));
    const hasGroq = Boolean(readSecret(env, 'GROQ_API_KEY'));
    const hasOpenRouter = Boolean(readSecret(env, 'OPENROUTER_API_KEY'));
    return new Response(
      JSON.stringify({
        ok: true,
        available: true,
        serverKeyConfigured: hasGemini || hasGroq || hasOpenRouter,
        providers: {
          gemini: hasGemini,
          groq: hasGroq,
          openrouter: hasOpenRouter,
        },
      }),
      { status: 200, headers },
    );
  }
  if (request.method !== 'POST') {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'Method not allowed. Use POST.',
        code: 'METHOD_NOT_ALLOWED',
        diagnostics: [],
      } satisfies AiGatewayErrorResponse),
      { status: 405, headers },
    );
  }

  let body: AiGatewayRequestBody = {};
  try {
    body = (await request.json()) as AiGatewayRequestBody;
  } catch {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'Invalid JSON request body.',
        code: 'INVALID_JSON',
        diagnostics: [],
      } satisfies AiGatewayErrorResponse),
      { status: 400, headers },
    );
  }

  const { systemInstruction, messages } = buildMessages(body);
  if (messages.length === 0) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'Prompt or messages array with user text is required.',
        code: 'MISSING_PROMPT',
        diagnostics: [],
      } satisfies AiGatewayErrorResponse),
      { status: 400, headers },
    );
  }

  const jsonOutput = Boolean(body.jsonOutput);
  const temperature =
    typeof body.temperature === 'number' && Number.isFinite(body.temperature)
      ? Math.min(1.5, Math.max(0, body.temperature))
      : 0.25;
  const maxTokens =
    typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens)
      ? Math.min(8192, Math.max(64, Math.round(body.maxTokens)))
      : 2048;

  const geminiKey = readSecret(env, 'GEMINI_API_KEY');
  const groqKey = readSecret(env, 'GROQ_API_KEY');
  const openRouterKey = readSecret(env, 'OPENROUTER_API_KEY');

  if (!geminiKey && !groqKey && !openRouterKey) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'No server AI provider keys configured (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY).',
        code: 'NO_PROVIDER_KEYS',
        diagnostics: ['env:no_keys'],
      } satisfies AiGatewayErrorResponse),
      { status: 503, headers },
    );
  }

  const diagnostics: string[] = [];

  // 1) Primary: Gemini
  if (geminiKey) {
    const res = await callGeminiServer(
      geminiKey,
      systemInstruction,
      messages,
      jsonOutput,
      temperature,
      maxTokens,
      fetcher,
      diagnostics,
    );
    if (res) {
      return new Response(
        JSON.stringify({
          ok: true,
          text: res.text,
          reply: res.text,
          provider: 'gemini',
          model: res.model,
          diagnostics,
        } satisfies AiGatewaySuccessResponse),
        { status: 200, headers },
      );
    }
  } else {
    diagnostics.push('gemini:skipped_no_key');
  }

  // 2) Secondary: Groq
  if (groqKey) {
    const res = await callGroqServer(
      groqKey,
      systemInstruction,
      messages,
      jsonOutput,
      temperature,
      maxTokens,
      fetcher,
      diagnostics,
    );
    if (res) {
      return new Response(
        JSON.stringify({
          ok: true,
          text: res.text,
          reply: res.text,
          provider: 'groq',
          model: res.model,
          diagnostics,
        } satisfies AiGatewaySuccessResponse),
        { status: 200, headers },
      );
    }
  } else {
    diagnostics.push('groq:skipped_no_key');
  }

  // 3) Tertiary: OpenRouter (openrouter/free)
  if (openRouterKey) {
    const referer =
      request.headers.get('origin') ||
      readSecret(env, 'APP_URL') ||
      'https://atlas-gamenews.pages.dev';
    const res = await callOpenRouterServer(
      openRouterKey,
      referer,
      systemInstruction,
      messages,
      jsonOutput,
      temperature,
      maxTokens,
      fetcher,
      diagnostics,
    );
    if (res) {
      return new Response(
        JSON.stringify({
          ok: true,
          text: res.text,
          reply: res.text,
          provider: 'openrouter',
          model: res.model,
          diagnostics,
        } satisfies AiGatewaySuccessResponse),
        { status: 200, headers },
      );
    }
  } else {
    diagnostics.push('openrouter:skipped_no_key');
  }

  return new Response(
    JSON.stringify({
      ok: false,
      error: `All server AI providers failed (${diagnostics.join(' | ')})`,
      code: 'ALL_PROVIDERS_FAILED',
      diagnostics,
    } satisfies AiGatewayErrorResponse),
    { status: 502, headers },
  );
}

export async function onRequestOptions(context: AiGatewayPagesContext): Promise<Response> {
  return handleAiGatewayRequest(context.request, context.env);
}

export async function onRequestGet(context: AiGatewayPagesContext): Promise<Response> {
  return handleAiGatewayRequest(context.request, context.env);
}

export async function onRequestPost(context: AiGatewayPagesContext): Promise<Response> {
  return handleAiGatewayRequest(context.request, context.env);
}
