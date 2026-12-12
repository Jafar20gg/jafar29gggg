import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  Lock,
  MessageSquareMore,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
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
  autoImportCompleteGame,
  autoImportGameFromUrl,
  executeAutonomousAdminCommand,
  pushCatalogBundleAndPackagesToGitHub,
} from '../services/autonomousSiteController';
import {
  approveAndCloseSupervisorIssue,
  clearResolvedSupervisorIssues,
  loadSupervisorIssues,
  SUPERVISOR_ISSUES_EVENT,
  supervisorInspectAndDispatch,
  SupervisorIssueReport,
  triggerTargetChannelFix,
} from '../services/supervisorAgent';
import {
  getLastHealthyGeminiModel,
  resetGeminiModelHealthCache,
} from '../services/geminiAdminService';
import {
  callSingleKeyByProvider,
  detectAiProviderFromKey,
  getAiProviderMeta,
  isKnownAiProviderPrefix,
} from '../services/agentKeyManager';
import { formatMultiProviderError } from '../services/aiProviderRouter';
import {
  CHANNEL_ROLE_DEFINITIONS,
  clearAllIsolatedKeyCooldowns,
  getChannelSummaryStats,
  getIsolatedKeys,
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
  loadOwnerGitHubConfig,
  loadOwnerGitHubSyncStatus,
  loadOwnerGitHubToken,
  saveLocalNewsItems,
} from '../services/staticDataService';
import { resolveEffectiveSiteUrl } from '../services/seoService';
import {
  fetchShortNewsHeadlines,
  shortHeadlinesToGameNewsItems,
  validateAndNormalizeGitHubPat,
} from '../services/aiCuratorAndSync';
import { saveNewsFeedToCloud } from '../services/platformCatalogService';
import { runDataSecretsAction } from '../services/autoMapSecretsInjector';
import {
  BACKUP_PROVIDER_EVENT,
  BackupAiProvider,
  BackupProviderConfig,
  callBackupProviderChat,
  clearBackupProviderConfig,
  detectBackupProviderFromKey,
  GROQ_FREE_MODELS,
  loadBackupProviderConfig,
  OPENROUTER_FREE_MODELS,
  saveBackupProviderConfig,
} from '../services/fallbackProviderService';
import { AiMeetingRoomPanel } from './AiMeetingRoomPanel';
import { SectionAiBar } from './SectionAiBar';

interface AdminApiKeysPanelProps {
  lang: PlatformLocale;
  user: User | null;
  games: GameDefinition[];
  catalogOrder: string[];
  adSlots: AdSlotItem[];
  adsConfig: AdsConfig;
  newsItems: GameNewsItem[];
  focusedChannel?: StrictAgentChannel | null;
  onNewsItemsChange?: (next: GameNewsItem[]) => void;
  onCatalogMutated?: () => void;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

const SECTION_ACCENT_CLASSES: Record<StrictAgentChannel, string> = {
  supervisor: 'border-amber-500/40',
  data_secrets: 'border-sky-500/40',
  news_publish: 'border-emerald-500/40',
  auto_coding: 'border-violet-500/40',
  health_guard: 'border-rose-500/40',
};

const SECTION_TITLE_COLORS: Record<StrictAgentChannel, string> = {
  supervisor: 'text-amber-300',
  data_secrets: 'text-sky-300',
  news_publish: 'text-emerald-300',
  auto_coding: 'text-violet-300',
  health_guard: 'text-rose-300',
};

const ALL_CHANNELS: StrictAgentChannel[] = [
  'supervisor',
  'data_secrets',
  'news_publish',
  'auto_coding',
  'health_guard',
];

export const AdminApiKeysPanel: React.FC<AdminApiKeysPanelProps> = ({
  lang,
  user,
  games,
  catalogOrder,
  adSlots,
  adsConfig,
  newsItems,
  focusedChannel = null,
  onNewsItemsChange,
  onCatalogMutated,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const isOwner = Boolean(user && isOwnerAdminEmail(user.email));

  // Keys & Channel Hub State
  const [keys, setKeys] = useState<IsolatedApiKey[]>(() => getIsolatedKeys());
  const [hubSettings, setHubSettings] = useState(() => loadChannelHubSettings());
  const [testingKeysBusy, setTestingKeysBusy] = useState(false);
  const [inputsByChannel, setInputsByChannel] = useState<
    Record<StrictAgentChannel, { accountName: string; apiKey: string; showKey: boolean }>
  >({
    supervisor: { accountName: '', apiKey: '', showKey: false },
    data_secrets: { accountName: '', apiKey: '', showKey: false },
    news_publish: { accountName: '', apiKey: '', showKey: false },
    auto_coding: { accountName: '', apiKey: '', showKey: false },
    health_guard: { accountName: '', apiKey: '', showKey: false },
  });

  // Free Backup Provider (Groq / OpenRouter) State
  const [backupProviderCfg, setBackupProviderCfg] = useState<BackupProviderConfig | null>(() =>
    loadBackupProviderConfig(),
  );
  const [backupProviderType, setBackupProviderType] = useState<BackupAiProvider>(
    () => loadBackupProviderConfig()?.provider || 'groq',
  );
  const [backupProviderKeyInput, setBackupProviderKeyInput] = useState('');
  const [backupProviderModelInput, setBackupProviderModelInput] = useState(
    () => loadBackupProviderConfig()?.model || '',
  );
  const [showBackupProviderKey, setShowBackupProviderKey] = useState(false);
  const [backupProviderBusy, setBackupProviderBusy] = useState(false);

  // Encrypted Cloud Vault State
  const [vaultPassphrase, setVaultPassphrase] = useState(() => loadRememberedVaultPassphrase());
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [cloudVaultBusy, setCloudVaultBusy] = useState(false);
  const [cloudVaultExists, setCloudVaultExists] = useState<boolean | null>(null);
  const [cloudKeysCount, setCloudKeysCount] = useState<number>(0);

  // Autonomous Site Controller State
  const [importGameTitle, setImportGameTitle] = useState('');
  const [importingGame, setImportingGame] = useState(false);
  const [importGameUrl, setImportGameUrl] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [adminCommand, setAdminCommand] = useState('');
  const [runningCommand, setRunningCommand] = useState(false);

  // Supervisor Issue Table State
  const [issues, setIssues] = useState<SupervisorIssueReport[]>(() => loadSupervisorIssues());
  const [issueStatusFilter, setIssueStatusFilter] = useState<'all' | SupervisorIssueReport['status']>('all');
  const [issueSearch, setIssueSearch] = useState('');
  const [issueBusyId, setIssueBusyId] = useState<string | null>(null);
  const [activeMeetingIssue, setActiveMeetingIssue] = useState<SupervisorIssueReport | null>(null);
  const [runningTestInspect, setRunningTestInspect] = useState(false);
  const [runningSecretsScan, setRunningSecretsScan] = useState(false);
  const [runningQuickNews, setRunningQuickNews] = useState(false);
  const [runningHealthSweep, setRunningHealthSweep] = useState(false);

  // Local section feedback banner
  const [localMsg, setLocalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const emitFeedback = (type: 'ok' | 'err', text: string) => {
    setLocalMsg({ type, text });
    onNotice?.({ type, text });
  };

  // Detect & optionally auto-unlock encrypted Firestore vault when Owner signs in
  useEffect(() => {
    if (!isOwner || !user) {
      setCloudVaultExists(null);
      return;
    }
    let cancelled = false;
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
  }, [isOwner, user?.uid]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeysUpdate = () => setKeys(getIsolatedKeys());
    const onIssuesUpdate = () => setIssues(loadSupervisorIssues());
    const onBackupUpdate = () => setBackupProviderCfg(loadBackupProviderConfig());
    window.addEventListener(ISOLATED_KEYS_EVENT, onKeysUpdate);
    window.addEventListener(SUPERVISOR_ISSUES_EVENT, onIssuesUpdate);
    window.addEventListener(BACKUP_PROVIDER_EVENT, onBackupUpdate);
    return () => {
      window.removeEventListener(ISOLATED_KEYS_EVENT, onKeysUpdate);
      window.removeEventListener(SUPERVISOR_ISSUES_EVENT, onIssuesUpdate);
      window.removeEventListener(BACKUP_PROVIDER_EVENT, onBackupUpdate);
    };
  }, []);

  const channelStats = useMemo(() => getChannelSummaryStats(), [keys]);
  const platformSummary = useMemo(
    () =>
      `Games: ${games.length}, News: ${newsItems.length}, Active isolated keys: ${
        keys.filter((k) => k.active).length
      }, Open supervisor issues: ${issues.filter((i) => i.status !== 'resolved').length}`,
    [games.length, newsItems.length, keys, issues],
  );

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

  const updateSectionInput = (
    channel: StrictAgentChannel,
    patch: Partial<{ accountName: string; apiKey: string; showKey: boolean }>,
  ) => {
    setInputsByChannel((prev) => ({
      ...prev,
      [channel]: { ...prev[channel], ...patch },
    }));
  };

  const handleSaveForSection = async (e: React.FormEvent, channel: StrictAgentChannel) => {
    e.preventDefault();
    const currentInput = inputsByChannel[channel];
    const trimmedKey = currentInput.apiKey.trim();
    const role = CHANNEL_ROLE_DEFINITIONS[channel];
    const sectionTitle = isAr ? role.titleAr : role.titleEn;

    if (trimmedKey.length < 10) {
      emitFeedback(
        'err',
        isAr ? 'أدخل مفتاح API صالحاً لا يقل عن 10 أحرف.' : 'Enter a valid API key (min 10 chars).',
      );
      return;
    }

    const detectedProvider = detectAiProviderFromKey(trimmedKey);
    const providerMeta = getAiProviderMeta(detectedProvider);
    const existingCount = keys.filter((k) => k.channel === channel).length;
    const nextItem: IsolatedApiKey = {
      id: `${channel}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      accountName: currentInput.accountName.trim() || `${sectionTitle} #${existingCount + 1}`,
      apiKey: trimmedKey,
      provider: detectedProvider,
      channel,
      active: true,
      requestsCount: 0,
    };

    const updated = [...keys, nextItem];
    updateSectionInput(channel, { accountName: '', apiKey: '', showKey: false });
    await syncKeysWithOptionalCloud(updated);
    emitFeedback(
      'ok',
      isAr
        ? `تم حفظ مفتاح "${nextItem.accountName}" (${providerMeta.labelAr}) داخل (${sectionTitle}).`
        : `Saved "${nextItem.accountName}" (${providerMeta.labelEn}) inside (${sectionTitle}).`,
    );
  };

  const handleTestAndHealAllKeys = async () => {
    resetGeminiModelHealthCache();
    const unfrozenKeys = clearAllIsolatedKeyCooldowns();
    setKeys(unfrozenKeys);

    const activeList = unfrozenKeys.filter((k) => k.active && k.apiKey.trim().length >= 10);
    const hasEnabledBackup = Boolean(
      backupProviderCfg && backupProviderCfg.enabled && backupProviderCfg.apiKey.trim().length >= 10,
    );

    if (activeList.length === 0 && !hasEnabledBackup) {
      await syncKeysWithOptionalCloud(unfrozenKeys);
      emitFeedback(
        'err',
        isAr
          ? 'تم تصفير الحالة، ولا توجد مفاتيح مفعّلة للفحص حالياً.'
          : 'Status reset, and no active API keys to test.',
      );
      return;
    }
    setTestingKeysBusy(true);
    let passed = 0;
    let failed = 0;
    let lastSuccessModel: string | null = null;
    const nextKeys: IsolatedApiKey[] = [...unfrozenKeys];
    for (const item of activeList) {
      const detectedProvider = item.provider || detectAiProviderFromKey(item.apiKey);
      try {
        const res = await callSingleKeyByProvider({
          apiKey: item.apiKey,
          provider: detectedProvider,
          prompt: 'Reply with OK',
        });
        passed += 1;
        lastSuccessModel = res.model;
        const now = Date.now();
        const idx = nextKeys.findIndex((x) => x.id === item.id);
        if (idx >= 0) {
          const { lastError: _dropErr, cooldownUntilMs: _dropCd, ...rest } = nextKeys[idx];
          nextKeys[idx] = {
            ...rest,
            provider: res.provider,
            active: true,
            requestsCount: (nextKeys[idx].requestsCount || 0) + 1,
            lastUsedAtMs: now,
            lastSuccessAtMs: now,
            lastHealthyModel: res.model,
          };
        }
      } catch (err) {
        failed += 1;
        const friendly = formatMultiProviderError(err, detectedProvider);
        const idx = nextKeys.findIndex((x) => x.id === item.id);
        if (idx >= 0) {
          const { cooldownUntilMs: _dropCd, ...rest } = nextKeys[idx];
          nextKeys[idx] = {
            ...rest,
            provider: detectedProvider,
            lastError: friendly.message.slice(0, 140),
          };
        }
      }
    }

    if (hasEnabledBackup) {
      try {
        const bRes = await callBackupProviderChat({ prompt: 'Reply with OK' });
        passed += 1;
        lastSuccessModel = bRes.model;
        setBackupProviderCfg(loadBackupProviderConfig());
      } catch {
        failed += 1;
        setBackupProviderCfg(loadBackupProviderConfig());
      }
    }

    await syncKeysWithOptionalCloud(nextKeys);
    setTestingKeysBusy(false);
    const healthyModel = lastSuccessModel || getLastHealthyGeminiModel();
    if (passed > 0) {
      emitFeedback(
        'ok',
        isAr
          ? `تم فحص وتصفير حالة المفاتيح: ${passed} سليم ومفعل${failed > 0 ? ` · ${failed} تعذر` : ''}${healthyModel ? ` (النموذج: ${healthyModel})` : ''}.`
          : `All keys tested & reset: ${passed} healthy & active${failed > 0 ? ` · ${failed} failed` : ''}${healthyModel ? ` (model: ${healthyModel})` : ''}.`,
      );
    } else {
      emitFeedback(
        'err',
        isAr
          ? `تم تصفير الحالة لكن تعذر الاتصال بـ (${failed}) مفتاح. راجع السبب الظاهر في بطاقة كل مفتاح.`
          : `Status reset, but ${failed} tested key(s) failed. Check each key card for exact error details.`,
      );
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

  const handleSaveAndTestBackupProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawKey = backupProviderKeyInput.trim() || backupProviderCfg?.apiKey || '';
    if (rawKey.length < 10) {
      emitFeedback(
        'err',
        isAr
          ? 'أدخل مفتاح Groq أو OpenRouter صالحاً أولاً.'
          : 'Enter a valid Groq or OpenRouter API key first.',
      );
      return;
    }
    const detected = detectBackupProviderFromKey(rawKey);
    const provider = detected || backupProviderType;
    setBackupProviderType(provider);
    const draft: BackupProviderConfig = {
      provider,
      apiKey: rawKey,
      ...(backupProviderModelInput.trim() ? { model: backupProviderModelInput.trim() } : {}),
      enabled: true,
      requestsCount: backupProviderCfg?.requestsCount || 0,
    };
    const saved = saveBackupProviderConfig(draft);
    setBackupProviderCfg(saved);
    setBackupProviderKeyInput('');
    setBackupProviderBusy(true);
    try {
      const res = await callBackupProviderChat({
        prompt: 'Reply with OK',
      });
      setBackupProviderCfg(loadBackupProviderConfig());
      emitFeedback(
        'ok',
        isAr
          ? `تم تفعيل واختبار المزود الاحتياطي (${res.provider.toUpperCase()}) بنجاح — سليم ومفعل (${res.model}).`
          : `Backup provider (${res.provider.toUpperCase()}) verified & active (${res.model}).`,
      );
    } catch (err) {
      setBackupProviderCfg(loadBackupProviderConfig());
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Backup provider verification failed.',
      );
    } finally {
      setBackupProviderBusy(false);
    }
  };

  const handleToggleBackupProviderEnabled = () => {
    if (!backupProviderCfg) return;
    const next = saveBackupProviderConfig({
      ...backupProviderCfg,
      enabled: !backupProviderCfg.enabled,
      lastError: undefined,
    });
    setBackupProviderCfg(next);
  };

  const handleDeleteBackupProvider = () => {
    clearBackupProviderConfig();
    setBackupProviderCfg(null);
    setBackupProviderKeyInput('');
    emitFeedback(
      'ok',
      isAr ? 'تم حذف مفتاح المزود الاحتياطي.' : 'Backup provider key removed.',
    );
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

  const handleAutoImportFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importGameUrl.trim()) return;
    setImportingUrl(true);
    setLocalMsg(null);
    try {
      const res = await autoImportGameFromUrl({
        url: importGameUrl.trim(),
        currentGames: games,
        catalogOrder,
        adSlots,
        adsConfig,
        newsItems,
        user,
      });
      setImportGameUrl('');
      setKeys(getIsolatedKeys());
      onCatalogMutated?.();
      emitFeedback(
        'ok',
        isAr
          ? `تم الاستيراد التلقائي من الرابط لـ "${res.game.nameAr}" (${res.markersAdded} نقطة)${res.syncedToGitHub ? ' + رفع فوري إلى GitHub' : ''}.`
          : `Auto-imported "${res.game.name}" from URL (${res.markersAdded} markers)${res.syncedToGitHub ? ' + pushed to GitHub' : ''}.`,
      );
    } catch (err) {
      setIssues(loadSupervisorIssues());
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'URL auto-import failed.',
      );
    } finally {
      setImportingUrl(false);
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
    setIssues(approveAndCloseSupervisorIssue(id));
  };

  const handleRunDiagnosticCheck = async () => {
    setRunningTestInspect(true);
    try {
      const report = await supervisorInspectAndDispatch({
        domain: 'key_failure',
        sourceChannelOrKey: 'فحص دوري للقنوات والمصادر',
        errorMessage: 'فحص سلامة جاهزية مفاتيح القنوات وتوافر مصادر الخرائط',
        contextDetails: `Active isolated keys: ${keys.filter((k) => k.active).length}`,
      });
      setIssues(loadSupervisorIssues());
      setKeys(getIsolatedKeys());
      if (report.status === 'needs_admin' || !report.verifiedBySupervisor) {
        emitFeedback(
          'err',
          report.resolutionNote ||
            (isAr
              ? 'تعذر إكمال فحص المشرف العام — راجع المفاتيح أو البلاغ في سجل المشرف.'
              : 'Supervisor diagnostic needs admin attention — check keys or Supervisor log.'),
        );
      } else {
        emitFeedback(
          'ok',
          isAr
            ? `تم تنفيذ فحص المشرف العام بنجاح: ${report.resolutionNote || report.dispatchInstruction}`
            : `Supervisor inspection completed: ${report.resolutionNote || report.dispatchInstruction}`,
        );
      }
    } catch (err) {
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Supervisor diagnostic check failed.',
      );
    } finally {
      setRunningTestInspect(false);
    }
  };

  const handleQuickSecretsScan = async () => {
    setRunningSecretsScan(true);
    setLocalMsg(null);
    try {
      const res = await runDataSecretsAction({
        games,
        lang: lang === 'tr' ? 'en' : lang,
      });
      setKeys(getIsolatedKeys());
      onCatalogMutated?.();
      let syncedOk = false;
      const ghCfg = loadOwnerGitHubConfig();
      const ghPat = validateAndNormalizeGitHubPat(loadOwnerGitHubToken());
      if (res.totalAdded > 0 && ghCfg.autoSyncOnSave && ghPat.valid) {
        const pushRes = await pushCatalogBundleAndPackagesToGitHub({
          games,
          catalogOrder,
          adSlots,
          adsConfig,
          newsItems,
          commitMessage: `AI secrets & sitemap sync (+${res.totalAdded})`,
        });
        syncedOk = pushRes.ok;
        loadOwnerGitHubSyncStatus();
      }
      const gamesLabel = res.gamesProcessed.join('، ');
      const titlesList = res.titlesPreview.slice(0, 5).join(' · ');
      emitFeedback(
        'ok',
        res.totalAdded > 0
          ? isAr
            ? `تم جلب وإضافة ${res.totalAdded} مكان/معلومة سرية لـ (${gamesLabel}): ${titlesList}${syncedOk ? ' + رفع تلقائي إلى GitHub و Vercel' : ''}`
            : `Fetched & added ${res.totalAdded} new secret(s) for (${res.gamesProcessed.join(', ')}): ${titlesList}${syncedOk ? ' + pushed to GitHub' : ''}`
          : isAr
            ? `تم فحص (${gamesLabel}) ولم ترجع نقاط جديدة إضافية.`
            : `Scanned (${res.gamesProcessed.join(', ')}); no additional new secrets found.`,
      );
    } catch (err) {
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Secrets discovery scan failed.',
      );
    } finally {
      setRunningSecretsScan(false);
    }
  };

  const handleQuickNewsHeadlines = async () => {
    setRunningQuickNews(true);
    setLocalMsg(null);
    try {
      const targetIds = games.filter((g) => g.id !== 'arma_reforger').map((g) => g.id);
      const headlines = await fetchShortNewsHeadlines('', targetIds);
      const converted = shortHeadlinesToGameNewsItems(headlines);
      const combined = [...converted, ...loadLocalNewsItems()];
      const saved = saveLocalNewsItems(combined);
      onNewsItemsChange?.(saved);
      if (user) {
        await saveNewsFeedToCloud(saved, user).catch(() => {});
      }
      let syncedOk = false;
      const ghCfg = loadOwnerGitHubConfig();
      const ghPat = validateAndNormalizeGitHubPat(loadOwnerGitHubToken());
      if (converted.length > 0 && ghCfg.autoSyncOnSave && ghPat.valid) {
        const pushRes = await pushCatalogBundleAndPackagesToGitHub({
          games,
          catalogOrder,
          adSlots,
          adsConfig,
          newsItems: saved,
          commitMessage: `News & sitemap sync (+${converted.length} headlines)`,
        });
        syncedOk = pushRes.ok;
        loadOwnerGitHubSyncStatus();
      }
      setKeys(getIsolatedKeys());
      emitFeedback(
        'ok',
        isAr
          ? `تم توليد ونشر ${converted.length} عناوين مختصرة من قسم الأخبار${syncedOk ? ' + رفع تلقائي إلى GitHub' : ''}.`
          : `Generated & published ${converted.length} brief headlines via News channel${syncedOk ? ' + pushed to GitHub' : ''}.`,
      );
    } catch (err) {
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'News headline generation failed.',
      );
    } finally {
      setRunningQuickNews(false);
    }
  };

  const handleHealthSweep = async () => {
    setRunningHealthSweep(true);
    setLocalMsg(null);
    try {
      const report = await supervisorInspectAndDispatch({
        domain: 'key_failure',
        sourceChannelOrKey: 'health_guard',
        errorMessage: 'فحص دوري للأداء ومصادر الخرائط ومنع التكرار والثقل',
        contextDetails: `Games: ${games.length}, News: ${newsItems.length}, Active keys: ${
          keys.filter((k) => k.active).length
        }`,
      });
      setIssues(loadSupervisorIssues());
      setKeys(getIsolatedKeys());
      const failed = report.status === 'needs_admin' || !report.verifiedBySupervisor;
      emitFeedback(
        failed ? 'err' : 'ok',
        isAr
          ? `${failed ? 'تعذر إكمال فحص الأداء' : 'تم فحص حارس الأداء'}: ${report.resolutionNote || report.dispatchInstruction}`
          : `${failed ? 'Health Guard sweep failed' : 'Health Guard sweep completed'}: ${report.resolutionNote || report.dispatchInstruction}`,
      );
    } catch (err) {
      emitFeedback(
        'err',
        err instanceof Error ? err.message : 'Health Guard sweep failed.',
      );
    } finally {
      setRunningHealthSweep(false);
    }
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

      {/* 1. Dedicated Specialist AI Section Cards FIRST (Per-Section Role + Key Slot + Backup Keys) */}
      <div className="space-y-4 border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-white">
                {isAr
                  ? 'أقسام الذكاء الاصطناعي ومفاتيح كل قسم'
                  : 'Specialist AI Sections & Dedicated Key Slots'}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {isAr
                ? 'كل قسم له خانة مفتاح خاصة به وتعريف واضح لوظيفته ولا يتدخل في عمل قسم آخر.'
                : 'Each section defines its strict scope and maintains its own dedicated API key slots.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={testingKeysBusy}
              onClick={() => void handleTestAndHealAllKeys()}
              className="min-h-[34px] rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingKeysBusy ? 'animate-spin' : ''}`} />
              <span>
                {testingKeysBusy
                  ? isAr
                    ? 'جارٍ الفحص وتصفير الحالة...'
                    : 'Testing & Resetting...'
                  : isAr
                    ? 'فحص وتصفير حالة جميع المفاتيح'
                    : 'Test & Reset All Keys Status'}
              </span>
            </button>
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
                  ? 'السماح باحتياط حارس الأداء للمشرف العام'
                  : 'Allow Health Guard backup for Supervisor'}
              </span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ALL_CHANNELS.map((ch) => {
            const role = CHANNEL_ROLE_DEFINITIONS[ch];
            const sectionKeys = keys.filter((k) => k.channel === ch);
            const stats = channelStats[ch];
            const formVal = inputsByChannel[ch];
            const trimmedFormKey = formVal.apiKey.trim();
            const detectedFormProvider =
              trimmedFormKey.length >= 3 ? detectAiProviderFromKey(trimmedFormKey) : null;
            const detectedFormMeta = detectedFormProvider
              ? getAiProviderMeta(detectedFormProvider)
              : null;
            const knownFormPrefix =
              trimmedFormKey.length >= 3 && isKnownAiProviderPrefix(trimmedFormKey);

            return (
              <div
                key={ch}
                data-agent-channel={ch}
                className={`space-y-3 rounded-xl border bg-slate-900/50 p-4 transition-all ${SECTION_ACCENT_CLASSES[ch]} ${
                  ch === 'supervisor' ? 'lg:col-span-2' : ''
                } ${focusedChannel === ch ? 'ring-2 ring-amber-400/80 bg-slate-900/90' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className={`text-sm font-bold ${SECTION_TITLE_COLORS[ch]}`}>
                      {isAr ? role.titleAr : role.titleEn}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      <strong className="text-white">{isAr ? 'شغلته: ' : 'Scope: '}</strong>
                      {isAr ? role.jobAr : role.jobEn}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {isAr
                      ? `مفعّل: ${stats.active}/${stats.total} · طلبات: ${stats.totalRequests}`
                      : `Active: ${stats.active}/${stats.total} · Requests: ${stats.totalRequests}`}
                  </span>
                </div>

                <form
                  onSubmit={(e) => void handleSaveForSection(e, ch)}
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

                {detectedFormMeta && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {knownFormPrefix ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold ${detectedFormMeta.badgeClass}`}
                      >
                        <span>
                          {isAr
                            ? `تم التعرف تلقائياً: ${detectedFormMeta.labelAr}`
                            : `Auto-detected: ${detectedFormMeta.labelEn}`}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {isAr
                          ? 'سيتم التعرف تلقائياً على المزود من بادئة المفتاح (AIza · gsk_ · sk-or- · sk-ant- · xai- · sk-)'
                          : 'Provider is auto-detected from prefix (AIza · gsk_ · sk-or- · sk-ant- · xai- · sk-)'}
                      </span>
                    )}
                  </div>
                )}

                {/* Saved keys belonging exclusively to this section */}
                <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-950/75 px-3">
                  {sectionKeys.length === 0 ? (
                    <p className="py-2.5 text-xs text-slate-400">
                      {isAr
                        ? 'لا يوجد مفتاح محفوظ لهذا القسم بعد. أضف مفتاحاً أعلاه.'
                        : 'No key saved for this section yet.'}
                    </p>
                  ) : (
                    sectionKeys.map((k) => {
                      const keyProvider = k.provider || detectAiProviderFromKey(k.apiKey);
                      const providerMeta = getAiProviderMeta(keyProvider);
                      return (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-medium text-slate-100">{k.accountName}</span>
                          <span
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${providerMeta.badgeClass}`}
                          >
                            {providerMeta.shortLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span dir="ltr" className="font-mono text-slate-400">
                            {maskApiKey(k.apiKey)}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-slate-400 tabular-nums">
                            {isAr ? `طلبات: ${k.requestsCount}` : `Requests: ${k.requestsCount}`}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span
                            className={
                              !k.active
                                ? 'text-slate-500'
                                : k.lastError
                                  ? 'text-amber-300'
                                  : 'text-emerald-400 font-semibold'
                            }
                          >
                            {!k.active
                              ? isAr
                                ? 'معطّل'
                                : 'Paused'
                              : k.lastError
                                ? isAr
                                  ? 'مفعّل (تحتاج فحص)'
                                  : 'Active (needs check)'
                                : k.requestsCount > 0 || k.lastSuccessAtMs
                                  ? isAr
                                    ? 'سليم ومفعل'
                                    : 'Healthy & Active'
                                  : isAr
                                    ? 'مفعّل'
                                    : 'Active'}
                          </span>
                          {k.lastHealthyModel && !k.lastError && (
                            <>
                              <span aria-hidden="true" className="text-slate-600">·</span>
                              <span dir="ltr" className="font-mono text-[10px] text-emerald-300/80">
                                {k.lastHealthyModel}
                              </span>
                            </>
                          )}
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
                      );
                    })
                  )}
                </div>

                {/* Section-dedicated embedded AI controls & tools inside THIS section's card */}
                {ch === 'data_secrets' && (
                  <div className="space-y-2 pt-1">
                    <form
                      onSubmit={(e) => void handleAutoImportGame(e)}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={importGameTitle}
                        onChange={(e) => setImportGameTitle(e.target.value)}
                        placeholder={
                          isAr
                            ? 'استيراد لعبة وخرائط وأسرار تلقائياً (مثل: Witcher 3)'
                            : 'Auto-import complete game & secrets (e.g. Witcher 3)'
                        }
                        className="flex-1 min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={importingGame || !importGameTitle.trim()}
                        className="min-h-[38px] rounded-lg bg-sky-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${importingGame ? 'animate-spin' : ''}`} />
                        <span>
                          {importingGame
                            ? isAr
                              ? 'جارٍ الاستيراد...'
                              : 'Importing...'
                            : isAr
                            ? 'استيراد لعبة + أسرار'
                            : 'Auto-Import Game'}
                        </span>
                      </button>
                    </form>

                    <form
                      onSubmit={(e) => void handleAutoImportFromUrl(e)}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="url"
                        dir="ltr"
                        value={importGameUrl}
                        onChange={(e) => setImportGameUrl(e.target.value)}
                        placeholder={
                          isAr
                            ? 'الاستيراد التلقائي من رابط خريطة أو دليل (https://...)'
                            : 'Auto-import game & secrets from HTTPS URL...'
                        }
                        className="flex-1 min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white font-mono"
                      />
                      <button
                        type="submit"
                        disabled={importingUrl || !importGameUrl.trim()}
                        className="min-h-[38px] rounded-lg border border-sky-400/50 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Link2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {importingUrl
                            ? isAr
                              ? 'جارٍ الاستيراد...'
                              : 'Importing...'
                            : isAr
                            ? 'الاستيراد التلقائي من رابط'
                            : 'Auto-Import from URL'}
                        </span>
                      </button>
                    </form>
                  </div>
                )}

                {ch === 'auto_coding' && (
                  <div className="space-y-2.5 pt-1">
                    <form
                      onSubmit={(e) => void handleRunAdminCommand(e)}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={adminCommand}
                        onChange={(e) => setAdminCommand(e.target.value)}
                        placeholder={
                          isAr
                            ? 'أمر برمجي/إداري مباشر (مثال: أضف 5 أماكن سرية في GTA 6 وحدث الأخبار)'
                            : 'Direct autonomous command (e.g. Add 5 secrets to GTA 6 & refresh news)'
                        }
                        className="flex-1 min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="submit"
                        disabled={runningCommand || !adminCommand.trim()}
                        className="min-h-[38px] rounded-lg bg-violet-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-violet-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Terminal className="w-3.5 h-3.5" />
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

                    {/* Quick Free Vercel Deploy & Google Search Console Checklist */}
                    {(() => {
                      const ghCfg = loadOwnerGitHubConfig();
                      const ghStatus = loadOwnerGitHubSyncStatus();
                      const liveBase = resolveEffectiveSiteUrl({ githubCfg: ghCfg });
                      const sitemapUrl = `${liveBase}/sitemap.xml`;
                      return (
                        <div className="rounded-lg border border-violet-500/30 bg-slate-950/80 p-3 space-y-2 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-violet-200 flex items-center gap-1.5">
                              <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>
                                {isAr
                                  ? 'فحص النشر المجاني (Vercel) والأرشفة (Search Console)'
                                  : 'Free Vercel Deploy & Google Search Console Check'}
                              </span>
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-mono ${
                                ghStatus?.status === 'success'
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {ghStatus?.commitSha
                                ? `Commit ${ghStatus.commitSha.slice(0, 7)}`
                                : `${ghCfg.owner}/${ghCfg.repo}@${ghCfg.branch}`}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="flex items-center justify-between gap-2 rounded bg-slate-900/90 border border-slate-800 px-2.5 py-1.5">
                              <span className="truncate font-mono text-slate-200" dir="ltr" title={liveBase}>
                                {liveBase}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(liveBase);
                                    emitFeedback('ok', isAr ? 'تم نسخ رابط الدومين.' : 'Domain URL copied.');
                                  }}
                                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                                  title={isAr ? 'نسخ الدومين' : 'Copy domain'}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <a
                                  href={liveBase}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 rounded hover:bg-slate-800 text-emerald-300 hover:text-emerald-200"
                                  title={isAr ? 'فتح الموقع' : 'Open site'}
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 rounded bg-slate-900/90 border border-slate-800 px-2.5 py-1.5">
                              <span className="truncate font-mono text-sky-300" dir="ltr" title={sitemapUrl}>
                                {sitemapUrl}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(sitemapUrl);
                                    emitFeedback('ok', isAr ? 'تم نسخ رابط Sitemap.' : 'Sitemap URL copied.');
                                  }}
                                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                                  title={isAr ? 'نسخ رابط Sitemap' : 'Copy sitemap URL'}
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <a
                                  href={sitemapUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 rounded hover:bg-slate-800 text-sky-300 hover:text-sky-200"
                                  title={isAr ? 'فحص Sitemap' : 'Inspect sitemap'}
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          </div>

                          <ol className="list-decimal list-inside space-y-0.5 text-slate-300 leading-relaxed">
                            <li>
                              {isAr
                                ? 'كل إضافة لعبة أو سر أو خبر ترفع تلقائياً إلى GitHub مع تحديث sitemap.xml و robots.txt ليبني Vercel الموقع فوراً مجاناً.'
                                : 'Every new game, secret, or news update pushes to GitHub with updated sitemap.xml & robots.txt for instant free Vercel builds.'}
                            </li>
                            <li>
                              {isAr
                                ? 'افحص جاهزية النشر من Vercel Dashboard وتأكد أن رابط /sitemap.xml يفتح بنجاح.'
                                : 'Verify build status in Vercel Dashboard and confirm /sitemap.xml loads cleanly.'}
                            </li>
                            <li>
                              {isAr
                                ? 'في Google Search Console أضف الدومين وأرسل sitemap.xml للأرشفة المجانية لجميع الألعاب.'
                                : 'Submit sitemap.xml in Google Search Console for free indexing of all game pages.'}
                            </li>
                          </ol>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <a
                              href="https://vercel.com/dashboard"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:border-white/30"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Vercel Dashboard</span>
                            </a>
                            <a
                              href="https://search.google.com/search-console"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/20"
                            >
                              <Search className="w-3 h-3" />
                              <span>Google Search Console</span>
                            </a>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                <SectionAiBar
                  channel={ch}
                  lang={lang}
                  compact
                  platformSummary={platformSummary}
                  games={games}
                  onDataMutated={onCatalogMutated}
                  quickActionLabel={
                    ch === 'supervisor'
                      ? isAr
                        ? 'فحص المشرف الآن'
                        : 'Run Supervisor Check'
                      : ch === 'data_secrets'
                      ? isAr
                        ? 'جلب أسرار ومعلومات سرية'
                        : 'Fetch Secret Locations'
                      : ch === 'news_publish'
                      ? isAr
                        ? 'تحديث 6 عناوين'
                        : 'Generate 6 Headlines'
                      : ch === 'health_guard'
                      ? isAr
                        ? 'فحص صحة الموقع'
                        : 'Run Health Sweep'
                      : undefined
                  }
                  quickActionBusy={
                    ch === 'supervisor'
                      ? runningTestInspect
                      : ch === 'data_secrets'
                      ? runningSecretsScan
                      : ch === 'news_publish'
                      ? runningQuickNews
                      : ch === 'health_guard'
                      ? runningHealthSweep
                      : false
                  }
                  onQuickAction={
                    ch === 'supervisor'
                      ? handleRunDiagnosticCheck
                      : ch === 'data_secrets'
                      ? handleQuickSecretsScan
                      : ch === 'news_publish'
                      ? handleQuickNewsHeadlines
                      : ch === 'health_guard'
                      ? handleHealthSweep
                      : undefined
                  }
                  onNotice={onNotice}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* 1.5 Optional Free Backup Provider (Groq / OpenRouter) */}
      <div className="space-y-3 rounded-xl border border-cyan-500/30 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-cyan-300">
              {isAr
                ? 'مزود احتياطي مجاني عند تعطل Gemini (Groq / OpenRouter)'
                : 'Free Backup AI Provider on Gemini 503 (Groq / OpenRouter)'}
            </h4>
            <p className="mt-0.5 text-xs text-slate-400">
              {isAr
                ? 'اختياري: إذا واجهت كل مفاتيح ونماذج Gemini ضغطاً أو خطأً، يتحوّل الموقع تلقائياً وبصمت إلى Groq أو OpenRouter مجاناً.'
                : 'Optional: If all Gemini keys/models fail or return 503, requests silently fall back to Groq or OpenRouter.'}
            </p>
          </div>
          {backupProviderCfg && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-slate-300" dir="ltr">
                {backupProviderCfg.provider.toUpperCase()} · {maskApiKey(backupProviderCfg.apiKey)}
              </span>
              <span className="text-slate-400 tabular-nums">
                {isAr
                  ? `طلبات: ${backupProviderCfg.requestsCount}`
                  : `Requests: ${backupProviderCfg.requestsCount}`}
              </span>
              <span
                className={
                  !backupProviderCfg.enabled
                    ? 'text-slate-500'
                    : backupProviderCfg.lastError
                      ? 'text-rose-400'
                      : 'text-emerald-400 font-semibold'
                }
              >
                {!backupProviderCfg.enabled
                  ? isAr
                    ? 'معطّل'
                    : 'Paused'
                  : backupProviderCfg.lastError
                    ? isAr
                      ? 'يحتاج مراجعة'
                      : 'Needs Check'
                    : isAr
                      ? 'سليم ومفعل'
                      : 'Healthy & Active'}
              </span>
            </div>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveAndTestBackupProvider(e)} className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {(['groq', 'openrouter'] as const).map((pv) => (
              <button
                key={pv}
                type="button"
                onClick={() => setBackupProviderType(pv)}
                className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer ${
                  backupProviderType === pv
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {pv === 'groq' ? 'Groq (gsk_...)' : 'OpenRouter (sk-or-...)'}
              </button>
            ))}
            <input
              type="text"
              dir="ltr"
              value={backupProviderModelInput}
              onChange={(e) => setBackupProviderModelInput(e.target.value)}
              placeholder={
                backupProviderType === 'groq'
                  ? `${GROQ_FREE_MODELS[0]} (تلقائي)`
                  : `${OPENROUTER_FREE_MODELS[0]} (تلقائي)`
              }
              className="flex-1 min-w-[200px] min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-mono text-slate-200"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type={showBackupProviderKey ? 'text' : 'password'}
                dir="ltr"
                value={backupProviderKeyInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setBackupProviderKeyInput(val);
                  const detected = detectBackupProviderFromKey(val);
                  if (detected) setBackupProviderType(detected);
                }}
                placeholder={
                  backupProviderCfg
                    ? isAr
                      ? `مفتاح محفوظ (${maskApiKey(backupProviderCfg.apiKey)}) — الصق مفتاحاً جديداً للاستبدال`
                      : `Saved (${maskApiKey(backupProviderCfg.apiKey)}) — paste to replace`
                    : backupProviderType === 'groq'
                      ? 'gsk_...'
                      : 'sk-or-v1-...'
                }
                className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 ps-3 pe-9 py-1.5 text-xs font-mono text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowBackupProviderKey((v) => !v)}
                aria-label={showBackupProviderKey ? 'Hide backup key' : 'Show backup key'}
                className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-white cursor-pointer"
              >
                {showBackupProviderKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="submit"
              disabled={backupProviderBusy || (!backupProviderKeyInput.trim() && !backupProviderCfg)}
              className="min-h-[38px] shrink-0 rounded-lg bg-cyan-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${backupProviderBusy ? 'animate-spin' : ''}`} />
              <span>
                {backupProviderBusy
                  ? isAr
                    ? 'جارٍ الاختبار...'
                    : 'Testing...'
                  : isAr
                    ? 'حفظ واختبار الاحتياط'
                    : 'Save & Test Backup'}
              </span>
            </button>
            {backupProviderCfg && (
              <>
                <button
                  type="button"
                  onClick={handleToggleBackupProviderEnabled}
                  className="min-h-[38px] rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {backupProviderCfg.enabled ? (isAr ? 'تعطيل' : 'Pause') : isAr ? 'تفعيل' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteBackupProvider}
                  className="min-h-[38px] rounded-lg border border-rose-900/60 px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-950/50 whitespace-nowrap cursor-pointer"
                >
                  {isAr ? 'حذف' : 'Delete'}
                </button>
              </>
            )}
          </div>
          {backupProviderCfg?.lastError && (
            <p className="text-[11px] text-rose-400">{backupProviderCfg.lastError}</p>
          )}
        </form>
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
                ['awaiting_approval', isAr ? 'بانتظار الاعتماد' : 'Awaiting Approval'],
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
                      : issue.status === 'awaiting_approval'
                      ? {
                          text: isAr ? 'بانتظار الاعتماد' : 'Awaiting Approval',
                          cls: 'text-sky-300',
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

                  return (
                    <tr key={issue.id} className="align-top hover:bg-slate-900/40">
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-200">{issue.sourceChannelOrKey}</span>
                          {issue.severity && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                issue.severity === 'critical'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : issue.severity === 'high'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : issue.severity === 'medium'
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : 'bg-slate-700/40 text-slate-300'
                              }`}
                            >
                              {issue.severity}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 mt-0.5">{issue.errorMessage}</div>
                        {issue.supervisorAccount && (
                          <div className="text-slate-500 mt-0.5">
                            {isAr ? `تحقق: ${issue.supervisorAccount}` : `Verified by: ${issue.supervisorAccount}`}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-sky-300 whitespace-nowrap">
                        {isAr
                          ? CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel]?.titleAr
                          : CHANNEL_ROLE_DEFINITIONS[issue.assignedTargetChannel]?.titleEn}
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
                            onClick={() => setActiveMeetingIssue(issue)}
                            className="rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1 text-amber-300 hover:bg-amber-500/20 cursor-pointer inline-flex items-center gap-1"
                          >
                            <MessageSquareMore className="w-3 h-3 shrink-0" />
                            <span>
                              {isAr ? 'مناقشة في غرفة الذكاء الاصطناعي' : 'AI Meeting Room'}
                            </span>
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
                              {isAr ? 'اعتماد الحل وإغلاق البلاغ' : 'Approve & Close'}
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

      {activeMeetingIssue && (
        <AiMeetingRoomPanel
          issue={activeMeetingIssue}
          lang={lang}
          onClose={() => setActiveMeetingIssue(null)}
          onIssueUpdated={(updated) => setIssues(updated)}
          onNotice={(n) => emitFeedback(n.type, n.text)}
        />
      )}
    </div>
  );
};
