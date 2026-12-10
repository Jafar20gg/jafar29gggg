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
  where,
  writeBatch,
} from 'firebase/firestore';
import { isOwnerAdminEmail } from '../config/backendConfig';
import { db } from '../firebase';
import type {
  AdsConfig,
  AdSlotItem,
  GameDefinition,
  GameNewsItem,
  PlatformLocale,
} from '../types';
import { shortHeadlinesToGameNewsItems } from './aiCuratorAndSync';
import {
  executeAutonomousAdminCommand,
  pushCatalogBundleAndPackagesToGitHub,
} from './autonomousSiteController';
import { handleFirestoreError, OperationType } from './communityMarkersService';
import { saveNewsFeedToCloud } from './platformCatalogService';
import {
  SecretMarker,
  secretMarkerToCommunityMarker,
  secretMarkerToSecretGuide,
} from './silentMapImporter';
import {
  loadLocalGameSecrets,
  loadLocalNewsItems,
  loadVisitorMarkers,
  mergeGameSecretGuides,
  saveLocalGameSecrets,
  saveLocalNewsItems,
  saveVisitorMarkers,
} from './staticDataService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  CORE_AGENT_CHANNELS,
  CoreAgentChannel,
  getIsolatedKeys,
  isCoreAgentChannel,
  IsolatedApiKey,
  runOnIsolatedChannel,
  saveIsolatedKeys,
  StrictAgentChannel,
} from './strictIsolatedAgentHub';
import { IssueDomain, supervisorInspectAndDispatch } from './supervisorAgent';

export type AiSectionAccentTone = 'amber' | 'sky' | 'emerald' | 'violet' | 'rose' | 'teal';
export type AiSectionTaskStatus = 'idle' | 'working' | 'error';
export type AiSectionLogRole = 'owner' | 'ai_reply' | 'work_step' | 'action_result' | 'error';

export interface AiSectionRecord {
  sectionId: StrictAgentChannel;
  isBuiltIn: boolean;
  titleAr: string;
  titleEn: string;
  jobDescription: string;
  accentTone: AiSectionAccentTone;
  canExecuteSiteTasks: boolean;
  currentTaskStatus: AiSectionTaskStatus;
  currentTaskLabel: string;
  lastRunAtMs: number;
  createdAtMs: number;
}

export interface AiSectionLogEntry {
  entryId: string;
  sectionId: StrictAgentChannel;
  role: AiSectionLogRole;
  message: string;
  stepDetails: string;
  accountUsed: string;
  createdAtMs: number;
}

const CUSTOM_SECTIONS_STORAGE_KEY = 'custom_ai_sections_v1';
const SECTION_STATUS_OVERRIDES_STORAGE_KEY = 'ai_section_status_overrides_v1';
const SECTION_LOGS_STORAGE_KEY = 'ai_section_logs_v1';

export const AI_SECTIONS_EVENT = 'atlas:ai-sections-updated';
export const AI_SECTION_LOGS_EVENT = 'atlas:ai-section-logs-updated';

const CORE_SECTION_ACCENTS: Record<CoreAgentChannel, AiSectionAccentTone> = {
  supervisor: 'amber',
  data_secrets: 'sky',
  news_publish: 'emerald',
  auto_coding: 'violet',
  health_guard: 'rose',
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

function emitWindowEvent(name: string): void {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(name));
    }
  } catch {
    // ignore in non-browser tests
  }
}

export function buildCustomSectionSlug(rawTitle: string): `custom_${string}` {
  const ascii = rawTitle
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 22);
  const rand = Date.now().toString(36).slice(-5);
  const suffix = ascii || 'dept';
  return `custom_${suffix}_${rand}`.slice(0, 58) as `custom_${string}`;
}

function loadStatusOverrides(): Record<
  string,
  { currentTaskStatus: AiSectionTaskStatus; currentTaskLabel: string; lastRunAtMs: number }
> {
  try {
    const raw = getSafeStorage()?.getItem(SECTION_STATUS_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStatusOverride(
  sectionId: StrictAgentChannel,
  patch: { currentTaskStatus: AiSectionTaskStatus; currentTaskLabel: string; lastRunAtMs: number },
): void {
  const current = loadStatusOverrides();
  current[sectionId] = {
    currentTaskStatus: patch.currentTaskStatus,
    currentTaskLabel: patch.currentTaskLabel.slice(0, 240),
    lastRunAtMs: Math.max(0, Math.round(patch.lastRunAtMs)),
  };
  try {
    getSafeStorage()?.setItem(SECTION_STATUS_OVERRIDES_STORAGE_KEY, JSON.stringify(current));
    emitWindowEvent(AI_SECTIONS_EVENT);
  } catch {
    // ignore storage errors
  }
}

export function loadCustomAiSections(): AiSectionRecord[] {
  try {
    const raw = getSafeStorage()?.getItem(CUSTOM_SECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AiSectionRecord =>
          Boolean(
            item &&
              typeof item.sectionId === 'string' &&
              item.sectionId.startsWith('custom_') &&
              typeof item.titleAr === 'string' &&
              typeof item.jobDescription === 'string',
          ),
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveCustomAiSections(sections: AiSectionRecord[]): AiSectionRecord[] {
  const normalized = sections
    .filter((s) => s.sectionId.startsWith('custom_'))
    .slice(0, 30)
    .map((s) => ({
      ...s,
      isBuiltIn: false,
      titleAr: s.titleAr.trim().slice(0, 90),
      titleEn: (s.titleEn || s.titleAr).trim().slice(0, 90),
      jobDescription: s.jobDescription.trim().slice(0, 600),
      currentTaskLabel: (s.currentTaskLabel || '').trim().slice(0, 240),
      lastRunAtMs: Math.max(0, Math.round(Number(s.lastRunAtMs) || 0)),
      createdAtMs: Math.max(0, Math.round(Number(s.createdAtMs) || Date.now())),
    }));

  try {
    getSafeStorage()?.setItem(CUSTOM_SECTIONS_STORAGE_KEY, JSON.stringify(normalized));
    emitWindowEvent(AI_SECTIONS_EVENT);
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function getBuiltInAiSections(locale: PlatformLocale = 'ar'): AiSectionRecord[] {
  const overrides = loadStatusOverrides();
  return CORE_AGENT_CHANNELS.map((ch) => {
    const def = CHANNEL_ROLE_DEFINITIONS[ch];
    const ov = overrides[ch];
    return {
      sectionId: ch,
      isBuiltIn: true,
      titleAr: def.titleAr,
      titleEn: def.titleEn,
      jobDescription: locale === 'ar' ? def.jobAr : def.jobEn,
      accentTone: CORE_SECTION_ACCENTS[ch],
      canExecuteSiteTasks: true,
      currentTaskStatus: ov?.currentTaskStatus || 'idle',
      currentTaskLabel: ov?.currentTaskLabel || '',
      lastRunAtMs: ov?.lastRunAtMs || 0,
      createdAtMs: 0,
    };
  });
}

export function getAllAiSections(locale: PlatformLocale = 'ar'): AiSectionRecord[] {
  return [...getBuiltInAiSections(locale), ...loadCustomAiSections()];
}

// --- Per-Section Conversation & Live Work Log Storage ---

function loadAllLogsMap(): Record<string, AiSectionLogEntry[]> {
  try {
    const raw = getSafeStorage()?.getItem(SECTION_LOGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllLogsMap(map: Record<string, AiSectionLogEntry[]>): void {
  try {
    getSafeStorage()?.setItem(SECTION_LOGS_STORAGE_KEY, JSON.stringify(map));
    emitWindowEvent(AI_SECTION_LOGS_EVENT);
  } catch {
    // ignore storage errors
  }
}

export function loadSectionLogs(sectionId: StrictAgentChannel): AiSectionLogEntry[] {
  const map = loadAllLogsMap();
  const list = map[sectionId];
  return Array.isArray(list) ? list : [];
}

function appendLocalLogEntry(sectionId: StrictAgentChannel, entry: AiSectionLogEntry): AiSectionLogEntry[] {
  const map = loadAllLogsMap();
  const prev = Array.isArray(map[sectionId]) ? map[sectionId] : [];
  const next = [...prev, entry].slice(-60);
  map[sectionId] = next;
  saveAllLogsMap(map);
  return next;
}

// --- Owner-Only Firestore Persistence ---

function canSyncOwnerFirestore(user: User | null | undefined): user is User {
  return Boolean(user && isOwnerAdminEmail(user.email) && db);
}

async function persistSectionDocToFirestore(
  section: AiSectionRecord,
  user: User,
): Promise<void> {
  const path = `owner_ai_sections/${section.sectionId}`;
  const docRef = doc(db, 'owner_ai_sections', section.sectionId);
  try {
    const existingSnap = await getDoc(docRef);
    const payload = {
      sectionId: section.sectionId,
      isBuiltIn: section.isBuiltIn,
      titleAr: section.titleAr.slice(0, 90),
      titleEn: (section.titleEn || section.titleAr).slice(0, 90),
      jobDescription: section.jobDescription.slice(0, 600),
      accentTone: section.accentTone,
      canExecuteSiteTasks: section.canExecuteSiteTasks,
      currentTaskStatus: section.currentTaskStatus,
      currentTaskLabel: section.currentTaskLabel.slice(0, 240),
      lastRunAtMs: Math.max(0, Math.round(section.lastRunAtMs || 0)),
      authorUid: user.uid,
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      path,
    );
  }
}

async function persistSectionAndLogsAtomicallyToFirestore(
  section: AiSectionRecord,
  entries: AiSectionLogEntry[],
  user: User,
): Promise<void> {
  const sectionPath = `owner_ai_sections/${section.sectionId}`;
  const sectionRef = doc(db, 'owner_ai_sections', section.sectionId);
  try {
    const existingSnap = await getDoc(sectionRef);
    const batch = writeBatch(db);
    batch.set(sectionRef, {
      sectionId: section.sectionId,
      isBuiltIn: section.isBuiltIn,
      titleAr: section.titleAr.slice(0, 90),
      titleEn: (section.titleEn || section.titleAr).slice(0, 90),
      jobDescription: section.jobDescription.slice(0, 600),
      accentTone: section.accentTone,
      canExecuteSiteTasks: section.canExecuteSiteTasks,
      currentTaskStatus: section.currentTaskStatus,
      currentTaskLabel: section.currentTaskLabel.slice(0, 240),
      lastRunAtMs: Math.max(0, Math.round(section.lastRunAtMs || 0)),
      authorUid: user.uid,
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const entry of entries) {
      const safeEntryId = entry.entryId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const logRef = doc(db, 'owner_ai_sections', section.sectionId, 'logs', safeEntryId);
      batch.set(logRef, {
        entryId: safeEntryId,
        sectionId: section.sectionId,
        role: entry.role,
        message: entry.message.slice(0, 2000),
        stepDetails: (entry.stepDetails || '').slice(0, 500),
        accountUsed: (entry.accountUsed || '').slice(0, 80),
        createdAtMs: Math.max(0, Math.round(entry.createdAtMs || Date.now())),
        authorUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, sectionPath);
  }
}

export async function syncAiSectionsFromFirestore(
  user: User | null | undefined,
): Promise<AiSectionRecord[]> {
  if (!canSyncOwnerFirestore(user)) return getAllAiSections();
  const path = 'owner_ai_sections';
  try {
    const q = query(
      collection(db, path),
      where('authorUid', '==', user.uid),
      limit(60),
    );
    const snap = await getDocs(q);
    const localCustom = loadCustomAiSections();
    const customMap = new Map<string, AiSectionRecord>(
      localCustom.map((s) => [s.sectionId, s]),
    );

    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!d || typeof d.sectionId !== 'string') return;
      if (d.isBuiltIn && isCoreAgentChannel(d.sectionId)) {
        saveStatusOverride(d.sectionId, {
          currentTaskStatus:
            d.currentTaskStatus === 'working' || d.currentTaskStatus === 'error'
              ? d.currentTaskStatus
              : 'idle',
          currentTaskLabel: typeof d.currentTaskLabel === 'string' ? d.currentTaskLabel : '',
          lastRunAtMs: Number(d.lastRunAtMs) || 0,
        });
      } else if (d.sectionId.startsWith('custom_')) {
        customMap.set(d.sectionId, {
          sectionId: d.sectionId as StrictAgentChannel,
          isBuiltIn: false,
          titleAr: String(d.titleAr || d.sectionId).slice(0, 90),
          titleEn: String(d.titleEn || d.titleAr || d.sectionId).slice(0, 90),
          jobDescription: String(d.jobDescription || '').slice(0, 600),
          accentTone:
            d.accentTone === 'amber' ||
            d.accentTone === 'sky' ||
            d.accentTone === 'emerald' ||
            d.accentTone === 'violet' ||
            d.accentTone === 'rose' ||
            d.accentTone === 'teal'
              ? d.accentTone
              : 'teal',
          canExecuteSiteTasks: d.canExecuteSiteTasks !== false,
          currentTaskStatus:
            d.currentTaskStatus === 'working' || d.currentTaskStatus === 'error'
              ? d.currentTaskStatus
              : 'idle',
          currentTaskLabel: typeof d.currentTaskLabel === 'string' ? d.currentTaskLabel : '',
          lastRunAtMs: Number(d.lastRunAtMs) || 0,
          createdAtMs: Number(d.lastRunAtMs) || Date.now(),
        });
      }
    });

    saveCustomAiSections(Array.from(customMap.values()));
    return getAllAiSections();
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncSectionLogsFromFirestore(
  sectionId: StrictAgentChannel,
  user: User | null | undefined,
): Promise<AiSectionLogEntry[]> {
  if (!canSyncOwnerFirestore(user)) return loadSectionLogs(sectionId);
  const path = `owner_ai_sections/${sectionId}/logs`;
  try {
    const q = query(
      collection(db, 'owner_ai_sections', sectionId, 'logs'),
      where('authorUid', '==', user.uid),
      limit(100),
    );
    const snap = await getDocs(q);
    if (snap.empty) return loadSectionLogs(sectionId);

    const byId = new Map<string, AiSectionLogEntry>();
    for (const local of loadSectionLogs(sectionId)) {
      byId.set(local.entryId, local);
    }
    snap.forEach((dSnap) => {
      const d = dSnap.data();
      if (!d || typeof d.entryId !== 'string' || typeof d.message !== 'string') return;
      byId.set(d.entryId, {
        entryId: d.entryId,
        sectionId,
        role:
          d.role === 'owner' ||
          d.role === 'ai_reply' ||
          d.role === 'work_step' ||
          d.role === 'action_result' ||
          d.role === 'error'
            ? d.role
            : 'work_step',
        message: d.message,
        stepDetails: typeof d.stepDetails === 'string' ? d.stepDetails : '',
        accountUsed: typeof d.accountUsed === 'string' ? d.accountUsed : '',
        createdAtMs: Number(d.createdAtMs) || 0,
      });
    });

    const merged = Array.from(byId.values())
      .sort((a, b) => a.createdAtMs - b.createdAtMs)
      .slice(-60);
    const map = loadAllLogsMap();
    map[sectionId] = merged;
    saveAllLogsMap(map);
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- Custom Section CRUD ---

export async function createCustomAiSection(params: {
  titleAr: string;
  titleEn?: string;
  jobDescription: string;
  accentTone?: AiSectionAccentTone;
  canExecuteSiteTasks?: boolean;
  initialAccountName?: string;
  initialApiKey?: string;
  user?: User | null;
}): Promise<{ section: AiSectionRecord; initialKeySaved: boolean }> {
  const titleAr = params.titleAr.trim().slice(0, 90);
  const jobDescription = params.jobDescription.trim().slice(0, 600);
  if (titleAr.length < 2) {
    throw new Error('يرجى إدخال اسم واضح للقسم الجديد.');
  }
  if (jobDescription.length < 3) {
    throw new Error('يرجى كتابة وصف واضح لمهمة القسم (شنو شغلته).');
  }

  const now = Date.now();
  const sectionId = buildCustomSectionSlug(params.titleEn || titleAr);
  const newSection: AiSectionRecord = {
    sectionId,
    isBuiltIn: false,
    titleAr,
    titleEn: (params.titleEn || titleAr).trim().slice(0, 90),
    jobDescription,
    accentTone: params.accentTone || 'teal',
    canExecuteSiteTasks: params.canExecuteSiteTasks !== false,
    currentTaskStatus: 'idle',
    currentTaskLabel: `جاهز — ${jobDescription.slice(0, 120)}`,
    lastRunAtMs: now,
    createdAtMs: now,
  };

  const existing = loadCustomAiSections();
  saveCustomAiSections([...existing, newSection]);

  let initialKeySaved = false;
  const trimmedKey = (params.initialApiKey || '').trim();
  if (trimmedKey.length >= 10) {
    const keys = getIsolatedKeys();
    const newKey: IsolatedApiKey = {
      id: `${sectionId}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      accountName: (params.initialAccountName || `${titleAr} #1`).trim().slice(0, 60),
      apiKey: trimmedKey,
      channel: sectionId,
      active: true,
      requestsCount: 0,
    };
    saveIsolatedKeys([...keys, newKey]);
    initialKeySaved = true;
  }

  const initEntry: AiSectionLogEntry = {
    entryId: `log_${now.toString(36)}_init`,
    sectionId,
    role: 'work_step',
    message: `تم إنشاء القسم وتحديد شغلته: ${jobDescription}`,
    stepDetails: initialKeySaved ? 'تم ربط مفتاح الذكاء الاصطناعي الأولي للقسم.' : 'بانتظار إضافة مفتاح الذكاء الاصطناعي لهذا القسم.',
    accountUsed: 'النظام',
    createdAtMs: now,
  };
  appendLocalLogEntry(sectionId, initEntry);

  if (canSyncOwnerFirestore(params.user)) {
    await persistSectionAndLogsAtomicallyToFirestore(newSection, [initEntry], params.user);
  }

  return { section: newSection, initialKeySaved };
}

export async function updateCustomAiSection(
  sectionId: StrictAgentChannel,
  patch: Partial<
    Pick<AiSectionRecord, 'titleAr' | 'titleEn' | 'jobDescription' | 'accentTone' | 'canExecuteSiteTasks'>
  >,
  user?: User | null,
): Promise<AiSectionRecord | null> {
  if (isCoreAgentChannel(sectionId)) return null;
  const existing = loadCustomAiSections();
  let updatedRecord: AiSectionRecord | null = null;
  const nextList = existing.map((s) => {
    if (s.sectionId !== sectionId) return s;
    updatedRecord = {
      ...s,
      ...(patch.titleAr !== undefined ? { titleAr: patch.titleAr.trim().slice(0, 90) } : {}),
      ...(patch.titleEn !== undefined ? { titleEn: patch.titleEn.trim().slice(0, 90) } : {}),
      ...(patch.jobDescription !== undefined
        ? { jobDescription: patch.jobDescription.trim().slice(0, 600) }
        : {}),
      ...(patch.accentTone !== undefined ? { accentTone: patch.accentTone } : {}),
      ...(patch.canExecuteSiteTasks !== undefined
        ? { canExecuteSiteTasks: patch.canExecuteSiteTasks }
        : {}),
    };
    return updatedRecord;
  });

  if (!updatedRecord) return null;
  saveCustomAiSections(nextList);

  if (canSyncOwnerFirestore(user)) {
    await persistSectionDocToFirestore(updatedRecord, user);
  }
  return updatedRecord;
}

export async function deleteCustomAiSection(
  sectionId: StrictAgentChannel,
  opts: { removeKeys?: boolean; user?: User | null } = {},
): Promise<void> {
  if (isCoreAgentChannel(sectionId)) {
    throw new Error('لا يمكن حذف الأقسام الأساسية الخمسة.');
  }

  const remaining = loadCustomAiSections().filter((s) => s.sectionId !== sectionId);
  saveCustomAiSections(remaining);

  const logsMap = loadAllLogsMap();
  delete logsMap[sectionId];
  saveAllLogsMap(logsMap);

  if (opts.removeKeys) {
    const remainingKeys = getIsolatedKeys().filter((k) => k.channel !== sectionId);
    saveIsolatedKeys(remainingKeys);
  }

  if (canSyncOwnerFirestore(opts.user)) {
    const parentPath = `owner_ai_sections/${sectionId}`;
    try {
      const logsSnap = await getDocs(
        query(
          collection(db, 'owner_ai_sections', sectionId, 'logs'),
          where('authorUid', '==', opts.user.uid),
          limit(100),
        ),
      );
      for (const lDoc of logsSnap.docs) {
        await deleteDoc(lDoc.ref);
      }
      await deleteDoc(doc(db, 'owner_ai_sections', sectionId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, parentPath);
    }
  }
}

export async function clearSectionLogs(
  sectionId: StrictAgentChannel,
  user?: User | null,
): Promise<void> {
  const map = loadAllLogsMap();
  delete map[sectionId];
  saveAllLogsMap(map);

  if (canSyncOwnerFirestore(user)) {
    const path = `owner_ai_sections/${sectionId}/logs`;
    try {
      const logsSnap = await getDocs(
        query(
          collection(db, 'owner_ai_sections', sectionId, 'logs'),
          where('authorUid', '==', user.uid),
          limit(100),
        ),
      );
      for (const lDoc of logsSnap.docs) {
        await deleteDoc(lDoc.ref);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

function updateSectionWorkState(
  section: AiSectionRecord,
  patch: { currentTaskStatus: AiSectionTaskStatus; currentTaskLabel: string; lastRunAtMs: number },
): AiSectionRecord {
  const nextSection: AiSectionRecord = {
    ...section,
    currentTaskStatus: patch.currentTaskStatus,
    currentTaskLabel: patch.currentTaskLabel.slice(0, 240),
    lastRunAtMs: patch.lastRunAtMs,
  };
  if (section.isBuiltIn) {
    saveStatusOverride(section.sectionId, patch);
  } else {
    const allCustom = loadCustomAiSections();
    saveCustomAiSections(
      allCustom.map((s) => (s.sectionId === section.sectionId ? nextSection : s)),
    );
  }
  return nextSection;
}

// --- Interactive Section Agent Chat & Site Task Runner ---

export interface SendSectionChatParams {
  sectionId: StrictAgentChannel;
  message: string;
  games: GameDefinition[];
  catalogOrder: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems: GameNewsItem[];
  user?: User | null;
  onProgress?: () => void;
  onCatalogMutated?: () => void;
  onNewsItemsChange?: (next: GameNewsItem[]) => void;
}

interface SectionStructuredResponse {
  replyAr: string;
  workSteps: string[];
  actionType: 'none' | 'add_markers' | 'add_news' | 'report_to_supervisor' | 'site_command';
  siteCommand?: string;
  supervisorIssue?: {
    domain: IssueDomain;
    errorMessage: string;
    contextDetails?: string;
  };
  newsToAdd?: Array<{
    gameId: string;
    ar: string;
    en: string;
    category?: 'update' | 'secret_found' | 'vehicle_drop' | 'patch';
  }>;
  markersToAdd?: Array<{
    gameId: string;
    category?: SecretMarker['category'];
    titleAr: string;
    titleEn: string;
    descAr?: string;
    descEn?: string;
    x?: number;
    y?: number;
  }>;
}

export async function sendSectionChatCommand(
  params: SendSectionChatParams,
): Promise<{ reply: string; accountUsed: string; entries: AiSectionLogEntry[] }> {
  const trimmed = params.message.trim();
  if (trimmed.length < 2) {
    throw new Error('اكتب رسالة أو أمراً واضحاً للقسم.');
  }

  const section = getAllAiSections('ar').find((s) => s.sectionId === params.sectionId);
  if (!section) {
    throw new Error(`القسم (${params.sectionId}) غير موجود.`);
  }

  const now = Date.now();
  const ownerEntry: AiSectionLogEntry = {
    entryId: `log_${now.toString(36)}_owner`,
    sectionId: section.sectionId,
    role: 'owner',
    message: trimmed.slice(0, 2000),
    stepDetails: 'أمر مباشر من المالك',
    accountUsed: 'المالك',
    createdAtMs: now,
  };
  appendLocalLogEntry(section.sectionId, ownerEntry);

  let workingSection = updateSectionWorkState(section, {
    currentTaskStatus: 'working',
    currentTaskLabel: `جاري العمل على: ${trimmed.slice(0, 90)}`,
    lastRunAtMs: now,
  });
  params.onProgress?.();

  const recentLogs = loadSectionLogs(section.sectionId)
    .slice(-8)
    .map((l) => `[${l.role}] ${l.message}`)
    .join('\n');

  const gamesSummary = params.games
    .filter((g) => g.mode !== 'tactical_fcs' && g.id !== 'arma_reforger')
    .map((g) => ({
      gameId: g.id,
      nameAr: g.nameAr,
      name: g.name,
      mapsCount: g.maps?.length || 0,
    }));

  const prompt = [
    `أنت وكيل الذكاء الاصطناعي الخاص بقسم: "${section.titleAr}".`,
    `مهمتك الحصرية (شنو شغلتك): ${section.jobDescription}`,
    `صلاحية تنفيذ مهام الموقع والمشرف لهذا القسم: ${section.canExecuteSiteTasks ? 'مفعّلة' : 'مقيدة بالدردشة فقط'}.`,
    `قواعد صارمة: يُمنع تماماً المساس بلعبة Arma Reforger أو تعديلها. التزم فقط بنطاق قسمك.`,
    `الألعاب المتاحة في المنصة (غير Arma Reforger): ${JSON.stringify(gamesSummary)}`,
    `آخر المحادثات في سجل هذا القسم:\n${recentLogs}`,
    `رسالة/أمر المالك الحالي: "${trimmed}"`,
    `أعد استجابة JSON تحتوي على:`,
    `- replyAr: رد واضح ومباشر بالعربية يشرح شنو فهمت وشنو سويت.`,
    `- workSteps: قائمة من 1 إلى 4 خطوات قصيرة توضح مسار عملك الحالي على هذا الطلب.`,
    `- actionType: اختر 'none' للمحادثة أو التقارير النصية، أو أحد الإجراءات التالية عند طلب تنفيذ فعلي (بشرط تفعيل الصلاحية):`,
    `  * 'add_markers': لإضافة مواقع سرية/كنوز/مركبات إلى لعبة غير Arma`,
    `  * 'add_news': لنشر أخبار مختصرة من سطر واحد`,
    `  * 'report_to_supervisor': لرفع بلاغ عطل أو مشكلة إلى المشرف العام للموقع`,
    `  * 'site_command': لتنفيذ أمر شامل لإدارة الألعاب أو الكتالوج`,
  ].join('\n');

  const newCloudLogs: AiSectionLogEntry[] = [ownerEntry];

  try {
    const aiRes = await runOnIsolatedChannel(section.sectionId, prompt, {
      jsonOutput: true,
      systemInstruction: `أنت الوكيل الحصري لقسم (${section.titleAr}). مهمتك: ${section.jobDescription}. يُمنع المساس بلعبة Arma Reforger.`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          replyAr: { type: Type.STRING },
          workSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          actionType: {
            type: Type.STRING,
            enum: ['none', 'add_markers', 'add_news', 'report_to_supervisor', 'site_command'],
          },
          siteCommand: { type: Type.STRING },
          supervisorIssue: {
            type: Type.OBJECT,
            properties: {
              domain: {
                type: Type.STRING,
                enum: ['news', 'secrets_maps', 'approvals', 'coding_bug', 'key_failure'],
              },
              errorMessage: { type: Type.STRING },
              contextDetails: { type: Type.STRING },
            },
            required: ['domain', 'errorMessage'],
          },
          newsToAdd: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                gameId: { type: Type.STRING },
                ar: { type: Type.STRING },
                en: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['update', 'secret_found', 'vehicle_drop', 'patch'],
                },
              },
              required: ['gameId', 'ar', 'en'],
            },
          },
          markersToAdd: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                gameId: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['secret_location', 'treasure', 'rare_vehicle', 'easter_egg', 'boss'],
                },
                titleAr: { type: Type.STRING },
                titleEn: { type: Type.STRING },
                descAr: { type: Type.STRING },
                descEn: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
              },
              required: ['gameId', 'titleAr', 'titleEn'],
            },
          },
        },
        required: ['replyAr', 'workSteps', 'actionType'],
      },
    });

    const parsed = JSON.parse(aiRes.result) as Partial<SectionStructuredResponse>;
    const steps = Array.isArray(parsed.workSteps) ? parsed.workSteps.slice(0, 4) : [];

    for (let i = 0; i < steps.length; i += 1) {
      const stepText = String(steps[i] || '').trim();
      if (!stepText) continue;
      const stepEntry: AiSectionLogEntry = {
        entryId: `log_${Date.now().toString(36)}_step_${i}`,
        sectionId: section.sectionId,
        role: 'work_step',
        message: stepText,
        stepDetails: `خطوة تنفيذ ${i + 1}`,
        accountUsed: aiRes.accountUsed,
        createdAtMs: Date.now() + i,
      };
      appendLocalLogEntry(section.sectionId, stepEntry);
      newCloudLogs.push(stepEntry);
    }

    workingSection = updateSectionWorkState(workingSection, {
      currentTaskStatus: 'working',
      currentTaskLabel: steps[steps.length - 1] || 'جاري تثبيت المخرجات...',
      lastRunAtMs: Date.now(),
    });
    params.onProgress?.();

    const actionType = parsed.actionType || 'none';
    if (section.canExecuteSiteTasks && actionType !== 'none') {
      if (actionType === 'report_to_supervisor' && parsed.supervisorIssue?.errorMessage) {
        const rep = await supervisorInspectAndDispatch({
          domain: parsed.supervisorIssue.domain || 'coding_bug',
          sourceChannelOrKey: `${section.titleAr} (${section.sectionId})`,
          errorMessage: parsed.supervisorIssue.errorMessage,
          contextDetails: parsed.supervisorIssue.contextDetails || trimmed,
        });
        const actEntry: AiSectionLogEntry = {
          entryId: `log_${Date.now().toString(36)}_sup`,
          sectionId: section.sectionId,
          role: 'action_result',
          message: `تم رفع بلاغ للمشرف العام (#${rep.id.slice(-6)}) وتوجيهه إلى (${rep.assignedTargetChannel}) · الحالة: ${rep.status}`,
          stepDetails: rep.dispatchInstruction.slice(0, 200),
          accountUsed: aiRes.accountUsed,
          createdAtMs: Date.now() + 10,
        };
        appendLocalLogEntry(section.sectionId, actEntry);
        newCloudLogs.push(actEntry);
      } else if (
        actionType === 'add_news' &&
        Array.isArray(parsed.newsToAdd) &&
        parsed.newsToAdd.length > 0
      ) {
        const today = new Date().toISOString().slice(0, 10);
        const headlines = parsed.newsToAdd
          .filter((n) => n && n.gameId !== 'arma_reforger' && n.ar && n.en)
          .slice(0, 6)
          .map((n, idx) => ({
            id: `sec_news_${Date.now().toString(36)}_${idx}`,
            gameId: n.gameId,
            headlineAr: n.ar.slice(0, 95),
            headlineEn: n.en.slice(0, 95),
            publishedAt: today,
            category: n.category || ('update' as const),
          }));
        const converted = shortHeadlinesToGameNewsItems(headlines);
        if (converted.length > 0) {
          const nextNews = [...converted, ...loadLocalNewsItems()].slice(0, 40);
          saveLocalNewsItems(nextNews);
          params.onNewsItemsChange?.(nextNews);
          if (params.user) {
            void saveNewsFeedToCloud(nextNews, params.user).catch(() => {});
          }
          const pushRes = await pushCatalogBundleAndPackagesToGitHub({
            games: params.games,
            catalogOrder: params.catalogOrder,
            adSlots: params.adSlots,
            adsConfig: params.adsConfig,
            newsItems: nextNews,
            commitMessage: `AI Section (${section.sectionId}): added ${converted.length} brief headlines`,
          });
          const actEntry: AiSectionLogEntry = {
            entryId: `log_${Date.now().toString(36)}_news`,
            sectionId: section.sectionId,
            role: 'action_result',
            message: `تم نشر ${converted.length} أخبار مختصرة في شريط الأخبار${pushRes.ok ? ' + الرفع إلى GitHub' : ''}.`,
            stepDetails: converted.map((c) => c.title.ar).join(' · ').slice(0, 300),
            accountUsed: aiRes.accountUsed,
            createdAtMs: Date.now() + 10,
          };
          appendLocalLogEntry(section.sectionId, actEntry);
          newCloudLogs.push(actEntry);
        }
      } else if (
        actionType === 'add_markers' &&
        Array.isArray(parsed.markersToAdd) &&
        parsed.markersToAdd.length > 0
      ) {
        let addedCount = 0;
        const changedMaps: Array<{ mapConfig: any; markers: ReturnType<typeof loadVisitorMarkers> }> = [];
        for (let i = 0; i < parsed.markersToAdd.slice(0, 8).length; i += 1) {
          const m = parsed.markersToAdd[i];
          if (!m || m.gameId === 'arma_reforger' || m.gameId === 'arma-reforger') continue;
          const targetGame = params.games.find(
            (g) => g.id === m.gameId && g.mode !== 'tactical_fcs',
          );
          if (!targetGame) continue;
          const targetMap = Array.isArray(targetGame.maps) && targetGame.maps.length > 0 ? (targetGame.maps[0] as any) : undefined;
          if (!targetMap || !targetMap.mapId) continue;
          const sm: SecretMarker = {
            id: `${targetGame.id}_sec_${Date.now().toString(36)}_${i}`,
            category: m.category || 'secret_location',
            specialty: section.titleAr.slice(0, 32),
            x: Math.round(Math.max(100, Math.min(7900, Number(m.x) || 3200 + i * 250))),
            y: Math.round(Math.max(100, Math.min(7900, Number(m.y) || 3200 + i * 200))),
            title: { ar: m.titleAr, en: m.titleEn },
            description: { ar: m.descAr || m.titleAr, en: m.descEn || m.titleEn },
            verified: true,
          };
          const guide = secretMarkerToSecretGuide(sm, targetMap.mapId);
          saveLocalGameSecrets(
            targetGame.id,
            mergeGameSecretGuides(loadLocalGameSecrets(targetGame.id), [guide]),
          );
          const cm = secretMarkerToCommunityMarker(sm, targetGame.id, targetMap.mapId, i);
          const prevMarkers = loadVisitorMarkers(targetGame.id, targetMap.mapId);
          const nextMarkers = [cm, ...prevMarkers];
          saveVisitorMarkers(targetGame.id, targetMap.mapId, nextMarkers);
          changedMaps.push({ mapConfig: targetMap, markers: nextMarkers });
          addedCount += 1;
        }
        if (addedCount > 0) {
          const pushRes = await pushCatalogBundleAndPackagesToGitHub({
            games: params.games,
            catalogOrder: params.catalogOrder,
            adSlots: params.adSlots,
            adsConfig: params.adsConfig,
            newsItems: params.newsItems,
            changedMaps,
            commitMessage: `AI Section (${section.sectionId}): added ${addedCount} verified secrets`,
          });
          params.onCatalogMutated?.();
          const actEntry: AiSectionLogEntry = {
            entryId: `log_${Date.now().toString(36)}_markers`,
            sectionId: section.sectionId,
            role: 'action_result',
            message: `تمت إضافة ${addedCount} نقاط سرية/كنوز بنجاح${pushRes.ok ? ' + الرفع إلى GitHub' : ''}.`,
            stepDetails: parsed.markersToAdd
              .slice(0, 4)
              .map((x) => x.titleAr)
              .join(' · ')
              .slice(0, 300),
            accountUsed: aiRes.accountUsed,
            createdAtMs: Date.now() + 10,
          };
          appendLocalLogEntry(section.sectionId, actEntry);
          newCloudLogs.push(actEntry);
        }
      } else if (actionType === 'site_command') {
        const execRes = await executeAutonomousAdminCommand({
          adminCommand: parsed.siteCommand?.trim() || trimmed,
          currentGames: params.games,
          catalogOrder: params.catalogOrder,
          adSlots: params.adSlots,
          adsConfig: params.adsConfig,
          newsItems: params.newsItems,
          user: params.user,
          channel: section.sectionId,
        });
        if (execRes.addedNewsCount > 0) {
          params.onNewsItemsChange?.(loadLocalNewsItems());
        }
        params.onCatalogMutated?.();
        const actEntry: AiSectionLogEntry = {
          entryId: `log_${Date.now().toString(36)}_cmd`,
          sectionId: section.sectionId,
          role: 'action_result',
          message: `${execRes.summary}${execRes.syncedToGitHub ? ' + تم الرفع إلى GitHub' : ''}`,
          stepDetails: `ألعاب مضافة: ${execRes.importedGames.length} · نقاط مضافة: ${execRes.addedMarkersCount} · أخبار: ${execRes.addedNewsCount}`,
          accountUsed: execRes.usedAccount,
          createdAtMs: Date.now() + 10,
        };
        appendLocalLogEntry(section.sectionId, actEntry);
        newCloudLogs.push(actEntry);
      }
    }

    const replyText =
      (parsed.replyAr || '').trim().slice(0, 2000) ||
      'تم تنفيذ الطلب ومتابعة المهمة بنجاح ضمن نطاق القسم.';
    const replyEntry: AiSectionLogEntry = {
      entryId: `log_${Date.now().toString(36)}_reply`,
      sectionId: section.sectionId,
      role: 'ai_reply',
      message: replyText,
      stepDetails: steps[steps.length - 1] || 'مكتمل',
      accountUsed: aiRes.accountUsed,
      createdAtMs: Date.now() + 20,
    };
    const finalEntries = appendLocalLogEntry(section.sectionId, replyEntry);
    newCloudLogs.push(replyEntry);

    workingSection = updateSectionWorkState(workingSection, {
      currentTaskStatus: 'idle',
      currentTaskLabel: `آخر عمل: ${replyText.slice(0, 120)}`,
      lastRunAtMs: Date.now(),
    });
    params.onProgress?.();

    if (canSyncOwnerFirestore(params.user)) {
      await persistSectionAndLogsAtomicallyToFirestore(
        workingSection,
        newCloudLogs,
        params.user,
      );
    }

    return {
      reply: replyText,
      accountUsed: aiRes.accountUsed,
      entries: finalEntries,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'تعذر تنفيذ الطلب في هذا القسم.';
    const errEntry: AiSectionLogEntry = {
      entryId: `log_${Date.now().toString(36)}_err`,
      sectionId: section.sectionId,
      role: 'error',
      message: errMsg.slice(0, 2000),
      stepDetails: 'توقف التنفيذ بسبب خطأ أو عدم توفر مفتاح مفعّل في هذا القسم',
      accountUsed: 'النظام',
      createdAtMs: Date.now() + 25,
    };
    appendLocalLogEntry(section.sectionId, errEntry);
    newCloudLogs.push(errEntry);

    workingSection = updateSectionWorkState(workingSection, {
      currentTaskStatus: 'error',
      currentTaskLabel: `تنبيه: ${errMsg.slice(0, 120)}`,
      lastRunAtMs: Date.now(),
    });
    params.onProgress?.();

    if (canSyncOwnerFirestore(params.user)) {
      void persistSectionAndLogsAtomicallyToFirestore(
        workingSection,
        newCloudLogs,
        params.user,
      ).catch(() => {});
    }

    if (section.sectionId !== 'supervisor') {
      void supervisorInspectAndDispatch({
        domain: 'key_failure',
        sourceChannelOrKey: `${section.titleAr} (${section.sectionId})`,
        errorMessage: errMsg,
        contextDetails: `فشل تنفيذ محادثة/أمر في القسم: "${trimmed.slice(0, 100)}"`,
        autoTriggerFix: false,
      }).catch(() => {});
    }

    throw err instanceof Error ? err : new Error(errMsg);
  }
}
