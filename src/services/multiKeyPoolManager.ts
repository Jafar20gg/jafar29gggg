import type { AgentRoleId } from './aiMeetingRoom';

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
  const storage = getSafeStorage();
  if (!storage) return [...inMemoryKeysFallback];
  try {
    const raw = storage.getItem(KEY_POOL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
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
 * Server-side Gemini secrets remain strictly on the backend (`/api/gemini/generate`).
 * This browser pool helper returns an empty array without reading client env vars.
 */
export function autoDiscoverEnvKeys(): string[] {
  return [];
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

function dispatchPoolPulse(from: AgentRoleId, to: AgentRoleId, label: string): void {
  const pulse = {
    id: `pulse_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    from,
    to,
    label: label.trim().slice(0, 140),
    timestamp: new Date().toISOString(),
  };
  try {
    const storage = getSafeStorage();
    if (storage) {
      const raw = storage.getItem('atlas_five_rooms_pulses_v1');
      const prev = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(prev) ? [pulse, ...prev].slice(0, 24) : [pulse];
      storage.setItem('atlas_five_rooms_pulses_v1', JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('atlas:five-rooms-pulse', { detail: pulse }));
    }
  } catch {
    // ignore outside browser DOM
  }
}

export function markKeyFailure(
  key: string,
  reason: string,
  opts?: { isTransient?: boolean; hasSiblingKeys?: boolean },
): void {
  // Never freeze a sole key or spam error logs on transient 503/network congestion
  if (opts?.isTransient && !opts?.hasSiblingKeys) {
    return;
  }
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
    dispatchPoolPulse(
      'health_guard',
      'supervisor',
      `تهدئة مفتاح (${maskKey(key)}) والتبديل للتالي`,
    );
  }
}

export function getErrorLogs(): AppErrorLogItem[] {
  const storage = getSafeStorage();
  if (!storage) return [...inMemoryErrorsFallback];
  try {
    const raw = storage.getItem(ERROR_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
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
