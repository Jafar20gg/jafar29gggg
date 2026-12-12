import { Type } from './geminiSchemaTypes';
import type { GameNewsItem, NewsCategory } from '../types';
import { callSingleKeyByProvider } from './aiProviderRouter';
import { publishRepoFilesAtomically } from './githubSyncService';
import type { SecretMarker } from './silentMapImporter';
import { normalizeNewsItem } from './staticDataService';
import {
  mapFeedCategoryToPlatformNewsCategory,
  mergeIncomingGameNews,
  normalizeFeedNewsCategory,
  sanitizeNewsHeadline,
} from './multiGameNewsFeed';
import { recordExternalAiActivity } from './aiWorkspaceService';
import {
  runChannelWithServerFallback,
  stripJsonCodeFence,
} from './strictIsolatedAgentHub';

const GEMINI_FREE_MODEL = 'gemini-2.5-flash';

export interface ShortNewsHeadline {
  id: string;
  gameId: string;
  gameName?: string;
  headlineAr: string;
  headlineEn: string;
  headlineFr?: string;
  headlineEs?: string;
  headlineTr?: string;
  headlineRu?: string;
  summaryAr?: string;
  summaryEn?: string;
  summaryFr?: string;
  summaryEs?: string;
  summaryTr?: string;
  summaryRu?: string;
  publishedAt: string;
  category:
    | 'updates'
    | 'fixes'
    | 'events'
    | 'general'
    | 'update'
    | 'secret_found'
    | 'vehicle_drop'
    | 'patch';
}

function clampNewsHeadlineWords(raw: string, maxWords = 11): string {
  const clean = sanitizeNewsHeadline(raw);
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return clean.slice(0, 96);
  return words.slice(0, maxWords).join(' ').slice(0, 96);
}

function clampNewsSummaryLines(raw: string): string {
  return sanitizeNewsHeadline(raw).slice(0, 220);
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
 * + Gemini AI quality verification (`gemini-2.5-flash`), rejecting spam or near-duplicates.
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

  const response = await callSingleKeyByProvider({
    apiKey: cleanKey,
    model: GEMINI_FREE_MODEL,
    prompt: [
      `Verify this community game map marker for authenticity, clarity, and absence of spam/gibberish.`,
      `Input JSON: ${JSON.stringify(candidate)}`,
      `Return JSON with approved (boolean), reason (short summary), cleanTitleAr, cleanTitleEn, cleanDescAr, cleanDescEn.`,
    ].join('\n'),
    jsonOutput: true,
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
  });

  const text = stripJsonCodeFence(response.text?.trim() || '{}');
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
 * Generates compact, multi-game, multi-category news items (6-11 word 1-line headline + 2-line in-site summary,
 * zero external redirect URLs).
 */
export async function fetchShortNewsHeadlines(
  geminiKey: string,
  gameIds: string[],
): Promise<ShortNewsHeadline[]> {
  const cleanKey = (geminiKey || '').trim();
  const targetIds = gameIds.filter((id) => id && id !== 'arma_reforger').slice(0, 12);
  const today = new Date().toISOString().slice(0, 10);

  const promptText = [
    `Generate 6 crisp multi-game gaming news items covering diverse topics (NOT restricted to map secrets):`,
    `- updates: new patches, features, or content updates (e.g. GTA 6, open-world & action titles)`,
    `- fixes: bug fixes, crash/glitch solutions, frame-rate & stability improvements`,
    `- events: seasonal events, limited-time missions, rewards & community challenges`,
    `- general: general PC/console gaming, GPU driver & platform news (use gameId "general" when platform-wide)`,
    `Target games: ${targetIds.join(', ') || 'gta6, rdr2, elden_ring, cyberpunk2077, general'}. Never include arma_reforger.`,
    `STRICT RULES:`,
    `1. Headlines MUST be 1 crisp mobile-safe line strictly between 6 and 11 words.`,
    `2. Each item MUST include a 2-line in-site summary (20-35 words) for the internal modal preview.`,
    `3. ZERO external links, ZERO URLs, ZERO google.com/url redirects.`,
    `4. Provide all 5 languages in Modern Standard phrasing: ar, en, es, fr, ru (headlineAr..headlineRu and summaryAr..summaryRu).`,
    `Return valid JSON matching {"headlines": [...]}.`,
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
              gameName: { type: Type.STRING },
              headlineAr: { type: Type.STRING },
              headlineEn: { type: Type.STRING },
              headlineEs: { type: Type.STRING },
              headlineFr: { type: Type.STRING },
              headlineRu: { type: Type.STRING },
              summaryAr: { type: Type.STRING },
              summaryEn: { type: Type.STRING },
              summaryEs: { type: Type.STRING },
              summaryFr: { type: Type.STRING },
              summaryRu: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['updates', 'fixes', 'events', 'general', 'update', 'secret_found', 'vehicle_drop', 'patch'],
              },
            },
            required: ['gameId', 'headlineAr', 'headlineEn', 'summaryAr', 'summaryEn', 'category'],
          },
        },
      },
      required: ['headlines'],
    },
  });

  const parsed = JSON.parse(stripJsonCodeFence(result || '{}')) as {
    headlines?: Array<{
      gameId?: string;
      gameName?: string;
      headlineAr?: string;
      headlineEn?: string;
      headlineEs?: string;
      headlineFr?: string;
      headlineTr?: string;
      headlineRu?: string;
      summaryAr?: string;
      summaryEn?: string;
      summaryEs?: string;
      summaryFr?: string;
      summaryTr?: string;
      summaryRu?: string;
      category?: ShortNewsHeadline['category'];
    }>;
  };

  const rows = Array.isArray(parsed.headlines) ? parsed.headlines : [];
  const items: ShortNewsHeadline[] = rows
    .slice(0, 8)
    .filter((r) => Boolean(r && r.gameId !== 'arma_reforger' && (r.headlineEn?.trim() || r.headlineAr?.trim())))
    .map((r, idx) => {
      const cleanAr = clampNewsHeadlineWords(r.headlineAr || r.headlineEn || '');
      const cleanEn = clampNewsHeadlineWords(r.headlineEn || r.headlineAr || '');
      const cleanEs = r.headlineEs ? clampNewsHeadlineWords(r.headlineEs) : '';
      const cleanFr = r.headlineFr ? clampNewsHeadlineWords(r.headlineFr) : '';
      const cleanTr = r.headlineTr ? clampNewsHeadlineWords(r.headlineTr) : '';
      const cleanRu = r.headlineRu ? clampNewsHeadlineWords(r.headlineRu) : '';

      const sumAr = r.summaryAr ? clampNewsSummaryLines(r.summaryAr) : '';
      const sumEn = r.summaryEn ? clampNewsSummaryLines(r.summaryEn) : '';
      const sumEs = r.summaryEs ? clampNewsSummaryLines(r.summaryEs) : '';
      const sumFr = r.summaryFr ? clampNewsSummaryLines(r.summaryFr) : '';
      const sumTr = r.summaryTr ? clampNewsSummaryLines(r.summaryTr) : '';
      const sumRu = r.summaryRu ? clampNewsSummaryLines(r.summaryRu) : '';

      const validCategories: ShortNewsHeadline['category'][] = [
        'updates',
        'fixes',
        'events',
        'general',
        'update',
        'secret_found',
        'vehicle_drop',
        'patch',
      ];
      return {
        id: `hl_${Date.now().toString(36)}_${idx}`,
        gameId: (r.gameId || targetIds[0] || 'gta6').trim(),
        ...(r.gameName?.trim() ? { gameName: sanitizeNewsHeadline(r.gameName).slice(0, 60) } : {}),
        headlineAr: cleanAr || cleanEn,
        headlineEn: cleanEn || cleanAr,
        ...(cleanEs ? { headlineEs: cleanEs } : {}),
        ...(cleanFr ? { headlineFr: cleanFr } : {}),
        ...(cleanTr ? { headlineTr: cleanTr } : {}),
        ...(cleanRu ? { headlineRu: cleanRu } : {}),
        ...(sumAr ? { summaryAr: sumAr } : {}),
        ...(sumEn ? { summaryEn: sumEn } : {}),
        ...(sumEs ? { summaryEs: sumEs } : {}),
        ...(sumFr ? { summaryFr: sumFr } : {}),
        ...(sumTr ? { summaryTr: sumTr } : {}),
        ...(sumRu ? { summaryRu: sumRu } : {}),
        publishedAt: today,
        category: validCategories.includes(r.category as ShortNewsHeadline['category'])
          ? (r.category as ShortNewsHeadline['category'])
          : ('updates' as const),
      };
    });

  if (items.length > 0) {
    recordExternalAiActivity({
      agentChannel: 'news_publish',
      summary: `توليد ${items.length} خبر متنوع للألعاب والتحديثات (${accountUsed})`,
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
  if (cat === 'events') return 'event';
  if (cat === 'general') return 'guide';
  if (cat === 'updates' || cat === 'fixes') return mapFeedCategoryToPlatformNewsCategory(cat);
  return 'update';
}

export function shortHeadlinesToGameNewsItems(headlines: ShortNewsHeadline[]): GameNewsItem[] {
  const validHeadlines = headlines.filter((h) => h && h.gameId !== 'arma_reforger');
  const feedItems = validHeadlines.map((h, idx) => {
    const cleanAr = clampNewsHeadlineWords(h.headlineAr || h.headlineEn || '');
    const cleanEn = clampNewsHeadlineWords(h.headlineEn || h.headlineAr || '');
    const cleanFr = clampNewsHeadlineWords(h.headlineFr || '') || cleanEn;
    const cleanEs = clampNewsHeadlineWords(h.headlineEs || '') || cleanEn;
    const cleanTr = clampNewsHeadlineWords(h.headlineTr || '') || cleanEn;
    const cleanRu = clampNewsHeadlineWords(h.headlineRu || '') || cleanEn;

    const sumAr = clampNewsSummaryLines(h.summaryAr || '') || cleanAr;
    const sumEn = clampNewsSummaryLines(h.summaryEn || '') || cleanEn;
    const sumFr = clampNewsSummaryLines(h.summaryFr || '') || sumEn;
    const sumEs = clampNewsSummaryLines(h.summaryEs || '') || sumEn;
    const sumTr = clampNewsSummaryLines(h.summaryTr || '') || sumEn;
    const sumRu = clampNewsSummaryLines(h.summaryRu || '') || sumEn;

    const feedCat = normalizeFeedNewsCategory(h.category);

    return {
      feedItem: {
        id: h.id || `mgn_${Date.now().toString(36)}_${idx}`,
        gameId: h.gameId || 'general',
        gameName: sanitizeNewsHeadline(h.gameName || h.gameId || 'Gaming News'),
        category: feedCat,
        headline: {
          ar: cleanAr,
          en: cleanEn,
          fr: cleanFr,
          es: cleanEs,
          tr: cleanTr,
          ru: cleanRu,
        },
        updatedAt: h.publishedAt || new Date().toISOString(),
        aiGenerated: true,
      },
      platformItem: normalizeNewsItem(
        {
          id: h.id,
          gameId: h.gameId,
          category: mapHeadlineCategoryToNewsCategory(h.category),
          feedCategory: feedCat,
          title: {
            ar: cleanAr,
            en: cleanEn,
            fr: cleanFr,
            es: cleanEs,
            tr: cleanTr,
            ru: cleanRu,
          },
          summary: {
            ar: sumAr,
            en: sumEn,
            fr: sumFr,
            es: sumEs,
            tr: sumTr,
            ru: sumRu,
          },
          publishedAt: h.publishedAt,
          aiGenerated: true,
          sourceScope: 'local',
        },
        idx,
      ),
    };
  });

  const validFeed = feedItems.map((x) => x.feedItem).filter((f) => f.headline.en || f.headline.ar);
  if (validFeed.length > 0) {
    mergeIncomingGameNews(validFeed);
  }

  return feedItems
    .map((x) => x.platformItem)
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
