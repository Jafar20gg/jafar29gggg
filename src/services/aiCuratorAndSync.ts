import { GoogleGenAI, Type } from '@google/genai';
import type { GameNewsItem, NewsCategory } from '../types';
import { generateContentWithResilientRetry } from './geminiAdminService';
import { publishRepoFilesAtomically } from './githubSyncService';
import type { SecretMarker } from './silentMapImporter';
import { normalizeNewsItem } from './staticDataService';
import { recordExternalAiActivity } from './aiWorkspaceService';
import {
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';

const GEMINI_FREE_MODEL = 'gemini-4-hydrogen';

export interface ShortNewsHeadline {
  id: string;
  gameId: string;
  headlineAr: string;
  headlineEn: string;
  publishedAt: string;
  category: 'update' | 'secret_found' | 'vehicle_drop' | 'patch';
}

export interface GitHubPatCheckResult {
  valid: boolean;
  normalized: string;
  wasNormalizedFromCaseTypo: boolean;
  error?: string;
}

/**
 * Validates and normalizes a GitHub PAT from the Owner Vault.
 * Catches accidental leading uppercase typos (e.g. `Ghp_...` -> `ghp_...`)
 * and strips whitespace without ever hardcoding credentials in source code.
 */
export function validateAndNormalizeGitHubPat(rawToken: string): GitHubPatCheckResult {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      wasNormalizedFromCaseTypo: false,
      error: 'GitHub PAT is empty.',
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      wasNormalizedFromCaseTypo: false,
      error: 'GitHub PAT must not contain spaces or line breaks.',
    };
  }

  let normalized = trimmed;
  let wasNormalizedFromCaseTypo = false;

  if (/^(Ghp_|GHO_|Ghu_|Ghs_|Ghr_)/.test(trimmed)) {
    normalized = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
    wasNormalizedFromCaseTypo = true;
  } else if (/^Github_pat_/i.test(trimmed) && !trimmed.startsWith('github_pat_')) {
    normalized = `github_pat_${trimmed.slice('github_pat_'.length)}`;
    wasNormalizedFromCaseTypo = true;
  }

  const looksStandard =
    /^(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}$/.test(normalized) ||
    /^github_pat_[A-Za-z0-9_]{20,}$/.test(normalized);

  if (!looksStandard && normalized.length < 20) {
    return {
      valid: false,
      normalized,
      wasNormalizedFromCaseTypo,
      error: 'Token format looks invalid (expected ghp_... or github_pat_...).',
    };
  }

  return {
    valid: true,
    normalized,
    wasNormalizedFromCaseTypo,
  };
}

/**
 * Audits and cleans player-submitted markers using local coordinate proximity checks
 * + Gemini AI quality verification (`gemini-4-hydrogen`), rejecting spam or near-duplicates.
 */
export async function autoVerifyPlayerMarker(
  geminiKey: string,
  candidate: SecretMarker,
  existingMarkers: SecretMarker[],
): Promise<{ approved: boolean; reason: string; cleanedMarker?: SecretMarker }> {
  if (
    typeof candidate.x !== 'number' ||
    typeof candidate.y !== 'number' ||
    !Number.isFinite(candidate.x) ||
    !Number.isFinite(candidate.y) ||
    candidate.x < 0 ||
    candidate.x > 10000 ||
    candidate.y < 0 ||
    candidate.y > 10000
  ) {
    return { approved: false, reason: 'Coordinates are outside valid map bounds [0..10000].' };
  }

  const isDuplicate = existingMarkers.some(
    (m) =>
      Math.hypot(m.x - candidate.x, m.y - candidate.y) < 25 &&
      m.category === candidate.category,
  );
  if (isDuplicate) {
    return { approved: false, reason: 'Duplicate coordinate near an existing marker (< 25u).' };
  }

  const cleanKey = geminiKey.trim();
  if (cleanKey.length < 10) {
    return { approved: false, reason: 'Gemini API key is required for AI marker verification.' };
  }

  const ai = new GoogleGenAI({ apiKey: cleanKey });
  const response = await generateContentWithResilientRetry(ai, {
    model: GEMINI_FREE_MODEL,
    contents: [
      `Verify this community game map marker for authenticity, clarity, and absence of spam/gibberish.`,
      `Input JSON: ${JSON.stringify(candidate)}`,
      `Return JSON with approved (boolean), reason (short summary), cleanTitleAr, cleanTitleEn, cleanDescAr, cleanDescEn.`,
    ].join('\n'),
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          approved: { type: Type.BOOLEAN },
          reason: { type: Type.STRING },
          cleanTitleAr: { type: Type.STRING },
          cleanTitleEn: { type: Type.STRING },
          cleanDescAr: { type: Type.STRING },
          cleanDescEn: { type: Type.STRING },
        },
        required: ['approved', 'reason', 'cleanTitleAr', 'cleanTitleEn', 'cleanDescAr', 'cleanDescEn'],
      },
    },
  });

  const text = response.text?.trim() || '{}';
  const result = JSON.parse(text) as {
    approved?: boolean;
    reason?: string;
    cleanTitleAr?: string;
    cleanTitleEn?: string;
    cleanDescAr?: string;
    cleanDescEn?: string;
  };

  if (!result.approved) {
    return {
      approved: false,
      reason: result.reason?.trim() || 'Rejected by AI quality review.',
    };
  }

  return {
    approved: true,
    reason: result.reason?.trim() || 'Approved by Gemini AI verification.',
    cleanedMarker: {
      ...candidate,
      title: {
        ...(candidate.title || {}),
        ar: (result.cleanTitleAr || candidate.title?.ar || candidate.title?.en || '').trim().slice(0, 100),
        en: (result.cleanTitleEn || candidate.title?.en || candidate.title?.ar || '').trim().slice(0, 100),
      },
      description: {
        ...(candidate.description || {}),
        ar: (result.cleanDescAr || candidate.description?.ar || candidate.description?.en || '').trim().slice(0, 600),
        en: (result.cleanDescEn || candidate.description?.en || candidate.description?.ar || '').trim().slice(0, 600),
      },
      verified: true,
    },
  };
}

/**
 * Generates compact, headline-only news items across games (no external redirect URLs).
 */
export async function fetchShortNewsHeadlines(
  geminiKey: string,
  gameIds: string[],
): Promise<ShortNewsHeadline[]> {
  const cleanKey = (geminiKey || '').trim();
  const targetIds = gameIds.filter((id) => id && id !== 'arma_reforger').slice(0, 12);
  const today = new Date().toISOString().slice(0, 10);

  const promptText = [
    `Generate 6 crisp, 1-line gaming map update headlines (secrets, treasures, rare vehicles, map patches).`,
    `Target games: ${targetIds.join(', ') || 'gta6, rdr2, elden_ring, cyberpunk2077'}.`,
    `Rules: headline-only (max 85 characters), ZERO URLs or outbound links, return Arabic (headlineAr) and English (headlineEn).`,
    `Return valid JSON: {"headlines": [{"gameId":"...","headlineAr":"...","headlineEn":"...","category":"update|secret_found|vehicle_drop|patch"}]}.`,
  ].join('\n');

  const { result, accountUsed } = await runChannelWithServerFallback('news_publish', promptText, {
    model: GEMINI_FREE_MODEL,
    apiKeyOverride: cleanKey,
    allowLegacyFallback: true,
    allowServerFallback: true,
    jsonOutput: true,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        headlines: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              gameId: { type: Type.STRING },
              headlineAr: { type: Type.STRING },
              headlineEn: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['update', 'secret_found', 'vehicle_drop', 'patch'],
              },
            },
            required: ['gameId', 'headlineAr', 'headlineEn', 'category'],
          },
        },
      },
      required: ['headlines'],
    },
  });

  const parsed = JSON.parse(stripJsonCodeFence(result || '{}')) as {
    headlines?: Array<{
      gameId?: string;
      headlineAr?: string;
      headlineEn?: string;
      category?: ShortNewsHeadline['category'];
    }>;
  };

  const rows = Array.isArray(parsed.headlines) ? parsed.headlines : [];
  const items = rows
    .slice(0, 8)
    .filter((r) => Boolean(r && (r.headlineEn?.trim() || r.headlineAr?.trim())))
    .map((r, idx) => ({
      id: `hl_${Date.now().toString(36)}_${idx}`,
      gameId: (r.gameId || targetIds[0] || 'gta6').trim(),
      headlineAr: (r.headlineAr || r.headlineEn || '').trim().slice(0, 100),
      headlineEn: (r.headlineEn || r.headlineAr || '').trim().slice(0, 100),
      publishedAt: today,
      category:
        r.category === 'secret_found' ||
        r.category === 'vehicle_drop' ||
        r.category === 'patch'
          ? r.category
          : ('update' as const),
    }));

  if (items.length > 0) {
    recordExternalAiActivity({
      agentChannel: 'news_publish',
      summary: `توليد ${items.length} عنوان مختصر للأخبار (${accountUsed})`,
      content: items.map((h) => h.headlineAr).join(' · '),
      status: 'completed',
    });
  }
  return items;
}

function mapHeadlineCategoryToNewsCategory(
  cat: ShortNewsHeadline['category'],
): NewsCategory {
  if (cat === 'secret_found') return 'secret';
  if (cat === 'vehicle_drop') return 'promo';
  if (cat === 'patch') return 'guide';
  return 'update';
}

export function shortHeadlinesToGameNewsItems(headlines: ShortNewsHeadline[]): GameNewsItem[] {
  return headlines
    .map((h, idx) =>
      normalizeNewsItem(
        {
          id: h.id,
          gameId: h.gameId,
          category: mapHeadlineCategoryToNewsCategory(h.category),
          title: {
            ar: h.headlineAr,
            en: h.headlineEn,
            fr: h.headlineEn,
            es: h.headlineEn,
            tr: h.headlineEn,
          },
          summary: {
            ar: h.headlineAr,
            en: h.headlineEn,
            fr: h.headlineEn,
            es: h.headlineEn,
            tr: h.headlineEn,
          },
          publishedAt: h.publishedAt,
          aiGenerated: true,
          sourceScope: 'local',
        },
        idx,
      ),
    )
    .filter((item): item is GameNewsItem => Boolean(item));
}

/**
 * Direct atomic single-file or update push to GitHub using the Owner Vault PAT.
 */
export async function autoPushToGitHub(config: {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  filePath: string;
  content: string;
  commitMessage: string;
}): Promise<{ ok: boolean; commitSha?: string; commitUrl?: string; error?: string }> {
  const patCheck = validateAndNormalizeGitHubPat(config.token);
  if (!patCheck.valid) {
    return { ok: false, error: patCheck.error || 'Invalid GitHub token.' };
  }

  const res = await publishRepoFilesAtomically(
    {
      owner: config.owner,
      repo: config.repo,
      branch: config.branch || 'main',
      autoSyncOnSave: true,
    },
    patCheck.normalized,
    [{ path: config.filePath, content: config.content }],
    config.commitMessage,
  );

  return {
    ok: res.ok,
    ...(res.commitSha ? { commitSha: res.commitSha } : {}),
    ...(res.commitUrl ? { commitUrl: res.commitUrl } : {}),
    ...(res.error ? { error: res.error } : {}),
  };
}
