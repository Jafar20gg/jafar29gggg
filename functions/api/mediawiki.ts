export interface MediaWikiPagesContext {
  request: Request;
  env?: Record<string, unknown>;
}

export interface MediaWikiPageSummary {
  pageId: number;
  title: string;
  extract: string;
  thumbnailUrl: string | null;
  url: string;
}

const ALLOWED_WIKI_HOST_SUFFIXES = [
  '.fandom.com',
  '.wikipedia.org',
  '.minecraft.wiki',
  '.uesp.net',
  '.wiki.gg',
] as const;

const ALLOWED_WIKI_EXACT_HOSTS = new Set([
  'minecraft.wiki',
  'en.uesp.net',
  'stardewvalleywiki.com',
]);

export function validateMediaWikiHost(rawHost: string): {
  valid: boolean;
  host?: string;
  apiPath?: string;
  error?: string;
} {
  const cleaned = (rawHost || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/:\d+$/, '');

  if (!cleaned || !/^[a-z0-9.-]+$/.test(cleaned)) {
    return { valid: false, error: 'Invalid wiki host format.' };
  }

  const isAllowed =
    ALLOWED_WIKI_EXACT_HOSTS.has(cleaned) ||
    ALLOWED_WIKI_HOST_SUFFIXES.some((suffix) => cleaned.endsWith(suffix) && cleaned.length > suffix.length);

  if (!isAllowed) {
    return {
      valid: false,
      error: 'Host is not in the permitted MediaWiki/Fandom/Wikipedia allowlist.',
    };
  }

  const apiPath = cleaned.endsWith('.wikipedia.org') ? '/w/api.php' : '/api.php';
  return { valid: true, host: cleaned, apiPath };
}

function buildJsonHeaders(cacheControl = 'public, max-age=1800'): Record<string, string> {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

export async function handleMediaWikiProxyRequest(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildJsonHeaders('no-store') });
  }
  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
      status: 405,
      headers: buildJsonHeaders('no-store'),
    });
  }

  const reqUrl = new URL(request.url);
  const hostInput = reqUrl.searchParams.get('host') || '';
  const query = (reqUrl.searchParams.get('q') || '').trim().slice(0, 140);
  const titles = (reqUrl.searchParams.get('titles') || '').trim().slice(0, 200);

  const hostValidation = validateMediaWikiHost(hostInput);
  if (!hostValidation.valid || !hostValidation.host || !hostValidation.apiPath) {
    return new Response(
      JSON.stringify({ ok: false, error: hostValidation.error || 'Unsupported wiki host.' }),
      { status: 403, headers: buildJsonHeaders('no-store') },
    );
  }

  if (!query && !titles) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Provide either ?q=<search> or ?titles=<Title>.' }),
      { status: 400, headers: buildJsonHeaders('no-store') },
    );
  }

  const apiUrl = new URL(`https://${hostValidation.host}${hostValidation.apiPath}`);
  apiUrl.searchParams.set('action', 'query');
  apiUrl.searchParams.set('format', 'json');
  apiUrl.searchParams.set('formatversion', '2');
  apiUrl.searchParams.set('prop', 'extracts|pageimages|info');
  apiUrl.searchParams.set('inprop', 'url');
  apiUrl.searchParams.set('exintro', '1');
  apiUrl.searchParams.set('explaintext', '1');
  apiUrl.searchParams.set('exchars', '600');
  apiUrl.searchParams.set('pithumbsize', '640');
  apiUrl.searchParams.set('redirects', '1');
  apiUrl.searchParams.set('origin', '*');

  if (titles) {
    apiUrl.searchParams.set('titles', titles);
  } else {
    apiUrl.searchParams.set('generator', 'search');
    apiUrl.searchParams.set('gsrsearch', query);
    apiUrl.searchParams.set('gsrlimit', '5');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('MediaWiki timeout')), 12_000);

  try {
    const upstream = await fetcher(apiUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AtlasGameNews/2.6 (MediaWiki JSON Reader)',
      },
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return new Response(
        JSON.stringify({ ok: false, error: `MediaWiki HTTP ${upstream.status}`, status: upstream.status }),
        { status: upstream.status, headers: buildJsonHeaders('no-store') },
      );
    }

    const payload = (await upstream.json()) as {
      query?: { pages?: Array<Record<string, unknown>> };
    };
    const rawPages = Array.isArray(payload?.query?.pages) ? payload.query.pages : [];
    const pages: MediaWikiPageSummary[] = rawPages
      .filter((page) => !page.missing && typeof page.title === 'string')
      .map((page) => {
        const title = String(page.title);
        const thumb = (page.thumbnail as { source?: unknown } | undefined)?.source;
        const canonical =
          typeof page.canonicalurl === 'string'
            ? page.canonicalurl
            : `https://${hostValidation.host}/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
        return {
          pageId: Number(page.pageid) || 0,
          title,
          extract: typeof page.extract === 'string' ? page.extract.trim() : '',
          thumbnailUrl: typeof thumb === 'string' && /^https?:\/\//i.test(thumb) ? thumb : null,
          url: canonical,
        };
      });

    return new Response(
      JSON.stringify({
        ok: true,
        sourceHost: hostValidation.host,
        pages,
      }),
      { status: 200, headers: buildJsonHeaders('public, max-age=1800') },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'MediaWiki proxy failed.',
      }),
      { status: 502, headers: buildJsonHeaders('no-store') },
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestOptions(context: MediaWikiPagesContext): Promise<Response> {
  return handleMediaWikiProxyRequest(context.request);
}

export async function onRequestGet(context: MediaWikiPagesContext): Promise<Response> {
  return handleMediaWikiProxyRequest(context.request);
}
