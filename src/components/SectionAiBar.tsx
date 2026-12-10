import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import type { GameDefinition, PlatformLocale } from '../types';
import { GAMES_REGISTRY } from '../data/games';
import { loadLocalCustomGames } from '../services/staticDataService';
import {
  isDataSecretsActionPrompt,
  runDataSecretsAction,
} from '../services/autoMapSecretsInjector';
import {
  CHANNEL_ROLE_DEFINITIONS,
  ISOLATED_KEYS_EVENT,
  resolveChannelKeyCandidates,
  StrictAgentChannel,
} from '../services/strictIsolatedAgentHub';
import {
  AI_WORKSPACE_EVENT,
  AiActivityLogEntry,
  AiWorkspaceAgent,
  appendAiWorkspaceLog,
  loadAiWorkspaceLog,
  loadAllWorkspaceAgents,
  sendAgentWorkspaceMessage,
  toggleAiAgentStatus,
} from '../services/aiWorkspaceService';

interface SectionAiBarProps {
  channel: StrictAgentChannel;
  lang: PlatformLocale;
  platformSummary: string;
  games?: GameDefinition[];
  targetGameId?: string;
  targetMapId?: string;
  onDataMutated?: () => void;
  quickActionLabel?: string;
  quickActionBusy?: boolean;
  onQuickAction?: () => Promise<void> | void;
  promptPlaceholder?: string;
  compact?: boolean;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

const CHANNEL_BORDER_ACCENTS: Record<StrictAgentChannel, string> = {
  supervisor: 'border-amber-500/35',
  data_secrets: 'border-sky-500/35',
  news_publish: 'border-emerald-500/35',
  auto_coding: 'border-violet-500/35',
  health_guard: 'border-rose-500/35',
};

const CHANNEL_TEXT_ACCENTS: Record<StrictAgentChannel, string> = {
  supervisor: 'text-amber-300',
  data_secrets: 'text-sky-300',
  news_publish: 'text-emerald-300',
  auto_coding: 'text-violet-300',
  health_guard: 'text-rose-300',
};

const CHANNEL_BTN_ACCENTS: Record<StrictAgentChannel, string> = {
  supervisor: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
  data_secrets: 'bg-sky-400 hover:bg-sky-300 text-slate-950',
  news_publish: 'bg-emerald-400 hover:bg-emerald-300 text-slate-950',
  auto_coding: 'bg-violet-400 hover:bg-violet-300 text-slate-950',
  health_guard: 'bg-rose-400 hover:bg-rose-300 text-slate-950',
};

export const SectionAiBar: React.FC<SectionAiBarProps> = ({
  channel,
  lang,
  platformSummary,
  games,
  targetGameId,
  targetMapId,
  onDataMutated,
  quickActionLabel,
  quickActionBusy = false,
  onQuickAction,
  promptPlaceholder,
  compact = false,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const role = CHANNEL_ROLE_DEFINITIONS[channel];
  const agentId = `builtin_${channel}`;

  const [agents, setAgents] = useState<AiWorkspaceAgent[]>(() => loadAllWorkspaceAgents(lang));
  const [logs, setLogs] = useState<AiActivityLogEntry[]>(() => loadAiWorkspaceLog());
  const [dedicatedKeyCount, setDedicatedKeyCount] = useState<number>(
    () => resolveChannelKeyCandidates(channel, { allowLegacyFallback: false }).length,
  );
  const [promptText, setPromptText] = useState('');
  const [sending, setSending] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    setAgents(loadAllWorkspaceAgents(lang));
  }, [lang]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncWorkspace = () => {
      setAgents(loadAllWorkspaceAgents(lang));
      setLogs(loadAiWorkspaceLog());
    };
    const syncKeys = () => {
      setDedicatedKeyCount(
        resolveChannelKeyCandidates(channel, { allowLegacyFallback: false }).length,
      );
    };
    window.addEventListener(AI_WORKSPACE_EVENT, syncWorkspace);
    window.addEventListener(ISOLATED_KEYS_EVENT, syncKeys);
    return () => {
      window.removeEventListener(AI_WORKSPACE_EVENT, syncWorkspace);
      window.removeEventListener(ISOLATED_KEYS_EVENT, syncKeys);
    };
  }, [channel, lang]);

  const currentAgent = useMemo(
    () => agents.find((a) => a.id === agentId) || agents[0],
    [agents, agentId],
  );

  const scopedLogs = useMemo(
    () => logs.filter((item) => item.agentId === agentId).slice(0, 4),
    [logs, agentId],
  );

  const latestCompletedReply = useMemo(
    () =>
      scopedLogs.find(
        (item) =>
          (item.entryType === 'chat_agent' || item.entryType === 'task_run') &&
          item.status === 'completed' &&
          item.content,
      ),
    [scopedLogs],
  );

  const isPaused = currentAgent?.status === 'paused';

  const handleToggleActive = () => {
    if (!currentAgent) return;
    const next = toggleAiAgentStatus(currentAgent, lang);
    setAgents(loadAllWorkspaceAgents(lang));
    setLogs(loadAiWorkspaceLog());
    onNotice?.({
      type: 'ok',
      text: isAr
        ? next === 'active'
          ? `تم تفعيل وكيل ${role.titleAr}`
          : `تم إيقاف وكيل ${role.titleAr} مؤقتاً`
        : next === 'active'
          ? `Activated ${role.titleEn}`
          : `Paused ${role.titleEn}`,
    });
  };

  const handleSendPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAgent || !promptText.trim() || sending) return;
    const msg = promptText.trim();
    setSending(true);
    setInlineError(null);
    try {
      if (channel === 'data_secrets' && isDataSecretsActionPrompt(msg)) {
        if (currentAgent.status === 'paused') {
          throw new Error(
            isAr
              ? 'هذا الوكيل متوقف مؤقتاً. قم بتفعيله أولاً لتشغيل المهام.'
              : 'This agent is paused. Activate it first to run tasks.',
          );
        }
        appendAiWorkspaceLog({
          agentId,
          agentName: currentAgent.name,
          entryType: 'chat_user',
          status: 'completed',
          summary: msg.slice(0, 110),
          content: msg,
        });

        const fallbackGames =
          games && games.length > 0
            ? games
            : [
                ...GAMES_REGISTRY,
                ...loadLocalCustomGames().filter(
                  (lg) => !GAMES_REGISTRY.some((g) => g.id === lg.id),
                ),
              ];

        const res = await runDataSecretsAction({
          instruction: msg,
          games: fallbackGames,
          targetGameId,
          targetMapId,
          lang: lang === 'tr' ? 'en' : lang,
        });
        onDataMutated?.();
        setPromptText('');
        setLogs(loadAiWorkspaceLog());
        setShowLogs(true);
        const gamesLabel = res.gamesProcessed.join('، ');
        const previewText = res.titlesPreview.slice(0, 5).join(' · ');
        const text =
          res.totalAdded > 0
            ? isAr
              ? `تم جلب وإضافة ${res.totalAdded} مكان/معلومة سرية لـ (${gamesLabel}): ${previewText}`
              : `Fetched & added ${res.totalAdded} secret location(s) for (${res.gamesProcessed.join(', ')}): ${previewText}`
            : isAr
              ? `تم فحص (${gamesLabel}) ولم يتم العثور على نقاط جديدة مختلفة عن الموجودة حالياً.`
              : `Scanned (${res.gamesProcessed.join(', ')}); no additional unique spots found right now.`;
        onNotice?.({ type: 'ok', text });
        return;
      }

      const entry = await sendAgentWorkspaceMessage({
        agent: currentAgent,
        message: msg,
        mode: 'chat',
        platformSummary,
        lang,
      });
      setPromptText('');
      setLogs(loadAiWorkspaceLog());
      setShowLogs(true);
      onNotice?.({
        type: 'ok',
        text: `${isAr ? role.titleAr : role.titleEn}: ${entry.summary}`,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Section AI request failed.';
      setInlineError(errMsg);
      setLogs(loadAiWorkspaceLog());
      setShowLogs(true);
      onNotice?.({
        type: 'err',
        text: errMsg,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className={`rounded-xl border bg-slate-900/60 p-3.5 space-y-2.5 ${CHANNEL_BORDER_ACCENTS[channel]}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Bot className={`w-4 h-4 shrink-0 ${CHANNEL_TEXT_ACCENTS[channel]}`} />
            <span className={`text-xs font-bold ${CHANNEL_TEXT_ACCENTS[channel]}`}>
              {isAr ? role.titleAr : role.titleEn}
            </span>
          </div>
          {!compact && (
            <p className="mt-0.5 text-[11px] text-slate-400 leading-relaxed">
              {isAr ? role.jobAr : role.jobEn}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
            {dedicatedKeyCount > 0
              ? isAr
                ? `مفاتيح القسم: ${dedicatedKeyCount}`
                : `Section keys: ${dedicatedKeyCount}`
              : isAr
                ? 'احتياط الخادم/المالك'
                : 'Server/Owner fallback'}
          </span>

          <button
            type="button"
            onClick={handleToggleActive}
            className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              isPaused
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
            }`}
          >
            {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{isPaused ? (isAr ? 'تفعيل' : 'Activate') : isAr ? 'نشط' : 'Active'}</span>
          </button>

          {onQuickAction && quickActionLabel && (
            <button
              type="button"
              disabled={isPaused || quickActionBusy}
              onClick={() => void onQuickAction()}
              className={`min-h-[30px] px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${CHANNEL_BTN_ACCENTS[channel]}`}
            >
              {quickActionBusy ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              <span>{quickActionLabel}</span>
            </button>
          )}
        </div>
      </div>

      <form onSubmit={(e) => void handleSendPrompt(e)} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={promptText}
          disabled={isPaused || sending}
          onChange={(e) => setPromptText(e.target.value)}
          placeholder={
            promptPlaceholder ||
            (isAr
              ? `وجّه أو اسأل ${role.titleAr} مباشرة...`
              : `Ask or instruct ${role.titleEn}...`)
          }
          className="flex-1 min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
        />
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="submit"
            disabled={isPaused || sending || !promptText.trim()}
            className="min-h-[36px] px-3 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            {sending ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{sending ? (isAr ? 'جارٍ...' : 'Running...') : isAr ? 'تنفيذ بالقسم' : 'Run'}</span>
          </button>

          {scopedLogs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              <span>{isAr ? `السجل (${scopedLogs.length})` : `Logs (${scopedLogs.length})`}</span>
              {showLogs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </form>

      {inlineError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 text-[11px] text-rose-200"
        >
          {inlineError}
        </div>
      )}

      {showLogs && scopedLogs.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/85 p-2.5 space-y-2">
          {latestCompletedReply && (
            <div className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap border-b border-slate-800 pb-2">
              {latestCompletedReply.content}
            </div>
          )}
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {scopedLogs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 text-[11px] text-slate-400"
              >
                <span
                  className={
                    entry.status === 'error'
                      ? 'text-rose-300 truncate'
                      : entry.status === 'running'
                        ? 'text-amber-300 truncate'
                        : 'text-slate-300 truncate'
                  }
                >
                  {entry.summary}
                </span>
                <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                  {entry.model || ''} ·{' '}
                  {new Date(entry.timestampMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
