import type { Schema } from './geminiSchemaTypes';
import {
  hasMapProxyEndpoint,
  isStaticHostingEnvironment,
  normalizeGeminiModelId,
} from './geminiAdminService';
import {
  AI_PROVIDER_META,
  AiProviderId,
  callSingleKeyByProvider,
  detectAiProviderFromKey,
  formatMultiProviderError,
  getAiProviderMeta,
  isKnownAiProviderPrefix,
} from './aiProviderRouter';
import { loadOwnerGeminiKey } from './staticDataService';
import {
  getEffectiveChannelRole,
  getIsolatedKeys,
  markIsolatedKeyFailure,
  markIsolatedKeySuccess,
  StrictAgentChannel,
} from './strictIsolatedAgentHub';
import {
  callBackupProviderChat,
  loadBackupProviderConfig,
} from './fallbackProviderService';
import {
  getAvailableKeysForAgent,
  markKeyFailure as markPoolKeyFailure,
  markKeySuccess as markPoolKeySuccess,
} from './multiKeyPoolManager';

export {
  AI_PROVIDER_META,
  callSingleKeyByProvider,
  detectAiProviderFromKey,
  getAiProviderMeta,
  isKnownAiProviderPrefix,
};
export type { AiProviderId };

export type AgentKeyTier = 'dedicated' | 'general_backup' | 'env_fallback' | 'server_secret';

export interface PrioritizedAgentKeyCandidate {
  id: string;
  accountName: string;
  apiKey: string;
  provider: AiProviderId;
  channel: StrictAgentChannel;
  tier: AgentKeyTier;
  maskedKey: string;
}

export interface CallAiMultiProviderParams {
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

export type CallGeminiAgentFallbackParams = CallAiMultiProviderParams;

export interface CallAiMultiProviderResult {
  text: string;
  accountUsed: string;
  keyId: string;
  tier: AgentKeyTier;
  maskedKey: string;
  failoverCount: number;
  modelUsed?: string;
  providerUsed?: AiProviderId;
}

export type CallGeminiAgentFallbackResult = CallAiMultiProviderResult;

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
 * Browser client code never reads Gemini environment keys; server routes use process.env.GEMINI_API_KEY directly.
 */
export function readEnvGeminiApiKey(): string {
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
 * 2) General Owner backup key (`loadOwnerGeminiKey()`, explicit `apiKeyOverride`, or owner backup provider key)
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

  const pushUnique = (
    candidate: Omit<PrioritizedAgentKeyCandidate, 'provider'> & { provider?: AiProviderId },
  ) => {
    const clean = candidate.apiKey.trim();
    if (clean.length < 10 || seenKeys.has(clean)) return;
    seenKeys.add(clean);
    ordered.push({
      ...candidate,
      apiKey: clean,
      provider: candidate.provider || detectAiProviderFromKey(clean),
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
      provider: k.provider || detectAiProviderFromKey(k.apiKey),
      channel,
      tier: 'dedicated',
      maskedKey: maskApiKeyLast4(k.apiKey),
    });
  }

  // Priority 2: Explicit override, General Owner Backup Key, and configured Groq/OpenRouter backup key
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

  // Pooled multi-keys (channel-scoped as dedicated; shared pool keys as general_backup)
  const pooledRecords = getAvailableKeysForAgent(channel);
  for (const rec of pooledRecords) {
    if (rec.agentScope === channel) {
      pushUnique({
        id: `pool_${maskApiKeyLast4(rec.key)}`,
        accountName: 'مسبح المفاتيح (مخصص)',
        apiKey: rec.key,
        channel,
        tier: 'dedicated',
        maskedKey: rec.mask,
      });
    } else if (opts?.allowBackupFallback !== false && opts?.allowEnvFallback !== false) {
      pushUnique({
        id: `pool_shared_${maskApiKeyLast4(rec.key)}`,
        accountName: 'مسبح المفاتيح (مشترك)',
        apiKey: rec.key,
        channel,
        tier: 'general_backup',
        maskedKey: rec.mask,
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
 * Multi-provider AI execution engine with automatic provider routing (Gemini, Groq, OpenRouter,
 * OpenAI, xAI Grok, Anthropic Claude) and silent cross-provider failover across:
 * 1) Dedicated channel keys -> 2) General & Backup provider keys -> 3) Env key -> 4) Cross-channel healthy keys -> 5) Express server fallback.
 */
export async function callAiWithMultiProviderFallback(
  params: CallAiMultiProviderParams,
): Promise<CallAiMultiProviderResult> {
  const candidates = resolvePrioritizedAgentKeys(params.channel, {
    apiKeyOverride: params.apiKeyOverride,
    allowBackupFallback: params.allowBackupFallback,
    allowEnvFallback: params.allowEnvFallback,
  });

  // Also append active cross-channel keys as final client safety net when backup fallback is permitted
  const seenKeyValues = new Set(candidates.map((c) => c.apiKey));
  if (params.allowBackupFallback !== false) {
    const crossChannelOrder: StrictAgentChannel[] = [
      'health_guard',
      'supervisor',
      'auto_coding',
      'data_secrets',
      'news_publish',
    ];
    const crossKeys = getIsolatedKeys()
      .filter(
        (k) =>
          k.active &&
          k.channel !== params.channel &&
          k.apiKey.trim().length >= 10 &&
          !seenKeyValues.has(k.apiKey.trim()),
      )
      .sort(
        (a, b) =>
          crossChannelOrder.indexOf(a.channel) - crossChannelOrder.indexOf(b.channel),
      );
    for (const k of crossKeys) {
      const clean = k.apiKey.trim();
      if (seenKeyValues.has(clean)) continue;
      seenKeyValues.add(clean);
      candidates.push({
        id: k.id,
        accountName: `${k.accountName} (احتياط مشترك)`,
        apiKey: clean,
        provider: k.provider || detectAiProviderFromKey(clean),
        channel: k.channel,
        tier: 'general_backup',
        maskedKey: maskApiKeyLast4(clean),
      });
    }
  }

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
  const attemptNotes: string[] = [];

  for (const candidate of candidates) {
    const provider = candidate.provider || detectAiProviderFromKey(candidate.apiKey);
    const providerMeta = getAiProviderMeta(provider);
    try {
      const response = await callSingleKeyByProvider({
        apiKey: candidate.apiKey,
        provider,
        model: params.model || preferredOverride,
        prompt: params.prompt,
        systemInstruction: mergedSystemInstruction || undefined,
        jsonOutput: Boolean(params.jsonOutput || params.responseSchema),
        responseSchema: params.responseSchema,
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error(`${providerMeta.shortLabel}: استجابة فارغة من النموذج.`);
      }

      if (candidate.tier === 'dedicated' || candidate.id.startsWith('key_') || getIsolatedKeys().some((k) => k.id === candidate.id)) {
        markIsolatedKeySuccess(candidate.id, response.model, response.provider);
      }
      markPoolKeySuccess(candidate.apiKey);

      return {
        text,
        accountUsed: `${candidate.accountName} (${providerMeta.shortLabel} ${candidate.maskedKey})`,
        keyId: candidate.id,
        tier: candidate.tier,
        maskedKey: candidate.maskedKey,
        failoverCount,
        modelUsed: response.model,
        providerUsed: response.provider,
      };
    } catch (err) {
      failoverCount += 1;
      const friendly = formatMultiProviderError(err, provider);
      lastError = friendly;
      attemptNotes.push(`${providerMeta.shortLabel} ${candidate.maskedKey}: ${friendly.message.slice(0, 120)}`);
      const silentCooldown = isSilentFailoverError(err) || isSilentFailoverError(friendly);

      if (candidate.tier === 'dedicated' || getIsolatedKeys().some((k) => k.id === candidate.id)) {
        markIsolatedKeyFailure(candidate.id, friendly, silentCooldown, candidates.length > 1);
      }
      markPoolKeyFailure(candidate.apiKey, friendly.message, {
        isTransient: silentCooldown,
        hasSiblingKeys: candidates.length > 1,
      });
    }
  }

  // Final silent fallback: backend Express endpoint or Cloudflare Pages `/api/ai` gateway
  if (params.allowServerFallback !== false && typeof fetch === 'function') {
    if (!isStaticHostingEnvironment()) {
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
            ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
            ...(params.model || preferredOverride ? { model: params.model || preferredOverride } : {}),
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
            providerUsed: 'gemini',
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

    if (hasMapProxyEndpoint()) {
      try {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: mergedSystemInstruction || channelRole?.jobEn || undefined,
            prompt: params.prompt,
            jsonOutput: Boolean(params.jsonOutput || params.responseSchema),
            ...(params.model || preferredOverride ? { model: params.model || preferredOverride } : {}),
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        const isJsonRes = contentType.includes('application/json');
        const data = isJsonRes
          ? ((await res.json().catch(() => ({}))) as {
              ok?: boolean;
              text?: string;
              reply?: string;
              provider?: 'gemini' | 'groq' | 'openrouter';
              model?: string;
              error?: string;
            })
          : {};
        const replyText = (data.text || data.reply || '').trim();
        if (res.ok && isJsonRes && data.ok !== false && replyText) {
          return {
            text: replyText,
            accountUsed: `Cloudflare AI Gateway (${data.provider || 'gemini'})`,
            keyId: 'server_secret',
            tier: 'server_secret',
            maskedKey: '••••GATE',
            failoverCount,
            modelUsed: data.model,
            providerUsed: data.provider || 'gemini',
          };
        }
        if (!lastError && isJsonRes && data.error) {
          lastError = new Error(data.error);
        }
      } catch (gatewayErr) {
        if (!lastError) {
          lastError = gatewayErr;
        }
      }
    }
  }

  // Explicit configured Groq/OpenRouter backup provider fallback (in case custom model was specified there)
  if (params.allowBackupFallback !== false) {
    const backupCfg = loadBackupProviderConfig();
    if (backupCfg && backupCfg.enabled && !seenKeyValues.has(backupCfg.apiKey.trim())) {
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
          tier: 'general_backup',
          maskedKey: maskApiKeyLast4(backupCfg.apiKey),
          failoverCount,
          modelUsed: backupRes.model,
          providerUsed: backupRes.provider,
        };
      } catch (backupErr) {
        if (!lastError) {
          lastError = backupErr;
        }
      }
    }
  }

  if (lastError instanceof Error) {
    if (attemptNotes.length > 1 && !lastError.message.includes(attemptNotes[0].slice(0, 30))) {
      throw new Error(`${lastError.message} (${attemptNotes.join(' || ')})`);
    }
    throw lastError;
  }
  throw new Error(`تعذرت الاستجابة في قناة (${params.channel}) بعد فحص كافة المفاتيح المتاحة.`);
}

export async function callGeminiWithAgentFallback(
  params: CallGeminiAgentFallbackParams,
): Promise<CallGeminiAgentFallbackResult> {
  return callAiWithMultiProviderFallback(params);
}
