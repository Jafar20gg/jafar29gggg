import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bot,
  Check,
  Cloud,
  Copy,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ExploreMapConfig, GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import {
  clearLocalLiveAgentChat,
  fetchLiveAgentChatHistory,
  loadLocalLiveAgentChat,
  runLiveAgentRound,
  type LiveAgentChatMessage,
  type LiveChatSender,
} from '../services/liveAgentChatService';
import type { AutonomousSiteProbeReport } from '../services/siteProbeService';
import {
  hasAnyConfiguredAiKey,
  probeServerAiConfigured,
} from '../services/aiAutopilotService';
import type { MeetingSeedInput } from './AgentMeetingRoomPanel';
import type { StrictAgentChannel } from '../services/strictIsolatedAgentHub';

interface LiveAgentChatPanelProps {
  lang?: PlatformLocale;
  user: User | null;
  games: GameDefinition[];
  customMaps?: ExploreMapConfig[];
  newsItems?: GameNewsItem[];
  initialProbeReport?: AutonomousSiteProbeReport | null;
  onHandoffToMeeting?: (seed: MeetingSeedInput) => void;
}

const SENDER_BADGE_CLASS: Record<LiveChatSender, string> = {
  supervisor: 'border-amber-400/40 bg-amber-500/10 text-amber-300',
  health_guard: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300',
  data_secrets: 'border-sky-400/40 bg-sky-500/10 text-sky-300',
  news_publish: 'border-purple-400/40 bg-purple-500/10 text-purple-300',
  auto_coding: 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200',
  owner: 'border-white/30 bg-white/10 text-white',
};

const AUTO_CYCLE_INTERVAL_MS = 5 * 60 * 1000;

export const LiveAgentChatPanel: React.FC<LiveAgentChatPanelProps> = ({
  lang = 'ar',
  user,
  games,
  customMaps = [],
  newsItems = [],
  initialProbeReport = null,
  onHandoffToMeeting,
}) => {
  const isAr = lang === 'ar';
  const [messages, setMessages] = useState<LiveAgentChatMessage[]>(() => loadLocalLiveAgentChat());
  const [filterSender, setFilterSender] = useState<'all' | LiveChatSender>('all');
  const [running, setRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [directive, setDirective] = useState('');
  const [autoLoop24x7, setAutoLoop24x7] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    void fetchLiveAgentChatHistory(user)
      .then((list) => {
        if (active) setMessages(list);
      })
      .catch(() => {
        // fallback already loaded from local storage
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleStartRound = async (customDirective?: string, probeOverride?: AutonomousSiteProbeReport) => {
    if (running) return;
    setRunning(true);
    setErrorMsg('');
    setProgressText(
      isAr ? 'جاري تشغيل الفحص الحقيقي وتنسيق جولة الوكلاء...' : 'Running probe & agent round...',
    );
    try {
      await runLiveAgentRound({
        games,
        customMaps,
        newsItems,
        user,
        probeReport: probeOverride,
        ownerDirective: customDirective,
        onProgress: (txt) => setProgressText(txt),
        onMessage: (msg) => {
          setMessages((prev) => [...prev.filter((m) => m.id !== msg.id), msg].slice(-80));
        },
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر إكمال جولة حوار الوكلاء.'
            : 'Failed to run agent chat round.',
      );
    } finally {
      setRunning(false);
      setProgressText('');
    }
  };

  // Auto-run once on open if empty or initialProbeReport was handed off from Smart Probe (only when AI is configured)
  useEffect(() => {
    let cancelled = false;
    const maybeStart = async (probeOverride?: AutonomousSiteProbeReport) => {
      if (!hasAnyConfiguredAiKey()) {
        const ready = await probeServerAiConfigured();
        if (cancelled || !ready) return;
      }
      if (!cancelled && !running) {
        void handleStartRound(undefined, probeOverride);
      }
    };

    if (initialProbeReport && !running) {
      void maybeStart(initialProbeReport);
      return () => {
        cancelled = true;
      };
    }
    if (autoLoop24x7 && messages.length === 0 && !running && games.length > 0) {
      const bootTimer = window.setTimeout(() => {
        void maybeStart();
      }, 600);
      return () => {
        cancelled = true;
        window.clearTimeout(bootTimer);
      };
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProbeReport?.id]);

  // 24/7 continuous cycle while active in owner dashboard
  useEffect(() => {
    if (!autoLoop24x7) return;
    const timer = window.setInterval(() => {
      if (running) return;
      void (async () => {
        if (!hasAnyConfiguredAiKey()) {
          const ready = await probeServerAiConfigured();
          if (!ready) return;
        }
        void handleStartRound();
      })();
    }, AUTO_CYCLE_INTERVAL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoop24x7, running, games, newsItems]);

  const filteredMessages = useMemo(() => {
    const list =
      filterSender === 'all' ? messages : messages.filter((m) => m.sender === filterSender);
    return list.slice().reverse();
  }, [messages, filterSender]);

  const handleCopyPatch = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((p) => (p === id ? null : p)), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSendDirective = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = directive.trim();
    if (!clean || running) return;
    setDirective('');
    void handleStartRound(clean);
  };

  const agentFilters: Array<{ id: 'all' | LiveChatSender; label: string }> = [
    { id: 'all', label: isAr ? 'الكل' : 'All' },
    { id: 'supervisor', label: isAr ? 'المشرف' : 'Supervisor' },
    { id: 'health_guard', label: isAr ? 'المراقبة' : 'Health Guard' },
    { id: 'data_secrets', label: isAr ? 'الأسرار والخرائط' : 'Data & Secrets' },
    { id: 'news_publish', label: isAr ? 'الأخبار' : 'News' },
    { id: 'auto_coding', label: isAr ? 'البرمجة' : 'Auto-Coding' },
  ];

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-4 text-slate-100">
      {/* Control Header */}
      <div className="rounded-2xl border border-amber-400/30 bg-slate-900/75 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-amber-300 font-bold text-sm sm:text-base">
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'غرفة دردشة الوكلاء التفاعلية (24/7 Live Agent Chat)'
                : 'Live 24/7 Specialist Agent Chat Room'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'حوار مباشر ومستمر بين الوكلاء الخمسة بناءً على الفحص الحقيقي للموقع مع حفظ تلقائي في Firestore وأكواد إصلاح جاهزة للنسخ.'
              : 'Real-probe-driven agent collaboration persisted to Admin Firestore with copyable Auto-Coding patches.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={() => void handleStartRound()}
            className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${running ? 'animate-spin' : ''}`} />
            <span>
              {running
                ? isAr
                  ? 'جاري الحوار الحي...'
                  : 'Running Round...'
                : isAr
                  ? 'بدء جولة فحص وحوار الآن'
                  : 'Start Probe & Chat Round'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAutoLoop24x7((v) => !v)}
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              autoLoop24x7
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {autoLoop24x7 ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>
              {autoLoop24x7
                ? isAr
                  ? 'مراقبة 24/7: تعمل'
                  : '24/7 Cycle: ON'
                : isAr
                  ? 'تفعيل نبض 24/7'
                  : 'Enable 24/7 Cycle'}
            </span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearLocalLiveAgentChat();
                setMessages([]);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-rose-500/15 text-xs text-slate-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
              title={isAr ? 'مسح السجل المحلي' : 'Clear local display'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {progressText && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 animate-pulse shrink-0" />
          <span>{progressText}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Owner Directive Bar */}
      <form onSubmit={handleSendDirective} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={directive}
          onChange={(e) => setDirective(e.target.value)}
          placeholder={
            isAr
              ? 'اكتب توجيهاً مباشراً لفريق الوكلاء (مثلاً: ركزوا على إصلاح خرائط GTA 6 ومصادرها)...'
              : 'Send a live directive to the 5 specialist agents...'
          }
          className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
        />
        <button
          type="submit"
          disabled={running || !directive.trim()}
          className="min-h-[42px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5 shrink-0" />
          <span>{isAr ? 'إرسال وتشغيل الجولة' : 'Send & Run Round'}</span>
        </button>
      </form>

      {/* Channel Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {agentFilters.map((af) => {
          const active = filterSender === af.id;
          return (
            <button
              key={af.id}
              type="button"
              onClick={() => setFilterSender(af.id)}
              className={`min-h-[34px] px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-slate-800'
              }`}
            >
              {af.label}
            </button>
          );
        })}
      </div>

      {/* Live Messages Feed */}
      {filteredMessages.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-8 text-center space-y-2">
          <Bot className="w-8 h-8 text-amber-300 mx-auto opacity-80" />
          <p className="text-sm font-bold text-white">
            {isAr
              ? 'لا توجد رسائل مسجّلة بعد في غرفة الحوار.'
              : 'No live agent chat rounds recorded yet.'}
          </p>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'اضغط «بدء جولة فحص وحوار الآن» ليقوم الوكلاء بفحص الموقع والتناقش مباشرة أمامك.'
              : 'Click "Start Probe & Chat Round" to launch a live collaborative agent inspection.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pe-1">
          {filteredMessages.map((msg) => (
            <article
              key={msg.id}
              className="rounded-2xl border border-white/10 bg-slate-950/90 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                      SENDER_BADGE_CLASS[msg.sender] || SENDER_BADGE_CLASS.supervisor
                    }`}
                  >
                    {msg.roleTitle}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500" dir="ltr">
                    {new Date(msg.createdAtMs).toLocaleTimeString()} · #{msg.roundId.slice(-6)}
                  </span>
                  {msg.syncedToCloud && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-semibold">
                      <Cloud className="w-3 h-3" />
                      <span>Firestore</span>
                    </span>
                  )}
                  {msg.decisionStatus === 'auto_approved' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-emerald-400/40 bg-emerald-500/15 text-[10px] font-bold text-emerald-200">
                      {isAr ? 'تمت الموافقة التلقائية والتنفيذ ✓' : 'Auto-Approved & Executed ✓'}
                    </span>
                  )}
                  {msg.decisionStatus === 'auto_rejected' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-rose-400/40 bg-rose-500/15 text-[10px] font-bold text-rose-200">
                      {isAr ? 'مرفوض من المشرف ✕' : 'Rejected by Supervisor ✕'}
                    </span>
                  )}
                </div>

                {onHandoffToMeeting && msg.sender !== 'owner' && (
                  <button
                    type="button"
                    onClick={() =>
                      onHandoffToMeeting({
                        id: msg.id,
                        topic: `${msg.roleTitle}: ${msg.content.slice(0, 90)}`,
                        mode: msg.messageType === 'fix_patch' ? 'problem' : 'idea',
                        codeContext: msg.codePatch || msg.content,
                        participants: [
                          'supervisor',
                          'auto_coding',
                          'health_guard',
                          ...(msg.sender !== 'supervisor' &&
                          msg.sender !== 'auto_coding' &&
                          msg.sender !== 'health_guard'
                            ? [msg.sender as StrictAgentChannel]
                            : []),
                        ],
                      })
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-amber-200 cursor-pointer"
                  >
                    {isAr ? 'تحويل للزبدة / الاجتماعات' : 'Send to Meeting Room'}
                  </button>
                )}
              </div>

              <p className="text-xs leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                {msg.content}
              </p>

              {msg.decisionReason && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] border ${
                    msg.decisionStatus === 'auto_rejected'
                      ? 'border-rose-500/30 bg-rose-950/30 text-rose-200'
                      : 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200'
                  }`}
                >
                  {msg.decisionReason}
                </div>
              )}

              {msg.codePatch && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-cyan-300">
                      {isAr ? 'مقترح الكود القابل للنسخ (auto_coding):' : 'Copyable Auto-Coding Patch:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPatch(msg.id, msg.codePatch!)}
                      className="min-h-[28px] px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-[11px] font-bold text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3 h-3 text-emerald-300" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>
                        {copiedId === msg.id
                          ? isAr
                            ? 'تم النسخ!'
                            : 'Copied!'
                          : isAr
                            ? 'نسخ الكود المقترح'
                            : 'Copy Code'}
                      </span>
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="overflow-x-auto rounded-xl border border-cyan-500/25 bg-slate-900/90 p-3 font-mono text-[11px] text-cyan-100"
                  >
                    <code>{msg.codePatch}</code>
                  </pre>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
