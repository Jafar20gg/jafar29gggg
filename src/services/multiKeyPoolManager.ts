import type { AgentRoleId } from './aiMeetingRoom';
import { emitRoomTransferPulse } from './fiveRooms3DBridge';

export type ErrorCategory = 'api_key' | 'runtime' | 'network_data' | 'seo_build';

export interface AppErrorLogItem {
  id: string;
  category: ErrorCategory;
  source: string;
  message: string;
  keyMask?: string;
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
  codeExcerpt?: string;
  createdAt: string;
  resolved: boolean;
}

export interface KeyHealthRecord {
  key: string;
  mask: string;
  agentScope: AgentRoleId | 'shared';
  successCount: number;
  failCount: number;
  cooldownUntil: number;
  lastUsedAt?: string;
  lastError?: string;
}

export const KEY_POOL_UPDATED_EVENT = 'atlas:key-pool-updated';
export const ERROR_LOGS_UPDATED_EVENT = 'atlas:error-logs-updated';

const KEY_POOL_STORAGE_KEY = 'ai_multi_key_pool_v1';
const ERROR_LOG_STORAGE_KEY = 'platform_error_logs_v1';
const COOLDOWN_MS = 60_000;

let inMemoryKeysFallback: KeyHealthRecord[] = [];
let inMemoryErrorsFallback: AppErrorLogItem[] = [];

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function emitBrowserEvent(name: string): void {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent(name));
    }
  } catch {
    // ignore outside browser DOM
  }
}

/**
 * Masks any API key exposing strictly its last 4 characters.
 */
export function maskKey(rawKey: string): string {
  const clean = (rawKey || '').trim();
  if (!clean) return 'غير مضبوط';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

/**
 * Extracts and cleans bulk API keys separated by newlines, commas, semicolons, or whitespace.
 */
export function parseBulkApiKeys(input: string): string[] {
  if (!input?.trim()) return [];
  const parts = input
    .split(/[\r\n,;\s]+/)
    .map((item) => item.replace(/^["']|["']$/g, '').trim())
    .filter((item) => item.length >= 12);
  return Array.from(new Set(parts));
}

function readKeyRecords(): KeyHealthRecord[] {
  try {
    const raw = getSafeStorage()?.getItem(KEY_POOL_STORAGE_KEY);
    if (!raw) return [...inMemoryKeysFallback];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...inMemoryKeysFallback];
  } catch {
    return [...inMemoryKeysFallback];
  }
}

function writeKeyRecords(records: KeyHealthRecord[]): KeyHealthRecord[] {
  inMemoryKeysFallback = records;
  try {
    getSafeStorage()?.setItem(KEY_POOL_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage errors
  }
  emitBrowserEvent(KEY_POOL_UPDATED_EVENT);
  return records;
}

export function loadKeyPoolSnapshot(): KeyHealthRecord[] {
  autoDiscoverEnvKeys();
  return readKeyRecords();
}

/**
 * Auto-discovers public client Vite keys (or Node test/env keys without bundling server secrets into Vite)
 * and registers any unique keys into the shared backup pool.
 */
export function autoDiscoverEnvKeys(): string[] {
  const discovered: string[] = [];

  try {
    const metaEnv =
      typeof import.meta !== 'undefined'
        ? (import.meta as { env?: Record<string, string | undefined> }).env
        : undefined;
    for (const val of [metaEnv?.VITE_GEMINI_API_KEY, metaEnv?.VITE_GEMINI_API_KEYS]) {
      if (typeof val === 'string' && val.trim()) {
        discovered.push(...parseBulkApiKeys(val));
      }
    }
  } catch {
    // ignore import.meta failures
  }

  try {
    if (typeof process !== 'undefined' && process.env) {
      for (const val of [
        process.env.GEMINI_API_KEY,
        process.env.GOOGLE_API_KEY,
        process.env.GEMINI_API_KEYS,
        process.env.VITE_GEMINI_API_KEY,
        process.env.VITE_GEMINI_API_KEYS,
      ]) {
        if (typeof val === 'string' && val.trim()) {
          discovered.push(...parseBulkApiKeys(val));
        }
      }
    }
  } catch {
    // ignore process failures
  }

  const uniqueEnvKeys = Array.from(new Set(discovered));
  if (uniqueEnvKeys.length > 0) {
    const current = readKeyRecords();
    const existingSet = new Set(current.map((r) => r.key));
    const hasNew = uniqueEnvKeys.some((k) => !existingSet.has(k));
    if (hasNew) {
      registerKeysInPool(uniqueEnvKeys, 'shared');
    }
  }

  return uniqueEnvKeys;
}

export function registerKeysInPool(
  keys: string[],
  agentScope: AgentRoleId | 'shared' = 'shared',
): KeyHealthRecord[] {
  const current = readKeyRecords();
  const map = new Map<string, KeyHealthRecord>();

  for (const item of current) {
    map.set(item.key, item);
  }

  for (const raw of keys) {
    const clean = raw.trim();
    if (clean.length < 12) continue;
    const existing = map.get(clean);
    if (!existing) {
      map.set(clean, {
        key: clean,
        mask: maskKey(clean),
        agentScope,
        successCount: 0,
        failCount: 0,
        cooldownUntil: 0,
      });
    } else if (existing.agentScope === 'shared' && agentScope !== 'shared') {
      map.set(clean, { ...existing, agentScope });
    }
  }

  return writeKeyRecords(Array.from(map.values()));
}

export function removeKeyFromPool(keyToRemove: string): KeyHealthRecord[] {
  const next = readKeyRecords().filter((r) => r.key !== keyToRemove);
  return writeKeyRecords(next);
}

export function getAvailableKeysForAgent(agent: AgentRoleId): KeyHealthRecord[] {
  autoDiscoverEnvKeys();
  const now = Date.now();
  const all = readKeyRecords();

  const agentSpecific = all.filter((r) => r.agentScope === agent);
  const shared = all.filter((r) => r.agentScope === 'shared');
  const ordered = [...agentSpecific, ...shared];

  const ready = ordered.filter((r) => (r.cooldownUntil || 0) <= now);
  return ready.length > 0 ? ready : ordered;
}

export function markKeySuccess(key: string): void {
  const all = readKeyRecords();
  let changed = false;
  const next = all.map((r) => {
    if (r.key !== key) return r;
    changed = true;
    return {
      ...r,
      successCount: r.successCount + 1,
      cooldownUntil: 0,
      lastUsedAt: new Date().toISOString(),
      lastError: undefined,
    };
  });
  if (changed) writeKeyRecords(next);
}

export function markKeyFailure(key: string, reason: string): void {
  const now = Date.now();
  const all = readKeyRecords();
  let changed = false;
  const next = all.map((r) => {
    if (r.key !== key) return r;
    changed = true;
    return {
      ...r,
      failCount: r.failCount + 1,
      cooldownUntil: now + COOLDOWN_MS,
      lastUsedAt: new Date().toISOString(),
      lastError: reason.slice(0, 180),
    };
  });
  if (changed) {
    writeKeyRecords(next);
    recordErrorLog({
      category: 'api_key',
      source: 'Multi-Key Pool',
      message: reason.slice(0, 200),
      keyMask: maskKey(key),
    });
    emitRoomTransferPulse({
      from: 'health_guard',
      to: 'supervisor',
      label: `تهدئة مفتاح (${maskKey(key)}) والتبديل للتالي`,
    });
  }
}

export function getErrorLogs(): AppErrorLogItem[] {
  try {
    const raw = getSafeStorage()?.getItem(ERROR_LOG_STORAGE_KEY);
    if (!raw) return [...inMemoryErrorsFallback];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...inMemoryErrorsFallback];
  } catch {
    return [...inMemoryErrorsFallback];
  }
}

export function recordErrorLog(params: {
  category: ErrorCategory;
  source: string;
  message: string;
  keyMask?: string;
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
  codeExcerpt?: string;
}): AppErrorLogItem {
  const item: AppErrorLogItem = {
    id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: params.category,
    source: params.source,
    message: params.message,
    keyMask: params.keyMask,
    fileName: params.fileName,
    lineNumber: params.lineNumber,
    columnNumber: params.columnNumber,
    codeExcerpt: params.codeExcerpt,
    createdAt: new Date().toISOString(),
    resolved: false,
  };

  const current = getErrorLogs();
  const next = [item, ...current].slice(0, 150);
  inMemoryErrorsFallback = next;
  try {
    getSafeStorage()?.setItem(ERROR_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  emitBrowserEvent(ERROR_LOGS_UPDATED_EVENT);
  return item;
}

export function markErrorResolved(errorId: string): AppErrorLogItem[] {
  const next = getErrorLogs().map((e) => (e.id === errorId ? { ...e, resolved: true } : e));
  inMemoryErrorsFallback = next;
  try {
    getSafeStorage()?.setItem(ERROR_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  emitBrowserEvent(ERROR_LOGS_UPDATED_EVENT);
  return next;
}

export function clearErrorLogs(): void {
  inMemoryErrorsFallback = [];
  try {
    getSafeStorage()?.removeItem(ERROR_LOG_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  emitBrowserEvent(ERROR_LOGS_UPDATED_EVENT);
}
