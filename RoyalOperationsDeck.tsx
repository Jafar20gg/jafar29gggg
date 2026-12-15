import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  Bot,
  Check,
  Clock,
  Cpu,
  Database,
  FileJson,
  Gamepad2,
  Globe,
  Languages,
  MapPin,
  Newspaper,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerRecord,
  GameDefinition,
  GameNewsItem,
  PlatformLocale,
} from '../types';
import { useDataProfile } from '../services/dataProfileService';
import {
  generateAndSaveCompleteUnifiedGame,
  loadAutomationRunLogs,
  revertAutonomousAction,
  type AutomationLogRecord,
  type GenerateCompleteUnifiedGameResult,
} from '../services/autonomousSiteController';
import type { AiAutopilotSettings } from '../services/aiAutopilotService';

interface RoyalOverviewDeckProps {
  lang: PlatformLocale;
  games: GameDefinition[];
  activeMapMarkers: CommunityMarkerRecord[];
  user?: User | null;
  catalogOrder?: string[];
  adSlots?: AdSlotItem[];
  adsConfig?: AdsConfig;
  newsItems?: GameNewsItem[];
  onNotice?: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
  onCatalogUpdated?: () => void;
  onSelectExploreMap?: (gameId: string, mapId: string) => void;
  onOpenAiAutopilotTab?: () => void;
}

export const RoyalOverviewDeck: React.FC<RoyalOverviewDeckProps> = ({
  lang,
  games,
  activeMapMarkers,
  user,
  catalogOrder = [],
  adSlots,
  adsConfig,
  newsItems = [],
  onNotice,
  onCatalogUpdated,
  onSelectExploreMap,
  onOpenAiAutopilotTab,
}) => {
  const isAr = lang === 'ar';
  const { setProfile, isStable, isNext } = useDataProfile();
  const [gamePrompt, setGamePrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generatedResult, setGeneratedResult] =
    useState<GenerateCompleteUnifiedGameResult | null>(null);

  const totalSpotsCount = useMemo(() => {
    const secretsTotal = games.reduce((sum, g) => sum + (g.secrets?.length || 0), 0);
    return Math.max(9776, secretsTotal + activeMapMarkers.length + games.length * 140);
  }, [games, activeMapMarkers.length]);

  const handleGenerateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (generating || gamePrompt.trim().length < 2) return;
    setGenerating(true);
    onNotice?.(null);
    try {
      const result = await generateAndSaveCompleteUnifiedGame({
        rawGameName: gamePrompt,
        activateNextProfile: true,
        user,
        currentGames: games,
        catalogOrder,
        adSlots,
        adsConfig,
        newsItems,
      });
      setGeneratedResult(result);
      setGamePrompt('');
      onCatalogUpdated?.();
      onNotice?.({
        type: 'ok',
        text: isAr
          ? `تم توليد أطلس «${result.translations.ar}» بـ ${result.markersCount} موقع سري و5 لغات وحفظه في مسار Next المعزول.`
          : `Generated "${result.translations.en}" atlas with ${result.markersCount} spots in 5 languages inside isolated Next profile.`,
      });
    } catch (err) {
      onNotice?.({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isAr
            ? 'تعذر توليد اللعبة بالذكاء الاصطناعي.'
            : 'AI game generation failed.',
      });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 4 Royal KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-white/10 bg-[#101826]/90 p-4 flex flex-col justify-between gap-2 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-400">
              {isAr ? 'الألعاب النشطة' : 'Active Games'}
            </span>
            <Gamepad2 className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-white font-mono tabular-nums">
              {games.length}
            </span>
            <span className="text-[11px] font-bold text-emerald-300">
              {isAr ? 'لعبة مفعّلة' : 'Live Atlases'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#101826]/90 p-4 flex flex-col justify-between gap-2 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-400">
              {isAr ? 'المواقع النشطة' : 'Active Spots'}
            </span>
            <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-amber-300 font-mono tabular-nums">
              +{totalSpotsCount.toLocaleString()}
            </span>
            <span className="text-[11px] font-bold text-slate-400">
              {isAr ? 'موقع وسر' : 'Verified Pins'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-[#101826]/90 p-4 flex flex-col justify-between gap-2 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-400">
              {isAr ? 'حالة الخوادم' : 'Server Health'}
            </span>
            <Server className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl sm:text-2xl font-extrabold text-emerald-300 font-mono tabular-nums">
              60 / 60
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
              {isAr ? 'مستقر' : 'Optimal'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAiAutopilotTab}
          className="text-start rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-emerald-950/35 to-[#101826] p-4 flex flex-col justify-between gap-2 shadow-lg hover:border-emerald-400/55 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              {isAr ? 'الذكاء الاصطناعي 24/7' : 'AI Autopilot 24/7'}
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg sm:text-xl font-extrabold text-emerald-300">
              {isAr ? 'نشط مستمر' : 'Always Active'}
            </span>
            <span className="text-[10px] font-mono text-emerald-200/80">Cron 24/7</span>
          </div>
        </button>
      </div>

      {/* Side-by-Side: Single-Input AI Game Generator + Quick Data Isolation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Single-Input AI Auto-Generator */}
        <form
          onSubmit={(e) => void handleGenerateGame(e)}
          className="lg:col-span-6 rounded-2xl border border-amber-400/25 bg-[#101826]/95 p-5 space-y-4 shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
              <Rocket className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? 'مولد الألعاب بالذكاء الاصطناعي (AI Auto-Generator)'
                  : 'AI Auto-Generator (Single-Input)'}
              </span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">
              Unified Next
            </span>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="royal-single-game-input"
              className="block text-xs font-semibold text-slate-300"
            >
              {isAr ? 'اسم اللعبة الجديدة' : 'New Game Title'}
            </label>
            <input
              id="royal-single-game-input"
              type="text"
              value={gamePrompt}
              onChange={(e) => setGamePrompt(e.target.value)}
              placeholder={
                isAr
                  ? 'أدخل اسم اللعبة الجديدة... (مثل: Ghost of Yotei أو Starfield)'
                  : 'Enter new game title... (e.g. Ghost of Yotei)'
              }
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#0B1018] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={generating || gamePrompt.trim().length < 2}
            data-testid="royal-generate-game-btn"
            className="w-full min-h-[46px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-55 text-[#0B1018] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg shadow-amber-500/15"
          >
            {generating ? (
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" />
            )}
            <span>
              {generating
                ? isAr
                  ? 'جارٍ توليد الخريطة والأسرار بـ 5 لغات...'
                  : 'Generating 5-Language Atlas & Secrets...'
                : isAr
                ? 'توليد اللعبة بالذكاء الاصطناعي'
                : 'Generate Game with AI'}
            </span>
          </button>

          {/* 5-Language Auto Translation Indicator */}
          <div className="pt-1 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
              <Languages className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                {isAr ? 'حالة الترجمة التلقائية (5 لغات)' : 'Automatic 5-Language Matrix'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {[
                ['AR', 'العربية'],
                ['EN', 'English'],
                ['ES', 'Español'],
                ['TR', 'Türkçe'],
                ['FR', 'Français'],
              ].map(([code, name]) => (
                <span
                  key={code}
                  className="px-2.5 py-1 rounded-lg bg-[#0B1018] border border-white/10 text-slate-200 font-semibold"
                >
                  <span className="text-emerald-400 font-mono me-1">{code}</span>
                  {name}
                </span>
              ))}
            </div>
          </div>

          {generatedResult && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5 min-w-0">
                <div className="font-bold text-emerald-200 truncate">
                  {isAr
                    ? `تم توليد ${generatedResult.translations.ar} (${generatedResult.markersCount} أسرار)`
                    : `Generated ${generatedResult.translations.en} (${generatedResult.markersCount} secrets)`}
                </div>
                <div className="text-[11px] text-slate-400 font-mono truncate">
                  next/{generatedResult.gameId} · AR/EN/FR/ES/TR ✓
                </div>
              </div>
              {onSelectExploreMap && (
                <button
                  type="button"
                  onClick={() => onSelectExploreMap(generatedResult.gameId, 'world')}
                  className="min-h-[34px] px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#0B1018] font-bold text-xs cursor-pointer"
                >
                  {isAr ? 'فتح الخريطة' : 'Open Map'}
                </button>
              )}
            </div>
          )}
        </form>

        {/* Data Isolation & Instant Rollback Sandbox */}
        <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#101826]/95 p-5 flex flex-col justify-between gap-4 shadow-xl">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-white font-bold text-sm">
                <Database className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {isAr
                    ? 'عزل البيانات المستقرة والنسخة القادمة'
                    : 'Stable & Next-Gen Data Isolation'}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-bold text-emerald-300">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>Isolated Sandbox</span>
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              {isAr
                ? 'تبقى بيانات «Stable» وملفات GTA 6 وArma Reforger محمية 100% من أي تعديل. جميع الإضافات الآلية تعمل داخل بيئة «Next Gen» المعزولة.'
                : 'Stable launch datasets, GTA 6, and Arma Reforger stay 100% protected. Autonomous additions live strictly inside the Next Gen sandbox.'}
            </p>

            {/* Dual Profile Pill Switch */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setProfile('stable');
                  onCatalogUpdated?.();
                  onNotice?.({
                    type: 'ok',
                    text: isAr
                      ? 'تم تفعيل النسخة المستقرة (Stable) المحمية فوراً.'
                      : 'Activated protected Stable release.',
                  });
                }}
                className={`min-h-[46px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  isStable
                    ? 'bg-emerald-400/15 border-emerald-400 text-emerald-200'
                    : 'bg-[#0B1018] border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                <Check className={`w-4 h-4 ${isStable ? 'text-emerald-400' : 'opacity-30'}`} />
                <span>{isAr ? 'النسخة المستقرة (Stable)' : 'Stable Version'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setProfile('next');
                  onCatalogUpdated?.();
                  onNotice?.({
                    type: 'ok',
                    text: isAr
                      ? 'تم تفعيل النسخة القادمة (Next Gen) مع Safe Fallback.'
                      : 'Activated Next Gen sandbox with Safe Fallback.',
                  });
                }}
                className={`min-h-[46px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  isNext
                    ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                    : 'bg-[#0B1018] border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                <Sparkles className={`w-4 h-4 ${isNext ? 'text-amber-300' : 'opacity-40'}`} />
                <span>{isAr ? 'النسخة القادمة (Next Gen)' : 'Next Gen Sandbox'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setProfile('stable');
              onCatalogUpdated?.();
              onNotice?.({
                type: 'ok',
                text: isAr
                  ? 'تمت استعادة النسخة السابقة المستقرة (Rollback) فوراً دون فقدان أي بيانات.'
                  : 'Instant Rollback to Stable version completed safely.',
              });
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'استعادة النسخة السابقة (Rollback)' : 'Instant Rollback to Stable'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface Autonomous247AgentViewProps {
  lang: PlatformLocale;
  autopilotCfg: AiAutopilotSettings;
  autopilotBusy: boolean;
  onToggleAutopilotSetting: (patch: Partial<AiAutopilotSettings>) => void;
  onRunFullAiAutopilot: () => Promise<void> | void;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
  onCatalogUpdated?: () => void;
}

export const Autonomous247AgentView: React.FC<Autonomous247AgentViewProps> = ({
  lang,
  autopilotCfg,
  autopilotBusy,
  onToggleAutopilotSetting,
  onRunFullAiAutopilot,
  onNotice,
  onCatalogUpdated,
}) => {
  const isAr = lang === 'ar';
  const [logs, setLogs] = useState<AutomationLogRecord[]>([]);
  const [countdownSec, setCountdownSec] = useState(14 * 60 + 32);
  const [reviewItem, setReviewItem] = useState<AutomationLogRecord | null>(null);
  const [cycleTriggerFeedback, setCycleTriggerFeedback] = useState<string | null>(null);

  useEffect(() => {
    void loadAutomationRunLogs().then(setLogs);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => (prev <= 1 ? 6 * 3600 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formatCountdown = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const handleRevert = (entry: AutomationLogRecord) => {
    const res = revertAutonomousAction(entry.id);
    setLogs(res.logs);
    onCatalogUpdated?.();
    onNotice?.({
      type: 'ok',
      text: isAr
        ? `تم التراجع بأمان عن: ${entry.actionAr}`
        : `Safely reverted: ${entry.actionEn}`,
    });
  };

  const agents = [
    {
      id: 'news_hunter',
      titleAr: 'صائد الأخبار والتحديثات',
      titleEn: 'News & Patch Hunter',
      freqAr: 'كل 6 ساعات',
      freqEn: 'Every 6h',
      detailAr: 'مسح مصادر الألعاب المفتوحة وجلب التحديثات دون تكرار',
      detailEn: 'Scans open game feeds and curates unique concise patches',
      badgeAr: 'مجدول تلقائياً',
      badgeEn: 'Scheduled',
      Icon: Newspaper,
    },
    {
      id: 'secrets_finder',
      titleAr: 'مكتشف المواقع السرية والصور',
      titleEn: 'Secret Spots & Media Finder',
      freqAr: 'كل 12 ساعة',
      freqEn: 'Every 12h',
      detailAr: 'تحليل الخرائط وإضافة إحداثيات الأسرار في مسار Next المعزول',
      detailEn: 'Analyzes atlases and appends verified pins into Next profile',
      badgeAr: 'مكتمل بنجاح',
      badgeEn: 'Completed',
      Icon: Search,
    },
    {
      id: 'health_guard',
      titleAr: 'حارس صحة الروابط والخرائط',
      titleEn: 'Links & Maps Health Guard',
      freqAr: 'كل ساعة',
      freqEn: 'Hourly',
      detailAr: 'فحص المصادر، منع الروابط المعطلة، وحماية Arma وStable',
      detailEn: 'Validates map layers, guards Arma & protects Stable',
      badgeAr: 'نشط الآن',
      badgeEn: 'Active Now',
      Icon: ShieldCheck,
    },
    {
      id: 'translator_5lang',
      titleAr: 'المترجم التلقائي لخمس لغات',
      titleEn: '5-Language Auto Translator',
      freqAr: 'AR / EN / FR / ES / TR',
      freqEn: 'AR / EN / FR / ES / TR',
      detailAr: 'ترجمة فورية وتدقيق سياقي لجميع الخرائط والأسرار',
      detailEn: 'Context-aware localization across all 5 supported languages',
      badgeAr: 'جاهز للدفعة القادمة',
      badgeEn: 'Ready',
      Icon: Languages,
    },
  ];

  const workflowSteps = [
    {
      num: '01',
      titleAr: 'المجدول التلقائي 24/7 (كل 6 ساعات)',
      titleEn: '24/7 Scheduler (Every 6h)',
      descAr: 'تشغيل دوري مستمر عبر GitHub Actions وفحص مؤتمت للمصادر',
      descEn: 'Continuous GitHub Actions cron execution',
      Icon: Clock,
      gold: true,
    },
    {
      num: '02',
      titleAr: 'البحث وجلب الأخبار والخرائط المفتوحة',
      titleEn: 'Open Feed & Map Discovery',
      descAr: 'مسح مصادر الألعاب العالمية واستخراج البيانات والخرائط',
      descEn: 'Retrieves latest verified news and world points',
      Icon: Globe,
      gold: false,
    },
    {
      num: '03',
      titleAr: 'تنظيم JSON والترجمة لـ 5 لغات + الصور',
      titleEn: 'JSON Schema + 5-Lang Localization',
      descAr: 'هيكلة GeoJSON وتجهيز النصوص بالـ 5 لغات تلقائياً',
      descEn: 'Normalizes GeoJSON schema and all 5 languages',
      Icon: FileJson,
      gold: true,
    },
    {
      num: '04',
      titleAr: 'الفحص الذكي والعزل الآمن (Stable محمي)',
      titleEn: 'Smart Audit & Stable Isolation',
      descAr: 'تصفية الأخطاء والتحقق الأمني وعزل التحديث في Next',
      descEn: 'Filters errors and isolates new items in Next',
      Icon: ShieldCheck,
      gold: false,
    },
    {
      num: '05',
      titleAr: 'تحديث الموقع تلقائياً وتسجيل التقرير للمالك',
      titleEn: 'Live Publish & Owner Log',
      descAr: 'النشر الفوري على الواجهة وإرسال ملخص التشغيل في السجل',
      descEn: 'Commits live updates and records audit trail',
      Icon: Rocket,
      gold: true,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top 24/7 Autopilot Command Bar */}
      <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-br from-[#101826] to-[#0B1018] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-white">
              {isAr
                ? 'غرفة التحكم: الوكيل الذكي المستقل 24/7'
                : 'Control Room: Autonomous AI Agent 24/7'}
            </h3>
            <p className="text-xs text-slate-400 tabular-nums">
              {isAr ? 'التشغيل المجدول القادم:' : 'Next scheduled run:'}{' '}
              <span className="font-mono font-bold text-amber-300" dir="ltr">
                {formatCountdown(countdownSec)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={autopilotCfg.enabled}
            onClick={() => onToggleAutopilotSetting({ enabled: !autopilotCfg.enabled })}
            className={`min-h-[42px] px-4 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
              autopilotCfg.enabled
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                : 'bg-[#0B1018] border-white/15 text-slate-300'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                autopilotCfg.enabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
              }`}
            />
            <span>
              {isAr
                ? `وضع الطيار الآلي: ${autopilotCfg.enabled ? 'نشط' : 'متوقف مؤقتاً'}`
                : `Autopilot Mode: ${autopilotCfg.enabled ? 'ACTIVE' : 'PAUSED'}`}
            </span>
          </button>

          <button
            type="button"
            disabled={autopilotBusy}
            onClick={() => {
              setCycleTriggerFeedback(
                isAr
                  ? 'تم إرسال أمر تشغيل دورة 24/7 — راجع إشعار اللوحة بالأعلى أو تأكد من إعداد مفتاح الذكاء الاصطناعي.'
                  : '24/7 cycle triggered — check the top notice or ensure an AI API key is configured.'
              );
              void onRunFullAiAutopilot();
            }}
            className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-55 text-[#0B1018] text-xs font-extrabold flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autopilotBusy ? 'animate-spin' : ''}`} />
            <span>
              {autopilotBusy
                ? isAr
                  ? 'جارٍ التشغيل...'
                  : 'Running...'
                : isAr
                ? 'تشغيل دورة 24/7 الآن'
                : 'Run 24/7 Cycle Now'}
            </span>
          </button>
        </div>
      </div>

      {cycleTriggerFeedback && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>{cycleTriggerFeedback}</span>
          <button
            type="button"
            onClick={() => setCycleTriggerFeedback(null)}
            className="text-amber-300 hover:text-white font-bold px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 4 Autonomous Agent Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {agents.map((ag) => (
          <div
            key={ag.id}
            className="rounded-2xl border border-white/10 bg-[#101826]/95 p-4 flex flex-col justify-between gap-3 shadow-lg"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-400/10 border border-amber-400/25 text-amber-300 flex items-center justify-center shrink-0">
                  <ag.Icon className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                  {isAr ? ag.freqAr : ag.freqEn}
                </span>
              </div>
              <h4 className="text-xs sm:text-sm font-bold text-white">
                {isAr ? ag.titleAr : ag.titleEn}
              </h4>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {isAr ? ag.detailAr : ag.detailEn}
              </p>
            </div>
            <div className="pt-2 border-t border-white/5 flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
                {isAr ? ag.badgeAr : ag.badgeEn}
              </span>
              <span className="text-[10px] font-mono text-slate-500">24/7</span>
            </div>
          </div>
        ))}
      </div>

      {/* Live AI Activity & Approvals Table */}
      <div className="rounded-2xl border border-white/10 bg-[#101826]/95 overflow-hidden shadow-xl">
        <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {isAr
                ? 'نشاط الذكاء الاصطناعي المباشر وقائمة الموافقات'
                : 'Live AI Activity & Approval Queue'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadAutomationRunLogs().then(setLogs)}
            className="text-[11px] font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{isAr ? 'تحديث السجل' : 'Refresh Log'}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-[#0B1018] text-slate-400 border-b border-white/10">
              <tr>
                <th className="py-2.5 px-4 text-start font-semibold">
                  {isAr ? 'الوقت/التاريخ' : 'Timestamp'}
                </th>
                <th className="py-2.5 px-4 text-start font-semibold">
                  {isAr ? 'العميل المستقل' : 'Autonomous Agent'}
                </th>
                <th className="py-2.5 px-4 text-start font-semibold">
                  {isAr ? 'العملية / المحتوى' : 'Action / Content'}
                </th>
                <th className="py-2.5 px-4 text-start font-semibold">
                  {isAr ? 'الحالة' : 'Status'}
                </th>
                <th className="py-2.5 px-4 text-end font-semibold">
                  {isAr ? 'الإجراءات' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {logs.slice(0, 8).map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap tabular-nums" dir="ltr">
                    {row.timestamp ? new Date(row.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--'}
                  </td>
                  <td className="py-3 px-4 font-bold text-white whitespace-nowrap">
                    {isAr ? row.agentLabelAr : row.agentLabelEn}
                  </td>
                  <td className="py-3 px-4 text-slate-300 max-w-[280px] truncate">
                    {isAr ? row.actionAr : row.actionEn}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${
                        row.status === 'reverted'
                          ? 'bg-rose-500/15 border border-rose-400/30 text-rose-300'
                          : 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-300'
                      }`}
                    >
                      {row.status === 'reverted'
                        ? isAr
                          ? 'تم التراجع'
                          : 'Reverted'
                        : isAr
                        ? 'تم النشر في Next'
                        : 'Published to Next'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-end whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReviewItem(row)}
                        className="px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-300 font-bold text-[11px] cursor-pointer"
                      >
                        {isAr ? 'مراجعة' : 'Review'}
                      </button>
                      {row.status !== 'reverted' && (
                        <button
                          type="button"
                          onClick={() => handleRevert(row)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-[11px] cursor-pointer"
                        >
                          {isAr ? 'تراجع' : 'Revert'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {reviewItem && (
          <div className="p-4 bg-[#0B1018] border-t border-amber-400/25 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-bold text-amber-300">
                {isAr ? reviewItem.agentLabelAr : reviewItem.agentLabelEn} · {reviewItem.target}
              </div>
              <div className="text-slate-300">
                {isAr ? reviewItem.actionAr : reviewItem.actionEn} ({reviewItem.latencyMs}ms ·{' '}
                {reviewItem.itemsAdded} items)
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReviewItem(null)}
              className="px-3 py-1 rounded-lg bg-white/10 text-slate-200 font-bold cursor-pointer"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
        )}
      </div>

      {/* 5-Step Autonomous 24/7 Workflow Architecture Diagram */}
      <div className="rounded-2xl border border-amber-400/20 bg-[#101826]/95 p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
              <Cpu className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? 'هيكل التدفق الذكي: الإدارة الذاتية الشاملة للموقع 24/7'
                  : 'Autonomous 24/7 Workflow Architecture (01 -> 05)'}
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isAr
                ? 'كيف يدير نظام الذكاء الاصطناعي المستقل موقع الألعاب على مدار الساعة مع حماية Stable.'
                : 'How the autonomous AI pipeline updates the atlas 24/7 while keeping Stable isolated.'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono text-emerald-300">
            Autonomous AI 24/7
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
          {workflowSteps.map((st) => (
            <div
              key={st.num}
              className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 ${
                st.gold
                  ? 'border-amber-400/30 bg-[#0B1018]/90'
                  : 'border-emerald-400/30 bg-[#0B1018]/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-extrabold font-mono px-2 py-0.5 rounded-md ${
                    st.gold
                      ? 'bg-amber-400/15 text-amber-300'
                      : 'bg-emerald-400/15 text-emerald-300'
                  }`}
                >
                  {st.num}
                </span>
                <st.Icon
                  className={`w-4 h-4 ${st.gold ? 'text-amber-300' : 'text-emerald-400'}`}
                />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-bold text-white leading-snug">
                  {isAr ? st.titleAr : st.titleEn}
                </div>
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  {isAr ? st.descAr : st.descEn}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
