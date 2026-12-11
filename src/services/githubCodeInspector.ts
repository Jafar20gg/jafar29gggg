import { GitHubSyncSettings } from '../types';
import { callGeminiWithAgentFallback } from './agentKeyManager';
import { recordExternalAiActivity } from './aiWorkspaceService';
import { emitRoomTransferPulse } from './fiveRooms3DBridge';
import { GitHubPublishResult, publishRepoFilesAtomically } from './githubSyncService';

export interface RepoTreeEntry {
  path: string;
  size?: number;
  sha: string;
}

export interface DiffLine {
  type: 'context' | 'add' | 'remove';
  lineNumberOld: number | null;
  lineNumberNew: number | null;
  text: string;
}

export interface PatchSafetyCheckResult {
  passed: boolean;
  reasons: string[];
}

export interface AutoCodingPatchProposal {
  id: string;
  filePath: string;
  originalContent: string;
  proposedContent: string;
  explanation: string;
  diffLines: DiffLine[];
  safetyCheck: PatchSafetyCheckResult;
  modelUsed?: string;
  createdAt: string;
}

export interface AutoCodingRollbackSnapshot {
  id: string;
  filePath: string;
  previousContent: string;
  commitSha?: string;
  commitMessage: string;
  createdAt: string;
}

export type AutoCodingPatchMode = 'approval' | 'autonomous';

const ROLLBACKS_STORAGE_KEY = 'atlas_autocoding_rollbacks_v1';
const DRAFTS_STORAGE_KEY = 'atlas_autocoding_drafts_v1';
const PATCH_MODE_STORAGE_KEY = 'atlas_autocoding_patch_mode_v1';

const SECRET_LEAK_REGEXES = [
  /AIza[0-9A-Za-z\-_]{20,}/,
  /ghp_[0-9A-Za-z]{20,}/,
  /github_pat_[0-9A-Za-z_]{20,}/,
  /sk-[0-9A-Za-z\-_]{20,}/,
  /gsk_[0-9A-Za-z]{20,}/,
];

const ARMA_PROTECTED_FILES = [
  'src/components/ArmaReforgerWorkspace.tsx',
  'src/services/ballisticsCalculator.ts',
  'src/data/mortarReferenceData.ts',
  'src/services/storageService.ts',
];

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function sanitizeSegment(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9._/-]/g, '');
}

function decodeBase64Utf8(base64Raw: string): string {
  const clean = base64Raw.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(clean, 'base64').toString('utf8');
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function loadAutoPatchMode(): AutoCodingPatchMode {
  try {
    const val = getSafeStorage()?.getItem(PATCH_MODE_STORAGE_KEY);
    return val === 'autonomous' ? 'autonomous' : 'approval';
  } catch {
    return 'approval';
  }
}

export function saveAutoPatchMode(mode: AutoCodingPatchMode): AutoCodingPatchMode {
  try {
    getSafeStorage()?.setItem(PATCH_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  return mode;
}

export function isArmaProtectedFilePath(filePath: string): boolean {
  const normalized = filePath.trim().replace(/^\/+/, '');
  return (
    ARMA_PROTECTED_FILES.includes(normalized) ||
    normalized.toLowerCase().includes('arma_reforger') ||
    normalized.toLowerCase().includes('armareforger')
  );
}

export function runPatchSafetyChecks(
  filePath: string,
  originalContent: string,
  proposedContent: string,
): PatchSafetyCheckResult {
  const reasons: string[] = [];
  const trimmed = proposedContent.trim();

  if (!trimmed) {
    reasons.push('المحتوى المقترح فارغ.');
  }
  if (trimmed === originalContent.trim()) {
    reasons.push('لا يوجد أي تغيير فعلي عن الملف الأصلي.');
  }
  if (isArmaProtectedFilePath(filePath)) {
    reasons.push('محظور تعديل ملفات نظام أرما ريفورجر المعزول (arma_reforger) تلقائياً.');
  }

  for (const regex of SECRET_LEAK_REGEXES) {
    if (regex.test(proposedContent)) {
      reasons.push('تم رصد مفتاح سري محتمل داخل الكود المقترح — مرفوض أمنياً.');
      break;
    }
  }

  // Basic structural brace balance check for TypeScript/TSX/JSON
  if (/\.(ts|tsx|js|jsx|json)$/i.test(filePath)) {
    if (filePath.endsWith('.json')) {
      try {
        JSON.parse(proposedContent);
      } catch {
        reasons.push('صياغة JSON غير صالحة في التعديل المقترح.');
      }
    } else {
      let braceBalance = 0;
      let parenBalance = 0;
      for (const ch of proposedContent) {
        if (ch === '{') braceBalance += 1;
        else if (ch === '}') braceBalance -= 1;
        else if (ch === '(') parenBalance += 1;
        else if (ch === ')') parenBalance -= 1;
        if (braceBalance < -2 || parenBalance < -2) {
          reasons.push('عدم توازن الأقواس في الكود المقترح.');
          break;
        }
      }
      if (Math.abs(braceBalance) > 2 || Math.abs(parenBalance) > 2) {
        reasons.push('الأقواس غير متطابقة في الكود المقترح.');
      }
    }
  }

  return {
    passed: reasons.length === 0,
    reasons,
  };
}

/**
 * Simple LCS-based line diff generator for concise Before / After review.
 */
export function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const a = beforeText.replace(/\r\n/g, '\n').split('\n');
  const b = afterText.replace(/\r\n/g, '\n').split('\n');

  // Guard huge files with bounded window fallback
  if (a.length * b.length > 350_000) {
    const quick: DiffLine[] = [];
    const maxLen = Math.max(a.length, b.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (a[i] === b[i]) {
        if (a[i] !== undefined) {
          quick.push({ type: 'context', lineNumberOld: i + 1, lineNumberNew: i + 1, text: a[i] });
        }
      } else {
        if (a[i] !== undefined) {
          quick.push({ type: 'remove', lineNumberOld: i + 1, lineNumberNew: null, text: a[i] });
        }
        if (b[i] !== undefined) {
          quick.push({ type: 'add', lineNumberOld: null, lineNumberNew: i + 1, text: b[i] });
        }
      }
    }
    return quick;
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: 'context', lineNumberOld: i + 1, lineNumberNew: j + 1, text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'remove', lineNumberOld: i + 1, lineNumberNew: null, text: a[i] });
      i += 1;
    } else {
      lines.push({ type: 'add', lineNumberOld: null, lineNumberNew: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    lines.push({ type: 'remove', lineNumberOld: i + 1, lineNumberNew: null, text: a[i] });
    i += 1;
  }
  while (j < n) {
    lines.push({ type: 'add', lineNumberOld: null, lineNumberNew: j + 1, text: b[j] });
    j += 1;
  }
  return lines;
}

export async function fetchRepoFileTree(
  settings: GitHubSyncSettings,
  token: string,
): Promise<RepoTreeEntry[]> {
  const owner = sanitizeSegment(settings.owner);
  const repo = sanitizeSegment(settings.repo);
  const branch = sanitizeSegment(settings.branch || 'main');
  const cleanToken = token.trim();

  if (!owner || !repo || !cleanToken) {
    throw new Error('إعدادات GitHub (المالك، المستودع، والتوكن) مطلوبة لجلب شجرة الملفات.');
  }

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cleanToken}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    },
  );

  if (!res.ok) {
    throw new Error(`فشل جلب ملفات المستودع من GitHub (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    tree?: Array<{ path?: string; type?: string; size?: number; sha?: string }>;
  };

  return (data.tree || [])
    .filter(
      (item): item is { path: string; type: 'blob'; size?: number; sha: string } =>
        Boolean(
          item &&
            item.type === 'blob' &&
            item.path &&
            item.sha &&
            (item.path.startsWith('src/') ||
              item.path.startsWith('public/data/') ||
              item.path.startsWith('functions/') ||
              item.path === 'package.json' ||
              item.path === 'server.ts'),
        ),
    )
    .map((item) => ({ path: item.path, size: item.size, sha: item.sha }));
}

export async function fetchRepoFileContent(
  settings: GitHubSyncSettings,
  token: string,
  filePath: string,
): Promise<{ path: string; content: string; sha: string }> {
  const owner = sanitizeSegment(settings.owner);
  const repo = sanitizeSegment(settings.repo);
  const branch = sanitizeSegment(settings.branch || 'main');
  const cleanPath = filePath.trim().replace(/^\/+/, '');
  const cleanToken = token.trim();

  if (!owner || !repo || !cleanPath || !cleanToken) {
    throw new Error('المستودع ومسار الملف والتوكن مطلوبة لقراءة الملف.');
  }

  const encodedPath = cleanPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cleanToken}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    },
  );

  if (!res.ok) {
    throw new Error(`تعذر قراءة الملف ${cleanPath} من GitHub (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as { content?: string; sha?: string; encoding?: string };
  if (typeof json.content !== 'string') {
    throw new Error(`الملف ${cleanPath} لا يحتوي نصاً قابلاً للقراءة.`);
  }

  return {
    path: cleanPath,
    content: decodeBase64Utf8(json.content),
    sha: json.sha || '',
  };
}

function extractPatchJson(rawText: string): { explanation?: string; patchedCode?: string } {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json|typescript|tsx)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  try {
    return JSON.parse(stripped) as { explanation?: string; patchedCode?: string };
  } catch {
    return {
      explanation: 'تم توليد التعديل المقترح للملف.',
      patchedCode: stripped,
    };
  }
}

export async function generateAutoCodingPatch(params: {
  filePath: string;
  originalContent: string;
  issueOrIdea: string;
  extraGuidance?: string;
}): Promise<AutoCodingPatchProposal> {
  const { filePath, originalContent, issueOrIdea, extraGuidance } = params;
  if (isArmaProtectedFilePath(filePath)) {
    throw new Error('ملفات arma_reforger محمية بقواعد العزل ولا يُسمح بتوليد تعديل تلقائي عليها.');
  }

  emitRoomTransferPulse({
    from: 'supervisor',
    to: 'auto_coding',
    label: `قراءة وتوليد Patch لملف: ${filePath.slice(-36)}`,
  });

  const prompt = [
    `أنت وكيل البرمجة والصيانة الذاتية (auto_coding) في الموقع.`,
    `اقرأ الملف التالي وأنشئ نسخة محدثة نظيفة وكاملة تحل المشكلة أو تضيف الميزة المطلوبة:`,
    `- مسار الملف: ${filePath}`,
    `- المشكلة / الطلب: ${issueOrIdea}`,
    extraGuidance?.trim() ? `- توصيات الوكلاء / المالك: ${extraGuidance.trim()}` : '',
    `الشروط الصارمة:`,
    `1) أرجع محتوى الملف الكامل الصالح للتنفيذ داخل "patchedCode" بدون اختصار أو (...).`,
    `2) لا تدرج أي مفاتيح API أو كلمات سر أو تعديلات على arma_reforger.`,
    `3) حافظ على جميع التصديريات (exports) والأنواع الموجودة.`,
    ``,
    `محتوى الملف الحالي (${filePath}):`,
    '```',
    originalContent.slice(0, 14_000),
    '```',
    ``,
    `أرجع JSON نقي فقط بهذا الشكل:`,
    `{ "explanation": "شرح عربي مختصر للتعديل", "patchedCode": "الكود الكامل المعدل" }`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callGeminiWithAgentFallback({
    channel: 'auto_coding',
    prompt,
    jsonOutput: true,
    lang: 'ar',
    allowBackupFallback: true,
    allowEnvFallback: true,
    allowServerFallback: true,
  });

  const parsed = extractPatchJson(res.text);
  const proposedContent = (parsed.patchedCode || '').trim() || originalContent;
  const safetyCheck = runPatchSafetyChecks(filePath, originalContent, proposedContent);
  const diffLines = computeLineDiff(originalContent, proposedContent);

  emitRoomTransferPulse({
    from: 'auto_coding',
    to: 'health_guard',
    label: `تم تجهيز Diff لملف ${filePath.slice(-32)}`,
  });

  return {
    id: `patch_${Date.now().toString(36)}`,
    filePath,
    originalContent,
    proposedContent,
    explanation: (parsed.explanation || 'تعديل برمجي مولّد عبر وكيل البرمجة.').trim(),
    diffLines,
    safetyCheck,
    modelUsed: res.modelUsed,
    createdAt: new Date().toISOString(),
  };
}

export function loadPatchDrafts(): AutoCodingPatchProposal[] {
  try {
    const raw = getSafeStorage()?.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePatchDraft(draft: AutoCodingPatchProposal): AutoCodingPatchProposal[] {
  const next = [draft, ...loadPatchDrafts().filter((d) => d.id !== draft.id)].slice(0, 15);
  try {
    getSafeStorage()?.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function removePatchDraft(draftId: string): AutoCodingPatchProposal[] {
  const next = loadPatchDrafts().filter((d) => d.id !== draftId);
  try {
    getSafeStorage()?.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function loadRollbackSnapshots(): AutoCodingRollbackSnapshot[] {
  try {
    const raw = getSafeStorage()?.getItem(ROLLBACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRollbackSnapshot(
  snap: AutoCodingRollbackSnapshot,
): AutoCodingRollbackSnapshot[] {
  const next = [snap, ...loadRollbackSnapshots()].slice(0, 12);
  try {
    getSafeStorage()?.setItem(ROLLBACKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function commitAutoCodingPatch(params: {
  settings: GitHubSyncSettings;
  token: string;
  proposal: AutoCodingPatchProposal;
  commitMessage?: string;
}): Promise<GitHubPublishResult & { snapshotSaved?: AutoCodingRollbackSnapshot }> {
  const { settings, token, proposal, commitMessage } = params;

  const safety = runPatchSafetyChecks(
    proposal.filePath,
    proposal.originalContent,
    proposal.proposedContent,
  );
  if (!safety.passed) {
    return {
      ok: false,
      filesCount: 0,
      error: safety.reasons.join(' '),
    };
  }

  const msg =
    commitMessage?.trim() ||
    `auto-coding: ${proposal.explanation.slice(0, 65)} (${proposal.filePath})`;

  const publishRes = await publishRepoFilesAtomically(
    settings,
    token,
    [{ path: proposal.filePath, content: proposal.proposedContent }],
    msg,
  );

  if (!publishRes.ok) {
    return publishRes;
  }

  const snapshot: AutoCodingRollbackSnapshot = {
    id: `rb_${Date.now().toString(36)}`,
    filePath: proposal.filePath,
    previousContent: proposal.originalContent,
    commitSha: publishRes.commitSha,
    commitMessage: msg,
    createdAt: new Date().toISOString(),
  };
  saveRollbackSnapshot(snapshot);
  removePatchDraft(proposal.id);

  recordExternalAiActivity({
    agentChannel: 'auto_coding',
    summary: `رفع إصلاح ذاتي إلى GitHub: ${proposal.filePath} (#${(publishRes.commitSha || '').slice(0, 7)})`,
    content: proposal.explanation,
    status: 'completed',
  });
  emitRoomTransferPulse({
    from: 'auto_coding',
    to: 'supervisor',
    label: `تم رفع الإصلاح لـ GitHub: ${proposal.filePath.slice(-32)}`,
  });

  return { ...publishRes, snapshotSaved: snapshot };
}

export async function rollbackLastAutoCodingPatch(params: {
  settings: GitHubSyncSettings;
  token: string;
  snapshotId?: string;
}): Promise<GitHubPublishResult & { restoredFilePath?: string }> {
  const snapshots = loadRollbackSnapshots();
  const target = params.snapshotId
    ? snapshots.find((s) => s.id === params.snapshotId)
    : snapshots[0];

  if (!target) {
    return {
      ok: false,
      filesCount: 0,
      error: 'لا توجد نسخة احتياطية سابقة للتراجع إليها.',
    };
  }

  const msg = `rollback: restore ${target.filePath} prior to #${(target.commitSha || 'auto').slice(0, 7)}`;
  const res = await publishRepoFilesAtomically(
    params.settings,
    params.token,
    [{ path: target.filePath, content: target.previousContent }],
    msg,
  );

  if (res.ok) {
    const remaining = snapshots.filter((s) => s.id !== target.id);
    try {
      getSafeStorage()?.setItem(ROLLBACKS_STORAGE_KEY, JSON.stringify(remaining));
    } catch {
      // ignore storage errors
    }
    recordExternalAiActivity({
      agentChannel: 'auto_coding',
      summary: `تم تنفيذ تراجع فوري عن تعديل ${target.filePath}`,
      content: msg,
      status: 'completed',
    });
    emitRoomTransferPulse({
      from: 'supervisor',
      to: 'auto_coding',
      label: `تراجع فوري ناجح: ${target.filePath.slice(-34)}`,
    });
  }

  return { ...res, restoredFilePath: target.filePath };
}
