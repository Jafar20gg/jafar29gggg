export type LocaleCode = 'ar' | 'en' | string;
export type TextDir = 'rtl' | 'ltr';

export type ViewRoute =
  | 'home'
  | 'games'
  | 'game-details'
  | 'news'
  | 'article'
  | 'map'
  | 'admin';

export type GameGenre =
  | 'rpg'
  | 'strategy'
  | 'shooter'
  | 'open_world'
  | 'survival'
  | 'simulation';

export type NewsCategory =
  | 'Patch Notes'
  | 'Events'
  | 'Developer Logs'
  | 'Community'
  | 'Esports'
  | 'Announcements';

export type PinCategory = 'car' | 'gold' | 'treasure' | 'tactical' | 'zone';

export type MapBasemapStyle = 'satellite' | 'hybrid' | 'topographic';

export interface BilingualText {
  ar: string;
  en: string;
}

export interface SystemSpecSet {
  os: string;
  cpu: string;
  ram: string;
  gpu: string;
  storage: string;
}

export interface GameEntry {
  id: string;
  title: BilingualText;
  subtitle: BilingualText;
  genre: GameGenre;
  genreLabel: BilingualText;
  heroImage: string;
  gallery: string[];
  overview: BilingualText;
  keyFeatures: { ar: string[]; en: string[] };
  requirements: {
    minimum: SystemSpecSet;
    recommended: SystemSpecSet;
  };
  communityPulse: {
    activeExplorers: string;
    mappedPins: number;
    latestPatch: string;
  };
  defaultMap: {
    lat: number;
    lng: number;
    zoom: number;
    pitch: number;
    regionName: BilingualText;
  };
  featured: boolean;
}

export interface NewsArticle {
  id: string;
  gameId: string;
  category: NewsCategory;
  languageMode: 'ar' | 'en' | 'both';
  title: BilingualText;
  author: string;
  readTimeMin: number;
  coverImage: string;
  excerpt: BilingualText;
  body: BilingualText;
  featured: boolean;
  status: 'draft' | 'published';
  publishedAt: string;
  updatedAt: number;
}

export interface GeoCoordPoint {
  lng: number;
  lat: number;
}

export interface EarthFeature {
  id: string;
  title: string;
  category: string;
  kind: 'point' | 'line' | 'polygon';
  coords: GeoCoordPoint[];
}

export interface CameraWaypoint {
  lng: number;
  lat: number;
  alt: number;
  tilt: number;
  heading: number;
}

export interface EarthStudioSource {
  id: string;
  gameId: string;
  name: string;
  format: 'kml' | 'geojson' | 'earth-studio';
  visible: boolean;
  featureCount: number;
  bounds: {
    minLng: number;
    minLat: number;
    maxLng: number;
    maxLat: number;
  };
  features: EarthFeature[];
  cameraTrack: CameraWaypoint[];
  importedAt: number;
}

export interface TacticalPin {
  id: string;
  gameId: string;
  title: BilingualText;
  category: PinCategory;
  lat: number;
  lng: number;
  sectorLabel: string;
  description: BilingualText;
  discovered?: boolean;
  status: 'draft' | 'published';
  updatedAt: number;
}

export interface OwnerAuthState {
  firebaseAuthenticated: boolean;
  firebaseEmail: string | null;
  firebaseUid: string | null;
  passcodeAuthenticated: boolean;
  passcodeMode: 'needs_claim' | 'passcode_ready' | 'unavailable';
  isOwnerVerified: boolean;
}
