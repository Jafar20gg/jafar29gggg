import type { GameDefinition, PlatformLocale } from '../types';
import {
  GlobalAppConfig,
  GlobalAppSectionsConfig,
  GlobalAppSwitchKey,
} from './appConfigService';
import { loadOwnerGeminiKey } from './staticDataService';
import { isStaticHostingEnvironment } from './geminiAdminService';

export interface AdminAiConfigPatch {
  switches?: Partial<Record<GlobalAppSwitchKey, boolean>>;
  sections?: Partial<GlobalAppSectionsConfig>;
  disableGameIds?: string[];
  enableGameIds?: string[];
  cleanMapPreset?: boolean;
}

export interface AdminAiAssistantResponse {
  mode: 'apply_config' | 'code_prompt' | 'answer';
  summaryAr: string;
  summaryEn: string;
  configPatch?: AdminAiConfigPatch;
  aiStudioPrompt?: string;
}

const VALID_SWITCH_KEYS: readonly GlobalAppSwitchKey[] = [
  'aiToolsEnabled',
  'filterBarEnabled',
  'routesAndLayersEnabled',
  'mapQuickMenuEnabled',
  'bottomQuickDockEnabled',
  'topSearchBarEnabled',
];

const VALID_SECTION_KEYS: readonly (keyof GlobalAppSectionsConfig)[] = [
  'secretsTab',
  'settingsTab',
  'newsTab',
  'qaTab',
  'landingNews',
  'landingCatalog',
  'landingAds',
];

function sanitizeConfigPatch(raw: unknown): AdminAiConfigPatch | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const patch: AdminAiConfigPatch = {};

  if (typeof r.cleanMapPreset === 'boolean') {
    patch.cleanMapPreset = r.cleanMapPreset;
  }

  if (r.switches && typeof r.switches === 'object') {
    const sw: Partial<Record<GlobalAppSwitchKey, boolean>> = {};
    for (const k of VALID_SWITCH_KEYS) {
      const val = (r.switches as Record<string, unknown>)[k];
      if (typeof val === 'boolean') sw[k] = val;
    }
    if (Object.keys(sw).length > 0) patch.switches = sw;
  }

  if (r.sections && typeof r.sections === 'object') {
    const sec: Partial<GlobalAppSectionsConfig> = {};
    for (const k of VALID_SECTION_KEYS) {
      const val = (r.sections as Record<string, unknown>)[k];
      if (typeof val === 'boolean') sec[k] = val;
    }
    if (Object.keys(sec).length > 0) patch.sections = sec;
  }

  if (Array.isArray(r.disableGameIds)) {
    patch.disableGameIds = r.disableGameIds
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((s) => s.trim().slice(0, 40));
  }
  if (Array.isArray(r.enableGameIds)) {
    patch.enableGameIds = r.enableGameIds
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((s) => s.trim().slice(0, 40));
  }

  return Object.keys(patch).length > 0 ? patch : undefined;
}

export function applyAiPatchToGlobalConfig(
  current: GlobalAppConfig,
  patch: AdminAiConfigPatch,
): GlobalAppConfig {
  let next: GlobalAppConfig = {
    ...current,
    sections: { ...current.sections },
    disabledGameIds: [...current.disabledGameIds],
    disabledMapKeys: [...current.disabledMapKeys],
    switchDocs: { ...current.switchDocs },
  };

  if (patch.cleanMapPreset) {
    next = {
      ...next,
      aiToolsEnabled: false,
      filterBarEnabled: false,
      routesAndLayersEnabled: false,
      mapQuickMenuEnabled: false,
      bottomQuickDockEnabled: false,
    };
  }

  if (patch.switches) {
    next = { ...next, ...patch.switches };
  }

  if (patch.sections) {
    next = {
      ...next,
      sections: { ...next.sections, ...patch.sections },
    };
  }

  if (patch.disableGameIds?.length) {
    const set = new Set(next.disabledGameIds);
    patch.disableGameIds.forEach((id) => set.add(id));
    next.disabledGameIds = Array.from(set);
  }

  if (patch.enableGameIds?.length) {
    const enableSet = new Set(patch.enableGameIds);
    next.disabledGameIds = next.disabledGameIds.filter((id) => !enableSet.has(id));
  }

  return next;
}

export async function runAdminAiAssistantPrompt(params: {
  prompt: string;
  config: GlobalAppConfig;
  games: GameDefinition[];
  lang: PlatformLocale;
}): Promise<AdminAiAssistantResponse> {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error(
      params.lang === 'ar' ? 'اكتب طلبك للمساعد أولاً.' : 'Enter a prompt first.',
    );
  }

  const platformSummary = JSON.stringify({
    switches: {
      aiToolsEnabled: params.config.aiToolsEnabled,
      filterBarEnabled: params.config.filterBarEnabled,
      routesAndLayersEnabled: params.config.routesAndLayersEnabled,
      mapQuickMenuEnabled: params.config.mapQuickMenuEnabled,
      bottomQuickDockEnabled: params.config.bottomQuickDockEnabled,
      topSearchBarEnabled: params.config.topSearchBarEnabled,
    },
    sections: params.config.sections,
    disabledGameIds: params.config.disabledGameIds,
    availableGames: params.games.map((g) => ({ id: g.id, name: g.name, nameAr: g.nameAr })),
  });

  const roleDescription = [
    'You are the Platform Admin Room Control Assistant.',
    'Decide whether the admin request can be applied immediately via GlobalAppConfig switches/sections/games OR whether it requires code/UI layout modifications in AI Studio.',
    'Return STRICT JSON matching this TypeScript interface:',
    '{ "mode": "apply_config" | "code_prompt" | "answer", "summaryAr": string, "summaryEn": string, "configPatch"?: { "cleanMapPreset"?: boolean, "switches"?: { "aiToolsEnabled"?: boolean, "filterBarEnabled"?: boolean, "routesAndLayersEnabled"?: boolean, "mapQuickMenuEnabled"?: boolean, "bottomQuickDockEnabled"?: boolean, "topSearchBarEnabled"?: boolean }, "sections"?: { "secretsTab"?: boolean, "settingsTab"?: boolean, "newsTab"?: boolean, "qaTab"?: boolean, "landingNews"?: boolean, "landingCatalog"?: boolean, "landingAds"?: boolean }, "disableGameIds"?: string[], "enableGameIds"?: string[] }, "aiStudioPrompt"?: string }',
    'Rules:',
    '- If the request toggles switches, filters, routes, AI tools visibility, bottom dock, sections, or hiding/showing games -> mode MUST be "apply_config" with concrete configPatch.',
    '- If the request asks to redesign UI components, add new React pages, edit styles, or fix source code bugs -> mode MUST be "code_prompt" and provide a clear, detailed ready-to-paste prompt in "aiStudioPrompt".',
    '- NEVER propose modifying or disabling arma_reforger ballistics logic.',
  ].join('\n');

  let serverReply = '';
  let serverError = '';
  let serverCode = '';

  if (!isStaticHostingEnvironment()) {
    try {
      const res = await fetch('/api/ai-agents/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentName: 'Admin Room Assistant',
          roleDescription,
          domainScope: 'admin_control_center',
          message: cleanPrompt,
          platformSummary,
          lang: params.lang === 'ar' ? 'ar' : 'en',
          jsonOutput: true,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          error?: string;
          code?: string;
        };
        if (res.ok && data.reply) {
          serverReply = data.reply;
        } else {
          serverError = data.error || '';
          serverCode = data.code || '';
        }
      }
    } catch {
      // Fall through to browser owner Gemini key if available
    }
  }

  if (serverReply) {
    return parseAssistantJsonReply(serverReply, cleanPrompt);
  }

  const browserKey = loadOwnerGeminiKey().trim();
  if (browserKey) {
    const directRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(browserKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: `${roleDescription}\nContext:\n${platformSummary}` }] },
          contents: [{ role: 'user', parts: [{ text: cleanPrompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      },
    );
    if (directRes.ok) {
      const directJson = (await directRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const txt = directJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (txt) {
        return parseAssistantJsonReply(txt, cleanPrompt);
      }
    }
  }

  throw new Error(
    serverError ||
      (serverCode === 'MISSING_SERVER_KEY'
        ? params.lang === 'ar'
          ? 'يرجى إضافة مفتاح Gemini في لوحة المفاتيح أو إعدادات الخادم أولاً.'
          : 'Please add a Gemini API key in Keys or server settings first.'
        : params.lang === 'ar'
          ? 'تعذر الاتصال بمساعد Gemini حالياً.'
          : 'Could not reach Gemini assistant right now.'),
  );
}

function parseAssistantJsonReply(
  rawText: string,
  originalPrompt: string,
): AdminAiAssistantResponse {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned) as Record<string, unknown>;
  const mode =
    parsed.mode === 'apply_config' || parsed.mode === 'code_prompt'
      ? parsed.mode
      : 'answer';

  const patch = sanitizeConfigPatch(parsed.configPatch);
  const aiStudioPrompt =
    typeof parsed.aiStudioPrompt === 'string' && parsed.aiStudioPrompt.trim()
      ? parsed.aiStudioPrompt.trim()
      : mode === 'code_prompt'
        ? originalPrompt
        : undefined;

  return {
    mode: patch ? 'apply_config' : mode,
    summaryAr:
      typeof parsed.summaryAr === 'string' && parsed.summaryAr.trim()
        ? parsed.summaryAr.trim()
        : 'تم تجهيز النتيجة.',
    summaryEn:
      typeof parsed.summaryEn === 'string' && parsed.summaryEn.trim()
        ? parsed.summaryEn.trim()
        : 'Result ready.',
    ...(patch ? { configPatch: patch } : {}),
    ...(aiStudioPrompt ? { aiStudioPrompt } : {}),
  };
}
