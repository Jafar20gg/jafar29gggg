import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Box,
  Cpu,
  KeyRound,
  Layers,
  Loader2,
  MessageSquareMore,
  Minus,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CoreAgentChannel, PlatformLocale } from '../types';
import {
  AiActivityLogEntry,
  AiWorkspaceAgent,
  loadAiWorkspaceLog,
  loadAllWorkspaceAgents,
} from '../services/aiWorkspaceService';
import { loadPlatformGuardrails } from '../services/platformGuardrailsService';
import {
  CHANNEL_ROLE_DEFINITIONS,
  CORE_AGENT_CHANNELS,
  getChannelSummaryStats,
  getIsolatedKeys,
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
  SupervisorIssueReport,
} from '../services/supervisorAgent';
import {
  buildLiveFiveRoomsState,
  clearRoomTransferPulses,
  loadRoomTransferPulses,
  openOrCreateRoomMeetingIssue,
  Room3DNode,
  Room3DStatus,
  RoomTransferPulse,
  sendDirectRoomMessage,
  subscribeFiveRoomsUpdates,
} from '../services/fiveRooms3DBridge';
import { FiveRooms3DScene } from './FiveRooms3DScene';
import { AiMeetingRoomPanel } from './AiMeetingRoomPanel';

export interface IsometricHqBlueprintProps {
  lang: PlatformLocale;
  onJumpToAgentKeys: (channel: StrictAgentChannel) => void;
  onJumpToWorkspace?: () => void;
  onJumpToGuardrails?: () => void;
  platformSummary?: string;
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

const VIEW_MODE_STORAGE_KEY = 'atlas_hq_view_mode_v1';

function readInitialViewMode(): '3d' | '2d' {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === '2d' || saved === '3d') return saved;
    }
  } catch {
    // ignore storage errors
  }
  return '3d';
}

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

function getRoomStatusBadge(status: Room3DStatus, isAr: boolean): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'working':
      return {
        label: isAr ? 'يعمل الآن' : 'Working',
        className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
      };
    case 'meeting':
      return {
        label: isAr ? 'اجتماع نشط' : 'Meeting',
        className: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
      };
    case 'alert':
      return {
        label: isAr ? 'تنبيه' : 'Alert',
        className: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
      };
    case 'idle':
    default:
      return {
        label: isAr ? 'جاهز' : 'Idle',
        className: 'border-slate-500/40 bg-slate-800/70 text-slate-300',
      };
  }
}

export const IsometricHqBlueprint: React.FC<IsometricHqBlueprintProps> = ({
  lang,
  onJumpToAgentKeys,
  onJumpToWorkspace,
  onJumpToGuardrails,
  platformSummary,
}) => {
  const isAr = lang === 'ar';
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(readInitialViewMode);
  const [keys, setKeys] = useState<IsolatedApiKey[]>(() => getIsolatedKeys());
  const [issues, setIssues] = useState<SupervisorIssueReport[]>(() => loadSupervisorIssues());
  const [agents, setAgents] = useState<AiWorkspaceAgent[]>(() => loadAllWorkspaceAgents(lang));
  const [workspaceLogs, setWorkspaceLogs] = useState<AiActivityLogEntry[]>(() => loadAiWorkspaceLog());
  const [guardrails, setGuardrails] = useState(() => loadPlatformGuardrails());
  const [roomsState, setRoomsState] = useState<Room3DNode[]>(() => buildLiveFiveRoomsState(lang));
  const [pulses, setPulses] = useState<RoomTransferPulse[]>(() => loadRoomTransferPulses());

  const [selectedRoomId, setSelectedRoomId] = useState<CoreAgentChannel | null>(null);
  const [dockMode, setDockMode] = useState<'live' | 'rooms'>('live');
  const [blueprintZoom, setBlueprintZoom] = useState<number>(1);

  // Direct Chat inside Room Drawer
  const [directChatInput, setDirectChatInput] = useState('');
  const [directChatBusy, setDirectChatBusy] = useState(false);
  const [directChatError, setDirectChatError] = useState<string | null>(null);

  // Inline AI Meeting Room modal triggered from any room
  const [activeMeetingIssue, setActiveMeetingIssue] = useState<SupervisorIssueReport | null>(null);

  useEffect(() => {
    const refreshAll = () => {
      setKeys(getIsolatedKeys());
      setIssues(loadSupervisorIssues());
      setAgents(loadAllWorkspaceAgents(lang));
      setWorkspaceLogs(loadAiWorkspaceLog());
      setGuardrails(loadPlatformGuardrails());
      setRoomsState(buildLiveFiveRoomsState(lang));
      setPulses(loadRoomTransferPulses());
    };
    refreshAll();
    const unsub = subscribeFiveRoomsUpdates(refreshAll);
    const intervalId = window.setInterval(() => {
      setRoomsState(buildLiveFiveRoomsState(lang));
    }, 5000);
    return () => {
      unsub();
      window.clearInterval(intervalId);
    };
  }, [lang]);

  useEffect(() => {
    setDirectChatError(null);
  }, [selectedRoomId]);

  const handleToggleViewMode = (mode: '3d' | '2d') => {
    setViewMode(mode);
    try {
      window.localStorage?.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  };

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
  const selectedRoomNode = useMemo(
    () => (selectedRoomId ? roomsState.find((r) => r.agent === selectedRoomId) || null : null),
    [roomsState, selectedRoomId],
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
    return workspaceLogs
      .filter(
        (entry) =>
          entry.agentId === targetId &&
          (entry.entryType === 'chat_user' ||
            entry.entryType === 'chat_agent' ||
            entry.entryType === 'task_run'),
      )
      .slice(0, 12)
      .reverse();
  }, [workspaceLogs, selectedRoomId]);

  const activeGuardrailRules = useMemo(
    () => guardrails.rules.filter((r) => r.enabled),
    [guardrails.rules],
  );

  const handleSendDirectChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomId || directChatBusy) return;
    const msg = directChatInput.trim();
    if (!msg) return;
    setDirectChatError(null);
    setDirectChatBusy(true);
    setDirectChatInput('');
    try {
      await sendDirectRoomMessage({
        agent: selectedRoomId,
        message: msg,
        lang,
        platformSummary,
      });
    } catch (err) {
      setDirectChatError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر إرسال الرسالة للوكيل.'
            : 'Failed to send direct message to agent.',
      );
    } finally {
      setDirectChatBusy(false);
    }
  };

  const handleOpenRoomMeeting = () => {
    if (!selectedRoomId) return;
    const issue = openOrCreateRoomMeetingIssue({
      agent: selectedRoomId,
      lang,
      customTopic: directChatInput.trim() || undefined,
    });
    setActiveMeetingIssue(issue);
  };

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
              {viewMode === '3d'
                ? isAr
                  ? 'الغرف الخمس المتصلة ثلاثية الأبعاد (3D)'
                  : '5 Connected 3D Agent Rooms'
                : isAr
                  ? 'مقر العمليات الحي — اللوحة السريعة 2D'
                  : 'Live Operations HQ — Fast 2D Board'}
            </h3>
            <p className="text-[11px] text-slate-400 truncate">
              {isAr
                ? 'اضغط على أي غرفة للدردشة المباشرة، متابعة النبضات الحية، أو فتح غرفة الاجتماع'
                : 'Click any room for direct agent chat, live pipeline pulses, or opening an AI meeting'}
            </p>
          </div>
        </div>

        {/* 3D / 2D Switcher + Monospace Telemetry Readout */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono tabular-nums shrink-0">
          <div
            data-testid="hq-view-mode-toggle"
            className="inline-flex items-center rounded-lg border border-white/15 bg-slate-950 p-0.5 font-sans"
          >
            <button
              type="button"
              onClick={() => handleToggleViewMode('3d')}
              className={`min-h-[30px] px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === '3d'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>{isAr ? '3D تفاعلي' : '3D Scene'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleViewMode('2d')}
              className={`min-h-[30px] px-2.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === '2d'
                  ? 'bg-sky-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isAr ? '2D سريع' : 'Fast 2D'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5">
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

      {/* Main 3D / 2D Viewport + Optional Slide-Over Room Drawer */}
      <div className="relative flex flex-col lg:flex-row min-h-[450px] bg-[radial-gradient(circle_at_center,rgba(30,41,59,0.22)_0%,#090D14_75%)]">
        {viewMode === '3d' ? (
          <div className="flex-1 relative overflow-hidden">
            <FiveRooms3DScene
              rooms={roomsState}
              pulses={pulses}
              selectedRoomId={selectedRoomId}
              onSelectRoom={(agent) => setSelectedRoomId(agent)}
              lang={lang}
            />
          </div>
        ) : (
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
                  const hasPulse = pulses.some(
                    (p) =>
                      (p.from === 'supervisor' && p.to === room.id) ||
                      (p.from === room.id && p.to === 'supervisor'),
                  );
                  return (
                    <g key={`conduit-${room.id}`}>
                      <line
                        x1={supervisorGeo.cx}
                        y1={supervisorGeo.cy}
                        x2={room.cx}
                        y2={room.cy}
                        stroke={hasRoomErr ? '#fb7185' : isLive || hasPulse ? room.accent : 'rgba(148,163,184,0.22)'}
                        strokeWidth={selectedRoomId === room.id || hasPulse ? 2.8 : 1.8}
                        strokeOpacity={isLive || hasRoomErr || hasPulse ? 0.72 : 0.35}
                        strokeDasharray={dockMode === 'live' && (isLive || hasPulse) ? '6 4' : undefined}
                      />
                      <circle
                        cx={(supervisorGeo.cx + room.cx) / 2}
                        cy={(supervisorGeo.cy + room.cy) / 2}
                        r={hasPulse ? '4.5' : '3.5'}
                        fill={hasRoomErr ? '#fb7185' : isLive || hasPulse ? room.accent : '#475569'}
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
                  const liveNode = roomsState.find((r) => r.agent === room.id);
                  const agentRec = agents.find((a) => a.builtInChannel === room.id);
                  const roleDef = CHANNEL_ROLE_DEFINITIONS[room.id];
                  const title = agentRec?.name || (isAr ? roleDef.titleAr : roleDef.titleEn);
                  const roomOpenIssues = openIssues.filter(
                    (i) => i.assignedTargetChannel === room.id,
                  ).length;
                  const isSelected = selectedRoomId === room.id;
                  const isPaused = agentRec?.status === 'paused';
                  const nodeStatus = liveNode?.status || 'idle';
                  const isActive = stats.active > 0 && !isPaused;
                  const statusColor = isPaused
                    ? '#94a3b8'
                    : nodeStatus === 'alert'
                      ? '#fb7185'
                      : nodeStatus === 'working'
                        ? '#34d399'
                        : nodeStatus === 'meeting'
                          ? '#fbbf24'
                          : isActive
                            ? '#34d399'
                            : '#64748b';
                  const statusLabel = isPaused
                    ? isAr
                      ? 'متوقف'
                      : 'PAUSED'
                    : nodeStatus === 'alert'
                      ? isAr
                        ? `تنبيه (${roomOpenIssues || stats.errors})`
                        : `ALERT (${roomOpenIssues || stats.errors})`
                      : nodeStatus === 'working'
                        ? isAr
                          ? 'يعمل الآن'
                          : 'WORKING'
                        : nodeStatus === 'meeting'
                          ? isAr
                            ? 'اجتماع'
                            : 'MEETING'
                          : isActive
                            ? isAr
                              ? `نشط (${stats.active})`
                              : `ACTIVE (${stats.active})`
                            : isAr
                              ? 'خادم / جاهز'
                              : 'IDLE';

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
                        <text
                          x="0"
                          y="2"
                          textAnchor="middle"
                          fill={statusColor}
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
        )}

        {/* Interactive Slide-Over Room Detail Drawer with Direct Chat & Meeting Trigger */}
        {selectedRoomId && selectedRoomGeo && (
          <aside
            data-testid={`blueprint-room-drawer-${selectedRoomId}`}
            className="w-full lg:w-[390px] shrink-0 border-t lg:border-t-0 lg:border-s border-white/10 bg-[#0B1018]/98 p-4 flex flex-col justify-between gap-4 max-h-[520px] overflow-y-auto select-text"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono text-slate-400">
                      {selectedRoomGeo.code} · {selectedRoomId}
                    </span>
                    {selectedRoomNode && (
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                          getRoomStatusBadge(selectedRoomNode.status, isAr).className
                        }`}
                      >
                        {getRoomStatusBadge(selectedRoomNode.status, isAr).label}
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-white truncate">
                    {selectedRoomAgent?.name ||
                      (isAr
                        ? CHANNEL_ROLE_DEFINITIONS[selectedRoomId].titleAr
                        : CHANNEL_ROLE_DEFINITIONS[selectedRoomId].titleEn)}
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {selectedRoomNode?.currentTask ||
                      selectedRoomAgent?.roleDescription ||
                      (isAr
                        ? CHANNEL_ROLE_DEFINITIONS[selectedRoomId].jobAr
                        : CHANNEL_ROLE_DEFINITIONS[selectedRoomId].jobEn)}
                  </p>
                  {selectedRoomNode?.lastOutputSummary && (
                    <div className="text-[11px] text-slate-400 pt-0.5">
                      <span className="font-semibold text-slate-200">
                        {isAr ? 'آخر مخرج:' : 'Latest output:'}
                      </span>{' '}
                      {selectedRoomNode.lastOutputSummary}
                    </div>
                  )}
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

              {/* Direct Chat Inside Room */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-sky-300 flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5" />
                    <span>
                      {isAr ? 'محادثة وتوجيه مباشر داخل الغرفة' : 'Direct Room Chat & Command'}
                    </span>
                  </span>
                </div>

                <div className="rounded-xl border border-white/10 bg-slate-950/85 p-2.5 space-y-2 max-h-[165px] overflow-y-auto">
                  {selectedRoomLogs.length === 0 ? (
                    <p className="text-[11px] text-slate-500 text-center py-2">
                      {isAr
                        ? 'أرسل توجيهاً أو سؤالاً للوكيل هنا؛ يُحفظ السجل وتتحرك النبضة فوراً.'
                        : 'Send a direct message or task here; history is saved and updates room status.'}
                    </p>
                  ) : (
                    selectedRoomLogs.map((entry) => {
                      const isUserMsg = entry.entryType === 'chat_user';
                      return (
                        <div
                          key={entry.id}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed ${
                            isUserMsg
                              ? 'bg-sky-500/15 border border-sky-500/25 text-sky-100'
                              : entry.status === 'error'
                                ? 'bg-rose-500/15 border border-rose-500/25 text-rose-200'
                                : 'bg-slate-900 border border-white/10 text-slate-200'
                          }`}
                        >
                          <div className="font-semibold text-[10px] text-slate-400 mb-0.5">
                            {isUserMsg ? (isAr ? 'الإدارة' : 'Admin') : entry.agentName}
                          </div>
                          <div className="whitespace-pre-wrap break-words">
                            {entry.content || entry.summary}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {directChatError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                    {directChatError}
                  </div>
                )}

                <form onSubmit={(e) => void handleSendDirectChat(e)} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    data-testid="room-direct-chat-input"
                    value={directChatInput}
                    onChange={(e) => setDirectChatInput(e.target.value)}
                    disabled={directChatBusy}
                    placeholder={
                      isAr
                        ? 'وجّه الوكيل أو اسأله مباشرة...'
                        : 'Message or instruct this room agent...'
                    }
                    className="min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={directChatBusy || !directChatInput.trim()}
                    className="min-h-[34px] px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {directChatBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{isAr ? 'إرسال' : 'Send'}</span>
                  </button>
                </form>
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
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
                    {isAr
                      ? 'لا يوجد مفتاح مخصص مضاف لهذا القسم بعد (يعتمد على خادم Gemini أو الاحتياط عند الحاجة).'
                      : 'No isolated API key configured yet (uses server fallback when needed).'}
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

              {/* Active Guardrails */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {isAr
                      ? `قواعد الحماية المطبقة (${activeGuardrailRules.length})`
                      : `Enforced Guardrails (${activeGuardrailRules.length})`}
                  </span>
                </div>
                <div className="rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 space-y-1 text-[11px] text-slate-300">
                  {activeGuardrailRules.slice(0, 2).map((r) => (
                    <div key={r.id} className="truncate">
                      · {r.title}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Room Drawer Action Footer */}
            <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
              <button
                type="button"
                data-testid="room-open-meeting-btn"
                onClick={handleOpenRoomMeeting}
                className="w-full min-h-[40px] px-4 rounded-xl bg-violet-500 hover:bg-violet-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageSquareMore className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'فتح غرفة الاجتماع (AI Meeting Room)' : 'Open AI Meeting Room'}</span>
              </button>

              <button
                type="button"
                data-testid={`jump-to-keys-${selectedRoomId}`}
                onClick={() => onJumpToAgentKeys(selectedRoomId)}
                className="w-full min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'انتقال لمفاتيح القسم' : 'Go to Section Keys'}</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>

              {onJumpToWorkspace && (
                <button
                  type="button"
                  onClick={onJumpToWorkspace}
                  className="w-full min-h-[36px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5 shrink-0 text-teal-300" />
                  <span>{isAr ? 'فتح مساحة محادثة الوكلاء الكاملة' : 'Open Full AI Workspace'}</span>
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Live Pipeline Transfer Pulses Strip */}
      <div className="px-4 py-2 border-t border-white/10 bg-[#080c12] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-bold text-sky-300 shrink-0">
            {isAr ? 'نبضات الربط الحية:' : 'Live Pipeline Pulses:'}
          </span>
          {pulses.length === 0 ? (
            <span className="text-slate-500">
              {isAr
                ? 'لا توجد نبضات حديثة — تبدأ تلقائياً عند فحص الأعطال أو إرسال توجيه لأي غرفة.'
                : 'No recent transfers — pulses appear automatically when tasks or failovers move across rooms.'}
            </span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {pulses.slice(0, 3).map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-slate-900/90 px-2 py-0.5 text-slate-300"
                >
                  <span className="font-mono text-amber-300">{p.from}</span>
                  <span aria-hidden="true">→</span>
                  <span className="font-mono text-emerald-300">{p.to}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[160px] text-slate-400">{p.label}</span>
                </span>
              ))}
            </div>
          )}
        </div>
        {pulses.length > 0 && (
          <button
            type="button"
            onClick={clearRoomTransferPulses}
            className="text-[11px] text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            {isAr ? 'مسح السجل' : 'Clear'}
          </button>
        )}
      </div>

      {/* Bottom Dock Toolbar (for 2D quick controls + room directory) */}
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

        {/* Blueprint 2D Zoom Controls (shown in 2D mode) */}
        {viewMode === '2d' && (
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
        )}
      </div>

      {/* Inline AI Meeting Room triggered directly from any 3D/2D Room */}
      {activeMeetingIssue && (
        <AiMeetingRoomPanel
          issue={activeMeetingIssue}
          lang={lang}
          onClose={() => setActiveMeetingIssue(null)}
          onIssueUpdated={(updated) => setIssues(updated)}
        />
      )}
    </div>
  );
};
