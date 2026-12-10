import { GoogleGenAI, Schema } from '@google/genai';
import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from './communityMarkersService';
import {
  formatGeminiFriendlyError,
  generateContentWithResilientRetry,
} from './geminiAdminService';
import { isOwnerAdminEmail } from '../config/backendConfig';
import { loadOwnerGeminiKey } from './staticDataService';
import { buildGuardrailsSystemPromptBlock } from './platformGuardrailsService';

export type CoreAgentChannel =
  | 'supervisor'
  | 'data_secrets'
  | 'news_publish'
  | 'auto_coding'
  | 'health_guard';

export type StrictAgentChannel = CoreAgentChannel | `custom_${string}`;

export interface ChannelRoleDefinition {
  channel: CoreAgentChannel;
  titleAr: string;
  titleEn: string;
  jobAr: string;
  jobEn: string;
  systemInstruction: string;
}

export const CORE_AGENT_CHANNELS: CoreAgentChannel[] = [
  'supervisor',
  'data_secrets',
  'news_publish',
  'auto_coding',
  'health_guard',
];

export const CHANNEL_ROLE_DEFINITIONS: Record<CoreAgentChannel, ChannelRoleDefinition> = {
  supervisor: {
    channel: 'supervisor',
    titleAr: 'قسم المشرف العام (Supervisor)',
    titleEn: 'General Supervisor Channel',
    jobAr:
      'يراقب عمل كل الأقسام والمفاتيح والموافقات/الرفض؛ إذا صارت مشكلة في أي قسم أو تعطل مفتاح، يتحقق من المشكلة ويبلّغ القسم المختص بحلها.',
    jobEn:
      'Monitors all channels, keys, and approvals/rejections; inspects failures and dispatches targeted repair instructions to the responsible channel.',
    systemInstruction:
      'أنت المشرف العام للموقع (Supervisor Agent). مهمتك حصرية في فحص الأعطال، تقييم مشاكل الأقسام والمفاتيح والموافقات، وتوجيه تعليمات إصلاح محددة للقسم المختص. يُمنع المساس بلعبة Arma Reforger.',
  },
  data_secrets: {
    channel: 'data_secrets',
    titleAr: 'قسم الخرائط والأماكن السرية والمركبات',
    titleEn: 'Maps, Secrets & Vehicles Channel',
    jobAr:
      'شغلته فقط جلب واستيراد الخرائط المتعددة، الأماكن السرية، الكنوز، والمركبات/السيارات الخاصة بكل لعبة مع الشرح والإحداثيات بدون تكرار.',
    jobEn:
      'Exclusively imports game maps, fallback map sources, secret spots, treasures, and rare vehicles with coordinates and bilingual guides without duplicates.',
    systemInstruction:
      'أنت وكيل البيانات والخرائط والأسرار (Data & Secrets Agent). مهمتك حصرية في جلب وتوليد الخرائط ومصادرها البديلة والأماكن السرية والكنوز والمركبات النادرة وتدقيق علامات اللاعبين. يُمنع تماماً المساس بلعبة Arma Reforger.',
  },
  news_publish: {
    channel: 'news_publish',
    titleAr: 'قسم الأخبار المختصرة والنشر',
    titleEn: 'Brief News & Publishing Channel',
    jobAr:
      'شغلته جلب أحدث عناوين الأخبار المختصرة فقط (سطر مختصر دون مقالات طويلة أو روابط خارجية) وتجهيزها للنشر داخل الموقع وGitHub.',
    jobEn:
      'Exclusively curates concise 1-line gaming headlines (no long articles or external redirect links) ready for site publishing and GitHub sync.',
    systemInstruction:
      'أنت وكيل الأخبار المختصرة والنشر (News Publish Agent). مهمتك حصرية في صياغة عناوين أخبار ألعاب مختصرة من سطر واحد بدون مقالات طويلة أو روابط خارجية. يُمنع المساس بلعبة Arma Reforger.',
  },
  auto_coding: {
    channel: 'auto_coding',
    titleAr: 'قسم البرمجة وتطوير الموقع',
    titleEn: 'Auto-Coding & Site Logic Channel',
    jobAr:
      'شغلته كتابة وتعديل الأكواد، إصلاح الأعطال البرمجية أو مشاكل الموافقات/الرفض التي يبلّغه بها المشرف، والرد على أسئلة اللاعبين وتوليد الهياكل الجديدة.',
    jobEn:
      'Handles site structure updates, fixing code/approval issues dispatched by Supervisor, Q&A answers, and autonomous admin execution.',
    systemInstruction:
      'أنت وكيل البرمجة وتنفيذ الأوامر والردود (Auto-Coding Agent). مهمتك حصرية في تنفيذ الأوامر الإدارية، إصلاح الأعطال البرمجية ومشاكل الموافقات المبلّغة من المشرف، والرد بدقة على أسئلة اللاعبين. يُمنع المساس بلعبة Arma Reforger.',
  },
  health_guard: {
    channel: 'health_guard',
    titleAr: 'قسم المراقبة ومنع الثقل والأعطال',
    titleEn: 'Health & Performance Guard Channel',
    jobAr:
      'شغلته مراقبة سرعة الموقع ومنع الثقل أو التوقف، تنظيف البيانات المكررة، التبديل الصامت للمصادر البديلة، وتقديم احتياط للمشرف عند الحاجة.',
    jobEn:
      'Monitors performance, prevents slowdowns/hangs, cleans duplicate markers, heals broken map sources silently, and acts as Supervisor backup if enabled.',
    systemInstruction:
      'أنت حارس الصحة ومنع الثقل (Health Guard Agent). مهمتك حصرية في فحص جودة الأداء، كشف وإصلاح العلامات المعطوبة ومصادر الخرائط البديلة ومنع تعليق الموقع، ومساندة المشرف العام عند تفعيل الاحتياط. يُمنع المساس بلعبة Arma Reforger.',
  },
};

export interface IsolatedApiKey {
  id: string;
  accountName: string;
  apiKey: string;
  channel: StrictAgentChannel;
  active: boolean;
  requestsCount: number;
  lastError?: string;
  cooldownUntilMs?: number;
  lastUsedAtMs?: number;
}

export interface EncryptedOwnerVaultDoc {
  version: 1;
  algorithm: 'AES-GCM';
  salt: string;
  iv: string;
  ciphertext: string;
  keysCount: number;
  updatedBy: string;
}

export interface ChannelHubSettings {
  allowSupervisorHealthBackup: boolean;
  rememberVaultPassphraseLocally: boolean;
}

const ISOLATED_KEYS_STORAGE = 'strict_isolated_api_keys_v2';
const HUB_SETTINGS_STORAGE = 'strict_isolated_hub_settings_v1';
const LOCAL_VAULT_PASSPHRASE_STORAGE = 'strict_owner_vault_passphrase_v1';
const CUSTOM_SECTIONS_STORAGE_KEY = 'custom_ai_sections_v1';

export const DEFAULT_CHANNEL_HUB_SETTINGS: ChannelHubSettings = {
  allowSupervisorHealthBackup: true,
  rememberVaultPassphraseLocally: true,
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function loadChannelHubSettings(): ChannelHubSettings {
  try {
    const raw = getSafeStorage()?.getItem(HUB_SETTINGS_STORAGE);
    if (!raw) return { ...DEFAULT_CHANNEL_HUB_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ChannelHubSettings>;
    return {
      allowSupervisorHealthBackup: parsed.allowSupervisorHealthBackup !== false,
      rememberVaultPassphraseLocally: parsed.rememberVaultPassphraseLocally !== false,
    };
  } catch {
    return { ...DEFAULT_CHANNEL_HUB_SETTINGS };
  }
}

export function saveChannelHubSettings(settings: Partial<ChannelHubSettings>): ChannelHubSettings {
  const merged: ChannelHubSettings = {
    ...loadChannelHubSettings(),
    ...settings,
  };
  try {
    getSafeStorage()?.setItem(HUB_SETTINGS_STORAGE, JSON.stringify(merged));
    if (!merged.rememberVaultPassphraseLocally) {
      getSafeStorage()?.removeItem(LOCAL_VAULT_PASSPHRASE_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}

export function loadRememberedVaultPassphrase(): string {
  try {
    if (!loadChannelHubSettings().rememberVaultPassphraseLocally) return '';
    return getSafeStorage()?.getItem(LOCAL_VAULT_PASSPHRASE_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveRememberedVaultPassphrase(passphrase: string): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    if (!passphrase.trim() || !loadChannelHubSettings().rememberVaultPassphraseLocally) {
      storage.removeItem(LOCAL_VAULT_PASSPHRASE_STORAGE);
    } else {
      storage.setItem(LOCAL_VAULT_PASSPHRASE_STORAGE, passphrase);
    }
  } catch {
    // ignore storage errors
  }
}

export function isCoreAgentChannel(channel: string): channel is CoreAgentChannel {
  return (CORE_AGENT_CHANNELS as string[]).includes(channel);
}

function readCustomSectionSystemInstruction(channel: StrictAgentChannel): string {
  try {
    const raw = getSafeStorage()?.getItem(CUSTOM_SECTIONS_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return '';
    const found = parsed.find(
      (s): s is { sectionId?: string; titleAr?: string; jobDescription?: string } =>
        Boolean(s && typeof s === 'object' && s.sectionId === channel),
    );
    if (!found || !found.jobDescription) return '';
    return `أنت وكيل قسم "${found.titleAr || channel}" المخصص. شغلته ومهمته الحصرية: ${found.jobDescription}. يُمنع تماماً المساس بلعبة Arma Reforger.`;
  } catch {
    return '';
  }
}

export function getIsolatedKeys(): IsolatedApiKey[] {
  try {
    const raw = getSafeStorage()?.getItem(ISOLATED_KEYS_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k): k is IsolatedApiKey => Boolean(k && typeof k.id === 'string' && typeof k.apiKey === 'string'))
      .slice(0, 60);
  } catch {
    return [];
  }
}

export const ISOLATED_KEYS_EVENT = 'atlas:isolated-keys-updated';

export function saveIsolatedKeys(keys: IsolatedApiKey[]): IsolatedApiKey[] {
  const normalized = keys.slice(0, 60).map((k) => ({
    ...k,
    accountName: k.accountName.trim().slice(0, 60) || 'API Account',
    apiKey: k.apiKey.trim(),
    requestsCount: Math.max(0, Number(k.requestsCount) || 0),
  }));
  try {
    getSafeStorage()?.setItem(ISOLATED_KEYS_STORAGE, JSON.stringify(normalized));
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ISOLATED_KEYS_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function clearIsolatedKeysLocal(): void {
  try {
    getSafeStorage()?.removeItem(ISOLATED_KEYS_STORAGE);
  } catch {
    // ignore
  }
}

export function maskApiKey(key: string): string {
  const clean = key.trim();
  if (clean.length < 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

// --- Web Crypto AES-GCM Encryption for Cross-Device Owner Firestore Vault ---

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is unavailable in this environment.');
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const webCrypto = getWebCrypto();
  const enc = new TextEncoder();
  const baseKey = await webCrypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return webCrypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptKeysForVault(
  keys: IsolatedApiKey[],
  passphrase: string,
): Promise<Omit<EncryptedOwnerVaultDoc, 'updatedBy'>> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Vault passphrase must be at least 4 characters.');
  }
  const webCrypto = getWebCrypto();
  const salt = webCrypto.getRandomValues(new Uint8Array(16));
  const iv = webCrypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(cleanPass, salt);
  const payload = JSON.stringify({
    v: 1,
    keys: keys.slice(0, 60),
    syncedAtMs: Date.now(),
  });
  const encoded = new TextEncoder().encode(payload);
  const cipherBuffer = await webCrypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    encoded,
  );
  return {
    version: 1,
    algorithm: 'AES-GCM',
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    keysCount: keys.length,
  };
}

export async function decryptKeysFromVault(
  envelope: Pick<EncryptedOwnerVaultDoc, 'salt' | 'iv' | 'ciphertext'>,
  passphrase: string,
): Promise<IsolatedApiKey[]> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Vault passphrase is required to unlock cloud keys.');
  }
  const webCrypto = getWebCrypto();
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const cipherBytes = base64ToBytes(envelope.ciphertext);
  const aesKey = await deriveAesKey(cleanPass, salt);
  const plainBuffer = await webCrypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    cipherBytes as BufferSource,
  );
  const decoded = new TextDecoder().decode(plainBuffer);
  const parsed = JSON.parse(decoded) as { keys?: IsolatedApiKey[] };
  return Array.isArray(parsed.keys) ? parsed.keys : [];
}

export async function saveEncryptedVaultToFirestore(
  keys: IsolatedApiKey[],
  passphrase: string,
  user: User | null,
): Promise<{ synced: boolean; keysCount: number }> {
  if (!user || !isOwnerAdminEmail(user.email)) {
    throw new Error('Only the verified platform owner can sync the encrypted vault.');
  }
  const encrypted = await encryptKeysForVault(keys, passphrase);
  if (encrypted.ciphertext.length > 64000) {
    throw new Error('Encrypted vault exceeds document size limit.');
  }
  const path = 'owner_vault/ai_keys';
  try {
    await setDoc(doc(db, 'owner_vault', 'ai_keys'), {
      ...encrypted,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    return { synced: true, keysCount: keys.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadEncryptedVaultEnvelopeFromFirestore(
  user: User | null,
): Promise<EncryptedOwnerVaultDoc | null> {
  if (!user || !isOwnerAdminEmail(user.email)) return null;
  const path = 'owner_vault/ai_keys';
  try {
    const snap = await getDoc(doc(db, 'owner_vault', 'ai_keys'));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (
      d &&
      typeof d.salt === 'string' &&
      typeof d.iv === 'string' &&
      typeof d.ciphertext === 'string'
    ) {
      return {
        version: 1,
        algorithm: 'AES-GCM',
        salt: d.salt,
        iv: d.iv,
        ciphertext: d.ciphertext,
        keysCount: Number(d.keysCount) || 0,
        updatedBy: String(d.updatedBy || ''),
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function unlockAndMergeCloudVault(
  passphrase: string,
  user: User | null,
): Promise<{ found: boolean; keys: IsolatedApiKey[] }> {
  const envelope = await loadEncryptedVaultEnvelopeFromFirestore(user);
  if (!envelope) {
    return { found: false, keys: getIsolatedKeys() };
  }
  const cloudKeys = await decryptKeysFromVault(envelope, passphrase);
  const existing = getIsolatedKeys();
  const byKey = new Map<string, IsolatedApiKey>();
  existing.forEach((k) => byKey.set(`${k.channel}:${k.apiKey}`, k));
  cloudKeys.forEach((k) => byKey.set(`${k.channel}:${k.apiKey}`, k));
  const merged = saveIsolatedKeys(Array.from(byKey.values()));
  return { found: true, keys: merged };
}

// --- Channel Key Selection & Isolated Execution ---

export interface ResolvedKeyCandidate {
  id: string;
  accountName: string;
  apiKey: string;
  channel: StrictAgentChannel;
  isFallbackLegacy?: boolean;
}

export function readEnvFallbackGeminiKey(): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const fromVite = metaEnv?.VITE_GEMINI_API_KEY;
    if (typeof fromVite === 'string' && fromVite.trim().length >= 10) {
      return fromVite.trim();
    }
  } catch {
    // ignore import.meta.env access issues outside Vite
  }
  try {
    if (typeof process !== 'undefined' && process.env) {
      const fromProcess = process.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
      if (typeof fromProcess === 'string' && fromProcess.trim().length >= 10) {
        return fromProcess.trim();
      }
    }
  } catch {
    // ignore process.env access issues in browser
  }
  return '';
}

/**
 * Resolves ordered active keys strictly for the requested channel.
 * Respects strict isolation: specialist channels NEVER borrow keys from other specialist channels.
 * Priority when fallback is allowed:
 * 1) Dedicated channel keys
 * 2) Owner backup vault key
 * 3) Environment key (VITE_GEMINI_API_KEY / GEMINI_API_KEY)
 */
export function resolveChannelKeyCandidates(
  channel: StrictAgentChannel,
  opts?: { apiKeyOverride?: string; allowLegacyFallback?: boolean },
): ResolvedKeyCandidate[] {
  const override = opts?.apiKeyOverride?.trim();
  const now = Date.now();
  const all = getIsolatedKeys();

  const channelKeys = all
    .filter((k) => k.active && k.channel === channel && k.apiKey.trim().length >= 10)
    .sort((a, b) => {
      const aCooling = (a.cooldownUntilMs || 0) > now ? 1 : 0;
      const bCooling = (b.cooldownUntilMs || 0) > now ? 1 : 0;
      if (aCooling !== bCooling) return aCooling - bCooling;
      return (a.requestsCount || 0) - (b.requestsCount || 0);
    })
    .map((k) => ({
      id: k.id,
      accountName: k.accountName,
      apiKey: k.apiKey.trim(),
      channel: k.channel,
    }));

  const allowFallback = opts?.allowLegacyFallback ?? all.length === 0;
  const result: ResolvedKeyCandidate[] = [...channelKeys];

  if (override && override.length >= 10 && !result.some((c) => c.apiKey === override)) {
    result.push({
      id: 'override',
      accountName: 'Owner Vault Key',
      apiKey: override,
      channel,
      isFallbackLegacy: true,
    });
  }

  if (allowFallback) {
    const legacy = loadOwnerGeminiKey().trim();
    if (legacy.length >= 10 && !result.some((c) => c.apiKey === legacy)) {
      result.push({
        id: 'legacy_owner_key',
        accountName: 'Owner Primary Key',
        apiKey: legacy,
        channel,
        isFallbackLegacy: true,
      });
    }

    const envKey = readEnvFallbackGeminiKey();
    if (envKey.length >= 10 && !result.some((c) => c.apiKey === envKey)) {
      result.push({
        id: 'env_gemini_key',
        accountName: 'Environment Key',
        apiKey: envKey,
        channel,
        isFallbackLegacy: true,
      });
    }
  }

  return result;
}

export function hasActiveKeyForChannel(
  channel: StrictAgentChannel,
  allowLegacyFallback?: boolean,
): boolean {
  return resolveChannelKeyCandidates(channel, { allowLegacyFallback }).length > 0;
}

export interface RunIsolatedChannelOptions {
  jsonOutput?: boolean;
  responseSchema?: Schema;
  systemInstruction?: string;
  model?: string;
  apiKeyOverride?: string;
  allowLegacyFallback?: boolean;
  onChannelFailure?: (info: {
    channel: StrictAgentChannel;
    accountName: string;
    errorMessage: string;
  }) => void;
}

/**
 * Executes a Gemini prompt strictly inside the specified isolated channel,
 * rotating across active keys within that same channel on 429/503/errors
 * using @google/genai + resilient model fallback.
 */
export async function runOnIsolatedChannel(
  channel: StrictAgentChannel,
  prompt: string,
  jsonOutputOrOpts: boolean | RunIsolatedChannelOptions = true,
): Promise<{ result: string; accountUsed: string; keyId: string }> {
  const opts: RunIsolatedChannelOptions =
    typeof jsonOutputOrOpts === 'boolean' ? { jsonOutput: jsonOutputOrOpts } : jsonOutputOrOpts;

  const candidates = resolveChannelKeyCandidates(channel, {
    apiKeyOverride: opts.apiKeyOverride,
    allowLegacyFallback: opts.allowLegacyFallback,
  });

  if (candidates.length === 0) {
    throw new Error(`لا يوجد مفتاح مفعّل في قناة (${channel}) داخل صفحة الأدمن.`);
  }

  let lastErr: unknown = null;

  for (const candidate of candidates) {
    try {
      const coreRole = isCoreAgentChannel(channel)
        ? CHANNEL_ROLE_DEFINITIONS[channel]
        : undefined;
      const customRoleInstruction = coreRole
        ? undefined
        : readCustomSectionSystemInstruction(channel);
      const mergedSystemInstruction = [
        coreRole?.systemInstruction || customRoleInstruction,
        buildGuardrailsSystemPromptBlock(),
        opts.systemInstruction,
      ]
        .filter(Boolean)
        .join('\n\n');

      const ai = new GoogleGenAI({ apiKey: candidate.apiKey });
      const response = await generateContentWithResilientRetry(ai, {
        model: opts.model,
        contents: prompt,
        config: {
          ...(mergedSystemInstruction ? { systemInstruction: mergedSystemInstruction } : {}),
          ...(opts.jsonOutput || opts.responseSchema
            ? { responseMimeType: 'application/json' }
            : {}),
          ...(opts.responseSchema ? { responseSchema: opts.responseSchema } : {}),
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error('استجابة فارغة من النموذج.');
      }

      if (!candidate.isFallbackLegacy) {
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
        result: text,
        accountUsed: candidate.accountName,
        keyId: candidate.id,
      };
    } catch (err) {
      const friendly = formatGeminiFriendlyError(err);
      lastErr = friendly;
      const lower = friendly.message.toLowerCase();
      const isCooldown =
        lower.includes('429') || lower.includes('503') || lower.includes('quota') || lower.includes('حصة');

      if (!candidate.isFallbackLegacy) {
        const currentAll = getIsolatedKeys();
        saveIsolatedKeys(
          currentAll.map((k) =>
            k.id === candidate.id
              ? {
                  ...k,
                  lastError: friendly.message.slice(0, 140),
                  ...(isCooldown ? { cooldownUntilMs: Date.now() + 90_000 } : {}),
                }
              : k,
          ),
        );
      }

      opts.onChannelFailure?.({
        channel,
        accountName: candidate.accountName,
        errorMessage: friendly.message,
      });
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(`تعذرت الاستجابة في قناة (${channel}).`);
}

export function getChannelSummaryStats(
  extraChannelIds: StrictAgentChannel[] = [],
): Record<string, { total: number; active: number; totalRequests: number; errors: number }> {
  const all = getIsolatedKeys();
  const base: Record<
    string,
    { total: number; active: number; totalRequests: number; errors: number }
  > = {
    supervisor: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    data_secrets: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    news_publish: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    auto_coding: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    health_guard: { total: 0, active: 0, totalRequests: 0, errors: 0 },
  };
  for (const extraId of extraChannelIds) {
    if (!base[extraId]) {
      base[extraId] = { total: 0, active: 0, totalRequests: 0, errors: 0 };
    }
  }
  for (const k of all) {
    if (!base[k.channel]) {
      base[k.channel] = { total: 0, active: 0, totalRequests: 0, errors: 0 };
    }
    const slot = base[k.channel];
    slot.total += 1;
    if (k.active) slot.active += 1;
    slot.totalRequests += k.requestsCount || 0;
    if (k.lastError) slot.errors += 1;
  }
  return base;
}

/**
 * Silent multi-key failover execution across the specified isolated agent channel
 * (dedicated keys -> owner backup vault -> env fallback on 429/503/quota).
 */
export async function callGeminiWithAgentFallback(
  channel: StrictAgentChannel,
  prompt: string,
  options: boolean | RunIsolatedChannelOptions = true,
): Promise<{ result: string; accountUsed: string; keyId: string }> {
  return runOnIsolatedChannel(channel, prompt, options);
}

export const agentKeyManager = {
  CORE_CHANNELS: CORE_AGENT_CHANNELS,
  CHANNEL_ROLES: CHANNEL_ROLE_DEFINITIONS,
  getChannelKeys: (channel: StrictAgentChannel): IsolatedApiKey[] =>
    getIsolatedKeys().filter((k) => k.channel === channel),
  getAllKeys: getIsolatedKeys,
  saveKeys: saveIsolatedKeys,
  clearKeys: clearIsolatedKeysLocal,
  maskKey: maskApiKey,
  resolveCandidates: resolveChannelKeyCandidates,
  hasActiveKey: hasActiveKeyForChannel,
  getSummary: getChannelSummaryStats,
  readEnvFallbackKey: readEnvFallbackGeminiKey,
  callWithFallback: callGeminiWithAgentFallback,
};

