import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Eye,
  EyeOff,
  FileUp,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { parseAndValidateMapSource } from '../services/earthStudioParser';
import type { TranslationMessages } from '../i18n';
import type {
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  PinCategory,
  TacticalPin,
} from '../types';
import { TacticalMapCanvas } from './TacticalMapCanvas';

interface AdminMapStudioProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
  onSaveEarthSource: (source: EarthStudioSource) => Promise<void>;
  onDeleteEarthSource: (sourceId: string) => Promise<void>;
  onSavePin: (pin: TacticalPin) => Promise<void>;
  onDeletePin: (pinId: string) => Promise<void>;
}

const PIN_CATEGORY_OPTIONS: PinCategory[] = ['car', 'gold', 'treasure', 'tactical', 'zone'];

export const AdminMapStudio: React.FC<AdminMapStudioProps> = ({
  t,
  locale,
  games,
  pins,
  earthSources,
  onSaveEarthSource,
  onDeleteEarthSource,
  onSavePin,
  onDeletePin,
}) => {
  const isAr = locale === 'ar';
  const mapControlRef = useRef<{
    zoomIn: () => void;
    zoomOut: () => void;
    resetNorth: () => void;
    fitBounds: (b: { minLng: number; minLat: number; maxLng: number; maxLat: number }) => void;
  } | null>(null);

  const [selectedGameId, setSelectedGameId] = useState(games[2]?.id || games[0]?.id || 'leonida_protocol');
  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0],
    [games, selectedGameId],
  );

  const [subTab, setSubTab] = useState<'studio' | 'merge' | 'pins' | 'layers'>('studio');
  const [placementMode, setPlacementMode] = useState(true);
  const [rawImportPayload, setRawImportPayload] = useState('');
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Pin Configuration Drawer State (Screen 12 Right Panel)
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [pinTitleAr, setPinTitleAr] = useState('');
  const [pinTitleEn, setPinTitleEn] = useState('');
  const [pinCategory, setPinCategory] = useState<PinCategory>('car');
  const [pinLat, setPinLat] = useState<number>(activeGame.defaultMap.lat);
  const [pinLng, setPinLng] = useState<number>(activeGame.defaultMap.lng);
  const [pinSector, setPinSector] = useState('Sector A-1');
  const [pinDescAr, setPinDescAr] = useState('');
  const [pinDescEn, setPinDescEn] = useState('');
  const [flyNonce, setFlyNonce] = useState(1);
  const [pinToast, setPinToast] = useState<string | null>(null);

  const gameSources = useMemo(
    () => earthSources.filter((s) => s.gameId === activeGame.id),
    [earthSources, activeGame.id],
  );

  const gamePins = useMemo(
    () => pins.filter((p) => p.gameId === activeGame.id),
    [pins, activeGame.id],
  );

  const handleGameChange = (newId: string) => {
    setSelectedGameId(newId);
    const nextGame = games.find((g) => g.id === newId);
    if (nextGame) {
      setPinLat(nextGame.defaultMap.lat);
      setPinLng(nextGame.defaultMap.lng);
      setEditingPinId(null);
      setFlyNonce((n) => n + 1);
    }
  };

  const handleMapClick = (lat: number, lng: number) => {
    setPinLat(lat);
    setPinLng(lng);
  };

  const handleLoadPinForEdit = (pin: TacticalPin) => {
    setEditingPinId(pin.id);
    setPinTitleAr(pin.title.ar);
    setPinTitleEn(pin.title.en);
    setPinCategory(pin.category);
    setPinLat(pin.lat);
    setPinLng(pin.lng);
    setPinSector(pin.sectorLabel);
    setPinDescAr(pin.description.ar);
    setPinDescEn(pin.description.en);
    setFlyNonce((n) => n + 1);
  };

  const handleResetPinForm = () => {
    setEditingPinId(null);
    setPinTitleAr('');
    setPinTitleEn('');
    setPinCategory('car');
    setPinLat(activeGame.defaultMap.lat);
    setPinLng(activeGame.defaultMap.lng);
    setPinSector('Sector A-1');
    setPinDescAr('');
    setPinDescEn('');
  };

  const handleSubmitPin = async (status: 'draft' | 'published') => {
    const safeAr = pinTitleAr.trim() || pinTitleEn.trim() || t.map.categories[pinCategory];
    const safeEn = pinTitleEn.trim() || pinTitleAr.trim() || pinCategory.toUpperCase();

    const payload: TacticalPin = {
      id: editingPinId || `pin_${Date.now()}`,
      gameId: activeGame.id,
      title: { ar: safeAr, en: safeEn },
      category: pinCategory,
      lat: Number(pinLat),
      lng: Number(pinLng),
      sectorLabel: pinSector.trim() || 'Sector 01',
      description: {
        ar: pinDescAr.trim() || `${safeAr} — موقع موثق من استوديو المالك.`,
        en: pinDescEn.trim() || `${safeEn} — Verified via Owner Map Studio.`,
      },
      status,
      updatedAt: Date.now(),
    };

    await onSavePin(payload);
    setEditingPinId(payload.id);
    setPinToast(status === 'published' ? t.admin.mapStudio.pinPublished : t.admin.writer.draftSaved);
    setTimeout(() => setPinToast(null), 3500);
  };

  const processImportedText = async (text: string, name: string) => {
    const parsed = parseAndValidateMapSource(text, activeGame.id, name);
    if (!parsed.ok || !parsed.source) {
      setImportStatus({ ok: false, msg: `${t.admin.mapStudio.mergeError} (${parsed.error})` });
      return;
    }
    await onSaveEarthSource(parsed.source);
    setImportStatus({
      ok: true,
      msg: `${t.admin.mapStudio.mergeSuccess}: ${parsed.source.name} (${parsed.source.featureCount})`,
    });
    mapControlRef.current?.fitBounds(parsed.source.bounds);
    setRawImportPayload('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void processImportedText(reader.result, file.name);
        }
      };
      reader.readAsText(file);
    });
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Studio Sub-Navigation & Active Game Selector */}
      <div className="border-b border-[#D4AF37]/20 pb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['studio', t.admin.mapStudio.subtabs.studio],
              ['merge', t.admin.mapStudio.subtabs.mapMerge],
              ['pins', t.admin.mapStudio.subtabs.tacticalPins],
              ['layers', t.admin.mapStudio.subtabs.layers],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                subTab === id
                  ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                  : 'bg-[#11141B] text-[#F5F3EE] border-[#D4AF37]/25 hover:border-[#D4AF37]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeGame.id}
            onChange={(e) => handleGameChange(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-sm font-semibold text-[#F5F3EE]"
          >
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {isAr ? g.title.ar : g.title.en}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setPlacementMode((p) => !p)}
            className={`min-h-[44px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold border flex items-center gap-2 transition-colors ${
              placementMode
                ? 'bg-[#22C55E] text-[#0A0C10] border-[#22C55E]'
                : 'bg-[#151922] text-[#F5F3EE] border-[#D4AF37]/40'
            }`}
          >
            <Crosshair className="w-4 h-4" />
            <span>
              {placementMode
                ? t.admin.mapStudio.disableClickPlace
                : t.admin.mapStudio.enableClickPlace}
            </span>
          </button>
        </div>
      </div>

      {/* Screen 12 Google Earth Studio / KML / GeoJSON Auto-Merge Importer */}
      <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-[#9CA3AF]">{t.admin.mapStudio.dropLabel}</p>
          <label className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-sm font-bold cursor-pointer hover:bg-[#e2be4b] flex items-center justify-center gap-2 whitespace-nowrap shrink-0">
            <FileUp className="w-4 h-4" />
            <span>{t.admin.mapStudio.browseFiles}</span>
            <input
              type="file"
              multiple
              accept=".kml,.geojson,.json,.esp"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        {(subTab === 'merge' || rawImportPayload.length > 0) && (
          <div className="space-y-3 pt-2 border-t border-[#D4AF37]/15">
            <textarea
              rows={4}
              dir="ltr"
              value={rawImportPayload}
              onChange={(e) => setRawImportPayload(e.target.value)}
              placeholder={t.admin.mapStudio.pasteJsonOrKml}
              className="w-full p-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 font-mono-telemetry text-xs text-[#F5F3EE]"
            />
            <button
              type="button"
              onClick={() => processImportedText(rawImportPayload, 'Pasted Earth Source')}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-[#151922] border border-[#D4AF37] text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] transition-colors"
            >
              {t.admin.mapStudio.mergeSource}
            </button>
          </div>
        )}

        {importStatus && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${
              importStatus.ok
                ? 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#22C55E]'
                : 'bg-red-950/50 border-red-500/40 text-red-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{importStatus.msg}</span>
          </div>
        )}
      </div>

      {/* Screen 12 Main Split: Left Satellite Interactive Canvas / Right Pin Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 flex flex-col gap-3">
          {placementMode && (
            <div className="px-4 py-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/40 text-xs text-[#22C55E] flex items-center gap-2">
              <Crosshair className="w-4 h-4 shrink-0" />
              <span>{t.admin.mapStudio.clickToPlace}</span>
            </div>
          )}

          <div className="h-[460px] sm:h-[520px]">
            <TacticalMapCanvas
              locale={locale}
              basemap="satellite"
              is3D={true}
              center={{ lat: pinLat, lng: pinLng, zoom: activeGame.defaultMap.zoom }}
              flyNonce={flyNonce}
              pins={gamePins}
              earthSources={gameSources}
              selectedPinId={editingPinId}
              routeTargetPin={null}
              placementMode={placementMode}
              draftCoords={{
                lat: pinLat,
                lng: pinLng,
                title: isAr
                  ? pinTitleAr || t.map.categories[pinCategory]
                  : pinTitleEn || pinCategory.toUpperCase(),
                category: pinCategory,
              }}
              onSelectPin={(id) => {
                const found = gamePins.find((p) => p.id === id);
                if (found) handleLoadPinForEdit(found);
              }}
              onMapClickCoordinates={handleMapClick}
              mapControlRef={mapControlRef}
            />
          </div>
        </div>

        {/* Right Pin Configuration Panel (Dedicated Track, Zero Overlap) */}
        <aside className="lg:col-span-5 bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
              <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                {t.admin.mapStudio.pinConfig}
              </h3>
              <button
                type="button"
                onClick={handleResetPinForm}
                className="min-h-[44px] px-3 rounded-lg border border-[#D4AF37]/30 text-xs text-[#9CA3AF] hover:text-[#D4AF37] flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.admin.mapStudio.resetPin}</span>
              </button>
            </div>

            {pinToast && (
              <div className="p-3 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/50 text-xs text-[#22C55E]">
                {pinToast}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.pinTitleAr}</span>
                <input
                  type="text"
                  dir="rtl"
                  value={pinTitleAr}
                  onChange={(e) => setPinTitleAr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.pinTitleEn}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={pinTitleEn}
                  onChange={(e) => setPinTitleEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.pinCategory}</span>
                <select
                  value={pinCategory}
                  onChange={(e) => setPinCategory(e.target.value as PinCategory)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
                >
                  {PIN_CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat} value={cat}>
                      {t.map.categories[cat]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.sectorLabel}</span>
                <input
                  type="text"
                  value={pinSector}
                  onChange={(e) => setPinSector(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.latitude}</span>
                <input
                  type="number"
                  step="0.000001"
                  value={pinLat}
                  onChange={(e) => setPinLat(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.longitude}</span>
                <input
                  type="number"
                  step="0.000001"
                  value={pinLng}
                  onChange={(e) => setPinLng(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs text-[#9CA3AF]">
              <span>{isAr ? 'وصف الموقع (عربي)' : 'Location Description (EN)'}</span>
              <textarea
                rows={3}
                value={isAr ? pinDescAr : pinDescEn}
                onChange={(e) =>
                  isAr ? setPinDescAr(e.target.value) : setPinDescEn(e.target.value)
                }
                className="w-full p-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleSubmitPin('draft')}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/45 bg-[#151922] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4 text-[#D4AF37]" />
              <span>{t.admin.mapStudio.savePinDraft}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSubmitPin('published')}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold hover:bg-[#e2be4b] flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{t.admin.mapStudio.publishPin}</span>
            </button>
            {editingPinId && (
              <button
                type="button"
                onClick={async () => {
                  await onDeletePin(editingPinId);
                  handleResetPinForm();
                }}
                className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-red-500/40 text-red-400 hover:bg-red-950/40 flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Merged Earth Studio Layers & Active Pins Management Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-[#F5F3EE]">
            {t.map.earthSources} ({gameSources.length})
          </h3>
          {gameSources.map((src) => (
            <div
              key={src.id}
              className="p-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/20 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => mapControlRef.current?.fitBounds(src.bounds)}
                className="text-start min-w-0 flex-1"
              >
                <div className="text-xs font-mono-telemetry text-[#D4AF37]">
                  {src.format.toUpperCase()} · {src.featureCount} features
                </div>
                <div className="text-sm font-medium text-[#F5F3EE] truncate">{src.name}</div>
              </button>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSaveEarthSource({ ...src, visible: !src.visible })}
                  className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D4AF37]/30 text-[#D4AF37] flex items-center justify-center"
                >
                  {src.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteEarthSource(src.id)}
                  className="min-h-[44px] min-w-[44px] rounded-lg border border-red-500/30 text-red-400 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-[#F5F3EE]">
            {t.admin.mapStudio.subtabs.tacticalPins} ({gamePins.length})
          </h3>
          <div className="max-h-[260px] overflow-y-auto space-y-2 pe-1">
            {gamePins.map((pin) => (
              <div
                key={pin.id}
                className="p-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/20 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => handleLoadPinForEdit(pin)}
                  className="text-start min-w-0 flex-1"
                >
                  <div className="text-xs font-mono-telemetry text-[#D4AF37]">
                    {t.map.categories[pin.category]} · {pin.status}
                  </div>
                  <div className="text-sm font-medium text-[#F5F3EE] truncate">
                    {isAr ? pin.title.ar : pin.title.en}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePin(pin.id)}
                  className="min-h-[44px] min-w-[44px] rounded-lg border border-red-500/30 text-red-400 flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
