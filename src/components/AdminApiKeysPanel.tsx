import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import type {
  AdsConfig,
  AdSlotItem,
  GameDefinition,
  GameNewsItem,
  PlatformLocale,
} from '../types';
import { isOwnerAdminEmail } from '../config/backendConfig';
import {
  AI_SECTION_LOGS_EVENT,
  AI_SECTIONS_EVENT,
  AiSectionAccentTone,
  AiSectionLogEntry,
  AiSectionRecord,
  clearSectionLogs,
  createCustomAiSection,
  deleteCustomAiSection,
  getAllAiSections,
  loadSectionLogs,
  sendSectionChatCommand,
  syncAiSectionsFromFirestore,
  syncSectionLogsFromFirestore,
  updateCustomAiSection,
} from '../services/aiSectionWorkspaceService';
import {
  autoImportCompleteGame,
  executeAutonomousAdminCommand,
} from '../services/autonomousSiteController';
import {
  clearResolvedSupervisorIssues,
  loadSupervisorIssues,
  SUPERVISOR_ISSUES_EVENT,
  supervisorInspectAndDispatch,
  SupervisorIssueReport,
  triggerTargetChannelFix,
  updateSupervisorIssueStatus,
} from '../services/supervisorAgent';
import {
  CHANNEL_ROLE_DEFINITIONS,
  getChannelSummaryStats,
  getIsolatedKeys,
  isCoreAgentChannel,
  ISOLATED_KEYS_EVENT,
  IsolatedApiKey,
  loadChannelHubSettings,
  loadEncryptedVaultEnvelopeFromFirestore,
  loadRememberedVaultPassphrase,
  maskApiKey,
  saveChannelHubSettings,
  saveEncryptedVaultToFirestore,
  saveIsolatedKeys,
  saveRememberedVaultPassphrase,
  StrictAgentChannel,
  unlockAndMergeCloudVault,
} from '../services/strictIsolatedAgentHub';
import {
  loadLocalNewsItems,
  loadOwnerGitHubSyncStatus,
} from '../services/staticDataService';
import { AiMeetingRoomPanel } from './AiMeetingRoomPanel';

interface AdminApiKeysPanelProps {
  lang: PlatformLocale;
  user: User | null;
  games: GameDefinition[];
  catalogOrder: string[];
  adSlots: AdSlotItem[];
  adsConfig: AdsConfig;
  newsItems: GameNewsItem[];
  initialFocusChannel?: StrictAgentChannel | null;
  hideEmbeddedMeetingRoom?: boolean;
  onNewsItemsChange?: (next: GameNewsItem[]) => void;
  onCatalogMutated?: () => void;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

const ACCENT_BORDER_CLASSES: Record<AiSectionAccentTone, string> = {
  amber: 'border-amber-500/40',
  sky: 'border-sky-500/40',
  emerald: 'border-emerald-500/40',
  violet: 'border-violet-500/40',
  rose: 'border-rose-500/40',
  teal: 'border-teal-500/40',
};

const ACCENT_TITLE_COLORS: Record<AiSectionAccentTone, string> = {
  amber: 'text-amber-300',
  sky: 'text-sky-300',
  emerald: 'text-emerald-300',
  violet: 'text-violet-300',
  rose: 'text-rose-300',
  teal: 'text-teal-300',
};

const ACCENT_TONE_OPTIONS: Array<{ tone: AiSectionAccentTone; labelAr: string; labelEn: string }> = [
  { tone: 'teal', labelAr: 'فيروزي', labelEn: 'Teal' },
  { tone: 'amber', labelAr: 'ذهبي', labelEn: 'Amber' },
  { tone: 'sky', labelAr: 'أزرق', labelEn: 'Sky' },
  { tone: 'emerald', labelAr: 'أخضر', labelEn: 'Emerald' },
  { tone: 'violet', labelAr: 'بنفسجي', labelEn: 'Violet' },
  { tone: 'rose', labelAr: 'أحمر', labelEn: 'Rose' },
];

export const AdminApiKeysPanel: React.FC<AdminApiKeysPanelProps> = ({
  lang,
  user,
  games,
  catalogOrder,
  adSlots,
  adsConfig,
  newsItems,
  initialFocusChannel = null,
  hideEmbeddedMeetingRoom = false,
  onNewsItemsChange,
  onCatalogMutated,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const isOwner = Boolean(user && isOwnerAdminEmail(user.email));
  const [highlightedChannel, setHighlightedChannel] = useState<StrictAgentChannel | null>(null);

  // Core + Custom AI Sections State
  const [sections, setSections] = useState<AiSectionRecord[]>(() => getAllAiSections(lang));
  const [logsVersion, setLogsVersion] = useState(0);

  // Add New Custom AI Section State
  const [showCreateSection, setShowCreateSection] = useState(false);
  const [newSecTitle, setNewSecTitle] = useState('');
  const [newSecJob, setNewSecJob] = useState('');
  const [newSecAccent, setNewSecAccent] = useState<AiSectionAccentTone>('teal');
  const [newSecCanExecute, setNewSecCanExecute] = useState(true);
  const [newSecAccountName, setNewSecAccountName] = useState('');
  const [newSecInitialKey, setNewSecInitialKey] = useState('');
  const [newSecShowKey, setNewSecShowKey] = useState(false);
  const [creatingSection, setCreatingSection] = useState(false);

  // Edit / Delete Custom Section State
  const [editingSectionId, setEditingSectionId] = useState<StrictAgentChannel | null>(null);
  const [editSecTitle, setEditSecTitle] = useState('');
  const [editSecJob, setEditSecJob] = useState('');
  const [editSecCanExecute, setEditSecCanExecute] = useState(true);
  const [savingEditSection, setSavingEditSection] = useState(false);
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<StrictAgentChannel | null>(
    null,
  );

  // Per-Section Conversation & Work Log Drawer State
  const [expandedChats, setExpandedChats] = useState<Record<string, boolean>>({});
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({});
  const [chatBusyMap, setChatBusyMap] = useState<Record<string, boolean>>({});

  // Keys & Channel Hub State
  const [keys, setKeys] = useState<IsolatedApiKey[]>(() => getIsolatedKeys());
  const [hubSettings, setHubSettings] = useState(() => loadChannelHubSettings());
  const [inputsByChannel, setInputsByChannel] = useState<
    Record<string, { accountName: string; apiKey: string; showKey: boolean }>
  >({});

  // Encrypted Cloud Vault State
  const [vaultPassphrase, setVaultPassphrase] = useState(() => loadRememberedVaultPassphrase());
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [cloudVaultBusy, setCloudVaultBusy] = useState(false);
  const [cloudVaultExists, setCloudVaultExists] = useState<boolean | null>(null);
  const [cloudKeysCount, setCloudKeysCount] = useState<number>(0);

  // Autonomous Site Controller State
  const [importGameTitle, setImportGameTitle] = useState('');
  const [importingGame, setImportingGame] = useState(false);
  const [adminCommand, setAdminCommand] = useState('');
  const [runningCommand, setRunningCommand] = useState(false);

  // Supervisor Issue Table State
  const [issues, setIssues] = useState<SupervisorIssueReport[]>(() => loadSupervisorIssues());
  const [issueStatusFilter, setIssueStatusFilter] = useState<
    'all' | SupervisorIssueReport['status']
  >('all');
  const [issueSearch, setIssueSearch] = useState('');
  const [issueBusyId, setIssueBusyId] = useState<string | null>(null);
  const [runningTestInspect, setRunningTestInspect] = useState(false);

  // AI Meeting Room Escalation Bridge State
  const [pendingMeetingEscalation, setPendingMeetingEscalation] = useState<{
    issue: SupervisorIssueReport;
    seq: number;
  } | null>(null);
  const [meetingEscalating, setMeetingEscalating] = useState(false);

  // Local section feedback banner
  const [localMsg, setLocalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const emitFeedback = (type: 'ok' | 'err', text: string) => {
    setLocalMsg({ type, text });
    onNotice?.({ type, text });
  };

  // Sync sections & encrypted Firestore vault when Owner signs in
  useEffect(() => {
    setSections(getAllAiSections(lang));
    if (!isOwner || !user) {
      setCloudVaultExists(null);
      return;
    }
    let cancelled = false;

    void syncAiSectionsFromFirestore(user)
      .then((synced) => {
        if (!cancelled) setSections(getAllAiSections(lang).length >= synced.length ? getAllAiSections(lang) : synced);
      })
      .catch(() => {
        // Keep local sections available offline
      });

    void loadEncryptedVaultEnvelopeFromFirestore(user)
      .then(async (env) => {
        if (cancelled) return;
        if (!env) {
          setCloudVaultExists(false);
          setCloudKeysCount(0);
          return;
        }
        setCloudVaultExists(true);
        setCloudKeysCount(env.keysCount || 0);
        const remembered = loadRememberedVaultPassphrase();
        if (remembered.trim().length >= 4) {
          try {
            const res = await unlockAndMergeCloudVault(remembered, user);
            if (!cancelled && res.found) {
              setKeys(res.keys);
            }
          } catch {
            // Keep manual unlock button available if passphrase changed
          }
        }
      })
      .catch(() => {
        if (!cancelled) setCloudVaultExists(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOwner, user?.uid, lang]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeysUpdate = () => setKeys(getIsolatedKeys());
    const onIssuesUpdate = () => setIssues(loadSupervisorIssues());
    const onSectionsUpdate = () => setSections(getAllAiSections(lang));
    const onLogsUpdate = () => setLogsVersion((v) => v + 1);
    window.addEventListener(ISOLATED_KEYS_EVENT, onKeysUpdate);
    window.addEventListener(SUPERVISOR_ISSUES_EVENT, onIssuesUpdate);
    window.addEventListener(AI_SECTIONS_EVENT, onSectionsUpdate);
    window.addEventListener(AI_SECTION_LOGS_EVENT, onLogsUpdate);
    return () => {
      window.removeEventListener(ISOLATED_KEYS_EVENT, onKeysUpdate);
      window.removeEventListener(SUPERVISOR_ISSUES_EVENT, onIssuesUpdate);
      window.removeEventListener(AI_SECTIONS_EVENT, onSectionsUpdate);
      window.removeEventListener(AI_SECTION_LOGS_EVENT, onLogsUpdate);
    };
  }, [lang]);

  useEffect(() => {
    if (!initialFocusChannel) return;
    setHighlightedChannel(initialFocusChannel);
    const scrollTimer = setTimeout(() => {
      const el = document.querySelector(`[data-testid="ai-section-card-${initialFocusChannel}"]`);
      if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
        (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    const clearTimer = setTimeout(() => {
      setHighlightedChannel((prev) => (prev === initialFocusChannel ? null : prev));
    }, 3200);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [initialFocusChannel]);

  const channelStats = useMemo(
    () => getChannelSummaryStats(sections.map((s) => s.sectionId)),
    [keys, sections],
  );

  const logsBySection = useMemo(() => {
    const map: Record<string, AiSectionLogEntry[]> = {};
    for (const s of sections) {
      map[s.sectionId] = loadSectionLogs(s.sectionId);
    }
    return map;
  }, [sections, logsVersion]);

  const sectionTitleLookup = useMemo(() => {
    const lookup: Record<string, { ar: string; en: string }> = {};
    for (const s of sections) {
      lookup[s.sectionId] = { ar: s.titleAr, en: s.titleEn };
    }
    return lookup;
  }, [sections]);

  const filteredIssues = useMemo(() => {
    const q = issueSearch.trim().toLowerCase();
    return issues.filter((issue) => {
      if (issueStatusFilter !== 'all' && issue.status !== issueStatusFilter) return false;
      if (!q) return true;
      return (
        issue.sourceChannelOrKey.toLowerCase().includes(q) ||
        issue.errorMessage.toLowerCase().includes(q) ||
        issue.dispatchInstruction.toLowerCase().includes(q)
      );
    });
  }, [issues, issueStatusFilter, issueSearch]);

  const syncKeysWithOptionalCloud = async (nextKeys: IsolatedApiKey[]) => {
    const saved = saveIsolatedKeys(nextKeys);
    setKeys(saved);
    if (isOwner && user && vaultPassphrase.trim().length >= 4) {
      try {
        saveRememberedVaultPassphrase(vaultPassphrase);
        const res = await saveEncryptedVaultToFirestore(saved, vaultPassphrase, user);
        setCloudVaultExists(true);
        setCloudKeysCount(res.keysCount);
      } catch {
        // Non-blocking background encryption sync
      }
    }
  };

  const getSectionInput = (channel: StrictAgentChannel) =>
    inputsByChannel[channel] || { accountName: '', apiKey: '', showKey: false };

  const updateSectionInput = (
    channel: StrictAgentChannel,
    patch: Partial<{ accountName: string; apiKey: string; showKey: boolean }>,
  ) => {
    setInputsByChannel((prev) => ({
      ...prev,
      [channel]: { ...getSectionInput(channel), ...patch },
    }));
  };

  const handleSaveForSection = async (e: React.FormEvent, section: AiSectionRecord) => {
    e.preventDefault();
    const currentInput = getSectionInput(section.sectionId);
    const trimmedKey = currentInput.apiKey.trim();
    const sectionTitle = isAr ? section.titleAr : section.titleEn;

    if (trimmedKey.length < 10) {
      emitFeedback(
        'err',
        isAr ? 'أدخل مفتاح API صالحاً لا يقل عن 10 أحرف.' : 'Enter a valid API key (min 10 chars).',
      );
      return;
    }

    const existingCount = keys.filter((k) => k.channel === section.sectionId).length;
    const nextItem: IsolatedApiKey = {
      id: `${section.sectionId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      accountName: currentInput.accountName.trim() || `${sectionTitle} #${existingCount + 1}`,
      apiKey: trimmedKey,
      channel: section.sectionId,
      active: true,
      requestsCount: 0,
    };

    const updated = [...keys, nextItem];
    updateSectionInput(section.sectionId, { accountName: '', apiKey: '', showKey: false });
    await syncKeysWithOptionalCloud(updated);
    emitFeedback(
      'ok',
      isAr
        ? `تم حفظ مفتاح "${nextItem.accountName}" داخل (${sectionTitle}).`
        : `Saved "${nextItem.accountName}" inside (${sectionTitle}).`,
    );
  };

  const handleCreateCustomSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSection(true);
    setLocalMsg(null);
    try {
      const res = await createCustomAiSection({
        titleAr: newSecTitle,
        jobDescription: newSecJob,
        accentTone: newSecAccent,
        canExecuteSiteTasks: newSecCanExecute,
        initialAccountName: newSecAccountName,
        initialApiKey: newSecInitialKey,
        user,
      });
      setSections(getAllAiSections(lang));
      setKeys(getIsolatedKeys());
      setLogsVersion((v) => v + 1);
      setExpandedChats((prev) => ({ ...prev, [res.section.sectionId]: true }));
      setNewSecTitle('');
      setNewSecJob('');
      setNewSecAccountName('');
      setNewSecInitialKey('');
      setNewSecShowKey(false);
      setShowCreateSection(false);
      if (res.initialKeySaved && isOwner && user && vaultPassphrase.trim().length >= 4) {
        void saveEncryptedVaultToFirestore(getIsolatedKeys(), vaultPassphrase, user).catch(() => {});
      }
      emitFeedback(
        'ok',
        isAr
          ? `تم إنشاء قسم "${res.section.titleAr}" مع سجل المحادثة والعمل الخاص به.`
          : `Created custom section "${res.section.titleEn}" with live chat & work log.`,
      );
    } catch (err) {
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'تعذر إنشاء القسم المخصص.',
      );
    } finally {
      setCreatingSection(false);
    }
  };

  const handleStartEditSection = (section: AiSectionRecord) => {
    setEditingSectionId(section.sectionId);
    setEditSecTitle(section.titleAr);
    setEditSecJob(section.jobDescription);
    setEditSecCanExecute(section.canExecuteSiteTasks);
  };

  const handleSaveEditSection = async (e: React.FormEvent, sectionId: StrictAgentChannel) => {
    e.preventDefault();
    if (editSecTitle.trim().length < 2 || editSecJob.trim().length < 3) {
      emitFeedback(
        'err',
        isAr ? 'أدخل اسماً ووصفاً واضحاً لمهمة القسم.' : 'Enter valid title and job description.',
      );
      return;
    }
    setSavingEditSection(true);
    try {
      await updateCustomAiSection(
        sectionId,
        {
          titleAr: editSecTitle,
          titleEn: editSecTitle,
          jobDescription: editSecJob,
          canExecuteSiteTasks: editSecCanExecute,
        },
        user,
      );
      setSections(getAllAiSections(lang));
      setEditingSectionId(null);
      emitFeedback('ok', isAr ? 'تم تحديث بيانات القسم ومهمته بنجاح.' : 'Section updated.');
    } catch (err) {
      emitFeedback('err', err instanceof Error ? err.message : 'Failed to update section.');
    } finally {
      setSavingEditSection(false);
    }
  };

  const handleDeleteCustomSection = async (sectionId: StrictAgentChannel) => {
    try {
      await deleteCustomAiSection(sectionId, { removeKeys: true, user });
      setConfirmDeleteSectionId(null);
      setSections(getAllAiSections(lang));
      setKeys(getIsolatedKeys());
      setLogsVersion((v) => v + 1);
      emitFeedback('ok', isAr ? 'تم حذف القسم المخصص وسجله.' : 'Custom section deleted.');
    } catch (err) {
      emitFeedback('err', err instanceof Error ? err.message : 'Failed to delete section.');
    }
  };

  const handleToggleChatDrawer = (sectionId: StrictAgentChannel) => {
    const willOpen = !expandedChats[sectionId];
    setExpandedChats((prev) => ({ ...prev, [sectionId]: willOpen }));
    if (willOpen && isOwner && user) {
      void syncSectionLogsFromFirestore(sectionId, user)
        .then(() => setLogsVersion((v) => v + 1))
        .catch(() => {});
    }
  };

  const handleSendSectionChat = async (e: React.FormEvent, section: AiSectionRecord) => {
    e.preventDefault();
    const draft = (chatDrafts[section.sectionId] || '').trim();
    if (draft.length < 2) return;

    setChatBusyMap((prev) => ({ ...prev, [section.sectionId]: true }));
    setExpandedChats((prev) => ({ ...prev, [section.sectionId]: true }));
    setChatDrafts((prev) => ({ ...prev, [section.sectionId]: '' }));
    setLocalMsg(null);

    try {
      const res = await sendSectionChatCommand({
        sectionId: section.sectionId,
        message: draft,
        games,
        catalogOrder,
        adSlots,
        adsConfig,
        newsItems,
        user,
        onProgress: () => {
          setSections(getAllAiSections(lang));
          setLogsVersion((v) => v + 1);
        },
        onCatalogMutated,
        onNewsItemsChange,
      });
      setSections(getAllAiSections(lang));
      setLogsVersion((v) => v + 1);
      setKeys(getIsolatedKeys());
      emitFeedback(
        'ok',
        isAr
          ? `${section.titleAr}: ${res.reply.slice(0, 110)}`
          : `${section.titleEn}: ${res.reply.slice(0, 110)}`,
      );
    } catch (err) {
      setSections(getAllAiSections(lang));
      setLogsVersion((v) => v + 1);
      setIssues(loadSupervisorIssues());
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'تعذر تنفيذ الطلب في هذا القسم.',
      );
    } finally {
      setChatBusyMap((prev) => ({ ...prev, [section.sectionId]: false }));
    }
  };

  const handleToggleKeyActive = async (id: string) => {
    const updated = keys.map((k) =>
      k.id === id
        ? { ...k, active: !k.active, lastError: undefined, cooldownUntilMs: undefined }
        : k,
    );
    await syncKeysWithOptionalCloud(updated);
  };

  const handleDeleteKey = async (id: string) => {
    const updated = keys.filter((k) => k.id !== id);
    await syncKeysWithOptionalCloud(updated);
  };

  const handleToggleHubSetting = (patch: Partial<typeof hubSettings>) => {
    const next = saveChannelHubSettings(patch);
    setHubSettings(next);
  };

  const handleSaveCloudVault = async () => {
    if (!isOwner || !user) {
      emitFeedback(
        'err',
        isAr ? 'سجّل الدخول بحساب المالك أولاً للمزامنة مع Firestore.' : 'Sign in as Owner first.',
      );
      return;
    }
    if (vaultPassphrase.trim().length < 4) {
      emitFeedback(
        'err',
        isAr
          ? 'أدخل عبارة مرور للتشفير لا تقل عن 4 أحرف.'
          : 'Enter a vault passphrase (at least 4 characters).',
      );
      return;
    }
    setCloudVaultBusy(true);
    try {
      saveRememberedVaultPassphrase(vaultPassphrase);
      const res = await saveEncryptedVaultToFirestore(keys, vaultPassphrase, user);
      setCloudVaultExists(true);
      setCloudKeysCount(res.keysCount);
      emitFeedback(
        'ok',
        isAr
          ? `تم تشفير ومزامنة ${res.keysCount} مفتاحاً بأمان داخل Firestore.`
          : `Encrypted and synced ${res.keysCount} keys to Firestore Owner Vault.`,
      );
    } catch (err) {
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Failed to sync encrypted vault.',
      );
    } finally {
      setCloudVaultBusy(false);
    }
  };

  const handleUnlockCloudVault = async () => {
    if (!isOwner || !user) {
      emitFeedback(
        'err',
        isAr ? 'سجّل الدخول بحساب المالك أولاً.' : 'Sign in as Owner first.',
      );
      return;
    }
    if (vaultPassphrase.trim().length < 4) {
      emitFeedback(
        'err',
        isAr ? 'أدخل عبارة المرور لفك تشفير مفاتيحك من السحابة.' : 'Enter passphrase to decrypt cloud keys.',
      );
      return;
    }
    setCloudVaultBusy(true);
    try {
      saveRememberedVaultPassphrase(vaultPassphrase);
      const res = await unlockAndMergeCloudVault(vaultPassphrase, user);
      if (!res.found) {
        emitFeedback(
          'err',
          isAr ? 'لا توجد خزنة مشفرة محفوظة في Firestore بعد.' : 'No cloud encrypted vault found yet.',
        );
      } else {
        setKeys(res.keys);
        setCloudVaultExists(true);
        setCloudKeysCount(res.keys.length);
        emitFeedback(
          'ok',
          isAr
            ? `تم فك التشفير واستيراد المفاتيح بنجاح (${res.keys.length} إجمالاً).`
            : `Unlocked and merged cloud keys (${res.keys.length} total).`,
        );
      }
    } catch {
      emitFeedback(
        'err',
        isAr
          ? 'تعذر فك التشفير — تأكد من مطابقة عبارة المرور.'
          : 'Decryption failed — check your vault passphrase.',
      );
    } finally {
      setCloudVaultBusy(false);
    }
  };

  const handleAutoImportGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importGameTitle.trim()) return;
    setImportingGame(true);
    setLocalMsg(null);
    try {
      const res = await autoImportCompleteGame({
        gameTitle: importGameTitle.trim(),
        currentGames: games,
        catalogOrder,
        adSlots,
        adsConfig,
        newsItems,
        user,
      });
      setImportGameTitle('');
      setKeys(getIsolatedKeys());
      onCatalogMutated?.();
      emitFeedback(
        'ok',
        isAr
          ? `تم استيراد "${res.game.nameAr}" (${res.markersAdded} نقطة سرية وكنز) عبر (${res.usedAccount})${res.syncedToGitHub ? ' + رفع فوري إلى GitHub' : ''}.`
          : `Imported "${res.game.name}" (${res.markersAdded} secrets/markers) via (${res.usedAccount})${res.syncedToGitHub ? ' + pushed to GitHub' : ''}.`,
      );
    } catch (err) {
      setIssues(loadSupervisorIssues());
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Auto-import failed.',
      );
    } finally {
      setImportingGame(false);
    }
  };

  const handleRunAdminCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminCommand.trim()) return;
    setRunningCommand(true);
    setLocalMsg(null);
    try {
      const res = await executeAutonomousAdminCommand({
        adminCommand: adminCommand.trim(),
        currentGames: games,
        catalogOrder,
        adSlots,
        adsConfig,
        newsItems,
        user,
      });
      setAdminCommand('');
      setKeys(getIsolatedKeys());
      if (res.addedNewsCount > 0) {
        onNewsItemsChange?.(loadLocalNewsItems());
      }
      onCatalogMutated?.();
      loadOwnerGitHubSyncStatus();
      emitFeedback(
        'ok',
        isAr
          ? `${res.summary} · منفذ عبر (${res.usedAccount})${res.syncedToGitHub ? ' · تم الرفع إلى GitHub' : ''}`
          : `${res.summary} · via (${res.usedAccount})${res.syncedToGitHub ? ' · pushed to GitHub' : ''}`,
      );
    } catch (err) {
      setIssues(loadSupervisorIssues());
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Command execution failed.',
      );
    } finally {
      setRunningCommand(false);
    }
  };

  const handleRetryIssue = async (issue: SupervisorIssueReport) => {
    setIssueBusyId(issue.id);
    try {
      const updated = await triggerTargetChannelFix(issue);
      setIssues(updated);
      setKeys(getIsolatedKeys());
    } finally {
      setIssueBusyId(null);
    }
  };

  const handleMarkIssueResolved = (id: string) => {
    setIssues(updateSupervisorIssueStatus(id, 'resolved'));
  };

  const handleRunDiagnosticCheck = async () => {
    setRunningTestInspect(true);
    try {
      await supervisorInspectAndDispatch({
        domain: 'key_failure',
        sourceChannelOrKey: 'فحص دوري للقنوات والمصادر',
        errorMessage: 'فحص سلامة جاهزية مفاتيح القنوات وتوافر مصادر الخرائط',
        contextDetails: `Active isolated keys: ${keys.filter((k) => k.active).length}`,
      });
      setIssues(loadSupervisorIssues());
      setKeys(getIsolatedKeys());
    } finally {
      setRunningTestInspect(false);
    }
  };

  const handleEscalateIssueToMeetingRoom = (issue: SupervisorIssueReport) => {
    setPendingMeetingEscalation({ issue, seq: Date.now() });
  };

  return (
    <div className="space-y-6 rounded-xl border border-slate-800 bg-slate-950 p-4 text-slate-100">
      {localMsg && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
            localMsg.type === 'ok'
              ? 'border-emerald-700/60 bg-emerald-950/35 text-emerald-200'
              : 'border-rose-700/60 bg-rose-950/35 text-rose-200'
          }`}
        >
          <span>{localMsg.text}</span>
          <button
            type="button"
            onClick={() => setLocalMsg(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            {isAr ? 'إخفاء' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* 1. Specialist AI Section Cards FIRST + Add New AI Section Builder */}
      <div className="space-y-4 border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-white">
                {isAr
                  ? 'أقسام الذكاء الاصطناعي ومفاتيح وسجل عمل كل قسم'
                  : 'AI Sections, Dedicated Keys & Live Work Logs'}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {isAr
                ? 'كل قسم له مفتاحه الخاص، وصف مهمته (شنو شغلته)، ومحادثة حية تراقب من خلالها شنو جاي يشتغل الآن.'
                : 'Each section defines its scope, maintains dedicated keys, and runs an interactive AI chat & work log.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={hubSettings.allowSupervisorHealthBackup}
                onChange={(e) =>
                  handleToggleHubSetting({ allowSupervisorHealthBackup: e.target.checked })
                }
                className="rounded accent-amber-400"
              />
              <span>
                {isAr
                  ? 'احتياط حارس الأداء للمشرف'
                  : 'Health Guard backup'}
              </span>
            </label>

            <button
              type="button"
              data-testid="toggle-create-ai-section-btn"
              onClick={() => setShowCreateSection((v) => !v)}
              className="min-h-[40px] px-4 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>
                {showCreateSection
                  ? isAr
                    ? 'إغلاق نموذج القسم الجديد'
                    : 'Close Creator'
                  : isAr
                  ? 'إضافة قسم ذكاء اصطناعي جديد'
                  : 'Add AI Section'}
              </span>
            </button>
          </div>
        </div>

        {/* Inline Creator Panel for Future Custom AI-Managed Sections */}
        {showCreateSection && (
          <form
            onSubmit={(e) => void handleCreateCustomSection(e)}
            data-testid="create-ai-section-form"
            className="rounded-xl border border-teal-500/40 bg-slate-900/75 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-teal-300">
                {isAr
                  ? 'إنشاء قسم ذكاء اصطناعي مخصص جديد'
                  : 'Create Custom AI-Managed Section'}
              </h4>
              <span className="text-[11px] text-slate-400">
                {isAr
                  ? 'يُحفظ محلياً وفي Firestore لحساب المالك مع عزل تام للمفاتيح'
                  : 'Synced to Owner Firestore with strict key isolation'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {isAr ? 'اسم القسم الجديد' : 'Section Name'}
                </label>
                <input
                  type="text"
                  required
                  value={newSecTitle}
                  onChange={(e) => setNewSecTitle(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: قسم فحص الروابط أو قسم المركبات النادرة'
                      : 'e.g. Link Checker or Rare Vehicles AI'
                  }
                  className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {isAr ? 'لون تمييز البطاقة' : 'Accent Color'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_TONE_OPTIONS.map((opt) => (
                    <button
                      key={opt.tone}
                      type="button"
                      onClick={() => setNewSecAccent(opt.tone)}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        newSecAccent === opt.tone
                          ? `${ACCENT_BORDER_CLASSES[opt.tone]} bg-slate-800 ${ACCENT_TITLE_COLORS[opt.tone]}`
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                      }`}
                    >
                      {isAr ? opt.labelAr : opt.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isAr
                  ? 'شنو شغلته؟ (اشرح للذكاء الاصطناعي وظيفته وحدوده بدقة)'
                  : 'Section Scope & Role (What should this AI do?)'}
              </label>
              <textarea
                required
                rows={2}
                value={newSecJob}
                onChange={(e) => setNewSecJob(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: شغلته البحث عن المركبات النادرة في GTA 6 وإضافتها للخريطة مع وصف عربي مختصر ورفع بلاغ للمشرف عند وجود نقص.'
                    : 'Describe exact responsibilities and boundaries for this AI department...'
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={newSecAccountName}
                onChange={(e) => setNewSecAccountName(e.target.value)}
                placeholder={isAr ? 'اسم حساب المفتاح (اختياري)' : 'Key label (optional)'}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <div className="relative sm:col-span-2">
                <input
                  type={newSecShowKey ? 'text' : 'password'}
                  dir="ltr"
                  value={newSecInitialKey}
                  onChange={(e) => setNewSecInitialKey(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مفتاح الذكاء الاصطناعي الأولي لهذا القسم (اختياري الآن)'
                      : 'Optional initial API key for this section'
                  }
                  className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 ps-3 pe-9 py-2 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() => setNewSecShowKey((v) => !v)}
                  aria-label={newSecShowKey ? 'Hide key' : 'Show key'}
                  className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-white cursor-pointer"
                >
                  {newSecShowKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newSecCanExecute}
                  onChange={(e) => setNewSecCanExecute(e.target.checked)}
                  className="rounded accent-teal-400"
                />
                <span>
                  {isAr
                    ? 'السماح لهذا القسم بتنفيذ مهام الموقع والمشرف تلقائياً (دردشة + تنفيذ)'
                    : 'Allow interactive site tasks & Supervisor dispatch'}
                </span>
              </label>

              <button
                type="submit"
                disabled={creatingSection}
                className="min-h-[40px] px-4 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {creatingSection
                    ? isAr
                      ? 'جارٍ الإنشاء...'
                      : 'Creating...'
                    : isAr
                    ? 'إنشاء القسم وتفعيله'
                    : 'Create AI Section'}
                </span>
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {sections.map((section) => {
            const ch = section.sectionId;
            const sectionKeys = keys.filter((k) => k.channel === ch);
            const stats = channelStats[ch] || { total: 0, active: 0, totalRequests: 0, errors: 0 };
            const formVal = getSectionInput(ch);
            const sectionLogs = logsBySection[ch] || [];
            const isChatOpen = Boolean(expandedChats[ch]);
            const isChatBusy = Boolean(chatBusyMap[ch]) || section.currentTaskStatus === 'working';
            const isEditing = editingSectionId === ch;
            const isConfirmDelete = confirmDeleteSectionId === ch;
            const isBuiltIn = isCoreAgentChannel(ch);

            return (
              <div
                key={ch}
                data-testid={`ai-section-card-${ch}`}
                className={`space-y-3 rounded-xl border bg-slate-900/50 p-4 transition-shadow ${
                  ACCENT_BORDER_CLASSES[section.accentTone] || 'border-slate-700'
                } ${ch === 'supervisor' || isChatOpen ? 'lg:col-span-2' : ''} ${
                  highlightedChannel === ch ? 'ring-2 ring-amber-400/70' : ''
                }`}
              >
                {/* Card Header + Edit/Delete Controls (for Custom Sections) */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4
                        className={`text-sm font-bold ${
                          ACCENT_TITLE_COLORS[section.accentTone] || 'text-white'
                        }`}
                      >
                        {isAr ? section.titleAr : section.titleEn}
                      </h4>
                      <span className="text-[11px] text-slate-400">
                        {isBuiltIn
                          ? isAr
                            ? '· قسم أساسي'
                            : '· Core'
                          : isAr
                          ? '· قسم مخصص بالذكاء الاصطناعي'
                          : '· Custom AI Section'}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      <strong className="text-white">{isAr ? 'شغلته: ' : 'Scope: '}</strong>
                      {section.jobDescription}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                      {isAr
                        ? `مفعّل: ${stats.active}/${stats.total} · طلبات: ${stats.totalRequests}`
                        : `Active: ${stats.active}/${stats.total} · Requests: ${stats.totalRequests}`}
                    </span>

                    {!isBuiltIn && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            isEditing ? setEditingSectionId(null) : handleStartEditSection(section)
                          }
                          aria-label={isAr ? 'تعديل القسم' : 'Edit section'}
                          className="min-h-[32px] px-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{isEditing ? (isAr ? 'إلغاء' : 'Cancel') : isAr ? 'تعديل' : 'Edit'}</span>
                        </button>

                        {isConfirmDelete ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteCustomSection(ch)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {isAr ? 'تأكيد الحذف' : 'Confirm Delete'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSectionId(ch)}
                            aria-label={isAr ? 'حذف القسم' : 'Delete section'}
                            className="min-h-[32px] px-2 rounded-lg border border-rose-900/60 text-rose-400 hover:bg-rose-950/50 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{isAr ? 'حذف' : 'Delete'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Edit Form for Custom Section */}
                {isEditing && !isBuiltIn && (
                  <form
                    onSubmit={(e) => void handleSaveEditSection(e, ch)}
                    className="rounded-lg border border-slate-700 bg-slate-950/90 p-3 space-y-2.5"
                  >
                    <input
                      type="text"
                      required
                      value={editSecTitle}
                      onChange={(e) => setEditSecTitle(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                      placeholder={isAr ? 'اسم القسم' : 'Section Name'}
                    />
                    <textarea
                      required
                      rows={2}
                      value={editSecJob}
                      onChange={(e) => setEditSecJob(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      placeholder={isAr ? 'شنو شغلته' : 'Role description'}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editSecCanExecute}
                          onChange={(e) => setEditSecCanExecute(e.target.checked)}
                          className="rounded accent-teal-400"
                        />
                        <span>
                          {isAr
                            ? 'السماح بتنفيذ مهام الموقع والمشرف تلقائياً'
                            : 'Allow site & Supervisor execution'}
                        </span>
                      </label>
                      <button
                        type="submit"
                        disabled={savingEditSection}
                        className="min-h-[36px] px-3.5 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-60"
                      >
                        {isAr ? 'حفظ التعديل' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Real Live Work Indicator Strip ("شنو جاي يشتغل") */}
                {(section.currentTaskLabel || isChatBusy) && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                      isChatBusy
                        ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                        : section.currentTaskStatus === 'error'
                        ? 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isChatBusy ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
                      ) : section.currentTaskStatus === 'error' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {isChatBusy
                          ? isAr
                            ? `شغال الآن: ${section.currentTaskLabel || 'جاري التنفيذ...'}`
                            : `Working: ${section.currentTaskLabel || 'Executing...'}`
                          : section.currentTaskLabel}
                      </span>
                    </div>
                    {section.lastRunAtMs > 0 && (
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                        {new Date(section.lastRunAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                )}

                {/* Dedicated Per-Section Key Input */}
                <form
                  onSubmit={(e) => void handleSaveForSection(e, section)}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    placeholder={isAr ? 'اسم الحساب (اختياري)' : 'Account name (optional)'}
                    value={formVal.accountName}
                    onChange={(e) => updateSectionInput(ch, { accountName: e.target.value })}
                    className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 sm:w-36"
                  />
                  <div className="relative flex-1">
                    <input
                      type={formVal.showKey ? 'text' : 'password'}
                      dir="ltr"
                      placeholder={
                        isAr ? 'الصق مفتاح الذكاء الاصطناعي لهذا القسم' : 'Paste API key for this section'
                      }
                      value={formVal.apiKey}
                      onChange={(e) => updateSectionInput(ch, { apiKey: e.target.value })}
                      className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 ps-3 pe-9 py-1.5 text-xs font-mono text-slate-100"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => updateSectionInput(ch, { showKey: !formVal.showKey })}
                      aria-label={formVal.showKey ? 'Hide API key' : 'Show API key'}
                      className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-white cursor-pointer"
                    >
                      {formVal.showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] shrink-0 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ المفتاح' : 'Save Key'}</span>
                  </button>
                </form>

                {/* Saved keys belonging exclusively to this section */}
                <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-950/75 px-3">
                  {sectionKeys.length === 0 ? (
                    <p className="py-2.5 text-xs text-slate-400">
                      {isAr
                        ? 'لا يوجد مفتاح محفوظ لهذا القسم بعد. أضف مفتاحاً أعلاه.'
                        : 'No key saved for this section yet.'}
                    </p>
                  ) : (
                    sectionKeys.map((k) => (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-medium text-slate-100">{k.accountName}</span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span dir="ltr" className="font-mono text-slate-400">
                            {maskApiKey(k.apiKey)}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-slate-400 tabular-nums">
                            {isAr ? `طلبات: ${k.requestsCount}` : `Requests: ${k.requestsCount}`}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className={k.active ? 'text-emerald-400' : 'text-slate-500'}>
                            {k.active ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'معطّل' : 'Paused'}
                          </span>
                          {k.lastError && (
                            <>
                              <span aria-hidden="true" className="text-slate-600">·</span>
                              <span className="text-rose-400 truncate max-w-xs">{k.lastError}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleKeyActive(k.id)}
                            className="rounded border border-slate-700 px-2 py-0.5 text-slate-200 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            {k.active ? (isAr ? 'تعطيل' : 'Pause') : isAr ? 'تفعيل' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteKey(k.id)}
                            aria-label={isAr ? 'حذف المفتاح' : 'Delete key'}
                            className="rounded border border-rose-900/60 px-2 py-0.5 text-rose-400 hover:bg-rose-950/50 whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{isAr ? 'حذف' : 'Delete'}</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Interactive AI Conversation & Live Work Log Drawer Toggle */}
                <div className="pt-1 border-t border-slate-800/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid={`toggle-section-chat-${ch}`}
                      onClick={() => handleToggleChatDrawer(ch)}
                      className="min-h-[38px] px-3 rounded-lg border border-slate-700 bg-slate-950/80 hover:bg-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                      <span>
                        {isAr
                          ? `سجل محادثة القسم والعمل الجاري (${sectionLogs.length})`
                          : `Section AI Chat & Work Log (${sectionLogs.length})`}
                      </span>
                      {isChatOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>

                    {isChatOpen && sectionLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void clearSectionLogs(ch, user).then(() =>
                            setLogsVersion((v) => v + 1),
                          )
                        }
                        className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                      >
                        {isAr ? 'مسح السجل' : 'Clear Log'}
                      </button>
                    )}
                  </div>

                  {isChatOpen && (
                    <div
                      data-testid={`section-chat-drawer-${ch}`}
                      className="rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-3"
                    >
                      {/* Chronological Chat & Work Steps Feed */}
                      <div className="max-h-64 overflow-y-auto space-y-2 pe-1">
                        {sectionLogs.length === 0 ? (
                          <p className="py-4 text-center text-xs text-slate-400">
                            {isAr
                              ? 'لا توجد محادثات أو أعمال مسجلة بعد — اكتب أمراً أو سؤالاً لهذا القسم بالأسفل.'
                              : 'No conversation or activity logged yet — send an instruction below.'}
                          </p>
                        ) : (
                          sectionLogs.map((entry) => {
                            const roleLabel =
                              entry.role === 'owner'
                                ? isAr
                                  ? 'أنت (المالك)'
                                  : 'Owner'
                                : entry.role === 'ai_reply'
                                ? isAr
                                  ? 'رد الذكاء الاصطناعي'
                                  : 'AI Reply'
                                : entry.role === 'action_result'
                                ? isAr
                                  ? 'تنفيذ فعلي على الموقع'
                                  : 'Site Action Executed'
                                : entry.role === 'error'
                                ? isAr
                                  ? 'خطأ في التنفيذ'
                                  : 'Execution Error'
                                : isAr
                                ? 'خطوة عمل'
                                : 'Work Step';

                            const roleColor =
                              entry.role === 'owner'
                                ? 'text-amber-300'
                                : entry.role === 'ai_reply'
                                ? 'text-teal-300'
                                : entry.role === 'action_result'
                                ? 'text-emerald-300'
                                : entry.role === 'error'
                                ? 'text-rose-400'
                                : 'text-sky-300';

                            return (
                              <div
                                key={entry.entryId}
                                className="rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <div className="flex items-center gap-2">
                                    <span className={`font-semibold ${roleColor}`}>{roleLabel}</span>
                                    {entry.accountUsed && (
                                      <>
                                        <span aria-hidden="true" className="text-slate-600">·</span>
                                        <span className="text-slate-400">{entry.accountUsed}</span>
                                      </>
                                    )}
                                  </div>
                                  <span className="text-slate-500 font-mono tabular-nums">
                                    {new Date(entry.createdAtMs).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                                <p className="text-slate-100 leading-relaxed whitespace-pre-wrap">
                                  {entry.message}
                                </p>
                                {entry.stepDetails && (
                                  <p className="text-[11px] text-slate-400">{entry.stepDetails}</p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Interactive Section Command / Chat Input */}
                      <form
                        onSubmit={(e) => void handleSendSectionChat(e, section)}
                        className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-slate-800"
                      >
                        <input
                          type="text"
                          value={chatDrafts[ch] || ''}
                          onChange={(e) =>
                            setChatDrafts((prev) => ({ ...prev, [ch]: e.target.value }))
                          }
                          placeholder={
                            isAr
                              ? `وجّه أمراً أو اسأل "${section.titleAr}"...`
                              : `Message or command "${section.titleEn}"...`
                          }
                          className="flex-1 min-h-[42px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        />
                        <button
                          type="submit"
                          disabled={isChatBusy || !(chatDrafts[ch] || '').trim()}
                          className="min-h-[42px] px-4 rounded-lg bg-teal-400 hover:bg-teal-300 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
                        >
                          {isChatBusy ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isChatBusy
                              ? isAr
                                ? 'شغال...'
                                : 'Working...'
                              : isAr
                              ? 'إرسال وتنفيذ'
                              : 'Send & Run'}
                          </span>
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Supervisor Issue Triage Table */}
      <div className="space-y-3 border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <h4 className="text-sm font-semibold text-white">
              {isAr
                ? 'سجل بلاغات المشرف العام وحالة المشاكل'
                : 'Supervisor Issue Reports & Specialist Dispatch'}
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={runningTestInspect}
              onClick={() => void handleRunDiagnosticCheck()}
              className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {runningTestInspect
                ? isAr
                  ? 'جارٍ الفحص...'
                  : 'Inspecting...'
                : isAr
                ? 'فحص المشرف الآن'
                : 'Run Supervisor Check'}
            </button>
            <button
              type="button"
              onClick={() => setIssues(clearResolvedSupervisorIssues())}
              className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAr ? 'مسح المحلولة' : 'Clear Resolved'}
            </button>
            <button
              type="button"
              onClick={() => setIssues(loadSupervisorIssues())}
              className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAr ? 'تحديث السجل' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1 w-fit">
            {(
              [
                ['all', isAr ? 'الكل' : 'All'],
                ['dispatched', isAr ? 'مُبلَّغ للمختص' : 'Dispatched'],
                ['resolved', isAr ? 'تم الحل' : 'Resolved'],
                ['needs_admin', isAr ? 'يحتاج مراجعة' : 'Needs Review'],
              ] as const
            ).map(([statusKey, label]) => (
              <button
                key={statusKey}
                type="button"
                onClick={() => setIssueStatusFilter(statusKey)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  issueStatusFilter === statusKey
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={issueSearch}
            onChange={(e) => setIssueSearch(e.target.value)}
            placeholder={isAr ? 'بحث في البلاغات...' : 'Search reports...'}
            className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-white sm:w-64"
          />
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-900 text-slate-300">
              <tr>
                <th className="px-3 py-2 text-start font-medium">
                  {isAr ? 'المصدر / المشكلة' : 'Source / Issue'}
                </th>
                <th className="px-3 py-2 text-start font-medium">
                  {isAr ? 'القسم المختص المُبلَّغ' : 'Assigned Channel'}
                </th>
                <th className="px-3 py-2 text-start font-medium">
                  {isAr ? 'تعليمات المشرف والحل' : 'Supervisor Dispatch & Fix'}
                </th>
                <th className="px-3 py-2 text-start font-medium">
                  {isAr ? 'الحالة' : 'Status'}
                </th>
                <th className="px-3 py-2 text-end font-medium">
                  {isAr ? 'إجراء' : 'Action'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950">
              {filteredIssues.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                    {isAr
                      ? 'لا توجد بلاغات مشاكل مطابقة حالياً. أي خطأ في الأخبار أو الخرائط أو المفاتيح سيظهر هنا تلقائياً.'
                      : 'No matching issue reports right now. Any failure across news, maps, or keys will be triaged here automatically.'}
                  </td>
                </tr>
              ) : (
                filteredIssues.map((issue) => {
                  const statusMeta =
                    issue.status === 'resolved'
                      ? {
                          text: isAr ? 'تم الحل' : 'Resolved',
                          cls: 'text-emerald-400',
                          Icon: Check,
                        }
                      : issue.status === 'dispatched'
                      ? {
                          text: isAr ? 'مُبلَّغ للمختص' : 'Dispatched',
                          cls: 'text-amber-400',
                          Icon: RefreshCw,
                        }
                      : {
                          text: isAr ? 'يحتاج مراجعة' : 'Needs Review',
                          cls: 'text-rose-400',
                          Icon: AlertCircle,
                        };
                  const StatusIcon = statusMeta.Icon;

                  const assignedTitle = isCoreAgentChannel(issue.assignedTargetChannel)
                    ? isAr
                      ? CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel]?.titleAr
                      : CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel]?.titleEn
                    : isAr
                    ? sectionTitleLookup[issue.assignedTargetChannel]?.ar || issue.assignedTargetChannel
                    : sectionTitleLookup[issue.assignedTargetChannel]?.en || issue.assignedTargetChannel;

                  return (
                    <tr key={issue.id} className="align-top hover:bg-slate-900/40">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-200">{issue.sourceChannelOrKey}</div>
                        <div className="text-slate-400 mt-0.5">{issue.errorMessage}</div>
                        {issue.supervisorAccount && (
                          <div className="text-slate-500 mt-0.5">
                            {isAr ? `تحقق: ${issue.supervisorAccount}` : `Verified by: ${issue.supervisorAccount}`}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-sky-300 whitespace-nowrap">
                        {assignedTitle}
                      </td>
                      <td className="max-w-xs px-3 py-2.5 text-slate-300">
                        <div>{issue.dispatchInstruction}</div>
                        {issue.resolutionNote && (
                          <div className="mt-1 text-emerald-300/90">{issue.resolutionNote}</div>
                        )}
                      </td>
                      <td className={`px-3 py-2.5 font-medium whitespace-nowrap ${statusMeta.cls}`}>
                        <span className="inline-flex items-center gap-1">
                          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>{statusMeta.text}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={issueBusyId === issue.id || meetingEscalating}
                            onClick={() => handleEscalateIssueToMeetingRoom(issue)}
                            data-testid={`escalate-issue-btn-${issue.id}`}
                            className="rounded border border-amber-700/70 bg-amber-950/30 px-2 py-1 text-amber-200 hover:bg-amber-900/40 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                          >
                            <Users className="w-3 h-3 shrink-0" />
                            <span>{isAr ? 'مناقشة في غرفة الذكاء الاصطناعي' : 'AI Meeting Room'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={issueBusyId === issue.id}
                            onClick={() => void handleRetryIssue(issue)}
                            className="rounded border border-slate-700 px-2 py-1 text-slate-200 hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            {issueBusyId === issue.id
                              ? isAr
                                ? 'جارٍ...'
                                : 'Retrying...'
                              : isAr
                              ? 'إعادة إرسال'
                              : 'Retry'}
                          </button>
                          {issue.status !== 'resolved' && (
                            <button
                              type="button"
                              onClick={() => handleMarkIssueResolved(issue.id)}
                              className="rounded border border-emerald-800/70 px-2 py-1 text-emerald-300 hover:bg-emerald-950/40 cursor-pointer"
                            >
                              {isAr ? 'تم الحل' : 'Resolved'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2B. AI Agent Meeting Room ("الزبدة" Verdict + Transcript + Private Firestore Archive) */}
      {!hideEmbeddedMeetingRoom && (
        <AiMeetingRoomPanel
          lang={lang}
          user={user}
          pendingEscalation={pendingMeetingEscalation}
          onEscalationBusyChange={(busy, id) => {
            setMeetingEscalating(busy);
            setIssueBusyId(id);
          }}
          onIssuesUpdated={(nextIssues) => setIssues(nextIssues)}
          onFeedback={emitFeedback}
        />
      )}

      {/* 3. Encrypted Cross-Device Firestore Vault Sync */}
      <div className="space-y-3 border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
            <h4 className="text-sm font-semibold text-white">
              {isAr
                ? 'خزنة المالك المشفّرة في Firestore (مزامنة آمنة بين الأجهزة)'
                : 'Encrypted Owner Firestore Vault (Cross-Device Key Sync)'}
            </h4>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span>
              {!isOwner
                ? isAr
                  ? 'سجّل دخول المالك لتفعيل المزامنة السحابية'
                  : 'Owner sign-in required for cloud sync'
                : cloudVaultExists
                ? isAr
                  ? `السحابة: ${cloudKeysCount} مفتاح مشفّر (AES-GCM)`
                  : `Cloud: ${cloudKeysCount} encrypted keys (AES-GCM)`
                : isAr
                ? 'لا توجد نسخة سحابية مشفرة بعد'
                : 'No cloud encrypted vault yet'}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type={showPassphrase ? 'text' : 'password'}
              value={vaultPassphrase}
              onChange={(e) => setVaultPassphrase(e.target.value)}
              placeholder={
                isAr
                  ? 'عبارة مرور تشفير الخزنة (تُستخدم محلياً لفك/قفل المفاتيح)'
                  : 'Vault encryption passphrase (min 4 chars)'
              }
              className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 ps-3 pe-10 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => setShowPassphrase((v) => !v)}
              aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
              className="absolute inset-y-0 end-2.5 flex items-center text-slate-400 hover:text-white cursor-pointer"
            >
              {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            disabled={cloudVaultBusy || !isOwner}
            onClick={() => void handleSaveCloudVault()}
            className="min-h-[40px] rounded-lg border border-emerald-700/70 bg-emerald-950/40 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/40 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            <Cloud className="w-3.5 h-3.5" />
            <span>{isAr ? 'تشفير ومزامنة للسحابة' : 'Encrypt & Sync'}</span>
          </button>

          <button
            type="button"
            disabled={cloudVaultBusy || !isOwner}
            onClick={() => void handleUnlockCloudVault()}
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>{isAr ? 'فتح واستيراد من السحابة' : 'Unlock from Cloud'}</span>
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={hubSettings.rememberVaultPassphraseLocally}
            onChange={(e) => {
              const checked = e.target.checked;
              handleToggleHubSetting({ rememberVaultPassphraseLocally: checked });
              if (checked && vaultPassphrase) {
                saveRememberedVaultPassphrase(vaultPassphrase);
              }
            }}
            className="rounded accent-emerald-400"
          />
          <span>
            {isAr
              ? 'حفظ عبارة المرور محلياً على هذا الجهاز لفتح المفاتيح تلقائياً'
              : 'Remember passphrase on this trusted device'}
          </span>
        </label>
      </div>

      {/* 4. Autonomous Game Importer & Direct Admin Command Console */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold text-white">
              {isAr
                ? 'وحدة التحكم الذاتي (استيراد الألعاب والأوامر المباشرة + رفع GitHub)'
                : 'Autonomous Site Controller (Auto-Import Games & Direct Commands)'}
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            {isAr
              ? 'تحديث فوري للمستودع مع عزل تام للعبة Arma Reforger'
              : 'Immediate GitHub sync · Arma Reforger isolated'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <form onSubmit={(e) => void handleAutoImportGame(e)} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={importGameTitle}
              onChange={(e) => setImportGameTitle(e.target.value)}
              placeholder={
                isAr
                  ? 'اسم لعبة للاستيراد الكامل (مثل: Witcher 3 أو Red Dead 2)'
                  : 'Game title to auto-import (e.g. Witcher 3)'
              }
              className="flex-1 min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={importingGame}
              className="min-h-[40px] rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${importingGame ? 'animate-spin' : ''}`} />
              <span>
                {importingGame
                  ? isAr
                    ? 'جارٍ الاستيراد...'
                    : 'Importing...'
                  : isAr
                  ? 'استيراد لعبة وخرائط وأسرار'
                  : 'Auto-Import Game'}
              </span>
            </button>
          </form>

          <form onSubmit={(e) => void handleRunAdminCommand(e)} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={adminCommand}
              onChange={(e) => setAdminCommand(e.target.value)}
              placeholder={
                isAr
                  ? 'أمر مباشر للوكيل (مثال: أضف 5 أماكن سرية في GTA 6 وحدث الأخبار)'
                  : 'Direct admin command (e.g. Add 5 secrets to GTA 6 & refresh news)'
              }
              className="flex-1 min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={runningCommand}
              className="min-h-[40px] rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {runningCommand
                  ? isAr
                    ? 'جارٍ التنفيذ...'
                    : 'Executing...'
                  : isAr
                  ? 'تنفيذ ورفع فوري'
                  : 'Execute & Push'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export const AgentKeysManagerPanel = AdminApiKeysPanel;
