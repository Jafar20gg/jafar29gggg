import { GoogleGenAI, Type } from '@google/genai';
import {
  CommunityMarkerCategory,
  CommunityMarkerRecord,
  ExploreMapConfig,
  GameDefinition,
  GameSecretGuide,
  GameSettingEntry,
  ModerationStatus,
  PlatformLocale,
} from '../types';
import { generateContentWithResilientRetry } from './geminiAdminService';
import { recordExternalAiActivity } from './aiWorkspaceService';
import {
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';

const GEMINI_FREE_MODEL = 'gemini-4-hydrogen';
const RATE_LIMIT_KEY = 'multigame_visitor_submit_timestamps_v1';

const ALLOWED_CATEGORIES: readonly CommunityMarkerCategory[] = [
  'secret',
  'treasure',
  'mystery',
  'rare_vehicle',
  'weapon',
  'container_poi',
];

export interface RuleModerationDecision {
  decision: ModerationStatus;
  reason: string;
  duplicateOfId?: string;
}

const SPAM_LINK_PATTERN = /(https?:\/\/|t\.me\/|discord\.gg\/|bit\.ly\/|tinyurl\.com)/i;

function normalizeWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2),
  );
}

function jaccardSimilarity(a: string, b: string): number {
  const sa = normalizeWords(a);
  const sb = normalizeWords(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  sa.forEach((w) => {
    if (sb.has(w)) inter += 1;
  });
  return inter / (sa.size + sb.size - inter);
}

/**
 * Enforces browser anti-spam rate limiting (max 4 submissions per 60 seconds).
 */
export function checkBrowserSubmissionRateLimit(
  maxPerWindow = 4,
  windowMs = 60_000,
): { allowed: boolean; retryAfterSec: number } {
  try {
    if (typeof localStorage === 'undefined') return { allowed: true, retryAfterSec: 0 };
    const now = Date.now();
    const raw = localStorage.getItem(RATE_LIMIT_KEY);
    const list: number[] = raw ? JSON.parse(raw) : [];
    const recent = (Array.isArray(list) ? list : []).filter(
      (t) => typeof t === 'number' && now - t < windowMs,
    );
    if (recent.length >= maxPerWindow) {
      const oldest = recent[0] || now;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
      };
    }
    recent.push(now);
    localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(recent));
    return { allowed: true, retryAfterSec: 0 };
  } catch {
    return { allowed: true, retryAfterSec: 0 };
  }
}

/**
 * Deterministic pre-publication rule moderator for visitor submissions.
 * Checks coordinate bounds, spatial+semantic duplication, spam patterns, and content quality.
 */
export function evaluateMarkerSubmissionRules(
  candidate: {
    title: string;
    description: string;
    accessGuide?: string;
    x: number;
    z: number;
    category: CommunityMarkerCategory;
  },
  existingMarkers: CommunityMarkerRecord[],
  mapConfig: Pick<ExploreMapConfig, 'coordWidth' | 'coordHeight'>,
): RuleModerationDecision {
  const title = candidate.title.trim();
  const description = candidate.description.trim();
  const guide = (candidate.accessGuide || '').trim();
  const maxW = Math.max(100, mapConfig.coordWidth || 8000);
  const maxH = Math.max(100, mapConfig.coordHeight || 8000);

  if (
    !Number.isFinite(candidate.x) ||
    !Number.isFinite(candidate.z) ||
    candidate.x < 0 ||
    candidate.z < 0 ||
    candidate.x > maxW ||
    candidate.z > maxH
  ) {
    return {
      decision: 'rejected',
      reason: 'Coordinates fall outside playable map boundaries.',
    };
  }

  if (title.length < 3) {
    return {
      decision: 'rejected',
      reason: 'Location title is too short to be informative.',
    };
  }

  // Detect repeating gibberish like "aaaaaa" or "123123123"
  if (/(.)\1{5,}/.test(title) || /(.)\1{7,}/.test(description)) {
    return {
      decision: 'rejected',
      reason: 'Submission flagged as repetitive spam text.',
    };
  }

  if (SPAM_LINK_PATTERN.test(title) || SPAM_LINK_PATTERN.test(description) || SPAM_LINK_PATTERN.test(guide)) {
    return {
      decision: 'rejected',
      reason: 'External promotional links are not allowed inside location notes.',
    };
  }

  // Spatial + semantic duplicate guard
  const proximityThreshold = Math.max(45, Math.min(maxW, maxH) * 0.025);
  for (const m of existingMarkers) {
    const dist = Math.hypot(m.x - candidate.x, m.z - candidate.z);
    if (dist <= proximityThreshold) {
      const sim = jaccardSimilarity(title, m.title);
      if (sim >= 0.45 || title.toLowerCase() === m.title.trim().toLowerCase()) {
        return {
          decision: 'rejected',
          reason: `Duplicate of existing spot "${m.title}".`,
          duplicateOfId: m.id,
        };
      }
    }
  }

  // Borderline margin (outer 1.5% edge) or empty description -> pending owner review
  const edgeX = maxW * 0.015;
  const edgeZ = maxH * 0.015;
  if (
    candidate.x < edgeX ||
    candidate.z < edgeZ ||
    candidate.x > maxW - edgeX ||
    candidate.z > maxH - edgeZ ||
    description.length < 6
  ) {
    return {
      decision: 'pending_review',
      reason: 'Near map edge or brief description — queued for owner/AI verification.',
    };
  }

  return {
    decision: 'verified',
    reason: 'Passed automated coordinate, duplicate, and content checks.',
  };
}

export interface GeminiMarkerAuditItem {
  id: string;
  status: ModerationStatus;
  reason: string;
  category: CommunityMarkerCategory;
  localizedTitle: Record<PlatformLocale, string>;
  localizedDescription: Record<PlatformLocale, string>;
}

/**
 * Owner-triggered Gemini 4 Hydrogen batch audit & 5-language translation
 * for pending community markers.
 */
export async function auditMarkersWithGemini(params: {
  apiKey?: string;
  gameName: string;
  coordWidth: number;
  coordHeight: number;
  markers: CommunityMarkerRecord[];
}): Promise<GeminiMarkerAuditItem[]> {
  const targets = params.markers.slice(0, 12);
  if (targets.length === 0) return [];

  const payload = targets.map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    accessGuide: m.accessGuide || '',
    category: m.category,
    x: m.x,
    z: m.z,
  }));

  const promptText = [
    `You are the automated quality moderator for "${params.gameName}" (map bounds x: 0..${params.coordWidth}, z: 0..${params.coordHeight}).`,
    `Evaluate each submitted map location below for plausibility, non-spam relevance to "${params.gameName}", valid bounds, and assign the best category.`,
    `Translate each title and short description into ALL 5 languages: ar, en, fr, es, tr.`,
    `Return strict JSON matching {"results": [...]}.`,
    `Submissions JSON:\n${JSON.stringify(payload)}`,
  ].join('\n');

  const { result, accountUsed } = await runChannelWithServerFallback('data_secrets', promptText, {
    model: GEMINI_FREE_MODEL,
    apiKeyOverride: params.apiKey,
    allowLegacyFallback: true,
    allowServerFallback: true,
    jsonOutput: true,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        results: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              status: {
                type: Type.STRING,
                enum: ['verified', 'pending_review', 'rejected'],
              },
              reason: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['secret', 'treasure', 'mystery', 'rare_vehicle', 'weapon', 'container_poi'],
              },
              localizedTitle: {
                type: Type.OBJECT,
                properties: {
                  ar: { type: Type.STRING },
                  en: { type: Type.STRING },
                  fr: { type: Type.STRING },
                  es: { type: Type.STRING },
                  tr: { type: Type.STRING },
                },
                required: ['ar', 'en', 'fr', 'es', 'tr'],
              },
              localizedDescription: {
                type: Type.OBJECT,
                properties: {
                  ar: { type: Type.STRING },
                  en: { type: Type.STRING },
                  fr: { type: Type.STRING },
                  es: { type: Type.STRING },
                  tr: { type: Type.STRING },
                },
                required: ['ar', 'en', 'fr', 'es', 'tr'],
              },
            },
            required: ['id', 'status', 'reason', 'category', 'localizedTitle', 'localizedDescription'],
          },
        },
      },
      required: ['results'],
    },
  });

  const parsed = JSON.parse(stripJsonCodeFence(result || '{}')) as {
    results?: Array<Partial<GeminiMarkerAuditItem>>;
  };
  const out: GeminiMarkerAuditItem[] = (parsed.results || [])
    .filter((r): r is GeminiMarkerAuditItem => Boolean(r && r.id))
    .map((r) => ({
      id: String(r.id),
      status: (r.status === 'verified' || r.status === 'rejected'
        ? r.status
        : 'pending_review') as ModerationStatus,
      reason: typeof r.reason === 'string' ? r.reason.slice(0, 180) : 'Audited by Gemini',
      category: ALLOWED_CATEGORIES.includes(r.category as CommunityMarkerCategory)
        ? (r.category as CommunityMarkerCategory)
        : 'secret',
      localizedTitle: r.localizedTitle as Record<PlatformLocale, string>,
      localizedDescription: r.localizedDescription as Record<PlatformLocale, string>,
    }));

  recordExternalAiActivity({
    agentChannel: 'data_secrets',
    summary: `تدقيق وترجمة ${out.length} علامة للعبة ${params.gameName} (${accountUsed})`,
    content: out.map((x) => `${x.id}: ${x.status}`).join(' · '),
    status: 'completed',
  });
  return out;
}

/**
 * Generates an accurate curated Q&A answer for a community question via auto_coding channel.
 */
export async function draftQuestionAnswerWithGemini(params: {
  apiKey?: string;
  gameName: string;
  question: string;
  locale: PlatformLocale;
}): Promise<string> {
  const langName =
    params.locale === 'ar'
      ? 'Arabic'
      : params.locale === 'fr'
      ? 'French'
      : params.locale === 'es'
      ? 'Spanish'
      : params.locale === 'tr'
      ? 'Turkish'
      : 'English';

  const { result, accountUsed } = await runChannelWithServerFallback(
    'auto_coding',
    `You are a concise, helpful veteran player guide for "${params.gameName}". Answer the following player question clearly in ${langName} (max 3 short sentences, actionable and accurate):\nQuestion: ${params.question}`,
    {
      model: GEMINI_FREE_MODEL,
      apiKeyOverride: params.apiKey,
      allowLegacyFallback: true,
      allowServerFallback: true,
      jsonOutput: false,
      lang: params.locale === 'ar' ? 'ar' : 'en',
    },
  );

  const text = result.trim();
  if (!text) throw new Error('Gemini returned an empty answer.');
  recordExternalAiActivity({
    agentChannel: 'auto_coding',
    summary: `رد على سؤال في ${params.gameName} (${accountUsed})`,
    content: `${params.question.slice(0, 90)} -> ${text.slice(0, 180)}`,
    status: 'completed',
  });
  return text.slice(0, 900);
}

/**
 * One-click Gemini game portal generator for Admins adding any new game (routed via data_secrets).
 */
export async function generateGamePortalWithGemini(params: {
  apiKey?: string;
  gameTitle: string;
}): Promise<{
  game: Omit<GameDefinition, 'isBuiltIn' | 'authorUid' | 'sortOrder'>;
  secrets: GameSecretGuide[];
  settingsGuide: GameSettingEntry[];
}> {
  const slug =
    params.gameTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32) || `game_${Date.now().toString(36)}`;

  const promptText = [
    `Create a structured game portal dataset for the video game "${params.gameTitle}".`,
    `Include concise English and Arabic descriptions, an appropriate hex accentColor, 3 famous exploration secrets (map coords in 0..8000), and 3 optimization settings with presets for max_fps, best_visuals, console, and low_spec.`,
    `Return valid JSON matching the schema.`,
  ].join('\n');

  const { result, accountUsed } = await runChannelWithServerFallback('data_secrets', promptText, {
    model: GEMINI_FREE_MODEL,
    apiKeyOverride: params.apiKey,
    allowLegacyFallback: true,
    allowServerFallback: true,
    jsonOutput: true,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        shortName: { type: Type.STRING },
        badgeText: { type: Type.STRING },
        description: { type: Type.STRING },
        descriptionAr: { type: Type.STRING },
        accentColor: { type: Type.STRING },
        genre: { type: Type.STRING, enum: ['open_world', 'action_rpg', 'survival_classic'] },
        secrets: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              titleAr: { type: Type.STRING },
              description: { type: Type.STRING },
              descriptionAr: { type: Type.STRING },
              unlockSteps: { type: Type.STRING },
              unlockStepsAr: { type: Type.STRING },
              difficulty: { type: Type.STRING, enum: ['easy', 'medium', 'hard'] },
              category: {
                type: Type.STRING,
                enum: ['secret', 'treasure', 'mystery', 'rare_vehicle', 'weapon', 'container_poi'],
              },
              x: { type: Type.NUMBER },
              z: { type: Type.NUMBER },
            },
            required: ['title', 'titleAr', 'description', 'descriptionAr', 'unlockSteps', 'unlockStepsAr', 'difficulty', 'category', 'x', 'z'],
          },
        },
        settingsGuide: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              group: { type: Type.STRING, enum: ['graphics', 'sensitivity', 'audio', 'controls'] },
              label: { type: Type.STRING },
              labelAr: { type: Type.STRING },
              explanation: { type: Type.STRING },
              explanationAr: { type: Type.STRING },
              max_fps: { type: Type.STRING },
              best_visuals: { type: Type.STRING },
              console: { type: Type.STRING },
              low_spec: { type: Type.STRING },
            },
            required: ['group', 'label', 'labelAr', 'explanation', 'explanationAr', 'max_fps', 'best_visuals', 'console', 'low_spec'],
          },
        },
      },
      required: ['shortName', 'badgeText', 'description', 'descriptionAr', 'accentColor', 'genre', 'secrets', 'settingsGuide'],
    },
  });

  const raw = JSON.parse(stripJsonCodeFence(result || '{}')) as Record<string, unknown>;
  const safeHex =
    typeof raw.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accentColor)
      ? raw.accentColor
      : '#fbbf24';

  const secrets: GameSecretGuide[] = (Array.isArray(raw.secrets) ? raw.secrets : [])
    .slice(0, 6)
    .map((s: Record<string, unknown>, idx: number) => ({
      id: `${slug}_sec_${idx + 1}`,
      title: String(s.title || `Secret ${idx + 1}`),
      titleAr: String(s.titleAr || s.title || `سر ${idx + 1}`),
      description: String(s.description || ''),
      descriptionAr: String(s.descriptionAr || s.description || ''),
      unlockSteps: String(s.unlockSteps || ''),
      unlockStepsAr: String(s.unlockStepsAr || s.unlockSteps || ''),
      difficulty: s.difficulty === 'easy' || s.difficulty === 'hard' ? s.difficulty : 'medium',
      category: ALLOWED_CATEGORIES.includes(s.category as CommunityMarkerCategory)
        ? (s.category as CommunityMarkerCategory)
        : 'secret',
      mapId: `${slug}_world`,
      x: Math.max(200, Math.min(7800, Number(s.x) || 4000)),
      z: Math.max(200, Math.min(7800, Number(s.z) || 4000)),
      verified: true,
    }));

  const settingsGuide: GameSettingEntry[] = (Array.isArray(raw.settingsGuide) ? raw.settingsGuide : [])
    .slice(0, 8)
    .map((st: Record<string, unknown>, idx: number) => ({
      id: `${slug}_set_${idx + 1}`,
      group:
        st.group === 'sensitivity' || st.group === 'audio' || st.group === 'controls'
          ? st.group
          : 'graphics',
      label: String(st.label || 'Setting'),
      labelAr: String(st.labelAr || st.label || 'إعداد'),
      explanation: String(st.explanation || ''),
      explanationAr: String(st.explanationAr || st.explanation || ''),
      presets: {
        max_fps: String(st.max_fps || 'Medium / Off'),
        best_visuals: String(st.best_visuals || 'Ultra'),
        console: String(st.console || 'Performance 60 FPS'),
        low_spec: String(st.low_spec || 'Low'),
      },
    }));

  const genre =
    raw.genre === 'action_rpg' || raw.genre === 'survival_classic'
      ? raw.genre
      : 'open_world';

  recordExternalAiActivity({
    agentChannel: 'data_secrets',
    summary: `إنشاء بوابة لعبة "${params.gameTitle.trim()}" (${secrets.length} أسرار) (${accountUsed})`,
    content: String(raw.descriptionAr || raw.description || params.gameTitle),
    status: 'completed',
  });

  return {
    game: {
      id: slug,
      name: params.gameTitle.trim(),
      nameAr: params.gameTitle.trim(),
      shortName: String(raw.shortName || params.gameTitle.trim()).slice(0, 24),
      badgeText: String(raw.badgeText || 'Atlas').slice(0, 20),
      description: String(raw.description || '').slice(0, 280),
      descriptionAr: String(raw.descriptionAr || '').slice(0, 280),
      accentColor: safeHex,
      themePreset: 'auto',
      genre,
      mode: 'community_explore',
      storageNamespace: `game_${slug}`,
      maps: [
        {
          gameId: slug,
          mapId: `${slug}_world`,
          name: `${params.gameTitle.trim()} World Map`,
          nameAr: `خريطة ${params.gameTitle.trim()}`,
          sourceType: 'image_url',
          imageUrl:
            genre === 'action_rpg'
              ? './assets/maps/medieval_continent.jpg'
              : './assets/maps/urban_grid.jpg',
          sourceUrl:
            genre === 'action_rpg'
              ? './assets/maps/medieval_continent.jpg'
              : './assets/maps/urban_grid.jpg',
          coordWidth: 8000,
          coordHeight: 6000,
          description: `Interactive world map for ${params.gameTitle.trim()}.`,
          descriptionAr: `خريطة استكشاف تفاعلية للعبة ${params.gameTitle.trim()}.`,
        },
      ],
      secrets,
      settingsGuide,
    },
    secrets,
    settingsGuide,
  };
}
