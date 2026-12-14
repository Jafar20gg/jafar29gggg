import type { Schema } from './geminiSchemaTypes';
import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirestoreCloudEnabled } from '../firebase';
import { handleFirestoreError, OperationType } from './communityMarkersService';
import {
  hasMapProxyEndpoint,
  isStaticHostingEnvironment,
  normalizeGeminiModelId,
} from './geminiAdminService';
import {
  AiProviderId,
  callSingleKeyByProvider,
  detectAiProviderFromKey,
  formatMultiProviderError,
  getAiProviderMeta,
} from './aiProviderRouter';
import {
  getAvailableKeysForAgent,
  markKeyFailure as markPoolKeyFailure,
  markKeySuccess as markPoolKeySuccess,
} from './multiKeyPoolManager';
import { isOwnerAdminEmail } from '../config/backendConfig';
import { loadOwnerGeminiKey } from './staticDataService';
import { buildGuardrailsSystemPromptBlock } from './platformGuardrailsService';
import { callBackupProviderChat, loadBackupProviderConfig } from './fallbackProviderService';

export type StrictAgentChannel =
  | 'supervisor'
  | 'data_secrets'
  | 'news_publish'
  | 'auto_coding'
  | 'health_guard';

export const CORE_AGENT_CHANNELS: readonly StrictAgentChannel[] = [
  'supervisor',
  'data_secrets',
  'news_publish',
  'auto_coding',
  'health_guard',
] as const;

export interface ChannelRoleDefinition {
  channel: StrictAgentChannel;
  titleAr: string;
  titleEn: string;
  jobAr: string;
  jobEn: string;
  systemInstruction: string;
}

export const CHANNEL_ROLE_DEFINITIONS: Record<StrictAgentChannel, ChannelRoleDefinition> = {
  supervisor: {
    channel: 'supervisor',
    titleAr: 'قسم المشرف العام (Supervisor)',
    titleEn: 'General Supervisor Channel',
    jobAr:
      'مدير العمليات ومنسق غرفة العمليات؛ يراقب تقارير الفحص الفعلي، يصنف الخطورة (low/medium/high/critical)، يوجّه auto_coding وdata_secrets وnews_publish وhealth_guard حسب شجرة القرار، ولا يغلق أي بلاغ إلا باعتماد المالك أو تحقق الفاحص التالي.',
    jobEn:
      'Operations director & triage coordinator: classifies incident severity (low/medium/high/critical), routes fixes across specialist channels, requires "Bottom Line" patches, and never closes incidents without owner approval or verified re-probe.',
    systemInstruction:
      'أنت المشرف العام للموقع (Supervisor Agent). صَنّف خطورة كل بلاغ (low, medium, high, critical)، ووجّه المشاكل البرمجية/البناء/المصادقة إلى auto_coding، ونقص الأسرار أو الإحداثيات أو الاستخراج إلى data_secrets، والأخبار المختصرة أو الروابط إلى news_publish، ومشاكل الكاش والصور المكسورة إلى health_guard. ألزِم auto_coding بإصدار بطاقة «الزبدة» والكود الكامل، ولا تغلق أي بلاغ إلا باعتماد المالك أو تأكيد health_guard. يُمنع المساس بلعبة Arma Reforger.',
  },
  data_secrets: {
    channel: 'data_secrets',
    titleAr: 'قسم الخرائط والأماكن السرية والمركبات',
    titleEn: 'Maps, Secrets & Vehicles Channel',
    jobAr:
      'أمين قاعدة البيانات الجغرافية ومستخرج الأسرار؛ يستورد المصادر عبر map-proxy?mode=extract، يطبع الإحداثيات، يمنع التكرار (< 1.5 وحدة)، يترجم للعربية الفصحى واللغات الخمس (ar, en, es, fr, ru)، ويرفع importanceScore عند التحديث.',
    jobEn:
      'Geospatial curator & secrets extractor: imports maps via map-proxy?mode=extract, normalizes coords, deduplicates (< 1.5 units), translates across ar/en/es/fr/ru, and boosts importanceScore.',
    systemInstruction:
      'أنت وكيل البيانات والخرائط والأسرار (Data & Secrets Agent). عند الاستيراد من الروابط استخدم المحتوى المستخرج عبر /api/map-proxy?mode=extract، وصنّف النقاط للفئات الخمس (أسرار، كنوز، مركبات، أسلحة، أماكن مهمة) مع توحيد مسميات GTA 6 تحت Leonida، ومنع التكرار (< 1.5 وحدة)، والترجمة الخماسية الفصحى (ar, en, es, fr, ru) بعبارات مثل «ماذا يوجد هنا؟» بدون أي روابط محظورة. يُمنع تماماً المساس بلعبة Arma Reforger.',
  },
  news_publish: {
    channel: 'news_publish',
    titleAr: 'قسم الأخبار المختصرة والنشر',
    titleEn: 'Brief News & Publishing Channel',
    jobAr:
      'محرر الأخبار العاجلة والمترجم الفوري؛ يصيغ عنوان سطر واحد (6 إلى 11 كلمة) مع ملخص داخلي من سطرين باللغات الخمس (ar, en, es, fr, ru) بدون أي روابط خارجية أو تحويلات google.com/url.',
    jobEn:
      'Breaking news editor: crafts 1-line headlines (6–11 words) plus 2-line in-site summaries in 5 languages (ar, en, es, fr, ru) with zero outbound links or google.com/url redirects.',
    systemInstruction:
      'أنت وكيل الأخبار المختصرة والنشر (News Publish Agent). صُغ كل خبر كعنوان قصير جداً من سطر واحد (6 إلى 11 كلمة كحد أقصى) وملخص داخلي واضح من سطرين باللغات الخمس (ar, en, es, fr, ru). يُمنع تماماً إدراج أي روابط خارجية أو google.com/url أو مقالات طويلة، ويُمنع المساس بلعبة Arma Reforger.',
  },
  auto_coding: {
    channel: 'auto_coding',
    titleAr: 'قسم البرمجة وتطوير الموقع',
    titleEn: 'Auto-Coding & Site Logic Channel',
    jobAr:
      'كبير مهندسي البرمجيات؛ يحل أعطال Cloudflare Pages وAPI والبروكسي وCache-Control وتداخل الواجهة وخطوط العربية وCustomPasswordReset، ويخرج المسار الدقيق للملف + السبب الجذري في سطرين + الكود الكامل المعدّل بدون اختصارات أو TODO.',
    jobEn:
      'Principal software engineer: resolves build, API routing, map-proxy, caching, UI drawer/Arabic font, and auth issues; always outputs exact file path, 2-line root cause, and complete copy-ready code with zero TODOs.',
    systemInstruction:
      'أنت كبير مهندسي البرمجيات (Auto-Coding Agent). لا تكتفِ بالكلام النظري؛ حدّد المسار الدقيق للملف (مثل src/services/...)، اشرح السبب الجذري في سطرين مع ذكر رموز الخطأ الحقيقية (400/401/403/404/429/503)، واكتب الكود الكامل المعدّل جاهزاً للنسخ بدون اختصارات أو TODO. حافظ على Cache-Control: no-store وSingle-Focus Drawer وعزل Arma Reforger التام.',
  },
  health_guard: {
    channel: 'health_guard',
    titleAr: 'قسم المراقبة ومنع الثقل والأعطال',
    titleEn: 'Health & Performance Guard Channel',
    jobAr:
      'العيون الحية داخل الموقع (24/7)؛ ينفذ فحصاً فعلياً دون بيانات وهمية للصفحة الرئيسية وSEO والخرائط والأسرار وarma-reforger بوضع القراءة فقط، يدير TTL Cache، ويرسل الملخص الحقيقي لغرفة الدردشة.',
    jobEn:
      '24/7 live performance & reliability guard: executes genuine zero-mock-data probes across homepage/SEO, maps, secrets, and Read-Only Arma Reforger telemetry, manages TTL cache, and dispatches live reports.',
    systemInstruction:
      'أنت حارس الأداء والعيون الذكية (Health Guard Agent). التزم بالصدق المطلق (Zero Mock Data): قِس HTTP status وزمن التحميل الفعلي بالمللي ثانية، وتحقق من arma-reforger (Everon, Arland, Kolguyev, حاسبة المدفعية, خطوط Cairo) بوضع القراءة فقط دون أي تعديل عليها، وأدِر TTL Cache وأرسل تقاريرك الفعلية مباشرة لغرفة الدردشة والمشرف.',
  },
};

export interface IsolatedApiKey {
  id: string;
  accountName: string;
  apiKey: string;
  provider?: AiProviderId;
  channel: StrictAgentChannel;
  active: boolean;
  requestsCount: number;
  lastError?: string;
  cooldownUntilMs?: number;
  lastUsedAtMs?: number;
  lastSuccessAtMs?: number;
  lastHealthyModel?: string;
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

export interface BuiltInPersonaOverride {
  titleAr?: string;
  titleEn?: string;
  jobAr?: string;
  jobEn?: string;
  systemInstruction?: string;
  preferredModel?: string;
}

const BUILTIN_PERSONA_OVERRIDES_STORAGE = 'ai_workspace_builtin_persona_overrides_v1';
const ISOLATED_KEYS_STORAGE = 'strict_isolated_api_keys_v2';
const HUB_SETTINGS_STORAGE = 'strict_isolated_hub_settings_v1';
const LOCAL_VAULT_PASSPHRASE_STORAGE = 'strict_owner_vault_passphrase_v1';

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

export function loadBuiltInPersonaOverrides(): Partial<
  Record<StrictAgentChannel, BuiltInPersonaOverride>
> {
  try {
    const raw = getSafeStorage()?.getItem(BUILTIN_PERSONA_OVERRIDES_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, BuiltInPersonaOverride>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBuiltInPersonaOverride(
  channel: StrictAgentChannel,
  patch: BuiltInPersonaOverride,
): Partial<Record<StrictAgentChannel, BuiltInPersonaOverride>> {
  const current = loadBuiltInPersonaOverrides();
  const prev = current[channel] || {};
  const merged: BuiltInPersonaOverride = {
    ...prev,
    ...(patch.titleAr !== undefined ? { titleAr: patch.titleAr.trim().slice(0, 80) } : {}),
    ...(patch.titleEn !== undefined ? { titleEn: patch.titleEn.trim().slice(0, 80) } : {}),
    ...(patch.jobAr !== undefined ? { jobAr: patch.jobAr.trim().slice(0, 1200) } : {}),
    ...(patch.jobEn !== undefined ? { jobEn: patch.jobEn.trim().slice(0, 1200) } : {}),
    ...(patch.systemInstruction !== undefined
      ? { systemInstruction: patch.systemInstruction.trim().slice(0, 1500) }
      : {}),
    ...(patch.preferredModel !== undefined ? { preferredModel: patch.preferredModel.trim().slice(0, 80) } : {}),
  };
  const next = { ...current, [channel]: merged };
  try {
    getSafeStorage()?.setItem(BUILTIN_PERSONA_OVERRIDES_STORAGE, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function resetBuiltInPersonaOverride(
  channel: StrictAgentChannel,
): Partial<Record<StrictAgentChannel, BuiltInPersonaOverride>> {
  const current = loadBuiltInPersonaOverrides();
  const next = { ...current };
  delete next[channel];
  try {
    getSafeStorage()?.setItem(BUILTIN_PERSONA_OVERRIDES_STORAGE, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function getEffectiveChannelRole(
  channel: StrictAgentChannel,
): ChannelRoleDefinition & { preferredModel?: string; isCustomized: boolean } {
  const base = CHANNEL_ROLE_DEFINITIONS[channel];
  const ov = loadBuiltInPersonaOverrides()[channel];
  if (!ov) {
    return { ...base, isCustomized: false };
  }
  const titleAr = ov.titleAr || base.titleAr;
  const titleEn = ov.titleEn || base.titleEn;
  const jobAr = ov.jobAr || base.jobAr;
  const jobEn = ov.jobEn || base.jobEn;
  const customSys =
    ov.systemInstruction ||
    (ov.jobAr || ov.jobEn || ov.titleAr || ov.titleEn
      ? `أنت "${titleAr}" (${titleEn}). دورك المحدّد: ${jobAr || jobEn}. يُمنع تماماً المساس بلعبة Arma Reforger.`
      : base.systemInstruction);
  return {
    ...base,
    titleAr,
    titleEn,
    jobAr,
    jobEn,
    systemInstruction: customSys,
    ...(ov.preferredModel ? { preferredModel: ov.preferredModel } : {}),
    isCustomized: Boolean(ov.titleAr || ov.titleEn || ov.jobAr || ov.jobEn || ov.systemInstruction || (ov.preferredModel && ov.preferredModel !== 'auto')),
  };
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

export function getIsolatedKeys(): IsolatedApiKey[] {
  try {
    const raw = getSafeStorage()?.getItem(ISOLATED_KEYS_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter((k): k is IsolatedApiKey => Boolean(k && typeof k.id === 'string' && typeof k.apiKey === 'string'))
      .slice(0, 60)
      .map((k) => {
        const withProvider: IsolatedApiKey = {
          ...k,
          provider: k.provider || detectAiProviderFromKey(k.apiKey),
        };
        const msg = (withProvider.lastError || '').toLowerCase();
        const isTransientMsg =
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('unavailable') ||
          msg.includes('overloaded') ||
          msg.includes('ضغط طلبات') ||
          msg.includes('حصة');
        const cooldownExpiredOrStaleLong =
          !withProvider.cooldownUntilMs || now >= withProvider.cooldownUntilMs || withProvider.cooldownUntilMs - now > 10_000;
        if ((isTransientMsg && cooldownExpiredOrStaleLong) || (withProvider.cooldownUntilMs && cooldownExpiredOrStaleLong)) {
          const { lastError: _dropErr, cooldownUntilMs: _dropCd, ...rest } = withProvider;
          return isTransientMsg ? rest : { ...rest, ...(withProvider.lastError ? { lastError: withProvider.lastError } : {}) };
        }
        return withProvider;
      });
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
    provider: k.provider || detectAiProviderFromKey(k.apiKey),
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

export function clearAllIsolatedKeyCooldowns(): IsolatedApiKey[] {
  const currentAll = getIsolatedKeys();
  const cleaned = currentAll.map((k) => {
    const { lastError: _dropErr, cooldownUntilMs: _dropCd, ...rest } = k;
    return rest;
  });
  return saveIsolatedKeys(cleaned);
}

export function markIsolatedKeySuccess(
  keyId: string,
  model?: string,
  provider?: AiProviderId,
): void {
  const now = Date.now();
  const currentAll = getIsolatedKeys();
  let changed = false;
  const updated = currentAll.map((k) => {
    if (k.id !== keyId) return k;
    changed = true;
    const { lastError: _dropErr, cooldownUntilMs: _dropCd, ...rest } = k;
    return {
      ...rest,
      active: true,
      requestsCount: (k.requestsCount || 0) + 1,
      lastUsedAtMs: now,
      lastSuccessAtMs: now,
      ...(model ? { lastHealthyModel: model } : {}),
      ...(provider ? { provider } : {}),
    };
  });
  if (changed) {
    saveIsolatedKeys(updated);
  }
}

export function markIsolatedKeyFailure(
  keyId: string,
  friendly: Error,
  isTransient: boolean,
  hasSiblingKeys: boolean,
): void {
  const currentAll = getIsolatedKeys();
  let changed = false;
  const updated = currentAll.map((k) => {
    if (k.id !== keyId) return k;
    changed = true;
    const { lastError: _dropErr, cooldownUntilMs: _dropCd, ...rest } = k;
    if (isTransient) {
      // Never freeze keys on 503/429; keep key active & clear any prior error/cooldown
      void hasSiblingKeys;
      return rest;
    }
    return {
      ...rest,
      lastError: friendly.message.slice(0, 140),
    };
  });
  if (changed) {
    saveIsolatedKeys(updated);
  }
}


export function maskApiKey(key: string): string {
  const clean = (key || '').trim();
  if (!clean) return '••••••••';
  if (clean.length <= 4) return '••••';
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
  if (!isFirestoreCloudEnabled()) {
    return { synced: false, keysCount: keys.length };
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
  if (!isFirestoreCloudEnabled() || !user || !isOwnerAdminEmail(user.email)) return null;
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

/**
 * Resolves ordered active keys strictly for the requested channel.
 * Respects strict isolation: specialist channels NEVER borrow keys from other specialist channels.
 * Only falls back to the single Owner Vault key when NO multi-account isolated keys exist at all
 * (unless `requireStrictOnly` is true or `apiKeyOverride` is passed).
 */
export function resolveChannelKeyCandidates(
  channel: StrictAgentChannel,
  opts?: { apiKeyOverride?: string; allowLegacyFallback?: boolean },
): ResolvedKeyCandidate[] {
  const override = opts?.apiKeyOverride?.trim();
  const now = Date.now();
  const all = getIsolatedKeys();

  const seenValues = new Set<string>();
  const channelKeys: ResolvedKeyCandidate[] = [];

  const isolatedForChannel = all
    .filter((k) => k.active && k.channel === channel && k.apiKey.trim().length >= 10)
    .sort((a, b) => {
      const aCooling = (a.cooldownUntilMs || 0) > now ? 1 : 0;
      const bCooling = (b.cooldownUntilMs || 0) > now ? 1 : 0;
      if (aCooling !== bCooling) return aCooling - bCooling;
      return (a.requestsCount || 0) - (b.requestsCount || 0);
    });

  for (const k of isolatedForChannel) {
    const clean = k.apiKey.trim();
    if (seenValues.has(clean)) continue;
    seenValues.add(clean);
    channelKeys.push({
      id: k.id,
      accountName: k.accountName,
      apiKey: clean,
      channel: k.channel,
    });
  }

  // Also include channel-scoped keys registered in Multi-Key Pool
  const pooledForChannel = getAvailableKeysForAgent(channel).filter(
    (r) => r.agentScope === channel && r.key.trim().length >= 10,
  );
  for (const rec of pooledForChannel) {
    const clean = rec.key.trim();
    if (seenValues.has(clean)) continue;
    seenValues.add(clean);
    channelKeys.push({
      id: `pool_${maskApiKey(clean)}`,
      accountName: `مسبح المفاتيح (${maskApiKey(clean)})`,
      apiKey: clean,
      channel,
    });
  }

  if (channelKeys.length > 0) {
    if (override && override.length >= 10 && !seenValues.has(override)) {
      return [
        ...channelKeys,
        {
          id: 'override',
          accountName: 'Owner Vault Key',
          apiKey: override,
          channel,
          isFallbackLegacy: true,
        },
      ];
    }
    return channelKeys;
  }

  if (override && override.length >= 10) {
    return [
      {
        id: 'override',
        accountName: 'Owner Vault Key',
        apiKey: override,
        channel,
        isFallbackLegacy: true,
      },
    ];
  }

  // Only allow single-key fallback when no isolated keys have been configured yet,
  // or when explicitly allowed for seamless backwards compatibility.
  const allowFallback = opts?.allowLegacyFallback ?? all.length === 0;
  if (allowFallback) {
    const legacy = loadOwnerGeminiKey().trim();
    if (legacy.length >= 10) {
      return [
        {
          id: 'legacy_owner_key',
          accountName: 'Owner Primary Key',
          apiKey: legacy,
          channel,
          isFallbackLegacy: true,
        },
      ];
    }
  }

  return [];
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
  ignoreWorkspacePause?: boolean;
  onChannelFailure?: (info: {
    channel: StrictAgentChannel;
    accountName: string;
    errorMessage: string;
  }) => void;
}

async function executeCandidateOnChannel(
  channel: StrictAgentChannel,
  candidate: ResolvedKeyCandidate,
  prompt: string,
  opts: RunIsolatedChannelOptions,
  hasSiblingKeys: boolean,
): Promise<{ result: string; accountUsed: string; keyId: string }> {
  const candidateProvider = detectAiProviderFromKey(candidate.apiKey);
  const providerMeta = getAiProviderMeta(candidateProvider);
  try {
    const channelRole = getEffectiveChannelRole(channel);
    const guardrailsBlock = buildGuardrailsSystemPromptBlock();
    const mergedSystemInstruction = [
      channelRole?.systemInstruction,
      guardrailsBlock,
      opts.systemInstruction,
    ]
      .filter(Boolean)
      .join('\n\n');

    const preferredOverride =
      channelRole.preferredModel && channelRole.preferredModel !== 'auto'
        ? normalizeGeminiModelId(channelRole.preferredModel)
        : undefined;
    const response = await callSingleKeyByProvider({
      apiKey: candidate.apiKey,
      provider: candidateProvider,
      model: opts.model || preferredOverride,
      prompt,
      systemInstruction: mergedSystemInstruction || undefined,
      jsonOutput: Boolean(opts.jsonOutput || opts.responseSchema),
      responseSchema: opts.responseSchema,
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error(`${providerMeta.shortLabel}: استجابة فارغة من النموذج.`);
    }

    if (!candidate.isFallbackLegacy && !candidate.id.startsWith('pool_')) {
      markIsolatedKeySuccess(candidate.id, response.model, response.provider);
    }
    markPoolKeySuccess(candidate.apiKey);

    return {
      result: text,
      accountUsed: candidate.accountName,
      keyId: candidate.id,
    };
  } catch (err) {
    const friendly = formatMultiProviderError(err, candidateProvider);
    const lower = friendly.message.toLowerCase();
    const isTransient =
      lower.includes('429') ||
      lower.includes('503') ||
      lower.includes('unavailable') ||
      lower.includes('overloaded') ||
      lower.includes('timeout') ||
      lower.includes('quota') ||
      lower.includes('ضغط طلبات') ||
      lower.includes('الشبكة') ||
      lower.includes('network') ||
      lower.includes('حصة');

    if (!candidate.isFallbackLegacy && !candidate.id.startsWith('pool_')) {
      markIsolatedKeyFailure(candidate.id, friendly, isTransient, hasSiblingKeys);
    }
    markPoolKeyFailure(candidate.apiKey, friendly.message, {
      isTransient,
      hasSiblingKeys,
    });

    opts.onChannelFailure?.({
      channel,
      accountName: candidate.accountName,
      errorMessage: friendly.message,
    });

    throw friendly;
  }
}

/**
 * Executes a Gemini/AI prompt strictly inside the specified isolated channel,
 * rotating across active keys within that same channel on 429/503/errors
 * using resilient multi-provider & model fallback.
 */
export async function runOnIsolatedChannel(
  channel: StrictAgentChannel,
  prompt: string,
  jsonOutputOrOpts: boolean | RunIsolatedChannelOptions = true,
): Promise<{ result: string; accountUsed: string; keyId: string }> {
  const opts: RunIsolatedChannelOptions =
    typeof jsonOutputOrOpts === 'boolean' ? { jsonOutput: jsonOutputOrOpts } : jsonOutputOrOpts;

  if (!opts.ignoreWorkspacePause && !isChannelWorkspaceActive(channel)) {
    const effRole = getEffectiveChannelRole(channel);
    throw new Error(
      `الشخصية "${effRole.titleAr}" متوقفة مؤقتاً. فعّلها من إدارة الشخصيات لتشغيلها.`,
    );
  }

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
      return await executeCandidateOnChannel(channel, candidate, prompt, opts, candidates.length > 1);
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(`تعذرت الاستجابة في قناة (${channel}).`);
}

export function getChannelSummaryStats(): Record<
  StrictAgentChannel,
  { total: number; active: number; totalRequests: number; errors: number }
> {
  const all = getIsolatedKeys();
  const base: Record<
    StrictAgentChannel,
    { total: number; active: number; totalRequests: number; errors: number }
  > = {
    supervisor: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    data_secrets: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    news_publish: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    auto_coding: { total: 0, active: 0, totalRequests: 0, errors: 0 },
    health_guard: { total: 0, active: 0, totalRequests: 0, errors: 0 },
  };
  for (const k of all) {
    const slot = base[k.channel];
    if (!slot) continue;
    slot.total += 1;
    if (k.active) slot.active += 1;
    slot.totalRequests += k.requestsCount || 0;
    if (k.lastError) slot.errors += 1;
  }
  return base;
}

export function isChannelWorkspaceActive(channel: StrictAgentChannel): boolean {
  try {
    const raw = getSafeStorage()?.getItem('ai_workspace_builtin_status_v1');
    if (!raw) return true;
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed?.[`builtin_${channel}`] !== 'paused';
  } catch {
    return true;
  }
}

export function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export interface RunChannelWithServerFallbackOptions extends RunIsolatedChannelOptions {
  agentName?: string;
  domainScope?: string;
  lang?: 'ar' | 'en';
  platformSummary?: string;
  allowServerFallback?: boolean;
  allowCrossChannelFallback?: boolean;
  skipDedicatedKeys?: boolean;
}

/**
 * Executes a section prompt strictly on the target specialist channel's isolated keys first,
 * and falls back cleanly without repeating already-failed keys across owner backup, server secret,
 * shared Multi-Key Pool, cross-channel backup, and Groq/OpenRouter backup.
 */
export async function runChannelWithServerFallback(
  channel: StrictAgentChannel,
  prompt: string,
  opts: RunChannelWithServerFallbackOptions = {},
): Promise<{
  result: string;
  accountUsed: string;
  keyId: string;
  source: 'channel_key' | 'server_secret';
}> {
  if (!opts.ignoreWorkspacePause && !isChannelWorkspaceActive(channel)) {
    const effRole = getEffectiveChannelRole(channel);
    throw new Error(
      `الشخصية "${effRole.titleAr}" متوقفة مؤقتاً. فعّلها من إدارة الشخصيات لتشغيلها.`,
    );
  }

  const candidates = resolveChannelKeyCandidates(channel, {
    apiKeyOverride: opts.apiKeyOverride,
    allowLegacyFallback: opts.allowLegacyFallback,
  });

  const allowBackup = opts.allowLegacyFallback !== false;
  const triedKeys = new Set<string>();
  let clientError: unknown = null;

  if (!opts.skipDedicatedKeys && candidates.length > 0) {
    for (const candidate of candidates) {
      triedKeys.add(candidate.apiKey);
      try {
        const res = await executeCandidateOnChannel(
          channel,
          candidate,
          prompt,
          opts,
          candidates.length > 1 || allowBackup,
        );
        return { ...res, source: 'channel_key' };
      } catch (err) {
        clientError = err;
      }
    }
  } else {
    for (const candidate of candidates) {
      triedKeys.add(candidate.apiKey);
    }
  }

  // Silent secondary attempt via general owner backup before server secret
  if (allowBackup) {
    const extraKeys: ResolvedKeyCandidate[] = [];
    const ownerBackup = loadOwnerGeminiKey().trim();
    if (ownerBackup.length >= 10 && !triedKeys.has(ownerBackup)) {
      triedKeys.add(ownerBackup);
      extraKeys.push({
        id: 'owner_general_backup',
        accountName: `المفتاح الاحتياطي العام (${maskApiKey(ownerBackup)})`,
        apiKey: ownerBackup,
        channel,
        isFallbackLegacy: true,
      });
    }

    for (const extra of extraKeys) {
      try {
        const res = await executeCandidateOnChannel(channel, extra, prompt, opts, true);
        return { ...res, source: 'channel_key' };
      } catch (err) {
        clientError = err;
      }
    }
  }

  if (opts.allowServerFallback !== false && typeof fetch === 'function') {
    const roleDef = getEffectiveChannelRole(channel);
    const guardrailsBlock = buildGuardrailsSystemPromptBlock();
    const roleInstruction = [roleDef?.systemInstruction, guardrailsBlock, opts.systemInstruction]
      .filter(Boolean)
      .join('\n\n');

    if (!isStaticHostingEnvironment()) {
      try {
        const res = await fetch('/api/ai-agents/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentName: opts.agentName || roleDef?.titleEn || channel,
            roleDescription: roleInstruction || roleDef?.jobEn || channel,
            domainScope: opts.domainScope || channel,
            message: prompt,
            platformSummary: opts.platformSummary || '',
            lang: opts.lang || 'ar',
            jsonOutput: Boolean(opts.jsonOutput || opts.responseSchema),
            ...(opts.responseSchema ? { responseSchema: opts.responseSchema } : {}),
            ...(opts.model ? { model: opts.model } : {}),
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        const isJsonRes = contentType.includes('application/json');
        const data = isJsonRes
          ? ((await res.json().catch(() => ({}))) as { reply?: string; error?: string })
          : {};
        if (res.ok && isJsonRes && typeof data.reply === 'string' && data.reply.trim()) {
          return {
            result: data.reply.trim(),
            accountUsed: 'Server Gemini Secret',
            keyId: 'server_secret',
            source: 'server_secret',
          };
        }
        if (!clientError && isJsonRes && data.error) {
          clientError = new Error(data.error);
        }
      } catch (serverErr) {
        if (!clientError && serverErr instanceof Error) {
          clientError = serverErr;
        }
      }
    }

    if (hasMapProxyEndpoint()) {
      try {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: roleInstruction || roleDef?.jobEn || undefined,
            prompt,
            jsonOutput: Boolean(opts.jsonOutput || opts.responseSchema),
            ...(opts.model ? { model: opts.model } : {}),
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        const isJsonRes = contentType.includes('application/json');
        const data = isJsonRes
          ? ((await res.json().catch(() => ({}))) as { ok?: boolean; text?: string; reply?: string; error?: string })
          : {};
        const replyText = (data.text || data.reply || '').trim();
        if (res.ok && isJsonRes && data.ok !== false && replyText) {
          return {
            result: replyText,
            accountUsed: 'Cloudflare AI Gateway',
            keyId: 'server_secret',
            source: 'server_secret',
          };
        }
        if (!clientError && isJsonRes && data.error) {
          clientError = new Error(data.error);
        }
      } catch (gwErr) {
        if (!clientError && gwErr instanceof Error) {
          clientError = gwErr;
        }
      }
    }
  }

  // Shared Multi-Key Pool & Cross-channel safety-net fallback
  if (allowBackup) {
    const sharedPoolKeys = getAvailableKeysForAgent(channel).filter(
      (r) => r.agentScope === 'shared' && r.key.trim().length >= 10 && !triedKeys.has(r.key.trim()),
    );
    for (const rec of sharedPoolKeys) {
      const cleanPool = rec.key.trim();
      if (triedKeys.has(cleanPool)) continue;
      triedKeys.add(cleanPool);
      try {
        const res = await executeCandidateOnChannel(
          channel,
          {
            id: `pool_shared_${maskApiKey(cleanPool)}`,
            accountName: `مسبح المفاتيح المشترك (${maskApiKey(cleanPool)})`,
            apiKey: cleanPool,
            channel,
            isFallbackLegacy: true,
          },
          prompt,
          { ...opts, ignoreWorkspacePause: true },
          true,
        );
        return { ...res, source: 'channel_key' };
      } catch (err) {
        clientError = err;
      }
    }
  }

  if (opts.allowCrossChannelFallback !== false && allowBackup) {
    const preferredOrder: StrictAgentChannel[] = [
      'health_guard',
      'supervisor',
      'auto_coding',
      'data_secrets',
      'news_publish',
    ];
    const allKeys = getIsolatedKeys().filter(
      (k) => k.active && k.channel !== channel && k.apiKey.trim().length >= 10 && !triedKeys.has(k.apiKey.trim()),
    );
    allKeys.sort((a, b) => {
      const ia = preferredOrder.indexOf(a.channel);
      const ib = preferredOrder.indexOf(b.channel);
      if (ia !== ib) return ia - ib;
      return (a.requestsCount || 0) - (b.requestsCount || 0);
    });

    for (const crossKey of allKeys) {
      const cleanCross = crossKey.apiKey.trim();
      if (triedKeys.has(cleanCross)) continue;
      triedKeys.add(cleanCross);
      try {
        const res = await executeCandidateOnChannel(
          channel,
          {
            id: crossKey.id,
            accountName: `${crossKey.accountName} (احتياط مشترك ${maskApiKey(cleanCross)})`,
            apiKey: cleanCross,
            channel: crossKey.channel,
          },
          prompt,
          { ...opts, ignoreWorkspacePause: true },
          true,
        );
        return {
          ...res,
          source: 'channel_key',
        };
      } catch (err) {
        clientError = err;
      }
    }
  }

  // Ultimate silent rescue: Free Groq / OpenRouter backup provider configured by owner
  if (allowBackup) {
    const backupCfg = loadBackupProviderConfig();
    if (backupCfg && backupCfg.enabled) {
      try {
        const roleDef = getEffectiveChannelRole(channel);
        const guardrailsBlock = buildGuardrailsSystemPromptBlock();
        const roleInstruction = [roleDef?.systemInstruction, guardrailsBlock, opts.systemInstruction]
          .filter(Boolean)
          .join('\n\n');
        const backupRes = await callBackupProviderChat({
          prompt,
          systemInstruction: roleInstruction || undefined,
          jsonOutput: Boolean(opts.jsonOutput || opts.responseSchema),
        });
        return {
          result: backupRes.text,
          accountUsed: backupRes.accountUsed,
          keyId: `backup_${backupRes.provider}`,
          source: 'server_secret',
        };
      } catch (backupErr) {
        if (!clientError && backupErr instanceof Error) {
          clientError = backupErr;
        }
      }
    }
  }

  if (clientError instanceof Error) {
    throw clientError;
  }
  throw new Error(
    `لا يوجد مفتاح مفعّل في قناة (${channel}) داخل صفحة الأدمن أو في إعدادات الخادم.`,
  );
}
