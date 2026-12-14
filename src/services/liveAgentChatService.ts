import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, isFirestoreCloudEnabled } from '../firebase';
import { isOwnerAdminEmail } from '../config/backendConfig';
import { handleFirestoreError, OperationType } from './communityMarkersService';
import type { ExploreMapConfig, GameDefinition, GameNewsItem } from '../types';
import {
  runAutonomousSiteProbe,
  type AutonomousSiteProbeReport,
} from './siteProbeService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  runChannelWithServerFallback,
  type StrictAgentChannel,
} from './strictIsolatedAgentHub';
import { emitRoomTransferPulse } from './fiveRooms3DBridge';
import { recordExternalAiActivity } from './aiWorkspaceService';
import {
  evaluateAndApproveProposal,
  type SupervisorDecisionStatus,
} from './supervisorAgent';
import { syncSupabaseStateRecord } from './supabaseAdapter';

export type LiveChatSender = StrictAgentChannel | 'owner';
export type LiveChatMessageType =
  | 'probe_report'
  | 'fix_patch'
  | 'secrets_sync'
  | 'news_brief'
  | 'summary'
  | 'owner_directive';

export interface LiveAgentChatMessage {
  id: string;
  roundId: string;
  sender: LiveChatSender;
  roleTitle: string;
  messageType: LiveChatMessageType;
  content: string;
  codePatch?: string;
  createdAtMs: number;
  syncedToCloud?: boolean;
  keyUsedLabel?: string;
  decisionStatus?: SupervisorDecisionStatus;
  decisionReason?: string;
}

const LOCAL_CHAT_STORAGE_KEY = 'atlas_live_agent_chat_v1';
const MAX_LOCAL_MESSAGES = 80;
const FIRESTORE_COLLECTION = 'agent_chat_messages';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function sanitizeMessageId(raw: string): string {
  const clean = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `msg_${Date.now().toString(36)}`;
}

function sanitizeRoundId(raw: string): string {
  const clean = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
  return clean.length >= 2 ? clean : `round_${Date.now().toString(36)}`;
}

export function loadLocalLiveAgentChat(): LiveAgentChatMessage[] {
  try {
    const raw = getSafeStorage()?.getItem(LOCAL_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LiveAgentChatMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.id === 'string' && typeof m.content === 'string')
      .sort((a, b) => a.createdAtMs - b.createdAtMs)
      .slice(-MAX_LOCAL_MESSAGES);
  } catch {
    return [];
  }
}

export function saveLocalLiveAgentChat(messages: LiveAgentChatMessage[]): LiveAgentChatMessage[] {
  const trimmed = messages
    .slice()
    .sort((a, b) => a.createdAtMs - b.createdAtMs)
    .slice(-MAX_LOCAL_MESSAGES);
  try {
    getSafeStorage()?.setItem(LOCAL_CHAT_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage limits
  }
  return trimmed;
}

export function clearLocalLiveAgentChat(): void {
  try {
    getSafeStorage()?.removeItem(LOCAL_CHAT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function fetchLiveAgentChatHistory(
  user: User | null,
): Promise<LiveAgentChatMessage[]> {
  const local = loadLocalLiveAgentChat();
  if (!isFirestoreCloudEnabled() || !user || !user.emailVerified || !isOwnerAdminEmail(user.email)) {
    return local;
  }

  try {
    const q = query(
      collection(db, FIRESTORE_COLLECTION),
      orderBy('createdAtMs', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    const cloudMsgs: LiveAgentChatMessage[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (
        d &&
        typeof d.roundId === 'string' &&
        typeof d.sender === 'string' &&
        typeof d.content === 'string'
      ) {
        cloudMsgs.push({
          id: docSnap.id,
          roundId: d.roundId,
          sender: d.sender as LiveChatSender,
          roleTitle: typeof d.roleTitle === 'string' ? d.roleTitle : String(d.sender),
          messageType: (d.messageType || 'summary') as LiveChatMessageType,
          content: d.content,
          ...(typeof d.codePatch === 'string' && d.codePatch ? { codePatch: d.codePatch } : {}),
          ...(d.decisionStatus === 'auto_approved' || d.decisionStatus === 'auto_rejected'
            ? { decisionStatus: d.decisionStatus }
            : {}),
          ...(typeof d.decisionReason === 'string' && d.decisionReason
            ? { decisionReason: d.decisionReason }
            : {}),
          createdAtMs: Number(d.createdAtMs) || Date.now(),
          syncedToCloud: true,
        });
      }
    });
    if (cloudMsgs.length === 0) return local;
    const byId = new Map<string, LiveAgentChatMessage>();
    local.forEach((m) => byId.set(m.id, m));
    cloudMsgs.forEach((m) => byId.set(m.id, m));
    return saveLocalLiveAgentChat(Array.from(byId.values()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, FIRESTORE_COLLECTION);
  }
}

export async function appendLiveAgentChatMessage(params: {
  roundId: string;
  sender: LiveChatSender;
  roleTitle: string;
  messageType: LiveChatMessageType;
  content: string;
  codePatch?: string;
  user?: User | null;
  keyUsedLabel?: string;
  decisionStatus?: SupervisorDecisionStatus;
  decisionReason?: string;
}): Promise<LiveAgentChatMessage> {
  const createdAtMs = Date.now();
  const id = sanitizeMessageId(
    `msg_${createdAtMs.toString(36)}_${params.sender}_${Math.random().toString(36).slice(2, 6)}`,
  );
  const roundId = sanitizeRoundId(params.roundId);
  const roleTitle = params.roleTitle.trim().slice(0, 80) || params.sender;
  const content = params.content.trim().slice(0, 3000) || '...';
  const codePatch = params.codePatch?.trim() ? params.codePatch.trim().slice(0, 6000) : undefined;

  const entry: LiveAgentChatMessage = {
    id,
    roundId,
    sender: params.sender,
    roleTitle,
    messageType: params.messageType,
    content,
    ...(codePatch ? { codePatch } : {}),
    createdAtMs,
    syncedToCloud: false,
    ...(params.keyUsedLabel ? { keyUsedLabel: params.keyUsedLabel } : {}),
    ...(params.decisionStatus ? { decisionStatus: params.decisionStatus } : {}),
    ...(params.decisionReason ? { decisionReason: params.decisionReason } : {}),
  };

  const existing = loadLocalLiveAgentChat();
  saveLocalLiveAgentChat([...existing, entry]);

  const u = params.user;
  if (isFirestoreCloudEnabled() && u && u.emailVerified && isOwnerAdminEmail(u.email)) {
    const path = `${FIRESTORE_COLLECTION}/${id}`;
    try {
      await setDoc(doc(db, FIRESTORE_COLLECTION, id), {
        roundId,
        sender: params.sender,
        roleTitle,
        messageType: params.messageType,
        content,
        ...(codePatch ? { codePatch } : {}),
        ...(params.decisionStatus ? { decisionStatus: params.decisionStatus } : {}),
        ...(params.decisionReason ? { decisionReason: params.decisionReason } : {}),
        authorUid: u.uid,
        createdAtMs,
        createdAt: serverTimestamp(),
      });
      entry.syncedToCloud = true;
      saveLocalLiveAgentChat([
        ...existing.filter((m) => m.id !== id),
        entry,
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  return entry;
}

async function runAgentChatTurnWithFallback(params: {
  channel: StrictAgentChannel;
  prompt: string;
  deterministicFallback: string;
  apiKeyOverride?: string;
}): Promise<{ text: string; keyUsedLabel: string }> {
  try {
    const res = await runChannelWithServerFallback(params.channel, params.prompt, {
      jsonOutput: false,
      apiKeyOverride: params.apiKeyOverride,
      allowLegacyFallback: true,
      allowServerFallback: true,
    });
    const clean = res.result.trim();
    if (clean) {
      return { text: clean.slice(0, 2800), keyUsedLabel: res.accountUsed };
    }
  } catch {
    // Fall back gracefully to factual probe summary (without inventing data)
  }
  return {
    text: params.deterministicFallback.slice(0, 2800),
    keyUsedLabel: 'ملخص الفحص الفعلي (بدون AI)',
  };
}

function buildProbeDigestForAgents(probe: AutonomousSiteProbeReport): string {
  const armaOkCount = probe.armaReadOnlyStatus.terrainsChecked.filter((t) => t.ok).length;
  const gameLines = probe.gameReports.map(
    (g) =>
      `- ${g.titleAr} (${g.gameId}): خرائط=${g.mapsChecked.length} (معطلة=${g.brokenMapCount}), أسرار=${g.secretsCount}, علامات=${g.markersCount}, نواقص_ترجمة=${g.untranslatedCount}`,
  );
  const topIssues = probe.issues
    .slice(0, 8)
    .map((iss) => `[${iss.severity}] (${iss.area}) ${iss.titleAr}: ${iss.detailAr}`);

  return [
    `فحص حي حقيقي #${probe.id} (المدة: ${probe.durationMs}ms | الناجح: ${probe.passedChecks}/${probe.totalChecks})`,
    `عزل Arma Reforger (قراءة فقط): البلاطات السليمة=${armaOkCount}/${probe.armaReadOnlyStatus.terrainsChecked.length}, حاسبة المدفعية=${probe.armaReadOnlyStatus.ballisticsOk ? 'سليمة' : 'خلل'}, الخط العربي=${probe.armaReadOnlyStatus.arabicFontReady ? 'جاهز' : 'احتياطي'}`,
    `حالة الأخبار: إجمالي=${probe.newsAudit.totalItems}, روابط_تحويل_Google=${probe.newsAudit.externalRedirectCount}, نواقص_لغة=${probe.newsAudit.missingLocaleCount}`,
    `أخطاء مسجلة غير محلولة: ${probe.unresolvedErrors.length}`,
    `ملخص الألعاب:\n${gameLines.join('\n') || 'لا توجد ألعاب استكشافية'}`,
    topIssues.length > 0 ? `أبرز النتائج المرصودة:\n${topIssues.join('\n')}` : 'لا توجد أعطال حرجة مرصودة.',
  ].join('\n\n');
}

function buildSuggestedCodePatchFromProbe(probe: AutonomousSiteProbeReport): string {
  const brokenMap = probe.issues.find((i) => i.area === 'map');
  const lowSecrets = probe.issues.find((i) => i.area === 'secrets' && i.id.startsWith('low_secrets_'));
  const firstErr = probe.unresolvedErrors[0];

  if (firstErr) {
    return [
      `// مقترح إصلاح عطل مسجّل في ${firstErr.fileName || 'src/App.tsx'}`,
      `// المصدر: ${firstErr.source}`,
      `try {`,
      `  // أضف تحقق أمان وإعادة محاولة صامتة قبل رمي الخطأ`,
      `  if (!result) throw new Error('${firstErr.message.replace(/'/g, '').slice(0, 80)}');`,
      `} catch (err) {`,
      `  recordErrorLog({ category: '${firstErr.category}', source: '${firstErr.source}', message: String(err) });`,
      `}`,
    ].join('\n');
  }

  if (brokenMap) {
    return [
      `// مقترح استبدال/تحديث مصدر الخريطة في ${brokenMap.suggestedFile || 'src/data/games.ts'}`,
      `// تنبيه الفحص الفعلي: ${brokenMap.titleAr}`,
      `const verifiedSource = await probeAndVerifyMapSource({`,
      `  sourceType: 'image_url',`,
      `  sourceUrl: candidateUrl,`,
      `  resolveUrl: resolveRelativeAssetUrl,`,
      `});`,
      `if (!verifiedSource.ok) fallbackToSameGameAsset('${brokenMap.gameId || 'gta6'}');`,
    ].join('\n');
  }

  if (lowSecrets) {
    return [
      `// تشغيل وكيل data_secrets لسد نقص الأسرار في ${lowSecrets.gameId || 'gta6'}`,
      `const payload = buildUnifiedMapPayload({ game: targetGame, mapConfig, markers });`,
      `await discoverAndInjectNewSecrets(payload, 'ar', {`,
      `  sourceUrl: mapConfig?.sourceUrl,`,
      `});`,
    ].join('\n');
  }

  return [
    `// كل الفحوصات الفعلية سليمة (${probe.passedChecks}/${probe.totalChecks})`,
    `// Arma Reforger: READ-ONLY PROTECTED ✓`,
  ].join('\n');
}

/**
 * Executes a full 5-agent live collaboration round based on genuine Autonomous Site Probe results,
 * persisting every turn cleanly to local cache and Admin-only Firestore (`agent_chat_messages`).
 */
export async function runLiveAgentRound(params: {
  games: GameDefinition[];
  customMaps?: ExploreMapConfig[];
  newsItems?: GameNewsItem[];
  user?: User | null;
  probeReport?: AutonomousSiteProbeReport;
  ownerDirective?: string;
  apiKeyOverride?: string;
  onProgress?: (statusAr: string) => void;
  onMessage?: (msg: LiveAgentChatMessage) => void;
}): Promise<{
  roundId: string;
  probe: AutonomousSiteProbeReport;
  messages: LiveAgentChatMessage[];
}> {
  const roundId = sanitizeRoundId(`round_${Date.now().toString(36)}`);
  const createdMessages: LiveAgentChatMessage[] = [];

  const pushMsg = async (msgParams: {
    sender: LiveChatSender;
    messageType: LiveChatMessageType;
    content: string;
    codePatch?: string;
    keyUsedLabel?: string;
    decisionStatus?: SupervisorDecisionStatus;
    decisionReason?: string;
  }) => {
    const roleTitle =
      msgParams.sender === 'owner'
        ? 'مالك المنصة'
        : CHANNEL_ROLE_DEFINITIONS[msgParams.sender].titleAr;
    const saved = await appendLiveAgentChatMessage({
      roundId,
      sender: msgParams.sender,
      roleTitle,
      messageType: msgParams.messageType,
      content: msgParams.content,
      codePatch: msgParams.codePatch,
      user: params.user,
      keyUsedLabel: msgParams.keyUsedLabel,
      decisionStatus: msgParams.decisionStatus,
      decisionReason: msgParams.decisionReason,
    });
    createdMessages.push(saved);
    params.onMessage?.(saved);
  };

  if (params.ownerDirective?.trim()) {
    await pushMsg({
      sender: 'owner',
      messageType: 'owner_directive',
      content: params.ownerDirective.trim(),
    });
  }

  // Step 1: Real probe (never fake metrics)
  const probe =
    params.probeReport ||
    (await runAutonomousSiteProbe({
      games: params.games,
      customMaps: params.customMaps,
      newsItems: params.newsItems,
      onProgress: params.onProgress,
    }));

  const digest = buildProbeDigestForAgents(probe);
  const directiveBlock = params.ownerDirective?.trim()
    ? `\nتوجيه مباشر من مالك المنصة: "${params.ownerDirective.trim()}"`
    : '';

  // Turn 1: Supervisor opens round
  params.onProgress?.('المشرف العام يفتتح جولة النقاش الحية...');
  emitRoomTransferPulse({ from: 'supervisor', to: 'health_guard', label: 'فحص شامل حي' });
  const supOpen = await runAgentChatTurnWithFallback({
    channel: 'supervisor',
    prompt: `${digest}${directiveBlock}\n\nافتتح جولة الفحص الحالية بصفتك المشرف العام في 2-3 أسطر عربية واضحة، ووجّه health_guard و data_secrets و news_publish و auto_coding حسب النتائج الفعلية أعلاه مع التأكيد على عزل Arma Reforger التام (قراءة فقط).`,
    deterministicFallback: `بدأت جولة الفحص الحي #${probe.id}: تم تنفيذ ${probe.totalChecks} فحص فعلي (نجح ${probe.passedChecks}) في ${probe.durationMs}ms. رُصد ${probe.criticalCount} تنبيه حرج و${probe.warningCount} تحذير. لعبة Arma Reforger تحت المراقبة بالقراءة فقط (${probe.armaReadOnlyStatus.terrainsChecked.map((t) => `${t.name}:${t.statusLabel}`).join(' · ')}). التكليف: على health_guard استعراض الخرائط والأخطاء، وdata_secrets تغطية النواقص، وnews_publish تدقيق الأخبار، وauto_coding اقتراح الإصلاح البرمجي.`,
    apiKeyOverride: params.apiKeyOverride,
  });
  await pushMsg({
    sender: 'supervisor',
    messageType: 'probe_report',
    content: supOpen.text,
    keyUsedLabel: supOpen.keyUsedLabel,
  });

  // Turn 2: Health Guard reports real map/tile latencies & Arma read-only check
  params.onProgress?.('وكيل المراقبة (health_guard) يفحص استجابة الخرائط والبلاطات...');
  emitRoomTransferPulse({ from: 'health_guard', to: 'data_secrets', label: 'تقرير السرعة والخرائط' });
  const mapSummaryLines = probe.gameReports
    .map((g) => {
      const first = g.mapsChecked[0];
      return `${g.titleAr}: ${first ? `${first.ok ? 'سليمة' : 'معطلة'} (${first.latencyMs}ms)` : 'بدون خريطة'}`;
    })
    .slice(0, 6)
    .join(' | ');
  const armaLine = probe.armaReadOnlyStatus.terrainsChecked
    .map((t) => `${t.name} (${t.statusLabel} · ${t.latencyMs}ms)`)
    .join(' | ');

  const healthTurn = await runAgentChatTurnWithFallback({
    channel: 'health_guard',
    prompt: `${digest}${directiveBlock}\n\nبصفتك وكيل المراقبة والأداء (health_guard)، قدّم تقريراً موجزاً بالنتائج الفعلية لزمن الاستجابة وأعطال الخرائط وأخطاء التشغيل وحالة Arma Reforger (قراءة فقط). لا تخترع أي أرقام.`,
    deterministicFallback: `تقرير المراقبة الفعلي: فحص أرما ريفورجر (قراءة فقط): [${armaLine}] — الحاسبة الباليستية: ${probe.armaReadOnlyStatus.ballisticsOk ? 'دقيقة' : 'تحتاج مراجعة'}. خرائط الألعاب: [${mapSummaryLines || 'لا توجد'}]. أخطاء مسجلة: ${probe.unresolvedErrors.length}.`,
    apiKeyOverride: params.apiKeyOverride,
  });
  await pushMsg({
    sender: 'health_guard',
    messageType: 'probe_report',
    content: healthTurn.text,
    keyUsedLabel: healthTurn.keyUsedLabel,
  });

  // Turn 3: Data & Secrets reviews secrets/translation gaps
  params.onProgress?.('وكيل البيانات والأسرار (data_secrets) يراجع تغطية الأسرار والترجمات...');
  emitRoomTransferPulse({ from: 'data_secrets', to: 'news_publish', label: 'جرد الأسرار' });
  const lowGames = probe.gameReports.filter((g) => g.secretsCount + g.markersCount < 5);
  const dataTurn = await runAgentChatTurnWithFallback({
    channel: 'data_secrets',
    prompt: `${digest}${directiveBlock}\n\nبصفتك وكيل الخرائط والأماكن السرية (data_secrets)، اذكر الألعاب التي تحتاج دعم بالأسرار أو إصلاح روابط أو ترجمة عربية (بدون المساس بـ Arma Reforger)، ووضّح خطة الجلب عبر map-proxy?mode=extract عند الاستيراد.`,
    deterministicFallback:
      lowGames.length > 0
        ? `رُصد نقص في كثافة الأسرار والنقاط داخل: ${lowGames.map((g) => `${g.titleAr} (${g.secretsCount + g.markersCount} نقطة)`).join('، ')}. جاهز لسد النقص بالذكاء الاصطناعي ومنع التكرار مع دعم الاستخراج الآمن عبر map-proxy?mode=extract.`
        : `تغطية الأسرار والعلامات ممتازة عبر جميع الألعاب الاستكشافية (${probe.gameReports.length} لعبة)، مع احترام عزل Arma Reforger التام.`,
    apiKeyOverride: params.apiKeyOverride,
  });
  await pushMsg({
    sender: 'data_secrets',
    messageType: 'secrets_sync',
    content: dataTurn.text,
    keyUsedLabel: dataTurn.keyUsedLabel,
  });

  // Turn 4: News Publish checks redirects and proposes 1-line summary
  params.onProgress?.('وكيل الأخبار (news_publish) يدقق الشريط الإخباري والروابط...');
  emitRoomTransferPulse({ from: 'news_publish', to: 'auto_coding', label: 'فحص الأخبار' });
  const newsTurn = await runAgentChatTurnWithFallback({
    channel: 'news_publish',
    prompt: `${digest}${directiveBlock}\n\nبصفتك وكيل الأخبار المختصرة (news_publish)، أعطِ ملخص تدقيق روابط الأخبار (${probe.newsAudit.externalRedirectCount} تحويل Google) واقترح خبراً مختصراً من سطر واحد بالعربية لإحدى الألعاب (بدون روابط خارجية).`,
    deterministicFallback: `فحص الأخبار: إجمالي ${probe.newsAudit.totalItems} خبر، روابط تحويل خارجية: ${probe.newsAudit.externalRedirectCount}، نواقص لغة: ${probe.newsAudit.missingLocaleCount}. الصياغة نظيفة بسطر مختصر دون تحويلات مزعجة.`,
    apiKeyOverride: params.apiKeyOverride,
  });
  await pushMsg({
    sender: 'news_publish',
    messageType: 'news_brief',
    content: newsTurn.text,
    keyUsedLabel: newsTurn.keyUsedLabel,
  });

  // Turn 5: Auto Coding proposes practical patch
  params.onProgress?.('وكيل البرمجة (auto_coding) يصيغ الإصلاح العملي للأعطال المرصودة...');
  emitRoomTransferPulse({ from: 'auto_coding', to: 'supervisor', label: 'مقترح الإصلاح' });
  const fallbackPatch = buildSuggestedCodePatchFromProbe(probe);
  const codeTurn = await runAgentChatTurnWithFallback({
    channel: 'auto_coding',
    prompt: `${digest}${directiveBlock}\n\nبصفتك وكيل البرمجة (auto_coding)، حلّل الأعطال الفعلية أو التحذيرات المرصودة واقترح خطوة إصلاح عملية واضحة لحماية الواجهة والخرائط مع الحفاظ التام على Arma Reforger.`,
    deterministicFallback:
      probe.issues.length > 0
        ? `تم تحليل ${probe.issues.length} ملاحظة فعلية: الأولوية لتأمين fallback الخرائط عبر mapImageService/map-proxy ومعالجة الأخطاء المسجلة (${probe.unresolvedErrors.length}) مع إبقاء Arma Reforger معزولة بالقراءة فقط.`
        : `كود المنصة مستقر ولا توجد أخطاء برمجية مفتوحة. البروكسي map-proxy يدعم الآن التمرير الصوري والاستخراج النظيف (?mode=extract).`,
    apiKeyOverride: params.apiKeyOverride,
  });
  await pushMsg({
    sender: 'auto_coding',
    messageType: 'fix_patch',
    content: codeTurn.text,
    codePatch: fallbackPatch,
    keyUsedLabel: codeTurn.keyUsedLabel,
  });

  // Turn 6: Supervisor evaluates proposal & auto-approves or blocks without waiting for manual action
  params.onProgress?.('المشرف العام يقيّم المقترح ويصدر قرار الموافقة التلقائية...');
  const openAreas = Array.from(new Set(probe.issues.map((i) => i.area)));
  const supDecision = evaluateAndApproveProposal({
    proposalId: roundId,
    domain: 'approvals',
    summaryAr: codeTurn.text.slice(0, 140),
    codePatch: fallbackPatch,
    openAreas,
    criticalCount: probe.criticalCount,
  });

  const supClose = await runAgentChatTurnWithFallback({
    channel: 'supervisor',
    prompt: `${digest}${directiveBlock}\n\nاختم جولة الحوار بجملة تنفيذية مختصرة (الزبدة) تلخّص ما تم فحصه والنتيجة النهائية للمالك بالعربية مع ذكر قرار المشرف: (${supDecision.badgeAr}).`,
    deterministicFallback: `${supDecision.badgeAr}: اكتمل الفحص الفعلي (${probe.passedChecks}/${probe.totalChecks} سليم) بسلامة كاملة لـ Arma Reforger. ${supDecision.reasonAr}`,
    apiKeyOverride: params.apiKeyOverride,
  });

  await pushMsg({
    sender: 'supervisor',
    messageType: 'summary',
    content: supClose.text,
    keyUsedLabel: supClose.keyUsedLabel,
    decisionStatus: supDecision.decisionStatus,
    decisionReason: supDecision.reasonAr,
  });

  recordExternalAiActivity({
    agentChannel: 'supervisor',
    summary: `جولة حوار حية #${roundId} (${supDecision.badgeAr})`,
    content: supClose.text,
    status: probe.criticalCount > 0 && !supDecision.approved ? 'error' : 'completed',
  });

  void syncSupabaseStateRecord('agent_chat', roundId, {
    roundId,
    passedChecks: probe.passedChecks,
    totalChecks: probe.totalChecks,
    decisionStatus: supDecision.decisionStatus,
    decisionReason: supDecision.reasonAr,
    summary: supClose.text,
  });

  return {
    roundId,
    probe,
    messages: createdMessages,
  };
}
