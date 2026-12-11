import React, { useEffect, useState } from 'react';
import {
  AgentRoleId,
  MeetingRoomResult,
  runAiAgentMeetingRoom,
} from '../services/aiMeetingRoom';

export interface MeetingSeedInput {
  id?: string;
  topic: string;
  mode: 'problem' | 'idea';
  codeContext?: string;
  affectedFilePath?: string;
  participants?: AgentRoleId[];
}

interface AgentMeetingRoomPanelProps {
  seedInput?: MeetingSeedInput | null;
  onApproveAndClose?: (result: MeetingRoomResult, seedId?: string) => void;
}

const ALL_AGENTS: Array<{ id: AgentRoleId; label: string }> = [
  { id: 'supervisor', label: 'المشرف العام' },
  { id: 'auto_coding', label: 'البرمجة' },
  { id: 'health_guard', label: 'المراقبة' },
  { id: 'data_secrets', label: 'الخرائط والأسرار' },
  { id: 'news_publish', label: 'الأخبار' },
];

export const AgentMeetingRoomPanel: React.FC<AgentMeetingRoomPanelProps> = ({
  seedInput,
  onApproveAndClose,
}) => {
  const [mode, setMode] = useState<'problem' | 'idea'>('problem');
  const [topic, setTopic] = useState('');
  const [codeContext, setCodeContext] = useState('');
  const [ownerGuidance, setOwnerGuidance] = useState('');
  const [selectedAgents, setSelectedAgents] = useState<AgentRoleId[]>([
    'supervisor',
    'auto_coding',
    'health_guard',
  ]);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [session, setSession] = useState<MeetingRoomResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<'plan' | 'code' | null>(null);

  const executeSession = async (params: {
    targetTopic: string;
    targetMode: 'problem' | 'idea';
    targetCode: string;
    targetAgents: AgentRoleId[];
    targetGuidance?: string;
    affectedFilePath?: string;
  }) => {
    const cleanTopic = params.targetTopic.trim();
    if (!cleanTopic) {
      setErrorMsg('اكتب المشكلة أو الفكرة أولاً لبدء الجلسة.');
      return;
    }

    setIsRunning(true);
    setErrorMsg('');

    try {
      const res = await runAiAgentMeetingRoom({
        topic: cleanTopic,
        mode: params.targetMode,
        codeContext: params.targetCode,
        participants: params.targetAgents,
        ownerGuidance: params.targetGuidance,
        affectedFilePath: params.affectedFilePath,
      });
      setSession(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر إكمال جلسة النقاش بين الوكلاء.',
      );
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    if (!seedInput) return;
    const nextMode = seedInput.mode;
    const nextTopic = seedInput.topic;
    const nextCode = seedInput.codeContext || '';
    const nextAgents: AgentRoleId[] = seedInput.participants?.length
      ? seedInput.participants
      : ['supervisor', 'auto_coding', 'health_guard'];

    setMode(nextMode);
    setTopic(nextTopic);
    setCodeContext(nextCode);
    setSelectedAgents(nextAgents);

    void executeSession({
      targetTopic: nextTopic,
      targetMode: nextMode,
      targetCode: nextCode,
      targetAgents: nextAgents,
      affectedFilePath: seedInput.affectedFilePath,
    });
  }, [seedInput]);

  const toggleAgent = (agentId: AgentRoleId) => {
    setSelectedAgents((prev) => {
      if (prev.includes(agentId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((a) => a !== agentId);
      }
      return [...prev, agentId];
    });
  };

  const handleCopy = async (text: string, type: 'plan' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(type);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSession({
      targetTopic: topic,
      targetMode: mode,
      targetCode: codeContext,
      targetAgents: selectedAgents,
      targetGuidance: ownerGuidance,
      affectedFilePath: seedInput?.affectedFilePath,
    });
  };

  return (
    <div dir="rtl" className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-100">
      <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-amber-400">غرفة اجتماعات الذكاء الاصطناعي</h3>
            <p className="text-xs text-slate-400">
              يتناقش الوكلاء حول المشكلة أو الفكرة ويعطونك «الزبدة» والحل العملي مباشرة.
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setMode('problem')}
              className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'problem'
                  ? 'bg-rose-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-950 text-slate-300'
              }`}
            >
              مشكلة / عطل
            </button>
            <button
              type="button"
              onClick={() => setMode('idea')}
              className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'idea'
                  ? 'bg-sky-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-950 text-slate-300'
              }`}
            >
              فكرة / ميزة
            </button>
          </div>
        </div>

        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={
            mode === 'problem'
              ? 'اكتب المشكلة أو العطل المراد مناقشته...'
              : 'اكتب الفكرة أو الميزة الجديدة المراد دراستها...'
          }
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
        />

        <textarea
          rows={2}
          value={codeContext}
          onChange={(e) => setCodeContext(e.target.value)}
          placeholder="مقتطف كود أو سياق إضافي (اختياري)..."
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          dir="ltr"
        />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">المشاركون:</span>
          {ALL_AGENTS.map((ag) => {
            const active = selectedAgents.includes(ag.id);
            return (
              <button
                key={ag.id}
                type="button"
                onClick={() => toggleAgent(ag.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'border border-amber-500/70 bg-amber-500/20 font-semibold text-amber-300'
                    : 'border border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {ag.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="submit"
            disabled={isRunning}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isRunning ? 'الوكلاء يتناقشون الآن...' : 'بدء جلسة النقاش واستخراج الزبدة'}
          </button>

          {errorMsg && <span className="text-xs text-rose-400">{errorMsg}</span>}
        </div>
      </form>

      {session && (
        <div className="space-y-4">
          <section className="space-y-3 rounded-2xl border border-emerald-700/60 bg-emerald-950/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h4 className="text-sm font-extrabold text-emerald-300">الزبدة والقرار النهائي</h4>
                <p className="text-[11px] text-slate-400">{session.keyUsedLabel}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(session.bottomLine.actionPlan.join('\n• '), 'plan')
                  }
                  className="rounded-lg border border-emerald-700/60 bg-slate-900 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'plan' ? 'تم نسخ الخطة' : 'نسخ خطة التنفيذ'}
                </button>

                {session.bottomLine.recommendedCodeOrPatch && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(session.bottomLine.recommendedCodeOrPatch!, 'code')
                    }
                    className="rounded-lg border border-sky-700/60 bg-slate-900 px-2.5 py-1 text-[11px] text-sky-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'code' ? 'تم نسخ الكود' : 'نسخ الكود المقترح'}
                  </button>
                )}

                {onApproveAndClose && (
                  <button
                    type="button"
                    onClick={() => onApproveAndClose(session, seedInput?.id)}
                    className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer whitespace-nowrap"
                  >
                    اعتماد الحل وإغلاق
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs font-semibold leading-relaxed text-slate-100">
              {session.bottomLine.summary}
            </p>

            <div className="rounded-xl border border-slate-800/80 bg-slate-950/80 p-3 text-xs">
              <span className="font-semibold text-amber-300">الأساس / السبب: </span>
              <span className="text-slate-300">{session.bottomLine.rootCauseOrOpportunity}</span>
            </div>

            {session.bottomLine.actionPlan.length > 0 && (
              <ul className="list-inside list-disc space-y-1 text-xs text-slate-200">
                {session.bottomLine.actionPlan.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            )}

            {session.bottomLine.recommendedCodeOrPatch && (
              <pre
                dir="ltr"
                className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-sky-200"
              >
                <code>{session.bottomLine.recommendedCodeOrPatch}</code>
              </pre>
            )}
          </section>

          <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
            <h4 className="text-xs font-bold text-slate-300">سجل نقاش الوكلاء</h4>
            <div className="space-y-2">
              {session.transcript.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs"
                >
                  <div className="mb-1 flex items-center justify-between text-slate-400">
                    <span className="font-bold text-amber-300">{msg.roleTitle}</span>
                    <span className="font-mono text-[10px]" dir="ltr">
                      {msg.agent}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-slate-300">
                    {msg.content}
                  </p>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!ownerGuidance.trim() || isRunning) return;
                const g = ownerGuidance.trim();
                setOwnerGuidance('');
                void executeSession({
                  targetTopic: session.topic,
                  targetMode: session.mode,
                  targetCode: codeContext,
                  targetAgents: selectedAgents,
                  targetGuidance: g,
                  affectedFilePath: seedInput?.affectedFilePath,
                });
              }}
              className="flex gap-2 pt-2"
            >
              <input
                type="text"
                value={ownerGuidance}
                onChange={(e) => setOwnerGuidance(e.target.value)}
                placeholder="أضف توجيهاً مباشراً للوكلاء أثناء الجلسة..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={isRunning || !ownerGuidance.trim()}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                توجيه الوكلاء
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};
