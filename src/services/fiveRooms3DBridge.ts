import type { PlatformLocale } from '../types';
import {
  AI_WORKSPACE_EVENT,
  AiActivityLogEntry,
  loadAiWorkspaceLog,
  loadAllWorkspaceAgents,
  sendAgentWorkspaceMessage,
} from './aiWorkspaceService';
import { subscribeCircuitFailover } from './multiSourceService';
import { GUARDRAILS_UPDATED_EVENT } from './platformGuardrailsService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  getChannelSummaryStats,
  getIsolatedKeys,
  ISOLATED_KEYS_EVENT,
  StrictAgentChannel,
} from './strictIsolatedAgentHub';
import {
  loadSupervisorIssues,
  saveSupervisorIssues,
  SUPERVISOR_ISSUES_EVENT,
  SupervisorIssueReport,
} from './supervisorAgent';

export type AgentRoleId = StrictAgentChannel;

export type Room3DStatus = 'idle' | 'working' | 'meeting' | 'alert';

export interface Room3DNode {
  roomId: string;
  agent: AgentRoleId;
  titleAr: string;
  titleEn: string;
  zone: 'command' | 'data' | 'media' | 'engineering' | 'operations';
  status: Room3DStatus;
  currentTask: string;
  lastOutputSummary: string;
  connectedTo: AgentRoleId[];
}

export interface RoomTransferPulse {
  id: string;
  from: AgentRoleId;
  to: AgentRoleId;
  label: string;
  timestamp: string;
}

export const INITIAL_3D_ROOMS: Room3DNode[] = [
  {
    roomId: 'room-supervisor',
    agent: 'supervisor',
    titleAr: 'غرفة المشرف العام',
    titleEn: 'Supervisor HQ',
    zone: 'command',
    status: 'idle',
    currentTask: 'مراقبة القنوات والبلاغات وتنسيق الاجتماعات',
    lastOutputSummary: 'جميع القنوات قيد المتابعة.',
    connectedTo: ['data_secrets', 'news_publish', 'auto_coding', 'health_guard'],
  },
  {
    roomId: 'room-secrets-maps',
    agent: 'data_secrets',
    titleAr: 'غرفة الخرائط والأسرار',
    titleEn: 'Maps & Secrets Lab',
    zone: 'data',
    status: 'idle',
    currentTask: 'مزامنة الخرائط والأسرار والمركبات كل 6 ساعات',
    lastOutputSummary: 'جاهز لجلب الأسرار واستيراد الروابط.',
    connectedTo: ['supervisor', 'health_guard'],
  },
  {
    roomId: 'room-news',
    agent: 'news_publish',
    titleAr: 'غرفة الأخبار',
    titleEn: 'News Desk',
    zone: 'media',
    status: 'idle',
    currentTask: 'توليد عناوين أخبار مختصرة متعددة اللغات',
    lastOutputSummary: 'بدون روابط خارجية أو تحويلات.',
    connectedTo: ['supervisor', 'health_guard'],
  },
  {
    roomId: 'room-coding-meetings',
    agent: 'auto_coding',
    titleAr: 'غرفة البرمجة والاجتماعات',
    titleEn: 'Coding & Meeting Room',
    zone: 'engineering',
    status: 'idle',
    currentTask: 'فحص الأكواد، حل الأعطال، واستخراج الزبدة في الاجتماعات',
    lastOutputSummary: 'بانتظار البلاغات أو جلسات النقاش.',
    connectedTo: ['supervisor', 'health_guard'],
  },
  {
    roomId: 'room-health-guard',
    agent: 'health_guard',
    titleAr: 'غرفة المراقبة',
    titleEn: 'Health Guard',
    zone: 'operations',
    status: 'idle',
    currentTask: 'منع الثقل، إدارة الكاش، والتبديل الصامت للمصادر',
    lastOutputSummary: 'الأداء مستقر.',
    connectedTo: ['supervisor', 'data_secrets', 'auto_coding'],
  },
];

export const FIVE_ROOMS_PULSE_EVENT = 'atlas:five-rooms-pulse';
const PULSES_STORAGE_KEY = 'atlas_five_rooms_pulses_v1';
const MAX_STORED_PULSES = 24;
const RECENT_WORKING_WINDOW_MS = 12_000;

let inMemoryPulses: RoomTransferPulse[] = [];

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function readStoredPulses(): RoomTransferPulse[] {
  try {
    const raw = getSafeStorage()?.getItem(PULSES_STORAGE_KEY);
    if (!raw) return [...inMemoryPulses];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...inMemoryPulses];
    return parsed
      .filter(
        (item): item is RoomTransferPulse =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.from === 'string' &&
              typeof item.to === 'string' &&
              typeof item.label === 'string',
          ),
      )
      .slice(0, MAX_STORED_PULSES);
  } catch {
    return [...inMemoryPulses];
  }
}

function writeStoredPulses(pulses: RoomTransferPulse[]): RoomTransferPulse[] {
  const clean = pulses.slice(0, MAX_STORED_PULSES);
  inMemoryPulses = clean;
  try {
    getSafeStorage()?.setItem(PULSES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function loadRoomTransferPulses(): RoomTransferPulse[] {
  return readStoredPulses();
}

export function clearRoomTransferPulses(): void {
  writeStoredPulses([]);
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent(FIVE_ROOMS_PULSE_EVENT));
    }
  } catch {
    // ignore
  }
}

export function emitRoomTransferPulse(params: {
  from: AgentRoleId;
  to: AgentRoleId;
  label: string;
  timestamp?: string;
}): RoomTransferPulse {
  const pulse: RoomTransferPulse = {
    id: `pulse_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    from: params.from,
    to: params.to,
    label: params.label.trim().slice(0, 140),
    timestamp: params.timestamp || new Date().toISOString(),
  };

  const existing = readStoredPulses();
  writeStoredPulses([pulse, ...existing]);

  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent(FIVE_ROOMS_PULSE_EVENT, { detail: pulse }));
    }
  } catch {
    // ignore
  }
  return pulse;
}

export function buildLiveFiveRoomsState(
  lang: PlatformLocale = 'ar',
  nowMs = Date.now(),
): Room3DNode[] {
  const isAr = lang === 'ar';
  const agents = loadAllWorkspaceAgents(lang);
  const logs = loadAiWorkspaceLog();
  const issues = loadSupervisorIssues();
  const keys = getIsolatedKeys();
  const statsMap = getChannelSummaryStats();

  return INITIAL_3D_ROOMS.map((base) => {
    const agentRec = agents.find((a) => a.builtInChannel === base.agent);
    const channelLogs = logs.filter((l) => l.agentId === `builtin_${base.agent}`);
    const latestLog = channelLogs[0];
    const stats = statsMap[base.agent] || { total: 0, active: 0, totalRequests: 0, errors: 0 };
    const channelKeys = keys.filter((k) => k.channel === base.agent);
    const hasKeyError = channelKeys.some(
      (k) => k.active && Boolean(k.lastError && k.lastError.trim()),
    );

    const openIssuesForRoom = issues.filter(
      (i) =>
        i.status !== 'resolved' &&
        (base.agent === 'supervisor'
          ? i.status === 'dispatched' || i.status === 'needs_admin'
          : i.assignedTargetChannel === base.agent ||
            i.sourceChannelOrKey.toLowerCase().includes(base.agent)),
    );

    const hasNeedsAdmin = openIssuesForRoom.some((i) => i.status === 'needs_admin');
    const hasDispatchedMeeting = openIssuesForRoom.some((i) => i.status === 'dispatched');
    const isPaused = agentRec?.status === 'paused';
    const isRunningNow =
      latestLog?.status === 'running' ||
      (latestLog?.status === 'completed' &&
        nowMs - latestLog.timestampMs <= RECENT_WORKING_WINDOW_MS);
    const hasLogError = latestLog?.status === 'error';

    let status: Room3DStatus = 'idle';
    if (!isPaused) {
      if (isRunningNow) {
        status = 'working';
      } else if (hasNeedsAdmin || hasKeyError || stats.errors > 0 || hasLogError) {
        status = 'alert';
      } else if (hasDispatchedMeeting) {
        status = 'meeting';
      }
    }

    const roleDef = CHANNEL_ROLE_DEFINITIONS[base.agent];
    const defaultTask = isAr ? base.currentTask : roleDef.jobEn;

    const currentTask = isPaused
      ? isAr
        ? 'الوكيل متوقف مؤقتاً بأمر الإدارة'
        : 'Agent paused by owner'
      : latestLog?.status === 'running'
        ? latestLog.summary
        : openIssuesForRoom[0]?.dispatchInstruction ||
          (agentRec?.roleDescription ? agentRec.roleDescription.slice(0, 110) : defaultTask);

    const lastOutputSummary =
      latestLog?.summary ||
      openIssuesForRoom[0]?.resolutionNote ||
      (isAr
        ? base.lastOutputSummary
        : `${stats.active}/${stats.total} active keys · ${stats.totalRequests} req`);

    return {
      ...base,
      titleAr: agentRec?.name || base.titleAr,
      titleEn: (!isAr && agentRec?.name) || base.titleEn,
      status,
      currentTask,
      lastOutputSummary,
    };
  });
}

export async function sendDirectRoomMessage(params: {
  agent: AgentRoleId;
  message: string;
  lang: PlatformLocale;
  platformSummary?: string;
}): Promise<AiActivityLogEntry> {
  const { agent, message, lang, platformSummary } = params;
  const agents = loadAllWorkspaceAgents(lang);
  const targetAgent =
    agents.find((a) => a.builtInChannel === agent) ||
    agents.find((a) => a.id === `builtin_${agent}`);

  if (!targetAgent) {
    throw new Error(lang === 'ar' ? 'تعذر العثور على وكيل هذه الغرفة.' : 'Room agent not found.');
  }

  const fromRoom: AgentRoleId = agent === 'supervisor' ? 'auto_coding' : 'supervisor';
  emitRoomTransferPulse({
    from: fromRoom,
    to: agent,
    label: message.trim().slice(0, 80),
  });

  const entry = await sendAgentWorkspaceMessage({
    agent: targetAgent,
    message,
    mode: 'chat',
    platformSummary:
      platformSummary ||
      `Direct room command inside 5-Room 3D HQ (${agent}). Keep arma_reforger strictly isolated.`,
    lang,
  });

  emitRoomTransferPulse({
    from: agent,
    to: agent === 'supervisor' ? 'health_guard' : 'supervisor',
    label: entry.summary.slice(0, 80),
  });

  return entry;
}

export function openOrCreateRoomMeetingIssue(params: {
  agent: AgentRoleId;
  lang: PlatformLocale;
  customTopic?: string;
}): SupervisorIssueReport {
  const { agent, lang, customTopic } = params;
  const isAr = lang === 'ar';
  const existing = loadSupervisorIssues().find(
    (i) =>
      i.status !== 'resolved' &&
      (i.assignedTargetChannel === agent || (agent === 'supervisor' && i.status === 'dispatched')),
  );
  if (existing && !customTopic?.trim()) {
    emitRoomTransferPulse({
      from: 'supervisor',
      to: 'auto_coding',
      label: isAr ? `فتح اجتماع: ${existing.sourceChannelOrKey}` : `Meeting: ${existing.sourceChannelOrKey}`,
    });
    return existing;
  }

  const roleDef = CHANNEL_ROLE_DEFINITIONS[agent];
  const domain =
    agent === 'data_secrets'
      ? 'secrets_maps'
      : agent === 'news_publish'
        ? 'news'
        : agent === 'health_guard'
          ? 'key_failure'
          : 'coding_bug';

  const cleanTitleAr = roleDef.titleAr.replace(/^قسم\s+/, '');
  const topicText =
    customTopic?.trim() ||
    (isAr
      ? `جلسة مراجعة وتحسين لقسم ${cleanTitleAr}`
      : `Review & optimization session for ${roleDef.titleEn}`);

  const newIssue: SupervisorIssueReport = {
    id: `meeting_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    domain,
    sourceChannelOrKey: isAr ? roleDef.titleAr : roleDef.titleEn,
    errorMessage: topicText,
    verifiedBySupervisor: true,
    supervisorAccount: '3D HQ Meeting Trigger',
    assignedTargetChannel: agent === 'supervisor' ? 'auto_coding' : agent,
    dispatchInstruction: topicText,
    status: 'dispatched',
    createdAt: new Date().toISOString(),
  };

  saveSupervisorIssues([newIssue, ...loadSupervisorIssues()]);
  emitRoomTransferPulse({
    from: agent === 'supervisor' ? 'supervisor' : agent,
    to: 'auto_coding',
    label: isAr ? `جلسة اجتماع: ${topicText.slice(0, 60)}` : `Meeting: ${topicText.slice(0, 60)}`,
  });
  return newIssue;
}

export function subscribeFiveRoomsUpdates(onChange: () => void): () => void {
  const unsubFailover = subscribeCircuitFailover((evt) => {
    emitRoomTransferPulse({
      from: 'health_guard',
      to: evt.circuitTripped ? 'supervisor' : 'data_secrets',
      label: `Failover (${evt.gameId || 'map'}): ${evt.toLabel || evt.toUrl.slice(0, 48)}`,
    });
    onChange();
  });

  if (
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function' ||
    typeof window.removeEventListener !== 'function'
  ) {
    return unsubFailover;
  }

  const onExternalPulse = (ev: Event) => {
    const custom = ev as CustomEvent<RoomTransferPulse | undefined>;
    if (custom.detail && custom.detail.id && custom.detail.from && custom.detail.to) {
      const current = readStoredPulses();
      if (!current.some((p) => p.id === custom.detail!.id)) {
        writeStoredPulses([custom.detail, ...current]);
      }
    }
    onChange();
  };

  window.addEventListener(ISOLATED_KEYS_EVENT, onChange);
  window.addEventListener(SUPERVISOR_ISSUES_EVENT, onChange);
  window.addEventListener(AI_WORKSPACE_EVENT, onChange);
  window.addEventListener(GUARDRAILS_UPDATED_EVENT, onChange);
  window.addEventListener(FIVE_ROOMS_PULSE_EVENT, onExternalPulse);

  return () => {
    unsubFailover();
    window.removeEventListener(ISOLATED_KEYS_EVENT, onChange);
    window.removeEventListener(SUPERVISOR_ISSUES_EVENT, onChange);
    window.removeEventListener(AI_WORKSPACE_EVENT, onChange);
    window.removeEventListener(GUARDRAILS_UPDATED_EVENT, onChange);
    window.removeEventListener(FIVE_ROOMS_PULSE_EVENT, onExternalPulse);
  };
}
