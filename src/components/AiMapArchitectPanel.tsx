import React, { useState } from 'react';
import { Check, Cpu, Download, Globe, Layers, MapPin, Play, Sparkles, XCircle } from 'lucide-react';
import { GameDefinition, MapSourceType, PlatformLocale } from '../types';
import {
  AiMapArchitectReport,
  AiMapCandidateResult,
  runAiMapArchitectPipeline,
} from '../services/aiMapArchitectService';

interface AiMapArchitectPanelProps {
  lang: PlatformLocale;
  games: GameDefinition[];
  geminiApiKey: string;
  defaultGameId?: string;
  onApplyVerifiedMap: (payload: {
    gameId: string;
    sourceType: MapSourceType;
    sourceUrl: string;
    coordWidth?: number;
    coordHeight?: number;
  }) => void;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

export const AiMapArchitectPanel: React.FC<AiMapArchitectPanelProps> = ({
  lang,
  games,
  geminiApiKey,
  defaultGameId,
  onApplyVerifiedMap,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const eligibleGames = games.filter((g) => g.id !== 'arma_reforger');
  const [selectedGameId, setSelectedGameId] = useState<string>(
    defaultGameId && defaultGameId !== 'arma_reforger'
      ? defaultGameId
      : eligibleGames[0]?.id || 'rdr2',
  );
  const [customUrlsText, setCustomUrlsText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [report, setReport] = useState<AiMapArchitectReport | null>(null);

  const activeGame =
    eligibleGames.find((g) => g.id === selectedGameId) || eligibleGames[0];

  const handleRunPipeline = async () => {
    if (busy || !activeGame) return;
    setBusy(true);
    setProgressMsg(isAr ? 'جاري تشغيل مهندس الخرائط الذكي...' : 'Starting AI Map Architect...');
    try {
      const res = await runAiMapArchitectPipeline({
        gameId: activeGame.id,
        gameName: activeGame.name,
        customUrlsText,
        geminiApiKey,
        onStageProgress: setProgressMsg,
      });
      setReport(res);
      onNotice?.({
        type: 'ok',
        text: isAr
          ? `اكتمل فحص ${activeGame.shortName}: ${res.verifiedCandidates.length} مصدر صالح، ${res.markers.length} معلم معاير.`
          : `Completed ${activeGame.shortName}: ${res.verifiedCandidates.length} verified sources, ${res.markers.length} markers.`,
      });
    } catch (err) {
      onNotice?.({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI Map Architect failed',
      });
    } finally {
      setBusy(false);
      setProgressMsg('');
    }
  };

  const handleDownloadGeoJson = () => {
    if (!report) return;
    const blob = new Blob([report.geoJsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.gameId}_ai_architect_markers.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUseCandidate = (cand: AiMapCandidateResult) => {
    if (!report) return;
    onApplyVerifiedMap({
      gameId: report.gameId,
      sourceType: cand.sourceType,
      sourceUrl: cand.verification.normalizedUrl || cand.rawUrl,
      coordWidth: cand.verification.dimensions?.width
        ? Math.max(2000, cand.verification.dimensions.width)
        : undefined,
      coordHeight: cand.verification.dimensions?.height
        ? Math.max(2000, cand.verification.dimensions.height)
        : undefined,
    });
  };

  return (
    <div className="rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/10 via-slate-900/90 to-indigo-500/10 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-cyan-300">
          <Cpu className="w-4 h-4 shrink-0" />
          <h3 className="text-xs sm:text-sm font-extrabold text-white">
            {isAr
              ? 'مهندس ومستورد الخرائط العميق بالذكاء الاصطناعي (4 مراحل)'
              : 'AI Map Architect & Deep Importer (4-Stage Pipeline)'}
          </h3>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-400/30 text-[10px] font-bold text-cyan-200">
          {isAr ? 'بحث ويب + فحص حي + GeoJSON' : 'Web Search + Live Probe + GeoJSON'}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-300">
            {isAr ? 'اللعبة المستهدفة' : 'Target Game'}
          </label>
          <select
            value={selectedGameId}
            onChange={(e) => setSelectedGameId(e.target.value)}
            className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-white text-xs"
          >
            {eligibleGames.map((g) => (
              <option key={g.id} value={g.id}>
                {isAr ? g.nameAr : g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="text-[11px] font-bold text-slate-300">
            {isAr
              ? 'روابط خرائط إضافية للفحص التلقائي (اختياري — اتركه فارغاً ليبحث الذكاء الاصطناعي بنفسه)'
              : 'Optional Map URLs to Probe (leave blank for AI web discovery)'}
          </label>
          <textarea
            rows={2}
            dir="ltr"
            value={customUrlsText}
            onChange={(e) => setCustomUrlsText(e.target.value)}
            placeholder="https://example.com/map.jpg&#10;https://tiles.example.com/{z}/{x}/{y}.png"
            className="w-full rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white font-mono"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-slate-400">
          {progressMsg ||
            (isAr
              ? 'يبحث عن المصادر المسموح بها، يفحص الصور ومربعات XYZ حياً، ويعاير إحداثيات المعالم.'
              : 'Discovers permitted sources, probes images/XYZ tiles live, and normalizes marker coordinates.')}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRunPipeline()}
          className="min-h-[40px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          <span>
            {busy
              ? isAr
                ? 'جاري التنفيذ...'
                : 'Running Pipeline...'
              : isAr
                ? 'تشغيل نظام استيراد الخرائط الذكي'
                : 'Run AI Map Pipeline'}
          </span>
        </button>
      </div>

      {report && (
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {report.stages.map((st, idx) => (
              <div
                key={st.id}
                className={`rounded-xl border p-2.5 text-[11px] space-y-1 ${
                  st.status === 'ok'
                    ? 'border-emerald-400/25 bg-emerald-500/5 text-emerald-100'
                    : 'border-amber-400/25 bg-amber-500/5 text-amber-100'
                }`}
              >
                <div className="font-bold flex items-center gap-1">
                  <span>{idx + 1}.</span>
                  <span>{isAr ? st.labelAr : st.labelEn}</span>
                </div>
                <div className="text-[10px] opacity-85">{isAr ? st.detailAr : st.detailEn}</div>
              </div>
            ))}
          </div>

          {report.verifiedCandidates.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `مصادر الخرائط المفحوصة والصالحة (${report.verifiedCandidates.length})`
                    : `Verified Working Map Sources (${report.verifiedCandidates.length})`}
                </span>
              </div>
              <div className="space-y-1.5">
                {report.verifiedCandidates.map((cand) => (
                  <div
                    key={cand.rawUrl}
                    className="rounded-xl bg-slate-950/80 border border-emerald-400/25 p-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-[11px] font-mono text-white truncate" dir="ltr">
                        {cand.rawUrl}
                      </div>
                      <div className="text-[10px] text-emerald-300">
                        {cand.sourceType} — {isAr ? cand.verification.reasonAr : cand.verification.reasonEn}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUseCandidate(cand)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] cursor-pointer shrink-0"
                    >
                      {isAr ? 'تطبيق في محرر الخرائط' : 'Apply to Map Editor'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.rejectedCandidates.length > 0 && (
            <div className="rounded-xl bg-rose-500/5 border border-rose-400/20 p-2.5 space-y-1">
              <div className="text-[11px] font-bold text-rose-300 flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `روابط مرفوضة أو محظورة (${report.rejectedCandidates.length})`
                    : `Rejected / Blocked Sources (${report.rejectedCandidates.length})`}
                </span>
              </div>
              {report.rejectedCandidates.slice(0, 3).map((rc) => (
                <div key={rc.rawUrl} className="text-[10px] text-slate-300 truncate" dir="ltr">
                  {rc.rawUrl} — {isAr ? rc.verification.reasonAr : rc.verification.reasonEn}
                </div>
              ))}
            </div>
          )}

          {report.webSources.length > 0 && (
            <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 space-y-1">
              <div className="text-[11px] font-bold text-sky-300 flex items-center gap-1">
                <Globe className="w-3.5 h-3.5" />
                <span>{isAr ? 'مصادر الويب المكتشفة' : 'Discovered Web Sources'}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {report.webSources.slice(0, 5).map((ws) => (
                  <a
                    key={ws.uri}
                    href={ws.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] text-sky-300 underline truncate max-w-[260px]"
                  >
                    {ws.title}
                  </a>
                ))}
              </div>
            </div>
          )}

          {report.markers.length > 0 && (
            <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-200">
                <MapPin className="w-4 h-4 text-amber-400" />
                <span>
                  {isAr
                    ? `تم توليد ومعايرة ${report.markers.length} معلم وسر في ملف GeoJSON جاهز`
                    : `Normalized ${report.markers.length} markers into ready GeoJSON`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDownloadGeoJson}
                className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحميل ملف GeoJSON' : 'Download GeoJSON'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
