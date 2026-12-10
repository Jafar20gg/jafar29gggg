export interface MapProxyPagesContext {
  request: Request;
  env?: Record<string, unknown>;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const MAX_REDIRECT_HOPS = 3;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 12_000;

function isPrivateOrBlockedHostname(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  // Reject single-label numeric / hex obfuscated IPv4 literals (e.g. 2130706433, 0x7f000001)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }

  // IPv4 private / loopback / link-local / CGNAT ranges (including octal/hex octet tricks)
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  // IPv6 loopback, unique local (fc00::/7), link-local (fe80::/10), or IPv4-mapped private IPv6
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.') ||
      /^::ffff:172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return true;
    }
  }

  return false;
}

export function unwrapGoogleRedirectFromProxy(rawUrl: string, maxDepth = 3): string {
  let current = (rawUrl || '').trim();
  for (let i = 0; i < maxDepth; i += 1) {
    if (!/^https?:\/\//i.test(current)) break;
    try {
      const parsed = new URL(current);
      const host = parsed.hostname.toLowerCase();
      const isGoogle =
        host === 'google.com' ||
        host.endsWith('.google.com') ||
        /^www\.google\.[a-z.]{2,}$/i.test(host);
      const isWrapperPath = parsed.pathname === '/url' || parsed.pathname.startsWith('/amp/s');
      if (!isGoogle || !isWrapperPath) break;
      const target = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
      if (!target.trim()) return '';
      current = target.trim();
    } catch {
      return '';
    }
  }
  return current;
}

export function validateMapProxyTargetUrl(rawUrl: string): {
  valid: boolean;
  url?: URL;
  error?: string;
} {
  const unwrapped = unwrapGoogleRedirectFromProxy(rawUrl);
  if (!unwrapped || unwrapped.length > 2000) {
    return { valid: false, error: 'Missing or invalid target map image URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(unwrapped);
  } catch {
    return { valid: false, error: 'Malformed target URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only http and https URLs are supported.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL credentials are not permitted.' };
  }

  if (isPrivateOrBlockedHostname(parsed.hostname)) {
    return { valid: false, error: 'Private or loopback hosts are blocked.' };
  }

  return { valid: true, url: parsed };
}

function isAcceptableImageContentType(contentTypeHeader: string, targetUrl: URL): boolean {
  const ct = contentTypeHeader.toLowerCase().split(';')[0].trim();
  if (ct.startsWith('image/')) return true;
  if (
    ct === 'application/octet-stream' &&
    /\.(png|jpe?g|webp|avif|gif|bmp|svg)(\?|$)/i.test(targetUrl.pathname)
  ) {
    return true;
  }
  return false;
}

function jsonErrorResponse(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function handleMapProxyRequest(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...CORS_HEADERS,
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonErrorResponse(405, 'Method not allowed');
  }

  const reqUrl = new URL(request.url);
  const rawTarget = reqUrl.searchParams.get('url') || '';
  const initialCheck = validateMapProxyTargetUrl(rawTarget);
  if (!initialCheck.valid || !initialCheck.url) {
    return jsonErrorResponse(400, initialCheck.error || 'Invalid URL');
  }

  let currentUrl = initialCheck.url;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), UPSTREAM_TIMEOUT_MS) : null;

  try {
    let upstreamRes: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      const res = await fetcher(currentUrl.toString(), {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: `${currentUrl.origin}/`,
        },
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location') || '';
        if (!location || hop === MAX_REDIRECT_HOPS) {
          return jsonErrorResponse(502, 'Too many upstream redirects.');
        }
        const resolvedRedirect = new URL(location, currentUrl).toString();
        const redirectCheck = validateMapProxyTargetUrl(resolvedRedirect);
        if (!redirectCheck.valid || !redirectCheck.url) {
          return jsonErrorResponse(403, 'Blocked redirect destination.');
        }
        currentUrl = redirectCheck.url;
        continue;
      }

      upstreamRes = res;
      break;
    }

    if (!upstreamRes) {
      return jsonErrorResponse(502, 'No upstream response received.');
    }

    if (!upstreamRes.ok) {
      return jsonErrorResponse(
        upstreamRes.status,
        `Upstream image server returned HTTP ${upstreamRes.status}.`,
      );
    }

    const contentLengthHeader = upstreamRes.headers.get('content-length');
    if (contentLengthHeader) {
      const len = Number(contentLengthHeader);
      if (Number.isFinite(len) && len > MAX_IMAGE_BYTES) {
        return jsonErrorResponse(413, 'Upstream image exceeds maximum allowed size.');
      }
    }

    const rawContentType = upstreamRes.headers.get('content-type') || '';
    if (!isAcceptableImageContentType(rawContentType, currentUrl)) {
      return jsonErrorResponse(
        415,
        `Upstream resource is not a valid image (${rawContentType || 'unknown'}).`,
      );
    }

    const safeContentType = rawContentType.toLowerCase().startsWith('image/')
      ? rawContentType
      : 'image/jpeg';

    return new Response(request.method === 'HEAD' ? null : upstreamRes.body, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': safeContentType,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return jsonErrorResponse(
      isAbort ? 504 : 502,
      isAbort ? 'Upstream image fetch timed out.' : 'Failed to fetch upstream map image.',
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      ...CORS_HEADERS,
      'Access-Control-Max-Age': '86400',
    },
  });
}

export async function onRequestGet(context: MapProxyPagesContext): Promise<Response> {
  return handleMapProxyRequest(context.request);
}
