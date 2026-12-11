import type { PlatformLocale } from '../types';
import { isStaticHostingEnvironment, normalizeGeminiModelId } from './geminiAdminService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  getEffectiveChannelRole,
  hasActiveKeyForChannel,
  loadBuiltInPersonaOverrides,
  resetBuiltInPersonaOverride,
  runChannelWithServerFallback,
  saveBuiltInPersonaOverride,
  type StrictAgentChannel,
} from './strictIsolatedAgentHub';

export type AiAgentDomainScope =
  | 'maps_secrets'
  | 'news'
  | 'health_code'
  | 'qa_support'
  | 'custom';

export type AiAgentStatus = 'active' | 'paused';

export interface AiWorkspaceAgent {
  id: string;
  name: string;
  roleDescription: string;
  domainScope: AiAgentDomainScope;
  isBuiltIn: boolean;
  status: AiAgentStatus;
  builtInChannel?: StrictAgentChannel;
  preferredModel?: string;
  isCustomized?: boolean;
  createdAtMs: number;
  lastActiveAtMs?: number;
}

export interface AiPersonaPreset {
  id: string;
  labelAr: string;
  labelEn: string;
  roleAr: string;
  roleEn: string;
  scope: AiAgentDomainScope;
}

export const AI_PERSONA_PRESETS: AiPersonaPreset[] = [
  {
    id: 'explorer_scout',
    labelAr: 'كشّاف أسرار وخرائط',
    labelEn: 'Secrets & Maps Scout',
    roleAr: 'خبير استكشاف خرائط الألعاب، يكتشف الأماكن السرية والكنوز والمركبات النادرة ويشرح طرق الوصول بدقة دون تكرار.',
    roleEn: 'Expert game world explorer who finds hidden secrets, treasures, and rare vehicles with step-by-step access guides.',
    scope: 'maps_secrets',
  },
  {
    id: 'news_editor',
    labelAr: 'محرر أخبار عاجلة',
    labelEn: 'Flash News Editor',
    roleAr: 'محرر أخبار ألعاب محترف يصيغ عناوين مختصرة ومباشرة بـ 5 لغات دون حشو أو روابط خارجية.',
    roleEn: 'Concise gaming news editor crafting punchy 1-line multilingual updates without filler or external redirects.',
    scope: 'news',
  },
  {
    id: 'strict_supervisor',
    labelAr: 'مشرف جودة صارم',
    labelEn: 'Strict Quality Supervisor',
    roleAr: 'مراقب جودة ومشرف عام يفحص العلامات والموافقات والأعطال ويوجه خطوات إصلاح حاسمة ومنظمة.',
    roleEn: 'Strict quality auditor monitoring approvals, marker validity, and system failures with decisive remediation steps.',
    scope: 'health_code',
  },
  {
    id: 'friendly_guide',
    labelAr: 'مرشد لاعبين ودود',
    labelEn: 'Friendly Player Guide',
    roleAr: 'مساعد ودود يرد على أسئلة اللاعبين بسرعة ووضوح وبأسلوب مبسط مع احترام عزل Arma Reforger.',
    roleEn: 'Helpful community assistant answering player questions clearly and concisely while keeping Arma Reforger isolated.',
    scope: 'qa_support',
  },
];

export type AiLogEntryType = 'chat_user' | 'chat_agent' | 'task_run' | 'system_event';
export type AiLogEntryStatus = 'running' | 'completed' | 'error';

export interface AiActivityLogEntry {
  id: string;
  agentId: string;
  agentName: string;
  entryType: AiLogEntryType;
  status: AiLogEntryStatus;
  summary: string;
  content: string;
  durationMs?: number;
  model?: string;
  timestampMs: number;
}

export const AI_WORKSPACE_EVENT = 'atlas:ai-workspace-updated';

const CUSTOM_AGENTS_STORAGE_KEY = 'ai_workspace_custom_agents_v1';
const AGENT_STATUS_OVERRIDES_KEY = 'ai_workspace_builtin_status_v1';
const ACTIVITY_LOG_STORAGE_KEY = 'ai_workspace_activity_log_v1';
const MAX_LOG_ENTRIES = 120;

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function dispatchWorkspaceUpdate() {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AI_WORKSPACE_EVENT));
    }
  } catch {
    // ignore
  }
}

function dispatchRoomPulse(
  from: StrictAgentChannel,
  to: StrictAgentChannel,
  label: string,
) {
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
    // ignore
  }
}

export function getDomainScopeLabel(scope: AiAgentDomainScope, lang: PlatformLocale): string {
  const isAr = lang === 'ar';
  switch (scope) {
    case 'maps_secrets':
      return isAr ? 'الخرائط والأسرار' : 'Maps & Secrets';
    case 'news':
      return isAr ? 'الأخبار والنشر' : 'News & Publishing';
    case 'health_code':
      return isAr ? 'الصحة والبرمجة' : 'Health & Code';
    case 'qa_support':
      return isAr ? 'الأسئلة والدعم' : 'Q&A & Support';
    case 'custom':
    default:
      return isAr ? 'وكيل مخصص' : 'Custom Role';
  }
}

export function channelToDomainScope(channel: StrictAgentChannel): AiAgentDomainScope {
  switch (channel) {
    case 'data_secrets':
      return 'maps_secrets';
    case 'news_publish':
      return 'news';
    case 'auto_coding':
      return 'qa_support';
    case 'health_guard':
    case 'supervisor':
    default:
      return 'health_code';
  }
}

export function domainScopeToChannel(
  scope: AiAgentDomainScope,
  builtInChannel?: StrictAgentChannel,
): StrictAgentChannel {
  if (builtInChannel) return builtInChannel;
  switch (scope) {
    case 'maps_secrets':
      return 'data_secrets';
    case 'news':
      return 'news_publish';
    case 'qa_support':
      return 'auto_coding';
    case 'health_code':
      return 'health_guard';
    case 'custom':
    default:
      return 'supervisor';
  }
}

function loadBuiltInStatusOverrides(): Record<string, AiAgentStatus> {
  try {
    const raw = getSafeStorage()?.getItem(AGENT_STATUS_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AiAgentStatus>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isBuiltInChannelActive(channel: StrictAgentChannel): boolean {
  const overrides = loadBuiltInStatusOverrides();
  return overrides[`builtin_${channel}`] !== 'paused';
}

export function loadCustomAiAgents(): AiWorkspaceAgent[] {
  try {
    const raw = getSafeStorage()?.getItem(CUSTOM_AGENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AiWorkspaceAgent =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.name === 'string' &&
              typeof item.roleDescription === 'string',
          ),
      )
      .slice(0, 40);
  } catch {
    return [];
  }
}

function saveCustomAiAgents(agents: AiWorkspaceAgent[]): AiWorkspaceAgent[] {
  const clean = agents.slice(0, 40);
  try {
    getSafeStorage()?.setItem(CUSTOM_AGENTS_STORAGE_KEY, JSON.stringify(clean));
    dispatchWorkspaceUpdate();
  } catch {
    // ignore
  }
  return clean;
}

export function loadAllWorkspaceAgents(lang: PlatformLocale): AiWorkspaceAgent[] {
  const isAr = lang === 'ar';
  const overrides = loadBuiltInStatusOverrides();
  const builtInChannels: StrictAgentChannel[] = [
    'supervisor',
    'data_secrets',
    'news_publish',
    'auto_coding',
    'health_guard',
  ];

  const personaOverrides = loadBuiltInPersonaOverrides();
  const builtIns: AiWorkspaceAgent[] = builtInChannels.map((ch) => {
    const eff = getEffectiveChannelRole(ch);
    const id = `builtin_${ch}`;
    const ov = personaOverrides[ch];
    return {
      id,
      name: isAr ? eff.titleAr : eff.titleEn,
      roleDescription: isAr ? eff.jobAr : eff.jobEn,
      domainScope: channelToDomainScope(ch),
      isBuiltIn: true,
      status: overrides[id] === 'paused' ? 'paused' : 'active',
      builtInChannel: ch,
      preferredModel: ov?.preferredModel || 'auto',
      isCustomized: eff.isCustomized,
      createdAtMs: 0,
    };
  });

  const custom = loadCustomAiAgents();
  return [...custom, ...builtIns];
}

export function createCustomAiAgent(input: {
  name: string;
  roleDescription: string;
  domainScope: AiAgentDomainScope;
  preferredModel?: string;
  lang: PlatformLocale;
}): AiWorkspaceAgent {
  const name = input.name.trim().slice(0, 80);
  const roleDescription = input.roleDescription.trim().slice(0, 1200);
  if (!name || !roleDescription) {
    throw new Error(
      input.lang === 'ar'
        ? 'يرجى إدخال اسم الوكيل ووصف مهمته.'
        : 'Please enter both the agent name and role description.',
    );
  }

  const created: AiWorkspaceAgent = {
    id: `agent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    roleDescription,
    domainScope: input.domainScope,
    isBuiltIn: false,
    status: 'active',
    preferredModel: input.preferredModel?.trim() || 'auto',
    createdAtMs: Date.now(),
  };

  const existing = loadCustomAiAgents();
  saveCustomAiAgents([created, ...existing]);

  appendAiWorkspaceLog({
    agentId: created.id,
    agentName: created.name,
    entryType: 'system_event',
    status: 'completed',
    summary:
      input.lang === 'ar'
        ? `تم إنشاء وكيل ذكاء اصطناعي جديد: ${created.name}`
        : `Created new AI agent: ${created.name}`,
    content: roleDescription,
  });

  return created;
}

export function updateCustomAiAgent(
  id: string,
  patch: {
    name?: string;
    roleDescription?: string;
    domainScope?: AiAgentDomainScope;
    preferredModel?: string;
  },
): AiWorkspaceAgent[] {
  const updated = loadCustomAiAgents().map((agent) =>
    agent.id === id
      ? {
          ...agent,
          ...(patch.name?.trim() ? { name: patch.name.trim().slice(0, 80) } : {}),
          ...(patch.roleDescription?.trim()
            ? { roleDescription: patch.roleDescription.trim().slice(0, 1200) }
            : {}),
          ...(patch.domainScope ? { domainScope: patch.domainScope } : {}),
          ...(patch.preferredModel !== undefined
            ? { preferredModel: patch.preferredModel.trim() || 'auto' }
            : {}),
        }
      : agent,
  );
  return saveCustomAiAgents(updated);
}

export function updateWorkspaceAgentPersona(
  agent: AiWorkspaceAgent,
  patch: {
    name?: string;
    roleDescription?: string;
    domainScope?: AiAgentDomainScope;
    preferredModel?: string;
  },
  lang: PlatformLocale,
): void {
  if (agent.isBuiltIn && agent.builtInChannel) {
    const cleanName = patch.name?.trim();
    const cleanRole = patch.roleDescription?.trim();
    saveBuiltInPersonaOverride(agent.builtInChannel, {
      ...(cleanName
        ? lang === 'ar'
          ? { titleAr: cleanName }
          : { titleEn: cleanName }
        : {}),
      ...(cleanRole
        ? lang === 'ar'
          ? { jobAr: cleanRole }
          : { jobEn: cleanRole }
        : {}),
      ...(patch.preferredModel !== undefined ? { preferredModel: patch.preferredModel } : {}),
    });
    dispatchWorkspaceUpdate();
    appendAiWorkspaceLog({
      agentId: agent.id,
      agentName: cleanName || agent.name,
      entryType: 'system_event',
      status: 'completed',
      summary:
        lang === 'ar'
          ? `تم تحديث شخصية الوكيل: ${cleanName || agent.name}`
          : `Updated agent persona: ${cleanName || agent.name}`,
      content: cleanRole || agent.roleDescription,
    });
    return;
  }
  updateCustomAiAgent(agent.id, patch);
  appendAiWorkspaceLog({
    agentId: agent.id,
    agentName: patch.name?.trim() || agent.name,
    entryType: 'system_event',
    status: 'completed',
    summary:
      lang === 'ar'
        ? `تم تحديث شخصية الوكيل: ${patch.name?.trim() || agent.name}`
        : `Updated agent persona: ${patch.name?.trim() || agent.name}`,
    content: patch.roleDescription?.trim() || agent.roleDescription,
  });
}

export function resetBuiltInAgentPersona(
  agent: AiWorkspaceAgent,
  lang: PlatformLocale,
): void {
  if (!agent.isBuiltIn || !agent.builtInChannel) return;
  resetBuiltInPersonaOverride(agent.builtInChannel);
  dispatchWorkspaceUpdate();
  const base = CHANNEL_ROLE_DEFINITIONS[agent.builtInChannel];
  appendAiWorkspaceLog({
    agentId: agent.id,
    agentName: lang === 'ar' ? base.titleAr : base.titleEn,
    entryType: 'system_event',
    status: 'completed',
    summary:
      lang === 'ar'
        ? `تمت استعادة الشخصية الافتراضية للوكيل: ${base.titleAr}`
        : `Restored default persona: ${base.titleEn}`,
    content: lang === 'ar' ? base.jobAr : base.jobEn,
  });
}

export function toggleAiAgentStatus(agent: AiWorkspaceAgent, lang: PlatformLocale): AiAgentStatus {
  const nextStatus: AiAgentStatus = agent.status === 'active' ? 'paused' : 'active';
  if (agent.isBuiltIn) {
    const overrides = loadBuiltInStatusOverrides();
    overrides[agent.id] = nextStatus;
    try {
      getSafeStorage()?.setItem(AGENT_STATUS_OVERRIDES_KEY, JSON.stringify(overrides));
      dispatchWorkspaceUpdate();
    } catch {
      // ignore
    }
  } else {
    const updated = loadCustomAiAgents().map((a) =>
      a.id === agent.id ? { ...a, status: nextStatus } : a,
    );
    saveCustomAiAgents(updated);
  }

  appendAiWorkspaceLog({
    agentId: agent.id,
    agentName: agent.name,
    entryType: 'system_event',
    status: 'completed',
    summary:
      lang === 'ar'
        ? nextStatus === 'active'
          ? `تم تفعيل الوكيل: ${agent.name}`
          : `تم إيقاف الوكيل مؤقتاً: ${agent.name}`
        : nextStatus === 'active'
          ? `Agent activated: ${agent.name}`
          : `Agent paused: ${agent.name}`,
    content: agent.roleDescription,
  });

  return nextStatus;
}

export function deleteCustomAiAgent(id: string, agentName: string, lang: PlatformLocale): void {
  const remaining = loadCustomAiAgents().filter((a) => a.id !== id);
  saveCustomAiAgents(remaining);
  appendAiWorkspaceLog({
    agentId: id,
    agentName,
    entryType: 'system_event',
    status: 'completed',
    summary:
      lang === 'ar'
        ? `تم حذف الوكيل المخصص: ${agentName}`
        : `Deleted custom AI agent: ${agentName}`,
    content: '',
  });
}

export function loadAiWorkspaceLog(): AiActivityLogEntry[] {
  try {
    const raw = getSafeStorage()?.getItem(ACTIVITY_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is AiActivityLogEntry =>
          Boolean(entry && typeof entry.id === 'string' && typeof entry.agentId === 'string'),
      )
      .slice(0, MAX_LOG_ENTRIES);
  } catch {
    return [];
  }
}

function saveAiWorkspaceLog(entries: AiActivityLogEntry[]): AiActivityLogEntry[] {
  const clean = entries.slice(0, MAX_LOG_ENTRIES);
  try {
    getSafeStorage()?.setItem(ACTIVITY_LOG_STORAGE_KEY, JSON.stringify(clean));
    dispatchWorkspaceUpdate();
  } catch {
    // ignore
  }
  return clean;
}

export function appendAiWorkspaceLog(
  entry: Omit<AiActivityLogEntry, 'id' | 'timestampMs'> & {
    id?: string;
    timestampMs?: number;
  },
): AiActivityLogEntry {
  const nextItem: AiActivityLogEntry = {
    id: entry.id ?? `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    agentId: entry.agentId,
    agentName: entry.agentName,
    entryType: entry.entryType,
    status: entry.status,
    summary: entry.summary.slice(0, 220),
    content: entry.content.slice(0, 8000),
    durationMs: entry.durationMs,
    model: entry.model,
    timestampMs: entry.timestampMs ?? Date.now(),
  };
  saveAiWorkspaceLog([nextItem, ...loadAiWorkspaceLog()]);
  return nextItem;
}

export function updateAiWorkspaceLogEntry(
  id: string,
  patch: Partial<Omit<AiActivityLogEntry, 'id'>>,
): AiActivityLogEntry[] {
  const updated = loadAiWorkspaceLog().map((item) =>
    item.id === id ? { ...item, ...patch } : item,
  );
  return saveAiWorkspaceLog(updated);
}

export function clearAiWorkspaceLog(): void {
  saveAiWorkspaceLog([]);
}

export function recordExternalAiActivity(params: {
  agentChannel?: StrictAgentChannel;
  agentName?: string;
  summary: string;
  content?: string;
  status?: AiLogEntryStatus;
  durationMs?: number;
}): void {
  const channel = params.agentChannel || 'supervisor';
  const def = CHANNEL_ROLE_DEFINITIONS[channel];
  appendAiWorkspaceLog({
    agentId: `builtin_${channel}`,
    agentName: params.agentName || def.titleAr,
    entryType: 'task_run',
    status: params.status || 'completed',
    summary: params.summary,
    content: params.content || params.summary,
    durationMs: params.durationMs,
  });
  if (channel !== 'supervisor') {
    dispatchRoomPulse(channel, 'supervisor', params.summary);
  }
}

function buildAgentHistoryForRequest(agentId: string): Array<{ role: 'user' | 'model'; text: string }> {
  const entries = loadAiWorkspaceLog()
    .filter(
      (item) =>
        item.agentId === agentId &&
        item.status === 'completed' &&
        (item.entryType === 'chat_user' || item.entryType === 'chat_agent') &&
        item.content.trim().length > 0,
    )
    .slice(0, 10)
    .reverse();

  return entries.map((item) => ({
    role: item.entryType === 'chat_user' ? 'user' : 'model',
    text: item.content,
  }));
}

export async function sendAgentWorkspaceMessage(params: {
  agent: AiWorkspaceAgent;
  message: string;
  mode: 'chat' | 'task_run';
  platformSummary: string;
  lang: PlatformLocale;
}): Promise<AiActivityLogEntry> {
  const { agent, message, mode, platformSummary, lang } = params;
  const trimmed = message.trim();
  if (!trimmed) {
    throw new Error(lang === 'ar' ? 'يرجى كتابة أمر أو رسالة للوكيل.' : 'Please enter a prompt.');
  }

  if (agent.status === 'paused') {
    throw new Error(
      lang === 'ar'
        ? 'هذا الوكيل متوقف مؤقتاً. قم بتفعيله أولاً لتشغيل المهام.'
        : 'This agent is paused. Activate it first to run tasks.',
    );
  }

  const history = mode === 'chat' ? buildAgentHistoryForRequest(agent.id) : [];

  appendAiWorkspaceLog({
    agentId: agent.id,
    agentName: agent.name,
    entryType: mode === 'task_run' ? 'task_run' : 'chat_user',
    status: 'completed',
    summary:
      mode === 'task_run'
        ? lang === 'ar'
          ? `تشغيل مهمة: ${trimmed.slice(0, 90)}`
          : `Task triggered: ${trimmed.slice(0, 90)}`
        : trimmed.slice(0, 110),
    content: trimmed,
  });

  const pendingEntry = appendAiWorkspaceLog({
    agentId: agent.id,
    agentName: agent.name,
    entryType: 'chat_agent',
    status: 'running',
    summary:
      lang === 'ar'
        ? `جارٍ تنفيذ الطلب عبر ${agent.name}...`
        : `${agent.name} is processing request...`,
    content: '',
  });

  const startedAt = Date.now();
  const targetChannel: StrictAgentChannel = domainScopeToChannel(
    agent.domainScope,
    agent.builtInChannel,
  );
  const hasDedicatedChannelKey = hasActiveKeyForChannel(targetChannel, false);

  const buildPromptWithHistory = () => {
    const historyBlock =
      history.length > 0
        ? `[Recent Conversation]\n${history
            .map((h) => `${h.role === 'user' ? 'Admin' : agent.name}: ${h.text.slice(0, 600)}`)
            .join('\n')}\n\n`
        : '';
    return `${historyBlock}${trimmed}\n\n[Platform Context]\n${platformSummary}`;
  };

  const preferredModelOpt =
    agent.preferredModel && agent.preferredModel !== 'auto'
      ? normalizeGeminiModelId(agent.preferredModel)
      : undefined;

  const runClientChannel = async (
    allowLegacyFallback: boolean,
    skipDedicatedKeys = false,
  ): Promise<AiActivityLogEntry> => {
    const fallback = await runChannelWithServerFallback(targetChannel, buildPromptWithHistory(), {
      jsonOutput: false,
      allowLegacyFallback,
      allowServerFallback: false,
      allowCrossChannelFallback: allowLegacyFallback,
      skipDedicatedKeys,
      ignoreWorkspacePause: !agent.isBuiltIn,
      model: preferredModelOpt,
      agentName: agent.name,
      domainScope: agent.domainScope,
      lang: lang === 'ar' ? 'ar' : 'en',
      platformSummary,
      systemInstruction: `You are "${agent.name}". Role: ${agent.roleDescription}`,
    });
    const durationMs = Date.now() - startedAt;
    const summary = fallback.result.split('\n')[0].slice(0, 120);
    updateAiWorkspaceLogEntry(pendingEntry.id, {
      status: 'completed',
      summary,
      content: fallback.result,
      durationMs,
      model: `channel:${fallback.accountUsed}`,
    });
    if (!agent.isBuiltIn) {
      saveCustomAiAgents(
        loadCustomAiAgents().map((a) =>
          a.id === agent.id ? { ...a, lastActiveAtMs: Date.now() } : a,
        ),
      );
    }
    return {
      ...pendingEntry,
      status: 'completed',
      summary,
      content: fallback.result,
      durationMs,
      model: `channel:${fallback.accountUsed}`,
    };
  };

  const runServerChat = async (): Promise<{
    entry?: AiActivityLogEntry;
    status: number;
    errorMessage?: string;
  }> => {
    if (isStaticHostingEnvironment() || typeof fetch !== 'function') {
      return { status: 404, errorMessage: 'Static host — direct Gemini REST used' };
    }
    const res = await fetch('/api/ai-agents/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentName: agent.name,
        roleDescription: agent.roleDescription,
        domainScope: agent.domainScope,
        message: trimmed,
        history,
        platformSummary,
        lang: lang === 'ar' ? 'ar' : 'en',
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        reply?: string;
        model?: string;
        durationMs?: number;
      };
      const replyText = data.reply?.trim();
      if (!replyText) {
        throw new Error(
          lang === 'ar' ? 'استجابة فارغة من الخادم.' : 'Empty response from server.',
        );
      }

      const durationMs = data.durationMs ?? Date.now() - startedAt;
      const summary = replyText.split('\n')[0].slice(0, 120);
      updateAiWorkspaceLogEntry(pendingEntry.id, {
        status: 'completed',
        summary,
        content: replyText,
        durationMs,
        model: data.model || 'gemini-2.5-flash',
      });

      if (!agent.isBuiltIn) {
        saveCustomAiAgents(
          loadCustomAiAgents().map((a) =>
            a.id === agent.id ? { ...a, lastActiveAtMs: Date.now() } : a,
          ),
        );
      }

      return {
        status: res.status,
        entry: {
          ...pendingEntry,
          status: 'completed',
          summary,
          content: replyText,
          durationMs,
          model: data.model || 'gemini-2.5-flash',
        },
      };
    }

    const isJsonContent = contentType.includes('application/json');
    const errData = isJsonContent
      ? ((await res.json().catch(() => null)) as { error?: string } | null)
      : null;
    return {
      status: !isJsonContent ? 404 : res.status,
      errorMessage:
        errData?.error ||
        (lang === 'ar'
          ? `فشل الاتصال بخدمة الذكاء الاصطناعي (${res.status}).`
          : `AI service error (${res.status}).`),
    };
  };

  try {
    // 1. Dedicated section channel key takes strict precedence when configured,
    // then silently falls back to server secret (if hosted on Express) or other healthy channel/backup keys
    if (hasDedicatedChannelKey) {
      try {
        return await runClientChannel(false, false);
      } catch (channelErr) {
        const serverAttempt = await runServerChat().catch(() => null);
        if (serverAttempt?.entry) return serverAttempt.entry;
        try {
          return await runClientChannel(true, true);
        } catch (fallbackErr) {
          if (fallbackErr instanceof Error && fallbackErr.message.trim()) {
            const chMsg = channelErr instanceof Error ? channelErr.message : String(channelErr);
            if (!fallbackErr.message.includes(chMsg.slice(0, 40))) {
              throw new Error(`${chMsg} | ${fallbackErr.message}`);
            }
            throw fallbackErr;
          }
          throw channelErr;
        }
      }
    }

    // 2. Otherwise try server-side /api/ai-agents/chat first, falling back to legacy key on 404/503
    const serverRes = await runServerChat();
    if (serverRes.entry) return serverRes.entry;

    if (serverRes.status === 404 || serverRes.status === 503 || serverRes.status === 405) {
      return await runClientChannel(true);
    }

    throw new Error(
      serverRes.errorMessage ||
        (lang === 'ar'
          ? `تعذر تشغيل الوكيل في قناة (${targetChannel}).`
          : `Failed to run agent in channel (${targetChannel}).`),
    );
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    updateAiWorkspaceLogEntry(pendingEntry.id, {
      status: 'error',
      summary:
        lang === 'ar'
          ? `تعذر التنفيذ: ${messageText.slice(0, 100)}`
          : `Failed: ${messageText.slice(0, 100)}`,
      content: messageText,
      durationMs: Date.now() - startedAt,
    });
    throw error;
  }
}
