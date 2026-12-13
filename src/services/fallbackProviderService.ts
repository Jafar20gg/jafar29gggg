export type BackupAiProvider = 'groq' | 'openrouter';

export interface BackupProviderConfig {
  provider: BackupAiProvider;
  apiKey: string;
  model?: string;
  enabled: boolean;
  requestsCount: number;
  lastError?: string;
  lastSuccessAtMs?: number;
  lastUsedModel?: string;
}

const BACKUP_PROVIDER_STORAGE_KEY = 'owner_backup_ai_provider_v1';
export const BACKUP_PROVIDER_EVENT = 'atlas:backup-provider-updated';

export const GROQ_FREE_MODELS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
] as const;

export const OPENROUTER_FREE_MODELS = [
  'openrouter/free',
] as const;

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function detectBackupProviderFromKey(key: string): BackupAiProvider | null {
  const clean = (key || '').trim();
  if (clean.startsWith('gsk_')) return 'groq';
  if (clean.startsWith('sk-or-')) return 'openrouter';
  return null;
}

export function loadBackupProviderConfig(): BackupProviderConfig | null {
  try {
    const raw = getSafeStorage()?.getItem(BACKUP_PROVIDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BackupProviderConfig>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.apiKey !== 'string') {
      return null;
    }
    const apiKey = parsed.apiKey.trim();
    if (apiKey.length < 10) return null;
    const provider: BackupAiProvider =
      parsed.provider === 'openrouter' ? 'openrouter' : 'groq';
    return {
      provider,
      apiKey,
      ...(typeof parsed.model === 'string' && parsed.model.trim()
        ? { model: parsed.model.trim().slice(0, 120) }
        : {}),
      enabled: parsed.enabled !== false,
      requestsCount: Math.max(0, Number(parsed.requestsCount) || 0),
      ...(typeof parsed.lastError === 'string' && parsed.lastError.trim()
        ? { lastError: parsed.lastError.trim().slice(0, 220) }
        : {}),
      ...(typeof parsed.lastSuccessAtMs === 'number'
        ? { lastSuccessAtMs: parsed.lastSuccessAtMs }
        : {}),
      ...(typeof parsed.lastUsedModel === 'string' && parsed.lastUsedModel.trim()
        ? { lastUsedModel: parsed.lastUsedModel.trim().slice(0, 120) }
        : {}),
    };
  } catch {
    return null;
  }
}

export function saveBackupProviderConfig(
  cfg: BackupProviderConfig | null,
): BackupProviderConfig | null {
  const storage = getSafeStorage();
  try {
    if (!cfg || !cfg.apiKey.trim()) {
      storage?.removeItem(BACKUP_PROVIDER_STORAGE_KEY);
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent(BACKUP_PROVIDER_EVENT));
      }
      return null;
    }
    const normalized: BackupProviderConfig = {
      provider: cfg.provider === 'openrouter' ? 'openrouter' : 'groq',
      apiKey: cfg.apiKey.trim(),
      ...(cfg.model?.trim() ? { model: cfg.model.trim().slice(0, 120) } : {}),
      enabled: cfg.enabled !== false,
      requestsCount: Math.max(0, Number(cfg.requestsCount) || 0),
      ...(cfg.lastError?.trim() ? { lastError: cfg.lastError.trim().slice(0, 220) } : {}),
      ...(typeof cfg.lastSuccessAtMs === 'number' ? { lastSuccessAtMs: cfg.lastSuccessAtMs } : {}),
      ...(cfg.lastUsedModel?.trim() ? { lastUsedModel: cfg.lastUsedModel.trim().slice(0, 120) } : {}),
    };
    storage?.setItem(BACKUP_PROVIDER_STORAGE_KEY, JSON.stringify(normalized));
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BACKUP_PROVIDER_EVENT));
    }
    return normalized;
  } catch {
    return null;
  }
}

export function clearBackupProviderConfig(): void {
  saveBackupProviderConfig(null);
}

export interface CallBackupProviderParams {
  prompt: string;
  systemInstruction?: string;
  jsonOutput?: boolean;
  configOverride?: BackupProviderConfig;
}

export interface CallBackupProviderResult {
  text: string;
  provider: BackupAiProvider;
  model: string;
  accountUsed: string;
}

export async function callBackupProviderChat(
  params: CallBackupProviderParams,
): Promise<CallBackupProviderResult> {
  const cfg = params.configOverride || loadBackupProviderConfig();
  if (!cfg || !cfg.enabled || cfg.apiKey.trim().length < 10) {
    throw new Error('لم يتم إعداد أو تفعيل مفتاح مزود احتياطي (Groq / OpenRouter).');
  }
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API غير متاحة في هذه البيئة.');
  }

  const cleanKey = cfg.apiKey.trim();
  const isOpenRouter = cfg.provider === 'openrouter';
  const endpoint = isOpenRouter
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.groq.com/openai/v1/chat/completions';

  const defaultPool = isOpenRouter ? OPENROUTER_FREE_MODELS : GROQ_FREE_MODELS;
  const models = cfg.model?.trim()
    ? Array.from(new Set([cfg.model.trim(), ...defaultPool]))
    : [...defaultPool];

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  const sysText = [
    params.systemInstruction?.trim() || '',
    params.jsonOutput
      ? 'Return ONLY valid raw JSON without markdown fences or extra text.'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  if (sysText) {
    messages.push({ role: 'system', content: sysText });
  }
  messages.push({ role: 'user', content: params.prompt });

  let lastErr: Error = new Error(`تعذر الاتصال بمزود ${cfg.provider}.`);

  for (const model of models) {
    let allowJsonFormat = Boolean(params.jsonOutput);
    for (let fmtRetry = 0; fmtRetry < 2; fmtRetry += 1) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl
        ? setTimeout(
            () => ctrl.abort(new Error('Backup provider request timed out after 30000ms')),
            30_000,
          )
        : null;
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanKey}`,
        };
        if (isOpenRouter) {
          headers['HTTP-Referer'] =
            typeof window !== 'undefined' && window.location?.origin
              ? window.location.origin
              : 'https://atlas-gamenews.pages.dev';
          headers['X-Title'] = 'Atlas GameNews';
        }

        const body: Record<string, unknown> = {
          model,
          messages,
          temperature: 0.2,
          ...(allowJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          ...(ctrl ? { signal: ctrl.signal } : {}),
        });

        if (!res.ok) {
          const rawBody = await res.text().catch(() => '');
          let detail = rawBody.slice(0, 200) || res.statusText;
          try {
            const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
            if (parsed?.error?.message) detail = parsed.error.message;
          } catch {
            // keep snippet
          }
          lastErr = new Error(
            `${isOpenRouter ? 'OpenRouter' : 'Groq'} HTTP ${res.status} (${model}): ${detail}`,
          );
          if (res.status === 400 && allowJsonFormat) {
            allowJsonFormat = false;
            continue;
          }
          if (res.status === 401 || res.status === 403) {
            if (!params.configOverride) {
              saveBackupProviderConfig({ ...cfg, lastError: lastErr.message });
            }
            throw lastErr;
          }
          break; // try next model in fallback pool
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (!text) {
          lastErr = new Error(`${isOpenRouter ? 'OpenRouter' : 'Groq'} returned an empty reply.`);
          break;
        }

        if (!params.configOverride) {
          saveBackupProviderConfig({
            provider: cfg.provider,
            apiKey: cleanKey,
            ...(cfg.model ? { model: cfg.model } : {}),
            enabled: true,
            requestsCount: (cfg.requestsCount || 0) + 1,
            lastSuccessAtMs: Date.now(),
            lastUsedModel: model,
          });
        }

        const masked = cleanKey.length > 4 ? `••••${cleanKey.slice(-4)}` : '••••';
        return {
          text,
          provider: cfg.provider,
          model,
          accountUsed: `${isOpenRouter ? 'OpenRouter' : 'Groq'} Backup (${masked} · ${model})`,
        };
      } catch (err) {
        if (err === lastErr && /HTTP (401|403)/.test(lastErr.message)) {
          throw lastErr;
        }
        lastErr =
          err instanceof Error
            ? err
            : new Error(`${isOpenRouter ? 'OpenRouter' : 'Groq'} network error: ${String(err)}`);
        break;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  if (!params.configOverride) {
    saveBackupProviderConfig({ ...cfg, lastError: lastErr.message });
  }
  throw lastErr;
}
