import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Bot,
  Check,
  Edit3,
  Loader2,
  MessageSquare,
  PauseCircle,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import { isOwnerAdminEmail } from '../config/backendConfig';
import {
  AI_PERSONA_PRESETS,
  AI_WORKSPACE_EVENT,
  appendAiWorkspaceLog,
  clearAiWorkspaceLog,
  createCustomAiAgent,
  deleteCustomAiAgent,
  getDomainScopeLabel,
  loadAllWorkspaceAgents,
  loadAiWorkspaceLog,
  resetBuiltInAgentPersona,
  sendAgentWorkspaceMessage,
  toggleAiAgentStatus,
  updateWorkspaceAgentPersona,
  type AiActivityLogEntry,
  type AiAgentDomainScope,
  type AiLogEntryStatus,
  type AiWorkspaceAgent,
} from '../services/aiWorkspaceService';
import { GEMINI_SELECTABLE_MODELS } from '../services/geminiAdminService';
import {
  isDataSecretsActionPrompt,
  runDataSecretsAction,
} from '../services/autoMapSecretsInjector';

interface AiWorkspacePanelProps {
  lang: PlatformLocale;
  user: User | null;
  games: GameDefinition[];
  newsItems: GameNewsItem[];
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

const SCOPE_OPTIONS: AiAgentDomainScope[] = [
  'maps_secrets',
  'news',
  'health_code',
  'qa_support',
  'custom',
];

function formatClockTime(timestampMs: number, lang: PlatformLocale): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-IQ' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toLocaleTimeString();
  }
}

export const AiWorkspacePanel: React.FC<AiWorkspacePanelProps> = ({
  lang,
  user,
  games,
  newsItems,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const isOwner = Boolean(user && isOwnerAdminEmail(user.email));

  const [agents, setAgents] = useState<AiWorkspaceAgent[]>(() =>
    loadAllWorkspaceAgents(lang),
  );
  const [logs, setLogs] = useState<AiActivityLogEntry[]>(() => loadAiWorkspaceLog());
  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    () => loadAllWorkspaceAgents(lang)[0]?.id || 'builtin_supervisor',
  );

  // Add New AI Agent Form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentRole, setNewAgentRole] = useState('');
  const [newAgentScope, setNewAgentScope] = useState<AiAgentDomainScope>('custom');
  const [newAgentModel, setNewAgentModel] = useState<string>('auto');
  const [formError, setFormError] = useState<string | null>(null);

  // Agent Roster Status Filter
  const [agentStatusFilter, setAgentStatusFilter] = useState<'all' | 'active' | 'paused'>('all');

  // Edit Any Agent Persona (Built-in or Custom) Inline
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [editNameText, setEditNameText] = useState('');
  const [editRoleText, setEditRoleText] = useState('');
  const [editScope, setEditScope] = useState<AiAgentDomainScope>('custom');
  const [editModel, setEditModel] = useState<string>('auto');

  // Right Pane Mode: Chat vs Full Activity Log
  const [workspaceView, setWorkspaceView] = useState<'chat' | 'log'>('chat');
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);

  // Log Filter Controls
  const [logAgentFilter, setLogAgentFilter] = useState<string>('all');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | AiLogEntryStatus>('all');
  const [logSearch, setLogSearch] = useState('');
  const [confirmClearLog, setConfirmClearLog] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      const nextAgents = loadAllWorkspaceAgents(lang);
      setAgents(nextAgents);
      setLogs(loadAiWorkspaceLog());
      if (!nextAgents.some((a) => a.id === selectedAgentId) && nextAgents[0]) {
        setSelectedAgentId(nextAgents[0].id);
      }
    };
    sync();
    window.addEventListener(AI_WORKSPACE_EVENT, sync);
    return () => window.removeEventListener(AI_WORKSPACE_EVENT, sync);
  }, [lang, selectedAgentId]);

  const activeAgent =
    agents.find((a) => a.id === selectedAgentId) ?? agents[0] ?? null;

  const platformSummary = useMemo(() => {
    const gameList = games
      .slice(0, 12)
      .map((g) => `${g.id} (${g.name})`)
      .join(', ');
    return [
      `Total games in catalog: ${games.length} [${gameList}]`,
      `Latest news count: ${newsItems.length}`,
      `Built-in and custom agents count: ${agents.length}`,
    ].join('\n');
  }, [games, newsItems.length, agents.length]);

  const activeAgentMessages = useMemo(() => {
    if (!activeAgent) return [];
    return logs
      .filter(
        (entry) =>
          entry.agentId === activeAgent.id &&
          (entry.entryType === 'chat_user' ||
            entry.entryType === 'chat_agent' ||
            entry.entryType === 'task_run'),
      )
      .slice(0, 40)
      .reverse();
  }, [logs, activeAgent]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logAgentFilter !== 'all' && entry.agentId !== logAgentFilter) return false;
      if (logStatusFilter !== 'all' && entry.status !== logStatusFilter) return false;
      if (q) {
        const hay = `${entry.agentName} ${entry.summary} ${entry.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, logAgentFilter, logStatusFilter, logSearch]);

  if (!isOwner) {
    return (
      <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-6 text-center space-y-2">
        <p className="text-sm font-bold text-white">
          {isAr
            ? 'هذا القسم محصور بحساب مالك الموقع فقط'
            : 'This AI Workspace is restricted to the verified site owner'}
        </p>
        <p className="text-xs text-slate-400">
          {isAr
            ? 'يرجى تسجيل الدخول بحساب الإدارة لعرض الوكلاء وسجل المحادثات.'
            : 'Please sign in with the owner account to manage agents and view logs.'}
        </p>
      </div>
    );
  }

  const handleCreateAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentName.trim() || !newAgentRole.trim()) {
      setFormError(
        isAr
          ? 'يرجى كتابة اسم الذكاء الاصطناعي ووصف شغلته بالكامل.'
          : 'Please enter both the agent name and its job description.',
      );
      return;
    }

    try {
      const created = createCustomAiAgent({
        name: newAgentName,
        roleDescription: newAgentRole,
        domainScope: newAgentScope,
        preferredModel: newAgentModel,
        lang,
      });
      setFormError(null);
      setNewAgentName('');
      setNewAgentRole('');
      setNewAgentScope('custom');
      setNewAgentModel('auto');
      setShowAddForm(false);
      setSelectedAgentId(created.id);
      setWorkspaceView('chat');
      onNotice?.({
        type: 'ok',
        text: isAr
          ? `تمت إضافة الوكيل "${created.name}" بنجاح.`
          : `Added AI agent "${created.name}".`,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSendMessage = async (mode: 'chat' | 'task_run', overrideText?: string) => {
    if (!activeAgent || sending) return;
    const text = (overrideText ?? chatInput).trim();
    if (!text) return;

    if (mode === 'chat') {
      setChatInput('');
    }
    setSending(true);
    const isSecretsAction =
      activeAgent.domainScope === 'maps_secrets' && isDataSecretsActionPrompt(text);
    try {
      if (isSecretsAction) {
        if (activeAgent.status === 'paused') {
          throw new Error(
            isAr
              ? 'هذا الوكيل متوقف مؤقتاً. قم بتفعيله أولاً لتشغيل المهام.'
              : 'This agent is paused. Activate it first to run tasks.',
          );
        }
        appendAiWorkspaceLog({
          agentId: activeAgent.id,
          agentName: activeAgent.name,
          entryType: mode === 'task_run' ? 'task_run' : 'chat_user',
          status: 'completed',
          summary: text.slice(0, 110),
          content: text,
        });

        const res = await runDataSecretsAction({
          instruction: text,
          games,
          lang: lang === 'tr' ? 'en' : lang,
        });
        const gamesLabel = res.gamesProcessed.join('، ');
        const titlesList = res.titlesPreview.join(' · ');
        const replyText =
          res.totalAdded > 0
            ? isAr
              ? `تم جلب وإضافة ${res.totalAdded} موقع/معلومة سرية جديدة إلى الخرائط وقائمة الأسرار (${gamesLabel}):\n${titlesList}`
              : `Fetched & added ${res.totalAdded} new secret spot(s) to maps & secrets list (${res.gamesProcessed.join(', ')}):\n${titlesList}`
            : isAr
              ? `تم فحص (${gamesLabel}) ولم ترجع نقاط جديدة مختلفة عن المحفوظة حالياً.`
              : `Scanned (${res.gamesProcessed.join(', ')}) and found no additional unique secrets beyond current ones.`;

        appendAiWorkspaceLog({
          agentId: activeAgent.id,
          agentName: activeAgent.name,
          entryType: 'chat_agent',
          status: 'completed',
          summary: replyText.split('\n')[0].slice(0, 120),
          content: replyText,
        });
        onNotice?.({ type: 'ok', text: replyText.split('\n')[0] });
        return;
      }

      await sendAgentWorkspaceMessage({
        agent: activeAgent,
        message: text,
        mode,
        platformSummary,
        lang,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isSecretsAction && activeAgent) {
        appendAiWorkspaceLog({
          agentId: activeAgent.id,
          agentName: activeAgent.name,
          entryType: 'chat_agent',
          status: 'error',
          summary: isAr ? `تعذر التنفيذ: ${msg.slice(0, 100)}` : `Failed: ${msg.slice(0, 100)}`,
          content: msg,
        });
      }
      onNotice?.({ type: 'err', text: msg });
    } finally {
      setSending(false);
    }
  };

  const handleRunRoleTask = () => {
    if (!activeAgent) return;
    const prompt = isAr
      ? `نفّذ فحصاً ومهمة فورية حسب وصف وظيفتك (${activeAgent.roleDescription}) وقدم تقريراً عملياً مختصراً بالخطوات والنتائج.`
      : `Execute an immediate check and task according to your assigned role (${activeAgent.roleDescription}) and report actionable findings.`;
    void handleSendMessage('task_run', prompt);
  };

  return (
    <div className="space-y-4">
      {/* Header Summary Strip */}
      <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <Bot className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              {isAr
                ? 'قسم إدارة الذكاء الاصطناعي وسجل العمل المباشر'
                : 'AI-Managed Workspace & Live Activity Log'}
            </span>
          </h3>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'أضف وكلاء ذكاء اصطناعي جدد مع وصف وظيفة كل وكيل، وتحدث معهم وراقب سجل أعمالهم خطوة بخطوة.'
              : 'Create custom AI agents with explicit role descriptions, converse directly, and monitor every executed action.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs text-slate-300 font-mono tabular-nums px-3 py-1.5 rounded-lg bg-slate-950 border border-white/10">
            {isAr ? `الوكلاء: ${agents.length}` : `Agents: ${agents.length}`} ·{' '}
            {isAr ? `السجل: ${logs.length}` : `Logs: ${logs.length}`}
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {showAddForm ? (
              <>
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'إغلاق النموذج' : 'Close Form'}</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'إضافة ذكاء اصطناعي' : 'Add AI Agent'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Add AI Agent Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateAgent}
          className="rounded-2xl bg-slate-900/80 border border-sky-500/35 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
            <h4 className="text-sm font-bold text-white">
              {isAr
                ? 'إضافة وكيل ذكاء اصطناعي جديد مع وصف شغلته'
                : 'Add New AI Agent & Role Description'}
            </h4>
            <span className="text-[11px] text-slate-400">
              {isAr ? 'يعمل مباشرة عبر Gemini' : 'Powered by Gemini'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 me-1">
              {isAr ? 'قوالب شخصيات جاهزة:' : 'Quick Persona Presets:'}
            </span>
            {AI_PERSONA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setNewAgentName(isAr ? preset.labelAr : preset.labelEn);
                  setNewAgentRole(isAr ? preset.roleAr : preset.roleEn);
                  setNewAgentScope(preset.scope);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-950 border border-white/10 hover:border-sky-400/50 text-[11px] text-slate-200 cursor-pointer"
              >
                {isAr ? preset.labelAr : preset.labelEn}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="new-agent-name"
                className="block text-xs font-semibold text-slate-200"
              >
                {isAr ? 'اسم الشخصية / الوكيل' : 'AI Persona Name'}
              </label>
              <input
                id="new-agent-name"
                type="text"
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: وكيل متابعة أسرار وتحديثات GTA 6'
                    : 'e.g. GTA 6 Secrets & Map Scout'
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-agent-scope"
                className="block text-xs font-semibold text-slate-200"
              >
                {isAr ? 'نطاق التخصص' : 'Domain Focus'}
              </label>
              <select
                id="new-agent-scope"
                value={newAgentScope}
                onChange={(e) => setNewAgentScope(e.target.value as AiAgentDomainScope)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                {SCOPE_OPTIONS.map((scope) => (
                  <option key={scope} value={scope}>
                    {getDomainScopeLabel(scope, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-agent-model"
                className="block text-xs font-semibold text-slate-200"
              >
                {isAr ? 'النموذج الذكي' : 'AI Model'}
              </label>
              <select
                id="new-agent-model"
                value={newAgentModel}
                onChange={(e) => setNewAgentModel(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                {GEMINI_SELECTABLE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {isAr ? m.labelAr : m.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="new-agent-role"
              className="block text-xs font-semibold text-slate-200"
            >
              {isAr
                ? 'وصف شنو شغلته (المهام والمسؤوليات الدقيقة)'
                : 'Role & Job Description (What this AI agent does)'}
            </label>
            <textarea
              id="new-agent-role"
              rows={3}
              value={newAgentRole}
              onChange={(e) => setNewAgentRole(e.target.value)}
              placeholder={
                isAr
                  ? 'اشرح بالضبط شنو شغلة هذا الذكاء الاصطناعي، مثلاً: يراقب مواقع الأسرار في فايس سيتي، يلخص التحديثات الجديدة، ويقترح تصنيفات الخرائط بدون تعديل نظام Arma Reforger...'
                  : 'Describe what this AI agent is responsible for...'
              }
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs text-rose-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{formError}</span>
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setFormError(null);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'إنشاء وتفعيل الوكيل' : 'Create & Activate Agent'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Agents Sidebar + Interactive Chat & Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Agents Registry Column */}
        <aside className="lg:col-span-4 rounded-2xl bg-slate-900/60 border border-white/10 p-3 space-y-2.5">
          <div className="px-1 flex items-center justify-between text-xs font-semibold text-slate-300 border-b border-white/10 pb-2">
            <span>{isAr ? 'شخصيات الذكاء الاصطناعي' : 'AI Personas Roster'}</span>
            <span className="font-mono tabular-nums text-slate-400">
              {agents.filter((a) => a.status === 'active').length}/{agents.length}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-950/70 p-1 rounded-lg border border-white/10 text-[11px]">
            {([
              { id: 'all', ar: `الكل (${agents.length})`, en: `All (${agents.length})` },
              {
                id: 'active',
                ar: `تعمل (${agents.filter((a) => a.status === 'active').length})`,
                en: `Active (${agents.filter((a) => a.status === 'active').length})`,
              },
              {
                id: 'paused',
                ar: `متوقفة (${agents.filter((a) => a.status === 'paused').length})`,
                en: `Paused (${agents.filter((a) => a.status === 'paused').length})`,
              },
            ] as const).map((flt) => (
              <button
                key={flt.id}
                type="button"
                onClick={() => setAgentStatusFilter(flt.id)}
                className={`py-1 px-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  agentStatusFilter === flt.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAr ? flt.ar : flt.en}
              </button>
            ))}
          </div>

          <div className="space-y-1.5 max-h-[460px] overflow-y-auto pe-1">
            {agents
              .filter((a) => agentStatusFilter === 'all' || a.status === agentStatusFilter)
              .map((agent) => {
                const isSelected = activeAgent?.id === agent.id;
                return (
                  <div
                    key={agent.id}
                    className={`rounded-xl border transition-colors p-2.5 space-y-1.5 ${
                      isSelected
                        ? 'bg-slate-800/90 border-sky-400/60'
                        : 'bg-slate-950/60 border-white/10 hover:border-white/25'
                    } ${agent.status === 'paused' ? 'opacity-75' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedAgentId(agent.id)}
                        className="text-start flex-1 min-w-0 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-white leading-snug block truncate">
                          {agent.name}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleAiAgentStatus(agent, lang)}
                        title={
                          agent.status === 'active'
                            ? isAr
                              ? 'إيقاف الشخصية'
                              : 'Pause persona'
                            : isAr
                              ? 'تشغيل الشخصية'
                              : 'Activate persona'
                        }
                        className={`text-[10px] font-semibold shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-md border cursor-pointer ${
                          agent.status === 'active'
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                        }`}
                      >
                        {agent.status === 'active' ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <PauseCircle className="w-3 h-3" />
                        )}
                        <span>
                          {agent.status === 'active'
                            ? isAr
                              ? 'تعمل'
                              : 'Active'
                            : isAr
                              ? 'متوقفة'
                              : 'Paused'}
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedAgentId(agent.id)}
                      className="w-full text-start cursor-pointer space-y-1"
                    >
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                        {agent.roleDescription}
                      </p>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
                        <span>{getDomainScopeLabel(agent.domainScope, lang)}</span>
                        <span>
                          {agent.isBuiltIn
                            ? agent.isCustomized
                              ? isAr
                                ? 'أساسية (معدّلة)'
                                : 'Built-in (Edited)'
                              : isAr
                                ? 'شخصية أساسية'
                                : 'Built-in'
                            : isAr
                              ? 'شخصية مخصصة'
                              : 'Custom'}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
          </div>
        </aside>

        {/* Console & Activity Log Column */}
        <div className="lg:col-span-8 rounded-2xl bg-slate-900/60 border border-white/10 overflow-hidden flex flex-col">
          {/* Active Agent Context Bar */}
          {activeAgent && (
            <div className="p-4 border-b border-white/10 bg-slate-950/70 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span>{getDomainScopeLabel(activeAgent.domainScope, lang)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeAgent.isBuiltIn
                        ? isAr
                          ? 'وكيل نظام مدمج'
                          : 'Core Built-in Agent'
                        : isAr
                          ? 'وكيل مخصص من المالك'
                          : 'Owner Custom Agent'}
                    </span>
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-white">
                    {activeAgent.name}
                  </h4>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={sending || activeAgent.status === 'paused'}
                    onClick={handleRunRoleTask}
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45"
                  >
                    <Play className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'تشغيل مهمة الآن' : 'Run Role Task'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleAiAgentStatus(activeAgent, lang)}
                    className="min-h-[36px] px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    {activeAgent.status === 'active'
                      ? isAr
                        ? 'إيقاف مؤقت'
                        : 'Pause'
                      : isAr
                        ? 'تفعيل'
                        : 'Activate'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (editingAgentId === activeAgent.id) {
                        setEditingAgentId(null);
                      } else {
                        setEditingAgentId(activeAgent.id);
                        setEditNameText(activeAgent.name);
                        setEditRoleText(activeAgent.roleDescription);
                        setEditScope(activeAgent.domainScope);
                        setEditModel(activeAgent.preferredModel || 'auto');
                      }
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تعديل الشخصية' : 'Edit Persona'}</span>
                  </button>

                  {!activeAgent.isBuiltIn && (
                    <>
                      {confirmDeleteId === activeAgent.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            deleteCustomAiAgent(activeAgent.id, activeAgent.name, lang);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-rose-500 text-white text-xs font-bold cursor-pointer"
                        >
                          {isAr ? 'تأكيد الحذف' : 'Confirm Delete'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeAgent.id)}
                          aria-label={isAr ? 'حذف الوكيل' : 'Delete agent'}
                          className="min-h-[36px] px-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {editingAgentId === activeAgent.id ? (
                <div className="space-y-3 pt-3 border-t border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">
                      {isAr ? 'تغيير سريع للشخصية:' : 'Quick Persona:'}
                    </span>
                    {AI_PERSONA_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setEditNameText(isAr ? preset.labelAr : preset.labelEn);
                          setEditRoleText(isAr ? preset.roleAr : preset.roleEn);
                          if (!activeAgent.isBuiltIn) setEditScope(preset.scope);
                        }}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-white/10 hover:border-sky-400/50 text-[11px] text-slate-200 cursor-pointer"
                      >
                        {isAr ? preset.labelAr : preset.labelEn}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        {isAr ? 'اسم الشخصية' : 'Persona Name'}
                      </label>
                      <input
                        type="text"
                        value={editNameText}
                        onChange={(e) => setEditNameText(e.target.value)}
                        className="w-full min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        {isAr ? 'النموذج المستخدم' : 'Preferred Model'}
                      </label>
                      <select
                        value={editModel}
                        onChange={(e) => setEditModel(e.target.value)}
                        className="w-full min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
                      >
                        {GEMINI_SELECTABLE_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {isAr ? m.labelAr : m.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {!activeAgent.isBuiltIn && (
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        {isAr ? 'نطاق التخصص' : 'Domain Scope'}
                      </label>
                      <select
                        value={editScope}
                        onChange={(e) => setEditScope(e.target.value as AiAgentDomainScope)}
                        className="w-full min-h-[36px] px-2.5 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
                      >
                        {SCOPE_OPTIONS.map((scope) => (
                          <option key={scope} value={scope}>
                            {getDomainScopeLabel(scope, lang)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-400">
                      {isAr ? 'تعليمات وشخصية الوكيل' : 'Persona Role & Instructions'}
                    </label>
                    <textarea
                      rows={3}
                      value={editRoleText}
                      onChange={(e) => setEditRoleText(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/15 text-xs text-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {activeAgent.isBuiltIn && activeAgent.isCustomized ? (
                      <button
                        type="button"
                        onClick={() => {
                          resetBuiltInAgentPersona(activeAgent, lang);
                          setEditingAgentId(null);
                          onNotice?.({
                            type: 'ok',
                            text: isAr
                              ? 'تمت استعادة الشخصية الافتراضية بنجاح.'
                              : 'Restored default persona.',
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-semibold cursor-pointer"
                      >
                        {isAr ? 'استعادة الافتراضي' : 'Restore Default'}
                      </button>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAgentId(null)}
                        className="px-3 py-1.5 rounded-lg bg-white/5 text-xs text-slate-300 cursor-pointer"
                      >
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editNameText.trim() && editRoleText.trim()) {
                            updateWorkspaceAgentPersona(
                              activeAgent,
                              {
                                name: editNameText,
                                roleDescription: editRoleText,
                                ...(activeAgent.isBuiltIn ? {} : { domainScope: editScope }),
                                preferredModel: editModel,
                              },
                              lang,
                            );
                            onNotice?.({
                              type: 'ok',
                              text: isAr
                                ? `تم حفظ تعديلات شخصية "${editNameText.trim()}" بنجاح.`
                                : `Saved persona updates for "${editNameText.trim()}".`,
                            });
                          }
                          setEditingAgentId(null);
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        {isAr ? 'حفظ الشخصية' : 'Save Persona'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed border-t border-white/10 pt-2.5">
                  <span className="font-semibold text-slate-400">
                    {isAr ? 'المهمة الموكلة: ' : 'Assigned Role: '}
                  </span>
                  {activeAgent.roleDescription}
                </p>
              )}

              {/* View Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="inline-flex items-center p-1 bg-slate-900 border border-white/10 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setWorkspaceView('chat')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      workspaceView === 'chat'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAr ? 'محادثة الوكيل' : 'Agent Chat'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceView('log')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      workspaceView === 'log'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {isAr
                      ? `سجل عمل الذكاء الاصطناعي (${logs.length})`
                      : `Full Activity Log (${logs.length})`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VIEW 1: Interactive Conversation Thread */}
          {workspaceView === 'chat' && activeAgent && (
            <div className="flex flex-col">
              <div className="p-4 space-y-3 min-h-[260px] max-h-[340px] overflow-y-auto">
                {activeAgentMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-2">
                    <p className="text-xs font-semibold text-slate-300">
                      {isAr
                        ? `ابدأ محادثة أو شغّل مهمة مع "${activeAgent.name}"`
                        : `Start a conversation or run a task with "${activeAgent.name}"`}
                    </p>
                    <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                      {isAr
                        ? 'كل سؤال ترسله أو مهمة تنفذها يتم تسجيلها فوراً في سجل محادثة وعمل الذكاء الاصطناعي.'
                        : 'Every instruction and result is logged immediately in the AI Activity Log.'}
                    </p>
                  </div>
                ) : (
                  activeAgentMessages.map((msg) => {
                    const isUser = msg.entryType === 'chat_user' || msg.entryType === 'task_run';
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-xl border p-3 space-y-1.5 ${
                          isUser
                            ? 'bg-sky-500/10 border-sky-400/25 ms-6'
                            : msg.status === 'error'
                              ? 'bg-rose-500/10 border-rose-400/30 me-6'
                              : 'bg-slate-950/80 border-white/10 me-6'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span className="font-semibold text-slate-200">
                            {isUser
                              ? isAr
                                ? 'المالك'
                                : 'Owner'
                              : msg.agentName}
                          </span>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            {msg.status === 'running' && (
                              <span className="text-amber-300 flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>{isAr ? 'جارٍ التنفيذ' : 'Running'}</span>
                              </span>
                            )}
                            {msg.durationMs !== undefined && (
                              <span>{msg.durationMs}ms</span>
                            )}
                            <span>{formatClockTime(msg.timestampMs, lang)}</span>
                          </div>
                        </div>

                        <p className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed">
                          {msg.status === 'running'
                            ? msg.summary
                            : msg.content || msg.summary}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage('chat');
                }}
                className="p-3 border-t border-white/10 bg-slate-950/60 flex items-center gap-2"
              >
                <label htmlFor="agent-chat-input" className="sr-only">
                  {isAr ? 'رسالة إلى الوكيل الذكي' : 'Message AI agent'}
                </label>
                <input
                  id="agent-chat-input"
                  type="text"
                  value={chatInput}
                  disabled={sending || activeAgent.status === 'paused'}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    activeAgent.status === 'paused'
                      ? isAr
                        ? 'الوكيل متوقف مؤقتاً — فعّله أولاً'
                        : 'Agent paused — activate first'
                      : isAr
                        ? `اكتب أمراً أو سؤالاً لـ ${activeAgent.name}...`
                        : `Send instruction or question to ${activeAgent.name}...`
                  }
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={
                    sending || !chatInput.trim() || activeAgent.status === 'paused'
                  }
                  className="min-h-[42px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                >
                  {sending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Send className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isAr ? 'إرسال' : 'Send'}</span>
                </button>
              </form>
            </div>
          )}

          {/* VIEW 2: Unified AI Conversation & Activity Log */}
          {workspaceView === 'log' && (
            <div className="p-4 space-y-3">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="search"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder={
                      isAr
                        ? 'بحث في سجل محادثة وعمل الذكاء الاصطناعي...'
                        : 'Search AI activity & conversation log...'
                    }
                    className="w-full min-h-[38px] ps-8 pe-3 rounded-xl bg-slate-950 border border-white/10 text-xs text-white placeholder:text-slate-500"
                  />
                </div>

                <select
                  aria-label={isAr ? 'تصفية حسب الوكيل' : 'Filter by agent'}
                  value={logAgentFilter}
                  onChange={(e) => setLogAgentFilter(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-200"
                >
                  <option value="all">{isAr ? 'كل الوكلاء' : 'All Agents'}</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={isAr ? 'تصفية حسب الحالة' : 'Filter by status'}
                  value={logStatusFilter}
                  onChange={(e) =>
                    setLogStatusFilter(e.target.value as 'all' | AiLogEntryStatus)
                  }
                  className="min-h-[38px] px-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-200"
                >
                  <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
                  <option value="running">{isAr ? 'قيد التنفيذ' : 'Running'}</option>
                  <option value="completed">{isAr ? 'مكتمل' : 'Completed'}</option>
                  <option value="error">{isAr ? 'خطأ' : 'Error'}</option>
                </select>

                {logs.length > 0 &&
                  (confirmClearLog ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearAiWorkspaceLog();
                        setConfirmClearLog(false);
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {isAr ? 'تأكيد مسح السجل' : 'Confirm Clear'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearLog(true)}
                      className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 cursor-pointer"
                    >
                      {isAr ? 'مسح السجل' : 'Clear Log'}
                    </button>
                  ))}
              </div>

              {/* Log Entries Table/List */}
              {filteredLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {isAr
                    ? 'لا توجد سجلات مطابقة بعد. أرسل أمراً أو شغّل مهمة لوكيل ذكاء اصطناعي لرؤية سجل عمله هنا.'
                    : 'No matching AI activity logs yet. Send a command or run a role task to inspect actions here.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-[360px] overflow-y-auto pe-1">
                  {filteredLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl bg-slate-950/80 border border-white/10 p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white">{entry.agentName}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span
                            className={`font-semibold flex items-center gap-1 ${
                              entry.status === 'completed'
                                ? 'text-emerald-400'
                                : entry.status === 'running'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {entry.status === 'completed' && <Check className="w-3 h-3" />}
                            {entry.status === 'running' && (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            )}
                            {entry.status === 'error' && <AlertCircle className="w-3 h-3" />}
                            <span>
                              {entry.status === 'completed'
                                ? isAr
                                  ? 'مكتمل'
                                  : 'Completed'
                                : entry.status === 'running'
                                  ? isAr
                                    ? 'قيد التنفيذ'
                                    : 'Running'
                                  : isAr
                                    ? 'خطأ'
                                    : 'Error'}
                            </span>
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono tabular-nums">
                          {entry.model && <span>{entry.model}</span>}
                          {entry.durationMs !== undefined && <span>{entry.durationMs}ms</span>}
                          <span>{formatClockTime(entry.timestampMs, lang)}</span>
                        </div>
                      </div>

                      <p className="text-xs font-medium text-slate-200">{entry.summary}</p>
                      {entry.content && entry.content !== entry.summary && (
                        <p className="text-[11px] text-slate-400 whitespace-pre-wrap leading-relaxed border-t border-white/5 pt-1.5">
                          {entry.content}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
