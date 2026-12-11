import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, RefreshCw, ShieldCheck } from 'lucide-react';
import type { GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import type { AgentRoleId } from '../services/aiMeetingRoom';
import {
  AppErrorLogItem,
  autoDiscoverEnvKeys,
  clearErrorLogs,
  ERROR_LOGS_UPDATED_EVENT,
  ErrorCategory,
  getErrorLogs,
  KEY_POOL_UPDATED_EVENT,
  KeyHealthRecord,
  loadKeyPoolSnapshot,
  markErrorResolved,
  parseBulkApiKeys,
  registerKeysInPool,
  removeKeyFromPool,
} from '../services/multiKeyPoolManager';
import { loadOwnerGitHubConfig } from '../services/staticDataService';
import { resolveEffectiveSiteUrl } from '../services/seoService';
import { setServerAiConfiguredHint } from '../services/aiAutopilotService';
import type { MeetingSeedInput } from './AgentMeetingRoomPanel';

interface KeyPoolAndErrorLogsPanelProps {
  lang?: PlatformLocale;
  games?: GameDefinition[];
  newsItems?: GameNewsItem[];
  onEscalateErrorToMeeting?: (item: AppErrorLogItem) => void;
  onStartMeetingFromSeed?: (seed: MeetingSeedInput) => void;
}

export const KeyPoolAndErrorLogsPanel: React.FC<KeyPoolAndErrorLogsPanelProps> = ({
  lang = 'ar',
  games = [],
  newsItems = [],
  onEscalateErrorToMeeting,
  onStartMeetingFromSeed,
}) => {
  const isAr = lang === 'ar';
  const [scope, setScope] = useState<AgentRoleId | 'shared'>('shared');
  const [bulkKeysInput, setBulkKeysInput] = useState('');
  const [poolRecords, setPoolRecords] = useState<KeyHealthRecord[]>(() => loadKeyPoolSnapshot());
  const [poolNotice, setPoolNotice] = useState('');

  const [logs, setLogs] = useState<AppErrorLogItem[]>(() => getErrorLogs());
  const [categoryFilter, setCategoryFilter] = useState<'all' | ErrorCategory>('all');
  const [showResolvedOnly, setShowResolvedOnly] = useState(false);
  const [serverAiReady, setServerAiReady] = useState<boolean | null>(null);

  const githubCfg = loadOwnerGitHubConfig();
  const liveSiteUrl = resolveEffectiveSiteUrl({ githubCfg });
  const sitemapUrl = `${liveSiteUrl}/sitemap.xml`;
  const robotsUrl = `${liveSiteUrl}/robots.txt`;

  useEffect(() => {
    let cancelled = false;
    fetch('/api/ai-agents/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { serverKeyConfigured?: boolean } | null) => {
        if (!cancelled && data && typeof data.serverKeyConfigured === 'boolean') {
          setServerAiReady(data.serverKeyConfigured);
          setServerAiConfiguredHint(data.serverKeyConfigured);
        }
      })
      .catch(() => {
        if (!cancelled) setServerAiReady(null);
      });
    const syncPool = () => setPoolRecords(loadKeyPoolSnapshot());
    const syncLogs = () => setLogs(getErrorLogs());
    window.addEventListener(KEY_POOL_UPDATED_EVENT, syncPool);
    window.addEventListener(ERROR_LOGS_UPDATED_EVENT, syncLogs);
    return () => {
      cancelled = true;
      window.removeEventListener(KEY_POOL_UPDATED_EVENT, syncPool);
      window.removeEventListener(ERROR_LOGS_UPDATED_EVENT, syncLogs);
    };
  }, []);

  const refreshPool = () => {
    const envCount = autoDiscoverEnvKeys().length;
    setPoolRecords(loadKeyPoolSnapshot());
    setPoolNotice(
      envCount > 0
        ? isAr
          ? `تم تحديث المسبح واكتشاف ${envCount} مفتاح بيئة تلقائياً.`
          : `Refreshed key pool (${envCount} environment keys discovered).`
        : isAr
          ? 'تم تحديث حالة المسبح.'
          : 'Key pool refreshed.',
    );
  };

  const handleBulkAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedKeys = parseBulkApiKeys(bulkKeysInput);
    if (parsedKeys.length === 0) {
      setPoolNotice(
        isAr
          ? 'لم يتم العثور على مفاتيح صالحة في النص الملصق.'
          : 'No valid API keys found in pasted text.',
      );
      return;
    }
    const updated = registerKeysInPool(parsedKeys, scope);
    setPoolRecords(updated);
    setBulkKeysInput('');
    setPoolNotice(
      isAr
        ? `تمت إضافة ${parsedKeys.length} مفتاح إلى المسبح بنجاح.`
        : `Added ${parsedKeys.length} key(s) to the pool.`,
    );
  };

  const handleDeleteKey = (key: string) => {
    const updated = removeKeyFromPool(key);
    setPoolRecords(updated);
    setPoolNotice(isAr ? 'تم حذف المفتاح من المسبح.' : 'Removed key from pool.');
  };

  const handleResolveLog = (id: string) => {
    setLogs(markErrorResolved(id));
  };

  const handleClearLogs = () => {
    clearErrorLogs();
    setLogs([]);
  };

  const filteredLogs = logs.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (showResolvedOnly && !item.resolved) return false;
    return true;
  });

  const now = Date.now();

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-100">
      {/* 1. مسبح المفاتيح الجماعي */}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-amber-400">
              {isAr ? 'مسبح المفاتيح المجانية واللصق الجماعي' : 'Multi-Key Pool & Auto Discovery'}
            </h3>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'الصق عدة مفاتيح دفعة واحدة (سطر جديد أو فاصلة)، وسيقوم النظام بتنظيفها وتبديلها تلقائياً عند انتهاء الحصة مع إظهار آخر 4 أحرف فقط.'
                : 'Paste multiple keys at once (newline or comma separated). Auto-rotates on 429 quota and exposes last 4 chars only.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {serverAiReady !== null && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  serverAiReady
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    serverAiReady ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span>
                  {serverAiReady
                    ? isAr
                      ? 'مفتاح الخادم نشط (Gemini 2.5)'
                      : 'Server AI Active (Gemini 2.5)'
                    : isAr
                      ? 'المفاتيح المحلية فقط'
                      : 'Local Pool Only'}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={refreshPool}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحديث واكتشاف تلقائي' : 'Refresh & Auto-Discover'}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleBulkAdd} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="key-scope-select" className="text-slate-300">
              {isAr ? 'نطاق المفاتيح:' : 'Key scope:'}
            </label>
            <select
              id="key-scope-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as AgentRoleId | 'shared')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
            >
              <option value="shared">
                {isAr ? 'مشترك لجميع الوكلاء (احتياط عام)' : 'Shared across all agents'}
              </option>
              <option value="supervisor">المشرف العام (supervisor)</option>
              <option value="data_secrets">الخرائط والأسرار (data_secrets)</option>
              <option value="news_publish">الأخبار المختصرة (news_publish)</option>
              <option value="auto_coding">البرمجة والإصلاح (auto_coding)</option>
              <option value="health_guard">المراقبة والأداء (health_guard)</option>
            </select>
          </div>

          <textarea
            rows={3}
            dir="ltr"
            value={bulkKeysInput}
            onChange={(e) => setBulkKeysInput(e.target.value)}
            placeholder={
              isAr
                ? 'الصق مفاتيح API هنا (مفتاح في كل سطر أو مفصولة بفاصلة)...'
                : 'Paste API keys here (one per line or comma separated)...'
            }
            className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isAr ? 'إضافة المفاتيح إلى المسبح' : 'Add Keys to Pool'}
            </button>
            {poolNotice && <span className="text-xs text-emerald-300">{poolNotice}</span>}
          </div>
        </form>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300 tabular-nums">
            {isAr ? `المفاتيح المسجلة (${poolRecords.length}):` : `Registered keys (${poolRecords.length}):`}
          </div>
          {poolRecords.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr ? 'لا توجد مفاتيح مسجلة بعد في المسبح.' : 'No pooled keys registered yet.'}
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {poolRecords.map((rec) => {
                const inCooldown = (rec.cooldownUntil || 0) > now;
                return (
                  <div
                    key={rec.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-100" dir="ltr">
                          {rec.mask}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className={inCooldown ? 'font-semibold text-amber-300' : 'font-semibold text-emerald-400'}>
                          {inCooldown
                            ? isAr
                              ? 'تهدئة مؤقتة'
                              : 'Cooldown'
                            : isAr
                              ? 'جاهز'
                              : 'Ready'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {isAr ? 'النطاق' : 'Scope'}: {rec.agentScope} · {isAr ? 'نجاح' : 'OK'}:{' '}
                        {rec.successCount} · {isAr ? 'فشل' : 'Fail'}: {rec.failCount}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteKey(rec.key)}
                      className="rounded-lg border border-rose-900/60 bg-rose-950/40 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-900/50 cursor-pointer shrink-0"
                    >
                      {isAr ? 'حذف' : 'Remove'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 2. جاهزية الأرشفة والظهور في جوجل (SEO Readiness) */}
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-bold text-sky-300">
              {isAr ? 'جاهزية الظهور في جوجل (SEO & Sitemap)' : 'Google Search & SEO Readiness'}
            </h3>
          </div>
          <span className="text-xs text-emerald-400 font-semibold tabular-nums flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isAr
                ? `${games.length} لعبة · ${newsItems.length} خبر مفهرس`
                : `${games.length} games · ${newsItems.length} news indexed`}
            </span>
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 text-xs">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
            <span className="truncate font-mono text-slate-300" dir="ltr" title={sitemapUrl}>
              {sitemapUrl}
            </span>
            <a
              href={sitemapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0"
            >
              <span>sitemap.xml</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
            <span className="truncate font-mono text-slate-300" dir="ltr" title={robotsUrl}>
              {robotsUrl}
            </span>
            <a
              href={robotsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 whitespace-nowrap shrink-0"
            >
              <span>robots.txt</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed">
          {isAr
            ? 'وسوم title و description و canonical و lang/dir تتحدّث ديناميكياً لكل لعبة ولغة، وتُحظر صفحات المالك الخاصة (/owner-gate-99) في robots.txt. أضف الدومين في Google Search Console وأرسل رابط sitemap.xml للفهرسة المجانية.'
            : 'Title, meta description, canonical URL, and lang/dir update dynamically per game/locale while private owner routes stay disallowed. Submit sitemap.xml in Google Search Console for free indexing.'}
        </p>
      </section>

      {/* 3. سجل الأخطاء (Error Logs) */}
      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-rose-400">
              {isAr ? 'سجل الأخطاء (Error Logs)' : 'Platform Error Logs'}
            </h3>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'متابعة أعطال الواجهة والمفاتيح والبيانات مع إمكانية إرسال أي خطأ لغرفة الاجتماعات لحله فوراً.'
                : 'Track runtime, API key, and network incidents with 1-click escalation to AI Meeting Room.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLogs(getErrorLogs())}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isAr ? 'تحديث السجل' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={handleClearLogs}
              className="rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-900/50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isAr ? 'مسح السجل' : 'Clear Logs'}
            </button>
          </div>
        </div>

        {/* فلاتر السجل */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              { id: 'all', label: isAr ? 'الكل' : 'All' },
              { id: 'api_key', label: isAr ? 'المفاتيح' : 'API Keys' },
              { id: 'runtime', label: isAr ? 'الواجهة/الكود' : 'Runtime' },
              { id: 'network_data', label: isAr ? 'البيانات/الشبكة' : 'Data & Net' },
              { id: 'seo_build', label: isAr ? 'الأرشفة/البناء' : 'SEO/Build' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                categoryFilter === tab.id
                  ? 'bg-amber-500 font-semibold text-slate-950'
                  : 'border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}

          <label className="ms-auto flex cursor-pointer items-center gap-1.5 text-slate-300">
            <input
              type="checkbox"
              checked={showResolvedOnly}
              onChange={(e) => setShowResolvedOnly(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950"
            />
            <span>{isAr ? 'المحلولة فقط' : 'Resolved only'}</span>
          </label>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="rounded-xl border border-slate-800/80 bg-slate-950 p-4 text-center text-xs text-slate-500">
            {isAr ? 'لا توجد أخطاء مسجلة ضمن هذا الفلتر.' : 'No error logs matching this filter.'}
          </p>
        ) : (
          <div className="space-y-2">
            {filteredLogs.map((err) => (
              <div
                key={err.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-slate-400">
                    <span className="font-semibold text-amber-300">{err.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-200">{err.source}</span>
                    {err.keyMask && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-slate-400" dir="ltr">
                          {err.keyMask}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={err.resolved ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
                      {err.resolved ? (isAr ? 'محلول' : 'Resolved') : isAr ? 'قيد المتابعة' : 'Open'}
                    </span>
                  </div>
                  <p className="break-words text-slate-300">{err.message}</p>
                  <div className="text-[11px] text-slate-500 tabular-nums" dir="ltr">
                    {err.fileName ? `${err.fileName}${err.lineNumber ? `:${err.lineNumber}` : ''} · ` : ''}
                    {err.createdAt}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  {(onEscalateErrorToMeeting || onStartMeetingFromSeed) && !err.resolved && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onEscalateErrorToMeeting) {
                          onEscalateErrorToMeeting(err);
                        } else if (onStartMeetingFromSeed) {
                          onStartMeetingFromSeed({
                            id: err.id,
                            topic: `${err.source}: ${err.message}`,
                            mode: 'problem',
                            codeContext: err.codeExcerpt || err.fileName,
                            affectedFilePath: err.fileName,
                            participants: ['supervisor', 'auto_coding', 'health_guard'],
                          });
                        }
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap"
                    >
                      {isAr ? 'مناقشة في الغرفة' : 'Escalate to Meeting'}
                    </button>
                  )}
                  {!err.resolved && (
                    <button
                      type="button"
                      onClick={() => handleResolveLog(err.id)}
                      className="rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-3 py-1.5 text-[11px] text-emerald-300 hover:bg-emerald-900/50 cursor-pointer whitespace-nowrap"
                    >
                      {isAr ? 'تم الحل' : 'Resolve'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
