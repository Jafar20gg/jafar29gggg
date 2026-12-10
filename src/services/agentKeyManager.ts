import { GoogleGenAI, Schema } from '@google/genai';
import {
  formatGeminiFriendlyError,
  generateContentWithResilientRetry,
} from './geminiAdminService';
import { loadOwnerGeminiKey } from './staticDataService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  getIsolatedKeys,
  saveIsolatedKeys,
  StrictAgentChannel,
} from './strictIsolatedAgentHub';

export type AgentKeyTier = 'dedicated' | 'general_backup' | 'env_fallback' | 'server_secret';

export interface PrioritizedAgentKeyCandidate {
  id: string;
  accountName: string;
  apiKey: string;
  channel: StrictAgentChannel;
  tier: AgentKeyTier;
  maskedKey: string;
}

export interface CallGeminiAgentFallbackParams {
  channel: StrictAgentChannel;
  prompt: string;
  systemInstruction?: string;
  model?: string;
  jsonOutput?: boolean;
  responseSchema?: Schema;
  apiKeyOverride?: string;
  allowBackupFallback?: boolean;
  allowEnvFallback?: boolean;
  allowServerFallback?: boolean;
  agentName?: string;
  domainScope?: string;
  lang?: 'ar' | 'en';
  platformSummary?: string;
}

export interface CallGeminiAgentFallbackResult {
  text: string;
  accountUsed: string;
  keyId: string;
  tier: AgentKeyTier;
  maskedKey: string;
  failoverCount: number;
}

/**
 * Masks an API key exposing strictly its last 4 characters (`••••qGPA`).
 * Never reveals any leading prefix characters.
 */
export function maskApiKeyLast4(key: string): string {
  const clean = (key || '').trim();
  if (!clean) return '••••••••';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

/**
 * Reads an optional public build-time Vite env key (`VITE_GEMINI_API_KEY`) or
 * server-injected Node test/runtime `GEMINI_API_KEY` without ever hardcoding secrets.
 */
export function readEnvGeminiApiKey(): string {
  try {
    const hasImportMeta = typeof import.meta !== 'undefined';
    const metaEnv = hasImportMeta
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
    const viteVal = metaEnv?.VITE_GEMINI_API_KEY?.trim();
    if (viteVal && viteVal.length >= 10) return viteVal;
  } catch {
    // ignore import.meta lookup failures
  }

  try {
    if (typeof process !== 'undefined' && process.env) {
      const nodeVal = (
        process.env.VITE_GEMINI_API_KEY ||
        process.env.GEMINI_API_KEY ||
        ''
      ).trim();
      if (nodeVal && nodeVal.length >= 10) return nodeVal;
    }
  } catch {
    // ignore process lookup failures
  }

  return '';
}

/**
 * Identifies transient quota/rate-limit/availability errors eligible for silent rotation.
 */
export function isSilentFailoverError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('حصة')
  );
}

/**
 * Resolves prioritized API keys for one of the 5 isolated agents in strict order:
 * 1) Dedicated keys assigned to that channel (ready keys first, least used first)
 * 2) General Owner backup key (`loadOwnerGeminiKey()` or explicit `apiKeyOverride`)
 * 3) Environment key fallback (`VITE_GEMINI_API_KEY` / server `GEMINI_API_KEY` when set)
 */
export function resolvePrioritizedAgentKeys(
  channel: StrictAgentChannel,
  opts?: {
    apiKeyOverride?: string;
    allowBackupFallback?: boolean;
    allowEnvFallback?: boolean;
  },
): PrioritizedAgentKeyCandidate[] {
  const now = Date.now();
  const seenKeys = new Set<string>();
  const ordered: PrioritizedAgentKeyCandidate[] = [];

  const pushUnique = (candidate: PrioritizedAgentKeyCandidate) => {
    const clean = candidate.apiKey.trim();
    if (clean.length < 10 || seenKeys.has(clean)) return;
    seenKeys.add(clean);
    ordered.push({
      ...candidate,
      apiKey: clean,
      maskedKey: maskApiKeyLast4(clean),
    });
  };

  // Priority 1: Dedicated active keys belonging exclusively to this agent channel
  const allIsolated = getIsolatedKeys();
  const dedicated = allIsolated
    .filter((k) => k.active && k.channel === channel && k.apiKey.trim().length >= 10)
    .sort((a, b) => {
      const aCooling = (a.cooldownUntilMs || 0) > now ? 1 : 0;
      const bCooling = (b.cooldownUntilMs || 0) > now ? 1 : 0;
      if (aCooling !== bCooling) return aCooling - bCooling;
      return (a.requestsCount || 0) - (b.requestsCount || 0);
    });

  for (const k of dedicated) {
    pushUnique({
      id: k.id,
      accountName: k.accountName,
      apiKey: k.apiKey,
      channel,
      tier: 'dedicated',
      maskedKey: maskApiKeyLast4(k.apiKey),
    });
  }

  // Priority 2: Explicit override or General Owner Backup Key
  if (opts?.allowBackupFallback !== false) {
    const override = (opts?.apiKeyOverride || '').trim();
    if (override.length >= 10) {
      pushUnique({
        id: 'owner_override_backup',
        accountName: 'المفتاح الاحتياطي العام',
        apiKey: override,
        channel,
        tier: 'general_backup',
        maskedKey: maskApiKeyLast4(override),
      });
    }

    const generalBackup = loadOwnerGeminiKey().trim();
    if (generalBackup.length >= 10) {
      pushUnique({
        id: 'owner_general_backup',
        accountName: 'المفتاح الاحتياطي العام',
        apiKey: generalBackup,
        channel,
        tier: 'general_backup',
        maskedKey: maskApiKeyLast4(generalBackup),
      });
    }
  }

  // Priority 3: Build/Runtime Environment Key Fallback
  if (opts?.allowEnvFallback !== false) {
    const envKey = readEnvGeminiApiKey();
    if (envKey.length >= 10) {
      pushUnique({
        id: 'env_gemini_fallback',
        accountName: 'مفتاح البيئة الافتراضي',
        apiKey: envKey,
        channel,
        tier: 'env_fallback',
        maskedKey: maskApiKeyLast4(envKey),
      });
    }
  }

  return ordered;
}

/**
 * Calls Gemini for a specific isolated agent channel with silent key failover across
 * Dedicated -> General Backup -> Env Key -> `/api/ai-agents/chat` server secret.
 * Rotates automatically on 429/Quota/503 without throwing noisy transient errors.
 */
export async function callGeminiWithAgentFallback(
  params: CallGeminiAgentFallbackParams,
): Promise<CallGeminiAgentFallbackResult> {
  const candidates = resolvePrioritizedAgentKeys(params.channel, {
    apiKeyOverride: params.apiKeyOverride,
    allowBackupFallback: params.allowBackupFallback,
    allowEnvFallback: params.allowEnvFallback,
  });

  const channelRole = CHANNEL_ROLE_DEFINITIONS[params.channel];
  const mergedSystemInstruction = [channelRole?.systemInstruction, params.systemInstruction]
    .filter(Boolean)
    .join('\n\n');

  let failoverCount = 0;
  let lastError: unknown = null;

  for (const candidate of candidates) {
    try {
      const ai = new GoogleGenAI({ apiKey: candidate.apiKey });
      const response = await generateContentWithResilientRetry(ai, {
        model: params.model,
        contents: params.prompt,
        config: {
          ...(mergedSystemInstruction ? { systemInstruction: mergedSystemInstruction } : {}),
          ...(params.jsonOutput || params.responseSchema
            ? { responseMimeType: 'application/json' }
            : {}),
          ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error('استجابة فارغة من النموذج.');
      }

      if (candidate.tier === 'dedicated') {
        const currentAll = getIsolatedKeys();
        saveIsolatedKeys(
          currentAll.map((k) =>
            k.id === candidate.id
              ? {
                  ...k,
                  requestsCount: (k.requestsCount || 0) + 1,
                  lastError: undefined,
                  cooldownUntilMs: undefined,
                  lastUsedAtMs: Date.now(),
                }
              : k,
          ),
        );
      }

      return {
        text,
        accountUsed: `${candidate.accountName} (${candidate.maskedKey})`,
        keyId: candidate.id,
        tier: candidate.tier,
        maskedKey: candidate.maskedKey,
        failoverCount,
      };
    } catch (err) {
      failoverCount += 1;
      const friendly = formatGeminiFriendlyError(err);
      lastError = friendly;
      const silentCooldown = isSilentFailoverError(err) || isSilentFailoverError(friendly);

      if (candidate.tier === 'dedicated') {
        const currentAll = getIsolatedKeys();
        saveIsolatedKeys(
          currentAll.map((k) =>
            k.id === candidate.id
              ? {
                  ...k,
                  lastError: silentCooldown ? undefined : friendly.message.slice(0, 140),
                  ...(silentCooldown ? { cooldownUntilMs: Date.now() + 90_000 } : {}),
                }
              : k,
          ),
        );
      }
    }
  }

  // Final silent fallback: backend Express endpoint holding private GEMINI_API_KEY
  if (params.allowServerFallback !== false && typeof fetch === 'function') {
    try {
      const res = await fetch('/api/ai-agents/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentName: params.agentName || channelRole?.titleEn || params.channel,
          roleDescription: mergedSystemInstruction || channelRole?.jobEn || params.channel,
          domainScope: params.domainScope || params.channel,
          message: params.prompt,
          platformSummary: params.platformSummary || '',
          lang: params.lang || 'ar',
          jsonOutput: Boolean(params.jsonOutput || params.responseSchema),
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as { reply?: string; error?: string })
        : {};
      if (res.ok && typeof data.reply === 'string' && data.reply.trim()) {
        return {
          text: data.reply.trim(),
          accountUsed: 'خادم المنصة الآمن (ENV)',
          keyId: 'server_secret',
          tier: 'server_secret',
          maskedKey: '••••SERV',
          failoverCount,
        };
      }
      if (!lastError && data.error) {
        lastError = new Error(data.error);
      }
    } catch (serverErr) {
      if (!lastError) {
        lastError = serverErr;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`تعذرت الاستجابة في قناة (${params.channel}) بعد فحص كافة المفاتيح المتاحة.`);
}
