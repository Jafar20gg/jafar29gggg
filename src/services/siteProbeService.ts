import { TERRAINS } from '../data/maps';
import { calculateFiringSolution, WEAPONS } from '../data/ballistics';
import type { ExploreMapConfig, GameDefinition, GameNewsItem, MapSourceType } from '../types';
import { isGoogleRedirectUrl, probeAndVerifyMapSource } from './mapImageService';
import {
  loadLocalGameSecrets,
  loadLocalNewsItems,
  loadVisitorMarkers,
  resolveRelativeAssetUrl,
} from './staticDataService';
import { getErrorLogs, type AppErrorLogItem } from './multiKeyPoolManager';
import {
  OPEN_GTA6_LOCAL_CATEGORIES_URL,
  OPEN_GTA6_LOCAL_DISTRICTS_URL,
  OPEN_GTA6_LOCAL_LOCATIONS_URL,
  OPEN_GTA6_LOCAL_PLACES_URL,
  loadCachedOpenGta6Bundle,
} from './openGta6MapService';
import { OPEN_GTA6_LOCAL_DATA_BASE } from './gta6MapLibreService';
import { getActiveDataProfile, runNextTemplatesAudit } from './dataProfileService';
import type { StrictAgentChannel } from './strictIsolatedAgentHub';
import { verifyAndCloseIssuesFromProbe } from './supervisorAgent';
import { syncSupabaseStateRecord } from './supabaseAdapter';

export interface ProbeIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  area: 'map' | 'secrets' | 'news' | 'arma_readonly' | 'runtime' | 'homepage_seo';
  gameId?: string;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  latencyMs?: number;
  statusCode?: number;
  suggestedAgent: StrictAgentChannel;
  suggestedFile?: string;
}

export interface MapSourceProbeEntry {
  mapId: string;
  sourceUrl: string;
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  reasonAr: string;
}

export interface GameProbeReport {
  gameId: string;
  titleAr: string;
  titleEn: string;
  mapsChecked: MapSourceProbeEntry[];
  brokenMapCount: number;
  markersCount: number;
  secretsCount: number;
  untranslatedCount: number;
  cardImageOk: boolean | null;
  issues: ProbeIssue[];
}

export interface ArmaTerrainReadOnlyCheck {
  terrainId: string;
  name: string;
  ok: boolean;
  latencyMs: number;
  statusLabel: string;
  statusCode?: number;
  tileUrlTested: string;
}

export interface HomepageSeoAudit {
  online: boolean;
  offlineBannerLeak: boolean;
  robotsTxtOk: boolean;
  robotsTxtStatus?: number;
  sitemapXmlOk: boolean;
  sitemapXmlStatus?: number;
  publicAdminGateHidden: boolean;
}

export interface ProbeSummaryTableItem {
  id: string;
  issueName: string;
  location: string;
  rootCause: string;
  fixSteps: string;
  severity: 'critical' | 'warning' | 'info';
}

export interface AutonomousSiteProbeReport {
  id: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  fromCache?: boolean;
  cacheExpiresAt?: string;
  totalChecks: number;
  passedChecks: number;
  warningCount: number;
  criticalCount: number;
  homepageAudit?: HomepageSeoAudit;
  armaReadOnlyStatus: {
    protected: true;
    terrainsChecked: ArmaTerrainReadOnlyCheck[];
    ballisticsOk: boolean;
    weaponsCount: number;
    arabicFontReady: boolean;
  };
  gameReports: GameProbeReport[];
  newsAudit: {
    totalItems: number;
    externalRedirectCount: number;
    missingLocaleCount: number;
    issues: ProbeIssue[];
  };
  unresolvedErrors: AppErrorLogItem[];
  issues: ProbeIssue[];
  summaryItems?: ProbeSummaryTableItem[];
}

export const PROBE_TTL_CACHE_MS = 120_000;

interface CachedProbeEntry {
  key: string;
  expiresAtMs: number;
  report: AutonomousSiteProbeReport;
}

let cachedProbeEntry: CachedProbeEntry | null = null;

export function clearProbeCache(): void {
  cachedProbeEntry = null;
}

function nowPerf(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

async function probeHeadUrlReadOnly(rawPath: string, timeoutMs = 4500): Promise<{
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  statusLabel: string;
  resolvedUrl: string;
}> {
  const resolvedUrl = resolveRelativeAssetUrl(rawPath);
  const start = nowPerf();
  if (typeof fetch !== 'function') {
    return {
      ok: false,
      latencyMs: 0,
      statusLabel: 'Fetch Unavailable',
      resolvedUrl,
    };
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    let res = await fetch(resolvedUrl, {
      method: 'HEAD',
      cache: 'no-store',
      ...(ctrl ? { signal: ctrl.signal } : {}),
    }).catch(() => null);

    // Some static servers/proxies reject HEAD (405/501) while GET succeeds cleanly
    if (!res || (!res.ok && (res.status === 405 || res.status === 501 || res.status === 403))) {
      res = await fetch(resolvedUrl, {
        method: 'GET',
        cache: 'no-store',
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
    }

    const latencyMs = Math.max(1, Math.round(nowPerf() - start));
    return {
      ok: res.ok,
      latencyMs,
      statusCode: res.status,
      statusLabel: res.ok ? `OK (${res.status})` : `HTTP ${res.status}`,
      resolvedUrl,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(nowPerf() - start));
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      latencyMs,
      statusLabel: isAbort ? 'Timeout' : 'CORS / Network Error',
      resolvedUrl,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probeTileSampleReadOnly(tileTemplate: string): Promise<{
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  statusLabel: string;
  resolvedUrl: string;
}> {
  const samplePath = tileTemplate
    .replace('{z}', '2')
    .replace('{x}', '1')
    .replace('{y}', '1');
  return probeHeadUrlReadOnly(samplePath, 5000);
}

async function probeImageAssetReadOnly(rawUrl: string): Promise<{
  ok: boolean;
  statusCode?: number;
  statusLabel: string;
}> {
  const clean = (rawUrl || '').trim();
  if (!clean) return { ok: false, statusLabel: 'Empty URL' };
  const resolved = clean.startsWith('./') ? resolveRelativeAssetUrl(clean) : clean;
  if (typeof fetch !== 'function') {
    return { ok: false, statusLabel: 'Fetch Unavailable' };
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
  try {
    const res = await fetch(resolved, {
      method: 'HEAD',
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    return {
      ok: res.ok,
      statusCode: res.status,
      statusLabel: res.ok ? `OK (${res.status})` : `HTTP ${res.status}`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      statusLabel: isAbort ? 'Timeout' : 'CORS / Network Error',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function checkArmaBallisticsSanityReadOnly(): boolean {
  try {
    const everon = TERRAINS.everon;
    const m252 = WEAPONS[0];
    if (!everon || !m252) return false;
    const sol = calculateFiringSolution(
      m252,
      { x: everon.defaultWeapon[0], z: everon.defaultWeapon[1], alt: 65 },
      { x: everon.defaultTarget[0], z: everon.defaultTarget[1], alt: 72 },
      -1,
    );
    return (
      Number.isFinite(sol.horizontalDistance) &&
      sol.horizontalDistance > 0 &&
      Number.isFinite(sol.azimuthMils)
    );
  } catch {
    return false;
  }
}

/**
 * Real Autonomous Site Probe ("بعيون الذكاء الاصطناعي"):
 * Executes real network/image/tile latency checks, translation audits,
 * marker/secret density checks, news link verification, and strict READ-ONLY checks on Arma Reforger.
 * Zero mock data or fabricated percentages.
 */
export async function runAutonomousSiteProbe(params: {
  games: GameDefinition[];
  customMaps?: ExploreMapConfig[];
  newsItems?: GameNewsItem[];
  forceRefresh?: boolean;
  onProgress?: (statusAr: string) => void;
}): Promise<AutonomousSiteProbeReport> {
  const cacheKey = params.games.map((g) => g.id).join(',') + `|${(params.customMaps || []).length}|${(params.newsItems || []).length}`;
  const nowMs = Date.now();
  if (!params.forceRefresh && cachedProbeEntry && cachedProbeEntry.key === cacheKey && cachedProbeEntry.expiresAtMs > nowMs) {
    return {
      ...cachedProbeEntry.report,
      fromCache: true,
      cacheExpiresAt: new Date(cachedProbeEntry.expiresAtMs).toISOString(),
    };
  }

  const startedAtMs = nowMs;
  const startedPerf = nowPerf();
  const issues: ProbeIssue[] = [];
  let totalChecks = 0;
  let passedChecks = 0;

  // 0. Homepage, Online State, Admin Gate Isolation & SEO Files (robots.txt / sitemap.xml)
  params.onProgress?.('فحص الصفحة الرئيسية وحالة الاتصال وملفات SEO...');
  const [robotsProbe, sitemapProbe, gta6StyleProbe, gamesJsonProbe] = await Promise.all([
    probeHeadUrlReadOnly('./robots.txt', 3500),
    probeHeadUrlReadOnly('./sitemap.xml', 3500),
    probeHeadUrlReadOnly(`${OPEN_GTA6_LOCAL_DATA_BASE}/style-night.json`, 3500),
    probeHeadUrlReadOnly('./data/games.json', 3500),
  ]);

  const navOnline =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;
  const httpReachable = Boolean(
    robotsProbe.ok || sitemapProbe.ok || gta6StyleProbe.ok || gamesJsonProbe.ok,
  );
  const online = httpReachable || navOnline;
  let offlineBannerLeak = false;
  let publicAdminGateHidden = true;
  if (typeof document !== 'undefined') {
    try {
      const offlineBanner = document.querySelector('[data-testid="offline-indicator"], [role="status"][data-offline="true"]');
      if (online && offlineBanner) {
        offlineBannerLeak = true;
      }
      const leakedAdminBtn = document.querySelector('[data-public-admin-leak="true"]');
      if (leakedAdminBtn) {
        publicAdminGateHidden = false;
      }
    } catch {
      // ignore non-DOM errors
    }
  }

  totalChecks += 1;
  if (!offlineBannerLeak) {
    passedChecks += 1;
  } else {
    issues.push({
      id: 'offline_banner_false_positive',
      severity: 'warning',
      area: 'homepage_seo',
      titleAr: 'ظهور شريط وضع عدم الاتصال رغم وجود اتصال إنترنت نشط',
      titleEn: 'Offline indicator shown while navigator.onLine is true',
      detailAr: 'يجب فحص مكون PWAStatusBar والتأكد من إخفائه عند navigator.onLine === true.',
      suggestedAgent: 'auto_coding',
      suggestedFile: 'src/components/PWAStatusBar.tsx',
    });
  }

  totalChecks += 2;
  if (robotsProbe.ok) {
    passedChecks += 1;
  } else {
    issues.push({
      id: 'seo_robots_missing',
      severity: 'warning',
      area: 'homepage_seo',
      titleAr: `ملف robots.txt غير متاح (${robotsProbe.statusLabel})`,
      titleEn: `robots.txt unreachable (${robotsProbe.statusLabel})`,
      detailAr: `فشل فحص ${robotsProbe.resolvedUrl} بالحالة ${robotsProbe.statusLabel}`,
      latencyMs: robotsProbe.latencyMs,
      statusCode: robotsProbe.statusCode,
      suggestedAgent: 'auto_coding',
      suggestedFile: 'tools/generate-seo.mjs',
    });
  }

  if (sitemapProbe.ok) {
    passedChecks += 1;
  } else {
    issues.push({
      id: 'seo_sitemap_missing',
      severity: 'warning',
      area: 'homepage_seo',
      titleAr: `ملف sitemap.xml غير متاح (${sitemapProbe.statusLabel})`,
      titleEn: `sitemap.xml unreachable (${sitemapProbe.statusLabel})`,
      detailAr: `فشل فحص ${sitemapProbe.resolvedUrl} بالحالة ${sitemapProbe.statusLabel}`,
      latencyMs: sitemapProbe.latencyMs,
      statusCode: sitemapProbe.statusCode,
      suggestedAgent: 'auto_coding',
      suggestedFile: 'tools/generate-seo.mjs',
    });
  }

  const homepageAudit: HomepageSeoAudit = {
    online,
    offlineBannerLeak,
    robotsTxtOk: robotsProbe.ok,
    robotsTxtStatus: robotsProbe.statusCode,
    sitemapXmlOk: sitemapProbe.ok,
    sitemapXmlStatus: sitemapProbe.statusCode,
    publicAdminGateHidden,
  };

  // 1. Strict Read-Only Arma Reforger Probe (Everon / Arland / Kolguyev + Artillery FCS + Arabic Font)
  params.onProgress?.('فحص قراءة فقط (Read-Only) لبلاطات وحاسبة Arma Reforger...');
  const armaTerrains: ArmaTerrainReadOnlyCheck[] = [];
  for (const terrain of Object.values(TERRAINS)) {
    totalChecks += 1;
    const tileRes = await probeTileSampleReadOnly(terrain.layers.topo);
    if (tileRes.ok) {
      passedChecks += 1;
    } else {
      issues.push({
        id: `arma_tile_${terrain.id}`,
        severity: 'warning',
        area: 'arma_readonly',
        gameId: 'arma_reforger',
        titleAr: `تعثر تحميل بلاطة ${terrain.name} في Arma Reforger (فحص قراءة فقط)`,
        titleEn: `Arma Reforger ${terrain.name} tile check warning (Read-Only)`,
        detailAr: `الرابط ${tileRes.resolvedUrl} أعاد الحالة: ${tileRes.statusLabel} (${tileRes.latencyMs}ms). لم يتم تعديل أي ملف أو إعداد لـ Arma Reforger.`,
        latencyMs: tileRes.latencyMs,
        statusCode: tileRes.statusCode,
        suggestedAgent: 'health_guard',
        suggestedFile: 'src/data/maps.ts',
      });
    }
    armaTerrains.push({
      terrainId: terrain.id,
      name: terrain.name,
      ok: tileRes.ok,
      latencyMs: tileRes.latencyMs,
      statusLabel: tileRes.statusLabel,
      statusCode: tileRes.statusCode,
      tileUrlTested: tileRes.resolvedUrl,
    });
  }

  totalChecks += 1;
  const ballisticsOk = checkArmaBallisticsSanityReadOnly();
  if (ballisticsOk) {
    passedChecks += 1;
  } else {
    issues.push({
      id: 'arma_ballistics_sanity',
      severity: 'critical',
      area: 'arma_readonly',
      gameId: 'arma_reforger',
      titleAr: 'تنبيه حاسبة المدفعية في Arma Reforger (قراءة فقط)',
      titleEn: 'Arma Reforger ballistics sanity warning (Read-Only)',
      detailAr: 'فشل التحقق السريع من دالة calculateFiringSolution لخريطة Everon.',
      suggestedAgent: 'auto_coding',
      suggestedFile: 'src/data/ballistics.ts',
    });
  }

  let arabicFontReady = true;
  if (typeof document !== 'undefined' && document.fonts?.check) {
    try {
      arabicFontReady = document.fonts.check('14px Cairo') || document.fonts.check('14px "Noto Sans Arabic"');
    } catch {
      arabicFontReady = true;
    }
  }

  // 2. Real checks for all Community Explore Games (never touching arma_reforger)
  const exploreGames = params.games.filter(
    (g) => g.mode !== 'tactical_fcs' && g.id !== 'arma_reforger',
  );
  const gameReports: GameProbeReport[] = [];

  for (const game of exploreGames) {
    params.onProgress?.(`فحص خرائط وأسرار وترجمات: ${game.nameAr || game.name}...`);
    const gameIssues: ProbeIssue[] = [];
    const mapsForGame = [
      ...(game.maps || []),
      ...(params.customMaps || []).filter(
        (cm) => cm.gameId === game.id && !(game.maps || []).some((m) => m.mapId === cm.mapId),
      ),
    ];

    const mapsChecked: MapSourceProbeEntry[] = [];
    let brokenMapCount = 0;

    if (mapsForGame.length === 0) {
      totalChecks += 1;
      brokenMapCount += 1;
      const iss: ProbeIssue = {
        id: `no_maps_${game.id}`,
        severity: 'critical',
        area: 'map',
        gameId: game.id,
        titleAr: `اللعبة "${game.nameAr || game.name}" لا تحتوي على أي خريطة فعالة`,
        titleEn: `Game "${game.name}" has zero configured maps`,
        detailAr: 'يحتاج وكيل البيانات إلى إضافة مصدر خريطة صالح أو صورة بديلة.',
        suggestedAgent: 'data_secrets',
        suggestedFile: 'src/data/games.ts',
      };
      gameIssues.push(iss);
      issues.push(iss);
    }

    for (const m of mapsForGame.slice(0, 3)) {
      totalChecks += 1;
      const rawUrl = (m.primaryMapUrl || m.sourceUrl || m.imageUrl || '').trim();
      const resolvedSourceType: MapSourceType =
        m.sourceType ||
        (rawUrl.includes('{z}') && rawUrl.includes('{x}') ? 'xyz_tiles' : 'image_url');
      const probeStart = nowPerf();
      const verifyRes = await probeAndVerifyMapSource({
        sourceType: resolvedSourceType,
        sourceUrl: rawUrl,
        resolveUrl: resolveRelativeAssetUrl,
        timeoutMs: 4500,
      });
      const latencyMs = Math.max(1, Math.round(nowPerf() - probeStart));
      const statusMatch = `${verifyRes.reasonEn} ${verifyRes.reasonAr}`.match(/\b(400|401|403|404|408|415|429|500|502|503|504)\b/);
      const parsedStatus = statusMatch ? Number(statusMatch[1]) : undefined;
      if (verifyRes.ok) {
        passedChecks += 1;
      } else {
        brokenMapCount += 1;
        const iss: ProbeIssue = {
          id: `map_fail_${game.id}_${m.mapId}`,
          severity: m.backupSources && m.backupSources.length > 0 ? 'warning' : 'critical',
          area: 'map',
          gameId: game.id,
          titleAr: `مصدر خريطة "${m.nameAr || m.name}" فشل (${verifyRes.reasonAr})`,
          titleEn: `Map source "${m.name}" failed verification`,
          detailAr: `${rawUrl || '(فارغ)'} — ${verifyRes.reasonAr} (${latencyMs}ms)`,
          latencyMs,
          ...(parsedStatus ? { statusCode: parsedStatus } : {}),
          suggestedAgent: 'health_guard',
          suggestedFile: 'src/services/mapImageService.ts',
        };
        gameIssues.push(iss);
        issues.push(iss);
      }
      mapsChecked.push({
        mapId: m.mapId,
        sourceUrl: rawUrl,
        ok: verifyRes.ok,
        latencyMs,
        ...(parsedStatus ? { statusCode: parsedStatus } : {}),
        reasonAr: verifyRes.reasonAr,
      });
    }

    if (game.id === 'gta6') {
      const localVectorAssets: Array<{ id: string; label: string; url: string }> = [
        {
          id: 'open_gta6:style-night',
          label: 'style-night.json',
          url: `${OPEN_GTA6_LOCAL_DATA_BASE}/style-night.json`,
        },
        {
          id: 'open_gta6:style-day',
          label: 'style-day.json',
          url: `${OPEN_GTA6_LOCAL_DATA_BASE}/style-day.json`,
        },
        {
          id: 'open_gta6:locations',
          label: 'locations.json',
          url: OPEN_GTA6_LOCAL_LOCATIONS_URL,
        },
        {
          id: 'open_gta6:places',
          label: 'places.json',
          url: OPEN_GTA6_LOCAL_PLACES_URL,
        },
        {
          id: 'open_gta6:categories',
          label: 'categories.json',
          url: OPEN_GTA6_LOCAL_CATEGORIES_URL,
        },
        {
          id: 'open_gta6:districts',
          label: 'districts.json',
          url: OPEN_GTA6_LOCAL_DISTRICTS_URL,
        },
      ];
      for (const asset of localVectorAssets) {
        totalChecks += 1;
        const assetProbe = await probeHeadUrlReadOnly(asset.url, 4500);
        if (assetProbe.ok) {
          passedChecks += 1;
        } else {
          brokenMapCount += 1;
          const iss: ProbeIssue = {
            id: `gta6_vector_fail_${asset.label}`,
            severity: 'critical',
            area: 'map',
            gameId: 'gta6',
            titleAr: `ملف خريطة MapLibre GTA 6 مفقود أو تعذر تحميله (${asset.label})`,
            titleEn: `GTA 6 MapLibre local asset check failed (${asset.label})`,
            detailAr: `${asset.url} — ${assetProbe.statusLabel} (${assetProbe.latencyMs}ms)`,
            latencyMs: assetProbe.latencyMs,
            ...(assetProbe.statusCode ? { statusCode: assetProbe.statusCode } : {}),
            suggestedAgent: 'health_guard',
            suggestedFile: 'src/services/gta6MapLibreService.ts',
          };
          gameIssues.push(iss);
          issues.push(iss);
        }
        mapsChecked.push({
          mapId: asset.id,
          sourceUrl: asset.url,
          ok: assetProbe.ok,
          latencyMs: assetProbe.latencyMs,
          ...(assetProbe.statusCode ? { statusCode: assetProbe.statusCode } : {}),
          reasonAr: assetProbe.ok
            ? `ملف MapLibre محلي جاهز (${assetProbe.statusLabel})`
            : `تعذر الوصول للملف (${assetProbe.statusLabel})`,
        });
      }
    }

    // Secrets & Markers inspection
    const primaryMapId = mapsForGame[0]?.mapId || 'main';
    const localSecrets = loadLocalGameSecrets(game.id);
    const visitorMarkers = loadVisitorMarkers(game.id, primaryMapId);
    const openGta6Bundle = game.id === 'gta6' ? loadCachedOpenGta6Bundle() : null;
    const secretsCount =
      (game.secrets?.length || 0) + localSecrets.length + (openGta6Bundle?.secretsCount || 0);
    const markersCount = visitorMarkers.length + (openGta6Bundle?.totalLocations || 0);

    totalChecks += 1;
    if (secretsCount + markersCount >= 3) {
      passedChecks += 1;
    } else {
      const iss: ProbeIssue = {
        id: `low_secrets_${game.id}`,
        severity: 'warning',
        area: 'secrets',
        gameId: game.id,
        titleAr: `نقص في الأسرار والنقاط السرية للعبة ${game.nameAr || game.name} (${secretsCount + markersCount})`,
        titleEn: `Low secrets/markers density for ${game.name} (${secretsCount + markersCount})`,
        detailAr: `يوجد حالياً ${secretsCount} سر بالدليل و ${markersCount} علامة خريطة. يُستحسن تشغيل وكيل البيانات لجلب أماكن سرية جديدة.`,
        suggestedAgent: 'data_secrets',
        suggestedFile: 'src/services/autoMapSecretsInjector.ts',
      };
      gameIssues.push(iss);
      issues.push(iss);
    }

    // Translation gaps
    let untranslatedCount = 0;
    if (!game.nameAr?.trim() || game.nameAr.trim() === game.name.trim()) {
      untranslatedCount += 1;
    }
    if (!game.descriptionAr?.trim()) {
      untranslatedCount += 1;
    }
    for (const s of [...(game.secrets || []), ...localSecrets]) {
      if (!s.titleAr?.trim() || !s.descriptionAr?.trim()) {
        untranslatedCount += 1;
      }
    }
    if (untranslatedCount > 0) {
      const iss: ProbeIssue = {
        id: `missing_tr_${game.id}`,
        severity: 'info',
        area: 'secrets',
        gameId: game.id,
        titleAr: `نواقص ترجمة عربية في ${game.nameAr || game.name} (${untranslatedCount} حقل)`,
        titleEn: `Missing Arabic localization fields in ${game.name} (${untranslatedCount})`,
        detailAr: `تم رصد ${untranslatedCount} عنوان/وصف بدون نص عربي مخصص.`,
        suggestedAgent: 'data_secrets',
        suggestedFile: 'src/components/GamePortalTabs.tsx',
      };
      gameIssues.push(iss);
      issues.push(iss);
    }

    // Check card/preview image availability from primary map (if not iframe_embed or maplibre_vector) or secret cover
    let cardImageOk: boolean | null = null;
    const primaryMapImage =
      mapsForGame[0]?.sourceType === 'iframe_embed' ||
      mapsForGame[0]?.sourceType === 'maplibre_vector'
        ? ''
        : mapsForGame[0]?.imageUrl?.trim() || '';
    const cardPreviewUrl =
      primaryMapImage ||
      game.secrets?.find((s) => s.imageUrl?.trim())?.imageUrl?.trim() ||
      '';
    if (cardPreviewUrl) {
      totalChecks += 1;
      const cardProbe = await probeImageAssetReadOnly(cardPreviewUrl);
      cardImageOk = cardProbe.ok;
      if (cardImageOk) {
        passedChecks += 1;
      } else {
        const iss: ProbeIssue = {
          id: `banner_fail_${game.id}`,
          severity: 'warning',
          area: 'map',
          gameId: game.id,
          titleAr: `تعذر تحميل صورة معاينة اللعبة ${game.nameAr || game.name}`,
          titleEn: `Failed to load preview image for ${game.name}`,
          detailAr: `الرابط ${cardPreviewUrl} أعاد الحالة: ${cardProbe.statusLabel}.`,
          ...(cardProbe.statusCode ? { statusCode: cardProbe.statusCode } : {}),
          suggestedAgent: 'health_guard',
          suggestedFile: 'src/components/GamePortalTabs.tsx',
        };
        gameIssues.push(iss);
        issues.push(iss);
      }
    }

      gameReports.push({
      gameId: game.id,
      titleAr: game.nameAr || game.name,
      titleEn: game.name,
      mapsChecked,
      brokenMapCount,
      markersCount,
      secretsCount,
      untranslatedCount,
      cardImageOk,
      issues: gameIssues,
    });
  }

  // 2b. Unified MapLibre Engine (next profile) verification when `next` is active
  if (getActiveDataProfile() === 'next') {
    params.onProgress?.('فحص قوالب المحرك الموحد لمسار البيانات الجديدة (next)...');
    const nextAudit = await runNextTemplatesAudit(exploreGames);
    for (const entry of nextAudit) {
      totalChecks += 1;
      if (entry.configOk && entry.markersOk) {
        passedChecks += 1;
      } else {
        issues.push({
          id: `next_template_${entry.gameId}`,
          severity: 'warning',
          area: 'map',
          gameId: entry.gameId,
          titleAr: `قالب مسار next للعبة ${entry.nameAr} يحتاج مراجعة`,
          titleEn: `Next profile template check failed for ${entry.nameEn}`,
          detailAr: entry.errors.join(' · ') || 'تعذر التحقق من ملفات next الموحدة؛ سيعمل Fallback إلى stable تلقائياً.',
          suggestedAgent: 'health_guard',
          suggestedFile: `public/data/next/${entry.gameId}/config.json`,
        });
      }

      if (entry.markersOk) {
        totalChecks += 1;
        const missingAr = entry.missingArabicCount || 0;
        if (missingAr === 0) {
          passedChecks += 1;
        } else {
          issues.push({
            id: `missing_next_tr_${entry.gameId}`,
            severity: 'info',
            area: 'secrets',
            gameId: entry.gameId,
            titleAr: `نواقص تعريب داخل مسار next للعبة ${entry.nameAr} (${missingAr})`,
            titleEn: `Missing Arabic localization in next/${entry.gameId} (${missingAr})`,
            detailAr: `يوجد ${missingAr} سجل في markers.geojson بحاجة لإكمال العنوان أو الوصف العربي.`,
            suggestedAgent: 'data_secrets',
            suggestedFile: `public/data/next/${entry.gameId}/markers.geojson`,
          });
        }
      }
    }
  }

  // 3. Real News Redirect & Localization Audit
  params.onProgress?.('فحص شريط الأخبار ومنع روابط التحويل الخارجية...');
  const mergedNews =
    params.newsItems && params.newsItems.length > 0 ? params.newsItems : loadLocalNewsItems();
  const newsIssues: ProbeIssue[] = [];
  let externalRedirectCount = 0;
  let missingLocaleCount = 0;

  for (const n of mergedNews) {
    if (n.linkUrl && isGoogleRedirectUrl(n.linkUrl)) {
      externalRedirectCount += 1;
    }
    if (!n.title?.ar?.trim() || !n.title?.en?.trim()) {
      missingLocaleCount += 1;
    }
  }

  totalChecks += 1;
  if (externalRedirectCount === 0) {
    passedChecks += 1;
  } else {
    const iss: ProbeIssue = {
      id: 'news_external_redirect',
      severity: 'critical',
      area: 'news',
      titleAr: `تم اكتشاف ${externalRedirectCount} خبر يحتوي على رابط تحويل Google`,
      titleEn: `Detected ${externalRedirectCount} news items with external Google redirect links`,
      detailAr: 'يجب تنظيف روابط الأخبار وإزالة أي google.com/url عبر وكيل الأخبار.',
      suggestedAgent: 'news_publish',
      suggestedFile: 'src/services/multiGameNewsFeed.ts',
    };
    newsIssues.push(iss);
    issues.push(iss);
  }

  if (missingLocaleCount > 0) {
    const iss: ProbeIssue = {
      id: 'news_missing_locale',
      severity: 'warning',
      area: 'news',
      titleAr: `أخبار تفتقد الصياغة العربية أو الإنجليزية (${missingLocaleCount})`,
      titleEn: `News items missing ar/en headline (${missingLocaleCount})`,
      detailAr: 'يجب استكمال الترجمة المختصرة عبر وكيل news_publish.',
      suggestedAgent: 'news_publish',
      suggestedFile: 'src/services/multiGameNewsFeed.ts',
    };
    newsIssues.push(iss);
    issues.push(iss);
  }

  // 4. Recent unresolved runtime/AI errors
  const unresolvedErrors = getErrorLogs().filter((e) => !e.resolved).slice(0, 15);
  for (const errItem of unresolvedErrors.slice(0, 5)) {
    issues.push({
      id: `runtime_${errItem.id}`,
      severity: 'warning',
      area: 'runtime',
      titleAr: `خطأ مسجّل (${errItem.category}): ${errItem.source}`,
      titleEn: `Logged runtime error (${errItem.category}): ${errItem.source}`,
      detailAr: errItem.message.slice(0, 220),
      suggestedAgent: 'auto_coding',
      suggestedFile: errItem.fileName || 'src/App.tsx',
    });
  }

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const finishedAtMs = Date.now();
  const reportId = `probe_${finishedAtMs.toString(36)}`;

  // Let health_guard auto-verify and close awaiting/dispatched incidents ONLY if matching area now has zero open issues
  const openIssueAreas = new Set<string>(issues.map((i) => i.area));
  verifyAndCloseIssuesFromProbe({ openIssueAreas, probeId: reportId });

  const summaryItems: ProbeSummaryTableItem[] =
    issues.length > 0
      ? issues.slice(0, 12).map((iss) => ({
          id: iss.id,
          issueName: iss.titleAr,
          location: iss.suggestedFile || (iss.gameId ? `بوابة ${iss.gameId}` : `قسم ${iss.area}`),
          rootCause: iss.detailAr,
          fixSteps:
            iss.area === 'map'
              ? 'التبديل التلقائي للمصدر الاحتياطي وتمرير الجلب عبر /api/map-proxy.'
              : iss.area === 'news'
                ? 'تنقية الروابط وإكمال الصياغة الثنائية عبر وكيل news_publish.'
                : iss.area === 'secrets'
                  ? 'تشغيل وكيل data_secrets لسد نقص العلامات والترجمة بدون تكرار.'
                  : `معالجة المسار عبر وكيل ${iss.suggestedAgent} والتحقق من السجل الفعلي.`,
          severity: iss.severity,
        }))
      : [
          {
            id: 'all_healthy',
            issueName: 'كافة الأنظمة والخرائط تعمل بكفاءة',
            location: 'المنصة بالكامل (مع عزل Arma Reforger)',
            rootCause: `نجح ${passedChecks} من أصل ${totalChecks} فحص حقيقي مباشر.`,
            fixSteps: 'لا يلزم أي تدخل يدوي؛ مراقبة 24/7 مستمرة.',
            severity: 'info',
          },
        ];

  const report: AutonomousSiteProbeReport = {
    id: reportId,
    startedAt: new Date(startedAtMs).toISOString(),
    finishedAt: new Date(finishedAtMs).toISOString(),
    durationMs: Math.max(1, Math.round(nowPerf() - startedPerf)),
    fromCache: false,
    cacheExpiresAt: new Date(finishedAtMs + PROBE_TTL_CACHE_MS).toISOString(),
    totalChecks,
    passedChecks,
    warningCount,
    criticalCount,
    homepageAudit,
    armaReadOnlyStatus: {
      protected: true,
      terrainsChecked: armaTerrains,
      ballisticsOk,
      weaponsCount: WEAPONS.length,
      arabicFontReady,
    },
    gameReports,
    newsAudit: {
      totalItems: mergedNews.length,
      externalRedirectCount,
      missingLocaleCount,
      issues: newsIssues,
    },
    unresolvedErrors,
    issues,
    summaryItems,
  };

  cachedProbeEntry = {
    key: cacheKey,
    expiresAtMs: finishedAtMs + PROBE_TTL_CACHE_MS,
    report,
  };

  void syncSupabaseStateRecord('probe_reports', reportId, {
    id: reportId,
    passedChecks,
    totalChecks,
    warningCount,
    criticalCount,
    durationMs: report.durationMs,
    summaryItems,
  });

  return report;
}
