import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import type { PlatformLocale } from '../types';
import { isOwnerAdminEmail } from '../config/backendConfig';
import {
  AgentRoleId,
  approveMeetingRoomSolution,
  deleteMeetingRoomSession,
  fetchOwnerMeetingRoomsFromCloud,
  loadMeetingRoomHistory,
  MEETING_AGENT_ROLES,
  MEETING_ROOMS_UPDATED_EVENT,
  MeetingMessage,
  MeetingRoomResult,
  runAiAgentMeetingRoom,
} from '../services/aiMeetingRoom';
import { loadSupervisorIssues, SupervisorIssueReport } from '../services/supervisorAgent';
import { escalateIncidentToMeetingRoom } from '../services/supervisorMeetingBridge';

export interface AiMeetingRoomPanelProps {
  lang: PlatformLocale;
  user: User | null;
  pendingEscalation?: { issue: SupervisorIssueReport; seq: number } | null;
  onEscalationBusyChange?: (busy: boolean, issueId: string | null) => void;
  onIssuesUpdated?: (issues: SupervisorIssueReport[]) => void;
  onFeedback?: (type: 'ok' | 'err', text: string) => void;
}

export const AiMeetingRoomPanel: React.FC<AiMeetingRoomPanelProps> = ({
  lang,
  user,
  pendingEscalation,
  onEscalationBusyChange,
  onIssuesUpdated,
  onFeedback,
}) => {
  const isAr = lang === 'ar';
  const isOwner = Boolean(user && isOwnerAdminEmail(user.email));
  const meetingSectionRef = useRef<HTMLDivElement | null>(null);

  const [meetingRooms, setMeetingRooms] = useState<MeetingRoomResult[]>(() =>
    loadMeetingRoomHistory(),
  );
  const [activeMeetingId, setActiveMeetingId] = useState<string | null>(() => {
    const initial = loadMeetingRoomHistory();
    return initial[0]?.id || null;
  });
  const [meetingMode, setMeetingMode] = useState<'problem' | 'idea'>('problem');
  const [meetingTopic, setMeetingTopic] = useState('');
  const [meetingCodeContext, setMeetingCodeContext] = useState('');
  const [showCodeContextInput, setShowCodeContextInput] = useState(false);
  const [meetingParticipants, setMeetingParticipants] = useState<AgentRoleId[]>([
    'supervisor',
    'auto_coding',
    'health_guard',
  ]);
  const [meetingBusy, setMeetingBusy] = useState(false);
  const [meetingStageText, setMeetingStageText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState<MeetingMessage[]>([]);
  const [showMeetingTranscript, setShowMeetingTranscript] = useState(false);
  const [copiedMeetingTarget, setCopiedMeetingTarget] = useState<'plan' | 'code' | null>(null);

  useEffect(() => {
    if (!isOwner || !user) return;
    let cancelled = false;
    void fetchOwnerMeetingRoomsFromCloud(user)
      .then((rooms) => {
        if (!cancelled) {
          setMeetingRooms(rooms);
          setActiveMeetingId((prev) => prev || rooms[0]?.id || null);
        }
      })
      .catch(() => {
        // Keep local meeting history available offline
      });
    return () => {
      cancelled = true;
    };
  }, [isOwner, user]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onMeetingsUpdate = () => setMeetingRooms(loadMeetingRoomHistory());
    window.addEventListener(MEETING_ROOMS_UPDATED_EVENT, onMeetingsUpdate);
    return () => {
      window.removeEventListener(MEETING_ROOMS_UPDATED_EVENT, onMeetingsUpdate);
    };
  }, []);

  // Trigger escalation cleanly when Supervisor dispatches an incident
  const lastSeqRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingEscalation || pendingEscalation.seq === lastSeqRef.current) return;
    lastSeqRef.current = pendingEscalation.seq;
    const { issue } = pendingEscalation;

    let cancelled = false;
    const runEscalation = async () => {
      onEscalationBusyChange?.(true, issue.id);
      setMeetingBusy(true);
      setLiveTranscript([]);
      setMeetingStageText(
        isAr
          ? `تصعيد البلاغ (${issue.sourceChannelOrKey}) لغرفة الاجتماعات...`
          : `Escalating incident (${issue.sourceChannelOrKey}) to AI Meeting Room...`,
      );
      setShowMeetingTranscript(false);
      meetingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      try {
        const session = await escalateIncidentToMeetingRoom({
          issue,
          user,
          onProgress: (stageText, soFar) => {
            if (cancelled) return;
            setMeetingStageText(stageText);
            setLiveTranscript(soFar);
          },
        });
        if (cancelled) return;
        setMeetingRooms(loadMeetingRoomHistory());
        setActiveMeetingId(session.id);
        onFeedback?.(
          'ok',
          isAr
            ? `اكتملت مناقشة البلاغ في غرفة الذكاء الاصطناعي (${session.bottomLine.summary.slice(0, 80)}).`
            : `Incident analyzed in AI Meeting Room (${session.bottomLine.summary.slice(0, 80)}).`,
        );
      } catch (err) {
        if (!cancelled) {
          onFeedback?.(
            'err',
            err instanceof Error ? err.message : 'Could not escalate incident to Meeting Room.',
          );
        }
      } finally {
        if (!cancelled) {
          onEscalationBusyChange?.(false, null);
          setMeetingBusy(false);
          setMeetingStageText('');
        }
      }
    };

    void runEscalation();
    return () => {
      cancelled = true;
    };
  }, [pendingEscalation, isAr, user, onEscalationBusyChange, onFeedback]);

  const activeMeeting = useMemo(
    () => meetingRooms.find((m) => m.id === activeMeetingId) || meetingRooms[0] || null,
    [meetingRooms, activeMeetingId],
  );

  const toggleMeetingParticipant = (roleId: AgentRoleId) => {
    if (roleId === 'supervisor') return;
    setMeetingParticipants((prev) => {
      if (prev.includes(roleId)) {
        const filtered = prev.filter((p) => p !== roleId);
        return filtered.length >= 2 ? filtered : prev;
      }
      if (prev.length >= 4) return prev;
      return [...prev, roleId];
    });
  };

  const handleStartMeetingRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingTopic.trim()) return;
    setMeetingBusy(true);
    setLiveTranscript([]);
    setMeetingStageText(isAr ? 'تجهيز الغرفة...' : 'Preparing room...');
    setShowMeetingTranscript(false);
    try {
      const session = await runAiAgentMeetingRoom({
        topic: meetingTopic.trim(),
        mode: meetingMode,
        codeContext: meetingCodeContext,
        participants: meetingParticipants,
        user,
        onProgress: (stageText, soFar) => {
          setMeetingStageText(stageText);
          setLiveTranscript(soFar);
        },
      });
      setMeetingRooms(loadMeetingRoomHistory());
      setActiveMeetingId(session.id);
      setMeetingTopic('');
      setMeetingCodeContext('');
      onFeedback?.(
        'ok',
        isAr
          ? `انتهت جلسة الاجتماع واستُخرجت الزبدة بنجاح (${session.transcript.length} مداخلات).`
          : `Meeting concluded with Bottom Line verdict (${session.transcript.length} turns).`,
      );
    } catch (err) {
      onFeedback?.(
        'err',
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر إتمام جلسة غرفة الاجتماعات.'
          : 'AI Meeting Room failed.',
      );
    } finally {
      setMeetingBusy(false);
      setMeetingStageText('');
    }
  };

  const handleApproveMeeting = async (meetingId: string) => {
    setMeetingBusy(true);
    try {
      const res = await approveMeetingRoomSolution({ meetingId, user });
      setMeetingRooms(res.history);
      onIssuesUpdated?.(loadSupervisorIssues());
      onFeedback?.(
        'ok',
        isAr
          ? res.closedIncident
            ? 'تم اعتماد الحل، حفظ الكود والخطة، وإغلاق البلاغ المرتبط بنجاح ✓'
            : 'تم اعتماد القرار وحفظه في الأرشيف السحابي والمحلي ✓'
          : res.closedIncident
          ? 'Solution approved, archived, and linked incident closed ✓'
          : 'Decision approved and archived ✓',
      );
    } catch (err) {
      onFeedback?.(
        'err',
        err instanceof Error ? err.message : 'Could not approve meeting solution.',
      );
    } finally {
      setMeetingBusy(false);
    }
  };

  const handleCopyMeetingText = async (text: string, target: 'plan' | 'code') => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedMeetingTarget(target);
        setTimeout(
          () => setCopiedMeetingTarget((prev) => (prev === target ? null : prev)),
          2000,
        );
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    setMeetingBusy(true);
    try {
      const next = await deleteMeetingRoomSession(meetingId, user);
      setMeetingRooms(next);
      if (activeMeetingId === meetingId) {
        setActiveMeetingId(next[0]?.id || null);
      }
    } catch (err) {
      onFeedback?.(
        'err',
        err instanceof Error ? err.message : 'Failed to delete meeting archive.',
      );
    } finally {
      setMeetingBusy(false);
    }
  };

  return (
    <div
      ref={meetingSectionRef}
      className="space-y-4 border-b border-slate-800 pb-5"
      data-testid="ai-meeting-room-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400 shrink-0" />
            <h4 className="text-sm font-semibold text-white">
              {isAr
                ? 'غرفة اجتماعات الذكاء الاصطناعي (نقاش الوكلاء + الزبدة)'
                : 'AI Agent Meeting Room (Bounded Debate + Bottom Line)'}
            </h4>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {isAr
              ? 'حوار مركّز من جولتين بين المشرف والوكلاء ينتهي بخلاصة عملية وكود جاهز للنسخ مع مزامنة خاصة للمالك.'
              : 'Focused 2-round multi-agent review producing an actionable Bottom Line, copyable patch, and private owner archive.'}
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-400">
          {isAr ? `السجل: ${meetingRooms.length}` : `Archive: ${meetingRooms.length}`}
          {' · '}
          {isOwner && user?.emailVerified
            ? isAr
              ? 'مزامنة سحابية خاصة'
              : 'Private Cloud Sync'
            : isAr
            ? 'حفظ محلي'
            : 'Local Archive'}
        </span>
      </div>

      {/* Meeting Composer */}
      <form
        onSubmit={(e) => void handleStartMeetingRoom(e)}
        className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setMeetingMode('problem')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold cursor-pointer ${
                meetingMode === 'problem'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {isAr ? 'مشكلة تقنية' : 'Problem'}
            </button>
            <button
              type="button"
              onClick={() => setMeetingMode('idea')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold cursor-pointer ${
                meetingMode === 'idea'
                  ? 'bg-sky-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {isAr ? 'فكرة جديدة' : 'New Idea'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            {(
              [
                'supervisor',
                'auto_coding',
                'health_guard',
                'data_secrets',
                'news_publish',
              ] as AgentRoleId[]
            ).map((roleId) => {
              const checked = meetingParticipants.includes(roleId);
              return (
                <label
                  key={roleId}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] ${
                    roleId === 'supervisor'
                      ? 'border-amber-500/40 text-amber-200 bg-amber-950/20'
                      : checked
                      ? 'border-slate-600 text-white bg-slate-800 cursor-pointer'
                      : 'border-slate-800 text-slate-400 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={roleId === 'supervisor'}
                    onChange={() => toggleMeetingParticipant(roleId)}
                    className="accent-amber-400"
                  />
                  <span>
                    {isAr
                      ? MEETING_AGENT_ROLES[roleId].titleAr.split('(')[0].trim()
                      : MEETING_AGENT_ROLES[roleId].titleEn}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={meetingTopic}
            onChange={(e) => setMeetingTopic(e.target.value)}
            placeholder={
              meetingMode === 'problem'
                ? isAr
                  ? 'اكتب المشكلة (مثال: تعثر تسجيل الدخول أو خطأ خريطة معينة)...'
                  : 'Describe technical issue to debate...'
                : isAr
                ? 'اكتب الفكرة (مثال: ميزة فلتر ذكي للكنوز في GTA 6)...'
                : 'Describe new feature idea to evaluate...'
            }
            className="flex-1 min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => setShowCodeContextInput((v) => !v)}
            className="min-h-[42px] px-3 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showCodeContextInput
              ? isAr
                ? 'إخفاء سياق الكود'
                : 'Hide Context'
              : isAr
              ? '+ سياق كود / خطأ'
              : '+ Code Context'}
          </button>
          <button
            type="submit"
            disabled={meetingBusy || meetingTopic.trim().length < 2}
            data-testid="start-meeting-room-btn"
            className="min-h-[42px] px-4 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-55 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {meetingBusy ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Users className="w-3.5 h-3.5" />
            )}
            <span>
              {meetingBusy
                ? isAr
                  ? 'الاجتماع جارٍ...'
                  : 'Debating...'
                : isAr
                ? 'ابدأ الاجتماع'
                : 'Start Meeting'}
            </span>
          </button>
        </div>

        {showCodeContextInput && (
          <textarea
            rows={3}
            dir="ltr"
            value={meetingCodeContext}
            onChange={(e) => setMeetingCodeContext(e.target.value)}
            placeholder={
              isAr
                ? 'الصق رسالة الخطأ أو مقتطف الكود الاختياري هنا...'
                : 'Optional error log or code snippet...'
            }
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-200"
          />
        )}

        {meetingBusy && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200 space-y-1.5">
            <div className="flex items-center gap-2 font-medium">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{meetingStageText}</span>
            </div>
            {liveTranscript.length > 0 && (
              <div className="text-[11px] text-slate-300 space-y-1 pt-1 border-t border-white/10">
                {liveTranscript.map((m) => (
                  <div key={m.id}>
                    <span className="font-semibold text-amber-300">{m.roleTitle}: </span>
                    <span>{m.content.slice(0, 180)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </form>

      {/* Active Meeting: Prominent "الزبدة" Verdict Card + Collapsible Transcript */}
      {activeMeeting ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-1.5">
                <span
                  className={
                    activeMeeting.status === 'approved'
                      ? 'text-emerald-400 font-semibold'
                      : 'text-amber-300 font-semibold'
                  }
                >
                  {activeMeeting.status === 'approved'
                    ? isAr
                      ? 'حل معتمد ✓'
                      : 'Approved ✓'
                    : isAr
                    ? 'بانتظار الاعتماد'
                    : 'Open'}
                </span>
                <span>·</span>
                <span>
                  {activeMeeting.mode === 'problem'
                    ? isAr
                      ? 'مشكلة'
                      : 'Problem'
                    : isAr
                    ? 'فكرة'
                    : 'Idea'}
                </span>
                <span>·</span>
                <span>
                  {new Date(activeMeeting.createdAtMs).toLocaleString(
                    isAr ? 'ar-EG' : 'en-US',
                  )}
                </span>
              </div>
              <h5 className="text-sm font-bold text-white break-words">
                {activeMeeting.topic}
              </h5>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void handleCopyMeetingText(
                    `${activeMeeting.bottomLine.summary}\n\n${activeMeeting.bottomLine.rootCauseOrOpportunity}\n\n${activeMeeting.bottomLine.actionPlan.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}`,
                    'plan',
                  )
                }
                className="min-h-[34px] px-2.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedMeetingTarget === 'plan' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedMeetingTarget === 'plan'
                    ? isAr
                      ? 'تم النسخ'
                      : 'Copied'
                    : isAr
                    ? 'نسخ الخطة'
                    : 'Copy Plan'}
                </span>
              </button>
              {activeMeeting.status !== 'approved' && (
                <button
                  type="button"
                  disabled={meetingBusy}
                  onClick={() => void handleApproveMeeting(activeMeeting.id)}
                  data-testid="approve-meeting-solution-btn"
                  className="min-h-[34px] px-3 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-55"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {activeMeeting.linkedIncidentId
                      ? isAr
                        ? 'اعتماد الحل وإغلاق البلاغ'
                        : 'Approve & Close Incident'
                      : isAr
                      ? 'اعتماد وحفظ القرار'
                      : 'Approve & Archive'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Bottom Line Verdict ("الزبدة") */}
          <div className="rounded-lg border border-amber-500/30 bg-slate-950/90 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-300">
                {isAr
                  ? 'الزبدة والقرار التنفيذي'
                  : 'The Bottom Line & Execution Verdict'}
              </span>
              {activeMeeting.linkedIncidentId && (
                <span className="text-[11px] font-mono text-slate-400">
                  {isAr
                    ? `مرتبط بالبلاغ: ${activeMeeting.linkedIncidentId}`
                    : `Incident: ${activeMeeting.linkedIncidentId}`}
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm text-white leading-relaxed">
              {activeMeeting.bottomLine.summary}
            </p>

            <div className="text-xs text-slate-300 border-t border-slate-800/80 pt-2">
              <span className="font-semibold text-slate-200">
                {isAr ? 'السبب الجذري / التقييم: ' : 'Root Cause / Opportunity: '}
              </span>
              <span>{activeMeeting.bottomLine.rootCauseOrOpportunity}</span>
            </div>

            <ol className="space-y-1 text-xs text-slate-200 border-t border-slate-800/80 pt-2">
              {activeMeeting.bottomLine.actionPlan.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-mono tabular-nums text-amber-400 font-bold shrink-0">
                    {idx + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            {activeMeeting.bottomLine.recommendedCodeOrPatch && (
              <div className="border-t border-slate-800/80 pt-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-sky-300">
                    {isAr
                      ? 'الكود / الباتش المقترح للنسخ'
                      : 'Recommended Code / Patch'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyMeetingText(
                        activeMeeting.bottomLine.recommendedCodeOrPatch!,
                        'code',
                      )
                    }
                    className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedMeetingTarget === 'code' ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>
                      {copiedMeetingTarget === 'code'
                        ? isAr
                          ? 'نُسخ الكود'
                          : 'Copied'
                        : isAr
                        ? 'نسخ الكود'
                        : 'Copy Code'}
                    </span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="max-h-48 overflow-auto rounded-lg bg-[#05080f] border border-slate-800 p-2.5 text-[11px] font-mono text-emerald-200 whitespace-pre-wrap"
                >
                  {activeMeeting.bottomLine.recommendedCodeOrPatch}
                </pre>
              </div>
            )}
          </div>

          {/* Collapsible Agent Transcript */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowMeetingTranscript((v) => !v)}
              className="text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showMeetingTranscript ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                {isAr
                  ? `تفاصيل نقاش الوكلاء (${activeMeeting.transcript.length} مداخلات)`
                  : `Agent Discussion Transcript (${activeMeeting.transcript.length} turns)`}
              </span>
            </button>

            {showMeetingTranscript && (
              <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-950/70">
                {activeMeeting.transcript.map((msg) => (
                  <div key={msg.id} className="p-3 space-y-1 text-xs">
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                      <span className="font-sans font-bold text-amber-300">
                        {msg.roleTitle}
                      </span>
                      <span>·</span>
                      <span>
                        {new Date(msg.timestamp).toLocaleTimeString(
                          isAr ? 'ar-EG' : 'en-US',
                        )}
                      </span>
                    </div>
                    <p className="text-slate-200 leading-relaxed whitespace-pre-line">
                      {msg.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Past Saved Sessions Switcher */}
          {meetingRooms.length > 1 && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="text-[11px] font-semibold text-slate-400">
                {isAr ? 'أرشيف الجلسات السابقة' : 'Saved Meeting Archive'}
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {meetingRooms.map((rm) => {
                  const selected = rm.id === activeMeeting.id;
                  return (
                    <div
                      key={rm.id}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs border ${
                        selected
                          ? 'border-amber-500/40 bg-amber-950/20 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveMeetingId(rm.id)}
                        className="flex-1 min-w-0 text-start truncate cursor-pointer"
                      >
                        <span
                          className={
                            rm.status === 'approved'
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                          }
                        >
                          {rm.status === 'approved' ? '✓ ' : '• '}
                        </span>
                        <span>{rm.topic}</span>
                      </button>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {new Date(rm.createdAtMs).toLocaleDateString(
                          isAr ? 'ar-EG' : 'en-US',
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMeeting(rm.id)}
                        aria-label={isAr ? 'حذف الجلسة' : 'Delete session'}
                        className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 text-center text-xs text-slate-400">
          {isAr
            ? 'لم تبدأ أي جلسة اجتماع بعد. اكتب مشكلة أو فكرة أعلاه أو اضغط «مناقشة في غرفة الذكاء الاصطناعي» على أي بلاغ.'
            : 'No meeting sessions yet. Enter a topic above or click "AI Meeting Room" on any Supervisor incident.'}
        </div>
      )}
    </div>
  );
};
