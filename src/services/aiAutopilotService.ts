import { Type } from '@google/genai';
import type { User } from 'firebase/auth';
import type {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameDefinition,
  GameNewsItem,
  GameQuestionRecord,
  PlatformLocale,
} from '../types';
import {
  fetchShortNewsHeadlines,
  shortHeadlinesToGameNewsItems,
  validateAndNormalizeGitHubPat,
} from './aiCuratorAndSync';
import {
  auditMarkersWithGemini,
  draftQuestionAnswerWithGemini,
} from './aiModeratorService';
import { syncPlatformBundleToGitHub } from './githubSyncService';
import { sanitizeBackupSources } from './mapImageService';
import type { FailoverSwitchEvent } from './multiSourceService';
import { updateMarkerModerationCloud } from './communityMarkersService';
import { addCloudGameAnswer, saveLocalGameOrder } from './platformCatalogService';
import {
  addAnswerToLocalQuestion,
  loadLocalCustomMaps,
  loadLocalGameQuestions,
  loadLocalGameSecrets,
  loadOwnerGeminiKey,
  loadOwnerGitHubConfig,
  loadOwnerGitHubToken,
  loadVisitorMarkers,
  mergeGameSecretGuides,
  saveLocalCustomMap,
  saveLocalNewsItems,
  saveOwnerGitHubSyncStatus,
  saveVisitorMarkers,
  updateVisitorMarker,
} from './staticDataService';
import {
  getIsolatedKeys,
  resolveChannelKeyCandidates,
  runOnIsolatedChannel,
} from './strictIsolatedAgentHub';
import {
  loadSupervisorIssues,
  supervisorInspectAndDispatch,
  triggerTargetChannelFix,
} from './supervisorAgent';

const AUTOPILOT_SETTINGS_KEY = 'owner_ai_autopilot_settings_v1';
const AUTOPILOT_LOG_KEY = 'owner_ai_autopilot_log_v1';
const AUTOPILOT_LAST_SWEEP_KEY = 'owner_ai_autopilot_last_sweep_v1';

/** 6-hour automatic background sweep interval confirmed by Owner */
export const AUTOPILOT_6H_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface AiAutopilotSettings {
  enabled: boolean;
  autoReplyQa: boolean;
  autoHealMapIssues: boolean;
  autoVerifyMarkers: boolean;
  autoRefreshNews: boolean;
  autoSyncRepairsToGitHub: boolean;
}

export type AiAutopilotActionKind =
  | 'qa_reply'
  | 'map_heal'
  | 'marker_verify'
  | 'news_refresh'
  | 'catalog_sort'
  | 'github_sync'
  | 'supervisor_triage'
  | 'error';

export interface AiAutopilotLogEntry {
  id: string;
  kind: AiAutopilotActionKind;
  gameId: string;
  summaryAr: string;
  summaryEn: string;
  timestampMs: number;
  resolvedAutomatically: boolean;
}

export const DEFAULT_AI_AUTOPILOT_SETTINGS: AiAutopilotSettings = {
  enabled: true,
  autoReplyQa: true,
  autoHealMapIssues: true,
  autoVerifyMarkers: true,
  autoRefreshNews: true,
  autoSyncRepairsToGitHub: true,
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

export function loadAiAutopilotSettings(): AiAutopilotSettings {
  try {
    const raw = getSafeStorage()?.getItem(AUTOPILOT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AI_AUTOPILOT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiAutopilotSettings>;
    return {
      enabled: parsed.enabled !== false,
      autoReplyQa: parsed.autoReplyQa !== false,
      autoHealMapIssues: parsed.autoHealMapIssues !== false,
      autoVerifyMarkers: parsed.autoVerifyMarkers !== false,
      autoRefreshNews: parsed.autoRefreshNews !== false,
      autoSyncRepairsToGitHub: parsed.autoSyncRepairsToGitHub !== false,
    };
  } catch {
    return { ...DEFAULT_AI_AUTOPILOT_SETTINGS };
  }
}

export function saveAiAutopilotSettings(settings: AiAutopilotSettings): AiAutopilotSettings {
  const clean: AiAutopilotSettings = {
    enabled: Boolean(settings.enabled),
    autoReplyQa: Boolean(settings.autoReplyQa),
    autoHealMapIssues: Boolean(settings.autoHealMapIssues),
    autoVerifyMarkers: Boolean(settings.autoVerifyMarkers),
    autoRefreshNews: Boolean(settings.autoRefreshNews),
    autoSyncRepairsToGitHub: Boolean(settings.autoSyncRepairsToGitHub),
  };
  try {
    getSafeStorage()?.setItem(AUTOPILOT_SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function loadAiAutopilotLog(): AiAutopilotLogEntry[] {
  try {
    const raw = getSafeStorage()?.getItem(AUTOPILOT_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
  } catch {
    return [];
  }
}

export function appendAiAutopilotLog(
  entry: Omit<AiAutopilotLogEntry, 'id' | 'timestampMs'> & { timestampMs?: number },
): AiAutopilotLogEntry[] {
  const nextItem: AiAutopilotLogEntry = {
    id: `ap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: entry.kind,
    gameId: entry.gameId,
    summaryAr: entry.summaryAr.slice(0, 240),
    summaryEn: entry.summaryEn.slice(0, 240),
    timestampMs: entry.timestampMs ?? Date.now(),
    resolvedAutomatically: entry.resolvedAutomatically,
  };
  const updated = [nextItem, ...loadAiAutopilotLog()].slice(0, 60);
  try {
    getSafeStorage()?.setItem(AUTOPILOT_LOG_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function clearAiAutopilotLog(): void {
  try {
    getSafeStorage()?.removeItem(AUTOPILOT_LOG_KEY);
  } catch {
    // ignore
  }
}

export function hasAnyConfiguredAiKey(): boolean {
  const isolated = getIsolatedKeys();
  if (isolated.some((k) => k.active && k.apiKey.trim().length >= 10)) {
    return true;
  }
  return loadOwnerGeminiKey().trim().length >= 10;
}

export function isAiAutopilotReady(feature?: keyof Omit<AiAutopilotSettings, 'enabled'>): boolean {
  const cfg = loadAiAutopilotSettings();
  if (!cfg.enabled) return false;
  if (feature && !cfg[feature]) return false;
  return hasAnyConfiguredAiKey();
}

export function canRunBackgroundAutopilotSweep(
  cooldownMs = AUTOPILOT_6H_INTERVAL_MS,
): boolean {
  try {
    const raw = getSafeStorage()?.getItem(AUTOPILOT_LAST_SWEEP_KEY);
    const last = raw ? Number(raw) : 0;
    return !Number.isFinite(last) || last <= 0 || Date.now() - last >= cooldownMs;
  } catch {
    return true;
  }
}

export function markBackgroundAutopilotSweepNow(now = Date.now()): void {
  try {
    getSafeStorage()?.setItem(AUTOPILOT_LAST_SWEEP_KEY, String(now));
  } catch {
    // ignore
  }
}

export function getAutopilotScheduleInfo(): {
  lastSweepMs: number | null;
  nextSweepMs: number | null;
  intervalHours: number;
} {
  try {
    const raw = getSafeStorage()?.getItem(AUTOPILOT_LAST_SWEEP_KEY);
    const last = raw ? Number(raw) : 0;
    if (!Number.isFinite(last) || last <= 0) {
      return { lastSweepMs: null, nextSweepMs: null, intervalHours: 6 };
    }
    return {
      lastSweepMs: last,
      nextSweepMs: last + AUTOPILOT_6H_INTERVAL_MS,
      intervalHours: 6,
    };
  } catch {
    return { lastSweepMs: null, nextSweepMs: null, intervalHours: 6 };
  }
}

/**
 * Automatically updates & orders non-isolated games every 6-hour sweep while strictly
 * excluding `arma_reforger` (`tactical_fcs`) from AI reordering or mutation.
 */
export function buildAutoSortedGameOrder(
  games: GameDefinition[],
  currentOrder: string[],
): { order: string[]; changed: boolean } {
  const existingIds = new Set(games.map((g) => g.id));
  const seen = new Set<string>();
  const baseOrder: string[] = [];

  for (const id of currentOrder) {
    if (existingIds.has(id) && !seen.has(id)) {
      seen.add(id);
      baseOrder.push(id);
    }
  }
  for (const g of games) {
    if (!seen.has(g.id)) {
      seen.add(g.id);
      baseOrder.push(g.id);
    }
  }

  const isIsolatedGame = (id: string) => {
    if (id === 'arma_reforger' || id === 'arma-reforger') return true;
    const def = games.find((g) => g.id === id);
    return def?.mode === 'tactical_fcs';
  };

  const isolatedSlots = new Map<number, string>();
  const mutableIds: string[] = [];
  baseOrder.forEach((id, idx) => {
    if (isIsolatedGame(id)) {
      isolatedSlots.set(idx, id);
    } else {
      mutableIds.push(id);
    }
  });

  const scoreGame = (id: string): number => {
    const def = games.find((g) => g.id === id);
    if (!def) return 0;
    const mapsCount = def.maps?.length || 0;
    const secretsCount = def.secrets?.length || 0;
    const guideCount = def.settingsGuide?.length || 0;
    return mapsCount * 20 + Math.min(20, secretsCount) + (guideCount > 0 ? 10 : 0);
  };

  const currentRank = new Map(mutableIds.map((id, idx) => [id, idx]));
  const sortedMutable = [...mutableIds].sort((a, b) => {
    const diff = scoreGame(b) - scoreGame(a);
    if (diff !== 0) return diff;
    return (currentRank.get(a) ?? 0) - (currentRank.get(b) ?? 0);
  });

  const nextOrder: string[] = [];
  let mutableCursor = 0;
  for (let i = 0; i < baseOrder.length; i += 1) {
    const pinned = isolatedSlots.get(i);
    if (pinned) {
      nextOrder.push(pinned);
    } else if (mutableCursor < sortedMutable.length) {
      nextOrder.push(sortedMutable[mutableCursor++]);
    }
  }
  while (mutableCursor < sortedMutable.length) {
    nextOrder.push(sortedMutable[mutableCursor++]);
  }

  const changed =
    nextOrder.length !== baseOrder.length ||
    nextOrder.some((id, idx) => id !== baseOrder[idx]);
  return { order: nextOrder, changed };
}

/**
 * Automatically replies to a single player question using the isolated `auto_coding` channel
 * (with key rotation & legacy fallback when no multi-keys are added) and publishes the reply.
 */
export async function autoReplyToQuestionWithGemini(params: {
  question: GameQuestionRecord;
  gameName: string;
  locale: PlatformLocale;
  user?: User | null;
  apiKeyOverride?: string;
}): Promise<{ ok: boolean; answerText?: string; usedAccount?: string; error?: string }> {
  const { question, gameName, locale, user } = params;
  if (!question || question.gameId === 'arma_reforger') {
    return { ok: false, error: 'Arma Reforger is isolated from community Q&A autopilot.' };
  }
  if (Array.isArray(question.answers) && question.answers.length > 0) {
    return { ok: false, error: 'Question already has an answer.' };
  }

  const candidates = resolveChannelKeyCandidates('auto_coding', {
    apiKeyOverride: params.apiKeyOverride,
  });
  if (candidates.length === 0) {
    return { ok: false, error: 'No active API key configured for Q&A auto-reply.' };
  }

  let lastErrorMsg = 'Auto-reply failed.';
  const detectedArabic = /[\u0600-\u06FF]/.test(question.question);
  const replyLocale: PlatformLocale = detectedArabic ? 'ar' : locale;

  for (const cand of candidates) {
    try {
      const answerText = await draftQuestionAnswerWithGemini({
        apiKey: cand.apiKey,
        gameName,
        question: question.question,
        locale: replyLocale,
      });

      if (user && question.sourceScope === 'cloud') {
        await addCloudGameAnswer(question.id, answerText, user, {
          isVerified: true,
          isAiAssisted: true,
        });
      } else {
        addAnswerToLocalQuestion({
          gameId: question.gameId,
          questionId: question.id,
          text: answerText,
          authorName:
            replyLocale === 'ar' ? `المدير الذكي (${cand.accountName})` : `Atlas AI (${cand.accountName})`,
          authorUid: user?.uid || 'ai_autopilot',
          isVerified: true,
          isAiAssisted: true,
        });
      }

      appendAiAutopilotLog({
        kind: 'qa_reply',
        gameId: question.gameId,
        summaryAr: `ردّ (${cand.accountName}) تلقائياً على سؤال: "${question.question.slice(0, 55)}"`,
        summaryEn: `${cand.accountName} auto-replied to: "${question.question.slice(0, 55)}"`,
        resolvedAutomatically: true,
      });

      return { ok: true, answerText, usedAccount: cand.accountName };
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : 'Auto-reply failed.';
    }
  }

  void supervisorInspectAndDispatch({
    domain: 'approvals',
    sourceChannelOrKey: 'auto_coding (Q&A)',
    errorMessage: lastErrorMsg,
    contextDetails: `Question: ${question.question}`,
    autoTriggerFix: false,
  });

  appendAiAutopilotLog({
    kind: 'error',
    gameId: question.gameId,
    summaryAr: `تعذر الرد التلقائي مؤقتاً وأُبلغ المشرف العام: ${lastErrorMsg.slice(0, 90)}`,
    summaryEn: `Auto-reply deferred & reported to Supervisor: ${lastErrorMsg.slice(0, 90)}`,
    resolvedAutomatically: false,
  });
  return { ok: false, error: lastErrorMsg };
}

/**
 * Automatically diagnoses a failed map/feed source after a circuit-breaker switch,
 * repairs duplicate or out-of-bounds local markers, and routes diagnosis through `health_guard`.
 */
export async function autoHealMapFailureWithGemini(params: {
  event: FailoverSwitchEvent;
  activeGame?: GameDefinition;
  mapConfig?: ExploreMapConfig;
  apiKeyOverride?: string;
}): Promise<{ healed: boolean; repairedMarkersCount: number; summaryAr: string; summaryEn: string }> {
  const { event, activeGame, mapConfig } = params;
  const gameId = event.gameId || activeGame?.id || '';
  const mapId = event.mapId || mapConfig?.mapId || '';

  if (!gameId || gameId === 'arma_reforger') {
    return {
      healed: false,
      repairedMarkersCount: 0,
      summaryAr: 'Arma Reforger معزولة بالكامل عن التعديل التلقائي.',
      summaryEn: 'Arma Reforger is strictly isolated.',
    };
  }

  let repairedMarkersCount = 0;

  if (mapId) {
    const localMarkers = loadVisitorMarkers(gameId, mapId);
    if (localMarkers.length > 0) {
      const maxW = Math.max(100, mapConfig?.coordWidth || 8000);
      const maxH = Math.max(100, mapConfig?.coordHeight || 8000);
      const seenKeys = new Set<string>();
      const cleaned: CommunityMarkerRecord[] = [];
      for (const m of localMarkers) {
        const clampedX = Math.round(Math.max(0, Math.min(maxW, Number(m.x) || 0)) * 100) / 100;
        const clampedZ = Math.round(Math.max(0, Math.min(maxH, Number(m.z) || 0)) * 100) / 100;
        if (clampedX !== m.x || clampedZ !== m.z) repairedMarkersCount += 1;
        const key = `${m.title.trim().toLowerCase()}|${Math.round(clampedX)}|${Math.round(clampedZ)}`;
        if (seenKeys.has(key)) {
          repairedMarkersCount += 1;
          continue;
        }
        seenKeys.add(key);
        cleaned.push({ ...m, x: clampedX, z: clampedZ });
      }
      if (repairedMarkersCount > 0) {
        saveVisitorMarkers(gameId, mapId, cleaned);
      }
    }
  }

  let diagnosisEn = `Switched ${event.resourceKind} provider to healthy backup cleanly.`;
  let diagnosisAr = `تم التحويل التلقائي لمصدر الخريطة البديل السليم (${event.toLabel || 'backup'}).`;

  const healthCandidates = resolveChannelKeyCandidates('health_guard', {
    apiKeyOverride: params.apiKeyOverride,
    allowLegacyFallback: params.apiKeyOverride !== '',
  });

  if (healthCandidates.length > 0 && params.apiKeyOverride !== '') {
    try {
      const { result } = await runOnIsolatedChannel(
        'health_guard',
        [
          `A game map platform circuit breaker just failed over automatically.`,
          `Game: "${activeGame?.name || gameId}", Map: "${mapConfig?.name || mapId}", Resource: ${event.resourceKind}.`,
          `Failed URL: ${event.fromUrl}`,
          `Active Fallback URL: ${event.toUrl}`,
          `Return concise JSON diagnosing the failure in Arabic (diagnosisAr) and English (diagnosisEn) under 140 chars each.`,
        ].join('\n'),
        {
          jsonOutput: true,
          apiKeyOverride: params.apiKeyOverride,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              diagnosisAr: { type: Type.STRING },
              diagnosisEn: { type: Type.STRING },
              recommendedBackupUrls: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['diagnosisAr', 'diagnosisEn'],
          },
        },
      );
      const parsed = JSON.parse(result) as {
        diagnosisAr?: string;
        diagnosisEn?: string;
        recommendedBackupUrls?: string[];
      };
      if (parsed.diagnosisAr?.trim()) diagnosisAr = parsed.diagnosisAr.trim().slice(0, 180);
      if (parsed.diagnosisEn?.trim()) diagnosisEn = parsed.diagnosisEn.trim().slice(0, 180);

      if (mapConfig && Array.isArray(parsed.recommendedBackupUrls) && parsed.recommendedBackupUrls.length > 0) {
        const sanitized = sanitizeBackupSources(
          parsed.recommendedBackupUrls.map((u) => ({
            sourceType: 'image_url' as const,
            sourceUrl: u,
            label: 'AI Backup Mirror',
          })),
        );
        if (sanitized.length > 0) {
          const existingLocal = loadLocalCustomMaps().find(
            (m) => m.gameId === gameId && m.mapId === mapId,
          );
          const baseMap = existingLocal || mapConfig;
          const mergedBackups = sanitizeBackupSources([
            ...(baseMap.backupSources || []),
            ...sanitized,
          ]);
          saveLocalCustomMap({
            ...baseMap,
            backupSources: mergedBackups,
            updatedAtMs: Date.now(),
          });
        }
      }
    } catch {
      void supervisorInspectAndDispatch({
        domain: 'secrets_maps',
        sourceChannelOrKey: event.fromUrl,
        errorMessage: `Map failover triggered for ${gameId}:${mapId}`,
        autoTriggerFix: false,
      });
    }
  }

  appendAiAutopilotLog({
    kind: 'map_heal',
    gameId,
    summaryAr:
      repairedMarkersCount > 0
        ? `${diagnosisAr} (إصلاح ${repairedMarkersCount} علامة محلية)`
        : diagnosisAr,
    summaryEn:
      repairedMarkersCount > 0
        ? `${diagnosisEn} (Repaired ${repairedMarkersCount} markers)`
        : diagnosisEn,
    resolvedAutomatically: true,
  });

  return {
    healed: true,
    repairedMarkersCount,
    summaryAr: diagnosisAr,
    summaryEn: diagnosisEn,
  };
}

/**
 * Automatically verifies and 5-language translates pending community markers for a non-Arma map
 * using the isolated `data_secrets` channel.
 */
export async function autoAuditPendingMarkers(params: {
  gameId: string;
  gameName: string;
  mapId: string;
  coordWidth?: number;
  coordHeight?: number;
  markers: CommunityMarkerRecord[];
  apiKeyOverride?: string;
}): Promise<{ auditedCount: number; verifiedCount: number; rejectedCount: number }> {
  if (!params.gameId || params.gameId === 'arma_reforger') {
    return { auditedCount: 0, verifiedCount: 0, rejectedCount: 0 };
  }

  const candidates = resolveChannelKeyCandidates('data_secrets', {
    apiKeyOverride: params.apiKeyOverride,
  });
  if (candidates.length === 0) {
    return { auditedCount: 0, verifiedCount: 0, rejectedCount: 0 };
  }

  const pending = params.markers
    .filter(
      (m) =>
        m.sourceScope !== 'static' &&
        (m.moderationStatus === 'pending_review' || !m.moderationStatus || !m.localizedTitle),
    )
    .slice(0, 6);

  if (pending.length === 0) {
    return { auditedCount: 0, verifiedCount: 0, rejectedCount: 0 };
  }

  let results: Awaited<ReturnType<typeof auditMarkersWithGemini>> = [];
  let auditErr: unknown = null;

  for (const cand of candidates) {
    try {
      results = await auditMarkersWithGemini({
        apiKey: cand.apiKey,
        gameName: params.gameName,
        coordWidth: params.coordWidth || 8000,
        coordHeight: params.coordHeight || 8000,
        markers: pending,
      });
      auditErr = null;
      break;
    } catch (err) {
      auditErr = err;
    }
  }

  if (auditErr) {
    const errMsg = auditErr instanceof Error ? auditErr.message : String(auditErr);
    void supervisorInspectAndDispatch({
      domain: 'approvals',
      sourceChannelOrKey: 'data_secrets (Marker Audit)',
      errorMessage: errMsg,
      contextDetails: `Pending markers on ${params.gameId}:${params.mapId}`,
      autoTriggerFix: false,
    });
    throw auditErr;
  }

  let verifiedCount = 0;
  let rejectedCount = 0;

  for (const res of results) {
    const orig = pending.find((p) => p.id === res.id);
    if (!orig) continue;
    if (res.status === 'verified') verifiedCount += 1;
    if (res.status === 'rejected') rejectedCount += 1;

    if (orig.sourceScope === 'cloud') {
      await updateMarkerModerationCloud(orig.id, {
        moderationStatus: res.status,
        moderationReason: res.reason,
        category: res.category,
        localizedTitle: res.localizedTitle,
        localizedDescription: res.localizedDescription,
      });
    } else {
      updateVisitorMarker(orig.gameId, orig.mapId, orig.id, {
        moderationStatus: res.status,
        moderationReason: res.reason,
        category: res.category,
        localizedTitle: res.localizedTitle,
        localizedDescription: res.localizedDescription,
      });
    }
  }

  if (results.length > 0) {
    appendAiAutopilotLog({
      kind: 'marker_verify',
      gameId: params.gameId,
      summaryAr: `دقّق AI وترجم ${results.length} علامة (${verifiedCount} مقبولة، ${rejectedCount} مرفوضة).`,
      summaryEn: `AI audited & translated ${results.length} markers (${verifiedCount} verified, ${rejectedCount} rejected).`,
      resolvedAutomatically: true,
    });
  }

  return {
    auditedCount: results.length,
    verifiedCount,
    rejectedCount,
  };
}

export interface FullAutopilotCycleParams {
  games: GameDefinition[];
  activeGameId: string;
  activeExploreMap?: ExploreMapConfig | null;
  activeMapMarkers: CommunityMarkerRecord[];
  questions: GameQuestionRecord[];
  newsItems: GameNewsItem[];
  catalogOrder: string[];
  adSlots: AdSlotItem[];
  adsConfig?: AdsConfig;
  locale: PlatformLocale;
  user?: User | null;
  manual?: boolean;
  apiKeyOverride?: string;
}

export interface FullAutopilotCycleSummary {
  repliedCount: number;
  auditedMarkersCount: number;
  healedIssuesCount: number;
  addedNewsCount: number;
  supervisorProcessedCount: number;
  reorderedCatalog: boolean;
  nextCatalogOrder: string[];
  syncedToGitHub: boolean;
  commitSha?: string;
  skippedReason?: string;
}

/**
 * Full 6-hour / on-demand autonomous site sweep using channel-isolated AI keys:
 * 1. Answers pending unanswered questions via `auto_coding`
 * 2. Verifies & translates pending map markers via `data_secrets`
 * 3. Repairs out-of-bounds/duplicate markers on active non-Arma map
 * 4. Refreshes headline briefs if latest news is stale (>24h) via `news_publish`
 * 5. Processes pending supervisor dispatch issues
 * 6. Atomically pushes updates to GitHub immediately if changes occurred
 */
export async function runFullSiteAutopilotCycle(
  params: FullAutopilotCycleParams,
): Promise<FullAutopilotCycleSummary> {
  const settings = loadAiAutopilotSettings();
  if (!settings.enabled && !params.manual) {
    return {
      repliedCount: 0,
      auditedMarkersCount: 0,
      healedIssuesCount: 0,
      addedNewsCount: 0,
      supervisorProcessedCount: 0,
      reorderedCatalog: false,
      nextCatalogOrder: params.catalogOrder,
      syncedToGitHub: false,
      skippedReason: 'Autopilot disabled.',
    };
  }

  if (!hasAnyConfiguredAiKey() && !(params.apiKeyOverride && params.apiKeyOverride.trim().length >= 10)) {
    return {
      repliedCount: 0,
      auditedMarkersCount: 0,
      healedIssuesCount: 0,
      addedNewsCount: 0,
      supervisorProcessedCount: 0,
      reorderedCatalog: false,
      nextCatalogOrder: params.catalogOrder,
      syncedToGitHub: false,
      skippedReason: 'No active AI API key configured.',
    };
  }

  if (!params.manual && !canRunBackgroundAutopilotSweep(AUTOPILOT_6H_INTERVAL_MS)) {
    return {
      repliedCount: 0,
      auditedMarkersCount: 0,
      healedIssuesCount: 0,
      addedNewsCount: 0,
      supervisorProcessedCount: 0,
      reorderedCatalog: false,
      nextCatalogOrder: params.catalogOrder,
      syncedToGitHub: false,
      skippedReason: '6-hour schedule interval not yet elapsed.',
    };
  }
  markBackgroundAutopilotSweepNow();

  let repliedCount = 0;
  let auditedMarkersCount = 0;
  let healedIssuesCount = 0;
  let addedNewsCount = 0;
  let supervisorProcessedCount = 0;
  let nextNewsList = params.newsItems;

  // 1. Auto-reply to unanswered questions
  if (settings.autoReplyQa) {
    const candidateQuestions: GameQuestionRecord[] = [
      ...params.questions,
      ...params.games
        .filter((g) => g.id !== 'arma_reforger' && g.id !== params.activeGameId)
        .flatMap((g) => loadLocalGameQuestions(g.id)),
    ];
    const unanswered = candidateQuestions
      .filter((q) => q.gameId !== 'arma_reforger' && (!q.answers || q.answers.length === 0))
      .slice(0, 4);

    for (const q of unanswered) {
      const gameDef = params.games.find((g) => g.id === q.gameId);
      const replyRes = await autoReplyToQuestionWithGemini({
        question: q,
        gameName: gameDef?.name || q.gameId,
        locale: params.locale,
        user: params.user,
        apiKeyOverride: params.apiKeyOverride,
      });
      if (replyRes.ok) repliedCount += 1;
    }
  }

  // 2. Auto-audit & translate pending markers on active non-Arma map
  if (
    settings.autoVerifyMarkers &&
    params.activeGameId !== 'arma_reforger' &&
    params.activeExploreMap
  ) {
    const activeGame = params.games.find((g) => g.id === params.activeGameId);
    try {
      const auditRes = await autoAuditPendingMarkers({
        gameId: params.activeGameId,
        gameName: activeGame?.name || params.activeGameId,
        mapId: params.activeExploreMap.mapId,
        coordWidth: params.activeExploreMap.coordWidth,
        coordHeight: params.activeExploreMap.coordHeight,
        markers: params.activeMapMarkers,
        apiKeyOverride: params.apiKeyOverride,
      });
      auditedMarkersCount = auditRes.auditedCount;
    } catch {
      // already logged to supervisor if failed
    }
  }

  // 3. Auto-heal duplicate or out-of-bounds local markers
  if (
    settings.autoHealMapIssues &&
    params.activeGameId !== 'arma_reforger' &&
    params.activeExploreMap
  ) {
    const localMarkers = loadVisitorMarkers(params.activeGameId, params.activeExploreMap.mapId);
    const maxW = Math.max(100, params.activeExploreMap.coordWidth || 8000);
    const maxH = Math.max(100, params.activeExploreMap.coordHeight || 8000);
    const seen = new Set<string>();
    const repaired: CommunityMarkerRecord[] = [];
    for (const m of localMarkers) {
      const cx = Math.round(Math.max(0, Math.min(maxW, Number(m.x) || 0)) * 100) / 100;
      const cz = Math.round(Math.max(0, Math.min(maxH, Number(m.z) || 0)) * 100) / 100;
      if (cx !== m.x || cz !== m.z) healedIssuesCount += 1;
      const k = `${m.title.trim().toLowerCase()}|${Math.round(cx)}|${Math.round(cz)}`;
      if (seen.has(k)) {
        healedIssuesCount += 1;
        continue;
      }
      seen.add(k);
      repaired.push({ ...m, x: cx, z: cz });
    }
    if (healedIssuesCount > 0) {
      saveVisitorMarkers(params.activeGameId, params.activeExploreMap.mapId, repaired);
      appendAiAutopilotLog({
        kind: 'map_heal',
        gameId: params.activeGameId,
        summaryAr: `أصلح الذكاء الاصطناعي ${healedIssuesCount} علامة مكررة أو خارج الحدود.`,
        summaryEn: `AI repaired ${healedIssuesCount} duplicate or out-of-bounds markers.`,
        resolvedAutomatically: true,
      });
    }
  }

  // 4. Auto-refresh brief headlines via `news_publish` channel when stale (>24h) or manual
  const latestNewsDate = params.newsItems[0]?.publishedAt
    ? Date.parse(params.newsItems[0].publishedAt)
    : 0;
  const isNewsStale = !latestNewsDate || Date.now() - latestNewsDate > 24 * 60 * 60 * 1000;
  if (settings.autoRefreshNews && (isNewsStale || params.newsItems.length < 3 || params.manual)) {
    const newsCandidates = resolveChannelKeyCandidates('news_publish', {
      apiKeyOverride: params.apiKeyOverride,
    });
    const targetIds = params.games
      .filter((g) => g.mode !== 'tactical_fcs')
      .map((g) => g.id)
      .slice(0, 6);

    for (const cand of newsCandidates) {
      try {
        const headlines = await fetchShortNewsHeadlines(cand.apiKey, targetIds);
        const converted = shortHeadlinesToGameNewsItems(headlines);
        if (converted.length > 0) {
          const existingTitles = new Set(params.newsItems.map((n) => n.title.en.toLowerCase()));
          const fresh = converted.filter((c) => !existingTitles.has(c.title.en.toLowerCase()));
          if (fresh.length > 0) {
            addedNewsCount = fresh.length;
            nextNewsList = [...fresh, ...params.newsItems].slice(0, 40);
            saveLocalNewsItems(nextNewsList);
            appendAiAutopilotLog({
              kind: 'news_refresh',
              gameId: 'platform',
              summaryAr: `أضاف (${cand.accountName}) ${fresh.length} عناوين أخبار مختصرة جديدة.`,
              summaryEn: `${cand.accountName} curated ${fresh.length} fresh brief news headlines.`,
              resolvedAutomatically: true,
            });
          }
        }
        break;
      } catch (err) {
        if (cand === newsCandidates[newsCandidates.length - 1]) {
          void supervisorInspectAndDispatch({
            domain: 'news',
            sourceChannelOrKey: 'news_publish',
            errorMessage: err instanceof Error ? err.message : 'News refresh failed',
            autoTriggerFix: false,
          });
        }
      }
    }
  }

  // 5. Retry any pending dispatched supervisor issues
  const openIssues = loadSupervisorIssues()
    .filter((i) => i.status === 'dispatched')
    .slice(0, 2);
  for (const issue of openIssues) {
    await triggerTargetChannelFix(issue);
    supervisorProcessedCount += 1;
  }
  if (supervisorProcessedCount > 0) {
    appendAiAutopilotLog({
      kind: 'supervisor_triage',
      gameId: 'platform',
      summaryAr: `راجع المشرف العام ${supervisorProcessedCount} بلاغاً مفتوحاً ووجّه المعالجة.`,
      summaryEn: `Supervisor processed ${supervisorProcessedCount} open issue reports.`,
      resolvedAutomatically: true,
    });
  }

  // 5B. Auto-sort non-isolated games every 6 hours while excluding Arma Reforger
  const orderResult = buildAutoSortedGameOrder(params.games, params.catalogOrder);
  const reorderedCatalog = orderResult.changed;
  const nextCatalogOrder = orderResult.order;
  if (reorderedCatalog) {
    saveLocalGameOrder(nextCatalogOrder);
    appendAiAutopilotLog({
      kind: 'catalog_sort',
      gameId: 'platform',
      summaryAr: 'رتّب المجدول الذاتي قائمة الألعاب (مع عزل Arma Reforger بالكامل).',
      summaryEn: 'Autopilot refreshed non-isolated game ordering (Arma Reforger excluded).',
      resolvedAutomatically: true,
    });
  }

  // 6. Immediate atomic push to GitHub when changes occurred and PAT is valid
  let syncedToGitHub = false;
  let commitSha: string | undefined;
  const hasAnyChange =
    repliedCount > 0 ||
    auditedMarkersCount > 0 ||
    healedIssuesCount > 0 ||
    addedNewsCount > 0 ||
    reorderedCatalog;

  if (settings.autoSyncRepairsToGitHub && hasAnyChange) {
    const githubCfg = loadOwnerGitHubConfig();
    const tokenCheck = validateAndNormalizeGitHubPat(loadOwnerGitHubToken());
    if (tokenCheck.valid && tokenCheck.normalized) {
      const gamesWithSecrets = params.games.map((g) => {
        if (g.mode === 'tactical_fcs') return g;
        const sec = loadLocalGameSecrets(g.id);
        return sec.length > 0 ? { ...g, secrets: mergeGameSecretGuides(g.secrets, sec) } : g;
      });
      const latestMapMarkers =
        params.activeGameId !== 'arma_reforger' &&
        params.activeExploreMap &&
        (auditedMarkersCount > 0 || healedIssuesCount > 0)
          ? (() => {
              const localLatest = loadVisitorMarkers(
                params.activeGameId,
                params.activeExploreMap.mapId,
              );
              const byId = new Map(localLatest.map((m) => [m.id, m]));
              const merged = params.activeMapMarkers.map((m) => byId.get(m.id) || m);
              for (const m of localLatest) {
                if (!merged.some((x) => x.id === m.id)) merged.push(m);
              }
              return merged;
            })()
          : params.activeMapMarkers;
      const pushRes = await syncPlatformBundleToGitHub({
        settings: githubCfg,
        token: tokenCheck.normalized,
        games: gamesWithSecrets,
        catalogOrder: nextCatalogOrder,
        adSlots: params.adSlots,
        adsConfig: params.adsConfig,
        newsItems: nextNewsList,
        changedMap:
          params.activeGameId !== 'arma_reforger' && params.activeExploreMap
            ? {
                mapConfig: params.activeExploreMap,
                markers: latestMapMarkers,
              }
            : null,
        commitMessage: `AI Autopilot: ${repliedCount} Q&A, ${auditedMarkersCount} verified, ${healedIssuesCount} healed, ${addedNewsCount} news`,
      });
      if (pushRes.ok) {
        syncedToGitHub = true;
        commitSha = pushRes.commitSha;
        saveOwnerGitHubSyncStatus({
          status: 'success',
          triggerMode: 'auto',
          timestampMs: Date.now(),
          commitSha: pushRes.commitSha,
          commitUrl: pushRes.commitUrl,
          filesCount: pushRes.filesCount,
          repoFullName: `${githubCfg.owner}/${githubCfg.repo}`,
          branch: githubCfg.branch,
        });
        appendAiAutopilotLog({
          kind: 'github_sync',
          gameId: 'platform',
          summaryAr: `تم رفع تحديثات الذكاء الاصطناعي تلقائياً إلى GitHub (${pushRes.commitSha?.slice(0, 7) || ''}).`,
          summaryEn: `Auto-pushed AI Autopilot updates to GitHub (${pushRes.commitSha?.slice(0, 7) || ''}).`,
          resolvedAutomatically: true,
        });
      } else {
        const errMsg = pushRes.error || 'GitHub automatic push failed.';
        saveOwnerGitHubSyncStatus({
          status: 'error',
          triggerMode: 'auto',
          timestampMs: Date.now(),
          repoFullName: `${githubCfg.owner}/${githubCfg.repo}`,
          branch: githubCfg.branch,
          error: errMsg,
        });
        appendAiAutopilotLog({
          kind: 'error',
          gameId: 'platform',
          summaryAr: `تعذر رفع تحديثات الذكاء الاصطناعي إلى GitHub: ${errMsg}`,
          summaryEn: `GitHub Autopilot push failed: ${errMsg}`,
          resolvedAutomatically: false,
        });
        void supervisorInspectAndDispatch({
          domain: 'github_sync',
          sourceChannelOrKey: 'github_pat',
          errorMessage: errMsg,
          autoTriggerFix: false,
        });
      }
    }
  }

  return {
    repliedCount,
    auditedMarkersCount,
    healedIssuesCount,
    addedNewsCount,
    supervisorProcessedCount,
    reorderedCatalog,
    nextCatalogOrder,
    syncedToGitHub,
    ...(commitSha ? { commitSha } : {}),
  };
}

/**
 * Updates and ranks non-isolated games while keeping `arma_reforger` (`tactical_fcs`)
 * permanently excluded from modification or reordering.
 */
export function runAutonomousGamesAndRanking(
  games: GameDefinition[],
  currentOrder: string[],
): { order: string[]; changed: boolean; protectedArmaUntouched: boolean } {
  const { order, changed } = buildAutoSortedGameOrder(games, currentOrder);
  if (changed) {
    saveLocalGameOrder(order);
  }
  return {
    order,
    changed,
    protectedArmaUntouched: true,
  };
}

/**
 * Starts the 6-hour autonomous AI maintenance scheduler and returns a cleanup disposer.
 */
export function startSixHourAutonomousScheduler(opts: {
  getParams: () => Omit<FullAutopilotCycleParams, 'manual'>;
  onComplete?: (summary: FullAutopilotCycleSummary) => void;
  initialDelayMs?: number;
}): () => void {
  let disposed = false;

  const triggerSweep = () => {
    if (disposed) return;
    const base = opts.getParams();
    if (!base.games || base.games.length === 0) return;
    void runFullSiteAutopilotCycle({
      ...base,
      manual: false,
    }).then((summary) => {
      if (!disposed) {
        opts.onComplete?.(summary);
      }
    });
  };

  const initialTimer = setTimeout(triggerSweep, opts.initialDelayMs ?? 2800);
  const intervalTimer = setInterval(triggerSweep, AUTOPILOT_6H_INTERVAL_MS);

  return () => {
    disposed = true;
    clearTimeout(initialTimer);
    clearInterval(intervalTimer);
  };
}

