import { emitRoomTransferPulse } from './fiveRooms3DBridge';
import { AppErrorLogItem, ErrorCategory, recordErrorLog } from './multiKeyPoolManager';
import { subscribeCircuitFailover } from './multiSourceService';
import {
  loadSupervisorIssues,
  saveSupervisorIssues,
  SupervisorIssueReport,
} from './supervisorAgent';
import type { StrictAgentChannel } from './strictIsolatedAgentHub';

export interface InterceptedIncidentInput {
  category: ErrorCategory;
  source: string;
  message: string;
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
  codeExcerpt?: string;
  targetChannel?: StrictAgentChannel;
}

const DEDUPE_WINDOW_MS = 10_000;
const recentFingerprints = new Map<string, number>();

let installed = false;
let cleanupFn: (() => void) | null = null;

function isNoisyNonActionableMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('resizeobserver loop') ||
    lower.includes('websocket') ||
    lower.includes('hmr') ||
    lower.includes('script error.')
  );
}

function resolveDomainAndTarget(
  category: ErrorCategory,
  source: string,
  explicitTarget?: StrictAgentChannel,
): { domain: SupervisorIssueReport['domain']; target: StrictAgentChannel } {
  if (explicitTarget) {
    return {
      domain:
        explicitTarget === 'data_secrets'
          ? 'secrets_maps'
          : explicitTarget === 'news_publish'
            ? 'news'
            : category === 'api_key'
              ? 'key_failure'
              : 'coding_bug',
      target: explicitTarget,
    };
  }
  const lowerSource = `${source}`.toLowerCase();
  if (category === 'api_key') {
    return { domain: 'key_failure', target: 'health_guard' };
  }
  if (category === 'network_data') {
    if (lowerSource.includes('news')) return { domain: 'news', target: 'news_publish' };
    if (lowerSource.includes('map') || lowerSource.includes('secret')) {
      return { domain: 'secrets_maps', target: 'data_secrets' };
    }
    return { domain: 'secrets_maps', target: 'health_guard' };
  }
  return { domain: 'coding_bug', target: 'auto_coding' };
}

/**
 * Captures any runtime JS error, unhandled rejection, or map/news/data API failure,
 * stores a structured record in Error Logs + dispatches a live Supervisor report & 5-room pulse.
 */
export function captureSelfHealingIncident(
  input: InterceptedIncidentInput,
): { logItem: AppErrorLogItem | null; issueReport: SupervisorIssueReport | null } {
  const cleanMsg = (input.message || '').trim();
  if (!cleanMsg || isNoisyNonActionableMessage(cleanMsg)) {
    return { logItem: null, issueReport: null };
  }

  const fingerprint = `${input.category}|${input.source}|${cleanMsg.slice(0, 100)}`;
  const now = Date.now();
  const prevAt = recentFingerprints.get(fingerprint);
  if (prevAt && now - prevAt < DEDUPE_WINDOW_MS) {
    return { logItem: null, issueReport: null };
  }
  recentFingerprints.set(fingerprint, now);
  if (recentFingerprints.size > 100) {
    for (const [k, ts] of recentFingerprints.entries()) {
      if (now - ts > DEDUPE_WINDOW_MS) recentFingerprints.delete(k);
    }
  }

  const logItem = recordErrorLog({
    category: input.category,
    source: input.source,
    message: cleanMsg.slice(0, 400),
    fileName: input.fileName,
    lineNumber: input.lineNumber,
    columnNumber: input.columnNumber,
    codeExcerpt: input.codeExcerpt?.slice(0, 500),
  });

  const { domain, target } = resolveDomainAndTarget(
    input.category,
    input.source,
    input.targetChannel,
  );

  const locationTag = input.fileName
    ? `${input.fileName}${input.lineNumber ? `:${input.lineNumber}` : ''}`
    : input.source;

  const newIssue: SupervisorIssueReport = {
    id: `heal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    domain,
    sourceChannelOrKey: locationTag.slice(0, 120),
    errorMessage: cleanMsg.slice(0, 260),
    verifiedBySupervisor: true,
    supervisorAccount: 'Global Self-Healing Interceptor',
    assignedTargetChannel: target,
    dispatchInstruction: input.codeExcerpt
      ? `تحقق من الملف (${locationTag}) وأصلح العطل التالي دون المساس بعزل arma_reforger:\n${input.codeExcerpt.slice(0, 320)}`
      : `تشخيص ومعالجة العطل المرصود في (${locationTag}): ${cleanMsg.slice(0, 180)}`,
    status: 'dispatched',
    createdAt: new Date().toISOString(),
  };

  const existingIssues = loadSupervisorIssues();
  saveSupervisorIssues([newIssue, ...existingIssues]);

  emitRoomTransferPulse({
    from: 'health_guard',
    to: 'supervisor',
    label: `رصد عطل تلقائي: ${locationTag.slice(0, 55)}`,
  });
  emitRoomTransferPulse({
    from: 'supervisor',
    to: target,
    label: `إحالة للإصلاح (${target}): ${cleanMsg.slice(0, 55)}`,
  });

  return { logItem, issueReport: newIssue };
}

export function reportDataOrMapFailure(params: {
  source: string;
  message: string;
  urlOrPath?: string;
  targetChannel?: 'data_secrets' | 'news_publish' | 'health_guard';
}): void {
  captureSelfHealingIncident({
    category: 'network_data',
    source: params.source,
    message: params.message,
    fileName: params.urlOrPath,
    targetChannel: params.targetChannel || 'data_secrets',
  });
}

export function installGlobalSelfHealingInterceptor(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (installed && cleanupFn) return cleanupFn;

  const onWindowError = (event: ErrorEvent) => {
    const fileName = event.filename || 'window.onerror';
    const message = event.message || String(event.error || 'Unknown runtime error');
    const stackExcerpt =
      event.error instanceof Error && event.error.stack
        ? event.error.stack.split('\n').slice(0, 5).join('\n')
        : undefined;

    captureSelfHealingIncident({
      category: 'runtime',
      source: 'Runtime Error',
      message,
      fileName,
      lineNumber: event.lineno || undefined,
      columnNumber: event.colno || undefined,
      codeExcerpt: stackExcerpt,
      targetChannel: 'auto_coding',
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message =
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Unhandled promise rejection';
    const stackExcerpt =
      reason instanceof Error && reason.stack
        ? reason.stack.split('\n').slice(0, 5).join('\n')
        : undefined;

    captureSelfHealingIncident({
      category: 'runtime',
      source: 'Unhandled Rejection',
      message,
      fileName: 'promise-rejection',
      codeExcerpt: stackExcerpt,
      targetChannel: 'auto_coding',
    });
  };

  const unsubCircuit = subscribeCircuitFailover((evt) => {
    if (evt.circuitTripped) {
      captureSelfHealingIncident({
        category: 'network_data',
        source: `Map Source Failover (${evt.gameId || 'map'})`,
        message: `تعثر مصدر الخريطة (${evt.fromUrl.slice(0, 80)}) وتم التبديل الصامت إلى ${evt.toLabel || evt.toUrl.slice(0, 80)}`,
        fileName: evt.fromUrl.slice(0, 120),
        targetChannel: 'data_secrets',
      });
    }
  });

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  installed = true;

  cleanupFn = () => {
    unsubCircuit();
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    installed = false;
    cleanupFn = null;
  };

  return cleanupFn;
}
