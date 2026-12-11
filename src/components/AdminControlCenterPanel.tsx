import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  RefreshCw,
  Send,
  Shield,
  Sliders,
  Sparkles,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import type { GameDefinition, PlatformLocale } from '../types';
import {
  DEFAULT_GLOBAL_APP_CONFIG,
  GlobalAppConfig,
  GlobalAppSectionsConfig,
  GlobalAppSwitchKey,
  makeMapToggleKey,
  SECTION_META_LIST,
  SWITCH_META_LIST,
} from '../services/appConfigService';
import {
  applyDiagnosticAutoFix,
  buildDiagnosticsAiStudioReport,
  DiagnosticAutoFixId,
  DiagnosticsRunReport,
  runAdminDiagnosticsNow,
} from '../services/adminDiagnosticsService';
import {
  AdminAiAssistantResponse,
  applyAiPatchToGlobalConfig,
  runAdminAiAssistantPrompt,
} from '../services/adminAiAssistantService';
import {
  AccountRole,
  listUserProfilesForAdmin,
  updateUserAccountRole,
  UserProfileRecord,
} from '../services/userRoleService';

interface AdminControlCenterPanelProps {
  lang: PlatformLocale;
  config: GlobalAppConfig;
  onUpdateConfig: (next: GlobalAppConfig) => Promise<void> | void;
  games: GameDefinition[];
  activeGameId: string;
  user: User | null;
  userRole: AccountRole;
  isOwner: boolean;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
  onRunAiUpdateNow?: () => Promise<void> | void;
  aiUpdateBusy?: boolean;
  onScanActiveSecrets?: () => Promise<void> | void;
  scanSecretsBusy?: boolean;
}

const AI_STUDIO_URL = 'https://aistudio.google.com/prompts/new_chat';

interface ToggleSwitchRowProps {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  badgeText?: string;
}

const ToggleSwitchRow: React.FC<ToggleSwitchRowProps> = ({
  label,
  description,
  checked,
  onToggle,
  disabled = false,
  badgeText,
}) => (
  <div className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 flex items-start justify-between gap-4">
    <div className="space-y-1 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs sm:text-sm font-bold text-white">{label}</span>
        {badgeText && (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-amber-300">
            {badgeText}
          </span>
        )}
      </div>
      <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed">{description}</p>
    </div>

    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative w-12 h-7 rounded-full shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
        checked ? 'bg-emerald-500' : 'bg-slate-700'
      }`}
    >
      <span
        className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${
          checked ? 'start-6' : 'start-1'
        }`}
      />
    </button>
  </div>
);

export const AdminControlCenterPanel: React.FC<AdminControlCenterPanelProps> = ({
  lang,
  config,
  onUpdateConfig,
  games,
  activeGameId,
  user,
  userRole,
  isOwner,
  onNotice,
  onRunAiUpdateNow,
  aiUpdateBusy = false,
  onScanActiveSecrets,
  scanSecretsBusy = false,
}) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<'switches' | 'sections' | 'diagnostics' | 'ai_rbac'>(
    'switches',
  );
  const [savingSwitch, setSavingSwitch] = useState(false);

  // On-Demand Diagnostics State
  const [diagBusy, setDiagBusy] = useState(false);
  const [diagReport, setDiagReport] = useState<DiagnosticsRunReport | null>(null);
  const [fixingId, setFixingId] = useState<DiagnosticAutoFixId | null>(null);
  const [copiedDiag, setCopiedDiag] = useState(false);

  // Admin AI Assistant State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiAssistantBusy, setAiAssistantBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AdminAiAssistantResponse | null>(null);
  const [copiedAiPrompt, setCopiedAiPrompt] = useState(false);

  // Firestore RBAC Accounts State
  const [accounts, setAccounts] = useState<UserProfileRecord[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);

  const commitConfig = async (next: GlobalAppConfig, successMsg?: string) => {
    setSavingSwitch(true);
    try {
      await onUpdateConfig(next);
      if (successMsg) {
        onNotice?.({ type: 'ok', text: successMsg });
      }
    } finally {
      setSavingSwitch(false);
    }
  };

  const handleToggleSwitch = (key: GlobalAppSwitchKey) => {
    const nextVal = !config[key];
    void commitConfig(
      {
        ...config,
        [key]: nextVal,
      },
      isAr
        ? `تم ${nextVal ? 'تشغيل' : 'إيقاف'} الميزة وتحديث جميع الزوار.`
        : `Feature ${nextVal ? 'enabled' : 'disabled'} for all visitors.`,
    );
  };

  const handleToggleSection = (key: keyof GlobalAppSectionsConfig) => {
    const nextVal = !config.sections[key];
    void commitConfig(
      {
        ...config,
        sections: {
          ...config.sections,
          [key]: nextVal,
        },
      },
      isAr
        ? `تم ${nextVal ? 'إظهار' : 'إخفاء'} القسم بنجاح.`
        : `Section ${nextVal ? 'shown' : 'hidden'} successfully.`,
    );
  };

  const handleToggleGame = (gameId: string) => {
    const isCurrentlyDisabled = config.disabledGameIds.includes(gameId);
    const nextDisabled = isCurrentlyDisabled
      ? config.disabledGameIds.filter((id) => id !== gameId)
      : [...config.disabledGameIds, gameId];
    void commitConfig({
      ...config,
      disabledGameIds: nextDisabled,
    });
  };

  const handleToggleMap = (gameId: string, mapId: string) => {
    const mapKey = makeMapToggleKey(gameId, mapId);
    const isCurrentlyDisabled = config.disabledMapKeys.includes(mapKey);
    const nextDisabled = isCurrentlyDisabled
      ? config.disabledMapKeys.filter((k) => k !== mapKey)
      : [...config.disabledMapKeys, mapKey];
    void commitConfig({
      ...config,
      disabledMapKeys: nextDisabled,
    });
  };

  const handleApplyCleanMapPreset = () => {
    void commitConfig(
      {
        ...config,
        aiToolsEnabled: false,
        filterBarEnabled: false,
        routesAndLayersEnabled: false,
        mapQuickMenuEnabled: false,
        bottomQuickDockEnabled: false,
      },
      isAr
        ? 'تم تفعيل وضع «خريطة صافية تماماً» للمستخدم العادي.'
        : 'Clean regular-user map preset applied.',
    );
  };

  const handleResetDefaultConfig = () => {
    void commitConfig(
      { ...DEFAULT_GLOBAL_APP_CONFIG },
      isAr
        ? 'تمت استعادة الإعدادات الافتراضية النظيفة للمنصة.'
        : 'Restored clean platform defaults.',
    );
  };

  const handleRunDiagnostics = async () => {
    setDiagBusy(true);
    onNotice?.(null);
    try {
      const report = await runAdminDiagnosticsNow({
        config,
        games,
        user,
        userRole,
        isOwner,
      });
      setDiagReport(report);
      onNotice?.({
        type: report.errorCount > 0 ? 'err' : 'ok',
        text: isAr
          ? `اكتمل الفحص: ${report.okCount} سليم · ${report.warnCount} تنبيه · ${report.errorCount} خطأ.`
          : `Scan finished: ${report.okCount} ok · ${report.warnCount} warnings · ${report.errorCount} errors.`,
      });
    } finally {
      setDiagBusy(false);
    }
  };

  const handleAutoFix = async (fixId: DiagnosticAutoFixId) => {
    setFixingId(fixId);
    try {
      const res = await applyDiagnosticAutoFix({
        fixId,
        config,
        user,
        onUpdateConfig,
      });
      onNotice?.({
        type: res.ok ? 'ok' : 'err',
        text: isAr ? res.messageAr : res.messageEn,
      });
      const refreshed = await runAdminDiagnosticsNow({
        config:
          fixId === 'clean_map_ui'
            ? {
                ...config,
                aiToolsEnabled: false,
                filterBarEnabled: false,
                routesAndLayersEnabled: false,
                mapQuickMenuEnabled: false,
                bottomQuickDockEnabled: false,
              }
            : config,
        games,
        user,
        userRole,
        isOwner,
      });
      setDiagReport(refreshed);
    } finally {
      setFixingId(null);
    }
  };

  const copyTextSafe = async (text: string, onSuccess: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      onNotice?.({
        type: 'err',
        text: isAr
          ? 'تعذر النسخ التلقائي من المتصفح، يمكنك النسخ يدوياً من المربع.'
          : 'Clipboard copy was blocked; you can copy manually from the text box.',
      });
    }
  };

  const handleSubmitAiAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || aiAssistantBusy) return;
    setAiAssistantBusy(true);
    onNotice?.(null);
    try {
      const result = await runAdminAiAssistantPrompt({
        prompt: aiPrompt,
        config,
        games,
        lang,
      });
      setAiResult(result);

      if (result.mode === 'apply_config' && result.configPatch) {
        const updated = applyAiPatchToGlobalConfig(config, result.configPatch);
        await onUpdateConfig(updated);
        onNotice?.({
          type: 'ok',
          text: isAr ? result.summaryAr : result.summaryEn,
        });
      } else {
        onNotice?.({
          type: 'ok',
          text: isAr ? result.summaryAr : result.summaryEn,
        });
      }
    } catch (err) {
      onNotice?.({
        type: 'err',
        text: err instanceof Error ? err.message : 'Admin AI request failed.',
      });
    } finally {
      setAiAssistantBusy(false);
    }
  };

  const loadAccounts = async () => {
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const list = await listUserProfilesForAdmin();
      setAccounts(list);
    } catch (err) {
      setAccountsError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تحميل قائمة الحسابات من Firestore.'
            : 'Could not load user accounts from Firestore.',
      );
    } finally {
      setAccountsLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'ai_rbac' && isOwner && user?.emailVerified) {
      void loadAccounts();
    }
  }, [subTab, isOwner, user?.uid, user?.emailVerified]);

  const handleSwitchAccountRole = async (target: UserProfileRecord, nextRole: AccountRole) => {
    if (user && target.uid === user.uid && nextRole !== 'admin') {
      onNotice?.({
        type: 'err',
        text: isAr
          ? 'لا يمكنك سحب صلاحية الأدمن من حسابك الحالي.'
          : 'You cannot remove admin privileges from your own active account.',
      });
      return;
    }
    setUpdatingRoleUid(target.uid);
    try {
      await updateUserAccountRole(target.uid, nextRole);
      setAccounts((prev) =>
        prev.map((acc) => (acc.uid === target.uid ? { ...acc, role: nextRole } : acc)),
      );
      onNotice?.({
        type: 'ok',
        text: isAr
          ? `تم تحديث صلاحية (${target.email}) إلى ${nextRole === 'admin' ? 'مسؤول (admin)' : 'مستخدم عادي (user)'}.`
          : `Updated (${target.email}) role to ${nextRole}.`,
      });
    } catch (err) {
      onNotice?.({
        type: 'err',
        text: err instanceof Error ? err.message : 'Role update failed.',
      });
    } finally {
      setUpdatingRoleUid(null);
    }
  };

  const activeGameName =
    games.find((g) => g.id === activeGameId)?.[isAr ? 'nameAr' : 'name'] || activeGameId;

  return (
    <div className="space-y-5">
      {/* Header & Clean-Map Quick Action */}
      <div className="rounded-2xl border border-amber-400/25 bg-gradient-to-br from-slate-900/90 to-slate-950/90 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {isAr
                ? 'غرفة المسؤول — مفاتيح التحكم والفحص ومساعد Gemini'
                : 'Admin Room — Live Switchboard, Diagnostics & AI'}
            </span>
          </h3>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'جميع مفاتيح الإظهار والإخفاء وأدوات الذكاء الاصطناعي تدار هنا حصراً لتبقى خريطة الزوار صافية تماماً.'
              : 'All feature switches and AI tools are controlled strictly from this Admin Room so visitor maps remain clean.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingSwitch}
            onClick={handleApplyCleanMapPreset}
            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isAr ? 'خريطة صافية تماماً' : 'Clean User Map Preset'}</span>
          </button>

          <button
            type="button"
            disabled={savingSwitch}
            onClick={handleResetDefaultConfig}
            className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-60"
          >
            {isAr ? 'استعادة الافتراضي' : 'Reset Defaults'}
          </button>
        </div>
      </div>

      {/* Sub-navigation inside Control Center */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          {
            id: 'switches',
            label: isAr ? 'أدوات الواجهة والخريطة' : 'Map & UI Switches',
            Icon: Sliders,
          },
          {
            id: 'sections',
            label: isAr ? 'الأقسام والألعاب والخرائط' : 'Sections, Games & Maps',
            Icon: Layers,
          },
          {
            id: 'diagnostics',
            label: isAr ? 'فحص المشاكل وإصلاحها' : 'Diagnostics & Repair',
            Icon: Wrench,
          },
          {
            id: 'ai_rbac',
            label: isAr ? 'مساعد الذكاء والصلاحيات' : 'AI Assistant & Roles',
            Icon: Bot,
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id as typeof subTab)}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
              subTab === item.id
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-white/10'
            }`}
          >
            <item.Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* 1. INTERFACE & AI TOOLS SWITCHES */}
      {subTab === 'switches' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {SWITCH_META_LIST.map((meta) => (
              <ToggleSwitchRow
                key={meta.key}
                label={isAr ? meta.titleAr : meta.titleEn}
                description={isAr ? config.switchDocs[meta.key] || meta.descAr : meta.descEn}
                checked={config[meta.key]}
                disabled={savingSwitch}
                badgeText={config[meta.key] ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'مخفي' : 'OFF'}
                onToggle={() => handleToggleSwitch(meta.key)}
              />
            ))}
          </div>

          {config.aiToolsEnabled && activeGameId !== 'arma_reforger' && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>
                    {isAr
                      ? `أدوات الذكاء الاصطناعي للمسؤول — (${activeGameName})`
                      : `Admin AI Actions — (${activeGameName})`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'تُنفّذ هنا داخل غرفة المسؤول دون وضع أي أزرار فوق خريطة الزوار.'
                    : 'Runs strictly from Admin Room without placing buttons over the visitor map.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onScanActiveSecrets && (
                  <button
                    type="button"
                    disabled={scanSecretsBusy}
                    onClick={() => void onScanActiveSecrets()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {scanSecretsBusy
                      ? isAr
                        ? 'جارٍ الجلب...'
                        : 'Scanning...'
                      : isAr
                        ? '+ جلب وإضافة أماكن سرية جديدة'
                        : '+ Scan & Add New Secrets'}
                  </button>
                )}
                {onRunAiUpdateNow && (
                  <button
                    type="button"
                    disabled={aiUpdateBusy}
                    onClick={() => void onRunAiUpdateNow()}
                    className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {aiUpdateBusy
                      ? isAr
                        ? 'جارٍ التحديث...'
                        : 'Updating...'
                      : isAr
                        ? 'تحديث الآن بالذكاء الاصطناعي'
                        : 'AI Update Now'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. SECTIONS, GAMES & MAPS SWITCHES */}
      {subTab === 'sections' && (
        <div className="space-y-5">
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              {isAr ? 'أقسام الموقع والتبويبات' : 'Site Sections & Tabs'}
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {SECTION_META_LIST.map((sec) => (
                <ToggleSwitchRow
                  key={sec.key}
                  label={isAr ? sec.titleAr : sec.titleEn}
                  description={isAr ? sec.descAr : sec.descEn}
                  checked={config.sections[sec.key]}
                  disabled={savingSwitch}
                  badgeText={
                    config.sections[sec.key] ? (isAr ? 'ظاهر' : 'Visible') : isAr ? 'مخفي' : 'Hidden'
                  }
                  onToggle={() => handleToggleSection(sec.key)}
                />
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              {isAr ? 'تشغيل / إيقاف الألعاب والخرائط' : 'Games & Maps Visibility'}
            </h4>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'عطّل أي لعبة أو خريطة غير جاهزة لإخفائها عن الزوار فوراً مع إبقائها متاحة لك في الإدارة.'
                : 'Disable unfinished games or individual maps to hide them from visitors immediately.'}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {games.map((g) => {
                const gameVisible = !config.disabledGameIds.includes(g.id);
                const isArma = g.mode === 'tactical_fcs';
                return (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-white/10 bg-slate-950/65 p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white truncate">
                          {isAr ? g.nameAr : g.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono truncate">
                          {g.id}
                          {isArma ? (isAr ? ' · معزولة' : ' · Isolated FCS') : ''}
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={gameVisible}
                        disabled={savingSwitch}
                        onClick={() => handleToggleGame(g.id)}
                        className={`relative w-12 h-7 rounded-full shrink-0 transition-colors cursor-pointer ${
                          gameVisible ? 'bg-emerald-500' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${
                            gameVisible ? 'start-6' : 'start-1'
                          }`}
                        />
                      </button>
                    </div>

                    {!isArma && g.maps && g.maps.length > 0 && (
                      <div className="pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                        {g.maps.map((m) => {
                          const mapKey = makeMapToggleKey(g.id, m.mapId);
                          const mapEnabled =
                            gameVisible && !config.disabledMapKeys.includes(mapKey);
                          return (
                            <button
                              key={m.mapId}
                              type="button"
                              disabled={!gameVisible || savingSwitch}
                              onClick={() => handleToggleMap(g.id, m.mapId)}
                              className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                                mapEnabled
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                  : 'bg-slate-900 border-white/10 text-slate-400 line-through'
                              }`}
                            >
                              <span>{isAr ? m.nameAr || m.name : m.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. ON-DEMAND DIAGNOSTICS & AUTO-REPAIR */}
      {subTab === 'diagnostics' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-slate-950/75 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-sky-400 shrink-0" />
                <span>
                  {isAr
                    ? 'فحص المشاكل وإصلاحها (عند الطلب فقط)'
                    : 'Diagnostics & Self-Repair (On-Demand)'}
                </span>
              </h4>
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'لا يعمل في الخلفية ولا يستهلك أي موارد على الزوار؛ يفحص التزاحم على الهاتف، الخرائط، الكاش، وقواعد Firebase عند الضغط فقط.'
                  : 'Zero background drain — runs only when clicked to inspect mobile layout, maps, non-Arma cache, and Firebase RBAC.'}
              </p>
            </div>

            <button
              type="button"
              disabled={diagBusy}
              onClick={() => void handleRunDiagnostics()}
              className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${diagBusy ? 'animate-spin' : ''}`} />
              <span>
                {diagBusy
                  ? isAr
                    ? 'جارٍ الفحص...'
                    : 'Scanning...'
                  : isAr
                    ? 'فحص الآن'
                    : 'Scan Now'}
              </span>
            </button>
          </div>

          {diagReport && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">
                  {isAr
                    ? `نتائج الفحص: ${diagReport.okCount} سليم · ${diagReport.warnCount} تنبيه · ${diagReport.errorCount} خطأ`
                    : `Results: ${diagReport.okCount} OK · ${diagReport.warnCount} Warnings · ${diagReport.errorCount} Errors`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafe(buildDiagnosticsAiStudioReport(diagReport, lang), () => {
                        setCopiedDiag(true);
                        setTimeout(() => setCopiedDiag(false), 2000);
                      })
                    }
                    className="min-h-[34px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedDiag ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedDiag ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ التقرير' : 'Copy Report'}</span>
                  </button>

                  <a
                    href={AI_STUDIO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void copyTextSafe(buildDiagnosticsAiStudioReport(diagReport, lang), () => {
                        setCopiedDiag(true);
                      });
                    }}
                    className="min-h-[34px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'نسخ التقرير وفتح AI Studio' : 'Copy Report & Open AI Studio'}</span>
                  </a>
                </div>
              </div>

              <div className="space-y-2.5">
                {diagReport.findings.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      item.severity === 'error'
                        ? 'border-rose-500/40 bg-rose-950/25'
                        : item.severity === 'warn'
                          ? 'border-amber-500/40 bg-amber-950/20'
                          : 'border-emerald-500/30 bg-emerald-950/15'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {item.severity === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            item.severity === 'error' ? 'text-rose-400' : 'text-amber-300'
                          }`}
                        />
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-bold text-white">
                          {isAr ? item.titleAr : item.titleEn}
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {isAr ? item.detailAr : item.detailEn}
                        </p>
                      </div>
                    </div>

                    {item.autoFixId && (
                      <button
                        type="button"
                        disabled={fixingId === item.autoFixId}
                        onClick={() => void handleAutoFix(item.autoFixId!)}
                        className="min-h-[34px] px-3 rounded-xl bg-white text-slate-950 hover:bg-slate-200 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {fixingId === item.autoFixId
                          ? isAr
                            ? 'جارٍ الإصلاح...'
                            : 'Fixing...'
                          : isAr
                            ? item.autoFixLabelAr || 'إصلاح تلقائي'
                            : item.autoFixLabelEn || 'Auto-Fix'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. ADMIN AI ASSISTANT & FIRESTORE RBAC */}
      {subTab === 'ai_rbac' && (
        <div className="space-y-5">
          {/* Gemini Admin Room Assistant */}
          <div className="rounded-2xl border border-white/10 bg-slate-950/75 p-4 space-y-3.5">
            <div className="space-y-1">
              <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                <Bot className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{isAr ? 'مساعد الذكاء الاصطناعي للمسؤول (Gemini)' : 'Admin Gemini Assistant'}</span>
              </h4>
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'اكتب ما تريد تعديله (مثل: «أخفِ تبويب الأسئلة مؤقتاً» أو «عدّل تصميم صفحة البداية»). التعديلات الإعدادية تُطبَّق فوراً، والتعديلات البرمجية تجهّز لك أمراً جاهزاً لـ AI Studio.'
                  : 'Describe what you want changed. Config/visibility changes apply immediately; UI/code tasks draft a ready-to-paste AI Studio prompt.'}
              </p>
            </div>

            <form onSubmit={(e) => void handleSubmitAiAssistant(e)} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: اجعل الخريطة صافية وأظهر شريط الفلاتر فقط...'
                    : 'e.g. Keep the map clean but turn on the filter strip...'
                }
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={aiAssistantBusy || !aiPrompt.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {aiAssistantBusy
                    ? isAr
                      ? 'جارٍ التنفيذ...'
                      : 'Running...'
                    : isAr
                      ? 'تنفيذ / تجهيز'
                      : 'Run / Draft'}
                </span>
              </button>
            </form>

            {aiResult && (
              <div className="rounded-xl border border-white/10 bg-slate-900/80 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-emerald-300">
                  {isAr ? aiResult.summaryAr : aiResult.summaryEn}
                </div>

                {aiResult.aiStudioPrompt && (
                  <div className="space-y-2">
                    <textarea
                      readOnly
                      rows={4}
                      value={aiResult.aiStudioPrompt}
                      className="w-full rounded-xl bg-slate-950 border border-white/10 p-3 text-xs text-slate-200 font-mono"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void copyTextSafe(aiResult.aiStudioPrompt!, () => {
                            setCopiedAiPrompt(true);
                            setTimeout(() => setCopiedAiPrompt(false), 2000);
                          })
                        }
                        className="min-h-[34px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedAiPrompt ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedAiPrompt ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الأمر' : 'Copy Prompt'}</span>
                      </button>

                      <a
                        href={AI_STUDIO_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          void copyTextSafe(aiResult.aiStudioPrompt!, () => {
                            setCopiedAiPrompt(true);
                          });
                        }}
                        className="min-h-[34px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isAr ? 'نسخ الأمر وفتح AI Studio' : 'Copy Prompt & Open AI Studio'}</span>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Firestore RBAC Account Management */}
          <div className="rounded-2xl border border-white/10 bg-slate-950/75 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    {isAr
                      ? 'فصل الصلاحيات وإدارة الحسابات (admin / user)'
                      : 'Account RBAC Roles (admin / user)'}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'الحسابات ذات دور user تُخفى عنها أزرار غرفة المسؤول بالكامل وتُمنع من الكتابة في الإعدادات العامة.'
                    : 'Accounts with role "user" have all Admin Room links hidden and are blocked by Firestore Rules.'}
                </p>
              </div>
              <button
                type="button"
                disabled={accountsLoading}
                onClick={() => void loadAccounts()}
                className="min-h-[34px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${accountsLoading ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'تحديث الحسابات' : 'Refresh'}</span>
              </button>
            </div>

            {accountsError && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-200">
                {accountsError}
              </div>
            )}

            {accounts.length === 0 ? (
              <div className="rounded-xl bg-slate-900/60 border border-white/10 p-4 text-xs text-slate-400 text-center">
                {accountsLoading
                  ? isAr
                    ? 'جارٍ تحميل الحسابات...'
                    : 'Loading accounts...'
                  : isAr
                    ? 'لم تُسجّل حسابات إضافية بعد في قاعدة البيانات (يظهر كل حساب هنا فور تسجيل دخوله بـ Google).'
                    : 'No user documents found yet — signed-in Google accounts appear here automatically.'}
              </div>
            ) : (
              <div className="space-y-2">
                {accounts.map((acc) => {
                  const isSelf = Boolean(user && acc.uid === user.uid);
                  const isAdminRole = acc.role === 'admin';
                  return (
                    <div
                      key={acc.uid}
                      className="rounded-xl border border-white/10 bg-slate-900/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {acc.displayName}
                          </span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                              isAdminRole
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {acc.role}
                          </span>
                          {isSelf && (
                            <span className="text-[10px] text-amber-300 font-semibold">
                              {isAr ? '(أنت)' : '(You)'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate" dir="ltr">
                          {acc.email}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={updatingRoleUid === acc.uid || isAdminRole}
                          onClick={() => void handleSwitchAccountRole(acc, 'admin')}
                          className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                            isAdminRole
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10'
                          }`}
                        >
                          <Shield className="w-3 h-3" />
                          <span>admin</span>
                        </button>
                        <button
                          type="button"
                          disabled={updatingRoleUid === acc.uid || !isAdminRole || isSelf}
                          onClick={() => void handleSwitchAccountRole(acc, 'user')}
                          className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                            !isAdminRole
                              ? 'bg-slate-700 text-white'
                              : 'bg-white/5 hover:bg-rose-500/20 text-slate-300 border border-white/10'
                          }`}
                        >
                          <UserCheck className="w-3 h-3" />
                          <span>user</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
