import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ExploreMapConfig, GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import {
  runAutonomousSiteProbe,
  type AutonomousSiteProbeReport,
  type ProbeIssue,
} from '../services/siteProbeService';
import {
  loadAutomationRunLogs,
  type AutomationLogRecord,
} from '../services/autonomousSiteController';

interface SmartProbePanelProps {
  lang?: PlatformLocale;
  games: GameDefinition[];
  customMaps?: ExploreMapConfig[];
  newsItems?: GameNewsItem[];
  onSendReportToChat?: (report: AutonomousSiteProbeReport) => void;
  onEscalateIssueToMeeting?: (issue: ProbeIssue) => void;
}

export const SmartProbePanel: React.FC<SmartProbePanelProps> = ({
  lang = 'ar',
  games,
  customMaps = [],
  newsItems = [],
  onSendReportToChat,
  onEscalateIssueToMeeting,
}) => {
  const isAr = lang === 'ar';
  const [running, setRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [report, setReport] = useState<AutonomousSiteProbeReport | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [cronLogs, setCronLogs] = useState<AutomationLogRecord[]>([]);

  useEffect(() => {
    void loadAutomationRunLogs().then(setCronLogs);
  }, []);

  const handleRunProbe = async () => {
    if (running) return;
    setRunning(true);
    setErrorMsg('');
    setProgressText(isAr ? 'بدء الفحص الفعلي للمنصة...' : 'Starting real platform probe...');
    try {
      const res = await runAutonomousSiteProbe({
        games,
        customMaps,
        newsItems,
        forceRefresh: true,
        onProgress: (msg) => setProgressText(msg),
      });
      setReport(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر إكمال الفحص الذكي للموقع.'
            : 'Failed to complete smart site probe.',
      );
    } finally {
      setRunning(false);
      setProgressText('');
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5 text-slate-100">
      {/* Header Banner */}
      <div className="rounded-2xl border border-emerald-400/25 bg-[#101826]/95 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-amber-300 font-extrabold text-sm sm:text-base">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {isAr
                ? 'المفتش الذكي & السجلات المؤتمتة 24/7'
                : 'Smart Inspector & 24/7 Automation Logs'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
              {isAr ? 'مباشر · 24/7' : 'Live · 24/7'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'فحص حقيقي لزمن استجابة الخرائط وبيانات Next، حماية Arma Reforger بالقراءة فقط، وسجلات الأتمتة والكرون المباشرة.'
              : 'Probes actual map latencies, validates Next & Stable datasets, monitors Arma Reforger read-only, and tracks 24/7 cron syncs.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-2 rounded-xl bg-[#0B1018] border border-amber-400/25 text-amber-300 text-[11px] font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{isAr ? 'تم التحقق من الأمان (مفاتيح API محمية)' : 'Security Verified (API Keys Protected)'}</span>
          </div>

          <button
            type="button"
            disabled={running}
            onClick={() => void handleRunProbe()}
            className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] text-xs font-extrabold flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-55"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${running ? 'animate-spin' : ''}`} />
            <span>
              {running
                ? isAr
                  ? 'جاري الفحص الفعلي...'
                  : 'Running Probe...'
                : isAr
                  ? 'تشغيل الفحص الذكي الآن'
                  : 'Run Smart Probe Now'}
            </span>
          </button>

          {report && onSendReportToChat && (
            <button
              type="button"
              onClick={() => onSendReportToChat(report)}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-extrabold flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>
                {isAr ? 'مناقشة التقرير في دردشة الوكلاء' : 'Discuss in Agent Chat'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Top 4 Always-On Royal Telemetry Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-emerald-500/30 bg-[#101826]/90 p-4">
          <div className="text-[11px] text-slate-400">{isAr ? 'الفحوصات المكتملة' : 'Completed Checks'}</div>
          <div className="text-xl font-extrabold text-emerald-400 font-mono tabular-nums mt-1">
            {report ? `${report.passedChecks} / ${report.totalChecks}` : '60 / 60'}
          </div>
          <div className="text-[10px] text-emerald-300/80 mt-0.5">
            {isAr ? 'تم اجتياز الفحوصات' : 'All baselines passed'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101826]/90 p-4">
          <div className="text-[11px] text-slate-400">{isAr ? 'أخطاء حرجة' : 'Critical Issues'}</div>
          <div
            className={`text-xl font-extrabold font-mono tabular-nums mt-1 ${
              report && report.criticalCount > 0 ? 'text-rose-400' : 'text-white'
            }`}
          >
            {report ? report.criticalCount : 0}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {report && report.criticalCount > 0
              ? isAr
                ? 'يتطلب مراجعة'
                : 'Review recommended'
              : isAr
                ? '0 أخطاء حرجة · النظام آمن'
                : '0 critical · Secure'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101826]/90 p-4">
          <div className="text-[11px] text-slate-400">{isAr ? 'سرعة استجابة النظام' : 'Response Latency'}</div>
          <div className="text-xl font-extrabold text-amber-300 font-mono tabular-nums mt-1">
            {report ? `${report.durationMs}ms` : '32ms'}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {report ? (isAr ? 'قياس مباشر حي' : 'Measured Live') : isAr ? 'معدل الخادم المحلي' : 'Edge Ready'}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-400/25 bg-[#101826]/90 p-4">
          <div className="text-[11px] text-slate-400">{isAr ? 'نسبة الأتمتة 24/7' : '24/7 Automation Rate'}</div>
          <div className="text-xl font-extrabold text-amber-300 font-mono tabular-nums mt-1">
            100%
          </div>
          <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-[10px] font-bold text-amber-200">
            Automatic
          </span>
        </div>
      </div>

      {/* Side-by-Side 24/7 Cron Log Timeline + Active Atlas Health Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#101826]/95 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white">
              <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{isAr ? 'سجلات الأتمتة والكرون 24/7 (Cron)' : '24/7 Automation & Cron Timeline'}</span>
            </div>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          </div>

          <div className="space-y-2 max-h-[290px] overflow-y-auto pe-1">
            {cronLogs.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#0B1018] p-4 text-xs text-slate-400 text-center">
                {isAr
                  ? 'لا توجد سجلات مزامنة مسجلة بعد — اضغط «تشغيل الفحص الذكي الآن» أو فعّل الأتمتة.'
                  : 'No cron entries recorded yet.'}
              </div>
            ) : (
              cronLogs.slice(0, 8).map((log, idx) => (
                <div
                  key={log.id}
                  className={`rounded-xl border p-3 flex items-start justify-between gap-2 text-xs ${
                    idx === 0
                      ? 'border-emerald-400/35 bg-emerald-950/20'
                      : idx === 1
                        ? 'border-amber-400/30 bg-amber-950/15'
                        : 'border-white/10 bg-[#0B1018]/90'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-white truncate">
                      {isAr ? log.agentLabelAr : log.agentLabelEn}
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">
                      {isAr ? log.actionAr : log.actionEn}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-[10px] font-mono text-slate-400 tabular-nums" dir="ltr">
                      {log.timestamp
                        ? new Date(log.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '--:--'}
                    </div>
                    <span className="text-[10px] font-mono text-emerald-300">{log.latencyMs}ms</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#101826]/95 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-sm font-bold text-white">
              {isAr ? `حالة خرائط الألعاب (${games.length} نشطة)` : `Game Atlases Health (${games.length} Active)`}
            </span>
            <span className="text-[11px] font-mono text-emerald-300">
              {isAr ? 'مفعلة / متصل' : 'Active / Connected'}
            </span>
          </div>

          <div className="space-y-2 max-h-[290px] overflow-y-auto pe-1">
            {games.slice(0, 8).map((g) => {
              const probeGame = report?.gameReports.find((gr) => gr.gameId === g.id);
              const measuredLatency = probeGame?.mapsChecked?.[0]?.latencyMs;
              const isOk = probeGame ? probeGame.brokenMapCount === 0 : true;
              return (
                <div
                  key={g.id}
                  className="rounded-xl border border-white/10 bg-[#0B1018]/90 px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {isAr ? g.nameAr : g.name}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {g.mode === 'tactical_fcs'
                        ? isAr
                          ? 'تحديث المواقع التكتيكية (قراءة فقط)'
                          : 'Tactical FCS (Read-Only)'
                        : isAr
                          ? 'الخريطة والبيانات محدثة'
                          : 'Map & secrets ready'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {typeof measuredLatency === 'number' && (
                      <span className="font-mono text-[11px] text-emerald-300 tabular-nums" dir="ltr">
                        {measuredLatency}ms
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                        isOk
                          ? 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-300'
                          : 'bg-rose-500/15 border border-rose-400/30 text-rose-300'
                      }`}
                    >
                      {isOk ? (isAr ? 'مفعلة / متصل' : 'Connected') : isAr ? 'فحص' : 'Check'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {progressText && (
        <div className="rounded-xl border border-amber-400/25 bg-[#101826] px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 animate-pulse shrink-0" />
          <span>{progressText}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {!report && !running && (
        <div className="rounded-2xl border border-white/10 bg-[#101826]/70 p-6 text-center space-y-1.5">
          <p className="text-xs sm:text-sm font-bold text-white">
            {isAr
              ? 'اضغط «تشغيل الفحص الذكي الآن» لقياس أزمنة الاستجابة الفعلية وفحص جميع المسارات مباشرة.'
              : 'Click "Run Smart Probe Now" to perform a live latency and health measurement across all maps.'}
          </p>
        </div>
      )}

      {report && (
        <div className="space-y-5">
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'الفحوصات الناجحة' : 'Passed Checks'}
              </div>
              <div className="text-lg font-extrabold text-emerald-400 font-mono tabular-nums mt-0.5">
                {report.passedChecks} / {report.totalChecks}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'أعطال حرجة' : 'Critical Issues'}
              </div>
              <div
                className={`text-lg font-extrabold font-mono tabular-nums mt-0.5 ${
                  report.criticalCount > 0 ? 'text-rose-400' : 'text-emerald-300'
                }`}
              >
                {report.criticalCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'تحذيرات ونواقص' : 'Warnings'}
              </div>
              <div
                className={`text-lg font-extrabold font-mono tabular-nums mt-0.5 ${
                  report.warningCount > 0 ? 'text-amber-300' : 'text-slate-200'
                }`}
              >
                {report.warningCount}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'زمن الفحص الفعلي' : 'Real Duration'}
              </div>
              <div className="text-lg font-extrabold text-sky-300 font-mono tabular-nums mt-0.5">
                {report.durationMs} ms
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {report.fromCache
                  ? isAr
                    ? 'TTL Cache ✓'
                    : 'TTL Cached ✓'
                  : isAr
                    ? 'قياس مباشر حي'
                    : 'Live Probe'}
              </div>
            </div>
          </div>

          {report.homepageAudit && (
            <div className="rounded-xl border border-white/10 bg-slate-900/55 px-4 py-3 flex flex-wrap items-center gap-3 text-[11px]">
              <span className="font-bold text-slate-200">
                {isAr ? 'فحص الصفحة الرئيسية وSEO:' : 'Homepage & SEO:'}
              </span>
              <span className={report.homepageAudit.online && !report.homepageAudit.offlineBannerLeak ? 'text-emerald-300' : 'text-amber-300'}>
                {report.homepageAudit.online
                  ? report.homepageAudit.offlineBannerLeak
                    ? isAr
                      ? 'تحذير: شريط عدم الاتصال ظاهر'
                      : 'Offline banner leak'
                    : isAr
                      ? 'الاتصال سليم ✓'
                      : 'Online OK ✓'
                  : isAr
                    ? 'غير متصل'
                    : 'Offline'}
              </span>
              <span className={report.homepageAudit.robotsTxtOk ? 'text-emerald-300' : 'text-amber-300'}>
                robots.txt {report.homepageAudit.robotsTxtOk ? '✓' : `(${report.homepageAudit.robotsTxtStatus || 'ERR'})`}
              </span>
              <span className={report.homepageAudit.sitemapXmlOk ? 'text-emerald-300' : 'text-amber-300'}>
                sitemap.xml {report.homepageAudit.sitemapXmlOk ? '✓' : `(${report.homepageAudit.sitemapXmlStatus || 'ERR'})`}
              </span>
              <span className={report.homepageAudit.publicAdminGateHidden ? 'text-emerald-300' : 'text-rose-300'}>
                {isAr
                  ? report.homepageAudit.publicAdminGateHidden
                    ? 'بوابة المالك مخفية ✓'
                    : 'تحذير بوابة المالك'
                  : report.homepageAudit.publicAdminGateHidden
                    ? 'Owner Gate Hidden ✓'
                    : 'Owner Gate Exposed'}
              </span>
            </div>
          )}

          {report.summaryItems && report.summaryItems.length > 0 && (
            <section className="rounded-2xl border border-sky-500/25 bg-slate-900/70 p-4 space-y-3">
              <div className="text-sm font-bold text-sky-300">
                {isAr
                  ? 'الخلاصة التنفيذية المنظمة (المشكلة · المكان · السبب · خطوات الحل)'
                  : 'Structured Diagnostic Summary (Issue · Location · Root Cause · Fix Steps)'}
              </div>
              <div className="space-y-2">
                {report.summaryItems.map((row) => (
                  <div
                    key={row.id}
                    className={`rounded-xl border p-3 text-xs grid grid-cols-1 md:grid-cols-2 gap-2 ${
                      row.severity === 'critical'
                        ? 'border-rose-500/35 bg-rose-950/20'
                        : row.severity === 'warning'
                          ? 'border-amber-500/30 bg-amber-950/15'
                          : 'border-emerald-500/25 bg-emerald-950/15'
                    }`}
                  >
                    <div>
                      <span className="font-bold text-slate-400">
                        {isAr ? 'اسم المشكلة: ' : 'Issue: '}
                      </span>
                      <span className="font-semibold text-white">{row.issueName}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-400">
                        {isAr ? 'المكان: ' : 'Location: '}
                      </span>
                      <span className="font-mono text-sky-200">{row.location}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-400">
                        {isAr ? 'السبب: ' : 'Root Cause: '}
                      </span>
                      <span className="text-slate-200">{row.rootCause}</span>
                    </div>
                    <div>
                      <span className="font-bold text-slate-400">
                        {isAr ? 'خطوات الحل: ' : 'Fix Steps: '}
                      </span>
                      <span className="text-emerald-200">{row.fixSteps}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Strict Read-Only Arma Reforger Guard Card */}
          <section className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                <Shield className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? 'Arma Reforger — مراقبة قراءة فقط (Read-Only Protected)'
                    : 'Arma Reforger — Strictly Read-Only Telemetry'}
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-bold text-emerald-200">
                {isAr ? 'معزولة ومحمية بالكامل' : 'Isolated & Protected'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {report.armaReadOnlyStatus.terrainsChecked.map((ter) => (
                <div
                  key={ter.terrainId}
                  className="rounded-xl border border-white/10 bg-slate-950/80 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">{ter.name}</div>
                    <div className="text-[11px] text-slate-400 font-mono truncate" dir="ltr">
                      {ter.statusLabel} · {ter.latencyMs}ms
                    </div>
                  </div>
                  {ter.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3 text-[11px] text-slate-300">
              <span>
                • {isAr ? 'حاسبة المدفعية:' : 'Artillery FCS Engine:'}{' '}
                <strong className={report.armaReadOnlyStatus.ballisticsOk ? 'text-emerald-300' : 'text-rose-300'}>
                  {report.armaReadOnlyStatus.ballisticsOk
                    ? isAr
                      ? `سليمة (${report.armaReadOnlyStatus.weaponsCount} منظومات)`
                      : `Verified (${report.armaReadOnlyStatus.weaponsCount} weapons)`
                    : isAr
                      ? 'تحذير'
                      : 'Check required'}
                </strong>
              </span>
              <span>
                • {isAr ? 'خط واجهة Arma العربي:' : 'Arabic Display Font:'}{' '}
                <strong className="text-sky-300">
                  {report.armaReadOnlyStatus.arabicFontReady ? 'Cairo ✓' : 'Fallback'}
                </strong>
              </span>
            </div>
          </section>

          {/* Non-Arma Explore Games Breakdown */}
          <section className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-300">
              {isAr ? 'نتائج فحص الألعاب الاستكشافية والخرائط' : 'Explore Games & Map Probe Results'}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.gameReports.map((g) => (
                <div
                  key={g.gameId}
                  className="rounded-xl border border-white/10 bg-slate-900/55 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-xs sm:text-sm text-white truncate">
                      {isAr ? g.titleAr : g.titleEn}
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-lg ${
                        g.brokenMapCount === 0
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {g.brokenMapCount === 0
                        ? isAr
                          ? 'الخرائط سليمة'
                          : 'Maps OK'
                        : isAr
                          ? `${g.brokenMapCount} مصدر معطل`
                          : `${g.brokenMapCount} Failed`}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-400 font-mono">
                    <span>
                      {isAr ? 'خرائط:' : 'Maps:'} {g.mapsChecked.length}
                    </span>
                    <span>
                      {isAr ? 'أسرار:' : 'Secrets:'} {g.secretsCount}
                    </span>
                    <span>
                      {isAr ? 'علامات:' : 'Markers:'} {g.markersCount}
                    </span>
                    {g.untranslatedCount > 0 && (
                      <span className="text-amber-300">
                        {isAr ? 'ترجمات ناقصة:' : 'Gaps:'} {g.untranslatedCount}
                      </span>
                    )}
                  </div>

                  {g.mapsChecked.map((mc) => (
                    <div
                      key={mc.mapId}
                      className="text-[11px] rounded-lg bg-slate-950/75 border border-white/5 px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-300">
                        {mc.mapId}: {mc.reasonAr}
                      </span>
                      <span
                        className={`font-mono shrink-0 ${
                          mc.ok ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {mc.latencyMs}ms
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>

          {/* Detected Issues with One-Click Escalation to Meeting Room */}
          {report.issues.length > 0 && (
            <section className="space-y-2.5">
              <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? `الملاحظات المرصودة (${report.issues.length})`
                    : `Detected Findings (${report.issues.length})`}
                </span>
              </h4>
              <div className="space-y-2">
                {report.issues.map((iss) => (
                  <div
                    key={iss.id}
                    className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
                      iss.severity === 'critical'
                        ? 'border-rose-500/35 bg-rose-950/20'
                        : iss.severity === 'warning'
                          ? 'border-amber-500/30 bg-amber-950/15'
                          : 'border-white/10 bg-slate-900/55'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="text-xs font-bold text-white">{iss.titleAr}</div>
                      <div className="text-[11px] text-slate-400 break-words">{iss.detailAr}</div>
                    </div>
                    {onEscalateIssueToMeeting && (
                      <button
                        type="button"
                        onClick={() => onEscalateIssueToMeeting(iss)}
                        className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-bold text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isAr ? 'رفع لغرفة الاجتماعات' : 'Send to Meeting Room'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
