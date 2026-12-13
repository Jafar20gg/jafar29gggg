import { hasMapProxyEndpoint } from './geminiAdminService';

export interface ExternalRawgGame {
  id: number;
  slug: string;
  name: string;
  released: string | null;
  backgroundImage: string | null;
  rating: number;
  metacritic: number | null;
  genres: string[];
  platforms: string[];
}

export interface ExternalWikiSummary {
  pageId: number;
  title: string;
  extract: string;
  thumbnailUrl: string | null;
  url: string;
}

export async function fetchRawgGames(
  queryOrSlug: string,
  options?: { bySlug?: boolean; pageSize?: number },
): Promise<{ ok: boolean; results: ExternalRawgGame[]; error?: string }> {
  const clean = queryOrSlug.trim();
  if (!clean) {
    return { ok: false, results: [], error: 'Missing query.' };
  }
  if (!hasMapProxyEndpoint()) {
    return { ok: false, results: [], error: 'Server /api/rawg proxy unavailable on static host.' };
  }

  const params = new URLSearchParams();
  if (options?.bySlug) {
    params.set('slug', clean);
  } else {
    params.set('q', clean);
  }
  if (options?.pageSize) {
    params.set('pageSize', String(options.pageSize));
  }

  try {
    const res = await fetch(`/api/rawg?${params.toString()}`, { method: 'GET' });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, results: [], error: 'Unexpected non-JSON response from /api/rawg.' };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      results?: ExternalRawgGame[];
      error?: string;
    };
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        results: [],
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return { ok: true, results: Array.isArray(data.results) ? data.results : [] };
  } catch (err) {
    return {
      ok: false,
      results: [],
      error: err instanceof Error ? err.message : 'Network error calling /api/rawg.',
    };
  }
}

export async function fetchMediaWikiSummary(input: {
  host: string;
  query?: string;
  titles?: string;
}): Promise<{ ok: boolean; sourceHost?: string; pages: ExternalWikiSummary[]; error?: string }> {
  if (!hasMapProxyEndpoint()) {
    return { ok: false, pages: [], error: 'Server /api/mediawiki proxy unavailable on static host.' };
  }

  const params = new URLSearchParams();
  params.set('host', input.host.trim());
  if (input.titles?.trim()) {
    params.set('titles', input.titles.trim());
  } else if (input.query?.trim()) {
    params.set('q', input.query.trim());
  } else {
    return { ok: false, pages: [], error: 'Provide query or titles.' };
  }

  try {
    const res = await fetch(`/api/mediawiki?${params.toString()}`, { method: 'GET' });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, pages: [], error: 'Unexpected non-JSON response from /api/mediawiki.' };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      sourceHost?: string;
      pages?: ExternalWikiSummary[];
      error?: string;
    };
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        pages: [],
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      sourceHost: data.sourceHost,
      pages: Array.isArray(data.pages) ? data.pages : [],
    };
  } catch (err) {
    return {
      ok: false,
      pages: [],
      error: err instanceof Error ? err.message : 'Network error calling /api/mediawiki.',
    };
  }
}
