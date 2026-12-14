import { User } from 'firebase/auth';
import {
  doc,
  getDocFromCache,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db, isFirestoreCloudEnabled } from '../firebase';
import { resolveActiveBackendProvider } from '../config/backendConfig';
import type { GameDefinition, PlatformLocale } from '../types';
import {
  FirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
} from './communityMarkersService';

export interface GlobalAppSectionsConfig {
  secretsTab: boolean;
  settingsTab: boolean;
  newsTab: boolean;
  qaTab: boolean;
  landingNews: boolean;
  landingCatalog: boolean;
  landingAds: boolean;
}

export type GlobalAppSwitchKey =
  | 'aiToolsEnabled'
  | 'filterBarEnabled'
  | 'routesAndLayersEnabled'
  | 'mapQuickMenuEnabled'
  | 'bottomQuickDockEnabled'
  | 'topSearchBarEnabled';

export interface GlobalAppConfig {
  aiToolsEnabled: boolean;
  filterBarEnabled: boolean;
  routesAndLayersEnabled: boolean;
  mapQuickMenuEnabled: boolean;
  bottomQuickDockEnabled: boolean;
  topSearchBarEnabled: boolean;
  sections: GlobalAppSectionsConfig;
  disabledGameIds: string[];
  disabledMapKeys: string[];
  switchDocs: Record<GlobalAppSwitchKey, string>;
  updatedBy?: string;
  updatedAtMs?: number;
}

export const GLOBAL_APP_CONFIG_EVENT = 'atlas:global-app-config-updated';
const LOCAL_STORAGE_KEY = 'atlas_global_app_config_v1';

export const DEFAULT_SWITCH_DOCS: Record<GlobalAppSwitchKey, string> = {
  aiToolsEnabled:
    'يتحكم في إظهار أو إخفاء أدوات «جلب وإضافة أماكن سرية جديدة» و«تحديث الآن بالذكاء الاصطناعي» داخل أدوات المسؤول فقط.',
  filterBarEnabled:
    'يتحكم بإظهار أو إخفاء فلاتر التصنيف (الكل، أسرار، كنوز، ألغاز) فوق الخريطة للمستخدم.',
  routesAndLayersEnabled:
    'يعرض أو يخفي خطوط المسارات والطبقات الإضافية على الخريطة للحفاظ على وضوح الرؤية.',
  mapQuickMenuEnabled:
    'يعرض أو يخفي زر القائمة السريعة العائم (الثلاث نقاط) والأزرار السفلية الإضافية فوق الخريطة.',
  bottomQuickDockEnabled:
    'يتحكم بإظهار أو إخفاء شريط التنقل السفلي السريع («تبديل سريع، المحفوظات، بحث موحد»).',
  topSearchBarEnabled:
    'يتحكم بإظهار أو إخفاء شريط البحث السريع الموحد في الأعلى وفي صفحة البداية.',
};

export const SWITCH_META_LIST: Array<{
  key: GlobalAppSwitchKey;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}> = [
  {
    key: 'aiToolsEnabled',
    titleAr: 'أدوات الذكاء الاصطناعي والإضافة',
    titleEn: 'AI & Secret Discovery Tools',
    descAr: DEFAULT_SWITCH_DOCS.aiToolsEnabled,
    descEn: 'Controls showing or hiding "Scan & Add New Secrets" and "AI Update Now" inside Admin tools only.',
  },
  {
    key: 'filterBarEnabled',
    titleAr: 'شريط الفلاتر فوق الخريطة',
    titleEn: 'Map Filter Strip',
    descAr: DEFAULT_SWITCH_DOCS.filterBarEnabled,
    descEn: 'Shows or hides the category filter chips (All, Secrets, Treasures, Mysteries) over the map.',
  },
  {
    key: 'routesAndLayersEnabled',
    titleAr: 'المسارات والطبقات الإضافية',
    titleEn: 'Routes & Extra Map Layers',
    descAr: DEFAULT_SWITCH_DOCS.routesAndLayersEnabled,
    descEn: 'Shows or hides route polylines and extra overlays on the map for cleaner map visibility.',
  },
  {
    key: 'mapQuickMenuEnabled',
    titleAr: 'زر القائمة العائمة والأزرار السفلية على الخريطة',
    titleEn: 'Floating Map Menu & Quick Buttons',
    descAr: DEFAULT_SWITCH_DOCS.mapQuickMenuEnabled,
    descEn: 'Shows or hides the floating 3-dot quick menu and bottom map action buttons over the map.',
  },
  {
    key: 'bottomQuickDockEnabled',
    titleAr: 'الشريط السفلي السريع',
    titleEn: 'Bottom Quick-Access Dock',
    descAr: DEFAULT_SWITCH_DOCS.bottomQuickDockEnabled,
    descEn: 'Shows or hides the bottom floating dock ("Switch Map, Saved Spots, Search All").',
  },
  {
    key: 'topSearchBarEnabled',
    titleAr: 'شريط البحث السريع الموحد',
    titleEn: 'Unified Top Quick Search',
    descAr: DEFAULT_SWITCH_DOCS.topSearchBarEnabled,
    descEn: 'Shows or hides the global quick search bar in the top bar and landing header.',
  },
];

export const SECTION_META_LIST: Array<{
  key: keyof GlobalAppSectionsConfig;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}> = [
  {
    key: 'secretsTab',
    titleAr: 'قسم الأسرار والكنوز',
    titleEn: 'Secrets & Treasures Tab',
    descAr: 'يُظهر أو يُخفي تبويب الأسرار والكنوز داخل صفحة كل لعبة.',
    descEn: 'Shows or hides the Secrets & Treasures tab inside game portals.',
  },
  {
    key: 'settingsTab',
    titleAr: 'قسم دليل الإعدادات والأداء',
    titleEn: 'Settings & FPS Guide Tab',
    descAr: 'يُظهر أو يُخفي تبويب الإعدادات المقترحة للاعبين.',
    descEn: 'Shows or hides the recommended settings & FPS presets tab.',
  },
  {
    key: 'newsTab',
    titleAr: 'قسم أخبار اللعبة',
    titleEn: 'Game News Tab',
    descAr: 'يُظهر أو يُخفي تبويب الأخبار والتحديثات داخل صفحة كل لعبة.',
    descEn: 'Shows or hides the game news & updates tab inside game portals.',
  },
  {
    key: 'qaTab',
    titleAr: 'قسم الأسئلة والأجوبة (Q&A)',
    titleEn: 'Community Q&A Tab',
    descAr: 'يُظهر أو يُخفي تبويب أسئلة المجتمع وإجاباته داخل صفحة اللعبة.',
    descEn: 'Shows or hides the community questions & answers tab.',
  },
  {
    key: 'landingCatalog',
    titleAr: 'كتالوج الألعاب في صفحة البداية',
    titleEn: 'Landing Page Game Catalog',
    descAr: 'يعرض أو يخفي شبكة بطاقات الألعاب والفلاتر في الصفحة الرئيسية.',
    descEn: 'Shows or hides the game cards catalog grid on the landing page.',
  },
  {
    key: 'landingNews',
    titleAr: 'شريط وقسم الأخبار في صفحة البداية',
    titleEn: 'Landing Page News Feed',
    descAr: 'يعرض أو يخفي شريط الأخبار المتحرك وقسم آخر الأخبار في الصفحة الرئيسية.',
    descEn: 'Shows or hides the news ticker and news cards on the landing page.',
  },
  {
    key: 'landingAds',
    titleAr: 'شرائح الإعلانات في الموقع',
    titleEn: 'Site Promotional Banners',
    descAr: 'يتحكم بإظهار أو إخفاء الإعلانات في صفحة البداية وأعلى/أسفل التطبيق.',
    descEn: 'Shows or hides promotional ad strips across landing and workspace.',
  },
];

export const DEFAULT_GLOBAL_APP_CONFIG: GlobalAppConfig = {
  aiToolsEnabled: false,
  filterBarEnabled: false,
  routesAndLayersEnabled: false,
  mapQuickMenuEnabled: false,
  bottomQuickDockEnabled: false,
  topSearchBarEnabled: true,
  sections: {
    secretsTab: true,
    settingsTab: true,
    newsTab: true,
    qaTab: true,
    landingNews: true,
    landingCatalog: true,
    landingAds: true,
  },
  disabledGameIds: [],
  disabledMapKeys: [],
  switchDocs: { ...DEFAULT_SWITCH_DOCS },
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export function makeMapToggleKey(gameId: string, mapId: string): string {
  return `${gameId.trim().slice(0, 40)}:${mapId.trim().slice(0, 45)}`;
}

export function sanitizeGlobalAppConfig(raw: unknown): GlobalAppConfig {
  const rec = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawSections = (
    rec.sections && typeof rec.sections === 'object' ? rec.sections : {}
  ) as Record<string, unknown>;
  const rawDocs = (
    rec.switchDocs && typeof rec.switchDocs === 'object' ? rec.switchDocs : {}
  ) as Record<string, unknown>;

  const boolOr = (val: unknown, fallback: boolean): boolean =>
    typeof val === 'boolean' ? val : fallback;

  const disabledGameIds = Array.isArray(rec.disabledGameIds)
    ? Array.from(
        new Set(
          rec.disabledGameIds
            .filter((x): x is string => typeof x === 'string')
            .map((s) => s.trim().slice(0, 40))
            .filter(Boolean),
        ),
      ).slice(0, 100)
    : [];

  const disabledMapKeys = Array.isArray(rec.disabledMapKeys)
    ? Array.from(
        new Set(
          rec.disabledMapKeys
            .filter((x): x is string => typeof x === 'string')
            .map((s) => s.trim().slice(0, 90))
            .filter((s) => s.includes(':')),
        ),
      ).slice(0, 200)
    : [];

  const docOr = (k: GlobalAppSwitchKey): string => {
    const val = rawDocs[k];
    if (typeof val === 'string' && val.trim()) {
      return val.trim().slice(0, 240);
    }
    return DEFAULT_SWITCH_DOCS[k];
  };

  return {
    aiToolsEnabled: boolOr(rec.aiToolsEnabled, DEFAULT_GLOBAL_APP_CONFIG.aiToolsEnabled),
    filterBarEnabled: boolOr(rec.filterBarEnabled, DEFAULT_GLOBAL_APP_CONFIG.filterBarEnabled),
    routesAndLayersEnabled: boolOr(
      rec.routesAndLayersEnabled,
      DEFAULT_GLOBAL_APP_CONFIG.routesAndLayersEnabled,
    ),
    mapQuickMenuEnabled: boolOr(
      rec.mapQuickMenuEnabled,
      DEFAULT_GLOBAL_APP_CONFIG.mapQuickMenuEnabled,
    ),
    bottomQuickDockEnabled: boolOr(
      rec.bottomQuickDockEnabled,
      DEFAULT_GLOBAL_APP_CONFIG.bottomQuickDockEnabled,
    ),
    topSearchBarEnabled: boolOr(
      rec.topSearchBarEnabled,
      DEFAULT_GLOBAL_APP_CONFIG.topSearchBarEnabled,
    ),
    sections: {
      secretsTab: boolOr(rawSections.secretsTab, DEFAULT_GLOBAL_APP_CONFIG.sections.secretsTab),
      settingsTab: boolOr(rawSections.settingsTab, DEFAULT_GLOBAL_APP_CONFIG.sections.settingsTab),
      newsTab: boolOr(rawSections.newsTab, DEFAULT_GLOBAL_APP_CONFIG.sections.newsTab),
      qaTab: boolOr(rawSections.qaTab, DEFAULT_GLOBAL_APP_CONFIG.sections.qaTab),
      landingNews: boolOr(rawSections.landingNews, DEFAULT_GLOBAL_APP_CONFIG.sections.landingNews),
      landingCatalog: boolOr(
        rawSections.landingCatalog,
        DEFAULT_GLOBAL_APP_CONFIG.sections.landingCatalog,
      ),
      landingAds: boolOr(rawSections.landingAds, DEFAULT_GLOBAL_APP_CONFIG.sections.landingAds),
    },
    disabledGameIds,
    disabledMapKeys,
    switchDocs: {
      aiToolsEnabled: docOr('aiToolsEnabled'),
      filterBarEnabled: docOr('filterBarEnabled'),
      routesAndLayersEnabled: docOr('routesAndLayersEnabled'),
      mapQuickMenuEnabled: docOr('mapQuickMenuEnabled'),
      bottomQuickDockEnabled: docOr('bottomQuickDockEnabled'),
      topSearchBarEnabled: docOr('topSearchBarEnabled'),
    },
    ...(typeof rec.updatedBy === 'string' ? { updatedBy: rec.updatedBy.slice(0, 128) } : {}),
    ...(typeof rec.updatedAtMs === 'number' ? { updatedAtMs: rec.updatedAtMs } : {}),
  };
}

export function loadLocalGlobalAppConfig(): GlobalAppConfig {
  try {
    const raw = getSafeStorage()?.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return sanitizeGlobalAppConfig(DEFAULT_GLOBAL_APP_CONFIG);
    return sanitizeGlobalAppConfig(JSON.parse(raw));
  } catch {
    return sanitizeGlobalAppConfig(DEFAULT_GLOBAL_APP_CONFIG);
  }
}

export function saveLocalGlobalAppConfig(next: GlobalAppConfig): GlobalAppConfig {
  const sanitized = sanitizeGlobalAppConfig({
    ...next,
    updatedAtMs: Date.now(),
  });
  try {
    getSafeStorage()?.setItem(LOCAL_STORAGE_KEY, JSON.stringify(sanitized));
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(GLOBAL_APP_CONFIG_EVENT, { detail: sanitized }));
    }
  } catch {
    // ignore localStorage write restrictions
  }
  return sanitized;
}

export function subscribeGlobalAppConfig(
  onConfig: (config: GlobalAppConfig) => void,
  onCloudWarning?: (info: FirestoreErrorInfo) => void,
): () => void {
  onConfig(loadLocalGlobalAppConfig());

  const onLocalEvent = (ev: Event) => {
    const customEv = ev as CustomEvent<GlobalAppConfig>;
    if (customEv.detail) {
      onConfig(sanitizeGlobalAppConfig(customEv.detail));
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(GLOBAL_APP_CONFIG_EVENT, onLocalEvent);
  }

  let unsubSnapshot = () => {};
  if (resolveActiveBackendProvider() === 'firebase' && isFirestoreCloudEnabled()) {
    const path = 'settings/app_config';
    unsubSnapshot = onSnapshot(
      doc(db, 'settings', 'app_config'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const cleaned = sanitizeGlobalAppConfig({
            ...data,
            updatedAtMs:
              data.updatedAt && typeof data.updatedAt.toMillis === 'function'
                ? data.updatedAt.toMillis()
                : Date.now(),
          });
          saveLocalGlobalAppConfig(cleaned);
          onConfig(cleaned);
        }
      },
      (error) => {
        const errInfo: FirestoreErrorInfo = {
          error: error instanceof Error ? error.message : String(error),
          operationType: OperationType.GET,
          path,
          authInfo: {
            userId: auth.currentUser?.uid,
            email: auth.currentUser?.email,
            emailVerified: auth.currentUser?.emailVerified,
            isAnonymous: auth.currentUser?.isAnonymous,
            tenantId: auth.currentUser?.tenantId,
            providerInfo:
              auth.currentUser?.providerData?.map((p) => ({
                providerId: p.providerId,
                email: p.email,
              })) || [],
          },
        };
        console.warn('Global config listener fallback to local cache:', JSON.stringify(errInfo));
        onCloudWarning?.(errInfo);
      },
    );
  }

  return () => {
    unsubSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener(GLOBAL_APP_CONFIG_EVENT, onLocalEvent);
    }
  };
}

export async function saveGlobalAppConfigStrictCloud(
  next: GlobalAppConfig,
  user: User,
): Promise<void> {
  const sanitized = sanitizeGlobalAppConfig(next);
  const path = 'settings/app_config';
  try {
    await setDoc(doc(db, 'settings', 'app_config'), {
      aiToolsEnabled: sanitized.aiToolsEnabled,
      filterBarEnabled: sanitized.filterBarEnabled,
      routesAndLayersEnabled: sanitized.routesAndLayersEnabled,
      mapQuickMenuEnabled: sanitized.mapQuickMenuEnabled,
      bottomQuickDockEnabled: sanitized.bottomQuickDockEnabled,
      topSearchBarEnabled: sanitized.topSearchBarEnabled,
      sections: sanitized.sections,
      disabledGameIds: sanitized.disabledGameIds,
      disabledMapKeys: sanitized.disabledMapKeys,
      switchDocs: sanitized.switchDocs,
      updatedBy: user.uid.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveGlobalAppConfig(
  next: GlobalAppConfig,
  user: User | null,
): Promise<{ config: GlobalAppConfig; savedCloud: boolean; cloudError?: string }> {
  const localSaved = saveLocalGlobalAppConfig({
    ...next,
    updatedBy: user?.uid || 'local_admin',
  });

  if (
    resolveActiveBackendProvider() !== 'firebase' ||
    !isFirestoreCloudEnabled() ||
    !user ||
    !user.emailVerified
  ) {
    return { config: localSaved, savedCloud: false };
  }

  try {
    await saveGlobalAppConfigStrictCloud(localSaved, user);
    return { config: localSaved, savedCloud: true };
  } catch (err) {
    return {
      config: localSaved,
      savedCloud: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function probeGlobalAppConfigCloud(): Promise<{
  reachable: boolean;
  exists: boolean;
  cached?: boolean;
  error?: string;
}> {
  if (!isFirestoreCloudEnabled()) {
    return { reachable: false, exists: false };
  }
  try {
    const snap = await getDocFromServer(doc(db, 'settings', 'app_config'));
    return { reachable: true, exists: snap.exists() };
  } catch (err) {
    try {
      const cachedSnap = await getDocFromCache(doc(db, 'settings', 'app_config'));
      if (cachedSnap.exists()) {
        return { reachable: false, exists: true, cached: true };
      }
    } catch {
      // ignore cache miss
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.includes('does exist in the local cache')) {
      return { reachable: false, exists: true, cached: true };
    }
    return {
      reachable: false,
      exists: false,
      error: rawMsg,
    };
  }
}

export function isGameVisibleToVisitor(
  gameId: string,
  config: GlobalAppConfig,
): boolean {
  return !config.disabledGameIds.includes(gameId);
}

export function isMapVisibleToVisitor(
  gameId: string,
  mapId: string,
  config: GlobalAppConfig,
): boolean {
  if (!isGameVisibleToVisitor(gameId, config)) return false;
  return !config.disabledMapKeys.includes(makeMapToggleKey(gameId, mapId));
}

export function filterGamesForVisitor(
  games: GameDefinition[],
  config: GlobalAppConfig,
): GameDefinition[] {
  return games
    .filter((g) => isGameVisibleToVisitor(g.id, config))
    .map((g) => {
      if (g.mode === 'tactical_fcs' || !Array.isArray(g.maps)) return g;
      return {
        ...g,
        maps: g.maps.filter((m) => isMapVisibleToVisitor(g.id, m.mapId, config)),
      };
    });
}

export function getSwitchLocalizedDoc(
  key: GlobalAppSwitchKey,
  config: GlobalAppConfig,
  lang: PlatformLocale,
): string {
  if (lang === 'ar') {
    return config.switchDocs?.[key] || DEFAULT_SWITCH_DOCS[key];
  }
  const meta = SWITCH_META_LIST.find((s) => s.key === key);
  return meta?.descEn || DEFAULT_SWITCH_DOCS[key];
}
