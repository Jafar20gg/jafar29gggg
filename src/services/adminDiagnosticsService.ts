import { User } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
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
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        connOk = true;
      } catch {
        connOk = false;
      }

      const cfgProbe = await probeGlobalAppConfigCloud();
      if (!connOk && !cfgProbe.reachable) {
        findings.push({
          id: 'firebase-offline',
          category: 'firebase_rbac',
          severity: 'error',
          titleAr: 'تعذر الوصول إلى خادم Firebase حالياً',
          titleEn: 'Could not reach Firebase Firestore server',
          detailAr: cfgProbe.error || 'التطبيق يعمل الآن بالنسخة المحلية الاحتياطية.',
          detailEn: cfgProbe.error || 'App is using local fallback configuration.',
        });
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
