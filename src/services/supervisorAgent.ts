import { Type } from './geminiSchemaTypes';
import {
  StrictAgentChannel,
  loadChannelHubSettings,
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';
import { recordExternalAiActivity } from './aiWorkspaceService';

export type IssueDomain =
  | 'news'
  | 'secrets_maps'
  | 'approvals'
  | 'coding_bug'
  | 'github_sync'
  | 'key_failure';

export interface SupervisorIssueReport {
  id: string;
  domain: IssueDomain;
  sourceChannelOrKey: string;
  errorMessage: string;
  verifiedBySupervisor: boolean;
  supervisorAccount?: string;
  assignedTargetChannel: StrictAgentChannel;
  dispatchInstruction: string;
  resolutionNote?: string;
  status: 'dispatched' | 'resolved' | 'needs_admin';
  createdAt: string;
  updatedAt?: string;
}

const ISSUES_STORAGE_KEY = 'supervisor_issue_reports_v1';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function loadSupervisorIssues(): SupervisorIssueReport[] {
  try {
    const raw = getSafeStorage()?.getItem(ISSUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 100) : [];
  } catch {
    return [];
  }
}

export const SUPERVISOR_ISSUES_EVENT = 'atlas:supervisor-issues-updated';

function dispatchFiveRoomsPulse(
  from: StrictAgentChannel,
  to: StrictAgentChannel,
  label: string,
): void {
  const pulse = {
    id: `pulse_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    from,
    to,
    label: label.slice(0, 140),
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
      window.dispatchEvent(
        new CustomEvent('atlas:five-rooms-pulse', {
          detail: pulse,
        }),
      );
    }
  } catch {
    // ignore event dispatch errors
  }
}

export function saveSupervisorIssues(reports: SupervisorIssueReport[]): SupervisorIssueReport[] {
  const clean = reports.slice(0, 100);
  try {
    getSafeStorage()?.setItem(ISSUES_STORAGE_KEY, JSON.stringify(clean));
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SUPERVISOR_ISSUES_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function clearResolvedSupervisorIssues(): SupervisorIssueReport[] {
  const remaining = loadSupervisorIssues().filter((r) => r.status !== 'resolved');
  return saveSupervisorIssues(remaining);
}

export function updateSupervisorIssueStatus(
  id: string,
  status: SupervisorIssueReport['status'],
  resolutionNote?: string,
): SupervisorIssueReport[] {
  const updated = loadSupervisorIssues().map((r) =>
    r.id === id
      ? {
          ...r,
          status,
          ...(resolutionNote ? { resolutionNote } : {}),
          updatedAt: new Date().toISOString(),
        }
      : r,
  );
  return saveSupervisorIssues(updated);
}

export function resolveTargetChannel(domain: IssueDomain): StrictAgentChannel {
  switch (domain) {
    case 'coding_bug':
    case 'approvals':
    case 'github_sync':
      return 'auto_coding';
    case 'news':
      return 'news_publish';
    case 'secrets_maps':
      return 'data_secrets';
    case 'key_failure':
    default:
      return 'health_guard';
  }
}

/**
 * Routes any operational issue (news, secrets/maps, approvals, coding bug, or key failure)
 * to the Supervisor (`supervisor`) channel first, with optional fallback to `health_guard`
 * per owner hub settings, logs the triage report, and dispatches auto-fix to the specialist channel.
 */
export async function supervisorInspectAndDispatch(params: {
  domain: IssueDomain;
  sourceChannelOrKey: string;
  errorMessage: string;
  contextDetails?: string;
  autoTriggerFix?: boolean;
}): Promise<SupervisorIssueReport> {
  const targetChannel = resolveTargetChannel(params.domain);
  const hubSettings = loadChannelHubSettings();

  const inspectionPrompt = [
    `أنت المشرف العام على الموقع وتراقب كل الأقسام والمفاتيح والموافقات.`,
    `المصدر المتأثر: "${params.sourceChannelOrKey}"`,
    `المجال: "${params.domain}"`,
    `المشكلة / الخطأ: "${params.errorMessage}"`,
    `تفاصيل إضافية: "${params.contextDetails || 'لا توجد تفاصيل إضافية'}"`,
    `تحقق من المشكلة وأعد JSON يحدد verified و dispatchInstruction واضحة للقسم المختص (${targetChannel}) و canAutoFix.`,
  ].join('\n');

  let dispatchInstruction = `معالجة المشكلة في (${params.sourceChannelOrKey}): ${params.errorMessage}`;
  let verifiedBySupervisor = true;
  let canAutoFix = true;
  let supervisorAccount: string | undefined;
  let inspectionFailureReason: string | undefined;

  const inspectionSchema = {
    type: Type.OBJECT,
    properties: {
      verified: { type: Type.BOOLEAN },
      dispatchInstruction: { type: Type.STRING },
      canAutoFix: { type: Type.BOOLEAN },
    },
    required: ['verified', 'dispatchInstruction', 'canAutoFix'],
  };

  try {
    const res = await runChannelWithServerFallback('supervisor', inspectionPrompt, {
      jsonOutput: true,
      allowLegacyFallback: true,
      allowServerFallback: true,
      allowCrossChannelFallback: false,
      responseSchema: inspectionSchema,
    });
    supervisorAccount = res.accountUsed;
    const parsed = JSON.parse(stripJsonCodeFence(res.result)) as {
      verified?: boolean;
      dispatchInstruction?: string;
      canAutoFix?: boolean;
    };
    verifiedBySupervisor = parsed.verified !== false;
    canAutoFix = parsed.canAutoFix !== false;
    if (typeof parsed.dispatchInstruction === 'string' && parsed.dispatchInstruction.trim()) {
      dispatchInstruction = parsed.dispatchInstruction.trim().slice(0, 400);
    }
  } catch (supErr) {
    inspectionFailureReason = supErr instanceof Error ? supErr.message : String(supErr);
    if (hubSettings.allowSupervisorHealthBackup) {
      try {
        const fallbackRes = await runChannelWithServerFallback('health_guard', inspectionPrompt, {
          jsonOutput: true,
          allowLegacyFallback: true,
          allowServerFallback: true,
          allowCrossChannelFallback: true,
          responseSchema: inspectionSchema,
        });
        supervisorAccount = `${fallbackRes.accountUsed} (احتياط)`;
        inspectionFailureReason = undefined;
        const parsed = JSON.parse(stripJsonCodeFence(fallbackRes.result)) as {
          verified?: boolean;
          dispatchInstruction?: string;
          canAutoFix?: boolean;
        };
        verifiedBySupervisor = parsed.verified !== false;
        canAutoFix = parsed.canAutoFix !== false;
        if (typeof parsed.dispatchInstruction === 'string' && parsed.dispatchInstruction.trim()) {
          dispatchInstruction = parsed.dispatchInstruction.trim().slice(0, 400);
        }
      } catch (hgErr) {
        verifiedBySupervisor = false;
        inspectionFailureReason = hgErr instanceof Error ? hgErr.message : inspectionFailureReason;
        if (targetChannel === 'health_guard') {
          canAutoFix = false;
        }
      }
    } else {
      verifiedBySupervisor = false;
      if (targetChannel === 'health_guard' || targetChannel === 'supervisor') {
        canAutoFix = false;
      }
    }
  }

  const report: SupervisorIssueReport = {
    id: `issue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    domain: params.domain,
    sourceChannelOrKey: params.sourceChannelOrKey.slice(0, 120),
    errorMessage: params.errorMessage.slice(0, 300),
    verifiedBySupervisor,
    ...(supervisorAccount ? { supervisorAccount } : {}),
    assignedTargetChannel: targetChannel,
    dispatchInstruction,
    ...(inspectionFailureReason
      ? { resolutionNote: `تعذر تحقق المشرف: ${inspectionFailureReason.slice(0, 180)}` }
      : {}),
    status: canAutoFix ? 'dispatched' : 'needs_admin',
    createdAt: new Date().toISOString(),
  };

  const current = loadSupervisorIssues();
  saveSupervisorIssues([report, ...current]);
  dispatchFiveRoomsPulse(
    params.domain === 'key_failure' ? 'health_guard' : targetChannel,
    'supervisor',
    `بلاغ: ${report.sourceChannelOrKey}`,
  );
  dispatchFiveRoomsPulse(
    'supervisor',
    report.assignedTargetChannel,
    report.dispatchInstruction,
  );
  recordExternalAiActivity({
    agentChannel: 'supervisor',
    summary: `فحص المشرف: ${report.sourceChannelOrKey} -> ${report.assignedTargetChannel}`,
    content: report.dispatchInstruction,
    status: canAutoFix ? 'completed' : 'error',
  });

  if (canAutoFix && params.autoTriggerFix !== false) {
    return (await triggerTargetChannelFix(report)).find((r) => r.id === report.id) || report;
  }

  return report;
}

export async function triggerTargetChannelFix(
  report: SupervisorIssueReport,
): Promise<SupervisorIssueReport[]> {
  const fixPrompt = [
    `بلاغ من المشرف العام على الموقع:`,
    `القسم/المفتاح المتأثر: ${report.sourceChannelOrKey}`,
    `المجال: ${report.domain}`,
    `الخطأ: ${report.errorMessage}`,
    `التعليمات: ${report.dispatchInstruction}`,
    `قدّم الحل المباشر أو خطوات الإصلاح العملية باختصار ووضوح بالعربية.`,
  ].join('\n');

  try {
    const { result, accountUsed } = await runChannelWithServerFallback(
      report.assignedTargetChannel,
      fixPrompt,
      { jsonOutput: false, allowLegacyFallback: true, allowServerFallback: true },
    );
    const updated = loadSupervisorIssues().map((item) =>
      item.id === report.id
        ? {
            ...item,
            status: 'resolved' as const,
            resolutionNote: `[${accountUsed}] ${result.trim().slice(0, 220)}`,
            updatedAt: new Date().toISOString(),
          }
        : item,
    );
    const saved = saveSupervisorIssues(updated);
    dispatchFiveRoomsPulse(
      report.assignedTargetChannel,
      'supervisor',
      `تمت المعالجة: ${report.sourceChannelOrKey}`,
    );
    recordExternalAiActivity({
      agentChannel: report.assignedTargetChannel,
      summary: `معالجة تلقائية: ${report.sourceChannelOrKey}`,
      content: result.trim().slice(0, 500),
      status: 'completed',
    });
    return saved;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'تعذر المعالجة في القسم المختص.';
    const updated = loadSupervisorIssues().map((item) =>
      item.id === report.id
        ? {
            ...item,
            status: 'needs_admin' as const,
            resolutionNote: reason.slice(0, 180),
            updatedAt: new Date().toISOString(),
          }
        : item,
    );
    const saved = saveSupervisorIssues(updated);
    recordExternalAiActivity({
      agentChannel: report.assignedTargetChannel,
      summary: `تعذرت المعالجة في ${report.assignedTargetChannel}`,
      content: reason,
      status: 'error',
    });
    return saved;
  }
}
