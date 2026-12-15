import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { TERRAINS } from '../data/maps';
import { WEAPONS, calculateFiringSolution } from '../data/ballistics';
import {
  TerrainId,
  MapLayerType,
  TileDiagnostics,
  WeaponConfig,
  AppCustomizationSettings,
  MapOverlaySettings,
  WeatherSettings,
  CustomMapMarker,
  CustomMortarConfig,
  WeaponTuning,
  AiSettings,
  WeaponTunings,
  AppExportData,
} from '../types';
import { GameThemeTokens, PlatformLocale, PlatformSearchResult } from '../types';
import { getThemeCssVariables, resolveGameTheme } from '../services/gameThemeService';
import { applyTuningToCharges } from '../services/ballisticsCalculator';
import { StorageService } from '../services/storageService';
import { useStorageConsent, grantStorage, denyStorage } from '../services/storageConsent';
import { flushWidgetLayout } from '../services/widgetLayout';
import { Header } from './Header';
import { TacticalMap } from './TacticalMap';
import { FireControlPanel } from './FireControlPanel';
import { DiagnosticsModal } from './DiagnosticsModal';
import { HelpModal } from './HelpModal';
import { SettingsModal } from './SettingsModal';
import { CustomMarkerModal } from './CustomMarkerModal';
import { WeatherWidget } from './WeatherWidget';
import { ThreeDotMenu } from './ThreeDotMenu';
import { MortarInformationSystem } from './MortarInformationSystem';
import { MobileBottomBar } from './MobileBottomBar';

interface ArmaReforgerWorkspaceProps {
  langOverride?: 'en' | 'ar';
  onLanguageChange?: (lang: 'en' | 'ar') => void;
  platformLang?: PlatformLocale;
  onSelectPlatformLang?: (next: PlatformLocale) => void;
  themeTokens?: GameThemeTokens;
  externalTerrainId?: TerrainId;
  onTerrainChange?: (id: TerrainId) => void;
  focusRequest?: { x: number; z: number; seq: number } | null;
  onSearchItemsChange?: (items: PlatformSearchResult[]) => void;
  onBack?: () => void;
  onOpenGameHub?: () => void;
}

export const ArmaReforgerWorkspace: React.FC<ArmaReforgerWorkspaceProps> = ({
  langOverride,
  onLanguageChange,
  platformLang,
  onSelectPlatformLang,
  themeTokens: externalThemeTokens,
  externalTerrainId,
  onTerrainChange,
  focusRequest,
  onSearchItemsChange,
  onBack,
  onOpenGameHub,
}) => {
  // 1. Persistent Storage State (Isolated strictly to arma_reforger_fcs_* keys)
  const [settings, setSettings] = useState<AppCustomizationSettings>(() => StorageService.loadSettings());
  const [overlays, setOverlays] = useState<MapOverlaySettings>(() => StorageService.loadOverlays());
  const [weather, setWeather] = useState<WeatherSettings>(() => StorageService.loadWeather());
  const [customMarkers, setCustomMarkers] = useState<CustomMapMarker[]>(() => StorageService.loadMarkers());
  const [customMortars, setCustomMortars] = useState<CustomMortarConfig[]>(() => StorageService.loadCustomMortars());
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => StorageService.loadAi());
  const handleUpdateAi = useCallback((patch: Partial<AiSettings>) => {
    setAiSettings((prev) => {
      const next = { ...prev, ...patch };
      StorageService.saveAi(next);
      return next;
    });
  }, []);
  const [tunings, setTunings] = useState<WeaponTunings>(() => StorageService.loadTunings());

  // Sync external language override if changed from outer shell
  useEffect(() => {
    if (langOverride && langOverride !== settings.language) {
      setSettings((prev) => {
        const next = { ...prev, language: langOverride };
        StorageService.saveSettings(next);
        return next;
      });
    }
  }, [langOverride, settings.language]);

  // Permission to save data in this browser (nothing is written until the user allows it)
  const storageConsent = useStorageConsent();
  const handleSetStorage = useCallback(
    (allow: boolean) => {
      if (allow) {
        grantStorage();
        StorageService.saveSettings(settings);
        StorageService.saveOverlays(overlays);
        StorageService.saveWeather(weather);
        StorageService.saveMarkers(customMarkers);
        StorageService.saveCustomMortars(customMortars);
        StorageService.saveTunings(tunings);
        StorageService.saveAi(aiSettings);
        flushWidgetLayout();
      } else {
        denyStorage();
      }
    },
    [settings, overlays, weather, customMarkers, customMortars, tunings, aiSettings],
  );

  // 2. Modals & Menu State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isThreeDotOpen, setIsThreeDotOpen] = useState(false);
  const [isMarkerModalOpen, setIsMarkerModalOpen] = useState(false);
  const [markerModalCoords, setMarkerModalCoords] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isMortarInfoOpen, setIsMortarInfoOpen] = useState(false);
  const [fitMissionTrigger, setFitMissionTrigger] = useState<number>(0);
  const [isRulerActive, setIsRulerActive] = useState<boolean>(false);

  // 3. Operational Map & Weapon State (auto-restored & silently persisted in localStorage)
  const [savedMission] = useState(() => StorageService.loadMissionState());
  const initialTerrainId: TerrainId = externalTerrainId || savedMission?.terrainId || 'everon';

  const [activeTerrainId, setActiveTerrainId] = useState<TerrainId>(initialTerrainId);
  const [activeLayer, setActiveLayer] = useState<MapLayerType>(() => {
    const layer = savedMission?.activeLayer || 'topo';
    return initialTerrainId === 'kolguyev' && layer === 'drawn' ? 'topo' : layer;
  });

  const [customMortarWeaponsSeed] = useState<WeaponConfig[]>(() => {
    const customs: WeaponConfig[] = customMortars.map((cm) => {
      const base = cm.milsPerCircle === 6000 ? WEAPONS[1] : WEAPONS[0];
      return {
        id: cm.id,
        name: cm.name,
        shortName: cm.shortName,
        faction: cm.milsPerCircle === 6000 ? 'Soviet Army' : 'US Army',
        caliber: cm.caliber,
        milSystem: cm.milSystem,
        milsPerCircle: cm.milsPerCircle,
        minElevation: cm.minElevation,
        maxElevation: cm.maxElevation,
        minElevationDeg: cm.minElevationDeg,
        maxElevationDeg: cm.maxElevationDeg,
        verificationStatus: cm.verificationStatus,
        sourceInfo: cm.sourceInfo,
        description: cm.description,
        charges: base.charges,
        ammunition: base.ammunition,
      };
    });
    return [...WEAPONS, ...customs];
  });

  const [selectedWeapon, setSelectedWeapon] = useState<WeaponConfig>(() => {
    if (savedMission?.weaponId) {
      const match = customMortarWeaponsSeed.find((w) => w.id === savedMission.weaponId);
      if (match) return match;
    }
    return WEAPONS[0];
  });
  const [selectedAmmoId, setSelectedAmmoId] = useState<string>(() => {
    if (savedMission?.ammoId) return savedMission.ammoId;
    return WEAPONS[0].ammunition?.[0]?.id || 'M821_HE';
  });
  const [selectedCharge, setSelectedCharge] = useState<number>(() =>
    savedMission ? savedMission.charge : -1,
  );
  const [reloadTrigger, setReloadTrigger] = useState<number>(0);
  const [terrainNotice, setTerrainNotice] = useState<string | null>(null);

  const currentTerrain = TERRAINS[activeTerrainId];

  const [gunPos, setGunPos] = useState<{ x: number; z: number; alt: number }>(() => {
    if (
      savedMission &&
      savedMission.gunPos.x >= 0 &&
      savedMission.gunPos.x <= TERRAINS[initialTerrainId].worldSize &&
      savedMission.gunPos.z >= 0 &&
      savedMission.gunPos.z <= TERRAINS[initialTerrainId].worldSize
    ) {
      return savedMission.gunPos;
    }
    return {
      x: TERRAINS[initialTerrainId].defaultWeapon[0],
      z: TERRAINS[initialTerrainId].defaultWeapon[1],
      alt: 65,
    };
  });

  const [targetPos, setTargetPos] = useState<{ x: number; z: number; alt: number }>(() => {
    if (
      savedMission &&
      savedMission.targetPos.x >= 0 &&
      savedMission.targetPos.x <= TERRAINS[initialTerrainId].worldSize &&
      savedMission.targetPos.z >= 0 &&
      savedMission.targetPos.z <= TERRAINS[initialTerrainId].worldSize
    ) {
      return savedMission.targetPos;
    }
    return {
      x: TERRAINS[initialTerrainId].defaultTarget[0],
      z: TERRAINS[initialTerrainId].defaultTarget[1],
      alt: 72,
    };
  });

  const [diagnostics, setDiagnostics] = useState<TileDiagnostics>({
    terrainId: initialTerrainId,
    urlTemplate: currentTerrain.layers.topo,
    currentZoom: 2,
    loadedCount: 0,
    failedCount: 0,
    lastError: null,
    isReachable: null,
    pingMs: null,
    httpStatus: null,
  });

  // Silent automatic persistence of Arma calculator & map positions in localStorage
  useEffect(() => {
    if (storageConsent === 'denied') return;
    StorageService.saveMissionState({
      terrainId: activeTerrainId,
      activeLayer,
      weaponId: selectedWeapon.id,
      ammoId: selectedAmmoId,
      charge: selectedCharge,
      gunPos,
      targetPos,
    });
  }, [
    storageConsent,
    activeTerrainId,
    activeLayer,
    selectedWeapon.id,
    selectedAmmoId,
    selectedCharge,
    gunPos,
    targetPos,
  ]);

  const allWeapons: WeaponConfig[] = useMemo(() => {
    if (customMortars.length === 0) return WEAPONS;

    const convertedCustoms: WeaponConfig[] = customMortars.map((cm) => {
      const base = cm.milsPerCircle === 6000 ? WEAPONS[1] : WEAPONS[0];
      return {
        id: cm.id,
        name: cm.name,
        shortName: cm.shortName,
        faction: cm.milsPerCircle === 6000 ? 'Soviet Army' : 'US Army',
        caliber: cm.caliber,
        milSystem: cm.milSystem,
        milsPerCircle: cm.milsPerCircle,
        minElevation: cm.minElevation,
        maxElevation: cm.maxElevation,
        minElevationDeg: cm.minElevationDeg,
        maxElevationDeg: cm.maxElevationDeg,
        verificationStatus: cm.verificationStatus,
        sourceInfo: cm.sourceInfo,
        description: cm.description,
        charges: base.charges,
        ammunition: base.ammunition,
      };
    });

    return [...WEAPONS, ...convertedCustoms];
  }, [customMortars]);

  const handleUpdateSettings = useCallback(
    (partial: Partial<AppCustomizationSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...partial };
        StorageService.saveSettings(next);
        if (partial.language && onLanguageChange) {
          onLanguageChange(partial.language);
        }
        return next;
      });
    },
    [onLanguageChange],
  );

  const handleUpdateOverlays = useCallback((partial: Partial<MapOverlaySettings>) => {
    setOverlays((prev) => {
      const next = { ...prev, ...partial };
      StorageService.saveOverlays(next);
      return next;
    });
  }, []);

  const handleUpdateWeather = useCallback((partial: Partial<WeatherSettings>) => {
    setWeather((prev) => {
      const next = { ...prev, ...partial };
      StorageService.saveWeather(next);
      return next;
    });
  }, []);

  const handleAddMarker = useCallback((marker: CustomMapMarker) => {
    setCustomMarkers((prev) => {
      const next = [...prev, marker];
      StorageService.saveMarkers(next);
      return next;
    });
  }, []);

  const handleDeleteMarker = useCallback((id: string) => {
    setCustomMarkers((prev) => {
      const next = prev.filter((m) => m.id !== id);
      StorageService.saveMarkers(next);
      return next;
    });
  }, []);

  const handleAddMortar = useCallback((mortar: CustomMortarConfig) => {
    setCustomMortars((prev) => {
      const next = [...prev, mortar];
      StorageService.saveCustomMortars(next);
      return next;
    });
  }, []);

  const handleDeleteMortar = useCallback((id: string) => {
    setCustomMortars((prev) => {
      const next = prev.filter((m) => m.id !== id);
      StorageService.saveCustomMortars(next);
      return next;
    });
  }, []);

  const handleUpdateTuning = useCallback((weaponId: string, tuning: WeaponTuning | null) => {
    setTunings((prev) => {
      const next = { ...prev };
      if (!tuning || (tuning.rangeScalePct === 0 && tuning.elevationOffsetMils === 0)) delete next[weaponId];
      else next[weaponId] = tuning;
      StorageService.saveTunings(next);
      return next;
    });
  }, []);

  const handleImportBackup = useCallback((backup: AppExportData) => {
    if (backup.settings) {
      setSettings(backup.settings);
      StorageService.saveSettings(backup.settings);
    }
    if (backup.overlaySettings) {
      setOverlays(backup.overlaySettings);
      StorageService.saveOverlays(backup.overlaySettings);
    }
    if (backup.weatherSettings) {
      setWeather(backup.weatherSettings);
      StorageService.saveWeather(backup.weatherSettings);
    }
    if (backup.customMarkers) {
      setCustomMarkers(backup.customMarkers);
      StorageService.saveMarkers(backup.customMarkers);
    }
    if (backup.weaponTunings) {
      setTunings(backup.weaponTunings);
      StorageService.saveTunings(backup.weaponTunings);
    }
    if (backup.customMortars) {
      setCustomMortars(backup.customMortars);
      StorageService.saveCustomMortars(backup.customMortars);
    }
  }, []);

  const handleResetSection = useCallback((section: 'appearance' | 'map' | 'mortar' | 'language' | 'all' | 'userData' | 'factory' | 'visibility') => {
    if (section === 'appearance') {
      setSettings((prev) => StorageService.resetAppearance(prev));
    } else if (section === 'map') {
      setOverlays(StorageService.resetMapDisplay());
    } else if (section === 'mortar') {
      setSettings((prev) => StorageService.resetMortarDisplay(prev));
    } else if (section === 'language') {
      setSettings((prev) => StorageService.resetLanguage(prev));
    } else if (section === 'all') {
      setSettings(StorageService.resetAllSettings());
      setOverlays(StorageService.resetMapDisplay());
      setWeather(StorageService.loadWeather());
      setTunings({});
    } else if (section === 'userData') {
      const { markers, mortars } = StorageService.clearUserData();
      setCustomMarkers(markers);
      setCustomMortars(mortars);
    } else if (section === 'visibility') {
      setSettings((prev) => StorageService.resetVisibility(prev));
    } else if (section === 'factory') {
      StorageService.factoryReset();
      setSettings(StorageService.loadSettings());
      setOverlays(StorageService.loadOverlays());
      setWeather(StorageService.loadWeather());
      setCustomMarkers([]);
      setCustomMortars([]);
      setTunings({});
      setAiSettings(StorageService.loadAi());
    }
  }, []);

  const handleQuickMapOnly = useCallback(() => {
    setSettings((prev) => StorageService.setMapOnly(prev));
  }, []);

  const handleQuickShowAll = useCallback(() => {
    setSettings((prev) => StorageService.setShowAll(prev));
  }, []);

  const handleQuickRestoreDefault = useCallback(() => {
    setSettings((prev) => StorageService.resetVisibility(prev));
  }, []);

  const handleFitMission = useCallback(() => {
    setFitMissionTrigger((v) => v + 1);
  }, []);

  const toggleLang = useCallback(() => {
    const nextLang = settings.language === 'en' ? 'ar' : 'en';
    handleUpdateSettings({ language: nextLang });
  }, [settings.language, handleUpdateSettings]);

  const handleSelectWeapon = useCallback((weapon: WeaponConfig) => {
    setSelectedWeapon(weapon);
    setSelectedCharge(-1);
    if (weapon.ammunition && weapon.ammunition.length > 0) {
      setSelectedAmmoId(weapon.ammunition[0].id);
    }
  }, []);

  const handleSelectTerrain = useCallback((id: TerrainId) => {
    setActiveTerrainId(id);
    onTerrainChange?.(id);
    const newTerrain = TERRAINS[id];

    const gunInside = gunPos.x >= 0 && gunPos.x <= newTerrain.worldSize && gunPos.z >= 0 && gunPos.z <= newTerrain.worldSize;
    const targetInside = targetPos.x >= 0 && targetPos.x <= newTerrain.worldSize && targetPos.z >= 0 && targetPos.z <= newTerrain.worldSize;

    if (!gunInside || !targetInside) {
      setGunPos({
        x: newTerrain.defaultWeapon[0],
        z: newTerrain.defaultWeapon[1],
        alt: 50,
      });
      setTargetPos({
        x: newTerrain.defaultTarget[0],
        z: newTerrain.defaultTarget[1],
        alt: 60,
      });
      setTerrainNotice('Markers repositioned within new terrain bounds');
      setTimeout(() => setTerrainNotice(null), 3500);
    }

    if (id === 'kolguyev' && activeLayer === 'drawn') {
      setActiveLayer('topo');
    }
  }, [activeLayer, gunPos.x, gunPos.z, onTerrainChange, targetPos.x, targetPos.z]);

  // Sync external terrain selection from Game Hub Drawer
  useEffect(() => {
    if (externalTerrainId && externalTerrainId !== activeTerrainId) {
      handleSelectTerrain(externalTerrainId);
    }
  }, [externalTerrainId, activeTerrainId, handleSelectTerrain]);

  // Publish POIs & tactical markers to Top Bar Quick Search
  useEffect(() => {
    if (!onSearchItemsChange) return;
    const poiItems: PlatformSearchResult[] = currentTerrain.pois.map((p, idx) => ({
      id: `poi_${currentTerrain.id}_${idx}`,
      title: settings.language === 'ar' && p.nameAr ? `${p.nameAr} (${p.name})` : p.name,
      subtitle: `${currentTerrain.name} · ${p.kind}`,
      x: p.x,
      z: p.z,
      kind: 'poi',
    }));
    const markerItems: PlatformSearchResult[] = customMarkers.map((m) => ({
      id: `tac_${m.id}`,
      title: m.name,
      subtitle: `${currentTerrain.name} · ${m.category}`,
      x: m.x,
      z: m.z,
      kind: 'tactical_marker',
    }));
    onSearchItemsChange([...markerItems, ...poiItems]);
  }, [currentTerrain, customMarkers, settings.language, onSearchItemsChange]);

  const handleDiagnosticsUpdate = useCallback((partial: Partial<TileDiagnostics>) => {
    setDiagnostics((prev) => ({ ...prev, ...partial }));
  }, []);

  const solution = useMemo(() => {
    return calculateFiringSolution(selectedWeapon, gunPos, targetPos, selectedCharge, selectedAmmoId, tunings[selectedWeapon.id]);
  }, [selectedWeapon, gunPos, targetPos, selectedCharge, selectedAmmoId, tunings]);

  const activeAmmo = selectedWeapon.ammunition?.find((a) => a.id === selectedAmmoId) || selectedWeapon.ammunition?.[0];
  const activeCharges = activeAmmo ? activeAmmo.charges : selectedWeapon.charges;
  const tunedCharges = applyTuningToCharges(selectedWeapon, activeCharges, tunings[selectedWeapon.id]);
  const currentChargeObj = tunedCharges.find((c) => c.charge === solution.charge) || tunedCharges[0];
  const chargeMinRange = currentChargeObj?.minRange || 0;
  const chargeMaxRange = currentChargeObj?.maxRange || 0;

  const handleRetry = useCallback(() => {
    setReloadTrigger((v) => v + 1);
  }, []);

  const [mobileTab, setMobileTab] = useState<'map' | 'calc'>('map');
  const [placementMode, setPlacementMode] = useState<'none' | 'gun' | 'target' | 'marker'>('none');
  const [historyStack, setHistoryStack] = useState<Array<{ gun: { x: number; z: number; alt: number }; target: { x: number; z: number; alt: number } }>>([]);
  const lastPosBeforeChangeRef = React.useRef<{ gun: { x: number; z: number; alt: number }; target: { x: number; z: number; alt: number } } | null>(null);

  const handleCommitPosition = useCallback(() => {
    setHistoryStack((prev) => [
      ...prev.slice(-19),
      lastPosBeforeChangeRef.current || { gun: { ...gunPos }, target: { ...targetPos } },
    ]);
    lastPosBeforeChangeRef.current = null;
  }, [gunPos, targetPos]);

  const handleUndo = useCallback(() => {
    setHistoryStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setGunPos(last.gun);
      setTargetPos(last.target);
      return prev.slice(0, prev.length - 1);
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo]);

  const handleOpenMarkerModal = useCallback((coords: { x: number; z: number }) => {
    setMarkerModalCoords(coords);
    setIsMarkerModalOpen(true);
  }, []);

  const themeClass = settings.theme === 'night_ops'
    ? 'theme-night-ops'
    : settings.theme === 'forest_slate'
    ? 'theme-forest'
    : settings.theme === 'desert_camo'
    ? 'theme-desert'
    : settings.theme === 'high_contrast'
    ? 'theme-high-contrast'
    : 'theme-dark-tactical';

  const isAr = settings.language === 'ar';

  useEffect(() => {
    document.documentElement.lang = settings.language;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [settings.language, isAr]);

  const armaTheme = useMemo(
    () =>
      externalThemeTokens ||
      resolveGameTheme({
        id: 'arma_reforger',
        mode: 'tactical_fcs',
        accentColor: '#38bdf8',
        themePreset: 'arma_tactical',
      }),
    [externalThemeTokens],
  );
  const armaThemeVars = useMemo(() => getThemeCssVariables(armaTheme), [armaTheme]);

  return (
    <div
      style={armaThemeVars}
      className={`flex flex-col flex-1 min-h-0 h-full w-full overflow-hidden bg-[#0B1018] font-sans ${themeClass}`}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {settings.visibility.showHeader && (
        <Header
          terrains={TERRAINS}
          activeTerrainId={activeTerrainId}
          onSelectTerrain={handleSelectTerrain}
          solution={solution}
          selectedWeapon={selectedWeapon}
          lang={settings.language}
          visibility={settings.visibility}
          onBack={onBack}
          onOpenGameHub={onOpenGameHub}
        />
      )}

      {settings.visibility.showMobileTabs && (
        <div className="lg:hidden flex items-center justify-between bg-[#101826] border-b border-white/10 px-3 py-1.5 shrink-0 z-20">
          <div className="flex bg-[#0B1018] p-0.5 rounded-lg border border-white/10">
            <button
              onClick={() => setMobileTab('map')}
              className={`px-3 py-1 text-xs font-bold rounded transition-all ${
                isAr ? 'font-sans' : 'font-mono'
              } ${
                mobileTab === 'map'
                  ? 'bg-amber-400 text-[#0B1018] shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isAr ? 'الخارطة التكتيكية' : 'Tactical Map'}
            </button>
            <button
              onClick={() => setMobileTab('calc')}
              className={`px-3 py-1 text-xs font-bold rounded transition-all ${
                isAr ? 'font-sans' : 'font-mono'
              } ${
                mobileTab === 'calc'
                  ? 'bg-amber-400 text-[#0B1018] shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {isAr ? 'الحاسبة والحل' : 'Calculator & Sol'}
            </button>
          </div>

          {settings.visibility.showLiveSolutionPill && (
            <div
              onClick={() => setMobileTab('calc')}
              className="flex items-center gap-2 cursor-pointer font-mono tabular-nums text-[11px] bg-[#0B1018]/90 px-2.5 py-1 rounded-md border border-white/10 hover:border-amber-400/50"
            >
              <span className="text-amber-400 font-bold">AZ: {solution.azimuthMils}</span>
              <span className="text-slate-600">|</span>
              <span className="text-emerald-400 font-bold">
                EL: {solution.elevationDeg !== null ? `${solution.elevationDeg.toFixed(1)}°` : '---'}
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-300">Ring {solution.charge}</span>
            </div>
          )}
        </div>
      )}

      <ThreeDotMenu
        isOpen={isThreeDotOpen}
        onToggle={() => setIsThreeDotOpen((v) => !v)}
        onClose={() => setIsThreeDotOpen(false)}
        mode="tactical_fcs"
        gameName="Arma Reforger"
        themeTokens={armaTheme}
        platformLang={platformLang || settings.language}
        onSelectPlatformLang={onSelectPlatformLang}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onQuickMapOnly={handleQuickMapOnly}
        onQuickShowAll={handleQuickShowAll}
        onQuickRestoreDefault={handleQuickRestoreDefault}
        onOpenFullSettings={() => setIsSettingsOpen(true)}
        onToggleFcs={() => handleUpdateSettings({ fcsPanelOpen: !settings.fcsPanelOpen })}
        isFcsOpen={settings.fcsPanelOpen}
        onToggleWeather={() => handleUpdateSettings({ weatherPanelOpen: !settings.weatherPanelOpen })}
        isWeatherOpen={settings.weatherPanelOpen}
        onToggleRuler={() => setIsRulerActive((v) => !v)}
        isRulerActive={isRulerActive}
        onFitMission={handleFitMission}
        onToggleLang={toggleLang}
        onOpenMortarInfo={() => setIsMortarInfoOpen(true)}
        onOpenDiagnostics={() => setIsDiagnosticsOpen(true)}
        onOpenHelp={() => setIsHelpOpen(true)}
        failedTiles={diagnostics.failedCount}
        overlays={overlays}
        onUpdateOverlays={handleUpdateOverlays}
        storageAllowed={storageConsent !== 'denied'}
        onSetStorage={handleSetStorage}
        lang={settings.language}
      />

      <div
        className={`flex-1 flex min-h-0 overflow-hidden relative ${
          settings.panelPosition === 'left' ? 'flex-col lg:flex-row-reverse' : 'flex-col lg:flex-row'
        }`}
      >
        <div className="flex-1 h-full relative block">
          <TacticalMap
            terrain={currentTerrain}
            activeLayer={activeLayer}
            onLayerChange={setActiveLayer}
            gunPos={gunPos}
            targetPos={targetPos}
            onGunChange={(newGun) => {
              if (!lastPosBeforeChangeRef.current) {
                lastPosBeforeChangeRef.current = { gun: { ...gunPos }, target: { ...targetPos } };
              }
              setGunPos(newGun);
            }}
            onTargetChange={(newTarget) => {
              if (!lastPosBeforeChangeRef.current) {
                lastPosBeforeChangeRef.current = { gun: { ...gunPos }, target: { ...targetPos } };
              }
              setTargetPos(newTarget);
            }}
            placementMode={placementMode}
            onSetPlacementMode={setPlacementMode}
            onCommitPosition={handleCommitPosition}
            isRulerActive={isRulerActive}
            onSetRulerActive={setIsRulerActive}
            chargeMinRange={chargeMinRange}
            chargeMaxRange={chargeMaxRange}
            inRange={solution.inRange}
            onDiagnosticsUpdate={handleDiagnosticsUpdate}
            reloadTrigger={reloadTrigger}
            onRetry={handleRetry}
            terrainNotice={terrainNotice}
            overlays={overlays}
            settings={settings}
            customMarkers={customMarkers}
            onAddCustomMarker={handleAddMarker}
            onDeleteCustomMarker={handleDeleteMarker}
            onOpenMarkerModal={handleOpenMarkerModal}
            weather={weather}
            onToggleWeather={() => handleUpdateSettings({ weatherPanelOpen: !settings.weatherPanelOpen })}
            onHideCompass={() => handleUpdateOverlays({ showCompass: false })}
            lang={settings.language}
            fitMissionTrigger={fitMissionTrigger}
            focusRequest={focusRequest}
          />

          {settings.weatherPanelOpen && (
            <div className="absolute top-16 right-3 sm:right-4 z-[1001] animate-in fade-in slide-in-from-top-2 duration-150">
              <WeatherWidget
                weather={weather}
                onChange={handleUpdateWeather}
                onClose={() => handleUpdateSettings({ weatherPanelOpen: false })}
                lang={settings.language}
              />
            </div>
          )}

          <MobileBottomBar
            solution={solution}
            selectedWeapon={selectedWeapon}
            selectedCharge={selectedCharge}
            onSelectCharge={setSelectedCharge}
            weapons={allWeapons}
            onSelectWeapon={handleSelectWeapon}
            gunPos={gunPos}
            targetPos={targetPos}
            onGunChange={setGunPos}
            onTargetChange={setTargetPos}
            terrain={currentTerrain}
            activeLayer={activeLayer}
            onLayerChange={setActiveLayer}
            placementMode={placementMode === 'marker' ? 'none' : placementMode}
            onSetPlacementMode={(m) => setPlacementMode(m)}
            canUndo={historyStack.length > 0}
            onUndo={handleUndo}
            onFitMission={handleFitMission}
            onToggleFullPanel={() => setMobileTab((t) => (t === 'calc' ? 'map' : 'calc'))}
            isFullPanelOpen={mobileTab === 'calc'}
            weather={weather}
            lang={settings.language}
          />
        </div>

        {settings.fcsPanelOpen && (
          <div
            style={{ width: `${settings.panelWidth}px` }}
            className="w-full h-full shrink-0 z-10 shadow-2xl transition-all duration-200 hidden lg:flex"
          >
            <FireControlPanel
              terrain={currentTerrain}
              weapons={allWeapons}
              selectedWeapon={selectedWeapon}
              onSelectWeapon={handleSelectWeapon}
              selectedAmmoId={selectedAmmoId}
              onSelectAmmo={setSelectedAmmoId}
              tuning={tunings[selectedWeapon.id]}
              aiSettings={aiSettings}
              weather={weather}
              selectedCharge={selectedCharge}
              onSelectCharge={setSelectedCharge}
              gunPos={gunPos}
              targetPos={targetPos}
              onGunChange={(newGun) => {
                handleCommitPosition();
                setGunPos(newGun);
              }}
              onTargetChange={(newTarget) => {
                handleCommitPosition();
                setTargetPos(newTarget);
              }}
              solution={solution}
              lang={settings.language}
            />
          </div>
        )}

        {mobileTab === 'calc' && (
          <div className="lg:hidden fixed inset-0 z-[1050] bg-[#0B1018]/85 backdrop-blur-sm flex flex-col justify-end animate-in fade-in duration-200">
            <div className="bg-[#0B1018] border-t border-white/15 h-[88vh] max-h-[88vh] flex flex-col rounded-t-2xl shadow-2xl overflow-hidden pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
              <div className="h-12 bg-[#101826] border-b border-white/10 px-4 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <h3
                    className={`text-xs font-bold text-white ${
                      isAr ? 'font-sans' : 'font-mono tracking-wider uppercase'
                    }`}
                  >
                    {isAr ? 'حاسبة الرماية الشاملة' : 'Fire Control Center'}
                  </h3>
                </div>
                <button
                  onClick={() => setMobileTab('map')}
                  className="px-3 py-1 rounded-lg bg-amber-400 text-[#0B1018] font-bold text-xs hover:bg-amber-300 transition-all flex items-center gap-1 cursor-pointer"
                >
                  <span>{isAr ? 'العودة للخريطة' : 'Back to Map'}</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto">
                <FireControlPanel
                  terrain={currentTerrain}
                  weapons={allWeapons}
                  selectedWeapon={selectedWeapon}
                  onSelectWeapon={handleSelectWeapon}
                  selectedAmmoId={selectedAmmoId}
                  onSelectAmmo={setSelectedAmmoId}
                  tuning={tunings[selectedWeapon.id]}
                  aiSettings={aiSettings}
                  weather={weather}
                  selectedCharge={selectedCharge}
                  onSelectCharge={setSelectedCharge}
                  gunPos={gunPos}
                  targetPos={targetPos}
                  onGunChange={(newGun) => {
                    handleCommitPosition();
                    setGunPos(newGun);
                  }}
                  onTargetChange={(newTarget) => {
                    handleCommitPosition();
                    setTargetPos(newTarget);
                  }}
                  solution={solution}
                  lang={settings.language}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        overlays={overlays}
        onUpdateOverlays={handleUpdateOverlays}
        weather={weather}
        onUpdateWeather={handleUpdateWeather}
        customMarkers={customMarkers}
        onAddMarker={handleAddMarker}
        onDeleteMarker={handleDeleteMarker}
        customMortars={customMortars}
        tunableWeapons={allWeapons}
        aiSettings={aiSettings}
        onUpdateAi={handleUpdateAi}
        tunings={tunings}
        onUpdateTuning={handleUpdateTuning}
        onAddMortar={handleAddMortar}
        onDeleteMortar={handleDeleteMortar}
        onImportBackup={handleImportBackup}
        onResetSection={handleResetSection}
        onQuickMapOnly={handleQuickMapOnly}
        onQuickShowAll={handleQuickShowAll}
        onQuickRestoreDefault={handleQuickRestoreDefault}
        onOpenMortarInfo={() => setIsMortarInfoOpen(true)}
      />

      <CustomMarkerModal
        isOpen={isMarkerModalOpen}
        onClose={() => setIsMarkerModalOpen(false)}
        onSave={handleAddMarker}
        defaultCoords={markerModalCoords}
        lang={settings.language}
      />

      <DiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
        diagnostics={diagnostics}
        terrain={currentTerrain}
        activeLayer={activeLayer}
        onRetry={handleRetry}
      />

      <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

      {isMortarInfoOpen && (
        <div
          className="fixed inset-0 z-[1060] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto animate-in fade-in duration-150"
          onClick={() => setIsMortarInfoOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] overflow-hidden rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <MortarInformationSystem
              currentWeapon={selectedWeapon}
              onSelectWeapon={handleSelectWeapon}
              availableWeapons={allWeapons}
              lang={settings.language}
              onClose={() => setIsMortarInfoOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
