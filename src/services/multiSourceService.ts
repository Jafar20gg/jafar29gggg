import {
  ExploreMapConfig,
  MapBackupSource,
  MapSourceType,
} from '../types';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerConfig {
  failureThreshold: number;
  cooldownMs: number;
  probeTimeoutMs: number;
}

export const DEFAULT_CIRCUIT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 2,
  cooldownMs: 30_000,
  probeTimeoutMs: 4_500,
};

export interface CircuitRecord {
  url: string;
  state: CircuitState;
  failureCount: number;
  successCount: number;
  lastFailureAtMs: number;
  openedAtMs: number;
}

export interface PrioritySourceCandidate {
  sourceType: MapSourceType;
  rawUrl: string;
  resolvedUrl: string;
  label?: string;
  priorityIndex: number; // -1 = primary, 0+ = backup index
}

export interface FailoverSwitchEvent {
  resourceKind: 'map' | 'data' | 'embed';
  gameId?: string;
  mapId?: string;
  fromUrl: string;
  toUrl: string;
  toLabel?: string;
  usedBackupIndex: number;
  circuitTripped: boolean;
  timestampMs: number;
}

export type FailoverListener = (event: FailoverSwitchEvent) => void;

const circuits = new Map<string, CircuitRecord>();
const listeners = new Set<FailoverListener>();

function normalizeKey(url: string): string {
  return url.trim();
}

export function subscribeCircuitFailover(listener: FailoverListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitCircuitFailover(event: FailoverSwitchEvent): void {
  listeners.forEach((fn) => {
    try {
      fn(event);
    } catch {
      // Never let a UI toast listener break source failover
    }
  });
}

export function getCircuitRecord(
  url: string,
  now = Date.now(),
  config: CircuitBreakerConfig = DEFAULT_CIRCUIT_CONFIG,
): CircuitRecord {
  const key = normalizeKey(url);
  const existing = circuits.get(key);
  if (!existing) {
    return {
      url: key,
      state: 'CLOSED',
      failureCount: 0,
      successCount: 0,
      lastFailureAtMs: 0,
      openedAtMs: 0,
    };
  }
  if (existing.state === 'OPEN' && now - existing.openedAtMs >= config.cooldownMs) {
    const halfOpen: CircuitRecord = {
      ...existing,
      state: 'HALF_OPEN',
    };
    circuits.set(key, halfOpen);
    return halfOpen;
  }
  return existing;
}

export function isSourceAllowedByCircuit(
  url: string,
  now = Date.now(),
  config: CircuitBreakerConfig = DEFAULT_CIRCUIT_CONFIG,
): boolean {
  const rec = getCircuitRecord(url, now, config);
  return rec.state !== 'OPEN';
}

export function recordProviderSuccess(url: string): CircuitRecord {
  const key = normalizeKey(url);
  const prev = circuits.get(key);
  const next: CircuitRecord = {
    url: key,
    state: 'CLOSED',
    failureCount: 0,
    successCount: (prev?.successCount || 0) + 1,
    lastFailureAtMs: prev?.lastFailureAtMs || 0,
    openedAtMs: 0,
  };
  circuits.set(key, next);
  return next;
}

export function recordProviderFailure(
  url: string,
  now = Date.now(),
  config: CircuitBreakerConfig = DEFAULT_CIRCUIT_CONFIG,
): { record: CircuitRecord; tripped: boolean } {
  const key = normalizeKey(url);
  const prev = getCircuitRecord(key, now, config);
  const nextFailureCount = prev.failureCount + 1;
  const shouldOpen = prev.state === 'HALF_OPEN' || nextFailureCount >= config.failureThreshold;
  const next: CircuitRecord = {
    url: key,
    state: shouldOpen ? 'OPEN' : 'CLOSED',
    failureCount: nextFailureCount,
    successCount: prev.successCount,
    lastFailureAtMs: now,
    openedAtMs: shouldOpen ? now : 0,
  };
  circuits.set(key, next);
  return {
    record: next,
    tripped: shouldOpen && prev.state !== 'OPEN',
  };
}

export function resetAllCircuitBreakers(): void {
  circuits.clear();
}

export function listAllCircuitRecords(now = Date.now()): CircuitRecord[] {
  return Array.from(circuits.keys()).map((key) => getCircuitRecord(key, now));
}

export function buildPriorityMapSourceList(
  mapConfig: ExploreMapConfig,
  resolveUrl: (raw: string) => string,
  sanitizeBackups: (items: MapBackupSource[]) => MapBackupSource[],
  primaryResolvedOverride?: string,
  extraFallbackUrls: string[] = [],
): PrioritySourceCandidate[] {
  const list: PrioritySourceCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (cand: PrioritySourceCandidate) => {
    const clean = cand.resolvedUrl.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    list.push(cand);
  };

  const primaryRaw = primaryResolvedOverride || mapConfig.sourceUrl || mapConfig.imageUrl || '';
  const primaryType: MapSourceType = mapConfig.sourceType || 'image_url';
  if (primaryRaw) {
    pushCandidate({
      sourceType: primaryType,
      rawUrl: primaryRaw,
      resolvedUrl: primaryType === 'uploaded_image' ? primaryRaw : resolveUrl(primaryRaw),
      label: mapConfig.name,
      priorityIndex: -1,
    });
  }

  const backups = sanitizeBackups(mapConfig.backupSources || []);
  backups.forEach((b, idx) => {
    pushCandidate({
      sourceType: b.sourceType,
      rawUrl: b.sourceUrl,
      resolvedUrl: resolveUrl(b.sourceUrl),
      label: b.label,
      priorityIndex: idx,
    });
  });

  extraFallbackUrls.forEach((rawFallback, extraIdx) => {
    pushCandidate({
      sourceType: 'image_url',
      rawUrl: rawFallback,
      resolvedUrl: resolveUrl(rawFallback),
      label: 'Atlas Safe Fallback',
      priorityIndex: backups.length + extraIdx,
    });
  });

  return list;
}

export interface PriorityMapResolutionResult {
  candidate: PrioritySourceCandidate;
  switchedFromPrimary: boolean;
  circuitTripped: boolean;
}

export async function resolveMapSourceWithCircuitBreaker(params: {
  candidates: PrioritySourceCandidate[];
  probeCandidate: (candidate: PrioritySourceCandidate) => Promise<boolean>;
  gameId?: string;
  mapId?: string;
  emitSwitch?: boolean;
  config?: CircuitBreakerConfig;
}): Promise<PriorityMapResolutionResult | null> {
  const config = params.config || DEFAULT_CIRCUIT_CONFIG;
  const ordered = params.candidates;
  if (ordered.length === 0) return null;

  const primaryUrl = ordered[0].resolvedUrl;
  let anyTripped = false;
  const skippedOpenCandidates: PrioritySourceCandidate[] = [];

  for (const cand of ordered) {
    if (!isSourceAllowedByCircuit(cand.resolvedUrl, Date.now(), config)) {
      skippedOpenCandidates.push(cand);
      continue;
    }

    let ok = false;
    try {
      ok = await params.probeCandidate(cand);
    } catch {
      ok = false;
    }

    if (ok) {
      recordProviderSuccess(cand.resolvedUrl);
      const switched = cand.priorityIndex !== ordered[0].priorityIndex || cand.resolvedUrl !== primaryUrl;
      if (switched && params.emitSwitch !== false) {
        emitCircuitFailover({
          resourceKind: cand.sourceType === 'iframe_embed' ? 'embed' : 'map',
          gameId: params.gameId,
          mapId: params.mapId,
          fromUrl: primaryUrl,
          toUrl: cand.resolvedUrl,
          toLabel: cand.label,
          usedBackupIndex: cand.priorityIndex,
          circuitTripped: anyTripped,
          timestampMs: Date.now(),
        });
      }
      return {
        candidate: cand,
        switchedFromPrimary: switched,
        circuitTripped: anyTripped,
      };
    }

    const failInfo = recordProviderFailure(cand.resolvedUrl, Date.now(), config);
    if (failInfo.tripped) anyTripped = true;
  }

  // Last-resort half-open recovery pass if every circuit happened to be open
  for (const cand of skippedOpenCandidates) {
    let ok = false;
    try {
      ok = await params.probeCandidate(cand);
    } catch {
      ok = false;
    }
    if (ok) {
      recordProviderSuccess(cand.resolvedUrl);
      const switched = cand.resolvedUrl !== primaryUrl;
      if (switched && params.emitSwitch !== false) {
        emitCircuitFailover({
          resourceKind: cand.sourceType === 'iframe_embed' ? 'embed' : 'map',
          gameId: params.gameId,
          mapId: params.mapId,
          fromUrl: primaryUrl,
          toUrl: cand.resolvedUrl,
          toLabel: cand.label,
          usedBackupIndex: cand.priorityIndex,
          circuitTripped: true,
          timestampMs: Date.now(),
        });
      }
      return {
        candidate: cand,
        switchedFromPrimary: switched,
        circuitTripped: true,
      };
    }
  }

  return null;
}

export async function fetchWithCircuitBreaker<T>(params: {
  priorityUrls: string[];
  fetcher: (url: string, signal: AbortSignal) => Promise<T | null>;
  gameId?: string;
  mapId?: string;
  emitSwitch?: boolean;
  config?: CircuitBreakerConfig;
}): Promise<{ data: T; usedUrl: string; usedIndex: number; switchedFromPrimary: boolean } | null> {
  const config = params.config || DEFAULT_CIRCUIT_CONFIG;
  const cleanUrls = Array.from(
    new Set(params.priorityUrls.map((u) => u.trim()).filter((u) => u.length > 0)),
  );
  if (cleanUrls.length === 0) return null;

  const primaryUrl = cleanUrls[0];
  let anyTripped = false;

  for (let i = 0; i < cleanUrls.length; i += 1) {
    const url = cleanUrls[i];
    if (!isSourceAllowedByCircuit(url, Date.now(), config)) {
      continue;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), config.probeTimeoutMs)
      : null;

    try {
      const result = await params.fetcher(
        url,
        controller ? controller.signal : (undefined as unknown as AbortSignal),
      );
      if (result !== null && result !== undefined) {
        recordProviderSuccess(url);
        const switched = i > 0;
        if (switched && params.emitSwitch !== false) {
          emitCircuitFailover({
            resourceKind: 'data',
            gameId: params.gameId,
            mapId: params.mapId,
            fromUrl: primaryUrl,
            toUrl: url,
            usedBackupIndex: i - 1,
            circuitTripped: anyTripped,
            timestampMs: Date.now(),
          });
        }
        return {
          data: result,
          usedUrl: url,
          usedIndex: i,
          switchedFromPrimary: switched,
        };
      }
      const failInfo = recordProviderFailure(url, Date.now(), config);
      if (failInfo.tripped) anyTripped = true;
    } catch {
      const failInfo = recordProviderFailure(url, Date.now(), config);
      if (failInfo.tripped) anyTripped = true;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return null;
}
