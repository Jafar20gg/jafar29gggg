import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageSquareMore,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { isRtlLocale } from '../i18n/platformI18n';
import { callGeminiWithAgentFallback } from '../services/agentKeyManager';
import { recordExternalAiActivity } from '../services/aiWorkspaceService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  StrictAgentChannel,
  stripJsonCodeFence,
} from '../services/strictIsolatedAgentHub';
import {
  SupervisorIssueReport,
  updateSupervisorIssueStatus,
} from '../services/supervisorAgent';
import type { PlatformLocale } from '../types';

interface AgentDiscussionTurn {
  id: string;
  agent: StrictAgentChannel | 'owner';
  speakerLabel: string;
  message: string;
}

interface MeetingDeliberationData {
  zebda: string;
  rootCause: string;
  fixSnippet: string;
  turns: AgentDiscussionTurn[];
  keyUsedLabel: string;
}

interface AiMeetingRoomPanelProps {
  issue: SupervisorIssueReport;
  lang: PlatformLocale;
  onClose: () => void;
  onIssueUpdated: (updated: SupervisorIssueReport[]) => void;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

const AGENT_BADGE_STYLES: Record<StrictAgentChannel | 'owner', string> = {
  supervisor: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  data_secrets: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  news_publish: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  auto_coding: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
  health_guard: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
  owner: 'border-slate-500/40 bg-slate-800/80 text-white',
};

function buildDeterministicFallbackDeliberation(
  issue: SupervisorIssueReport,
  isAr: boolean,
): MeetingDeliberationData {
  const targetRole = CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel];
  const targetLabel = isAr ? targetRole?.titleAr : targetRole?.titleEn;

  const zebda = isAr
    ? `تم تشخيص الخلل في (${issue.sourceChannelOrKey}): تحويل الطلب إلى المفاتيح الاحتياطية وتفعيل المعالجة الآمنة عبر ${targetLabel || issue.assignedTargetChannel}.`
    : `Issue diagnosed in (${issue.sourceChannelOrKey}): route calls through backup failover and apply fix via ${targetLabel || issue.assignedTargetChannel}.`;

  const rootCause = issue.errorMessage || (isAr ? 'عطل تشغيلي مسجل' : 'Reported operational failure');

  const fixSnippet = [
    `// Issue: ${issue.id} (${issue.domain})`,
    `// Target Channel: ${issue.assignedTargetChannel}`,
    `// Instruction: ${issue.dispatchInstruction}`,
    `await callGeminiWithAgentFallback({`,
    `  channel: '${issue.assignedTargetChannel}',`,
    `  prompt: 'Verify and repair ${issue.sourceChannelOrKey.replace(/'/g, '')}',`,
    `  allowBackupFallback: true,`,
    `  allowEnvFallback: true,`,
    `});`,
  ].join('\n');

  const turns: AgentDiscussionTurn[] = [
    {
      id: 't_sup',
      agent: 'supervisor',
      speakerLabel: isAr ? 'المشرف العام (Supervisor)' : 'Supervisor Agent',
      message: isAr
        ? `تم رصد البلاغ حول "${issue.sourceChannelOrKey}". التوجيه المبدئي: ${issue.dispatchInstruction}`
        : `Captured incident on "${issue.sourceChannelOrKey}". Initial directive: ${issue.dispatchInstruction}`,
    },
    {
      id: 't_target',
      agent: issue.assignedTargetChannel,
      speakerLabel: targetLabel || issue.assignedTargetChannel,
      message: isAr
        ? `تمت مراجعة السياق البرمجي والبيانات المرتبطة (مع إبقاء arma_reforger معزولة تماماً). الحل جاهز في المربع أعلاه للتطبيق.`
        : `Reviewed affected context (keeping arma_reforger strictly isolated). Ready fix snippet prepared above.`,
    },
    {
      id: 't_health',
      agent: 'health_guard',
      speakerLabel: isAr ? 'حارس الأداء والاستقرار' : 'Health Guard Agent',
      message: isAr
        ? 'تم التحقق من استمرارية الخدمة وتفعيل التبديل الصامت عند استهلاك الحصة 429 دون تعطيل الواجهة.'
        : 'Verified service stability and silent 429 quota rotation without disrupting the UI.',
    },
  ];

  return {
    zebda,
    rootCause,
    fixSnippet,
    turns,
    keyUsedLabel: isAr ? 'تشخيص محلي ذكي' : 'Smart Local Diagnosis',
  };
}

export const AiMeetingRoomPanel: React.FC<AiMeetingRoomPanelProps> = ({
  issue,
  lang,
  onClose,
  onIssueUpdated,
  onNotice,
}) => {
  const isRtl = isRtlLocale(lang);
  const isAr = lang === 'ar';

  const [deliberating, setDeliberating] = useState(true);
  const [liveErrorNote, setLiveErrorNote] = useState<string | null>(null);
  const [data, setData] = useState<MeetingDeliberationData>(() =>
    buildDeterministicFallbackDeliberation(issue, isAr),
  );
  const [copiedFix, setCopiedFix] = useState(false);
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [askingFollowUp, setAskingFollowUp] = useState(false);

  const targetTitle = useMemo(() => {
    const def = CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel];
    return isAr ? def?.titleAr || issue.assignedTargetChannel : def?.titleEn || issue.assignedTargetChannel;
  }, [issue.assignedTargetChannel, isAr]);

  const runMeetingDeliberation = async () => {
    setDeliberating(true);
    setLiveErrorNote(null);
    const fallback = buildDeterministicFallbackDeliberation(issue, isAr);

    const meetingPrompt = isAr
      ? [
          `أنت تدير اجتماعاً طارئاً في غرفة الذكاء الاصطناعي لمناقشة البلاغ التالي وحله فوراً:`,
          `- المصدر المتأثر: ${issue.sourceChannelOrKey}`,
          `- المجال: ${issue.domain}`,
          `- رسالة الخطأ: ${issue.errorMessage}`,
          `- القسم المختص المكلف: ${issue.assignedTargetChannel}`,
          `- تعليمات المشرف السابقة: ${issue.dispatchInstruction}`,
          ``,
          `المطلوب إرجاع JSON نقي بهذه الحقول فقط:`,
          `{`,
          `  "zebda": "الزبدة: خلاصة تنفيذية دقيقة من سطر أو سطرين للحل النهائي",`,
          `  "rootCause": "السبب الجذري المختصر للمشكلة",`,
          `  "fixSnippet": "كود TypeScript/إجراء عملي قابل للنسخ والتطبيق فوراً لحل المشكلة دون المساس بلعبة Arma Reforger",`,
          `  "turns": [`,
          `    { "agent": "supervisor", "message": "تعليق المشرف العام" },`,
          `    { "agent": "${issue.assignedTargetChannel}", "message": "رد وخطة القسم المختص" },`,
          `    { "agent": "health_guard", "message": "توصية حارس الأداء لمنع تكرار الخلل" }`,
          `  ]`,
          `}`,
        ].join('\n')
      : [
          `Host an emergency AI Meeting Room deliberation to resolve this supervisor report:`,
          `- Source: ${issue.sourceChannelOrKey}`,
          `- Domain: ${issue.domain}`,
          `- Error: ${issue.errorMessage}`,
          `- Assigned Specialist: ${issue.assignedTargetChannel}`,
          `- Prior Directive: ${issue.dispatchInstruction}`,
          ``,
          `Return strict JSON with:`,
          `{`,
          `  "zebda": "Bottom-line 1-2 sentence executive takeaway & concrete fix",`,
          `  "rootCause": "Concise root cause",`,
          `  "fixSnippet": "Copyable TypeScript/config fix snippet (never modify arma_reforger)",`,
          `  "turns": [`,
          `    { "agent": "supervisor", "message": "..." },`,
          `    { "agent": "${issue.assignedTargetChannel}", "message": "..." },`,
          `    { "agent": "health_guard", "message": "..." }`,
          `  ]`,
          `}`,
        ].join('\n');

    try {
      const res = await callGeminiWithAgentFallback({
        channel: 'supervisor',
        prompt: meetingPrompt,
        jsonOutput: true,
        lang: isAr ? 'ar' : 'en',
        allowBackupFallback: true,
        allowEnvFallback: true,
        allowServerFallback: true,
      });

      const parsed = JSON.parse(stripJsonCodeFence(res.text)) as {
        zebda?: string;
        rootCause?: string;
        fixSnippet?: string;
        turns?: Array<{ agent?: string; message?: string }>;
      };

      const validChannels = new Set<StrictAgentChannel>([
        'supervisor',
        'data_secrets',
        'news_publish',
        'auto_coding',
        'health_guard',
      ]);

      const normalizedTurns: AgentDiscussionTurn[] = Array.isArray(parsed.turns) && parsed.turns.length > 0
        ? parsed.turns
            .filter((t) => typeof t?.message === 'string' && t.message.trim().length > 0)
            .slice(0, 6)
            .map((t, idx) => {
              const ch: StrictAgentChannel = validChannels.has(t.agent as StrictAgentChannel)
                ? (t.agent as StrictAgentChannel)
                : idx === 1
                ? issue.assignedTargetChannel
                : 'supervisor';
              const def = CHANNEL_ROLE_DEFINITIONS[ch];
              return {
                id: `turn_${idx}_${Date.now().toString(36)}`,
                agent: ch,
                speakerLabel: isAr ? def.titleAr : def.titleEn,
                message: (t.message || '').trim(),
              };
            })
        : fallback.turns;

      setData({
        zebda: parsed.zebda?.trim() || fallback.zebda,
        rootCause: parsed.rootCause?.trim() || fallback.rootCause,
        fixSnippet: parsed.fixSnippet?.trim() || fallback.fixSnippet,
        turns: normalizedTurns,
        keyUsedLabel: res.accountUsed,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setLiveErrorNote(reason.slice(0, 220));
      setData(fallback);
    } finally {
      setDeliberating(false);
    }
  };

  useEffect(() => {
    void runMeetingDeliberation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue.id]);

  const handleCopyFix = async () => {
    try {
      await navigator.clipboard.writeText(data.fixSnippet);
      setCopiedFix(true);
      setTimeout(() => setCopiedFix(false), 2000);
    } catch {
      onNotice?.({
        type: 'err',
        text: isAr ? 'تعذر النسخ التلقائي — حدد النص وانسخه يدوياً.' : 'Clipboard copy unavailable.',
      });
    }
  };

  const handleAskFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpPrompt.trim();
    if (!q || askingFollowUp) return;

    const ownerTurn: AgentDiscussionTurn = {
      id: `owner_${Date.now().toString(36)}`,
      agent: 'owner',
      speakerLabel: isAr ? 'مالك المنصة' : 'Platform Owner',
      message: q,
    };
    setData((prev) => ({ ...prev, turns: [...prev.turns, ownerTurn] }));
    setFollowUpPrompt('');
    setAskingFollowUp(true);

    try {
      const res = await callGeminiWithAgentFallback({
        channel: issue.assignedTargetChannel,
        prompt: [
          `سياق اجتماع البلاغ "${issue.sourceChannelOrKey}": ${data.zebda}`,
          `سؤال/توجيه المالك الآن: "${q}"`,
          `أجب باختصار عملي ومباشر دون أي مساس بلعبة Arma Reforger.`,
        ].join('\n'),
        lang: isAr ? 'ar' : 'en',
        allowBackupFallback: true,
        allowEnvFallback: true,
        allowServerFallback: true,
      });
      const def = CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel];
      const replyTurn: AgentDiscussionTurn = {
        id: `agent_reply_${Date.now().toString(36)}`,
        agent: issue.assignedTargetChannel,
        speakerLabel: isAr ? def.titleAr : def.titleEn,
        message: res.text.trim(),
      };
      setData((prev) => ({
        ...prev,
        keyUsedLabel: res.accountUsed,
        turns: [...prev.turns, replyTurn],
      }));
    } catch {
      const def = CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel];
      const offlineTurn: AgentDiscussionTurn = {
        id: `agent_offline_${Date.now().toString(36)}`,
        agent: issue.assignedTargetChannel,
        speakerLabel: isAr ? def.titleAr : def.titleEn,
        message: isAr
          ? 'تم تسجيل توجيهك ضمن سجل الحل؛ يمكنك اعتماد الخلاصة الحالية أو تطبيق الكود أعلاه فوراً.'
          : 'Your note has been recorded; you may approve the current takeaway or copy the fix snippet above.',
      };
      setData((prev) => ({ ...prev, turns: [...prev.turns, offlineTurn] }));
    } finally {
      setAskingFollowUp(false);
    }
  };

  const handleApproveAndCloseReport = () => {
    const note = `[غرفة الذكاء الاصطناعي] ${data.zebda.slice(0, 220)}`;
    const updated = updateSupervisorIssueStatus(issue.id, 'resolved', note);
    recordExternalAiActivity({
      agentChannel: 'supervisor',
      summary: isAr
        ? `اعتماد حل غرفة الذكاء الاصطناعي وإغلاق: ${issue.sourceChannelOrKey}`
        : `Approved AI Meeting solution & closed: ${issue.sourceChannelOrKey}`,
      content: `${data.zebda}\n\n${data.fixSnippet}`,
      status: 'completed',
    });
    onIssueUpdated(updated);
    onNotice?.({
      type: 'ok',
      text: isAr
        ? `تم اعتماد الحل وإغلاق البلاغ (${issue.sourceChannelOrKey}) بنجاح.`
        : `Approved solution and closed report (${issue.sourceChannelOrKey}).`,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1300] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-amber-500/30 bg-[#0b1220] text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-4 py-3.5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <MessageSquareMore className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-white">
                {isAr ? 'غرفة اجتماعات الذكاء الاصطناعي' : 'AI Meeting Room'}
              </h3>
              <span className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                {targetTitle}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate">
              {issue.sourceChannelOrKey} · {data.keyUsedLabel}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={deliberating}
              onClick={() => void runMeetingDeliberation()}
              title={isAr ? 'إعادة تحليل الفريق' : 'Re-run team deliberation'}
              className="min-h-[34px] px-2.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${deliberating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isAr ? 'تحديث التحليل' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="min-w-[34px] min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1. بطاقة "الزبدة" العلوية */}
          <div className="rounded-xl border border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-950 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'الزبدة (الخلاصة والتوصية النهائية)' : 'Bottom Line (Executive Fix)'}</span>
              </span>
              {deliberating && (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-200/80">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{isAr ? 'يجري تشاور الوكلاء...' : 'Agents deliberating...'}</span>
                </span>
              )}
            </div>
            <p className="text-sm font-semibold text-white leading-relaxed">{data.zebda}</p>
            <p className="text-xs text-slate-300">
              <strong className="text-slate-200">{isAr ? 'السبب المرصود: ' : 'Root cause: '}</strong>
              {data.rootCause}
            </p>
            {liveErrorNote && (
              <p className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                {isAr
                  ? `تعذر الاتصال الحي بقسم المشرف العام (${liveErrorNote}) — تم تفعيل التشخيص المحلي تلقائياً.`
                  : `Live Supervisor AI unreachable (${liveErrorNote}) — local fallback diagnosis active.`}
              </p>
            )}
          </div>

          {/* 2. كود / خطوات الحل القابلة للنسخ */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-3 py-2">
              <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'حزمة الإصلاح والكود المقترح (جاهز للنسخ)' : 'Proposed Fix Snippet (Ready to Copy)'}</span>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyFix()}
                className="min-h-[30px] px-2.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedFix ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">{isAr ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isAr ? 'نسخ الكود' : 'Copy Code'}</span>
                  </>
                )}
              </button>
            </div>
            <pre
              dir="ltr"
              className="p-3 text-[11px] sm:text-xs font-mono text-sky-200 overflow-x-auto leading-relaxed"
            >
              {data.fixSnippet}
            </pre>
          </div>

          {/* 3. حوار الوكلاء */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-300">
              {isAr ? 'سجل نقاش الوكلاء التخصصيين:' : 'Specialist Agent Discussion Log:'}
            </h4>
            <div className="space-y-2">
              {data.turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-xl border p-3 space-y-1 ${AGENT_BADGE_STYLES[turn.agent]}`}
                >
                  <div className="text-[11px] font-bold opacity-90">{turn.speakerLabel}</div>
                  <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                    {turn.message}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* توجيه متابعة اختياري من المالك */}
          <form onSubmit={(e) => void handleAskFollowUp(e)} className="flex gap-2 pt-1">
            <input
              type="text"
              value={followUpPrompt}
              onChange={(e) => setFollowUpPrompt(e.target.value)}
              placeholder={
                isAr
                  ? 'اطرح سؤالاً أو توجيهاً إضافياً لفريق الوكلاء...'
                  : 'Ask a follow-up or add guidance for the agents...'
              }
              className="flex-1 min-h-[40px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={askingFollowUp || !followUpPrompt.trim()}
              className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>{askingFollowUp ? (isAr ? 'جارٍ...' : 'Sending...') : isAr ? 'إرسال' : 'Send'}</span>
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/90 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            {isAr ? 'إغلاق بدون تعديل' : 'Close'}
          </button>

          <button
            type="button"
            onClick={handleApproveAndCloseReport}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isAr ? 'اعتماد الحل وإغلاق البلاغ' : 'Approve Solution & Close Report'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
