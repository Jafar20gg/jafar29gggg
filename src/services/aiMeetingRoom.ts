import { Type } from '@google/genai';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { isOwnerAdminEmail } from '../config/backendConfig';
import { handleFirestoreError, OperationType } from './communityMarkersService';
import {
  resolveChannelKeyCandidates,
  runOnIsolatedChannel,
  type RunIsolatedChannelOptions,
} from './strictIsolatedAgentHub';
import { updateSupervisorIssueStatus } from './supervisorAgent';
import { buildGuardrailsSystemPromptBlock } from './platformGuardrailsService';

export type AgentRoleId =
  | 'supervisor'
  | 'auto_coding'
  | 'data_secrets'
  | 'health_guard'
  | 'news_publish';

export interface MeetingMessage {
  id: string;
  agent: AgentRoleId;
  roleTitle: string;
  content: string;
  timestamp: string;
}

export interface MeetingBottomLine {
  summary: string;
  rootCauseOrOpportunity: string;
  actionPlan: string[];
  recommendedCodeOrPatch: string;
}

export interface MeetingRoomResult {
  id: string;
  topic: string;
  mode: 'problem' | 'idea';
  participants: AgentRoleId[];
  transcript: MeetingMessage[];
  bottomLine: MeetingBottomLine;
  linkedIncidentId?: string;
  status: 'open' | 'approved';
  createdAtMs: number;
  approvedAtMs?: number;
}

export const MEETING_ROOMS_STORAGE_KEY = 'owner_ai_meeting_rooms_v1';
export const MEETING_ROOMS_UPDATED_EVENT = 'atlas:meeting-rooms-updated';
const COLLECTION_NAME = 'owner_meeting_rooms';

export const MEETING_AGENT_ROLES: Record<
  AgentRoleId,
  { titleAr: string; titleEn: string; personaAr: string }
> = {
  supervisor: {
    titleAr: 'المشرف العام (Supervisor)',
    titleEn: 'Supervisor',
    personaAr:
      'أنت المشرف العام: تنظّم الجلسة باختصار، تحدد الهدف والفرضيات التقنية، وتستخرج الزبدة النهائية القابلة للتنفيذ.',
  },
  auto_coding: {
    titleAr: 'مهندس البرمجة (Auto-Coding)',
    titleEn: 'Auto-Coding',
    personaAr:
      'أنت مهندس البرمجة: تفحص المنطق البرمجي وسياق الكود لتحديد موضع الخلل أو أسلوب التنفيذ الأنسب وإعطاء باتش نظيف.',
  },
  health_guard: {
    titleAr: 'مراقب الأداء والجودة (Health Guard)',
    titleEn: 'Health Guard',
    personaAr:
      'أنت مراقب الأداء والجودة: تراجع الأثر على الأداء، الأمان، التكرار، استهلاك المتصفح، وحالات الفشل (Fallbacks)، وتنبه لأي مخاطرة.',
  },
  data_secrets: {
    titleAr: 'خبير الخرائط والأسرار (Data & Secrets)',
    titleEn: 'Data & Secrets',
    personaAr:
      'أنت خبير الخرائط والبيانات: تفحص عزل الألعاب ومنع التكرار ودقة المصادر السرية والكنوز.',
  },
  news_publish: {
    titleAr: 'محرر الأخبار والنشر (News & Publish)',
    titleEn: 'News & Publish',
    personaAr:
      'أنت محرر الأخبار والنشر: تفحص صياغة العناوين المختصرة وتدفق النشر دون روابط خارجية ثقيلة.',
  },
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

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length >= 2 ? cleaned : `meet_${Date.now()}`;
}

export function normalizeMeetingSession(raw: Partial<MeetingRoomResult>): MeetingRoomResult {
  const id = sanitizeId(String(raw.id || `meet_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`));
  const mode: 'problem' | 'idea' = raw.mode === 'idea' ? 'idea' : 'problem';
  const topic = String(raw.topic || 'جلسة تقنية').trim().slice(0, 300) || 'جلسة تقنية';

  const validRoles = new Set<AgentRoleId>([
    'supervisor',
    'auto_coding',
    'data_secrets',
    'health_guard',
    'news_publish',
  ]);
  const participantsRaw = Array.isArray(raw.participants) ? raw.participants : ['supervisor', 'auto_coding'];
  const participants = Array.from(
    new Set(participantsRaw.filter((p): p is AgentRoleId => validRoles.has(p as AgentRoleId))),
  ).slice(0, 6);
  if (participants.length === 0) participants.push('supervisor');

  const transcript = (Array.isArray(raw.transcript) ? raw.transcript : [])
    .slice(0, 12)
    .map((m, idx) => ({
      id: sanitizeId(String(m?.id || `msg_${idx + 1}`)).slice(0, 80),
      agent: validRoles.has(m?.agent as AgentRoleId) ? (m.agent as AgentRoleId) : 'supervisor',
      roleTitle: String(m?.roleTitle || MEETING_AGENT_ROLES.supervisor.titleAr).slice(0, 100),
      content: String(m?.content || '—').trim().slice(0, 2400) || '—',
      timestamp: String(m?.timestamp || new Date().toISOString()).slice(0, 40),
    }));

  const bl = raw.bottomLine || ({} as Partial<MeetingBottomLine>);
  const actionPlan = (Array.isArray(bl.actionPlan) ? bl.actionPlan : [])
    .map((step) => String(step || '').trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 8);

  const bottomLine: MeetingBottomLine = {
    summary: String(bl.summary || 'ملخص القرار التنفيذي').trim().slice(0, 800) || 'ملخص القرار التنفيذي',
    rootCauseOrOpportunity:
      String(bl.rootCauseOrOpportunity || 'السبب الجذري / الفرصة').trim().slice(0, 800) ||
      'السبب الجذري / الفرصة',
    actionPlan: actionPlan.length > 0 ? actionPlan : ['مراجعة الخطة واعتمادها مع المالك قبل التنفيذ.'],
    recommendedCodeOrPatch: String(bl.recommendedCodeOrPatch || '').slice(0, 4000),
  };

  return {
    id,
    topic,
    mode,
    participants,
    transcript,
    bottomLine,
    linkedIncidentId: raw.linkedIncidentId ? String(raw.linkedIncidentId).slice(0, 80) : undefined,
    status: raw.status === 'approved' ? 'approved' : 'open',
    createdAtMs:
      typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs) && raw.createdAtMs >= 0
        ? Math.floor(raw.createdAtMs)
        : Date.now(),
    approvedAtMs:
      typeof raw.approvedAtMs === 'number' && Number.isFinite(raw.approvedAtMs) && raw.approvedAtMs >= 0
        ? Math.floor(raw.approvedAtMs)
        : 0,
  };
}

export function loadMeetingRoomHistory(): MeetingRoomResult[] {
  try {
    const raw = getSafeStorage()?.getItem(MEETING_ROOMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeMeetingSession(item as Partial<MeetingRoomResult>))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveMeetingRoomHistory(list: MeetingRoomResult[]): MeetingRoomResult[] {
  const normalized = list
    .map((item) => normalizeMeetingSession(item))
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 30);
  try {
    getSafeStorage()?.setItem(MEETING_ROOMS_STORAGE_KEY, JSON.stringify(normalized));
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(MEETING_ROOMS_UPDATED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export async function syncMeetingRoomToCloud(
  session: MeetingRoomResult,
  user: User | null | undefined,
): Promise<boolean> {
  if (!user || !user.emailVerified || !isOwnerAdminEmail(user.email)) {
    return false;
  }
  const clean = normalizeMeetingSession(session);
  const path = `${COLLECTION_NAME}/${clean.id}`;
  const docRef = doc(db, COLLECTION_NAME, clean.id);

  try {
    const existingSnap = await getDoc(docRef);
    const bottomLinePayload = {
      summary: clean.bottomLine.summary,
      rootCauseOrOpportunity: clean.bottomLine.rootCauseOrOpportunity,
      actionPlan: clean.bottomLine.actionPlan,
      recommendedCodeOrPatch: clean.bottomLine.recommendedCodeOrPatch || '',
    };

    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        meetingId: clean.id,
        topic: clean.topic,
        mode: clean.mode,
        participants: clean.participants,
        transcript: clean.transcript,
        bottomLine: bottomLinePayload,
        linkedIncidentId: clean.linkedIncidentId || '',
        status: clean.status,
        approvedAtMs: clean.approvedAtMs || 0,
        createdAtMs: clean.createdAtMs,
        authorUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        status: clean.status,
        approvedAtMs: clean.approvedAtMs || 0,
        bottomLine: bottomLinePayload,
        linkedIncidentId: clean.linkedIncidentId || '',
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchOwnerMeetingRoomsFromCloud(
  user: User | null | undefined,
): Promise<MeetingRoomResult[]> {
  if (!user || !user.emailVerified || !isOwnerAdminEmail(user.email)) {
    return loadMeetingRoomHistory();
  }
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('authorUid', '==', user.uid),
      limit(30),
    );
    const snap = await getDocs(q);
    const cloudSessions: MeetingRoomResult[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return normalizeMeetingSession({
        id: String(data.meetingId || d.id),
        topic: String(data.topic || ''),
        mode: data.mode === 'idea' ? 'idea' : 'problem',
        participants: Array.isArray(data.participants) ? (data.participants as AgentRoleId[]) : undefined,
        transcript: Array.isArray(data.transcript) ? (data.transcript as MeetingMessage[]) : undefined,
        bottomLine: (data.bottomLine || undefined) as MeetingBottomLine | undefined,
        linkedIncidentId: data.linkedIncidentId ? String(data.linkedIncidentId) : undefined,
        status: data.status === 'approved' ? 'approved' : 'open',
        createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : Date.now(),
        approvedAtMs: typeof data.approvedAtMs === 'number' ? data.approvedAtMs : 0,
      });
    });

    const mergedById = new Map<string, MeetingRoomResult>();
    loadMeetingRoomHistory().forEach((localItem) => mergedById.set(localItem.id, localItem));
    cloudSessions.forEach((cloudItem) => {
      const existing = mergedById.get(cloudItem.id);
      if (!existing || cloudItem.status === 'approved') {
        mergedById.set(cloudItem.id, cloudItem);
      }
    });
    return saveMeetingRoomHistory(Array.from(mergedById.values()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION_NAME);
  }
}

export async function saveAndSyncMeetingSession(
  session: MeetingRoomResult,
  user?: User | null,
): Promise<{ history: MeetingRoomResult[]; syncedCloud: boolean }> {
  const clean = normalizeMeetingSession(session);
  const current = loadMeetingRoomHistory().filter((item) => item.id !== clean.id);
  const history = saveMeetingRoomHistory([clean, ...current]);
  let syncedCloud = false;
  if (user && user.emailVerified && isOwnerAdminEmail(user.email)) {
    syncedCloud = await syncMeetingRoomToCloud(clean, user);
  }
  return { history, syncedCloud };
}

export async function approveMeetingRoomSolution(params: {
  meetingId: string;
  user?: User | null;
  resolutionNote?: string;
}): Promise<{
  session: MeetingRoomResult | null;
  history: MeetingRoomResult[];
  syncedCloud: boolean;
  closedIncident: boolean;
}> {
  const existing = loadMeetingRoomHistory().find((s) => s.id === params.meetingId);
  if (!existing) {
    return {
      session: null,
      history: loadMeetingRoomHistory(),
      syncedCloud: false,
      closedIncident: false,
    };
  }

  const approved: MeetingRoomResult = {
    ...existing,
    status: 'approved',
    approvedAtMs: Date.now(),
  };

  let closedIncident = false;
  if (approved.linkedIncidentId) {
    const planPreview = approved.bottomLine.actionPlan.slice(0, 3).join(' · ');
    const note =
      params.resolutionNote ||
      `تم اعتماد الحل من غرفة الاجتماعات: ${approved.bottomLine.summary}${planPreview ? ` | الخطة: ${planPreview}` : ''}`;
    updateSupervisorIssueStatus(approved.linkedIncidentId, 'resolved', note);
    closedIncident = true;
  }

  const saved = await saveAndSyncMeetingSession(approved, params.user);
  return {
    session: approved,
    history: saved.history,
    syncedCloud: saved.syncedCloud,
    closedIncident,
  };
}

export async function deleteMeetingRoomSession(
  meetingId: string,
  user?: User | null,
): Promise<MeetingRoomResult[]> {
  const next = saveMeetingRoomHistory(loadMeetingRoomHistory().filter((s) => s.id !== meetingId));
  if (user && user.emailVerified && isOwnerAdminEmail(user.email)) {
    const path = `${COLLECTION_NAME}/${meetingId}`;
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, meetingId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
  return next;
}

async function runMeetingChannelWithFallback(
  primaryChannel: AgentRoleId,
  fallbackChannels: AgentRoleId[],
  prompt: string,
  options: RunIsolatedChannelOptions = {},
): Promise<{ result: string; accountUsed: string; keyId: string }> {
  const ordered = Array.from(new Set<AgentRoleId>([primaryChannel, ...fallbackChannels]));
  const withKeys = ordered.filter((ch) => resolveChannelKeyCandidates(ch).length > 0);
  const channelsToTry = withKeys.length > 0 ? withKeys : ordered;

  let lastError: unknown = null;
  for (const ch of channelsToTry) {
    try {
      return await runOnIsolatedChannel(ch, prompt, options);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('تعذر تشغيل قناة الاجتماع الذكي.');
}

/**
 * Bounded 2-round multi-agent AI meeting room:
 * Round 1: Supervisor scopes the problem or opportunity.
 * Round 2: Selected specialist agents critique & propose fixes/architecture (capped to 3 specialists).
 * Final Synthesis: Supervisor produces the structured "الزبدة" verdict & ready-to-copy patch.
 */
export async function runAiAgentMeetingRoom(params: {
  topic: string;
  mode: 'problem' | 'idea';
  codeContext?: string;
  participants?: AgentRoleId[];
  linkedIncidentId?: string;
  user?: User | null;
  onProgress?: (stageText: string, transcriptSoFar: MeetingMessage[]) => void;
}): Promise<MeetingRoomResult> {
  const cleanTopic = params.topic.trim().slice(0, 300);
  if (cleanTopic.length < 2) {
    throw new Error('أدخل موضوع المشكلة أو الفكرة لبدء الاجتماع.');
  }

  const rawParticipants: AgentRoleId[] = params.participants?.length
    ? params.participants
    : ['supervisor', 'auto_coding', 'health_guard'];

  // Ensure supervisor anchors the session and keep total specialists bounded (<= 4 total roles)
  const orderedParticipants: AgentRoleId[] = Array.from(
    new Set<AgentRoleId>(['supervisor', ...rawParticipants]),
  ).slice(0, 4);

  const specialists = orderedParticipants.filter((p) => p !== 'supervisor');
  const codeBlock = (params.codeContext || '').trim().slice(0, 4000);
  const transcript: MeetingMessage[] = [];
  const meetingId = sanitizeId(`meet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

  const sharedGuardrail = [
    'قاعدة صارمة: يُمنع المساس أو التعديل على لعبة Arma Reforger أو حاسبتها التكتيكية بأي شكل. أجب باحترافية وبأقل حشو ممكن.',
    buildGuardrailsSystemPromptBlock(),
  ]
    .filter(Boolean)
    .join('\n\n');

  // Turn 1: Supervisor frames the topic
  params.onProgress?.('المشرف العام يفتح الاجتماع ويحدد محاور النقاش...', [...transcript]);
  const openerPrompt = [
    MEETING_AGENT_ROLES.supervisor.personaAr,
    sharedGuardrail,
    `نوع الجلسة: ${params.mode === 'problem' ? 'تشخيص وحل مشكلة تقنية' : 'تقييم فكرة أو ميزة جديدة'}`,
    `الموضوع: ${cleanTopic}`,
    codeBlock ? `سياق الكود/الأخطاء:\n${codeBlock}` : 'لا يوجد مقتطف كود مرفق.',
    'قدّم افتتاحية مختصرة من 3 إلى 4 أسطر فقط تحدد المشكلة/الهدف وأسئلة محددة للوكلاء المشاركين.',
  ].join('\n\n');

  const openerRes = await runMeetingChannelWithFallback(
    'supervisor',
    ['health_guard', 'auto_coding'],
    openerPrompt,
    { jsonOutput: false },
  );

  transcript.push({
    id: `${meetingId}_m1`,
    agent: 'supervisor',
    roleTitle: MEETING_AGENT_ROLES.supervisor.titleAr,
    content: openerRes.result.trim().slice(0, 2400),
    timestamp: new Date().toISOString(),
  });
  params.onProgress?.('تم افتتاح الاجتماع. الوكلاء المختصون يناقشون الحلول...', [...transcript]);

  // Turn 2: Each selected specialist weighs in concisely against prior messages
  for (let i = 0; i < specialists.length; i += 1) {
    const roleId = specialists[i];
    const roleMeta = MEETING_AGENT_ROLES[roleId];
    params.onProgress?.(`دور النقاش (${roleMeta.titleAr})...`, [...transcript]);

    const historyText = transcript
      .map((m) => `[${m.roleTitle}]:\n${m.content}`)
      .join('\n\n---\n\n');

    const agentPrompt = [
      roleMeta.personaAr,
      sharedGuardrail,
      `الموضوع: ${cleanTopic}`,
      codeBlock ? `سياق الكود:\n${codeBlock}` : '',
      `ما قيل حتى الآن في الغرفة:\n${historyText}`,
      'أعطِ رأيك المباشر من زاوية تخصصك فقط (4-6 أسطر مركّزة): ما الخلل أو الخطر، وما الحل أو التعديل الدقيق المقترح؟',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const agentRes = await runMeetingChannelWithFallback(
        roleId,
        ['supervisor'],
        agentPrompt,
        { jsonOutput: false },
      );
      transcript.push({
        id: `${meetingId}_m${transcript.length + 1}`,
        agent: roleId,
        roleTitle: roleMeta.titleAr,
        content: agentRes.result.trim().slice(0, 2400),
        timestamp: new Date().toISOString(),
      });
    } catch (agentErr) {
      const msg = agentErr instanceof Error ? agentErr.message : 'تعذر الاتصال بقناة هذا الوكيل';
      transcript.push({
        id: `${meetingId}_m${transcript.length + 1}`,
        agent: roleId,
        roleTitle: roleMeta.titleAr,
        content: `تنبيه قناة الوكيل: لم تكتمل مداخلة هذا القسم (${msg}). سيتم اعتماد التوصية بناءً على بقية الأعضاء.`,
        timestamp: new Date().toISOString(),
      });
    }
    params.onProgress?.(`اكتملت مداخلة (${roleMeta.titleAr}).`, [...transcript]);
  }

  // Final Turn: Supervisor synthesizes the "الزبدة" structured JSON verdict
  params.onProgress?.('استخلاص الزبدة والقرار التنفيذي النهائي...', [...transcript]);
  const fullDiscussion = transcript
    .map((m) => `[${m.roleTitle}]:\n${m.content}`)
    .join('\n\n---\n\n');

  const synthPrompt = [
    MEETING_AGENT_ROLES.supervisor.personaAr,
    sharedGuardrail,
    `بصفتك المشرف العام، اقرأ نقاش الغرفة الكامل حول "${cleanTopic}" واستخرج «الزبدة» النهائية بصيغة JSON فقط.`,
    codeBlock ? `سياق الكود الأصلي:\n${codeBlock}` : '',
    `النقاش:\n${fullDiscussion}`,
    'المطلوب في JSON:',
    '- summary: ملخص واضح ومباشر في سطرين للقرار المتفق عليه.',
    '- rootCauseOrOpportunity: السبب التقني الحقيقي أو جوهر الفرصة.',
    '- actionPlan: مصفوفة من 2 إلى 5 خطوات تنفيذية عملية ومرتبة.',
    '- recommendedCodeOrPatch: مقتطف كود/أمر واضح وجاهز للنسخ إن وجد، أو نص فارغ إذا لم يتطلب كوداً.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const synthRes = await runMeetingChannelWithFallback(
    'supervisor',
    ['auto_coding', 'health_guard'],
    synthPrompt,
    {
      jsonOutput: true,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          rootCauseOrOpportunity: { type: Type.STRING },
          actionPlan: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedCodeOrPatch: { type: Type.STRING },
        },
        required: ['summary', 'rootCauseOrOpportunity', 'actionPlan', 'recommendedCodeOrPatch'],
      },
    },
  );

  let parsedBottomLine: Partial<MeetingBottomLine> = {};
  try {
    const cleaned = synthRes.result
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    parsedBottomLine = JSON.parse(cleaned) as Partial<MeetingBottomLine>;
  } catch {
    parsedBottomLine = {
      summary: synthRes.result.trim().slice(0, 600) || `ملخص حل: ${cleanTopic}`,
      rootCauseOrOpportunity: 'تم استخلاص التوصيات من حوار الوكلاء.',
      actionPlan: ['راجع ملاحظات الوكلاء أعلاه وطبق التعديل الموضح بعناية.'],
      recommendedCodeOrPatch: '',
    };
  }

  const session = normalizeMeetingSession({
    id: meetingId,
    topic: cleanTopic,
    mode: params.mode,
    participants: orderedParticipants,
    transcript,
    bottomLine: {
      summary: String(parsedBottomLine.summary || cleanTopic),
      rootCauseOrOpportunity: String(
        parsedBottomLine.rootCauseOrOpportunity || 'تحليل مشترك من وكلاء الغرفة.',
      ),
      actionPlan: Array.isArray(parsedBottomLine.actionPlan)
        ? parsedBottomLine.actionPlan.map((x) => String(x))
        : ['مراجعة التعديل المقترح وتطبيقه بأمان.'],
      recommendedCodeOrPatch: String(parsedBottomLine.recommendedCodeOrPatch || ''),
    },
    linkedIncidentId: params.linkedIncidentId,
    status: 'open',
    createdAtMs: Date.now(),
    approvedAtMs: 0,
  });

  await saveAndSyncMeetingSession(session, params.user);
  return session;
}
