import type { LocaleCode, PinCategory, TacticalPin } from '../types';

export interface OpenGta6CategoryKind {
  key: string;
  name: string;
  colour: string;
  icon: string;
  group: string;
  pinnable: boolean;
}

export interface OpenGta6CategoriesData {
  groups: string[];
  kinds: OpenGta6CategoryKind[];
}

export type TacticalFilterBucketKey =
  | 'treasures'
  | 'vehicles'
  | 'gold'
  | 'banks'
  | 'wildlife'
  | 'activities'
  | 'services'
  | 'landmarks'
  | string;

export interface AutoDetectedCategorySummary {
  key: TacticalFilterBucketKey;
  icon: string;
  colour: string;
  totalCount: number;
  foundCount: number;
  labelAr: string;
  labelEn: string;
  isCustom?: boolean;
}

export interface OpenGta6Item {
  id: string;
  kind: string;
  bucket: TacticalFilterBucketKey;
  x: number;
  y: number;
  lat: number; // -y in Leaflet L.CRS.Simple (1024x1024 world)
  lng: number; // x in Leaflet L.CRS.Simple
  name: string;
  nameAr: string;
  type: string;
  typeAr: string;
  description: string;
  descriptionAr: string;
  screenshotUrl?: string;
  area: string;
  areaAr: string;
  region?: string;
  regionAr?: string;
  realLife?: string;
  service?: string;
  serviceAr?: string;
  edition?: string;
  timingAr: string;
  timingEn: string;
  group: string;
  colour: string;
  icon: string;
  kindLabel: string;
  isPlace: boolean;
  isOwnerCustom?: boolean;
}

export interface OpenGta6RegionLabel {
  name: string;
  nameAr: string;
  x: number;
  y: number;
  lat: number; // -y
  lng: number; // x
}

export interface OpenGta6Dataset {
  categories: OpenGta6CategoriesData;
  items: OpenGta6Item[];
  labels: OpenGta6RegionLabel[];
}

const REMOTE_BASE = 'https://gta6.fbritoferreira.com';
const CACHE_STORAGE_KEY = 'vc_opengta6_meta_v2';
const DISCOVERED_GTA6_KEY = 'vc_opengta6_discovered_v1';
export const BUNDLED_GTA6_TOTAL_LOCATIONS = 10324;

let memoryLiveCountPromise: Promise<number> | null = null;

export function getCachedOpenGta6TotalCount(): number | null {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { itemCount?: number };
    return typeof parsed?.itemCount === 'number' && parsed.itemCount > 0
      ? parsed.itemCount
      : null;
  } catch {
    return null;
  }
}

export async function fetchLiveOpenGta6Count(): Promise<number> {
  if (memoryDatasetPromise) {
    try {
      const ds = await memoryDatasetPromise;
      return ds.items.length;
    } catch {
      // Fall through to lightweight count fetch
    }
  }
  if (memoryLiveCountPromise) return memoryLiveCountPromise;

  memoryLiveCountPromise = (async () => {
    try {
      interface RawXY {
        id: string | number;
        x: number | string;
        y: number | string;
      }
      const [rawLocations, rawPlaces] = await Promise.all([
        fetchJsonWithFallback<RawXY[]>(
          './data/gta6/locations.json',
          `${REMOTE_BASE}/data/locations.json`,
        ),
        fetchJsonWithFallback<RawXY[]>(
          './data/gta6/places.json',
          `${REMOTE_BASE}/data/places.json`,
        ),
      ]);
      const seen = new Set<string>();
      for (const loc of rawLocations) {
        if (!Number.isFinite(Number(loc.x)) || !Number.isFinite(Number(loc.y))) continue;
        seen.add(String(loc.id));
      }
      for (const pl of rawPlaces) {
        if (!Number.isFinite(Number(pl.x)) || !Number.isFinite(Number(pl.y))) continue;
        seen.add(`place_${pl.id}`);
      }
      return seen.size > 0 ? seen.size : BUNDLED_GTA6_TOTAL_LOCATIONS;
    } catch {
      return getCachedOpenGta6TotalCount() ?? BUNDLED_GTA6_TOTAL_LOCATIONS;
    }
  })();

  return memoryLiveCountPromise;
}

export const CORE_BUCKET_DEFINITIONS: Array<{
  key: TacticalFilterBucketKey;
  icon: string;
  colour: string;
  labelAr: string;
  labelEn: string;
}> = [
  {
    key: 'treasures',
    icon: '💰',
    colour: '#D4AF37',
    labelAr: 'الكنوز والمقتنيات',
    labelEn: 'Treasures & Collectibles',
  },
  {
    key: 'vehicles',
    icon: '🚗',
    colour: '#f72585',
    labelAr: 'السيارات والمركبات',
    labelEn: 'Vehicles & Cars',
  },
  {
    key: 'gold',
    icon: '🪙',
    colour: '#ffd166',
    labelAr: 'الذهب والمجوهرات',
    labelEn: 'Gold & Valuables',
  },
  {
    key: 'banks',
    icon: '🏦',
    colour: '#e9c46a',
    labelAr: 'البنوك والخزائن',
    labelEn: 'Banks & Vaults',
  },
  {
    key: 'wildlife',
    icon: '🦩',
    colour: '#6a994e',
    labelAr: 'الحيوانات النادرة',
    labelEn: 'Wildlife & Animals',
  },
  {
    key: 'activities',
    icon: '🎯',
    colour: '#4cc9f0',
    labelAr: 'الأنشطة والمهام',
    labelEn: 'Activities & Missions',
  },
  {
    key: 'services',
    icon: '🏪',
    colour: '#80ed99',
    labelAr: 'الخدمات والمتاجر',
    labelEn: 'Services & Shops',
  },
  {
    key: 'landmarks',
    icon: '🏛',
    colour: '#ced4da',
    labelAr: 'المعالم والمناطق',
    labelEn: 'Landmarks & Places',
  },
];

const KIND_TO_BUCKET: Record<string, TacticalFilterBucketKey> = {
  // Treasures & Collectibles
  treasure: 'treasures',
  package: 'treasures',
  card: 'treasures',
  flamingo: 'treasures',
  scoop: 'treasures',
  waink: 'treasures',
  magazine: 'treasures',
  underwater: 'treasures',
  kenton: 'treasures',
  playlist: 'treasures',
  meteorite: 'treasures',
  bottle: 'treasures',
  bookswap: 'treasures',
  mural: 'treasures',
  streetart: 'treasures',
  clothing: 'treasures',
  easteregg: 'treasures',
  collectibles: 'treasures',
  // Vehicles & Cars
  vehicle: 'vehicles',
  car: 'vehicles',
  cars: 'vehicles',
  vehicles: 'vehicles',
  // Gold & Valuables
  gold: 'gold',
  doubloon: 'gold',
  watch: 'gold',
  loot: 'gold',
  smash: 'gold',
  valuables: 'gold',
  // Banks & Vaults / Crime
  bank: 'banks',
  banks: 'banks',
  safe: 'banks',
  vault: 'banks',
  towatm: 'banks',
  payday: 'banks',
  store: 'banks',
  fence: 'banks',
  kittylab: 'banks',
  gang: 'banks',
  weapon: 'banks',
  // Wildlife & Animals
  wildlife: 'wildlife',
  animals: 'wildlife',
  hunting: 'wildlife',
  fishing: 'wildlife',
  // Activities & Missions
  activities: 'activities',
  missions: 'activities',
  race: 'activities',
  stunt: 'activities',
  bridge: 'activities',
  knife: 'activities',
  basejump: 'activities',
  drone: 'activities',
  hoop: 'activities',
  bret: 'activities',
  meditation: 'activities',
  range: 'activities',
  arcade: 'activities',
  event: 'activities',
  // Services & Shops
  services: 'services',
  shop: 'services',
  shops: 'services',
  food: 'services',
  hotel: 'services',
  transport: 'services',
  civic: 'services',
  safehouse: 'services',
  // Landmarks & Places
  landmark: 'landmarks',
  landmarks: 'landmarks',
  places: 'landmarks',
  building: 'landmarks',
  nature: 'landmarks',
  leisure: 'landmarks',
  other: 'landmarks',
};

const GROUP_TRANSLATIONS_AR: Record<string, string> = {
  Collectibles: 'الكنوز والمقتنيات',
  Activities: 'الأنشطة والمهام',
  Crime: 'البنوك والجرائم',
  Places: 'المعالم والمناطق',
  Other: 'معالم أخرى',
};

const LABEL_TRANSLATIONS_AR: Record<string, string> = {
  'Vice City': 'فايس سيتي',
  'Vice Beach': 'شاطئ فايس',
  'Gloriana Key': 'جزيرة جلوريانا كي',
  Hamlet: 'هاملت',
  Capri: 'كابري',
  'Key Lento': 'كي لينتو',
  'Watson Bay': 'خليج واتسون',
  'Port Gellhorn': 'ميناء جيلهورن',
  Ambrosia: 'أمبروسيا',
  'Waning Sands': 'رمال وانينغ',
  Leonida: 'ليونيدا',
  'Leonida Keys': 'جزر ليونيدا',
  Grassrivers: 'غراس ريفرز',
  'Mount Kalaga': 'جبل كالاغا',
  'Vice-Dale County': 'مقاطعة فايس ديل',
  'Kelly County': 'مقاطعة كيلي',
  'Leonard County': 'مقاطعة ليونارد',
  'Catalina': 'كاتالينا',
  'Downtown': 'وسط المدينة',
  'Vice Port': 'ميناء فايس',
  'Vice International Airport': 'مطار فايس الدولي',
};

const KIND_TRANSLATIONS_AR: Record<string, string> = {
  flamingo: 'تماثيل الفلامينغو',
  card: 'بطاقات التجميع',
  scoop: 'صناديق SCOOP',
  waink: 'مسوحات WAiNK',
  magazine: 'مجلات وكتب نادرة',
  meditation: 'نقاط التأمل',
  underwater: 'اكتشافات تحت الماء',
  kenton: 'مجموعات كينتون',
  playlist: 'قوائم موسيقى نادرة',
  hoop: 'ملاعب كرة السلة',
  bret: 'أهداف بريت',
  stunt: 'قفزات استعراضية',
  race: 'سباقات',
  drone: 'سباقات الدرون',
  range: 'ميادين الرماية',
  arcade: 'ألعاب فيديو وبلياردو',
  gang: 'عمليات العصابات',
  bank: 'بنوك وخزائن',
  smash: 'عمليات سطو والمجوهرات',
  store: 'متاجر للسطو',
  fence: 'ورش التعديل والمشترين',
  kittylab: 'مختبرات سرية',
  loot: 'صناديق غنائم ذهبية',
  doubloon: 'عملات الدبلون الذهبية',
  watch: 'ساعات فاخرة ومجوهرات',
  clothing: 'أزياء نادرة',
  easteregg: 'أسرار وإيستر إيغ',
  other: 'مواقع أخرى',
  package: 'طرود مخفية',
  meteorite: 'نيازك',
  treasure: 'كنوز',
  bottle: 'رسائل في زجاجة',
  bookswap: 'تبادل الكتب',
  mural: 'جداريات 1010',
  streetart: 'فنون الشارع',
  vehicle: 'سيارات ومركبات مميزة',
  bridge: 'الطيران تحت الجسور',
  knife: 'طيران السكين',
  basejump: 'قفز مظلي',
  fishing: 'مواقع الصيد',
  hunting: 'مناطق الصيد البري',
  event: 'أحداث عشوائية',
  safe: 'خزائن مغلقة',
  towatm: 'صرافات قابلة للسحب',
  payday: 'قروض سريعة',
  weapon: 'أسلحة مخفية',
  safehouse: 'منازل آمنة',
  shop: 'متاجر وخدمات',
  food: 'مطاعم ومقاهي',
  hotel: 'فنادق',
  transport: 'مواصلات وموانئ',
  civic: 'شرطة ومستشفيات',
  leisure: 'ترفيه ورياضة',
  nature: 'معالم طبيعية',
  building: 'مباني ومعالم',
  car: 'سيارات ومركبات',
  gold: 'ذهب وسبائك',
  wildlife: 'حيوانات نادرة',
  landmark: 'معالم تكتيكية',
};

const PHRASE_TRANSLATIONS_AR: Array<[RegExp, string]> = [
  [/\bBank\b/gi, 'بنك'],
  [/\bVault\b/gi, 'خزنة'],
  [/\bSafe\b/gi, 'خزنة آمنة'],
  [/\bHotel\b/gi, 'فندق'],
  [/\bMotel\b/gi, 'نزل'],
  [/\bRestaurant\b/gi, 'مطعم'],
  [/\bDiner\b/gi, 'مطعم سريع'],
  [/\bCafe\b/gi, 'مقهى'],
  [/\bBar\b/gi, 'نادي'],
  [/\bClub\b/gi, 'نادي ليلي'],
  [/\bShop\b/gi, 'متجر'],
  [/\bStore\b/gi, 'متجر'],
  [/\bPawn Shop\b/gi, 'متجر رهن'],
  [/\bHospital\b/gi, 'مستشفى'],
  [/\bPolice Station\b/gi, 'مركز شرطة'],
  [/\bFire Station\b/gi, 'مركز إطفاء'],
  [/\bGas Station\b/gi, 'محطة وقود'],
  [/\bHarbor\b|\bPort\b/gi, 'ميناء'],
  [/\bAirport\b/gi, 'مطار'],
  [/\bBeach\b/gi, 'شاطئ'],
  [/\bBridge\b/gi, 'جسر'],
  [/\bPark\b/gi, 'حديقة'],
  [/\bSafehouse\b/gi, 'منزل آمن'],
  [/\bTreasure\b/gi, 'كنز'],
  [/\bHidden Package\b/gi, 'طرد مخفي'],
  [/\bCollectible Card\b/gi, 'بطاقة تجميع'],
  [/\bStandout Vehicle\b/gi, 'مركبة نادرة'],
  [/\bLuxury Watch\b/gi, 'ساعة فاخرة'],
  [/\bDoubloon\b/gi, 'عملة دبلون ذهبية'],
  [/\bStunt Jump\b/gi, 'قفزة استعراضية'],
  [/\bFishing Spot\b/gi, 'موقع صيد'],
  [/\bHunting\b/gi, 'صيد بري'],
  [/\bPay 'n' Spray\b|\bPay n Spray\b/gi, 'ورشة طلاء وإصلاح'],
  [/\b24\/7\b/g, 'متاح طوال اليوم (نهاري / ليلي)'],
  [/\bDay\b/gi, 'نهاري'],
  [/\bNight\b/gi, 'ليلي'],
];

let memoryDatasetPromise: Promise<OpenGta6Dataset> | null = null;

async function fetchJsonWithFallback<T>(localPath: string, remotePath: string): Promise<T> {
  try {
    const localRes = await fetch(localPath);
    if (localRes.ok) {
      return (await localRes.json()) as T;
    }
  } catch {
    // Fall through to remote mirror
  }
  const remoteRes = await fetch(remotePath);
  if (!remoteRes.ok) {
    throw new Error(`Failed to fetch ${localPath} and ${remotePath}`);
  }
  return (await remoteRes.json()) as T;
}

/**
 * Integrated Translation Mapper for Open GTA 6 categories, groups, regions, types, and UI fields.
 */
export function translateTermToAr(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (LABEL_TRANSLATIONS_AR[trimmed]) return LABEL_TRANSLATIONS_AR[trimmed];
  if (GROUP_TRANSLATIONS_AR[trimmed]) return GROUP_TRANSLATIONS_AR[trimmed];
  const lower = trimmed.toLowerCase();
  if (KIND_TRANSLATIONS_AR[lower]) return KIND_TRANSLATIONS_AR[lower];

  let out = trimmed;
  for (const [pattern, replacement] of PHRASE_TRANSLATIONS_AR) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function classifyKindToBucket(kindKey: string, group?: string): TacticalFilterBucketKey {
  const normalizedKind = kindKey.trim().toLowerCase();
  if (KIND_TO_BUCKET[normalizedKind]) return KIND_TO_BUCKET[normalizedKind];
  if (group) {
    const normalizedGroup = group.trim().toLowerCase();
    if (KIND_TO_BUCKET[normalizedGroup]) return KIND_TO_BUCKET[normalizedGroup];
  }
  // Auto-detect unknown/custom owner-added category as its own filter bucket
  return normalizedKind ? `custom:${normalizedKind}` : 'landmarks';
}

export function getBucketDescriptor(
  bucketKey: TacticalFilterBucketKey,
  locale: LocaleCode,
): { icon: string; colour: string; label: string } {
  const core = CORE_BUCKET_DEFINITIONS.find((b) => b.key === bucketKey);
  if (core) {
    return {
      icon: core.icon,
      colour: core.colour,
      label: locale === 'ar' ? core.labelAr : core.labelEn,
    };
  }
  const rawName = bucketKey.replace(/^custom:/, '');
  const formatted = rawName.charAt(0).toUpperCase() + rawName.slice(1);
  return {
    icon: '📌',
    colour: '#D4AF37',
    label: locale === 'ar' ? translateTermToAr(formatted) : formatted,
  };
}

export function getAutoDetectedCategorySummaries(
  items: OpenGta6Item[],
  discoveredIds: Set<string>,
): AutoDetectedCategorySummary[] {
  const counts = new Map<TacticalFilterBucketKey, { total: number; found: number }>();

  for (const item of items) {
    const bucket = item.bucket || classifyKindToBucket(item.kind, item.group);
    const prev = counts.get(bucket) || { total: 0, found: 0 };
    prev.total += 1;
    if (discoveredIds.has(item.id)) prev.found += 1;
    counts.set(bucket, prev);
  }

  const summaries: AutoDetectedCategorySummary[] = [];

  for (const def of CORE_BUCKET_DEFINITIONS) {
    const stat = counts.get(def.key);
    if (stat && stat.total > 0) {
      summaries.push({
        key: def.key,
        icon: def.icon,
        colour: def.colour,
        totalCount: stat.total,
        foundCount: stat.found,
        labelAr: def.labelAr,
        labelEn: def.labelEn,
      });
      counts.delete(def.key);
    }
  }

  // Any newly introduced custom category from imported JSON / Owner Studio is auto-detected & added immediately
  for (const [customKey, stat] of counts.entries()) {
    if (stat.total <= 0) continue;
    const rawName = customKey.replace(/^custom:/, '');
    const formatted = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    summaries.push({
      key: customKey,
      icon: '📌',
      colour: '#D4AF37',
      totalCount: stat.total,
      foundCount: stat.found,
      labelAr: translateTermToAr(formatted),
      labelEn: formatted,
      isCustom: true,
    });
  }

  return summaries;
}

export function getGta6GroupLabel(group: string, locale: LocaleCode): string {
  if (locale === 'ar') return GROUP_TRANSLATIONS_AR[group] || translateTermToAr(group);
  return group;
}

export function getGta6KindLabel(kindKey: string, fallbackName: string, locale: LocaleCode): string {
  if (locale === 'ar') {
    return KIND_TRANSLATIONS_AR[kindKey.toLowerCase()] || translateTermToAr(fallbackName);
  }
  return fallbackName;
}

export function loadOpenGta6DiscoveredIds(): string[] {
  try {
    const raw = localStorage.getItem(DISCOVERED_GTA6_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleOpenGta6DiscoveredId(itemId: string): string[] {
  const next = new Set(loadOpenGta6DiscoveredIds());
  if (next.has(itemId)) next.delete(itemId);
  else next.add(itemId);
  const arr = Array.from(next);
  try {
    localStorage.setItem(DISCOVERED_GTA6_KEY, JSON.stringify(arr));
  } catch {
    // Ignore quota issues
  }
  return arr;
}

/**
 * Converts owner-created or imported TacticalPins (CRS.Simple 0..1000) into OpenGta6Item objects
 * so newly created/imported pins and categories are auto-detected and counted immediately.
 */
export function mergeOwnerPinsIntoGta6Items(
  baseItems: OpenGta6Item[],
  ownerPins: TacticalPin[],
): OpenGta6Item[] {
  const existingIds = new Set(baseItems.map((i) => i.id));
  const extraItems: OpenGta6Item[] = [];

  const categoryIconMap: Record<PinCategory, string> = {
    car: '🚗',
    treasure: '💰',
    gold: '🪙',
    bank: '🏦',
    wildlife: '🦩',
    landmark: '🏛',
  };

  for (const pin of ownerPins) {
    if (pin.gameId !== 'gta6_leonida' || pin.status !== 'published') continue;
    // Skip starter seed pins if we already have full Open GTA 6 data unless user added/imported custom ones
    if (pin.id.startsWith('pin_gta6_') && baseItems.length > 0) continue;
    if (existingIds.has(pin.id)) continue;

    // Normalize 0..1000 starter coords onto 0..1024 Open GTA 6 grid (-y, x)
    const x = Math.max(0, Math.min(1024, pin.lng));
    const y = Math.max(0, Math.min(1024, pin.lat));
    const bucket = classifyKindToBucket(pin.category);

    extraItems.push({
      id: pin.id,
      kind: pin.category,
      bucket,
      x,
      y,
      lat: -y,
      lng: x,
      name: pin.title.en || pin.title.ar,
      nameAr: pin.title.ar || pin.title.en,
      type: pin.category,
      typeAr: getGta6KindLabel(pin.category, pin.category, 'ar'),
      description: pin.description.en || '',
      descriptionAr: pin.description.ar || pin.description.en || '',
      screenshotUrl: pin.previewImage,
      area: pin.sectorLabel || 'Leonida',
      areaAr: translateTermToAr(pin.sectorLabel || 'Leonida'),
      timingAr: pin.spawnTiming?.timingLabel.ar || 'متاح طوال اليوم (نهاري / ليلي)',
      timingEn: pin.spawnTiming?.timingLabel.en || 'Available Day / Night',
      group: 'Custom',
      colour: '#D4AF37',
      icon: categoryIconMap[pin.category] || '📌',
      kindLabel: pin.category,
      isPlace: false,
      isOwnerCustom: true,
    });
  }

  return extraItems.length > 0 ? [...extraItems, ...baseItems] : baseItems;
}

export function loadOpenGta6Dataset(): Promise<OpenGta6Dataset> {
  if (memoryDatasetPromise) return memoryDatasetPromise;

  memoryDatasetPromise = (async () => {
    interface RawLoc {
      id: string;
      kind?: string;
      x: number;
      y: number;
      name?: string;
      type?: string;
      description?: string;
      screenshot?: string;
      area?: string;
      region?: string;
      real_life?: string;
      service?: string;
      edition?: string;
    }
    interface RawLabel {
      name: string;
      x: number;
      y: number;
    }

    const [categories, rawLocations, rawPlaces, rawLabels] = await Promise.all([
      fetchJsonWithFallback<OpenGta6CategoriesData>(
        './data/gta6/categories.json',
        `${REMOTE_BASE}/data/categories.json`,
      ),
      fetchJsonWithFallback<RawLoc[]>(
        './data/gta6/locations.json',
        `${REMOTE_BASE}/data/locations.json`,
      ),
      fetchJsonWithFallback<RawLoc[]>(
        './data/gta6/places.json',
        `${REMOTE_BASE}/data/places.json`,
      ),
      fetchJsonWithFallback<RawLabel[]>(
        './data/gta6/labels.json',
        `${REMOTE_BASE}/data/labels.json`,
      ),
    ]);

    const kindMap = new Map<string, OpenGta6CategoryKind>();
    for (const k of categories.kinds) {
      kindMap.set(k.key, k);
    }

    const normalizeRaw = (raw: RawLoc, isPlace: boolean): OpenGta6Item | null => {
      const x = Number(raw.x);
      const y = Number(raw.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const kindKey = raw.kind || 'other';
      const meta = kindMap.get(kindKey);
      const groupName = meta?.group || (isPlace ? 'Places' : 'Other');
      const bucket = classifyKindToBucket(kindKey, groupName);
      const areaEn = raw.area || 'Leonida';
      const typeEn = raw.type || meta?.name || kindKey;
      const nameEn = raw.name || meta?.name || kindKey;
      const isNightOnly = kindKey === 'flamingo' || kindKey === 'gang' || kindKey === 'smash';
      const isDayOnly = kindKey === 'hoop' || kindKey === 'fishing' || kindKey === 'meditation';
      const timingAr = isNightOnly
        ? 'ليلاً فقط (ذروة الظهور الليلي)'
        : isDayOnly
          ? 'نهاري (أفضل ظهور في ضوء النهار)'
          : '24 ساعة (متاح ليلاً ونهاراً)';
      const timingEn = isNightOnly
        ? 'Night Only (Night Spawn)'
        : isDayOnly
          ? 'Daytime (Best Daylight Spawn)'
          : '24 Hours (Day & Night)';

      const rawShot = raw.screenshot?.trim();
      const screenshotUrl = rawShot
        ? rawShot.startsWith('http')
          ? rawShot
          : `${REMOTE_BASE}/${rawShot.replace(/^\/+/, '')}`
        : undefined;

      const areaArText = translateTermToAr(areaEn);
      const kindArText = getGta6KindLabel(kindKey, translateTermToAr(typeEn), 'ar');
      const fallbackDescEn = `${nameEn} — ${typeEn} located in ${areaEn}${raw.edition ? ` (${raw.edition} edition)` : ''}.`;
      const fallbackDescAr = `${translateTermToAr(nameEn)} — ${kindArText} في منطقة ${areaArText}${raw.edition ? ` (نسخة ${raw.edition})` : ''}.`;

      return {
        id: isPlace ? `place_${raw.id}` : String(raw.id),
        kind: kindKey,
        bucket,
        x,
        y,
        lat: -y,
        lng: x,
        name: nameEn,
        nameAr: translateTermToAr(nameEn),
        type: typeEn,
        typeAr: kindArText,
        description: raw.description || fallbackDescEn,
        descriptionAr: raw.description ? translateTermToAr(raw.description) : fallbackDescAr,
        screenshotUrl,
        area: areaEn,
        areaAr: areaArText,
        region: raw.region,
        regionAr: raw.region ? translateTermToAr(raw.region) : undefined,
        realLife: raw.real_life,
        service: raw.service,
        serviceAr: raw.service ? translateTermToAr(raw.service) : undefined,
        edition: raw.edition,
        timingAr,
        timingEn,
        group: groupName,
        colour: meta?.colour || '#D4AF37',
        icon: meta?.icon || '📍',
        kindLabel: meta?.name || kindKey,
        isPlace,
      };
    };

    const items: OpenGta6Item[] = [];
    const seenIds = new Set<string>();

    for (const loc of rawLocations) {
      const norm = normalizeRaw(loc, false);
      if (norm && !seenIds.has(norm.id)) {
        seenIds.add(norm.id);
        items.push(norm);
      }
    }
    for (const pl of rawPlaces) {
      const norm = normalizeRaw(pl, true);
      if (norm && !seenIds.has(norm.id)) {
        seenIds.add(norm.id);
        items.push(norm);
      }
    }

    const labels: OpenGta6RegionLabel[] = rawLabels
      .filter((l) => Number.isFinite(Number(l.x)) && Number.isFinite(Number(l.y)))
      .map((l) => ({
        name: l.name,
        nameAr: LABEL_TRANSLATIONS_AR[l.name] || translateTermToAr(l.name),
        x: Number(l.x),
        y: Number(l.y),
        lat: -Number(l.y),
        lng: Number(l.x),
      }));

    try {
      localStorage.setItem(
        CACHE_STORAGE_KEY,
        JSON.stringify({
          cachedAt: Date.now(),
          itemCount: items.length,
          kindCount: categories.kinds.length,
          labelCount: labels.length,
        }),
      );
    } catch {
      // Ignore storage quota warnings
    }

    return { categories, items, labels };
  })();

  return memoryDatasetPromise;
}
