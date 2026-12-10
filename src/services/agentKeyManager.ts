import type { Schema } from '@google/genai';
import {
  formatGeminiFriendlyError,
  generateGeminiRestContent,
  isStaticHostingEnvironment,
  normalizeGeminiModelId,
} from './geminiAdminService';
import { loadOwnerGeminiKey } from './staticDataService';
import {
  getEffectiveChannelRole,
  getIsolatedKeys,
  markIsolatedKeyFailure,
  markIsolatedKeySuccess,
  StrictAgentChannel,
} from './strictIsolatedAgentHub';
import { callBackupProviderChat, loadBackupProviderConfig } from './fallbackProviderService';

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
  modelUsed?: string;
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
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('الشبكة') ||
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

  const channelRole = getEffectiveChannelRole(params.channel);
  const mergedSystemInstruction = [channelRole?.systemInstruction, params.systemInstruction]
    .filter(Boolean)
    .join('\n\n');

  const preferredOverride =
    channelRole.preferredModel && channelRole.preferredModel !== 'auto'
      ? normalizeGeminiModelId(channelRole.preferredModel)
      : undefined;

  let failoverCount = 0;
  let lastError: unknown = null;

  for (const candidate of candidates) {
    try {
      const response = await generateGeminiRestContent({
        apiKey: candidate.apiKey,
        model: params.model || preferredOverride,
        prompt: params.prompt,
        systemInstruction: mergedSystemInstruction || undefined,
        jsonOutput: Boolean(params.jsonOutput || params.responseSchema),
        responseSchema: params.responseSchema,
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error('استجابة فارغة من النموذج.');
      }

      if (candidate.tier === 'dedicated') {
        markIsolatedKeySuccess(candidate.id, response.model);
      }

      return {
        text,
        accountUsed: `${candidate.accountName} (${candidate.maskedKey})`,
        keyId: candidate.id,
        tier: candidate.tier,
        maskedKey: candidate.maskedKey,
        failoverCount,
        modelUsed: response.model,
      };
    } catch (err) {
      failoverCount += 1;
      const friendly = formatGeminiFriendlyError(err);
      lastError = friendly;
      const silentCooldown = isSilentFailoverError(err) || isSilentFailoverError(friendly);

      if (candidate.tier === 'dedicated') {
        markIsolatedKeyFailure(candidate.id, friendly, silentCooldown, candidates.length > 1);
      }
    }
  }

  // Final silent fallback: backend Express endpoint only when NOT running on static hosting
  if (!isStaticHostingEnvironment() && params.allowServerFallback !== false && typeof fetch === 'function') {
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
      const isJsonRes = contentType.includes('application/json');
      const data = isJsonRes
        ? ((await res.json().catch(() => ({}))) as { reply?: string; error?: string; model?: string })
        : {};
      if (res.ok && isJsonRes && typeof data.reply === 'string' && data.reply.trim()) {
        return {
          text: data.reply.trim(),
          accountUsed: 'خادم المنصة الآمن (ENV)',
          keyId: 'server_secret',
          tier: 'server_secret',
          maskedKey: '••••SERV',
          failoverCount,
          modelUsed: data.model,
        };
      }
      if (!lastError && isJsonRes && data.error) {
        lastError = new Error(data.error);
      }
    } catch (serverErr) {
      if (!lastError) {
        lastError = serverErr;
      }
    }
  }

  // Free Backup Provider (Groq / OpenRouter) fallback when Gemini keys are all overloaded or unavailable
  if (params.allowBackupFallback !== false) {
    const backupCfg = loadBackupProviderConfig();
    if (backupCfg && backupCfg.enabled) {
      try {
        const backupRes = await callBackupProviderChat({
          prompt: params.prompt,
          systemInstruction: mergedSystemInstruction || undefined,
          jsonOutput: Boolean(params.jsonOutput || params.responseSchema),
        });
        return {
          text: backupRes.text,
          accountUsed: backupRes.accountUsed,
          keyId: `backup_${backupRes.provider}`,
          tier: 'server_secret',
          maskedKey: backupCfg.apiKey.length > 4 ? `••••${backupCfg.apiKey.slice(-4)}` : '••••',
          failoverCount,
          modelUsed: backupRes.model,
        };
      } catch (backupErr) {
        if (!lastError) {
          lastError = backupErr;
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`تعذرت الاستجابة في قناة (${params.channel}) بعد فحص كافة المفاتيح المتاحة.`);
}
