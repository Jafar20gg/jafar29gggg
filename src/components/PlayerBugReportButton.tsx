import React, { useState } from 'react';
import { Bug, Check, Send, Sparkles, X } from 'lucide-react';
import { PlatformLocale } from '../types';
import { isRtlLocale } from '../i18n/platformI18n';
import { PlayerBugReport, submitPlayerBugReport } from '../services/playerBugReportService';

interface PlayerBugReportButtonProps {
  lang: PlatformLocale;
  route: string;
  gameId: string;
  mapId: string;
}

export const PlayerBugReportButton: React.FC<PlayerBugReportButtonProps> = ({
  lang,
  route,
  gameId,
  mapId,
}) => {
  const isRtl = isRtlLocale(lang);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState<PlayerBugReport | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || busy) return;
    setBusy(true);
    try {
      const report = await submitPlayerBugReport({
        route,
        gameId,
        mapId,
        message,
      });
      setSubmitted(report);
      setMessage('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setSubmitted(null);
        }}
        data-testid="player-bug-report-trigger"
        className="fixed bottom-20 md:bottom-4 start-3 z-[940] h-9 px-3 rounded-full bg-[#101826]/90 hover:bg-[#172336] border border-amber-400/35 text-amber-200 text-xs font-bold shadow-lg backdrop-blur-md inline-flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        <Bug className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="hidden sm:inline">
          {isRtl ? 'إبلاغ عن مشكلة' : 'Report Issue'}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[1120] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
          dir={isRtl ? 'rtl' : 'ltr'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0F1724] border border-amber-400/25 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                  <Bug className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    {isRtl ? 'إبلاغ عن مشكلة (تحليل ذكي فوري)' : 'Report Issue (AI Triage)'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isRtl
                      ? `الموقع الحالي: ${gameId} (${route})`
                      : `Current context: ${gameId} (${route})`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {submitted ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {isRtl
                        ? 'تم استلام بلاغك وتحليله بالذكاء الاصطناعي بنجاح!'
                        : 'Your report was logged and analyzed by AI!'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {submitted.aiTriage.summary}
                  </p>
                  <p className="text-[11px] text-amber-300">
                    {isRtl ? 'الإجراء المقترح:' : 'Suggested action:'} {submitted.aiTriage.suggestedFix}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-full min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  {isRtl ? 'إغلاق' : 'Close'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={4}
                  required
                  placeholder={
                    isRtl
                      ? 'اكتب المشكلة باختصار (مثال: زر الخريطة لا يفتح، أو إحداثيات السر غير دقيقة)...'
                      : 'Briefly describe the issue...'
                  }
                  className="w-full rounded-xl bg-slate-950 border border-white/15 p-3 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'يُرسل تلقائياً إلى المفتش الذكي للمالك' : 'Sent to Owner Smart Inspector'}</span>
                  </span>
                  <button
                    type="submit"
                    disabled={busy || !message.trim()}
                    className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {busy
                        ? isRtl
                          ? 'جارٍ التحليل...'
                          : 'Analyzing...'
                        : isRtl
                          ? 'إرسال التقرير'
                          : 'Send Report'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
