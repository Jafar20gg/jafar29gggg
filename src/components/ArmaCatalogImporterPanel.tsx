import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileUp,
  Globe,
  ImagePlus,
  MinusCircle,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { ArmaTerrainId } from '../data/armaReforgerMaps';
import {
  type ArmaCatalogEntry,
  type ArmaCatalogLayers,
  buildCalibrationJsonPayload,
  getStaticTerrainImageCandidates,
  getStaticTerrainTileCandidates,
  loadArmaCatalog,
  parseArmaMapCatalogJson,
  resetArmaCatalogToDefault,
  saveArmaCatalog,
} from '../services/armaCatalogService';
import {
  type ArmaPreviewSummary,
  clearOwnerPreviewImage,
  getOwnerExternalImageUrl,
  getOwnerPreviewRecord,
  listOwnerPreviewSummaries,
  probeExternalCorsImageUrl,
  probeImageUrlValid,
  saveOwnerPreviewImage,
  setOwnerExternalImageUrl,
  setOwnerPreviewEnabled,
} from '../services/armaPreviewDb';
import type { LocaleCode } from '../types';

interface ArmaCatalogImporterPanelProps {
  locale: LocaleCode;
}

const LAYER_LABELS: Array<{
  key: keyof ArmaCatalogLayers;
  en: string;
  ar: string;
}> = [
  { key: 'contourLines', en: 'Contour Lines', ar: 'خطوط الكنتور' },
  { key: 'hillshade', en: 'Hillshade', ar: 'تظليل التضاريس' },
  { key: 'slope', en: 'Slope', ar: 'الميل والانحدار' },
  { key: 'roadNetwork', en: 'Road Network', ar: 'شبكة الطرق' },
  { key: 'waterLevels', en: 'Water Levels', ar: 'مستويات المياه' },
];

interface CalibrationDraft {
  worldSizeMeters: string;
  gridSizeMeters: string;
  originX: string;
  originY: string;
  invertY: boolean;
  tileUrlTemplate: string;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function convertBlobToLosslessPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), 'image/png'),
    );
    return pngBlob || blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const ArmaCatalogImporterPanel: React.FC<ArmaCatalogImporterPanelProps> = ({
  locale,
}) => {
  const isAr = locale === 'ar';
  const [catalog, setCatalog] = useState<ArmaCatalogEntry[]>(() => loadArmaCatalog());
  const [rawJsonText, setRawJsonText] = useState('');
  const [targetImportTerrain, setTargetImportTerrain] = useState<'auto' | ArmaTerrainId>('auto');
  const [searchFilter, setSearchFilter] = useState('');
  const [previews, setPreviews] = useState<Partial<Record<ArmaTerrainId, ArmaPreviewSummary>>>({});
  const [staticMedia, setStaticMedia] = useState<
    Partial<Record<ArmaTerrainId, { kind: 'tiles' | 'image'; path: string }>>
  >({});
  const [externalUrls, setExternalUrls] = useState<Record<ArmaTerrainId, string>>({
    everon: getOwnerExternalImageUrl('everon'),
    arland: getOwnerExternalImageUrl('arland'),
    kolguyev: getOwnerExternalImageUrl('kolguyev'),
  });
  const [externalErrors, setExternalErrors] = useState<Partial<Record<ArmaTerrainId, string>>>({});
  const [checkingUrlFor, setCheckingUrlFor] = useState<ArmaTerrainId | null>(null);
  const [drafts, setDrafts] = useState<Record<string, CalibrationDraft>>({});
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Sync draft calibration inputs whenever catalog changes
  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, CalibrationDraft> = { ...prev };
      for (const entry of catalog) {
        next[entry.id] = {
          worldSizeMeters: String(entry.worldSizeMeters),
          gridSizeMeters: String(entry.gridSizeMeters),
          originX: String(entry.originOffset?.x ?? 0),
          originY: String(entry.originOffset?.y ?? 0),
          invertY: Boolean(entry.invertY),
          tileUrlTemplate: entry.tileUrlTemplate || '',
        };
      }
      return next;
    });
  }, [catalog]);

  const probePublicMediaForTerrain = async (
    terrainId: ArmaTerrainId,
    tileTemplate?: string,
  ): Promise<{ kind: 'tiles' | 'image'; path: string } | undefined> => {
    const tileCands = getStaticTerrainTileCandidates(terrainId, tileTemplate);
    for (const cand of tileCands) {
      if (cand.probeUrl.startsWith('./') || cand.probeUrl.startsWith('/')) {
        if (await probeImageUrlValid(cand.probeUrl)) {
          return { kind: 'tiles', path: cand.template };
        }
      }
    }
    const imgCands = getStaticTerrainImageCandidates(terrainId);
    for (const candUrl of imgCands) {
      if (await probeImageUrlValid(candUrl)) {
        return { kind: 'image', path: candUrl };
      }
    }
    return undefined;
  };

  const refreshMediaState = async (currentCatalog: ArmaCatalogEntry[] = catalog) => {
    const byId = (id: ArmaTerrainId) =>
      currentCatalog.find((c) => c.officialId === id || c.id === id)?.tileUrlTemplate;

    const [nextPreviews, evStatic, arStatic, klStatic] = await Promise.all([
      listOwnerPreviewSummaries(),
      probePublicMediaForTerrain('everon', byId('everon')),
      probePublicMediaForTerrain('arland', byId('arland')),
      probePublicMediaForTerrain('kolguyev', byId('kolguyev')),
    ]);
    setPreviews(nextPreviews);
    setStaticMedia({
      ...(evStatic ? { everon: evStatic } : {}),
      ...(arStatic ? { arland: arStatic } : {}),
      ...(klStatic ? { kolguyev: klStatic } : {}),
    });
    setExternalUrls({
      everon: getOwnerExternalImageUrl('everon'),
      arland: getOwnerExternalImageUrl('arland'),
      kolguyev: getOwnerExternalImageUrl('kolguyev'),
    });
  };

  useEffect(() => {
    void refreshMediaState(catalog);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyCatalogJsonText = (raw: string, sourceLabel: string) => {
    const fallbackTerrain =
      targetImportTerrain === 'auto' ? undefined : targetImportTerrain;
    const parsed = parseArmaMapCatalogJson(raw, fallbackTerrain);
    if (!parsed.ok) {
      setStatusMsg({
        ok: false,
        text: isAr
          ? `تعذر استيراد ملف المعايرة (${parsed.error})`
          : `Failed to import calibration JSON (${parsed.error})`,
      });
      return;
    }
    const merged = saveArmaCatalog(parsed.entries);
    setCatalog(merged);
    setRawJsonText('');
    void refreshMediaState(merged);
    setStatusMsg({
      ok: true,
      text: isAr
        ? `تم استيراد ${parsed.entries.length} خريطة من "${sourceLabel}" وتطبيق المعايرة فوراً في المتصفح (معايرة ${parsed.matchedOfficialCount} خريطة رسمية). يمكنك الآن تنزيل calibration.json المحدّث.`
        : `Imported ${parsed.entries.length} terrain(s) from "${sourceLabel}" and applied calibration immediately (${parsed.matchedOfficialCount} official). Ready to download updated calibration.json.`,
    });
  };

  const handleJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        applyCatalogJsonText(reader.result, file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadCalibrationJson = () => {
    const jsonString = buildCalibrationJsonPayload(catalog);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    triggerBlobDownload(blob, 'calibration.json');
    setStatusMsg({
      ok: true,
      text: isAr
        ? 'تم تنزيل ملف calibration.json المحدّث. ضعه داخل مجلد public/data/maps/ في مستودعك لتعميم المعايرة لكل الزوار.'
        : 'Downloaded updated calibration.json. Commit it to public/data/maps/calibration.json to apply for all visitors.',
    });
  };

  const handleResetCatalog = () => {
    const reset = resetArmaCatalogToDefault();
    setCatalog(reset);
    void refreshMediaState(reset);
    setStatusMsg({
      ok: true,
      text: isAr
        ? 'تمت استعادة المعايرة الافتراضية للخرائط الرسمية الثلاث (Everon · Arland · Kolguyev).'
        : 'Restored default calibration for the 3 official maps (Everon · Arland · Kolguyev).',
    });
  };

  const handleSaveEntryCalibration = (entry: ArmaCatalogEntry) => {
    const draft = drafts[entry.id];
    if (!draft) return;
    const worldSizeMeters = Math.max(500, Math.round(Number(draft.worldSizeMeters) || entry.worldSizeMeters));
    const gridSizeMeters = Math.max(100, Math.round(Number(draft.gridSizeMeters) || entry.gridSizeMeters));
    const originOffset = {
      x: Math.round(Number(draft.originX) || 0),
      y: Math.round(Number(draft.originY) || 0),
    };
    const updated: ArmaCatalogEntry = {
      ...entry,
      worldSizeMeters,
      sizeKm: Number((worldSizeMeters / 1000).toFixed(3)),
      gridSizeMeters,
      originOffset,
      invertY: draft.invertY,
      tileUrlTemplate: draft.tileUrlTemplate.trim() || undefined,
      importedAt: Date.now(),
    };
    const merged = saveArmaCatalog([updated]);
    setCatalog(merged);
    void refreshMediaState(merged);
    setStatusMsg({
      ok: true,
      text: isAr
        ? `تم حفظ معايرة ${entry.name} (${worldSizeMeters}m · إزاحة ${originOffset.x},${originOffset.y} · شبكة ${gridSizeMeters}m).`
        : `Saved calibration for ${entry.name} (${worldSizeMeters}m · offset ${originOffset.x},${originOffset.y} · grid ${gridSizeMeters}m).`,
    });
  };

  const handleTerrainPreviewUpload = async (
    terrainId: ArmaTerrainId,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isValidFormat =
      file.type === 'image/png' ||
      file.type === 'image/webp' ||
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.webp');

    if (!isValidFormat) {
      setStatusMsg({
        ok: false,
        text: isAr
          ? 'يرجى اختيار ملف صورة بصيغة PNG أو WebP فقط.'
          : 'Please upload a valid PNG or WebP map image.',
      });
      return;
    }

    try {
      const summary = await saveOwnerPreviewImage(terrainId, file);
      await refreshMediaState();
      const mb = (summary.sizeBytes / (1024 * 1024)).toFixed(2);
      setStatusMsg({
        ok: true,
        text: isAr
          ? `تم حفظ معاينة "${file.name}" (${summary.width}×${summary.height}px · ${mb} MB) مؤقتاً في IndexedDB لخريطة ${terrainId}. يمكنك تنزيلها بالاسم الرسمي (${terrainId}.png) ووضعها في public/data/maps/.`
          : `Saved IndexedDB preview "${file.name}" (${summary.width}×${summary.height}px · ${mb} MB) for ${terrainId}. Use Download ${terrainId}.png to save with the exact public filename.`,
      });
    } catch {
      setStatusMsg({
        ok: false,
        text: isAr
          ? 'تعذر حفظ المعاينة داخل IndexedDB في هذا المتصفح.'
          : 'Failed to store preview image inside IndexedDB.',
      });
    }
  };

  const handleDownloadOfficialPng = async (terrainId: ArmaTerrainId) => {
    const rec = await getOwnerPreviewRecord(terrainId);
    if (rec && rec.blob) {
      const pngBlob = await convertBlobToLosslessPng(rec.blob);
      triggerBlobDownload(pngBlob, `${terrainId}.png`);
      setStatusMsg({
        ok: true,
        text: isAr
          ? `تم تنزيل الصورة بالدقة الأصلية كاملة باسم ${terrainId}.png. ضعها داخل public/data/maps/${terrainId}.png.`
          : `Downloaded native-resolution ${terrainId}.png. Place it inside public/data/maps/${terrainId}.png.`,
      });
      return;
    }

    const staticHit = staticMedia[terrainId];
    if (staticHit && staticHit.kind === 'image') {
      try {
        const res = await fetch(staticHit.path);
        const blob = await res.blob();
        const pngBlob = await convertBlobToLosslessPng(blob);
        triggerBlobDownload(pngBlob, `${terrainId}.png`);
        return;
      } catch {
        // Fallback below
      }
    }

    setStatusMsg({
      ok: false,
      text: isAr
        ? `لا توجد صورة محملة لخريطة ${terrainId} بعد. اختر ملف PNG/WebP للمعاينة أولاً ثم نزّله بالاسم الرسمي.`
        : `No preview image loaded for ${terrainId} yet. Pick a PNG/WebP preview first to export as ${terrainId}.png.`,
    });
  };

  const handleApplyExternalCorsUrl = async (terrainId: ArmaTerrainId) => {
    const candidate = (externalUrls[terrainId] || '').trim();
    if (!candidate) {
      setOwnerExternalImageUrl(terrainId, '');
      setExternalErrors((prev) => {
        const next = { ...prev };
        delete next[terrainId];
        return next;
      });
      await refreshMediaState();
      return;
    }

    setCheckingUrlFor(terrainId);
    const probe = await probeExternalCorsImageUrl(candidate);
    setCheckingUrlFor(null);

    if (!probe.ok) {
      setOwnerExternalImageUrl(terrainId, candidate);
      setExternalErrors((prev) => ({ ...prev, [terrainId]: probe.error }));
      setStatusMsg({
        ok: false,
        text: isAr
          ? `فشل تحميل رابط ${terrainId} (CORS / HTTP): ${probe.error}`
          : `External URL failed for ${terrainId} (CORS / HTTP): ${probe.error}`,
      });
      return;
    }

    setOwnerExternalImageUrl(terrainId, probe.url);
    setExternalErrors((prev) => {
      const next = { ...prev };
      delete next[terrainId];
      return next;
    });
    await refreshMediaState();
    setStatusMsg({
      ok: true,
      text: isAr
        ? `تم تطبيق رابط HTTPS بنجاح لخريطة ${terrainId} (${probe.width}×${probe.height}px · CORS سليم).`
        : `Applied HTTPS CORS image URL for ${terrainId} (${probe.width}×${probe.height}px).`,
    });
  };

  const handleClearExternalCorsUrl = async (terrainId: ArmaTerrainId) => {
    setOwnerExternalImageUrl(terrainId, '');
    setExternalUrls((prev) => ({ ...prev, [terrainId]: '' }));
    setExternalErrors((prev) => {
      const next = { ...prev };
      delete next[terrainId];
      return next;
    });
    await refreshMediaState();
  };

  const handleTogglePreviewSession = async (terrainId: ArmaTerrainId, nextEnabled: boolean) => {
    setOwnerPreviewEnabled(terrainId, nextEnabled);
    await refreshMediaState();
  };

  const handleClearPreview = async (terrainId: ArmaTerrainId) => {
    await clearOwnerPreviewImage(terrainId);
    await refreshMediaState();
    setStatusMsg({
      ok: true,
      text: isAr
        ? `تم مسح المعاينة المؤقتة لـ ${terrainId} من IndexedDB.`
        : `Cleared temporary IndexedDB preview for ${terrainId}.`,
    });
  };

  const filtered = catalog.filter((entry) => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      (entry.nameAr || '').toLowerCase().includes(q) ||
      entry.author.toLowerCase().includes(q) ||
      entry.id.toLowerCase().includes(q)
    );
  });

  return (
    <section className="bg-[#11141B] border border-[#D4AF37]/40 rounded-xl p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
        <div className="space-y-1">
          <h3 className="font-display text-base sm:text-lg font-bold text-[#D4AF37] flex items-center gap-2">
            <FileJson className="w-5 h-5 shrink-0" />
            <span>
              {isAr
                ? 'إدارة ومعايرة خرائط Arma Reforger (EnfusionMapMaker + ARMOZE)'
                : 'Arma Reforger Map Calibration & Importer (EnfusionMapMaker + ARMOZE)'}
            </span>
          </h3>
          <p className="text-xs text-[#9CA3AF]">
            {isAr
              ? 'أولوية التحميل العامة: 1) بلاطات متدرجة tiles/ أو LODS داخل public/data/maps/ 2) صورة PNG/WebP كاملة بدون ضغط 3) معاينة IndexedDB المؤقتة للمالك 4) رابط HTTPS داعم لـ CORS.'
              : 'Public priority: 1) Tiled pyramid (tiles/ or LODS/) inside public/data/maps/ 2) Full-res PNG/WebP 3) Owner temporary IndexedDB preview 4) CORS-enabled HTTPS URL.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label={isAr ? 'خريطة الهدف للاستيراد' : 'Import Target Map'}
            value={targetImportTerrain}
            onChange={(e) => setTargetImportTerrain(e.target.value as 'auto' | ArmaTerrainId)}
            className="min-h-[42px] px-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-xs text-[#F5F3EE]"
          >
            <option value="auto">{isAr ? 'تعرف تلقائي على الخريطة' : 'Auto-detect Terrain'}</option>
            <option value="everon">Everon (12800m)</option>
            <option value="arland">Arland (4096m)</option>
            <option value="kolguyev">Kolguyev (12800m)</option>
          </select>

          <label className="min-h-[42px] px-3.5 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold cursor-pointer hover:bg-[#e2be4b] flex items-center gap-1.5 whitespace-nowrap">
            <FileUp className="w-4 h-4" />
            <span>{isAr ? 'استيراد JSON (ARMOZE / Enfusion)' : 'Import Calibration JSON'}</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleJsonFileUpload}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={handleDownloadCalibrationJson}
            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-[#151922] border border-[#D4AF37] text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{isAr ? 'تنزيل calibration.json' : 'Download calibration.json'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetCatalog}
            className="min-h-[42px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-xs font-semibold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{isAr ? 'الافتراضي' : 'Reset'}</span>
          </button>
        </div>
      </div>

      {/* JSON Paste Importer */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            rows={3}
            dir="ltr"
            value={rawJsonText}
            onChange={(e) => setRawJsonText(e.target.value)}
            placeholder={
              isAr
                ? 'ألصق JSON بصيغة ARMOZE (worldSize, originOffset, invertY, gridSize) أو EnfusionMapMaker (worldBoundsMeters, labeledTownLocations, tileTemplate)...'
                : 'Paste ARMOZE (worldSize, originOffset, invertY, gridSize) or EnfusionMapMaker JSON here...'
            }
            className="flex-1 p-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 font-mono-telemetry text-xs text-[#F5F3EE] placeholder:text-[#9CA3AF]"
          />
          <button
            type="button"
            disabled={!rawJsonText.trim()}
            onClick={() => applyCatalogJsonText(rawJsonText, 'Pasted JSON')}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#151922] border border-[#D4AF37] text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] disabled:opacity-45 whitespace-nowrap self-start sm:self-stretch"
          >
            {isAr ? 'تطبيق وحفظ المعايرة' : 'Apply & Save Calibration'}
          </button>
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
              statusMsg.ok
                ? 'bg-[#22C55E]/15 border-[#22C55E]/45 text-[#22C55E]'
                : 'bg-red-950/40 border-red-500/45 text-red-200'
            }`}
          >
            {statusMsg.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}
      </div>

      {/* Filter & Calibrated Maps Grid */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#D4AF37] flex items-center gap-1.5">
            <Database className="w-4 h-4" />
            <span>
              {isAr
                ? `الخرائط المعايرة (${filtered.length})`
                : `Calibrated Terrains (${filtered.length})`}
            </span>
          </div>
          <input
            type="search"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder={isAr ? 'ابحث باسم الخريطة...' : 'Search terrain name...'}
            className="min-h-[38px] w-full sm:w-64 px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE] placeholder:text-[#9CA3AF]"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {filtered.map((item) => {
            const officialId = item.officialId;
            const previewMeta = officialId ? previews[officialId] : undefined;
            const publishedStatic = officialId ? staticMedia[officialId] : undefined;
            const draft = drafts[item.id] || {
              worldSizeMeters: String(item.worldSizeMeters),
              gridSizeMeters: String(item.gridSizeMeters),
              originX: String(item.originOffset?.x ?? 0),
              originY: String(item.originOffset?.y ?? 0),
              invertY: Boolean(item.invertY),
              tileUrlTemplate: item.tileUrlTemplate || '',
            };
            const corsError = officialId ? externalErrors[officialId] : undefined;
            const externalUrlVal = officialId ? externalUrls[officialId] || '' : '';

            return (
              <article
                key={item.id}
                className="p-3.5 rounded-xl bg-[#0A0C10] border border-[#D4AF37]/30 space-y-3"
              >
                <div className="flex items-start justify-between gap-2 border-b border-[#D4AF37]/15 pb-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#F5F3EE] truncate">
                      {isAr ? item.nameAr || item.name : item.name}
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] truncate">
                      {item.author} · {item.calibratedPois ? `${item.calibratedPois.length} POIs` : 'Official Pack'}
                    </div>
                  </div>
                  <div className="text-end font-mono-telemetry shrink-0">
                    <div className="text-xs font-bold text-[#D4AF37]">{item.sizeKm} km</div>
                    <div className="text-[10px] text-[#9CA3AF]">{item.worldSizeMeters} m</div>
                  </div>
                </div>

                {/* Inline ARMOZE Calibration Controls */}
                <div className="p-2.5 rounded-lg bg-[#11141B] border border-[#D4AF37]/20 space-y-2">
                  <div className="text-[10px] font-bold text-[#D4AF37] flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>{isAr ? 'معايرة الإحداثيات (ARMOZE / Enfusion)' : 'Coordinate Calibration (ARMOZE)'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-telemetry" dir="ltr">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#9CA3AF]">worldSize (m)</span>
                      <input
                        type="number"
                        min={500}
                        step={1}
                        value={draft.worldSizeMeters}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, worldSizeMeters: e.target.value },
                          }))
                        }
                        className="w-full h-8 px-2 rounded bg-[#0A0C10] border border-[#D4AF37]/30 text-[#F5F3EE]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#9CA3AF]">gridSize (m)</span>
                      <input
                        type="number"
                        min={100}
                        step={100}
                        value={draft.gridSizeMeters}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, gridSizeMeters: e.target.value },
                          }))
                        }
                        className="w-full h-8 px-2 rounded bg-[#0A0C10] border border-[#D4AF37]/30 text-[#F5F3EE]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#9CA3AF]">originOffset.x</span>
                      <input
                        type="number"
                        step={1}
                        value={draft.originX}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, originX: e.target.value },
                          }))
                        }
                        className="w-full h-8 px-2 rounded bg-[#0A0C10] border border-[#D4AF37]/30 text-[#F5F3EE]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#9CA3AF]">originOffset.y</span>
                      <input
                        type="number"
                        step={1}
                        value={draft.originY}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, originY: e.target.value },
                          }))
                        }
                        className="w-full h-8 px-2 rounded bg-[#0A0C10] border border-[#D4AF37]/30 text-[#F5F3EE]"
                      />
                    </label>
                  </div>

                  <label className="block space-y-0.5 text-[11px] font-mono-telemetry" dir="ltr">
                    <span className="text-[10px] text-[#9CA3AF]">tileTemplate (optional LODS/tiles)</span>
                    <input
                      type="text"
                      value={draft.tileUrlTemplate}
                      placeholder={`./data/maps/${item.id}/tiles/{z}/{x}/{y}.png`}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [item.id]: { ...draft, tileUrlTemplate: e.target.value },
                        }))
                      }
                      className="w-full h-8 px-2 rounded bg-[#0A0C10] border border-[#D4AF37]/30 text-[#F5F3EE] placeholder:text-[#6B7280]"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#F5F3EE] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.invertY}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, invertY: e.target.checked },
                          }))
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span className="font-mono-telemetry">invertY</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleSaveEntryCalibration(item)}
                      className="h-8 px-3 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/60 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] flex items-center gap-1"
                    >
                      <Save className="w-3 h-3" />
                      <span>{isAr ? 'حفظ المعايرة' : 'Save Calibration'}</span>
                    </button>
                  </div>
                </div>

                {/* Layer Flags */}
                <div className="grid grid-cols-2 gap-1 text-[11px]">
                  {LAYER_LABELS.map((layer) => {
                    const available = item.layers[layer.key];
                    return (
                      <div
                        key={layer.key}
                        className={`flex items-center gap-1 ${
                          available ? 'text-[#22C55E]' : 'text-[#6B7280]'
                        }`}
                      >
                        {available ? (
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                        ) : (
                          <MinusCircle className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate">{isAr ? layer.ar : layer.en}</span>
                      </div>
                    );
                  })}
                </div>

                {officialId && (
                  <div className="pt-2.5 border-t border-[#D4AF37]/15 space-y-2.5">
                    {/* Public asset state */}
                    <div className="text-[11px] font-mono-telemetry leading-relaxed">
                      {publishedStatic ? (
                        <span className="text-[#22C55E]">
                          {isAr
                            ? `منشور عاماً (${publishedStatic.kind === 'tiles' ? 'بلاطات' : 'صورة'}): ${publishedStatic.path}`
                            : `Public (${publishedStatic.kind}): ${publishedStatic.path}`}
                        </span>
                      ) : (
                        <span className="text-amber-300">
                          {isAr
                            ? `بانتظار الصورة الحقيقية في public/data/maps/${officialId}.png (.webp)`
                            : `Awaiting public file: public/data/maps/${officialId}.png (.webp)`}
                        </span>
                      )}
                    </div>

                    {previewMeta && (
                      <div className="text-[10px] font-mono-telemetry text-[#38BDF8] truncate">
                        {isAr ? 'معاينة IndexedDB:' : 'IndexedDB preview:'} {previewMeta.fileName}{' '}
                        ({previewMeta.width}×{previewMeta.height} ·{' '}
                        {(previewMeta.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                      </div>
                    )}

                    {/* Preview Upload & Official Filename PNG Export */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#151922] border border-[#D4AF37]/45 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] cursor-pointer flex items-center gap-1.5 transition-colors">
                        <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isAr
                            ? `رفع معاينة ${officialId}`
                            : `Upload ${officialId}`}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/webp,.png,.webp"
                          onChange={(e) => {
                            void handleTerrainPreviewUpload(officialId, e);
                          }}
                          className="sr-only"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => void handleDownloadOfficialPng(officialId)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#11141B] border border-[#D4AF37]/45 text-[11px] font-semibold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center gap-1"
                        title={
                          isAr
                            ? `تنزيل الصورة بالاسم الرسمي ${officialId}.png لرفعها إلى public/data/maps/`
                            : `Download native image as ${officialId}.png`
                        }
                      >
                        <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span className="font-mono-telemetry">{officialId}.png</span>
                      </button>

                      {previewMeta && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleTogglePreviewSession(
                                officialId,
                                !previewMeta.previewEnabled,
                              )
                            }
                            className={`min-h-[36px] px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                              previewMeta.previewEnabled
                                ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                                : 'bg-[#11141B] border-[#D4AF37]/30 text-[#9CA3AF]'
                            }`}
                          >
                            {previewMeta.previewEnabled ? (
                              <Eye className="w-3 h-3" />
                            ) : (
                              <EyeOff className="w-3 h-3" />
                            )}
                            <span>
                              {isAr
                                ? previewMeta.previewEnabled
                                  ? 'مفعّل'
                                  : 'معطّل'
                                : previewMeta.previewEnabled
                                ? 'Active'
                                : 'Paused'}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={isAr ? 'مسح المعاينة' : 'Clear Preview'}
                            onClick={() => void handleClearPreview(officialId)}
                            className="min-h-[36px] px-2 py-1 rounded-lg bg-[#11141B] border border-red-500/35 text-[11px] font-semibold text-red-300 hover:bg-red-950/40 flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>

                    {/* Optional Direct HTTPS CORS-enabled Image URL */}
                    <div className="p-2 rounded-lg bg-[#11141B] border border-[#D4AF37]/20 space-y-1.5">
                      <div className="text-[10px] font-semibold text-[#9CA3AF] flex items-center gap-1">
                        <Globe className="w-3 h-3 text-[#D4AF37]" />
                        <span>
                          {isAr
                            ? 'رابط صورة HTTPS مباشر (يجب أن يدعم CORS):'
                            : 'Direct HTTPS Image URL (CORS-enabled):'}
                        </span>
                      </div>
                      <div className="flex gap-1.5" dir="ltr">
                        <input
                          type="url"
                          value={externalUrlVal}
                          onChange={(e) =>
                            setExternalUrls((prev) => ({
                              ...prev,
                              [officialId]: e.target.value,
                            }))
                          }
                          placeholder={`https://cdn.example.com/${officialId}.png`}
                          className="flex-1 min-w-0 h-8 px-2 rounded bg-[#0A0C10] border border-[#D4AF37]/30 font-mono-telemetry text-[11px] text-[#F5F3EE] placeholder:text-[#6B7280]"
                        />
                        <button
                          type="button"
                          disabled={checkingUrlFor === officialId}
                          onClick={() => void handleApplyExternalCorsUrl(officialId)}
                          className="h-8 px-2.5 rounded bg-[#151922] border border-[#D4AF37]/50 text-[10px] font-bold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] disabled:opacity-50 shrink-0"
                        >
                          {checkingUrlFor === officialId
                            ? '...'
                            : isAr
                            ? 'فحص CORS'
                            : 'Apply'}
                        </button>
                        {externalUrlVal && (
                          <button
                            type="button"
                            onClick={() => void handleClearExternalCorsUrl(officialId)}
                            className="h-8 px-2 rounded bg-[#0A0C10] border border-red-500/35 text-[10px] text-red-300 hover:bg-red-950/40 shrink-0"
                            title={isAr ? 'مسح الرابط' : 'Clear URL'}
                          >
                            ×
                          </button>
                        )}
                      </div>
                      {corsError && (
                        <div className="text-[10px] text-red-300 leading-snug">{corsError}</div>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
