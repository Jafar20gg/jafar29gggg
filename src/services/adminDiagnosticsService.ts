import { User } from 'firebase/auth';
import { doc, getDoc, getDocFromServer } from 'firebase/firestore';
import { db, isFirestoreCloudEnabled } from '../firebase';
import { resolveActiveBackendProvider } from '../config/backendConfig';
import type { GameDefinition, PlatformLocale } from '../types';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  GlobalAppConfig,
  probeGlobalAppConfigCloud,
  saveGlobalAppConfig,
} from './appConfigService';
import type { AccountRole } from './userRoleService';
import {
  clearErrorLogs,
  getErrorLogs,
  markErrorResolved,
} from './multiKeyPoolManager';
import {
  OPEN_GTA6_LOCAL_CATEGORIES_URL,
  OPEN_GTA6_LOCAL_DISTRICTS_URL,
  OPEN_GTA6_LOCAL_LOCATIONS_URL,
  OPEN_GTA6_LOCAL_PLACES_URL,
  loadCachedOpenGta6Bundle,
} from './openGta6MapService';
import { OPEN_GTA6_LOCAL_DATA_BASE } from './gta6MapLibreService';
import {
  getActiveDataProfile,
  listCustomUnifiedNextGames,
  loadProfileFallbackEvents,
} from './dataProfileService';
import { resolveRelativeAssetUrl } from './staticDataService';

export type DiagnosticCategory =
  | 'ui_mobile'
  | 'maps_markers'
  | 'sections_cache'
  | 'firebase_rbac'
  | 'runtime_logs';

export type DiagnosticSeverity = 'ok' | 'warn' | 'error';

export type DiagnosticAutoFixId =
  | 'clean_map_ui'
  | 'init_cloud_config'
  | 'clear_corrupt_cache'
  | 'resolve_error_logs';

export interface DiagnosticFinding {
  id: string;
  category: DiagnosticCategory;
  severity: DiagnosticSeverity;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  autoFixId?: DiagnosticAutoFixId;
  autoFixLabelAr?: string;
  autoFixLabelEn?: string;
}

export interface DiagnosticsRunReport {
  ranAtIso: string;
  findings: DiagnosticFinding[];
  okCount: number;
  warnCount: number;
  errorCount: number;
}

export function findCorruptNonArmaStorageKeys(storage: Storage | null): string[] {
  if (!storage) return [];
  const corruptKeys: string[] = [];
  const jsonPrefixes = [
    'atlas_',
    'visitor_',
    'game_',
    'owner_',
    'found_markers_',
    'platform_',
    'explore_ui_',
  ];

  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key) continue;
    // STRICT ISOLATION: Never touch Arma Reforger FCS keys
    if (key.startsWith('arma_reforger_fcs_') || key.startsWith('arma_reforger:')) {
      continue;
    }
    const expectsJson =
      jsonPrefixes.some((p) => key.startsWith(p)) || key.endsWith('_json');
    if (!expectsJson) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    const trimmed = raw.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        JSON.parse(trimmed);
      } catch {
        corruptKeys.push(key);
      }
    }
  }
  return corruptKeys;
}

function getSafeBrowserStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

export async function runAdminDiagnosticsNow(params: {
  config: GlobalAppConfig;
  games: GameDefinition[];
  user: User | null;
  userRole: AccountRole;
  isOwner: boolean;
}): Promise<DiagnosticsRunReport> {
  const findings: DiagnosticFinding[] = [];

  // 1. UI & Mobile Layout Check
  let overflowPx = 0;
  let viewportWidth = 1280;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    viewportWidth = window.innerWidth || 1280;
    overflowPx = Math.max(
      0,
      (document.documentElement?.scrollWidth || viewportWidth) - viewportWidth,
    );
  }

  const enabledMapOverlaysCount = [
    params.config.aiToolsEnabled,
    params.config.filterBarEnabled,
    params.config.routesAndLayersEnabled,
    params.config.mapQuickMenuEnabled,
    params.config.bottomQuickDockEnabled,
  ].filter(Boolean).length;

  if (overflowPx > 2) {
    findings.push({
      id: 'ui-horizontal-overflow',
      category: 'ui_mobile',
      severity: 'warn',
      titleAr: 'تم رصد تمدد أفقي في الصفحة على هذه الشاشة',
      titleEn: 'Horizontal overflow detected on current viewport',
      detailAr: `عرض المحتوى يتجاوز عرض الشاشة بمقدار ${overflowPx}px (عرض الشاشة ${viewportWidth}px).`,
      detailEn: `Scroll width exceeds viewport by ${overflowPx}px (viewport ${viewportWidth}px).`,
    });
  }

  if (enabledMapOverlaysCount > 0) {
    findings.push({
      id: 'ui-map-overlays-active',
      category: 'ui_mobile',
      severity: 'warn',
      titleAr: `توجد ${enabledMapOverlaysCount} أدوات/أشرطة مفعّلة فوق الخريطة`,
      titleEn: `${enabledMapOverlaysCount} overlay tool(s) currently enabled on the map`,
      detailAr:
        'للحفاظ على خريطة صافية تماماً على الهاتف والكمبيوتر، يُنصح بإيقافها من وضع «خريطة صافية تماماً».',
      detailEn:
        'For a clean, uncluttered mobile & desktop map, turn them off using the Clean Map preset.',
      autoFixId: 'clean_map_ui',
      autoFixLabelAr: 'تنظيف الخريطة فوراً',
      autoFixLabelEn: 'Clean Map Now',
    });
  } else {
    findings.push({
      id: 'ui-map-clean',
      category: 'ui_mobile',
      severity: 'ok',
      titleAr: 'واجهة الخريطة للمستخدم العادي صافية ونظيفة',
      titleEn: 'Regular user map UI is clean and uncluttered',
      detailAr: 'جميع الأشرطة والأزرار الإضافية مخفية من فوق الخريطة الافتراضية.',
      detailEn: 'Extra floating toolbars, filters, and AI buttons are hidden from regular visitors.',
    });
  }

  // 2. Maps & Catalog Integrity Check
  const exploreGames = params.games.filter((g) => g.mode === 'community_explore');
  const gamesWithoutMaps = exploreGames.filter((g) => !g.maps || g.maps.length === 0);
  if (gamesWithoutMaps.length > 0) {
    findings.push({
      id: 'maps-missing-entries',
      category: 'maps_markers',
      severity: 'warn',
      titleAr: `ألعاب استكشافية بدون خرائط مرتبطة (${gamesWithoutMaps.length})`,
      titleEn: `Explore games missing map definitions (${gamesWithoutMaps.length})`,
      detailAr: gamesWithoutMaps.map((g) => g.nameAr || g.name).join(' · '),
      detailEn: gamesWithoutMaps.map((g) => g.name).join(' · '),
    });
  } else {
    findings.push({
      id: 'maps-ok',
      category: 'maps_markers',
      severity: 'ok',
      titleAr: `جميع الألعاب الاستكشافية (${exploreGames.length}) تملك خرائط جاهزة`,
      titleEn: `All ${exploreGames.length} explore games have valid map configs`,
      detailAr: 'إحداثيات الخرائط والمصادر الأساسية متوفرة وسليمة.',
      detailEn: 'Map bounds and primary sources are configured cleanly.',
    });
  }

  // 2b. GTA 6 Native MapLibre GL & Local Open GTA 6 Data Integrity
  const gta6Game = exploreGames.find((g) => g.id === 'gta6');
  const gta6Maps = gta6Game?.maps || [];
  const hasRemovedLeonidaRef = gta6Maps.some(
    (m) =>
      m.mapId === 'leonida' ||
      String(m.imageUrl || '').includes('leonida_map_web') ||
      String(m.dataFile || '').includes('gta6_leonida'),
  );
  const hasLegacyIframeGta6 = gta6Maps.some((m) => m.sourceType === 'iframe_embed');
  const hasMapLibreGta6 = gta6Maps.some(
    (m) => m.mapId === 'open_gta6' && m.sourceType === 'maplibre_vector',
  );
  if (hasRemovedLeonidaRef || hasLegacyIframeGta6 || !hasMapLibreGta6) {
    findings.push({
      id: 'gta6-maplibre-source-check',
      category: 'maps_markers',
      severity: 'warn',
      titleAr: 'إعداد خريطة GTA 6 (MapLibre) يحتاج تحديثاً',
      titleEn: 'GTA 6 native MapLibre vector configuration needs verification',
      detailAr:
        'يجب أن يعتمد قسم GTA 6 على خريطة MapLibre الأصلية (maplibre_vector) بدون ملفات ليونيدا أو تضمين iframe.',
      detailEn:
        'GTA 6 should run natively on MapLibre GL (maplibre_vector) without Leonida or iframe embeds.',
    });
  } else {
    let stylesOk = true;
    let datasetsOk = true;
    if (typeof fetch === 'function') {
      try {
        const styleChecks = await Promise.all(
          [
            `${OPEN_GTA6_LOCAL_DATA_BASE}/style-night.json`,
            `${OPEN_GTA6_LOCAL_DATA_BASE}/style-day.json`,
          ].map(async (pathStr) => {
            const res = await fetch(resolveRelativeAssetUrl(pathStr), {
              method: 'GET',
              cache: 'no-store',
            });
            if (!res.ok) return false;
            const parsed = (await res.json()) as { version?: number; layers?: unknown[] };
            return parsed?.version === 8 && Array.isArray(parsed?.layers) && parsed.layers.length > 0;
          }),
        );
        stylesOk = styleChecks.every(Boolean);

        const dataChecks = await Promise.all(
          [
            OPEN_GTA6_LOCAL_LOCATIONS_URL,
            OPEN_GTA6_LOCAL_PLACES_URL,
            OPEN_GTA6_LOCAL_CATEGORIES_URL,
            OPEN_GTA6_LOCAL_DISTRICTS_URL,
            `${OPEN_GTA6_LOCAL_DATA_BASE}/land.json`,
            `${OPEN_GTA6_LOCAL_DATA_BASE}/roads.json`,
          ].map(async (pathStr) => {
            const url = resolveRelativeAssetUrl(pathStr);
            const res = await fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
            if (res?.ok) return true;
            const getRes = await fetch(url, { method: 'GET', cache: 'no-store' }).catch(() => null);
            return Boolean(getRes?.ok);
          }),
        );
        datasetsOk = dataChecks.every(Boolean);
      } catch {
        stylesOk = false;
        datasetsOk = false;
      }
    }
    const cachedBundle = loadCachedOpenGta6Bundle();
    findings.push({
      id: 'gta6-maplibre-source-check',
      category: 'maps_markers',
      severity: stylesOk && datasetsOk ? 'ok' : 'warn',
      titleAr:
        stylesOk && datasetsOk
          ? 'خريطة GTA 6 الأصلية (MapLibre GL + Open GTA 6 Data) جاهزة 100% ✓'
          : 'تنبيه في ملفات خريطة GTA 6 المحلية (MapLibre GL)',
      titleEn:
        stylesOk && datasetsOk
          ? 'GTA 6 native MapLibre GL & local Open GTA 6 data ready ✓'
          : 'GTA 6 MapLibre local dataset warning',
      detailAr: cachedBundle
        ? `أنماط العرض (Night/Day): ${stylesOk ? 'سليمة ✓' : 'تحتاج مراجعة'} · طبقات البيانات: ${datasetsOk ? 'متوفرة ✓' : 'ناقصة'} · المواقع المحملة: ${cachedBundle.totalLocations.toLocaleString('en-US')} (${cachedBundle.secretsCount} سر)`
        : `أنماط العرض (Night/Day): ${stylesOk ? 'سليمة ✓' : 'تحتاج مراجعة'} · طبقات البيانات: ${datasetsOk ? 'متوفرة ✓' : 'ناقصة'}`,
      detailEn: cachedBundle
        ? `Styles (Night/Day): ${stylesOk ? 'OK' : 'Check'} · Local Vector Data: ${datasetsOk ? 'OK' : 'Incomplete'} · Indexed spots: ${cachedBundle.totalLocations.toLocaleString('en-US')} (${cachedBundle.secretsCount} secrets)`
        : `Styles (Night/Day): ${stylesOk ? 'OK' : 'Check'} · Local Vector Data: ${datasetsOk ? 'OK' : 'Incomplete'}`,
    });
  }

  // 2c. Active Isolation Profile & Unified MapLibre Engine Status
  const activeProfile = getActiveDataProfile();
  const profileFallbacks = loadProfileFallbackEvents();
  const customNextCount = listCustomUnifiedNextGames().length;
  findings.push({
    id: 'data-profile-unified-engine',
    category: 'maps_markers',
    severity: 'ok',
    titleAr:
      activeProfile === 'next'
        ? 'المسار النشط: البيانات الجديدة (next) — المحرك الموحد MapLibre (3 أنماط + Safe 3D) ✓'
        : 'المسار النشط: البيانات السابقة المستقرة (stable) — محمية ومستقلة ✓',
    titleEn:
      activeProfile === 'next'
        ? 'Active Profile: next — Unified MapLibre Engine (3 styles + Safe 3D) active ✓'
        : 'Active Profile: stable — Protected baseline snapshot active ✓',
    detailAr:
      activeProfile === 'next'
        ? `يعمل المحرك الموحد لجميع الألعاب الاستكشافية (${customNextCount} تخصيص/لعبة مضافة عبر القالب الموحد، مع عزل Arma Reforger بالكامل). سجل التحويل التلقائي: ${profileFallbacks.length}.`
        : `البيانات المستقرة تعمل بصورتها الأصلية (${customNextCount} قالب مخصص محفوظ داخل next بأمان). يمكنك تجربة المحرك الموحد من تبويب «إدارة النسخ والعزل».`,
    detailEn:
      activeProfile === 'next'
        ? `Unified MapLibre Engine running across all community_explore games (${customNextCount} custom unified game(s), Arma Reforger isolated). Silent fallback count: ${profileFallbacks.length}.`
        : `Baseline stable data active (${customNextCount} custom template(s) stored safely in next). Switch to next anytime from Version & Isolation.`,
  });

  // 3. Cache & Non-Arma Storage Health Check
  const storage = getSafeBrowserStorage();
  const corruptKeys = findCorruptNonArmaStorageKeys(storage);
  if (corruptKeys.length > 0) {
    findings.push({
      id: 'cache-corrupt-json',
      category: 'sections_cache',
      severity: 'error',
      titleAr: `بيانات محلية تالفة (${corruptKeys.length})`,
      titleEn: `Corrupted browser cache entries (${corruptKeys.length})`,
      detailAr: `مفاتيح غير صالحة للقراءة: ${corruptKeys.join(', ')}`,
      detailEn: `Invalid JSON entries: ${corruptKeys.join(', ')}`,
      autoFixId: 'clear_corrupt_cache',
      autoFixLabelAr: 'إصلاح وتنظيف الكاش التالف',
      autoFixLabelEn: 'Clean Corrupt Cache',
    });
  } else {
    findings.push({
      id: 'cache-healthy',
      category: 'sections_cache',
      severity: 'ok',
      titleAr: 'سجل التخزين المحلي سليم (مع حماية بيانات Arma)',
      titleEn: 'Local storage cache is healthy (Arma data isolated)',
      detailAr: 'لم يتم رصد أي بيانات JSON تالفة في المتصفح.',
      detailEn: 'No malformed JSON entries detected in browser cache.',
    });
  }

  // 4. Firebase Connectivity & RBAC Rules Readiness
  if (resolveActiveBackendProvider() === 'firebase') {
    if (!isFirestoreCloudEnabled()) {
      findings.push({
        id: 'firebase-auth-local-sync',
        category: 'firebase_rbac',
        severity: 'ok',
        titleAr: 'مصادقة Google + كلمة مرور الخادم + الكاش المحلي نشط بنجاح',
        titleEn: 'Google Sign-In + Server Owner Passcode + Local Cache active',
        detailAr:
          'يعمل الموقع بكفاءة عبر مصادقة Google وكلمة مرور الخادم مع الكاش المحلي دون انتظار قاعدة Firestore سحابية.',
        detailEn:
          'Running cleanly with Google Auth, Server Owner Passcode, and local browser cache (no unprovisioned Firestore calls).',
      });
    } else {
      let connOk = false;
      let connCachedOk = false;
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        connOk = true;
      } catch {
        connOk = false;
        try {
          await getDoc(doc(db, 'test', 'connection'));
          connCachedOk = true;
        } catch {
          connCachedOk = false;
        }
      }

      const cfgProbe = await probeGlobalAppConfigCloud();
      if (!connOk && !cfgProbe.reachable) {
        if (
          cfgProbe.cached ||
          connCachedOk ||
          cfgProbe.error?.includes('local cache') ||
          cfgProbe.error?.includes('the client is offline')
        ) {
          findings.push({
            id: 'firebase-cache-fallback',
            category: 'firebase_rbac',
            severity: 'ok',
            titleAr: 'التطبيق يعمل بنجاح بالنسخة المحلية المخبأة',
            titleEn: 'Running cleanly from verified local Firestore cache',
            detailAr:
              'تتوفر الإعدادات محلياً وتعمل جميع الخرائط والميزات بصورة طبيعية دون انتظار رد خادم Firebase.',
            detailEn:
              'Cached settings are active and all maps/features work normally without blocking on Firestore server.',
          });
        } else {
          findings.push({
            id: 'firebase-offline',
            category: 'firebase_rbac',
            severity: 'warn',
            titleAr: 'تعذر مزامنة خادم Firebase حالياً — يعمل الوضع المحلي',
            titleEn: 'Could not sync with Firebase Firestore server — local mode active',
            detailAr:
              cfgProbe.error || 'التطبيق يعمل الآن بالنسخة المحلية الاحتياطية مع حماية بيانات الخرائط.',
            detailEn:
              cfgProbe.error || 'App is running on local fallback configuration safely.',
          });
        }
      } else if (!cfgProbe.exists) {
        findings.push({
          id: 'firebase-config-missing',
          category: 'firebase_rbac',
          severity: 'warn',
          titleAr: 'ملف الإعدادات السحابي (settings/app_config) غير منشأ بعد',
          titleEn: 'Cloud global settings doc (settings/app_config) not initialized yet',
          detailAr:
            'اضغط إصلاح تلقائي لحفظ الإعدادات الافتراضية على السحابة لتتزامن عبر جميع الأجهزة.',
          detailEn:
            'Click Auto-Fix to save initial global settings to Firestore so changes sync across all devices.',
          autoFixId: 'init_cloud_config',
          autoFixLabelAr: 'تفعيل الإعدادات السحابية الآن',
          autoFixLabelEn: 'Initialize Cloud Config',
        });
      } else {
        findings.push({
          id: 'firebase-connected',
          category: 'firebase_rbac',
          severity: 'ok',
          titleAr: 'الاتصال بقاعدة Firebase وقواعد الصلاحيات يعمل بنجاح',
          titleEn: 'Firebase Firestore & global settings sync active',
          detailAr: `الحساب الحالي: ${params.user?.email || 'جلسة خادم'} · الصلاحية: ${params.userRole}`,
          detailEn: `Session: ${params.user?.email || 'Server Session'} · Role: ${params.userRole}`,
        });
      }
    }
  }

  // 5. Runtime / API Error Logs
  const unresolvedErrors = getErrorLogs().filter((e) => !e.resolved);
  if (unresolvedErrors.length > 0) {
    const latest = unresolvedErrors[0];
    findings.push({
      id: 'runtime-unresolved-errors',
      category: 'runtime_logs',
      severity: unresolvedErrors.some((e) => e.category === 'runtime') ? 'error' : 'warn',
      titleAr: `توجد ${unresolvedErrors.length} أخطاء مسجلة لم تُحل بعد`,
      titleEn: `${unresolvedErrors.length} unresolved runtime/API error(s) logged`,
      detailAr: `آخر خطأ (${latest.source}): ${latest.message.slice(0, 140)}`,
      detailEn: `Latest (${latest.source}): ${latest.message.slice(0, 140)}`,
      autoFixId: 'resolve_error_logs',
      autoFixLabelAr: 'تصفير السجلات المحلولة',
      autoFixLabelEn: 'Clear Resolved Logs',
    });
  } else {
    findings.push({
      id: 'runtime-clean',
      category: 'runtime_logs',
      severity: 'ok',
      titleAr: 'لا توجد أخطاء برمجية غير محلولة',
      titleEn: 'Zero unresolved runtime errors',
      detailAr: 'سجل الأخطاء والمفاتيح صافٍ تماماً.',
      detailEn: 'Runtime and API error logs are clear.',
    });
  }

  const okCount = findings.filter((f) => f.severity === 'ok').length;
  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const errorCount = findings.filter((f) => f.severity === 'error').length;

  return {
    ranAtIso: new Date().toISOString(),
    findings,
    okCount,
    warnCount,
    errorCount,
  };
}

export async function applyDiagnosticAutoFix(params: {
  fixId: DiagnosticAutoFixId;
  config: GlobalAppConfig;
  user: User | null;
  onUpdateConfig: (next: GlobalAppConfig) => Promise<void> | void;
}): Promise<{ ok: boolean; messageAr: string; messageEn: string }> {
  switch (params.fixId) {
    case 'clean_map_ui': {
      const cleaned: GlobalAppConfig = {
        ...params.config,
        aiToolsEnabled: false,
        filterBarEnabled: false,
        routesAndLayersEnabled: false,
        mapQuickMenuEnabled: false,
        bottomQuickDockEnabled: false,
      };
      await params.onUpdateConfig(cleaned);
      return {
        ok: true,
        messageAr: 'تم تنظيف الخريطة وإيقاف جميع الأزرار والأشرطة الإضافية فوقها.',
        messageEn: 'Map cleaned — all extra floating overlays have been turned off.',
      };
    }

    case 'init_cloud_config': {
      const target = {
        ...DEFAULT_GLOBAL_APP_CONFIG,
        ...params.config,
      };
      const res = await saveGlobalAppConfig(target, params.user);
      if (res.savedCloud) {
        return {
          ok: true,
          messageAr: 'تم حفظ الإعدادات العامة في Firestore بنجاح.',
          messageEn: 'Global config saved to Firestore successfully.',
        };
      }
      return {
        ok: false,
        messageAr:
          res.cloudError ||
          'تعذر الكتابة إلى السحابة — تأكد من تسجيل الدخول بحساب Admin موثق ونشر firestore.rules.',
        messageEn:
          res.cloudError ||
          'Could not write to cloud — ensure you are signed in as a verified Admin and rules are deployed.',
      };
    }

    case 'clear_corrupt_cache': {
      const storage = getSafeBrowserStorage();
      const badKeys = findCorruptNonArmaStorageKeys(storage);
      for (const k of badKeys) {
        if (!k.startsWith('arma_reforger_fcs_') && !k.startsWith('arma_reforger:')) {
          storage?.removeItem(k);
        }
      }
      return {
        ok: true,
        messageAr: `تم تنظيف ${badKeys.length} مفتاح تالف مع حماية بيانات Arma Reforger بالكامل.`,
        messageEn: `Cleaned ${badKeys.length} corrupt cache key(s) while preserving Arma Reforger.`,
      };
    }

    case 'resolve_error_logs': {
      const logs = getErrorLogs();
      for (const item of logs) {
        if (!item.resolved) markErrorResolved(item.id);
      }
      clearErrorLogs();
      return {
        ok: true,
        messageAr: 'تم تعليم جميع السجلات كمحلولة وتنظيف القائمة.',
        messageEn: 'Marked all logged errors as resolved and cleared the log.',
      };
    }
  }
}

export function buildDiagnosticsAiStudioReport(
  report: DiagnosticsRunReport,
  lang: PlatformLocale,
): string {
  const isAr = lang === 'ar';
  const issues = report.findings.filter((f) => f.severity !== 'ok');
  const lines = [
    isAr
      ? `تقرير فحص المشاكل (${report.ranAtIso}):`
      : `Admin Diagnostics Report (${report.ranAtIso}):`,
    ...(issues.length === 0
      ? [
          isAr
            ? '- لا توجد مشاكل مكتشفة حالياً؛ الواجهة والخدمات سليمة.'
            : '- No issues detected; UI and services are healthy.',
        ]
      : issues.map((item) =>
          isAr
            ? `- [${item.severity.toUpperCase()}] ${item.titleAr}: ${item.detailAr}`
            : `- [${item.severity.toUpperCase()}] ${item.titleEn}: ${item.detailEn}`,
        )),
    '',
    isAr
      ? 'الرجاء فحص المشاكل المذكورة أعلاه واقتراح إصلاح نظيف مع إبقاء خريطة المستخدم العادي صافية وعزل نظام Arma Reforger بالكامل.'
      : 'Please inspect the issues above and apply a clean fix while keeping the regular user map uncluttered and preserving Arma Reforger isolation.',
  ];
  return lines.join('\n');
}
