import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileCode2,
  FolderGit2,
  GitCommit,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { PlatformLocale } from '../types';
import {
  AgentRoleId,
  MeetingRoomResult,
  runAiAgentMeetingRoom,
} from '../services/aiMeetingRoom';
import {
  CHANNEL_ROLE_DEFINITIONS,
  StrictAgentChannel,
} from '../services/strictIsolatedAgentHub';
import { sendDirectRoomMessage } from '../services/fiveRooms3DBridge';
import {
  AppErrorLogItem,
  ERROR_LOGS_UPDATED_EVENT,
  getErrorLogs,
  markErrorResolved,
} from '../services/multiKeyPoolManager';
import {
  AutoCodingPatchMode,
  AutoCodingPatchProposal,
  AutoCodingRollbackSnapshot,
  commitAutoCodingPatch,
  fetchRepoFileContent,
  fetchRepoFileTree,
  generateAutoCodingPatch,
  loadAutoPatchMode,
  loadPatchDrafts,
  loadRollbackSnapshots,
  RepoTreeEntry,
  rollbackLastAutoCodingPatch,
  saveAutoPatchMode,
  savePatchDraft,
} from '../services/githubCodeInspector';
import {
  loadOwnerGitHubConfig,
  loadOwnerGitHubToken,
} from '../services/staticDataService';

interface AutoCodingStudioPanelProps {
  lang: PlatformLocale;
  platformSummary?: string;
  onOpen3DRooms?: () => void;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

const ALL_AGENTS: AgentRoleId[] = [
  'health_guard',
  'supervisor',
  'auto_coding',
  'data_secrets',
  'news_publish',
];

export const AutoCodingStudioPanel: React.FC<AutoCodingStudioPanelProps> = ({
  lang,
  platformSummary,
  onOpen3DRooms,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const [patchMode, setPatchMode] = useState<AutoCodingPatchMode>(() => loadAutoPatchMode());
  const [incidents, setIncidents] = useState<AppErrorLogItem[]>(() => getErrorLogs());

  const [githubCfg] = useState(() => loadOwnerGitHubConfig());
  const [githubToken] = useState(() => loadOwnerGitHubToken());
  const [treeEntries, setTreeEntries] = useState<RepoTreeEntry[]>([]);
  const [treeFilter, setTreeFilter] = useState('');
  const [loadingTree, setLoadingTree] = useState(false);

  const [selectedFilePath, setSelectedFilePath] = useState('src/App.tsx');
  const [fileContent, setFileContent] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);

  const [requestMode, setRequestMode] = useState<'problem' | 'idea'>('problem');
  const [topicInput, setTopicInput] = useState('');
  const [activeErrorId, setActiveErrorId] = useState<string | null>(null);

  const [runningPipeline, setRunningPipeline] = useState(false);
  const [deliberation, setDeliberation] = useState<MeetingRoomResult | null>(null);
  const [proposal, setProposal] = useState<AutoCodingPatchProposal | null>(null);
  const [drafts, setDrafts] = useState<AutoCodingPatchProposal[]>(() => loadPatchDrafts());
  const [rollbacks, setRollbacks] = useState<AutoCodingRollbackSnapshot[]>(() =>
    loadRollbackSnapshots(),
  );

  // Direct owner intervention chat inside deliberation
  const [targetDirectAgent, setTargetDirectAgent] = useState<StrictAgentChannel>('auto_coding');
  const [directChatInput, setDirectChatInput] = useState('');
  const [directChatBusy, setDirectChatBusy] = useState(false);
  const [pushingCommit, setPushingCommit] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [studioNotice, setStudioNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const syncLogs = () => setIncidents(getErrorLogs());
    window.addEventListener(ERROR_LOGS_UPDATED_EVENT, syncLogs);
    return () => window.removeEventListener(ERROR_LOGS_UPDATED_EVENT, syncLogs);
  }, []);

  const openIncidents = useMemo(
    () => incidents.filter((item) => !item.resolved).slice(0, 12),
    [incidents],
  );

  const filteredTree = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    const list = q
      ? treeEntries.filter((e) => e.path.toLowerCase().includes(q))
      : treeEntries;
    return list.slice(0, 60);
  }, [treeEntries, treeFilter]);

  const handleTogglePatchMode = (nextMode: AutoCodingPatchMode) => {
    setPatchMode(saveAutoPatchMode(nextMode));
    setStudioNotice({
      type: 'ok',
      text:
        nextMode === 'autonomous'
          ? isAr
            ? 'تم تفعيل الوضع التلقائي الكامل: الرفع إلى GitHub تلقائياً عند الإجماع واجتياز الفحص الأمني.'
            : 'Autonomous mode enabled: verified consensus patches auto-commit to GitHub.'
          : isAr
            ? 'تم تفعيل وضع الموافقة السريعة: تُحفظ التعديلات كمسودة بانتظار اعتمادك.'
            : 'Quick Approval mode enabled: patches save as drafts awaiting your click.',
    });
  };

  const handleLoadRepoTree = async () => {
    setLoadingTree(true);
    setStudioNotice(null);
    try {
      const entries = await fetchRepoFileTree(githubCfg, githubToken);
      setTreeEntries(entries);
      setStudioNotice({
        type: 'ok',
        text: isAr
          ? `تم جلب شجرة المستودع (${entries.length} ملف قابل للفحص).`
          : `Loaded ${entries.length} repository files.`,
      });
    } catch (err) {
      setStudioNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'GitHub tree load failed.',
      });
    } finally {
      setLoadingTree(false);
    }
  };

  const handleInspectFile = async (pathToLoad: string) => {
    const cleanPath = pathToLoad.trim();
    if (!cleanPath) return;
    setSelectedFilePath(cleanPath);
    setLoadingFile(true);
    setStudioNotice(null);
    try {
      const file = await fetchRepoFileContent(githubCfg, githubToken, cleanPath);
      setFileContent(file.content);
      setStudioNotice({
        type: 'ok',
        text: isAr ? `تمت قراءة الملف ${file.path} من GitHub.` : `Loaded ${file.path} from GitHub.`,
      });
    } catch (err) {
      setStudioNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'File read failed.',
      });
    } finally {
      setLoadingFile(false);
    }
  };

  const runSelfHealingPipeline = async (opts?: {
    overrideTopic?: string;
    overrideMode?: 'problem' | 'idea';
    overrideFile?: string;
    errorId?: string;
  }) => {
    const activeTopic = (opts?.overrideTopic ?? topicInput).trim();
    const activeMode = opts?.overrideMode ?? requestMode;
    const activeFile = (opts?.overrideFile ?? selectedFilePath).trim() || 'src/App.tsx';

    if (!activeTopic) {
      setStudioNotice({
        type: 'err',
        text: isAr ? 'أدخل وصف المشكلة أو الميزة المطلوبة أولاً.' : 'Enter an issue or feature idea first.',
      });
      return;
    }

    setRunningPipeline(true);
    setStudioNotice(null);
    if (opts?.errorId) setActiveErrorId(opts.errorId);

    try {
      // Load real file content from GitHub if token is present and content not yet loaded
      let effectiveOriginal = fileContent;
      if (githubToken.trim() && (!effectiveOriginal || selectedFilePath !== activeFile)) {
        try {
          const fetched = await fetchRepoFileContent(githubCfg, githubToken, activeFile);
          effectiveOriginal = fetched.content;
          setSelectedFilePath(fetched.path);
          setFileContent(fetched.content);
        } catch {
          // continue even if remote file unavailable locally
        }
      }

      const meeting = await runAiAgentMeetingRoom({
        topic: activeTopic,
        mode: activeMode,
        codeContext: effectiveOriginal.slice(0, 3500) || undefined,
        participants: ALL_AGENTS,
        affectedFilePath: activeFile,
      });
      setDeliberation(meeting);

      if (effectiveOriginal.trim()) {
        const nextProposal = await generateAutoCodingPatch({
          filePath: activeFile,
          originalContent: effectiveOriginal,
          issueOrIdea: activeTopic,
          extraGuidance: meeting.bottomLine.summary,
        });
        setProposal(nextProposal);

        if (
          patchMode === 'autonomous' &&
          meeting.bottomLine.consensusApproved &&
          nextProposal.safetyCheck.passed &&
          githubToken.trim()
        ) {
          const commitRes = await commitAutoCodingPatch({
            settings: githubCfg,
            token: githubToken,
            proposal: nextProposal,
          });
          setRollbacks(loadRollbackSnapshots());
          if (commitRes.ok) {
            if (opts?.errorId || activeErrorId) {
              setIncidents(markErrorResolved(opts?.errorId || activeErrorId!));
            }
            const okMsg = isAr
              ? `تم تطبيق الإصلاح ورفعه تلقائياً إلى GitHub (${nextProposal.filePath} · #${(commitRes.commitSha || '').slice(0, 7)}).`
              : `Auto-committed fix for ${nextProposal.filePath} (#${(commitRes.commitSha || '').slice(0, 7)}).`;
            setStudioNotice({ type: 'ok', text: okMsg });
            onNotice?.({ type: 'ok', text: okMsg });
          } else {
            savePatchDraft(nextProposal);
            setDrafts(loadPatchDrafts());
            setStudioNotice({
              type: 'err',
              text: commitRes.error || 'Auto-commit failed; saved as draft.',
            });
          }
        } else {
          setDrafts(savePatchDraft(nextProposal));
        }
      }
    } catch (err) {
      setStudioNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Self-healing cycle failed.',
      });
    } finally {
      setRunningPipeline(false);
    }
  };

  const handlePublishProposal = async (targetProposal: AutoCodingPatchProposal) => {
    if (!githubToken.trim()) {
      setStudioNotice({
        type: 'err',
        text: isAr
          ? 'يلزم ضبط GitHub PAT في تبويب GitHub أولاً للرفع التلقائي.'
          : 'Configure GitHub PAT in GitHub Sync tab first.',
      });
      return;
    }

    setPushingCommit(true);
    setStudioNotice(null);
    try {
      const res = await commitAutoCodingPatch({
        settings: githubCfg,
        token: githubToken,
        proposal: targetProposal,
      });
      setDrafts(loadPatchDrafts());
      setRollbacks(loadRollbackSnapshots());
      if (res.ok) {
        if (activeErrorId) setIncidents(markErrorResolved(activeErrorId));
        const okMsg = isAr
          ? `تم اعتماد ورفع التعديل إلى GitHub (#${(res.commitSha || '').slice(0, 7)}) مع حفظ نسخة للتراجع.`
          : `Published patch to GitHub (#${(res.commitSha || '').slice(0, 7)}) with rollback backup.`;
        setStudioNotice({ type: 'ok', text: okMsg });
        onNotice?.({ type: 'ok', text: okMsg });
      } else {
        setStudioNotice({ type: 'err', text: res.error || 'GitHub publish failed.' });
      }
    } finally {
      setPushingCommit(false);
    }
  };

  const handleOneClickRollback = async (snapshotId?: string) => {
    if (!githubToken.trim()) {
      setStudioNotice({
        type: 'err',
        text: isAr ? 'توكن GitHub مطلوب لتنفيذ التراجع الفوري.' : 'GitHub token required for rollback.',
      });
      return;
    }
    setRollingBack(true);
    setStudioNotice(null);
    try {
      const res = await rollbackLastAutoCodingPatch({
        settings: githubCfg,
        token: githubToken,
        snapshotId,
      });
      setRollbacks(loadRollbackSnapshots());
      if (res.ok) {
        const msg = isAr
          ? `تم التراجع الفوري واستعادة النسخة السليمة من ${res.restoredFilePath}.`
          : `Rolled back ${res.restoredFilePath} cleanly.`;
        setStudioNotice({ type: 'ok', text: msg });
        onNotice?.({ type: 'ok', text: msg });
      } else {
        setStudioNotice({ type: 'err', text: res.error || 'Rollback failed.' });
      }
    } finally {
      setRollingBack(false);
    }
  };

  const handleDirectAgentMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = directChatInput.trim();
    if (!msg || directChatBusy) return;
    setDirectChatBusy(true);
    setDirectChatInput('');
    try {
      const entry = await sendDirectRoomMessage({
        agent: targetDirectAgent,
        message: msg,
        lang,
        platformSummary,
      });
      const roleDef = CHANNEL_ROLE_DEFINITIONS[targetDirectAgent];
      setDeliberation((prev) =>
        prev
          ? {
              ...prev,
              transcript: [
                ...prev.transcript,
                {
                  id: `owner_${Date.now().toString(36)}`,
                  agent: 'owner',
                  roleTitle: isAr ? 'مالك المنصة' : 'Owner',
                  content: msg,
                  timestamp: new Date().toISOString(),
                },
                {
                  id: entry.id,
                  agent: targetDirectAgent,
                  roleTitle: isAr ? roleDef.titleAr : roleDef.titleEn,
                  content: entry.content,
                  timestamp: new Date().toISOString(),
                },
              ],
            }
          : prev,
      );
    } catch (err) {
      setStudioNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Agent reply failed.',
      });
    } finally {
      setDirectChatBusy(false);
    }
  };

  const diffPreviewLines = useMemo(() => {
    if (!proposal) return [];
    const changed = proposal.diffLines.filter((l) => l.type !== 'context');
    if (changed.length === 0) return proposal.diffLines.slice(0, 40);
    return proposal.diffLines
      .filter((l, idx, arr) => {
        if (l.type !== 'context') return true;
        return arr[idx - 1]?.type !== 'context' || arr[idx + 1]?.type !== 'context';
      })
      .slice(0, 90);
  }, [proposal]);

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5 text-slate-100">
      {/* Header + Auto/Approval Mode Switch + Rollback */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-violet-400 shrink-0" />
              <span>
                {isAr
                  ? 'لوحة البرمجة والصيانة الذاتية الحية'
                  : 'Live Auto-Coding & Self-Healing Studio'}
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'فحص مباشر لملفات GitHub، تشاور الوكلاء الخمسة مع بطاقة الزبدة، مقارنة Diff قبل/بعد، والتزام أو تراجع آمن بنقرة واحدة مع عزل تام للعبة أرما.'
                : 'Inspect live GitHub code, deliberate across 5 agents with bottom-line summary, review Before/After diff, commit or rollback with arma_reforger locked.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => handleTogglePatchMode('approval')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  patchMode === 'approval'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {isAr ? 'موافقة سريعة (مسودة)' : 'Quick Approval'}
              </button>
              <button
                type="button"
                onClick={() => handleTogglePatchMode('autonomous')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  patchMode === 'autonomous'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {isAr ? 'تلقائي 100% إلى GitHub' : '100% Autonomous'}
              </button>
            </div>

            {onOpen3DRooms && (
              <button
                type="button"
                onClick={onOpen3DRooms}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
              >
                {isAr ? 'الغرف الـ 5 (3D)' : '5 Rooms 3D'}
              </button>
            )}

            <button
              type="button"
              disabled={rollingBack || rollbacks.length === 0}
              onClick={() => void handleOneClickRollback()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
            >
              {rollingBack ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>
                {isAr
                  ? `تراجع فوري (${rollbacks.length})`
                  : `One-Click Rollback (${rollbacks.length})`}
              </span>
            </button>
          </div>
        </div>

        {studioNotice && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              studioNotice.type === 'ok'
                ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
                : 'border-rose-700/60 bg-rose-950/40 text-rose-300'
            }`}
          >
            {studioNotice.text}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        {/* Left/First Column: GitHub Tree Inspector & Captured Runtime Errors */}
        <div className="lg:col-span-5 space-y-4">
          {/* Captured Runtime & API Incidents */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr
                    ? `بلاغات كاشف الأخطاء التلقائي (${openIncidents.length})`
                    : `Auto-Captured Incidents (${openIncidents.length})`}
                </span>
              </h4>
            </div>

            {openIncidents.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'لا توجد أعطال مفتوحة حالياً — كاشف الأخطاء يراقب المتصفح والمصادر بالخلفية.'
                  : 'No open incidents — global interceptor is actively monitoring.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {openIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-amber-300 truncate">{inc.source}</span>
                      <button
                        type="button"
                        disabled={runningPipeline}
                        onClick={() => {
                          const targetFile = inc.fileName?.startsWith('src/')
                            ? inc.fileName
                            : selectedFilePath;
                          setRequestMode('problem');
                          setTopicInput(`${inc.source}: ${inc.message}`);
                          void runSelfHealingPipeline({
                            overrideTopic: `${inc.source}: ${inc.message}`,
                            overrideMode: 'problem',
                            overrideFile: targetFile,
                            errorId: inc.id,
                          });
                        }}
                        className="rounded-md bg-violet-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-violet-400 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {isAr ? 'تشخيص وإصلاح' : 'Diagnose & Fix'}
                      </button>
                    </div>
                    <p className="text-slate-300 break-words line-clamp-2">{inc.message}</p>
                    {inc.fileName && (
                      <div className="font-mono text-[10px] text-slate-500 tabular-nums" dir="ltr">
                        {inc.fileName}
                        {inc.lineNumber ? `:${inc.lineNumber}` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* GitHub Code Inspector */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'فحص ملفات المستودع (GitHub API)' : 'GitHub Code Inspector'}</span>
              </h4>
              <button
                type="button"
                disabled={loadingTree}
                onClick={() => void handleLoadRepoTree()}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {loadingTree
                  ? isAr
                    ? 'جاري الجلب...'
                    : 'Loading...'
                  : isAr
                    ? 'جلب ملفات المشروع'
                    : 'Load Repo Files'}
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={selectedFilePath}
                onChange={(e) => setSelectedFilePath(e.target.value)}
                placeholder="src/App.tsx"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                disabled={loadingFile}
                onClick={() => void handleInspectFile(selectedFilePath)}
                className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {loadingFile ? '...' : isAr ? 'قراءة الملف' : 'Read File'}
              </button>
            </div>

            {treeEntries.length > 0 && (
              <div className="space-y-2">
                <input
                  type="text"
                  dir="ltr"
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder={isAr ? 'بحث في ملفات المشروع...' : 'Filter repo files...'}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-slate-200"
                />
                <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 divide-y divide-slate-800/70">
                  {filteredTree.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => void handleInspectFile(entry.path)}
                      className={`w-full px-2.5 py-1.5 text-left font-mono text-[11px] flex items-center justify-between gap-2 hover:bg-slate-900 cursor-pointer ${
                        selectedFilePath === entry.path ? 'text-sky-300 bg-slate-900/80' : 'text-slate-300'
                      }`}
                    >
                      <span className="truncate">{entry.path}</span>
                      <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                        {entry.size ? `${Math.round(entry.size / 1024)} KB` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={7}
              dir="ltr"
              value={fileContent}
              onChange={(e) => setFileContent(e.target.value)}
              placeholder={
                isAr
                  ? '// اضغط "قراءة الملف" لجلب الكود من GitHub أو الصق الكود للفحص وتوليد Patch...'
                  : '// Click Read File from GitHub or paste source code to analyze and patch...'
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-400"
            />
          </section>
        </div>

        {/* Right/Second Column: Live Multi-Agent Deliberation, Direct Chat, "الزبدة" & Patch Diff */}
        <div className="lg:col-span-7 space-y-4">
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'غرفة النقاش وتوليد الإصلاح الذاتي' : 'Agent Deliberation & Patch Generator'}</span>
              </h4>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setRequestMode('problem')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    requestMode === 'problem'
                      ? 'bg-rose-500 text-slate-950'
                      : 'border border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  {isAr ? 'إصلاح عطل' : 'Fix Bug'}
                </button>
                <button
                  type="button"
                  onClick={() => setRequestMode('idea')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    requestMode === 'idea'
                      ? 'bg-sky-400 text-slate-950'
                      : 'border border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  {isAr ? 'تطوير ميزة' : 'New Feature'}
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder={
                  isAr
                    ? 'اكتب المشكلة البرمجية أو الميزة ليبدأ الوكلاء الخمسة بالنقاش وكتابة التعديل...'
                    : 'Describe bug or feature for the 5 agents to analyze & patch...'
                }
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-400"
              />
              <button
                type="button"
                disabled={runningPipeline}
                onClick={() => void runSelfHealingPipeline()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-violet-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {runningPipeline ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Code2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {runningPipeline
                    ? isAr
                      ? 'تشاور وفحص الكود...'
                      : 'Analyzing...'
                    : isAr
                      ? 'تشغيل الوكلاء وتوليد Patch'
                      : 'Run Agents & Patch'}
                </span>
              </button>
            </div>
          </section>

          {/* Bottom-Line Card ("الزبدة") + Sequential Transcript + Owner Direct Intervention */}
          {deliberation && (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
              <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/25 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-emerald-300">
                    {isAr ? 'بطاقة الزبدة النهائية' : 'Executive Bottom Line'}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {deliberation.keyUsedLabel}
                  </span>
                </div>
                <p className="text-xs font-semibold text-white leading-relaxed">
                  {deliberation.bottomLine.summary}
                </p>
                <p className="text-[11px] text-slate-300">
                  <strong className="text-amber-300">{isAr ? 'السبب / الأساس: ' : 'Root cause: '}</strong>
                  {deliberation.bottomLine.rootCauseOrOpportunity}
                </p>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {deliberation.transcript.map((turn) => (
                  <div
                    key={turn.id}
                    className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-amber-300">{turn.roleTitle}</span>
                      <span className="font-mono text-slate-500" dir="ltr">
                        {turn.agent}
                      </span>
                    </div>
                    <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {turn.content}
                    </p>
                  </div>
                ))}
              </div>

              <form onSubmit={(e) => void handleDirectAgentMessage(e)} className="flex flex-wrap gap-2">
                <select
                  value={targetDirectAgent}
                  onChange={(e) => setTargetDirectAgent(e.target.value as StrictAgentChannel)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  {ALL_AGENTS.map((ag) => (
                    <option key={ag} value={ag}>
                      {isAr ? CHANNEL_ROLE_DEFINITIONS[ag].titleAr : CHANNEL_ROLE_DEFINITIONS[ag].titleEn}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={directChatInput}
                  onChange={(e) => setDirectChatInput(e.target.value)}
                  placeholder={
                    isAr ? 'وجّه الوكيل المختار مباشرة داخل الحوار...' : 'Send direct instruction to agent...'
                  }
                  className="flex-1 min-w-[180px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={directChatBusy || !directChatInput.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{directChatBusy ? '...' : isAr ? 'إرسال' : 'Send'}</span>
                </button>
              </form>
            </section>
          )}

          {/* Before / After Diff + Safety Checks + Commit Action */}
          {proposal && (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    <span dir="ltr">{proposal.filePath}</span>
                  </h4>
                  <p className="text-[11px] text-slate-300">{proposal.explanation}</p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      proposal.safetyCheck.passed ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {proposal.safetyCheck.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {proposal.safetyCheck.passed
                        ? isAr
                          ? 'اجتاز فحص الأمان والعزل'
                          : 'Safety & Isolation Passed'
                        : proposal.safetyCheck.reasons[0]}
                    </span>
                  </span>

                  <button
                    type="button"
                    disabled={pushingCommit || !proposal.safetyCheck.passed}
                    onClick={() => void handlePublishProposal(proposal)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {pushingCommit ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <GitCommit className="w-3.5 h-3.5" />
                    )}
                    <span>{isAr ? 'اعتماد ورفع إلى GitHub' : 'Commit & Push'}</span>
                  </button>
                </div>
              </div>

              <div
                dir="ltr"
                className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-slate-950 font-mono text-[11px] leading-5"
              >
                {diffPreviewLines.map((line, i) => (
                  <div
                    key={i}
                    className={`px-2.5 py-0.5 flex gap-2 ${
                      line.type === 'add'
                        ? 'bg-emerald-950/50 text-emerald-200'
                        : line.type === 'remove'
                          ? 'bg-rose-950/50 text-rose-200'
                          : 'text-slate-400'
                    }`}
                  >
                    <span className="w-8 text-right opacity-60 tabular-nums shrink-0">
                      {line.lineNumberOld ?? ''}
                    </span>
                    <span className="w-8 text-right opacity-60 tabular-nums shrink-0">
                      {line.lineNumberNew ?? ''}
                    </span>
                    <span className="w-3 shrink-0 font-bold">
                      {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                    </span>
                    <span className="whitespace-pre-wrap break-all">{line.text}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pending Drafts Queue */}
          {drafts.length > 0 && (
            <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <h4 className="text-xs font-bold text-amber-300 tabular-nums">
                {isAr
                  ? `مسودات التعديلات الجاهزة للاعتماد (${drafts.length})`
                  : `Pending Approval Drafts (${drafts.length})`}
              </h4>
              <div className="space-y-2">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-sky-300 truncate" dir="ltr">
                        {d.filePath}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{d.explanation}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setProposal(d)}
                        className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                      >
                        {isAr ? 'عرض Diff' : 'Inspect Diff'}
                      </button>
                      <button
                        type="button"
                        disabled={pushingCommit || !d.safetyCheck.passed}
                        onClick={() => void handlePublishProposal(d)}
                        className="rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer disabled:opacity-45"
                      >
                        {isAr ? 'نشر المسودة' : 'Publish Draft'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
