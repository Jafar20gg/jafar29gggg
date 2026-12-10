import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Cpu,
  KeyRound,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CoreAgentChannel, PlatformLocale } from '../types';
import {
  AI_WORKSPACE_EVENT,
  AiActivityLogEntry,
  AiWorkspaceAgent,
  loadAiWorkspaceLog,
  loadAllWorkspaceAgents,
} from '../services/aiWorkspaceService';
import {
  GUARDRAILS_UPDATED_EVENT,
  loadPlatformGuardrails,
} from '../services/platformGuardrailsService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  CORE_AGENT_CHANNELS,
  getChannelSummaryStats,
  getIsolatedKeys,
  ISOLATED_KEYS_EVENT,
  IsolatedApiKey,
  maskApiKey,
  StrictAgentChannel,
} from '../services/strictIsolatedAgentHub';
import {
  detectAiProviderFromKey,
  getAiProviderMeta,
} from '../services/aiProviderRouter';
import {
  loadSupervisorIssues,
  SUPERVISOR_ISSUES_EVENT,
  SupervisorIssueReport,
} from '../services/supervisorAgent';

export interface IsometricHqBlueprintProps {
  lang: PlatformLocale;
  onJumpToAgentKeys: (channel: StrictAgentChannel) => void;
  onJumpToWorkspace?: () => void;
  onJumpToGuardrails?: () => void;
}

interface RoomGeometry {
  id: CoreAgentChannel;
  cx: number;
  cy: number;
  w: number;
  h: number;
  depth: number;
  accent: string;
  glow: string;
  floorFill: string;
  code: string;
}

const ROOM_GEOMETRIES: RoomGeometry[] = [
  {
    id: 'supervisor',
    cx: 460,
    cy: 230,
    w: 176,
    h: 98,
    depth: 22,
    accent: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.25)',
    floorFill: '#18140d',
    code: 'CMD-01',
  },
  {
    id: 'data_secrets',
    cx: 210,
    cy: 148,
    w: 150,
    h: 84,
    depth: 18,
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.22)',
    floorFill: '#0e1824',
    code: 'MAP-02',
  },
  {
    id: 'news_publish',
    cx: 710,
    cy: 148,
    w: 150,
    h: 84,
    depth: 18,
    accent: '#10b981',
    glow: 'rgba(16, 185, 129, 0.22)',
    floorFill: '#0d1d18',
    code: 'FED-03',
  },
  {
    id: 'auto_coding',
    cx: 210,
    cy: 344,
    w: 150,
    h: 84,
    depth: 18,
    accent: '#a855f7',
    glow: 'rgba(168, 85, 247, 0.22)',
    floorFill: '#171024',
    code: 'DEV-04',
  },
  {
    id: 'health_guard',
    cx: 710,
    cy: 344,
    w: 150,
    h: 84,
    depth: 18,
    accent: '#fb7185',
    glow: 'rgba(251, 113, 133, 0.22)',
    floorFill: '#211017',
    code: 'GRD-05',
  },
];

function buildDiamondPoints(cx: number, cy: number, w: number, h: number): string {
  const hw = w / 2;
  const hh = h / 2;
  return `${cx},${cy - hh} ${cx + hw},${cy} ${cx},${cy + hh} ${cx - hw},${cy}`;
}

function buildLeftWallPoints(cx: number, cy: number, w: number, h: number, depth: number): string {
  const hw = w / 2;
  const hh = h / 2;
  return `${cx - hw},${cy} ${cx},${cy + hh} ${cx},${cy + hh + depth} ${cx - hw},${cy + depth}`;
}

function buildRightWallPoints(cx: number, cy: number, w: number, h: number, depth: number): string {
  const hw = w / 2;
  const hh = h / 2;
  return `${cx + hw},${cy} ${cx},${cy + hh} ${cx},${cy + hh + depth} ${cx + hw},${cy + depth}`;
}

export const IsometricHqBlueprint: React.FC<IsometricHqBlueprintProps> = ({
  lang,
  onJumpToAgentKeys,
  onJumpToWorkspace,
  onJumpToGuardrails,
}) => {
  const isAr = lang === 'ar';
  const [keys, setKeys] = useState<IsolatedApiKey[]>(() => getIsolatedKeys());
  const [issues, setIssues] = useState<SupervisorIssueReport[]>(() => loadSupervisorIssues());
  const [agents, setAgents] = useState<AiWorkspaceAgent[]>(() => loadAllWorkspaceAgents(lang));
  const [workspaceLogs, setWorkspaceLogs] = useState<AiActivityLogEntry[]>(() => loadAiWorkspaceLog());
  const [guardrails, setGuardrails] = useState(() => loadPlatformGuardrails());
  const [selectedRoomId, setSelectedRoomId] = useState<CoreAgentChannel | null>(null);
  const [dockMode, setDockMode] = useState<'live' | 'rooms'>('live');
  const [blueprintZoom, setBlueprintZoom] = useState<number>(1);

  useEffect(() => {
    setAgents(loadAllWorkspaceAgents(lang));
    setWorkspaceLogs(loadAiWorkspaceLog());
    if (typeof window === 'undefined') return;
    const onKeys = () => setKeys(getIsolatedKeys());
    const onIssues = () => setIssues(loadSupervisorIssues());
    const onWorkspace = () => {
      setAgents(loadAllWorkspaceAgents(lang));
      setWorkspaceLogs(loadAiWorkspaceLog());
    };
    const onGuardrails = () => setGuardrails(loadPlatformGuardrails());

    window.addEventListener(ISOLATED_KEYS_EVENT, onKeys);
    window.addEventListener(SUPERVISOR_ISSUES_EVENT, onIssues);
    window.addEventListener(AI_WORKSPACE_EVENT, onWorkspace);
    window.addEventListener(GUARDRAILS_UPDATED_EVENT, onGuardrails);
    return () => {
      window.removeEventListener(ISOLATED_KEYS_EVENT, onKeys);
      window.removeEventListener(SUPERVISOR_ISSUES_EVENT, onIssues);
      window.removeEventListener(AI_WORKSPACE_EVENT, onWorkspace);
      window.removeEventListener(GUARDRAILS_UPDATED_EVENT, onGuardrails);
    };
  }, [lang]);

  const statsMap = useMemo(() => getChannelSummaryStats(), [keys]);
  const openIssues = useMemo(
    () => issues.filter((i) => i.status !== 'resolved'),
    [issues],
  );
  const activeSectionsCount = useMemo(
    () => CORE_AGENT_CHANNELS.filter((ch) => (statsMap[ch]?.active || 0) > 0).length,
    [statsMap],
  );
  const totalRequestsCount = useMemo(
    () => CORE_AGENT_CHANNELS.reduce((acc, ch) => acc + (statsMap[ch]?.totalRequests || 0), 0),
    [statsMap],
  );

  const selectedRoomGeo = useMemo(
    () => ROOM_GEOMETRIES.find((r) => r.id === selectedRoomId) || null,
    [selectedRoomId],
  );
  const selectedRoomKeys = useMemo(
    () => (selectedRoomId ? keys.filter((k) => k.channel === selectedRoomId) : []),
    [keys, selectedRoomId],
  );
  const selectedRoomAgent = useMemo(
    () => (selectedRoomId ? agents.find((a) => a.builtInChannel === selectedRoomId) || null : null),
    [agents, selectedRoomId],
  );
  const selectedRoomIssues = useMemo(
    () =>
      selectedRoomId
        ? openIssues.filter(
            (i) =>
              i.assignedTargetChannel === selectedRoomId ||
              i.sourceChannelOrKey.toLowerCase().includes(selectedRoomId),
          )
        : [],
    [openIssues, selectedRoomId],
  );
  const selectedRoomLogs = useMemo<AiActivityLogEntry[]>(() => {
    if (!selectedRoomId) return [];
    const targetId = `builtin_${selectedRoomId}`;
    return workspaceLogs.filter((entry) => entry.agentId === targetId).slice(0, 5);
  }, [workspaceLogs, selectedRoomId]);

  const activeGuardrailRules = useMemo(
    () => guardrails.rules.filter((r) => r.enabled),
    [guardrails.rules],
  );

  return (
    <div
      data-testid="isometric-hq-blueprint"
      className="relative rounded-2xl border border-white/10 bg-[#090D14] overflow-hidden select-none"
    >
      {/* Top Tactical HUD Strip */}
      <div className="px-4 py-3 border-b border-white/10 bg-[#0B1018]/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              {isAr ? 'مقر العمليات الحي — المخطط الهندسي 2.5D' : 'Live Operations HQ — 2.5D Blueprint'}
            </h3>
            <p className="text-[11px] text-slate-400 truncate">
              {isAr
                ? 'اضغط على أي غرفة لعرض حالة الوكيل، المفاتيح المقنّعة، بلاغات المشرف، وسجل التنفيذ'
                : 'Select any room to inspect agent status, masked keys, incidents, and activity'}
            </p>
          </div>
        </div>

        {/* Monospace Telemetry Readout */}
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums shrink-0">
          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                activeSectionsCount > 0 ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className="text-slate-400">{isAr ? 'الوكلاء:' : 'AGENTS'}</span>
            <span className="font-bold text-white">{activeSectionsCount}/5</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5">
            <AlertTriangle
              className={`w-3.5 h-3.5 ${
                openIssues.length > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            />
            <span className="text-slate-400">{isAr ? 'بلاغات:' : 'ISSUES'}</span>
            <span className="font-bold text-white">{openIssues.length}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-slate-400">{isAr ? 'طلبات:' : 'REQ'}</span>
            <span className="font-bold text-white">{totalRequestsCount}</span>
          </div>
          {onJumpToGuardrails && (
            <button
              type="button"
              onClick={onJumpToGuardrails}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1.5 text-emerald-300 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {isAr ? `قواعد: ${activeGuardrailRules.length}` : `RULES ${activeGuardrailRules.length}`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Isometric SVG Canvas + Optional Slide-Over Room Drawer */}
      <div className="relative flex flex-col lg:flex-row min-h-[430px] bg-[radial-gradient(circle_at_center,rgba(30,41,59,0.22)_0%,#090D14_75%)]">
        <div className="flex-1 relative overflow-hidden flex items-center justify-center p-2 sm:p-4">
          <div
            className="w-full h-full flex items-center justify-center transition-transform duration-200 origin-center"
            style={{ transform: `scale(${blueprintZoom})` }}
          >
            <svg
              viewBox="0 0 920 460"
              className="w-full max-w-[920px] h-auto max-h-[420px]"
              role="img"
              aria-label={isAr ? 'المخطط الهندسي التفاعلي للوكلاء الخمسة' : 'Interactive 2.5D blueprint of 5 isolated agents'}
            >
              <defs>
                <pattern id="hq-iso-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path
                    d="M 32 0 L 0 0 0 32"
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.08)"
                    strokeWidth="1"
                  />
                </pattern>
                <filter id="hq-glow" x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <rect x="0" y="0" width="920" height="460" fill="url(#hq-iso-grid)" />

              <polygon
                points="460,26 886,230 460,434 34,230"
                fill="none"
                stroke="rgba(148, 163, 184, 0.12)"
                strokeWidth="1.2"
                strokeDasharray="6 6"
              />

              {/* Central Energy Conduits from Supervisor to 4 Specialist Rooms */}
              {ROOM_GEOMETRIES.filter((r) => r.id !== 'supervisor').map((room) => {
                const supervisorGeo = ROOM_GEOMETRIES[0];
                const roomStats = statsMap[room.id] || { total: 0, active: 0, errors: 0 };
                const isLive = roomStats.active > 0;
                const hasRoomErr =
                  roomStats.errors > 0 ||
                  openIssues.some((i) => i.assignedTargetChannel === room.id);
                return (
                  <g key={`conduit-${room.id}`}>
                    <line
                      x1={supervisorGeo.cx}
                      y1={supervisorGeo.cy}
                      x2={room.cx}
                      y2={room.cy}
                      stroke={hasRoomErr ? '#fb7185' : isLive ? room.accent : 'rgba(148,163,184,0.22)'}
                      strokeWidth={selectedRoomId === room.id ? 2.8 : 1.8}
                      strokeOpacity={isLive || hasRoomErr ? 0.65 : 0.35}
                      strokeDasharray={dockMode === 'live' && isLive ? '6 4' : undefined}
                    />
                    <circle
                      cx={(supervisorGeo.cx + room.cx) / 2}
                      cy={(supervisorGeo.cy + room.cy) / 2}
                      r="3.5"
                      fill={hasRoomErr ? '#fb7185' : isLive ? room.accent : '#475569'}
                    />
                  </g>
                );
              })}

              {/* 5 Isolated 2.5D Isometric Rooms */}
              {ROOM_GEOMETRIES.map((room) => {
                const stats = statsMap[room.id] || {
                  total: 0,
                  active: 0,
                  totalRequests: 0,
                  errors: 0,
                };
                const agentRec = agents.find((a) => a.builtInChannel === room.id);
                const latestLog = workspaceLogs.find((l) => l.agentId === `builtin_${room.id}`);
                const roleDef = CHANNEL_ROLE_DEFINITIONS[room.id];
                const title = agentRec?.name || (isAr ? roleDef.titleAr : roleDef.titleEn);
                const roomOpenIssues = openIssues.filter(
                  (i) => i.assignedTargetChannel === room.id,
                ).length;
                const isSelected = selectedRoomId === room.id;
                const isPaused = agentRec?.status === 'paused';
                const isWorking = latestLog?.status === 'running';
                const hasIssue = roomOpenIssues > 0 || stats.errors > 0 || latestLog?.status === 'error';
                const isActive = stats.active > 0 && !isPaused;
                const statusColor = isPaused
                  ? '#94a3b8'
                  : hasIssue
                    ? '#fb7185'
                    : isWorking
                      ? '#fbbf24'
                      : isActive
                        ? '#34d399'
                        : '#64748b';
                const statusLabel = isPaused
                  ? isAr
                    ? 'متوقف'
                    : 'PAUSED'
                  : hasIssue
                    ? isAr
                      ? `تنبيه (${roomOpenIssues || stats.errors})`
                      : `ALERT (${roomOpenIssues || stats.errors})`
                    : isWorking
                      ? isAr
                        ? 'قيد التنفيذ'
                        : 'WORKING'
                      : isActive
                        ? isAr
                          ? `نشط (${stats.active})`
                          : `ACTIVE (${stats.active})`
                        : isAr
                          ? 'خادم / افتراضي'
                          : 'STANDBY';

                return (
                  <g
                    key={room.id}
                    data-testid={`blueprint-room-${room.id}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedRoomId(room.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRoomId(room.id);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <polygon
                      points={buildDiamondPoints(room.cx, room.cy + room.depth + 6, room.w + 14, room.h + 10)}
                      fill={isSelected ? room.glow : 'rgba(2, 6, 23, 0.55)'}
                    />
                    <polygon
                      points={buildLeftWallPoints(room.cx, room.cy, room.w, room.h, room.depth)}
                      fill="#0c121c"
                      stroke={isSelected ? room.accent : 'rgba(255,255,255,0.12)'}
                      strokeWidth="1.2"
                    />
                    <polygon
                      points={buildRightWallPoints(room.cx, room.cy, room.w, room.h, room.depth)}
                      fill="#070b12"
                      stroke={isSelected ? room.accent : 'rgba(255,255,255,0.1)'}
                      strokeWidth="1.2"
                    />
                    <polygon
                      points={buildDiamondPoints(room.cx, room.cy, room.w, room.h)}
                      fill={room.floorFill}
                      stroke={room.accent}
                      strokeOpacity={isSelected ? 1 : isActive ? 0.65 : 0.3}
                      strokeWidth={isSelected ? 2.4 : 1.3}
                      filter={isSelected ? 'url(#hq-glow)' : undefined}
                    />
                    <polygon
                      points={buildDiamondPoints(room.cx, room.cy, room.w * 0.56, room.h * 0.52)}
                      fill="none"
                      stroke={room.accent}
                      strokeOpacity="0.2"
                      strokeWidth="1"
                    />
                    <g transform={`translate(${room.cx}, ${room.cy - 22})`}>
                      <rect
                        x="-46"
                        y="-10"
                        width="92"
                        height="17"
                        rx="4"
                        fill="#090D14"
                        fillOpacity="0.92"
                        stroke={statusColor}
                        strokeOpacity="0.65"
                        strokeWidth="1"
                      />
                      <circle cx="-35" cy="-1.5" r="3" fill={statusColor} />
                      <text
                        x="6"
                        y="2"
                        textAnchor="middle"
                        fill="#e2e8f0"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {statusLabel}
                      </text>
                    </g>
                    <text
                      x={room.cx}
                      y={room.cy + 4}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="11.5"
                      fontWeight="700"
                    >
                      {title.length > 22 ? `${title.slice(0, 21)}…` : title}
                    </text>
                    <text
                      x={room.cx}
                      y={room.cy + 20}
                      textAnchor="middle"
                      fill={room.accent}
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                    >
                      {`${room.code} · KEYS ${stats.active}/${stats.total} · REQ ${stats.totalRequests}`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Interactive Slide-Over Room Detail Drawer */}
        {selectedRoomId && selectedRoomGeo && (
          <aside
            data-testid={`blueprint-room-drawer-${selectedRoomId}`}
            className="w-full lg:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-s border-white/10 bg-[#0B1018]/95 p-4 flex flex-col justify-between gap-4 max-h-[460px] overflow-y-auto"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedRoomGeo.accent }}
                    />
                    <span className="text-[11px] font-mono text-slate-400">
                      {selectedRoomGeo.code} · {selectedRoomId}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-white truncate">
                    {selectedRoomAgent?.name ||
                      (isAr
                        ? CHANNEL_ROLE_DEFINITIONS[selectedRoomId].titleAr
                        : CHANNEL_ROLE_DEFINITIONS[selectedRoomId].titleEn)}
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {selectedRoomAgent?.roleDescription ||
                      (isAr
                        ? CHANNEL_ROLE_DEFINITIONS[selectedRoomId].jobAr
                        : CHANNEL_ROLE_DEFINITIONS[selectedRoomId].jobEn)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRoomId(null)}
                  aria-label={isAr ? 'إغلاق التفاصيل' : 'Close drawer'}
                  className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Isolated Keys Preview (Strictly Masked) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {isAr
                        ? `مفاتيح القسم المعزولة (${selectedRoomKeys.length})`
                        : `Isolated Keys (${selectedRoomKeys.length})`}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {isAr
                      ? `مفعّل: ${selectedRoomKeys.filter((k) => k.active).length}`
                      : `Active: ${selectedRoomKeys.filter((k) => k.active).length}`}
                  </span>
                </div>

                {selectedRoomKeys.length === 0 ? (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2.5 text-xs text-amber-200">
                    {isAr
                      ? 'لا يوجد مفتاح مخصص مضاف لهذا القسم بعد (يعتمد على خادم Gemini أو الاحتياط عند الحاجة).'
                      : 'No isolated API key configured for this compartment yet (uses server fallback when needed).'}
                  </div>
                ) : (
                  <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-slate-950/75 px-3">
                    {selectedRoomKeys.map((k) => {
                      const pMeta = getAiProviderMeta(k.provider || detectAiProviderFromKey(k.apiKey));
                      return (
                      <div key={k.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-white truncate">{k.accountName}</span>
                            <span className={`inline-flex items-center rounded border px-1 py-0 text-[10px] font-semibold ${pMeta.badgeClass}`}>
                              {pMeta.shortLabel}
                            </span>
                          </div>
                          <div dir="ltr" className="font-mono text-[11px] text-slate-400">
                            {maskApiKey(k.apiKey)}
                          </div>
                        </div>
                        <div className="text-end font-mono text-[11px] tabular-nums shrink-0">
                          <span className={k.active ? 'text-emerald-400' : 'text-slate-500'}>
                            {k.active ? (isAr ? 'مفعّل' : 'Active') : isAr ? 'متوقف' : 'Paused'}
                          </span>
                          <div className="text-slate-500">{k.requestsCount} req</div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Open Supervisor Incidents for Room */}
              {selectedRoomIssues.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>
                      {isAr
                        ? `بلاغات المشرف المفتوحة (${selectedRoomIssues.length})`
                        : `Open Supervisor Incidents (${selectedRoomIssues.length})`}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {selectedRoomIssues.slice(0, 3).map((iss) => (
                      <div
                        key={iss.id}
                        className="rounded-xl border border-rose-500/25 bg-rose-950/20 px-3 py-2 text-[11px] text-rose-200 space-y-0.5"
                      >
                        <div className="font-semibold truncate">{iss.sourceChannelOrKey}</div>
                        <div className="text-rose-300/90 line-clamp-2">{iss.errorMessage}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Guardrails & Recent Activity */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {isAr
                      ? `قواعد الحماية المطبقة (${activeGuardrailRules.length})`
                      : `Enforced Guardrails (${activeGuardrailRules.length})`}
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 space-y-1 text-[11px] text-slate-300">
                  {activeGuardrailRules.slice(0, 3).map((r) => (
                    <div key={r.id} className="truncate">
                      · {r.title}
                    </div>
                  ))}
                  {selectedRoomLogs.length > 0 && (
                    <div className="pt-1.5 mt-1.5 border-t border-white/10 text-slate-400">
                      <span className="font-semibold text-slate-200">
                        {isAr ? 'آخر نشاط:' : 'Latest activity:'}
                      </span>{' '}
                      {selectedRoomLogs[0].summary.slice(0, 90)}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Room Drawer Action Footer */}
            <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
              <button
                type="button"
                data-testid={`jump-to-keys-${selectedRoomId}`}
                onClick={() => onJumpToAgentKeys(selectedRoomId)}
                className="w-full min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'انتقال لمفاتيح القسم' : 'Go to Section Keys'}</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              {onJumpToWorkspace && (
                <button
                  type="button"
                  onClick={onJumpToWorkspace}
                  className="w-full min-h-[38px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5 shrink-0 text-teal-300" />
                  <span>{isAr ? 'فتح مساحة محادثة الوكلاء' : 'Open AI Workspace'}</span>
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Dock Toolbar */}
      <div className="px-4 py-2.5 border-t border-white/10 bg-[#0B1018]/95 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDockMode('live')}
            className={`min-h-[32px] px-3 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              dockMode === 'live'
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{isAr ? 'مباشر' : 'Live'}</span>
          </button>
          <button
            type="button"
            onClick={() => setDockMode('rooms')}
            className={`min-h-[32px] px-3 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              dockMode === 'rooms'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{isAr ? 'الغرف (5)' : 'Rooms (5)'}</span>
          </button>

          {dockMode === 'rooms' && (
            <div className="flex flex-wrap items-center gap-1 ps-1">
              {ROOM_GEOMETRIES.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setSelectedRoomId(room.id)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                    selectedRoomId === room.id
                      ? 'bg-slate-800 text-white border-white/30'
                      : 'bg-slate-950/70 text-slate-300 border-white/10 hover:bg-slate-800/70'
                  }`}
                >
                  {isAr
                    ? CHANNEL_ROLE_DEFINITIONS[room.id].titleAr
                    : CHANNEL_ROLE_DEFINITIONS[room.id].titleEn}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Blueprint Zoom Controls */}
        <div className="flex items-center gap-1 font-mono tabular-nums">
          <button
            type="button"
            onClick={() => setBlueprintZoom((z) => Math.max(0.85, +(z - 0.15).toFixed(2)))}
            aria-label={isAr ? 'تصغير المخطط' : 'Zoom out blueprint'}
            className="min-w-[32px] min-h-[32px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 text-[11px] text-slate-300">
            {Math.round(blueprintZoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setBlueprintZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
            aria-label={isAr ? 'تكبير المخطط' : 'Zoom in blueprint'}
            className="min-w-[32px] min-h-[32px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {blueprintZoom !== 1 && (
            <button
              type="button"
              onClick={() => setBlueprintZoom(1)}
              aria-label={isAr ? 'إعادة ضبط التكبير' : 'Reset zoom'}
              className="min-w-[32px] min-h-[32px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
