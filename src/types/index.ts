export type TerrainId = 'everon' | 'arland' | 'kolguyev';

export type MapLayerType = 'topo' | 'sat' | 'drawn';

export interface TerrainPOI {
  name: string;
  nameAr?: string; // Arabic spelling of the (English/French) name, shown when the map language is Arabic
  x: number; // game meters easting [0..worldSize]
  z: number; // game meters northing [0..worldSize]
  kind: 'capital' | 'town' | 'village' | 'landmark' | 'military' | 'hill' | 'bay';
  elevation?: number;
  tier?: 1 | 2 | 3;
}

export interface TerrainConfig {
  id: TerrainId;
  name: string;
  worldSize: number; // in meters (e.g. 12800 or 4096)
  tileSize: number;
  minZoom: number;
  maxNativeZoom: number;
  maxZoom: number;
  version: number;
  defaultCenter: [number, number]; // [x, z] in meters
  defaultWeapon: [number, number];
  defaultTarget: [number, number];
  layers: {
    topo: string;
    sat?: string;
    drawn?: string;
  };
  layerZoomLimits?: {
    topo: { maxNativeZoom: number; maxZoom: number };
    sat?: { maxNativeZoom: number; maxZoom: number };
    drawn?: { maxNativeZoom: number; maxZoom: number };
  };
  pois: TerrainPOI[];
  description: string;
  tileHost?: string;
  attribution?: string;
}

export type MilSystem = 'NATO' | 'SOVIET';

export interface BallisticDataPoint {
  range: number;
  elevation: number;
  tof: number;
  dElevPer100m?: number; // Delta H_w (elevation change per 100m target altitude difference)
  peakAlt?: number; // Y_s (Peak Altitude in meters)
  angleImpact?: number; // Impact angle in degrees
  dispersion?: number; // meters
}

export type AmmoCategory = 'HE' | 'ILLUM' | 'SMOKE' | 'TRAINING';

export interface AmmoConfig {
  id: string;
  name: string;
  code: string;
  category: AmmoCategory;
  weightKg: number;
  description: string;
  charges: WeaponCharge[];
  isVerified?: boolean;
  verificationNote?: string;
}

export interface WeaponCharge {
  charge: number;
  name: string;
  minRange: number; // meters
  maxRange: number; // meters
  muzzleVelocity: number; // m/s
  table: BallisticDataPoint[];
}

export interface WeaponConfig {
  id: string;
  name: string;
  shortName?: string;
  faction: 'US Army' | 'Soviet Army' | 'FIA';
  caliber: string;
  milSystem: MilSystem;
  milsPerCircle: number; // 6400 (NATO) or 6000 (Soviet)
  minElevation: number; // mils
  maxElevation: number; // mils
  minElevationDeg?: number; // approx degrees
  maxElevationDeg?: number; // approx degrees
  verificationStatus?: string;
  /** When set, the calculator refuses to output a firing solution and shows this text instead. */
  firingTablesBlockedReason?: string;
  sourceInfo?: string;
  angularSystemDescription?: string;
  charges: WeaponCharge[];
  ammunition?: AmmoConfig[];
  description: string;
}

export interface BallisticDiagnosticInfo {
  mortarPos: { x: number; z: number; alt: number };
  targetPos: { x: number; z: number; alt: number };
  horizontalDistance: number;
  slantDistance: number;
  heightDifference: number;
  azimuthDeg: number;
  azimuthMils: number;
  mortarName: string;
  milSystem: MilSystem;
  milsPerCircle: number;
  ammoName: string;
  ammoWeightKg?: number;
  chargeRing: number;
  chargeBracket: { min: number; max: number };
  sourceTableEntry?: { range: number; elevation: number; tof: number; dElev?: number } | null;
  interpolationInputs?: {
    r1: number;
    r2: number;
    e1: number;
    e2: number;
    fraction: number;
  } | null;
  calculatedElevationMils: number | null;
  calculatedElevationDeg: number | null;
  calculatedFlightTime: number | null;
  predictedImpactPos: { x: number; z: number } | null;
  predictedImpactDistance: number | null;
  impactErrorMeters: number | null;
  tableVerificationStatus: 'VERIFIED_IN_GAME' | 'STANDARD_PROFILE' | 'UNVERIFIED';
}

export interface BallisticSolution {
  horizontalDistance: number; // meters
  slantDistance: number; // meters
  heightDifference: number; // meters (Target - Weapon)
  azimuthDeg: number; // 0..360
  azimuthMils: number; // 0..milsPerCircle
  charge: number; // active charge ring index (0..4)
  recommendedCharge: number; // automatically selected optimal charge ring
  elevationMils: number | null; // calculated elevation in mils
  elevationDeg: number | null; // calculated elevation in degrees
  timeOfFlight: number | null; // seconds
  peakAlt?: number | null; // Y_s (Peak altitude in meters)
  dElevPer100m?: number | null; // Delta H_w
  angleImpact?: number | null; // Impact angle in degrees
  inRange: boolean;
  warning?: string;
  ammoType: string;
  ammoId?: string;
  ammoWeightKg?: number;
  ammoCategory?: AmmoCategory;
  predictedImpactPos?: { x: number; z: number } | null;
  predictedImpactDistance?: number | null;
  impactErrorMeters?: number | null;
  tableVerificationStatus?: 'VERIFIED_IN_GAME' | 'STANDARD_PROFILE' | 'UNVERIFIED';
  /** Shown under the solution when the table in use is an estimate rather than an in-game reading. */
  tableNote?: string;
  ballisticDiagnostics?: BallisticDiagnosticInfo;
}

export interface TileDiagnostics {
  terrainId: TerrainId;
  urlTemplate: string;
  currentZoom: number;
  loadedCount: number;
  failedCount: number;
  lastError: string | null;
  isReachable: boolean | null;
  pingMs: number | null;
  httpStatus: number | null;
}

export interface CustomMapMarker {
  id: string;
  name: string;
  x: number;
  z: number;
  color: string;
  category: 'observation' | 'enemy' | 'friendly' | 'objective' | 'waypoint';
  notes?: string;
  createdAt: number;
}

export type WindUnit = 'm/s' | 'km/h' | 'knots' | 'mph';

export interface WeatherSettings {
  enabled: boolean;
  windSpeed: number; // Support values such as 5, 10, 15, 100 with broad configurable range
  windUnit: WindUnit;
  windDirectionDeg: number; // 0..360
  dataSource: 'manual_observation' | 'mission_briefing';
  recordedAt?: string;
  isAdvisoryOnly: boolean;
}

export interface MapOverlaySettings {
  showGrid: boolean;
  show100mGrid: boolean;
  showCapitals: boolean;
  showTowns: boolean;
  showVillages: boolean;
  showHills: boolean;
  showLandmarks: boolean;
  showGunMarker: boolean;
  showTargetMarker: boolean;
  showTrajectoryLine: boolean;
  showRangeRings: boolean;
  showCustomMarkers: boolean;
  showCoordinatesHud: boolean;
  showDistanceCircles: boolean; // concentric horizontal-distance circles around the gun
  showCompass: boolean; // compass rose on the map
  distanceCircleStep: number; // meters between circles, 0 = automatic
  distanceCircleMax: number; // outer radius in meters, 0 = automatic
  showDistanceLabels: boolean; // write the distance on each circle
  mapLabelLanguage: 'auto' | 'en' | 'ar' | 'both'; // place names: follow UI language / English / Arabic spelling / both
  labelSize: 'sm' | 'md' | 'lg';
  labelColor: string;
}

export interface CustomMortarConfig {
  id: string;
  name: string;
  shortName: string;
  caliber: string;
  milSystem: MilSystem;
  milsPerCircle: number;
  minElevation: number;
  maxElevation: number;
  minElevationDeg?: number;
  maxElevationDeg?: number;
  verificationStatus: string;
  sourceInfo: string;
  description: string;
  isUserDefined: boolean;
  visibleFields?: {
    azimuth: boolean;
    elevation: boolean;
    timeOfFlight: boolean;
    distance: boolean;
    deltaAlt: boolean;
    peakAlt: boolean;
    deltaHw: boolean;
    impactAngle: boolean;
  };
}

export type AppTheme = 'dark_tactical' | 'night_ops' | 'forest_slate' | 'desert_camo' | 'high_contrast';
export type LayoutPreset = 'minimal_map' | 'compact' | 'standard' | 'info_rich' | 'custom';
export type TextSize = 'sm' | 'md' | 'lg';
export type DistanceUnit = 'meters' | 'kilometers';
export type ElevationDisplayFormat = 'both' | 'degrees_first' | 'mils_first';

export interface InterfaceVisibilitySettings {
  showHeader: boolean;             // Application header and title
  showTerrainTabs: boolean;        // Map selection tabs (Everon, Arland, Kolguyev)
  showMobileTabs: boolean;         // Tactical Map and Calculator mobile tabs
  showLiveSolutionPill: boolean;   // AZ, EL, and Ring information display
  showMapTypeSelector: boolean;    // Topographic, Satellite, and Drawn map selectors
  showMarkerControls: boolean;     // Marker and target controls (Gun, Target, Marker)
  showMapTools: boolean;           // Measurement and reset tools (Ruler, Weather, Center, Fullscreen)
  showFcsButton: boolean;          // FCS Panel button
  showSettingsButton: boolean;     // Settings button on map toolbar
  showZoomControls: boolean;       // Zoom-in and zoom-out controls
  showBottomCoordinatesHud: boolean; // Bottom controls and coordinates HUD
  menuButtonPosition: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
  menuButtonSize: 'sm' | 'md' | 'lg';
}

export interface AppCustomizationSettings {
  theme: AppTheme;
  layoutPreset: LayoutPreset;
  panelWidth: number; // in pixels (340 to 560)
  panelPosition: 'right' | 'left';
  panelOpacity: number; // 80, 90, 100
  textSize: TextSize;
  iconSize: 'sm' | 'md' | 'lg';
  buttonSize: 'sm' | 'md' | 'lg';
  distanceUnit: DistanceUnit;
  decimalPrecision: number; // 0, 1, 2
  elevationDisplayFormat: ElevationDisplayFormat;
  language: 'en' | 'ar';
  fcsPanelOpen: boolean;
  weatherPanelOpen: boolean;
  rulerToolOpen: boolean;
  visibility: InterfaceVisibilitySettings;
}

/** Per-weapon personal calibration. Defaults (0, 0) = standard game data. */
export interface WeaponTuning {
  rangeScalePct: number; // -20..+20: table ranges are stretched (+) or shrunk (-) by this percent
  elevationOffsetMils: number; // -60..+60 mils added to the final elevation
  freeMode?: boolean; // full freedom: tube elevation limits and the angle lock are ignored
  closingAngleDeg?: number; // 0/undefined = standard; angle the table closes at on the max-range row (any 30-80, even below the tube limit)
  minElevationLockDeg?: number; // 0/undefined = free (tube limit); e.g. 50 = never fire below 50 deg (max range shrinks accordingly)
}
export type WeaponTunings = Record<string, WeaponTuning>;

/** Distance method + optional AI second opinion. Stored separately, never exported (contains the user's own API key). */
export interface AiSettings {
  method: 'math' | 'ai'; // 'math' = exact maths only (default); 'ai' = maths + AI cross-check
  provider: 'gemini' | 'anthropic'; // which company's API your own key belongs to
  apiKey: string;
  model: string;
}

export interface AppExportData {
  schemaVersion: 1;
  exportedAt: string;
  app: 'Arma Reforger FCS';
  settings: AppCustomizationSettings;
  overlaySettings: MapOverlaySettings;
  weatherSettings: WeatherSettings;
  customMarkers: CustomMapMarker[];
  customMortars: CustomMortarConfig[];
  weaponTunings?: WeaponTunings;
}

// ============================================================
// Multi-Game Atlas Platform Types (Consolidated Single Source)
// ============================================================

export type PlatformLocale = 'ar' | 'en' | 'fr' | 'es' | 'tr';

export type GameId = 'arma_reforger' | 'gta6' | 'rdr2' | 'elden_ring' | (string & {});

export type GameWorkspaceMode = 'tactical_fcs' | 'community_explore';

export type GameGenreCategory = 'open_world' | 'action_rpg' | 'survival_classic';

export type MapSourceType =
  | 'image_url'
  | 'xyz_tiles'
  | 'uploaded_image'
  | 'iframe_embed'
  | 'maplibre_vector';

export type MapBackupSourceType = 'image_url' | 'xyz_tiles' | 'iframe_embed' | 'maplibre_vector';

export interface MapBackupSource {
  sourceType: MapBackupSourceType;
  sourceUrl: string;
  label?: string;
}

export type CommunityMarkerCategory =
  | 'secret'
  | 'treasure'
  | 'mystery'
  | 'rare_vehicle'
  | 'weapon'
  | 'container_poi';

export type MarkerVerificationStatus = 'verified' | 'pending' | 'disputed';

export type ModerationStatus = 'verified' | 'pending_review' | 'rejected';

export type VoteChoice = 'confirm' | 'reject';

export type SettingsPresetKey = 'max_fps' | 'best_visuals' | 'console' | 'low_spec';

export interface GameSecretGuide {
  id: string;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  unlockSteps: string;
  unlockStepsAr: string;
  imageUrl?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  category: CommunityMarkerCategory;
  mapId: string;
  x: number;
  z: number;
  verified?: boolean;
}

export interface GameSettingEntry {
  id: string;
  group: 'graphics' | 'sensitivity' | 'audio' | 'controls';
  label: string;
  labelAr: string;
  explanation: string;
  explanationAr: string;
  presets: Record<SettingsPresetKey, string>;
}

export interface ExploreMapConfig {
  gameId: string;
  mapId: string;
  name: string;
  nameAr: string;
  dataFile?: string;
  dataFiles?: string[];
  sourceType?: MapSourceType;
  imageUrl: string;
  sourceUrl?: string;
  primaryMapUrl?: string;
  fallbackMapUrl?: string;
  backupSources?: MapBackupSource[];
  coordWidth: number;
  coordHeight: number;
  minZoom?: number;
  maxNativeZoom?: number;
  maxZoom?: number;
  tileSize?: number;
  chunkCount?: number;
  mimeType?: string;
  attribution?: string;
  attributionAr?: string;
  description: string;
  descriptionAr: string;
  isCustom?: boolean;
  authorUid?: string;
  updatedAtMs?: number;
}

export type GameThemePreset =
  | 'auto'
  | 'arma_tactical'
  | 'gta_vice'
  | 'rdr_frontier'
  | 'elden_gold'
  | 'witcher_steel'
  | 'cyberpunk_amber'
  | 'skyrim_nordic'
  | 'zelda_zonai'
  | 'survival_tactical';

export type QuickMenuCorner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface ExploreQuickUiSettings {
  showTopBar: boolean;
  showFilterBar: boolean;
  showZoomControls: boolean;
  showRoutesBar: boolean;
  showBottomControls: boolean;
  showCompanionDrawer: boolean;
  menuButtonPosition: QuickMenuCorner;
  menuButtonSize: 'sm' | 'md' | 'lg';
}

export interface GameThemeTokens {
  preset: GameThemePreset;
  accent: string;
  accentSecondary: string;
  accentContrast: string;
  surface: string;
  surfaceElevated: string;
  surfaceTint: string;
  border: string;
  borderSubtle: string;
  isDoubleFrame: boolean;
  isTacticalGrid: boolean;
  radiusCard: string;
  radiusControl: string;
  radiusDrawer: string;
  cardShadow: string;
}

export interface GameDefinition {
  id: GameId;
  name: string;
  nameAr: string;
  shortName: string;
  badgeText: string;
  description?: string;
  descriptionAr?: string;
  accentColor?: string;
  themePreset?: GameThemePreset;
  genre?: GameGenreCategory;
  releaseYear?: number;
  sortOrder?: number;
  importanceScore?: number;
  isBuiltIn?: boolean;
  authorUid?: string;
  mode: GameWorkspaceMode;
  storageNamespace: string;
  maps?: ExploreMapConfig[];
  secrets?: GameSecretGuide[];
  settingsGuide?: GameSettingEntry[];
}

export interface CommunityMarkerRecord {
  id: string;
  gameId: string;
  mapId: string;
  title: string;
  description: string;
  accessGuide?: string;
  imageUrl?: string;
  pinned?: boolean;
  tipsCount?: number;
  category: CommunityMarkerCategory;
  x: number;
  z: number;
  authorUid: string;
  authorName: string;
  confirmCount: number;
  rejectCount: number;
  moderationStatus?: ModerationStatus;
  moderationReason?: string;
  localizedTitle?: Partial<Record<PlatformLocale | 'ru', string>>;
  localizedDescription?: Partial<Record<PlatformLocale | 'ru', string>>;
  createdAtMs: number;
  updatedAtMs: number;
  sourceScope?: 'static' | 'local' | 'cloud' | 'supabase';
}

export interface MarkerTipRecord {
  id: string;
  markerId: string;
  gameId: string;
  mapId: string;
  authorUid: string;
  authorName: string;
  text: string;
  createdAtMs: number;
  sourceScope?: 'local' | 'cloud';
}

export interface GameAnswerRecord {
  id: string;
  text: string;
  authorUid: string;
  authorName: string;
  isVerified?: boolean;
  isAiAssisted?: boolean;
  createdAtMs: number;
}

export interface GameQuestionRecord {
  id: string;
  gameId: string;
  question: string;
  authorUid: string;
  authorName: string;
  answers: GameAnswerRecord[];
  helpfulCount: number;
  createdAtMs: number;
  updatedAtMs: number;
  sourceScope?: 'static' | 'local' | 'cloud';
}

export interface ExplorationRoute {
  id: string;
  gameId: string;
  mapId: string;
  title: string;
  description: string;
  markerIds: string[];
  authorUid: string;
  authorName: string;
  createdAtMs: number;
  sourceScope?: 'static' | 'local' | 'cloud';
}

export interface ExplorerLeaderboardEntry {
  authorKey: string;
  authorName: string;
  points: number;
  verifiedCount: number;
  markersCount: number;
}

export interface PlatformStats {
  visitsCount: number;
  autoDeletedCount: number;
  updatedAtMs?: number;
}

export type AdBannerMode = 'banner' | 'adsense';
export type AdBannerPlacement = 'landing' | 'bottom_strip' | 'top_strip' | 'game_hub';

export interface AdSlotItem {
  id: string;
  enabled: boolean;
  mode: AdBannerMode;
  placement: AdBannerPlacement;
  title: string;
  imageUrl: string;
  linkUrl: string;
  adClient: string;
  adSlot: string;
  updatedAtMs?: number;
}

export interface AdsConfig {
  enabled: boolean;
  mode: AdBannerMode;
  placement: AdBannerPlacement;
  title: string;
  imageUrl: string;
  linkUrl: string;
  adClient: string;
  adSlot: string;
  ads?: AdSlotItem[];
  updatedAtMs?: number;
}

export interface ModerationStats {
  autoDeletedCount: number;
  updatedAtMs?: number;
}

export interface StaticGamesCatalogFile {
  schemaVersion: 1;
  gameOrder: string[];
  games: GameDefinition[];
  adsConfig?: AdsConfig;
  ads?: AdSlotItem[];
}

export interface StaticMapFile {
  schemaVersion: 1;
  gameId: string;
  mapId: string;
  mapConfig: ExploreMapConfig;
  markers: CommunityMarkerRecord[];
  routes?: ExplorationRoute[];
}

export interface PlatformSearchResult {
  id: string;
  title: string;
  subtitle: string;
  x: number;
  z: number;
  kind: 'poi' | 'tactical_marker' | 'community_marker';
  category?: CommunityMarkerCategory;
}

export type NewsCategory = 'update' | 'event' | 'promo' | 'secret' | 'guide';

export type MultiGameFeedCategory = 'updates' | 'fixes' | 'events' | 'general';

export type LocalizedTextMap = Partial<Record<PlatformLocale | 'ru', string>> & {
  en: string;
  ar: string;
};

export interface GameNewsItem {
  id: string;
  gameId: string;
  category: NewsCategory;
  feedCategory?: MultiGameFeedCategory;
  title: LocalizedTextMap;
  summary: LocalizedTextMap;
  imageUrl?: string;
  linkUrl?: string;
  publishedAt: string;
  pinned?: boolean;
  aiGenerated?: boolean;
  sourceScope?: 'static' | 'local' | 'cloud';
}

export interface StaticNewsFile {
  schemaVersion: 1;
  updatedAt: string;
  items: GameNewsItem[];
}

export interface GitHubSyncSettings {
  owner: string;
  repo: string;
  branch: string;
  autoSyncOnSave: boolean;
}

export interface GitHubSyncStatusRecord {
  status: 'idle' | 'success' | 'error';
  triggerMode: 'auto' | 'manual';
  timestampMs: number;
  lastSuccessTimestampMs?: number;
  commitSha?: string;
  commitUrl?: string;
  filesCount?: number;
  commitMessage?: string;
  repoFullName?: string;
  branch?: string;
  error?: string;
}

export type GitHubSyncHealthState =
  | 'syncing'
  | 'synced'
  | 'pending'
  | 'error'
  | 'unconfigured';

export interface GitHubSyncHealth {
  state: GitHubSyncHealthState;
  hasUnsyncedChanges: boolean;
  lastPushMs: number | null;
  lastSuccessMs: number | null;
}

export type MediaCdnProvider = 'none' | 'imgbb' | 'cloudinary';

export interface MediaCdnSettings {
  provider: MediaCdnProvider;
  imgbbApiKey: string;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
}

export interface AtlasDriveSnapshot {
  schemaVersion: 1;
  exportedAtIso: string;
  games: GameDefinition[];
  newsItems: GameNewsItem[];
  markers: CommunityMarkerRecord[];
  questions: GameQuestionRecord[];
}

export interface DriveBackupFileEntry {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes: number;
}

export interface GeminiSuggestionResult {
  newsItems?: GameNewsItem[];
  suggestedMarkers?: Array<{
    title: string;
    description: string;
    accessGuide?: string;
    category: CommunityMarkerCategory;
    x: number;
    z: number;
  }>;
  suggestedSources?: MapBackupSource[];
}

export type CoreAgentChannel =
  | 'supervisor'
  | 'data_secrets'
  | 'news_publish'
  | 'auto_coding'
  | 'health_guard';

export interface GuardrailRuleItem {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
  locked?: boolean;
}

export interface OwnerPlatformGuardrails {
  platformNameAr: string;
  platformNameEn: string;
  platformMissionAr: string;
  platformMissionEn: string;
  protectedDomains: string[];
  rules: GuardrailRuleItem[];
  updatedAtMs: number;
}

