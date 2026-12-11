import {
  AdsConfig,
  AdSlotItem,
  CommunityMarkerRecord,
  ExplorationRoute,
  ExploreMapConfig,
  GameDefinition,
  GameNewsItem,
  GitHubSyncSettings,
} from '../types';
import {
  buildStaticGamesCatalogJson,
  buildStaticMapFileJson,
} from './platformCatalogService';
import {
  adSlotsToAdsConfig,
  buildStaticNewsJson,
  getStaticMapJsonPath,
  isValidCommunityMarker,
  pruneBrokenExploreMapsAndSecrets,
  sanitizeExploreMapConfig,
} from './staticDataService';
import {
  buildRobotsTxtContent,
  buildSitemapXmlContent,
  resolveEffectiveSiteUrl,
} from './seoService';

export interface RepoFilePayload {
  path: string;
  content: string;
}

export interface GitHubPublishResult {
  ok: boolean;
  commitSha?: string;
  commitUrl?: string;
  filesCount: number;
  error?: string;
}

function sanitizeRepoSegment(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9._/-]/g, '');
}

function normalizeGitHubError(status: number, rawBody: string): string {
  if (status === 401) return 'GitHub authentication failed (401). Please check your Personal Access Token.';
  if (status === 403) return 'GitHub permission denied (403). Ensure your token has repo Contents read & write access.';
  if (status === 404) return 'GitHub repository or branch not found (404). Verify owner, repo, and branch.';
  if (status === 409 || status === 422) return 'GitHub branch conflict (409). Please try publishing again.';
  try {
    const parsed = JSON.parse(rawBody) as { message?: string };
    if (parsed?.message) return `GitHub API (${status}): ${parsed.message}`;
  } catch {
    // ignore parse error
  }
  return `GitHub API returned HTTP ${status}.`;
}

async function githubFetchJson<T>(
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token.trim()}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(normalizeGitHubError(res.status, body));
  }
  return (await res.json()) as T;
}

export async function testGitHubConnection(
  settings: GitHubSyncSettings,
  token: string,
): Promise<{ ok: boolean; canPush: boolean; fullName?: string; error?: string }> {
  const owner = sanitizeRepoSegment(settings.owner);
  const repo = sanitizeRepoSegment(settings.repo);
  if (!owner || !repo || !token.trim()) {
    return { ok: false, canPush: false, error: 'Owner, repository, and token are required.' };
  }
  try {
    const info = await githubFetchJson<{
      full_name: string;
      permissions?: { push?: boolean };
    }>(`https://api.github.com/repos/${owner}/${repo}`, token);
    return {
      ok: true,
      canPush: Boolean(info.permissions?.push ?? true),
      fullName: info.full_name,
    };
  } catch (err) {
    return {
      ok: false,
      canPush: false,
      error: err instanceof Error ? err.message : 'Connection failed.',
    };
  }
}

/**
 * Publishes one or more JSON files atomically to GitHub in a single commit
 * using the Git Data REST API (GET ref -> blobs -> tree -> commit -> PATCH ref).
 */
export async function publishRepoFilesAtomically(
  settings: GitHubSyncSettings,
  token: string,
  files: RepoFilePayload[],
  commitMessage: string,
): Promise<GitHubPublishResult> {
  const owner = sanitizeRepoSegment(settings.owner);
  const repo = sanitizeRepoSegment(settings.repo);
  const branch = sanitizeRepoSegment(settings.branch || 'main');
  const cleanToken = token.trim();

  if (!owner || !repo || !branch || !cleanToken) {
    return {
      ok: false,
      filesCount: 0,
      error: 'GitHub sync settings or token missing.',
    };
  }
  if (files.length === 0) {
    return { ok: true, filesCount: 0 };
  }

  const apiBase = `https://api.github.com/repos/${owner}/${repo}`;

  try {
    const refData = await githubFetchJson<{ object: { sha: string } }>(
      `${apiBase}/git/ref/heads/${branch}`,
      cleanToken,
    );
    const latestCommitSha = refData.object.sha;

    const commitData = await githubFetchJson<{ tree: { sha: string } }>(
      `${apiBase}/git/commits/${latestCommitSha}`,
      cleanToken,
    );
    const baseTreeSha = commitData.tree.sha;

    const treeEntries = await Promise.all(
      files.map(async (f) => {
        const cleanPath = f.path.replace(/^\.\//, '').replace(/^\/+/, '');
        const blob = await githubFetchJson<{ sha: string }>(
          `${apiBase}/git/blobs`,
          cleanToken,
          {
            method: 'POST',
            body: JSON.stringify({
              content: f.content,
              encoding: 'utf-8',
            }),
          },
        );
        return {
          path: cleanPath,
          mode: '100644' as const,
          type: 'blob' as const,
          sha: blob.sha,
        };
      }),
    );

    const nextTree = await githubFetchJson<{ sha: string }>(
      `${apiBase}/git/trees`,
      cleanToken,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: baseTreeSha,
          tree: treeEntries,
        }),
      },
    );

    const nextCommit = await githubFetchJson<{ sha: string; html_url?: string }>(
      `${apiBase}/git/commits`,
      cleanToken,
      {
        method: 'POST',
        body: JSON.stringify({
          message: commitMessage.slice(0, 120),
          tree: nextTree.sha,
          parents: [latestCommitSha],
        }),
      },
    );

    await githubFetchJson(
      `${apiBase}/git/refs/heads/${branch}`,
      cleanToken,
      {
        method: 'PATCH',
        body: JSON.stringify({ sha: nextCommit.sha, force: false }),
      },
    );

    return {
      ok: true,
      commitSha: nextCommit.sha,
      commitUrl: nextCommit.html_url || `https://github.com/${owner}/${repo}/commit/${nextCommit.sha}`,
      filesCount: files.length,
    };
  } catch (err) {
    return {
      ok: false,
      filesCount: 0,
      error: err instanceof Error ? err.message : 'GitHub publish failed.',
    };
  }
}

export interface MapBundlePayload {
  mapConfig: ExploreMapConfig;
  markers: CommunityMarkerRecord[];
  routes?: ExplorationRoute[];
}

export interface BundlePublishInput {
  settings: GitHubSyncSettings;
  token: string;
  games: GameDefinition[];
  catalogOrder: string[];
  adsConfig?: AdsConfig;
  adSlots?: AdSlotItem[];
  newsItems?: GameNewsItem[];
  changedMap?: MapBundlePayload | null;
  changedMaps?: MapBundlePayload[];
  commitMessage?: string;
  siteUrl?: string;
}

export function toPublicRepoJsonPath(relativeOrDataPath: string): string {
  const clean = relativeOrDataPath.trim().replace(/^\.\//, '').replace(/^\/+/, '');
  return clean.startsWith('public/') ? clean : `public/${clean}`;
}

export function buildPlatformPublishFiles(
  input: Omit<BundlePublishInput, 'settings' | 'token' | 'commitMessage'> & {
    settings?: GitHubSyncSettings;
  },
): RepoFilePayload[] {
  const files: RepoFilePayload[] = [];
  const seenPaths = new Set<string>();
  const effectiveAdsConfig =
    input.adSlots && input.adSlots.length > 0
      ? adSlotsToAdsConfig(input.adSlots)
      : input.adsConfig;

  const cleanedGames = input.games.map((g) => pruneBrokenExploreMapsAndSecrets(g));

  files.push({
    path: 'public/data/games.json',
    content: buildStaticGamesCatalogJson(
      cleanedGames,
      input.catalogOrder,
      effectiveAdsConfig,
      input.adSlots,
    ),
  });
  seenPaths.add('public/data/games.json');

  if (input.newsItems) {
    files.push({
      path: 'public/data/news.json',
      content: buildStaticNewsJson(input.newsItems),
    });
    seenPaths.add('public/data/news.json');
  }

  const mapPayloads: MapBundlePayload[] = [
    ...(input.changedMap ? [input.changedMap] : []),
    ...(Array.isArray(input.changedMaps) ? input.changedMaps : []),
  ];

  for (const payload of mapPayloads) {
    if (!payload || payload.mapConfig.gameId === 'arma_reforger') continue;
    const sanitizedMap = sanitizeExploreMapConfig(payload.mapConfig);
    if (!sanitizedMap) continue;
    const mapJsonPath = getStaticMapJsonPath(
      sanitizedMap.gameId,
      sanitizedMap.mapId,
      sanitizedMap.dataFile,
    );
    const repoPath = toPublicRepoJsonPath(mapJsonPath);
    if (seenPaths.has(repoPath)) continue;
    seenPaths.add(repoPath);
    const validMarkers = (payload.markers || []).filter((m) =>
      isValidCommunityMarker(m, sanitizedMap.coordWidth, sanitizedMap.coordHeight),
    );
    files.push({
      path: repoPath,
      content: buildStaticMapFileJson(
        sanitizedMap,
        validMarkers,
        payload.routes,
      ),
    });
  }

  const resolvedSiteUrl = resolveEffectiveSiteUrl({
    customUrl: input.siteUrl,
    githubCfg: input.settings,
  });
  files.push({
    path: 'public/robots.txt',
    content: buildRobotsTxtContent(resolvedSiteUrl),
  });
  seenPaths.add('public/robots.txt');
  files.push({
    path: 'public/sitemap.xml',
    content: buildSitemapXmlContent({
      siteUrl: resolvedSiteUrl,
      games: input.games,
      newsItems: input.newsItems,
    }),
  });
  seenPaths.add('public/sitemap.xml');

  return files;
}

export async function syncPlatformBundleToGitHub(
  input: BundlePublishInput,
): Promise<GitHubPublishResult> {
  const files = buildPlatformPublishFiles(input);
  const msg =
    input.commitMessage ||
    `Update platform catalog & data (${new Date().toISOString().slice(0, 16)}Z)`;
  return publishRepoFilesAtomically(input.settings, input.token, files, msg);
}
