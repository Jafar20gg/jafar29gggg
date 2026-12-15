import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Globe,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { PlatformLocale } from '../types';
import {
  buildSampleUnifiedTemplateBundle,
  deleteCustomUnifiedNextGame,
  fetchExternalUnifiedTemplateJson,
  listCustomUnifiedNextGames,
  loadNextProfileOverrides,
  saveCustomUnifiedNextGame,
  UnifiedNextGameConfig,
  UnifiedTemplateValidationSummary,
  useDataProfile,
  validateUnifiedTemplateBundle,
} from '../services/dataProfileService';

export interface UnifiedTemplateGameImporterModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: PlatformLocale;
  existingGameIds: string[];
  onNotice?: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
  onImported: (gameId: string, mapId: string) => void;
  onDeleted?: (gameId: string) => void;
}

export const UnifiedTemplateGameImporterModal: React.FC<
  UnifiedTemplateGameImporterModalProps
> = ({
  isOpen,
  onClose,
  lang,
  existingGameIds,
  onNotice,
  onImported,
  onDeleted,
}) => {
  const isAr = lang === 'ar';
  const { isStable, setProfile } = useDataProfile();

  const [inputMode, setInputMode] = useState<'json' | 'url'>('json');
  const [configText, setConfigText] = useState<string>('');
  const [markersText, setMarkersText] = useState<string>('');
  const [configUrlInput, setConfigUrlInput] = useState<string>('');
  const [markersUrlInput, setMarkersUrlInput] = useState<string>('');
  const [fetchBusy, setFetchBusy] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);
  const [validationReport, setValidationReport] =
    useState<UnifiedTemplateValidationSummary | null>(null);
  const [savedCustomGames, setSavedCustomGames] = useState<UnifiedNextGameConfig[]>(() =>
    listCustomUnifiedNextGames(),
  );

  const configFileInputRef = useRef<HTMLInputElement | null>(null);
  const markersFileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshSavedList = () => {
    setSavedCustomGames(listCustomUnifiedNextGames());
  };

  useEffect(() => {
    if (isOpen) {
      refreshSavedList();
      setLocalError(null);
      setLocalSuccess(null);
      if (!configText.trim() && !markersText.trim()) {
        const sample = buildSampleUnifiedTemplateBundle();
        setConfigText(JSON.stringify(sample.config, null, 2));
        setMarkersText(JSON.stringify(sample.markers, null, 2));
      }
    }
  }, [isOpen]);

  const parsedBundleResult = useMemo(() => {
    if (!configText.trim() || !markersText.trim()) {
      return null;
    }
    try {
      const cfgRaw = JSON.parse(configText);
      const mkRaw = JSON.parse(markersText);
      return { ok: true as const, cfgRaw, mkRaw };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Invalid JSON syntax',
      };
    }
  }, [configText, markersText]);

  if (!isOpen) return null;

  const handleLoadSample = () => {
    const sample = buildSampleUnifiedTemplateBundle({
      id: `frontier_${Date.now().toString(36).slice(-4)}`,
      nameAr: 'عالم الاستكشاف التجريبي',
      nameEn: 'Custom Frontier Atlas',
    });
    setConfigText(JSON.stringify(sample.config, null, 2));
    setMarkersText(JSON.stringify(sample.markers, null, 2));
    setValidationReport(null);
    setLocalError(null);
    setLocalSuccess(
      isAr
        ? 'تمت تعبئة نموذج قياسي جاهز (config.json + markers.geojson).'
        : 'Loaded standard Unified Template sample (config.json + markers.geojson).',
    );
  };

  const handleUploadConfigOrBundleFile = async (
    ev: React.ChangeEvent<HTMLInputElement>,
    kind: 'config' | 'markers',
  ) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setLocalError(null);
    setLocalSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      // Support combined bundle `{ config, markers }` upload as well
      if (parsed && typeof parsed === 'object' && parsed.config && parsed.markers) {
        setConfigText(JSON.stringify(parsed.config, null, 2));
        setMarkersText(JSON.stringify(parsed.markers, null, 2));
        setLocalSuccess(
          isAr
            ? `تم تحميل الحزمة الموحدة من الملف "${file.name}".`
            : `Loaded combined bundle from "${file.name}".`,
        );
      } else if (kind === 'config') {
        setConfigText(JSON.stringify(parsed, null, 2));
        setLocalSuccess(
          isAr ? `تم تحميل config.json من "${file.name}".` : `Loaded config.json from "${file.name}".`,
        );
      } else {
        setMarkersText(JSON.stringify(parsed, null, 2));
        setLocalSuccess(
          isAr
            ? `تم تحميل markers.geojson من "${file.name}".`
            : `Loaded markers.geojson from "${file.name}".`,
        );
      }
      setValidationReport(null);
    } catch {
      setLocalError(
        isAr
          ? `فشل قراءة الملف "${file.name}" — تأكد أنه JSON/GeoJSON صالح.`
          : `Could not parse "${file.name}" as valid JSON/GeoJSON.`,
      );
    }
  };

  const handleFetchFromUrls = async () => {
    setLocalError(null);
    setLocalSuccess(null);
    setValidationReport(null);
    if (!configUrlInput.trim()) {
      setLocalError(
        isAr
          ? 'أدخل رابط config.json المباشر أولاً.'
          : 'Enter a direct config.json URL first.',
      );
      return;
    }

    setFetchBusy(true);
    try {
      const cfgRes = await fetchExternalUnifiedTemplateJson(configUrlInput);
      if (!cfgRes.ok) {
        setLocalError(cfgRes.error);
        return;
      }

      const cfgData = cfgRes.data as Record<string, unknown>;
      // Support combined JSON URL returning `{ config, markers }`
      if (cfgData && typeof cfgData === 'object' && cfgData.config && cfgData.markers) {
        setConfigText(JSON.stringify(cfgData.config, null, 2));
        setMarkersText(JSON.stringify(cfgData.markers, null, 2));
        setInputMode('json');
        setLocalSuccess(
          isAr
            ? 'تم جلب الحزمة الموحدة من الرابط وتعبئة المحرر للمراجعة.'
            : 'Fetched combined bundle from URL into the editor for inspection.',
        );
        return;
      }

      setConfigText(JSON.stringify(cfgData, null, 2));

      const inferredMarkersUrl =
        markersUrlInput.trim() ||
        (typeof cfgData?.markersFile === 'string' && cfgData.markersFile.trim()
          ? new URL(cfgData.markersFile.trim(), configUrlInput.trim()).toString()
          : '');

      if (inferredMarkersUrl) {
        const mkRes = await fetchExternalUnifiedTemplateJson(inferredMarkersUrl);
        if (!mkRes.ok) {
          setLocalError(
            isAr
              ? `تم جلب config.json لكن تعذر جلب markers.geojson: ${mkRes.error}`
              : `Fetched config.json but failed to fetch markers.geojson: ${mkRes.error}`,
          );
          setInputMode('json');
          return;
        }
        setMarkersText(JSON.stringify(mkRes.data, null, 2));
      }

      setInputMode('json');
      setLocalSuccess(
        isAr
          ? 'تم جلب البيانات الخارجية بنجاح — راجع النتائج واضغط «فحص البنية» أو «حفظ داخل مسار next».'
          : 'Fetched external JSON successfully — validate and save to next profile.',
      );
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر جلب الروابط الخارجية.'
            : 'Failed to fetch external URLs.',
      );
    } finally {
      setFetchBusy(false);
    }
  };

  const runValidationCheck = (): UnifiedTemplateValidationSummary | null => {
    setLocalError(null);
    setLocalSuccess(null);
    if (!configText.trim() || !markersText.trim()) {
      setLocalError(
        isAr
          ? 'أدخل كلاً من config.json و markers.geojson قبل الفحص.'
          : 'Both config.json and markers.geojson are required.',
      );
      return null;
    }
    if (!parsedBundleResult) return null;
    if (!parsedBundleResult.ok) {
      setLocalError(
        isAr
          ? `خطأ في صيغة JSON: ${parsedBundleResult.error}`
          : `JSON syntax error: ${parsedBundleResult.error}`,
      );
      return null;
    }

    const summary = validateUnifiedTemplateBundle({
      configRaw: parsedBundleResult.cfgRaw,
      markersRaw: parsedBundleResult.mkRaw,
      existingGameIds,
    });
    setValidationReport(summary);
    return summary;
  };

  const handleSaveToNext = () => {
    const summary = runValidationCheck();
    if (!summary || !summary.valid || !summary.config || !summary.markers) {
      return;
    }
    try {
      const saved = saveCustomUnifiedNextGame({
        config: summary.config,
        markers: summary.markers,
      });
      refreshSavedList();
      onImported(saved.config.id, saved.config.defaultMapId);
      const okMsg = isAr
        ? `تم حفظ "${saved.config.name_ar}" (${saved.markers.features.length} علامة) داخل مسار next بنجاح دون لمس stable.`
        : `Saved "${saved.config.name_en}" (${saved.markers.features.length} markers) inside next profile cleanly.`;
      setLocalSuccess(okMsg);
      onNotice?.({ type: 'ok', text: okMsg });
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر حفظ اللعبة في مسار next.'
            : 'Failed to save game into next profile.';
      setLocalError(errMsg);
      onNotice?.({ type: 'err', text: errMsg });
    }
  };

  const handleExportCurrentBundle = () => {
    const summary = runValidationCheck();
    if (!summary || !summary.config || !summary.markers) return;
    const payload = JSON.stringify(
      {
        schemaVersion: 1,
        exportedAtIso: new Date().toISOString(),
        config: summary.config,
        markers: summary.markers,
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `unified-${summary.config.id}-next.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportSavedGame = (gameId: string) => {
    const store = loadNextProfileOverrides();
    const cfg = store.configsByGame[gameId];
    const mk = store.markersByGame[gameId];
    if (!cfg) return;
    const blob = new Blob(
      [JSON.stringify({ schemaVersion: 1, config: cfg, markers: mk || null }, null, 2)],
      { type: 'application/json;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `unified-${gameId}-next.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeleteSavedGame = (gameId: string) => {
    deleteCustomUnifiedNextGame(gameId);
    refreshSavedList();
    onDeleted?.(gameId);
    const msg = isAr
      ? `تم حذف اللعبة المخصصة "${gameId}" من مسار next.`
      : `Removed custom game "${gameId}" from next profile.`;
    setLocalSuccess(msg);
    onNotice?.({ type: 'ok', text: msg });
  };

  return (
    <div
      className="fixed inset-0 z-[1150] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'إضافة لعبة عبر القالب الموحد' : 'Add Game via Unified Template'}
      data-testid="unified-template-importer-modal"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/15 shadow-2xl p-4 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {isAr ? 'إضافة لعبة عبر القالب الموحد' : 'Add Game via Unified Template'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'أضف أو حدّث أي لعبة بالبنية الموحدة (config.json + markers.geojson) داخل مسار next فقط مع التحقق الكامل وحماية stable.'
                  : 'Import or update any game with standardized config.json + markers.geojson strictly inside the isolated next profile.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stable profile awareness notice */}
        {isStable && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <span>
              {isAr
                ? 'الموقع يعمل حالياً على المسار المستقر (stable). سيتم حفظ اللعبة الجديدة داخل مسار next بأمان، ويمكنك تفعيله لمعاينتها.'
                : 'Currently viewing stable profile. Imported games live inside next; switch to preview them.'}
            </span>
            <button
              type="button"
              onClick={() => setProfile('next')}
              className="min-h-[34px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer"
            >
              {isAr ? 'تفعيل مسار next الآن' : 'Switch to next now'}
            </button>
          </div>
        )}

        {/* Input Mode Switch + Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setInputMode('json')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                inputMode === 'json'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>{isAr ? 'لصق أو رفع JSON' : 'Paste or Upload JSON'}</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('url')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                inputMode === 'url'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isAr ? 'جلب من رابط خارجي' : 'Fetch External URL'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSample}
              className="min-h-[36px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{isAr ? 'تعبئة نموذج قياسي جاهز' : 'Load Standard Sample'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCurrentBundle}
              className="min-h-[36px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير JSON' : 'Export JSON'}</span>
            </button>
          </div>
        </div>

        {/* External URL Fetch Panel */}
        {inputMode === 'url' && (
          <div className="rounded-xl bg-slate-950/90 border border-white/10 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {isAr ? 'رابط config.json المباشر' : 'Direct config.json URL'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={configUrlInput}
                  onChange={(e) => setConfigUrlInput(e.target.value)}
                  placeholder="https://example.com/game/config.json"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {isAr
                    ? 'رابط markers.geojson (اختياري إذا ذُكر في markersFile)'
                    : 'markers.geojson URL (optional if markersFile set)'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={markersUrlInput}
                  onChange={(e) => setMarkersUrlInput(e.target.value)}
                  placeholder="https://example.com/game/markers.geojson"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-slate-900 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={fetchBusy}
              onClick={() => void handleFetchFromUrls()}
              className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>
                {fetchBusy
                  ? isAr
                    ? 'جارٍ الجلب...'
                    : 'Fetching...'
                  : isAr
                    ? 'جلب الملفات للمراجعة'
                    : 'Fetch & Preview JSON'}
              </span>
            </button>
          </div>
        )}

        {/* Dual JSON Editors */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">
                config.json ({isAr ? 'إعدادات الخريطة والأنماط' : 'Map Config & Styles'})
              </label>
              <button
                type="button"
                onClick={() => configFileInputRef.current?.click()}
                className="text-[11px] font-bold text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isAr ? 'رفع ملف' : 'Upload File'}</span>
              </button>
              <input
                ref={configFileInputRef}
                type="file"
                accept=".json,.geojson,application/json"
                onChange={(e) => void handleUploadConfigOrBundleFile(e, 'config')}
                className="hidden"
              />
            </div>
            <textarea
              dir="ltr"
              spellCheck={false}
              rows={11}
              value={configText}
              onChange={(e) => {
                setConfigText(e.target.value);
                setValidationReport(null);
              }}
              data-testid="unified-importer-config-textarea"
              className="w-full rounded-xl bg-slate-950 border border-white/10 p-3 font-mono text-[11px] text-slate-100 leading-relaxed focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">
                markers.geojson ({isAr ? 'نقاط الاهتمام المعرّبة' : 'Localized GeoJSON Points'})
              </label>
              <button
                type="button"
                onClick={() => markersFileInputRef.current?.click()}
                className="text-[11px] font-bold text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isAr ? 'رفع ملف' : 'Upload File'}</span>
              </button>
              <input
                ref={markersFileInputRef}
                type="file"
                accept=".json,.geojson,application/json"
                onChange={(e) => void handleUploadConfigOrBundleFile(e, 'markers')}
                className="hidden"
              />
            </div>
            <textarea
              dir="ltr"
              spellCheck={false}
              rows={11}
              value={markersText}
              onChange={(e) => {
                setMarkersText(e.target.value);
                setValidationReport(null);
              }}
              data-testid="unified-importer-markers-textarea"
              className="w-full rounded-xl bg-slate-950 border border-white/10 p-3 font-mono text-[11px] text-slate-100 leading-relaxed focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Status / Validation Alerts */}
        {localError && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{localError}</span>
          </div>
        )}

        {localSuccess && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{localSuccess}</span>
          </div>
        )}

        {validationReport && (
          <div
            data-testid="unified-importer-validation-result"
            className={`rounded-xl border p-3.5 space-y-2 text-xs ${
              validationReport.valid
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-100'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
              <span>
                {validationReport.valid
                  ? isAr
                    ? 'نتيجة الفحص: الحزمة مطابقة للقالب الموحد وجاهزة للحفظ ✓'
                    : 'Validation Passed: Unified bundle ready to save ✓'
                  : isAr
                    ? `فشل التحقق (${validationReport.errors.length} خطأ)`
                    : `Validation Failed (${validationReport.errors.length} error(s))`}
              </span>
              {validationReport.markers && (
                <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded bg-slate-950/70 border border-white/10">
                  {validationReport.markers.features.length} features · {validationReport.missingArabicCount} missing AR
                </span>
              )}
            </div>
            {validationReport.errors.length > 0 && (
              <ul className="list-disc list-inside space-y-1 text-[11px] text-rose-200">
                {validationReport.errors.slice(0, 6).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
            {validationReport.warnings.length > 0 && (
              <ul className="list-disc list-inside space-y-1 text-[11px] text-amber-200">
                {validationReport.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => void runValidationCheck()}
            data-testid="unified-importer-validate-btn"
            className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold cursor-pointer"
          >
            {isAr ? 'فحص البنية والتعريب' : 'Validate Schema & Arabic'}
          </button>
          <button
            type="button"
            onClick={handleSaveToNext}
            data-testid="unified-importer-save-btn"
            className="min-h-[42px] px-5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'حفظ داخل مسار next فقط' : 'Save to next Profile Only'}</span>
          </button>
        </div>

        {/* Saved Custom Games Inside next Profile */}
        {savedCustomGames.length > 0 && (
          <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2">
            <div className="text-xs font-bold text-slate-200">
              {isAr
                ? `الألعاب/التخصيصات المحفوظة في مسار next (${savedCustomGames.length})`
                : `Saved Custom Unified Games in next (${savedCustomGames.length})`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedCustomGames.map((cfg) => (
                <div
                  key={cfg.id}
                  className="rounded-lg bg-slate-900 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      {isAr ? cfg.name_ar : cfg.name_en}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
                      {cfg.id} · {cfg.styles.length} style(s)
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportSavedGame(cfg.id)}
                      title={isAr ? 'تصدير JSON' : 'Export JSON'}
                      className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-sky-300 flex items-center justify-center cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedGame(cfg.id)}
                      title={isAr ? 'حذف من next' : 'Delete from next'}
                      className="w-8 h-8 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
