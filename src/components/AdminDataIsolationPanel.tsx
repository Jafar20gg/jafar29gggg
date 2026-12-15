import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  Download,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AdsConfig, AdSlotItem, GameDefinition, PlatformLocale } from '../types';
import {
  clearProfileFallbackEvents,
  DataProfileId,
  exportOwnerIsolationBackupJson,
  importOwnerIsolationBackupJson,
  loadProfileFallbackEvents,
  NextGameTemplateAuditEntry,
  ProfileFallbackEvent,
  runNextTemplatesAudit,
  useDataProfile,
} from '../services/dataProfileService';
import { UnifiedTemplateGameImporterModal } from './UnifiedTemplateGameImporterModal';

interface AdminDataIsolationPanelProps {
  lang: PlatformLocale;
  games: GameDefinition[];
  adsConfig: AdsConfig;
  adSlots?: AdSlotItem[];
  onNotice: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
  onProfileOrBackupApplied?: () => void;
}

export const AdminDataIsolationPanel: React.FC<AdminDataIsolationPanelProps> = ({
  lang,
  games,
  adsConfig,
  adSlots,
  onNotice,
  onProfileOrBackupApplied,
}) => {
  const isAr = lang === 'ar';
  const { profile, setProfile, isStable, isNext } = useDataProfile();
  const [auditRows, setAuditRows] = useState<NextGameTemplateAuditEntry[]>([]);
  const [auditBusy, setAuditBusy] = useState(false);
  const [fallbacks, setFallbacks] = useState<ProfileFallbackEvent[]>(() =>
    loadProfileFallbackEvents(),
  );
  const [isImporterOpen, setIsImporterOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const refreshAudit = async () => {
    setAuditBusy(true);
    try {
      const rows = await runNextTemplatesAudit(games);
      setAuditRows(rows);
      setFallbacks(loadProfileFallbackEvents());
    } finally {
      setAuditBusy(false);
    }
  };

  useEffect(() => {
    void refreshAudit();
  }, [games.length]);

  const handleSwitchProfile = (target: DataProfileId) => {
    setProfile(target);
    setFallbacks(loadProfileFallbackEvents());
    onProfileOrBackupApplied?.();
    onNotice({
      type: 'ok',
      text:
        target === 'stable'
          ? isAr
            ? 'تم التبديل فوراً إلى: البيانات السابقة المستقرة (stable).'
            : 'Switched immediately to: Previous Stable Data (stable).'
          : isAr
          ? 'تم التبديل إلى: البيانات الجديدة التجريبية (next) مع تفعيل الحماية التلقائية Safe Fallback.'
          : 'Switched to: Experimental Next Data (next) with silent Safe Fallback enabled.',
    });
  };

  const handleExportBackup = () => {
    const bundle = exportOwnerIsolationBackupJson({ adsConfig, adSlots });
    const jsonText = JSON.stringify(bundle, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `atlas-isolation-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onNotice({
      type: 'ok',
      text: isAr
        ? 'تم تصدير النسخة الاحتياطية JSON (البروفايل + إعدادات المنصة + بيانات next + علامات المجتمع المحلية).'
        : 'Exported JSON backup (active profile, platform settings, next overrides, and local community markers).',
    });
  };

  const handleImportFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const result = importOwnerIsolationBackupJson(rawText);
      if (!result.ok) {
        onNotice({
          type: 'err',
          text: result.error || (isAr ? 'فشل استيراد النسخة الاحتياطية.' : 'Backup import failed.'),
        });
        return;
      }
      setFallbacks(loadProfileFallbackEvents());
      onProfileOrBackupApplied?.();
      onNotice({
        type: 'ok',
        text: isAr
          ? `تم استيراد النسخة الاحتياطية بنجاح (${result.activeProfile === 'next' ? 'البيانات الجديدة' : 'البيانات السابقة المستقرة'} · ${result.restoredCommunityKeys ?? 0} سجل محلي).`
          : `Backup imported cleanly (${result.activeProfile}, ${result.restoredCommunityKeys ?? 0} local storage entries restored).`,
      });
    } catch {
      onNotice({
        type: 'err',
        text: isAr ? 'تعذر قراءة ملف النسخة الاحتياطية.' : 'Could not read backup JSON file.',
      });
    }
  };

  const validNextCount = auditRows.filter((r) => r.configOk && r.markersOk).length;

  return (
    <div className="space-y-5">
      {/* Live Profile Status Header */}
      <div className="rounded-xl border border-white/10 bg-slate-900/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                isStable
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {isAr ? 'إدارة النسخ والعزل (stable مقابل next)' : 'Version & Data Isolation (stable vs next)'}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5" data-testid="active-data-profile-indicator">
                {isStable
                  ? 'تعمل الآن على: البيانات السابقة المستقرة'
                  : 'تعمل الآن على: البيانات الجديدة'}
                {!isAr && (
                  <span className="ms-2 text-slate-400">
                    ({profile === 'stable' ? 'Stable v2.7.0' : 'Experimental next'})
                  </span>
                )}
              </p>
            </div>
          </div>

          <span
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold tabular-nums ${
              isStable
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
            }`}
          >
            {profile.toUpperCase()}
          </span>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          {isAr
            ? 'المسار المستقر (stable) محمي تماماً ويحتفظ ببيانات الإطلاق المستقرة دون تعديل. عند تفعيل المسار التجريبي (next)، يتولى نظام Safe Fallback الصامت إرجاع أي لعبة إلى stable تلقائياً إذا تعذر تحميل ملفاتها أو فشل التحقق من بنيتها.'
            : 'The stable profile preserves the baseline working datasets untouched. When next is active, silent Safe Fallback transparently reverts any failing asset back to stable.'}
        </p>

        {/* Primary Switch & Backup Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            data-testid="switch-profile-stable"
            onClick={() => handleSwitchProfile('stable')}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isStable
                ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                : 'bg-slate-950 hover:bg-slate-800 text-white border-white/15'
            }`}
          >
            <Check className={`w-4 h-4 ${isStable ? 'opacity-100' : 'opacity-40'}`} />
            <span>تشغيل البيانات السابقة (المستقرة)</span>
          </button>

          <button
            type="button"
            data-testid="switch-profile-next"
            onClick={() => handleSwitchProfile('next')}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isNext
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-950 hover:bg-slate-800 text-amber-200 border-amber-400/30'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>تشغيل البيانات الجديدة (التجريبية)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            data-testid="export-isolation-backup"
            onClick={handleExportBackup}
            className="min-h-[40px] px-4 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-100 text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>تصدير نسخة احتياطية JSON</span>
          </button>

          <button
            type="button"
            data-testid="import-isolation-backup"
            onClick={() => importInputRef.current?.click()}
            className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>استيراد نسخة احتياطية</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />

          <button
            type="button"
            data-testid="open-unified-importer-isolation"
            onClick={() => setIsImporterOpen(true)}
            className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'إضافة لعبة عبر القالب الموحد' : 'Add Game via Unified Template'}</span>
          </button>

          <button
            type="button"
            disabled={auditBusy}
            onClick={() => void refreshAudit()}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-white/10 text-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ms-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${auditBusy ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'إعادة فحص قوالب next' : 'Re-validate next schemas'}</span>
          </button>
        </div>
      </div>

      {/* Unified Next Schema Validator Table (All 16 Games) */}
      <div className="rounded-xl border border-white/10 bg-slate-900/80 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-white">
              {isAr
                ? 'فاحص القوالب الموحدة في مسار next (config.json + markers.geojson)'
                : 'Unified next Schema Validator (config.json + markers.geojson)'}
            </h4>
            <p className="text-[11px] text-slate-400">
              {isAr
                ? 'يتحقق تلقائياً من مطابقة الحقول القياسية وإحداثيات GeoJSON لكل الألعاب الـ 16 قبل التفعيل.'
                : 'Automatically checks standardized config fields and GeoJSON Point features across all 16 games.'}
            </p>
          </div>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-950 border border-white/10 text-emerald-300 tabular-nums">
            {auditBusy ? '...' : `${validNextCount} / ${auditRows.length || games.length}`}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pe-1">
          {auditRows.map((row) => {
            const healthy = row.configOk && row.markersOk;
            return (
              <div
                key={row.gameId}
                className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                  healthy
                    ? 'bg-slate-950/75 border-white/10'
                    : 'bg-rose-500/10 border-rose-500/30'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-white truncate flex items-center gap-1.5">
                    <span className="truncate">{isAr ? row.nameAr : row.nameEn}</span>
                    {row.isCustomOverride && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 text-[10px] font-bold shrink-0">
                        {isAr ? 'مخصص next' : 'Custom'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums" dir="ltr">
                    {row.gameId} · {row.markersCount} pts ·{' '}
                    {row.verifiedSourcesCount} verified src
                    {typeof row.missingArabicCount === 'number' && row.missingArabicCount > 0
                      ? ` · ${row.missingArabicCount} missing AR`
                      : ''}
                  </div>
                  {row.errors.length > 0 && (
                    <div className="text-[10px] text-rose-300 truncate">{row.errors[0]}</div>
                  )}
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                    healthy
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-200'
                  }`}
                >
                  {healthy ? (isAr ? 'سليم' : 'Valid') : isAr ? 'تراجع' : 'Fallback'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Silent Safe Fallback Log (Owner only) */}
      <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {isAr
                ? `سجل الحماية التلقائية Safe Fallback (${fallbacks.length})`
                : `Silent Safe Fallback Log (${fallbacks.length})`}
            </span>
          </div>
          {fallbacks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearProfileFallbackEvents();
                setFallbacks([]);
              }}
              className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>{isAr ? 'مسح السجل' : 'Clear'}</span>
            </button>
          )}
        </div>

        {fallbacks.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            {isAr
              ? 'لا توجد أي حالات تراجع (Fallback) مسجلة حالياً — جميع المصادر تعمل باستقرار.'
              : 'Zero fallback events recorded — all active datasets loaded cleanly.'}
          </p>
        ) : (
          <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
            {fallbacks.map((fb) => (
              <div
                key={fb.id}
                className="rounded-lg bg-slate-950/80 border border-amber-400/20 px-3 py-1.5 text-[11px] text-amber-200 flex items-center justify-between gap-2"
              >
                <span className="truncate">
                  {fb.gameId} ({fb.resource}): {fb.reason} → {fb.fallbackTarget}
                </span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0" dir="ltr">
                  {new Date(fb.timestampMs).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <UnifiedTemplateGameImporterModal
        isOpen={isImporterOpen}
        onClose={() => setIsImporterOpen(false)}
        lang={lang}
        existingGameIds={games.map((g) => g.id)}
        onNotice={onNotice}
        onImported={() => {
          void refreshAudit();
          onProfileOrBackupApplied?.();
        }}
        onDeleted={() => {
          void refreshAudit();
          onProfileOrBackupApplied?.();
        }}
      />
    </div>
  );
};
