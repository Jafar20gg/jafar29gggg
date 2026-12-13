export interface RawgProxyEnv {
  RAWG_API_KEY?: string;
  [key: string]: unknown;
}

export interface RawgProxyPagesContext {
  request: Request;
  env?: RawgProxyEnv;
}

export interface RawgNormalizedGame {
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

function readRawgApiKey(env?: RawgProxyEnv): string {
  const fromEnv = env && typeof env.RAWG_API_KEY === 'string' ? env.RAWG_API_KEY.trim() : '';
  if (fromEnv && !fromEnv.startsWith('MY_')) return fromEnv;
  if (typeof process !== 'undefined' && process.env) {
    const fromProcess = (process.env.RAWG_API_KEY || '').trim();
    if (fromProcess && !fromProcess.startsWith('MY_')) return fromProcess;
  }
  return '';
}

function buildJsonHeaders(cacheControl = 'public, max-age=3600'): Record<string, string> {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function normalizeRawgGame(raw: Record<string, unknown>): RawgNormalizedGame {
  const genres = Array.isArray(raw.genres)
    ? raw.genres
        .map((g) => (g && typeof (g as { name?: unknown }).name === 'string' ? (g as { name: string }).name : ''))
        .filter(Boolean)
    : [];
  const platforms = Array.isArray(raw.platforms)
    ? raw.platforms
        .map((p) => {
          const inner = (p as { platform?: { name?: unknown } })?.platform;
          return inner && typeof inner.name === 'string' ? inner.name : '';
        })
        .filter(Boolean)
    : [];

  return {
    id: Number(raw.id) || 0,
    slug: typeof raw.slug === 'string' ? raw.slug : '',
    name: typeof raw.name === 'string' ? raw.name : '',
    released: typeof raw.released === 'string' ? raw.released : null,
    backgroundImage:
      typeof raw.background_image === 'string' && /^https?:\/\//i.test(raw.background_image)
        ? raw.background_image
        : null,
    rating: typeof raw.rating === 'number' ? raw.rating : 0,
    metacritic: typeof raw.metacritic === 'number' ? raw.metacritic : null,
    genres,
    platforms,
  };
}

export async function handleRawgProxyRequest(
  request: Request,
  env?: RawgProxyEnv,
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

  const apiKey = readRawgApiKey(env);
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'RAWG_API_KEY is not configured on the server.',
        code: 'MISSING_RAWG_API_KEY',
      }),
      { status: 503, headers: buildJsonHeaders('no-store') },
    );
  }

  const reqUrl = new URL(request.url);
  const query = (reqUrl.searchParams.get('q') || '').trim().slice(0, 120);
  const slug = (reqUrl.searchParams.get('slug') || '').trim().slice(0, 120);
  const pageSizeRaw = Number(reqUrl.searchParams.get('pageSize') || '6');
  const pageSize = Number.isFinite(pageSizeRaw)
    ? Math.min(20, Math.max(1, Math.round(pageSizeRaw)))
    : 6;

  if (!query && !slug) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Provide either ?q=<title> or ?slug=<game-slug>.' }),
      { status: 400, headers: buildJsonHeaders('no-store') },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('RAWG request timeout')), 12_000);

  try {
    if (slug && /^[a-z0-9-]+$/i.test(slug)) {
      const upstreamUrl = `https://api.rawg.io/api/games/${encodeURIComponent(slug)}?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetcher(upstreamUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!upstream.ok) {
        return new Response(
          JSON.stringify({ ok: false, error: `RAWG HTTP ${upstream.status}`, status: upstream.status }),
          { status: upstream.status, headers: buildJsonHeaders('no-store') },
        );
      }
      const data = (await upstream.json()) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          ok: true,
          results: [normalizeRawgGame(data)],
        }),
        { status: 200, headers: buildJsonHeaders('public, max-age=3600') },
      );
    }

    const upstreamUrl = new URL('https://api.rawg.io/api/games');
    upstreamUrl.searchParams.set('key', apiKey);
    upstreamUrl.searchParams.set('search', query);
    upstreamUrl.searchParams.set('page_size', String(pageSize));

    const upstream = await fetcher(upstreamUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!upstream.ok) {
      return new Response(
        JSON.stringify({ ok: false, error: `RAWG HTTP ${upstream.status}`, status: upstream.status }),
        { status: upstream.status, headers: buildJsonHeaders('no-store') },
      );
    }

    const data = (await upstream.json()) as { results?: Array<Record<string, unknown>> };
    const results = Array.isArray(data?.results)
      ? data.results.map(normalizeRawgGame).filter((item) => item.name.length > 0)
      : [];

    return new Response(
      JSON.stringify({ ok: true, results }),
      { status: 200, headers: buildJsonHeaders('public, max-age=3600') },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to fetch from RAWG API.',
      }),
      { status: 502, headers: buildJsonHeaders('no-store') },
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestOptions(context: RawgProxyPagesContext): Promise<Response> {
  return handleRawgProxyRequest(context.request, context.env);
}

export async function onRequestGet(context: RawgProxyPagesContext): Promise<Response> {
  return handleRawgProxyRequest(context.request, context.env);
}
