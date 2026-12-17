import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Eye,
  EyeOff,
  FileUp,
  Image as ImageIcon,
  Layers,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import { parseAndValidateMapSource } from '../services/earthStudioParser';
import { registerLocalPmtilesFile } from '../services/pmtilesProtocol';
import type {
  CustomMapOverlay,
  EarthStudioSource,
  GameEntry,
  LocaleCode,
  PinCategory,
  SpawnAvailability,
  TacticalPin,
} from '../types';
import { ArmaCatalogImporterPanel } from './ArmaCatalogImporterPanel';
import { ALL_PIN_CATEGORIES, TacticalCategoryIcon } from './TacticalIcons';
import { TacticalMapCanvas } from './TacticalMapCanvas';

interface AdminMapStudioProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  pins: TacticalPin[];
  earthSources: EarthStudioSource[];
  customOverlays: CustomMapOverlay[];
  onSaveEarthSource: (source: EarthStudioSource) => Promise<void>;
  onDeleteEarthSource: (sourceId: string) => Promise<void>;
  onSavePin: (pin: TacticalPin) => Promise<void>;
  onImportPinsBatch: (pins: TacticalPin[]) => Promise<void>;
  onDeletePin: (pinId: string) => Promise<void>;
  onSaveCustomOverlay: (overlay: CustomMapOverlay) => void;
  onDeleteCustomOverlay: (overlayId: string) => void;
}

const AVAILABILITY_OPTIONS: SpawnAvailability[] = ['always', 'night', 'day', 'conditional'];

export const AdminMapStudio: React.FC<AdminMapStudioProps> = ({
  t,
  locale,
  games,
  pins,
  earthSources,
  customOverlays,
  onSaveEarthSource,
  onDeleteEarthSource,
  onSavePin,
  onImportPinsBatch,
  onDeletePin,
  onSaveCustomOverlay,
  onDeleteCustomOverlay,
}) => {
  const isAr = locale === 'ar';
  const mapControlRef = useRef<{
    zoomIn: () => void;
    zoomOut: () => void;
    resetNorth: () => void;
    fitBounds: (b: { minLng: number; minLat: number; maxLng: number; maxLat: number }) => void;
  } | null>(null);

  const [selectedGameId, setSelectedGameId] = useState(
    games[0]?.id || 'gta6_leonida',
  );
  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0],
    [games, selectedGameId],
  );

  const [subTab, setSubTab] = useState<'studio' | 'merge' | 'customMap' | 'pins' | 'armaCatalog'>('studio');
  const [placementMode, setPlacementMode] = useState(true);
  const [rawImportPayload, setRawImportPayload] = useState('');
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Pin Configuration Drawer State
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [pinTitleAr, setPinTitleAr] = useState('');
  const [pinTitleEn, setPinTitleEn] = useState('');
  const [pinCategory, setPinCategory] = useState<PinCategory>('car');
  const [pinLat, setPinLat] = useState<number>(activeGame.defaultMap.lat);
  const [pinLng, setPinLng] = useState<number>(activeGame.defaultMap.lng);
  const [pinSector, setPinSector] = useState('Sector A-1');
  const [pinDescAr, setPinDescAr] = useState('');
  const [pinDescEn, setPinDescEn] = useState('');
  const [spawnAvailability, setSpawnAvailability] = useState<SpawnAvailability>('always');
  const [timingAr, setTimingAr] = useState('متاح دائماً 24/7');
  const [timingEn, setTimingEn] = useState('Always Available 24/7');
  const [respawnAr, setRespawnAr] = useState('كل 15 دقيقة');
  const [respawnEn, setRespawnEn] = useState('Every 15 minutes');
  const [weatherAr, setWeatherAr] = useState('جميع الأحوال الجوية');
  const [weatherEn, setWeatherEn] = useState('Any Weather');
  const [accessAr, setAccessAr] = useState('');
  const [accessEn, setAccessEn] = useState('');
  const [hazardsAr, setHazardsAr] = useState('');
  const [hazardsEn, setHazardsEn] = useState('');
  const [rewardAr, setRewardAr] = useState('');
  const [rewardEn, setRewardEn] = useState('');
  const [pinPreviewImage, setPinPreviewImage] = useState('');

  // Custom Image / PMTiles Overlay State
  const [overlayKind, setOverlayKind] = useState<'image' | 'pmtiles'>('image');
  const [overlayName, setOverlayName] = useState('Custom Game World Map');
  const [overlayUrl, setOverlayUrl] = useState('');
  const [overlayMinLng, setOverlayMinLng] = useState(0);
  const [overlayMinLat, setOverlayMinLat] = useState(0);
  const [overlayMaxLng, setOverlayMaxLng] = useState(1000);
  const [overlayMaxLat, setOverlayMaxLat] = useState(1000);
  const [overlayOpacity, setOverlayOpacity] = useState(0.92);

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

  const activeGameOverlay = useMemo(
    () => customOverlays.find((o) => o.gameId === activeGame.id && o.enabled) || null,
    [customOverlays, activeGame.id],
  );

  const gameOverlays = useMemo(
    () => customOverlays.filter((o) => o.gameId === activeGame.id),
    [customOverlays, activeGame.id],
  );

  const handleGameChange = (newId: string) => {
    setSelectedGameId(newId);
    const nextGame = games.find((g) => g.id === newId);
    if (nextGame) {
      setPinLat(nextGame.defaultMap.lat);
      setPinLng(nextGame.defaultMap.lng);
      setOverlayMinLng(0);
      setOverlayMinLat(0);
      setOverlayMaxLng(1000);
      setOverlayMaxLat(1000);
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
    setSpawnAvailability(pin.spawnTiming.availability);
    setTimingAr(pin.spawnTiming.timingLabel.ar);
    setTimingEn(pin.spawnTiming.timingLabel.en);
    setRespawnAr(pin.spawnTiming.respawnTimer.ar);
    setRespawnEn(pin.spawnTiming.respawnTimer.en);
    setWeatherAr(pin.spawnTiming.weatherCondition.ar);
    setWeatherEn(pin.spawnTiming.weatherCondition.en);
    setAccessAr(pin.guide.accessRoute.ar);
    setAccessEn(pin.guide.accessRoute.en);
    setHazardsAr(pin.guide.hazards.ar);
    setHazardsEn(pin.guide.hazards.en);
    setRewardAr(pin.guide.expectedReward.ar);
    setRewardEn(pin.guide.expectedReward.en);
    setPinPreviewImage(pin.previewImage || '');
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
    setSpawnAvailability('always');
    setTimingAr('متاح دائماً 24/7');
    setTimingEn('Always Available 24/7');
    setRespawnAr('كل 15 دقيقة');
    setRespawnEn('Every 15 minutes');
    setWeatherAr('جميع الأحوال الجوية');
    setWeatherEn('Any Weather');
    setAccessAr('');
    setAccessEn('');
    setHazardsAr('');
    setHazardsEn('');
    setRewardAr('');
    setRewardEn('');
    setPinPreviewImage('');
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
        ar: pinDescAr.trim() || `${safeAr} — موقع سري موثق عبر استوديو Atlas.`,
        en: pinDescEn.trim() || `${safeEn} — Verified secret marker via Atlas Studio.`,
      },
      spawnTiming: {
        availability: spawnAvailability,
        timingLabel: {
          ar: timingAr.trim() || t.map.availabilityLabels[spawnAvailability],
          en: timingEn.trim() || t.map.availabilityLabels[spawnAvailability],
        },
        respawnTimer: {
          ar: respawnAr.trim() || 'كل 15 دقيقة',
          en: respawnEn.trim() || 'Every 15 minutes',
        },
        weatherCondition: {
          ar: weatherAr.trim() || 'جميع الأحوال الجوية',
          en: weatherEn.trim() || 'Any Weather',
        },
      },
      guide: {
        accessRoute: {
          ar: accessAr.trim() || pinDescAr.trim() || 'اتجه إلى الإحداثيات المحددة وافحص المداخل الجانبية.',
          en: accessEn.trim() || pinDescEn.trim() || 'Proceed to the pinned coordinates and inspect side entrances.',
        },
        hazards: {
          ar: hazardsAr.trim() || 'دوريات استطلاع في المحيط.',
          en: hazardsEn.trim() || 'Perimeter patrols in the sector.',
        },
        expectedReward: {
          ar: rewardAr.trim() || 'عتاد نادر ومكافأة استكشاف.',
          en: rewardEn.trim() || 'Rare equipment & discovery reward.',
        },
      },
      previewImage: pinPreviewImage.trim() || undefined,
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
    let importedPinCount = 0;
    if (parsed.importedPins && parsed.importedPins.length > 0) {
      await onImportPinsBatch(parsed.importedPins);
      importedPinCount = parsed.importedPins.length;
    }
    setImportStatus({
      ok: true,
      msg: `${t.admin.mapStudio.mergeSuccess}: ${parsed.source.name} (${parsed.source.featureCount}${
        importedPinCount > 0 ? ` · +${importedPinCount} pins` : ''
      })`,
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

  const handleLocalPmtilesUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const localUri = registerLocalPmtilesFile(file);
    setOverlayKind('pmtiles');
    setOverlayName(file.name);
    setOverlayUrl(localUri);
    e.target.value = '';
  };

  const handleLocalMapImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOverlayKind('image');
        setOverlayName(file.name);
        setOverlayUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveOverlay = () => {
    if (!overlayUrl.trim()) return;
    const nextOverlay: CustomMapOverlay = {
      id: `overlay_${activeGame.id}_${Date.now()}`,
      gameId: activeGame.id,
      name: overlayName.trim() || 'Atlas Custom Map',
      kind: overlayKind,
      sourceUrl: overlayUrl.trim(),
      pmtilesFormat: overlayKind === 'pmtiles' ? 'raster' : undefined,
      bounds: {
        minLng: Number(overlayMinLng),
        minLat: Number(overlayMinLat),
        maxLng: Number(overlayMaxLng),
        maxLat: Number(overlayMaxLat),
      },
      opacity: overlayOpacity,
      enabled: true,
      updatedAt: Date.now(),
    };
    onSaveCustomOverlay(nextOverlay);
    mapControlRef.current?.fitBounds(nextOverlay.bounds);
    setImportStatus({
      ok: true,
      msg: `${t.admin.mapStudio.mergeSuccess}: ${nextOverlay.name}`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Studio Sub-Navigation & Active Game Selector */}
      <div className="border-b border-[#D4AF37]/20 pb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {(
            [
              ['studio', t.admin.mapStudio.subtabs.studio],
              ['merge', t.admin.mapStudio.subtabs.mapMerge],
              ['armaCatalog', isAr ? 'استيراد كتالوج خرائط JSON' : 'Import Maps JSON Catalog'],
              ['customMap', t.admin.mapStudio.subtabs.customMap],
              ['pins', t.admin.mapStudio.subtabs.tacticalPins],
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

      {/* Unified JSON / GeoJSON / KML / Earth Studio Auto-Merge Importer */}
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
              onClick={() => processImportedText(rawImportPayload, 'Imported Map Dataset')}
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

      {/* Arma Reforger Reference Maps JSON Catalog Importer */}
      {(subTab === 'armaCatalog' || subTab === 'merge' || activeGame.id === 'arma_reforger') && (
        <ArmaCatalogImporterPanel locale={locale} />
      )}

      {/* Custom Map Image & Owner PMTiles Archive Binding */}
      {subTab === 'customMap' && (
        <div className="bg-[#11141B] border border-[#D4AF37]/35 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#D4AF37]" />
              <h3 className="font-display text-base font-bold text-[#F5F3EE]">
                {t.admin.mapStudio.customOverlayTitle}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/50 bg-[#0A0C10] text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0A0C10] cursor-pointer flex items-center gap-2 transition-colors">
                <FileUp className="w-4 h-4" />
                <span>{t.admin.mapStudio.uploadPmtilesBtn}</span>
                <input
                  type="file"
                  accept=".pmtiles"
                  onChange={handleLocalPmtilesUpload}
                  className="sr-only"
                />
              </label>
              <label className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/50 bg-[#0A0C10] text-xs font-semibold text-[#F5F3EE] hover:border-[#D4AF37] cursor-pointer flex items-center gap-2 transition-colors">
                <ImageIcon className="w-4 h-4 text-[#D4AF37]" />
                <span>{t.admin.mapStudio.uploadMapImageBtn}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLocalMapImageUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs text-[#9CA3AF]">
              <span>Layer Name</span>
              <input
                type="text"
                value={overlayName}
                onChange={(e) => setOverlayName(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#9CA3AF] sm:col-span-2">
              <span>{t.admin.mapStudio.pmtilesUrlLabel}</span>
              <input
                type="text"
                dir="ltr"
                value={overlayUrl}
                onChange={(e) => setOverlayUrl(e.target.value)}
                placeholder="https://.../gta6-leonida.pmtiles, XYZ {z}/{x}/{y}, or local file"
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <label className="space-y-1 text-xs text-[#9CA3AF]">
              <span>Min X</span>
              <input
                type="number"
                step="10"
                value={overlayMinLng}
                onChange={(e) => setOverlayMinLng(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#9CA3AF]">
              <span>Min Y</span>
              <input
                type="number"
                step="10"
                value={overlayMinLat}
                onChange={(e) => setOverlayMinLat(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#9CA3AF]">
              <span>Max X</span>
              <input
                type="number"
                step="10"
                value={overlayMaxLng}
                onChange={(e) => setOverlayMaxLng(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#9CA3AF]">
              <span>Max Y</span>
              <input
                type="number"
                step="10"
                value={overlayMaxLat}
                onChange={(e) => setOverlayMaxLat(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#9CA3AF]">
              <span>Opacity ({Math.round(overlayOpacity * 100)}%)</span>
              <input
                type="range"
                min="0.2"
                max="1"
                step="0.05"
                value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                className="w-full min-h-[44px] accent-[#D4AF37]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSaveOverlay}
              disabled={!overlayUrl.trim()}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-xs font-bold hover:bg-[#e2be4b] disabled:opacity-45"
            >
              {t.admin.mapStudio.applyOverlayBtn}
            </button>

            {gameOverlays.map((ov) => (
              <div
                key={ov.id}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/35 text-xs"
              >
                <span className="text-[#F5F3EE]">{ov.name}</span>
                <button
                  type="button"
                  onClick={() => onSaveCustomOverlay({ ...ov, enabled: !ov.enabled })}
                  className="min-h-[44px] px-2 text-[#D4AF37]"
                >
                  {ov.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomOverlay(ov.id)}
                  className="min-h-[44px] px-2 text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Split: Left Satellite Interactive Canvas / Right Secret Pin & Guide Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 flex flex-col gap-3">
          {placementMode && (
            <div className="px-4 py-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/40 text-xs text-[#22C55E] flex items-center gap-2">
              <Crosshair className="w-4 h-4 shrink-0" />
              <span>{t.admin.mapStudio.clickToPlace}</span>
            </div>
          )}

          <div className="h-[480px] sm:h-[620px]">
            <TacticalMapCanvas
              locale={locale}
              basemap="satellite"
              timeMode="day"
              showRegions={true}
              is3D={false}
              gameMapImage={activeGame.defaultMap.satelliteImage}
              gameTopoImage={activeGame.defaultMap.topoImage}
              sectors={activeGame.defaultMap.sectors}
              center={{ lat: pinLat, lng: pinLng, zoom: activeGame.defaultMap.zoom }}
              flyNonce={flyNonce}
              pins={gamePins}
              earthSources={gameSources}
              customOverlay={activeGameOverlay}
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

        {/* Right Pin Configuration Panel */}
        <aside className="lg:col-span-5 bg-[#11141B] border border-[#D4AF37]/30 rounded-xl p-5 space-y-4 flex flex-col justify-between max-h-[680px] overflow-y-auto">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/40 text-[#D4AF37] flex items-center justify-center">
                  <TacticalCategoryIcon category={pinCategory} className="w-4 h-4" />
                </span>
                <h3 className="font-display text-base font-bold text-[#F5F3EE]">
                  {t.admin.mapStudio.pinConfig}
                </h3>
              </div>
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
                  {ALL_PIN_CATEGORIES.map((cat) => (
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
                  step="0.5"
                  value={pinLat}
                  onChange={(e) => setPinLat(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.longitude}</span>
                <input
                  type="number"
                  step="0.5"
                  value={pinLng}
                  onChange={(e) => setPinLng(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
                />
              </label>
            </div>

            {/* Spawn Timing & Weather */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#D4AF37]/15">
              <label className="space-y-1 text-xs text-[#9CA3AF] sm:col-span-2">
                <span>{t.admin.mapStudio.availabilityLabel}</span>
                <select
                  value={spawnAvailability}
                  onChange={(e) => setSpawnAvailability(e.target.value as SpawnAvailability)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
                >
                  {AVAILABILITY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {t.map.availabilityLabels[opt]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.timingArLabel}</span>
                <input
                  type="text"
                  dir="rtl"
                  value={timingAr}
                  onChange={(e) => setTimingAr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.timingEnLabel}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={timingEn}
                  onChange={(e) => setTimingEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                />
              </label>

              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.respawnArLabel}</span>
                <input
                  type="text"
                  dir="rtl"
                  value={respawnAr}
                  onChange={(e) => setRespawnAr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.respawnEnLabel}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={respawnEn}
                  onChange={(e) => setRespawnEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                />
              </label>

              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.weatherArLabel}</span>
                <input
                  type="text"
                  dir="rtl"
                  value={weatherAr}
                  onChange={(e) => setWeatherAr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#9CA3AF]">
                <span>{t.admin.mapStudio.weatherEnLabel}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={weatherEn}
                  onChange={(e) => setWeatherEn(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                />
              </label>
            </div>

            {/* Bilingual Secret Access Guide, Hazards & Reward */}
            <div className="space-y-3 pt-2 border-t border-[#D4AF37]/15">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#9CA3AF]">
                  <span>{t.admin.mapStudio.accessArLabel}</span>
                  <textarea
                    rows={2}
                    dir="rtl"
                    value={accessAr}
                    onChange={(e) => setAccessAr(e.target.value)}
                    className="w-full p-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#9CA3AF]">
                  <span>{t.admin.mapStudio.accessEnLabel}</span>
                  <textarea
                    rows={2}
                    dir="ltr"
                    value={accessEn}
                    onChange={(e) => setAccessEn(e.target.value)}
                    className="w-full p-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#9CA3AF]">
                  <span>{t.admin.mapStudio.hazardsArLabel}</span>
                  <input
                    type="text"
                    dir="rtl"
                    value={hazardsAr}
                    onChange={(e) => setHazardsAr(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#9CA3AF]">
                  <span>{t.admin.mapStudio.hazardsEnLabel}</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={hazardsEn}
                    onChange={(e) => setHazardsEn(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#9CA3AF]">
                  <span>{t.admin.mapStudio.rewardArLabel}</span>
                  <input
                    type="text"
                    dir="rtl"
                    value={rewardAr}
                    onChange={(e) => setRewardAr(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#9CA3AF]">
                  <span>{t.admin.mapStudio.rewardEnLabel}</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={rewardEn}
                    onChange={(e) => setRewardEn(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs text-[#F5F3EE]"
                  />
                </label>
              </div>

              <label className="space-y-1 text-xs text-[#9CA3AF] block">
                <span>{isAr ? 'صورة الموقع التوضيحية (اختياري — رابط أو افتراضي للفئة)' : 'Location Photo URL (optional category fallback)'}</span>
                <input
                  type="text"
                  dir="ltr"
                  value={pinPreviewImage}
                  onChange={(e) => setPinPreviewImage(e.target.value)}
                  placeholder="./assets/items/item_rare_vehicle.jpg"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[#D4AF37]/15">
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

      {/* Local Layers & Active Pins Management Lists */}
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
                  className="text-start min-w-0 flex-1 flex items-center gap-2.5"
                >
                  <span className="text-[#D4AF37] shrink-0">
                    <TacticalCategoryIcon category={pin.category} className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-mono-telemetry text-[#D4AF37]">
                      {t.map.categories[pin.category]} · {pin.status}
                    </span>
                    <span className="block text-sm font-medium text-[#F5F3EE] truncate">
                      {isAr ? pin.title.ar : pin.title.en}
                    </span>
                  </span>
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
