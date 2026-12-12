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
const MAX_EXTRACT_BYTES = 1_500_000;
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
    return { valid: false, error: 'Missing or invalid target URL.' };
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

function isAcceptableExtractContentType(contentTypeHeader: string, targetUrl: URL): boolean {
  const ct = contentTypeHeader.toLowerCase().split(';')[0].trim();
  if (!ct) {
    return /\.(json|geojson|html?|txt|xml)(\?|$)/i.test(targetUrl.pathname);
  }
  return (
    ct === 'application/json' ||
    ct === 'application/geo+json' ||
    ct === 'application/ld+json' ||
    ct.endsWith('+json') ||
    ct === 'text/html' ||
    ct === 'application/xhtml+xml' ||
    ct === 'text/plain' ||
    ct === 'application/xml' ||
    ct === 'text/xml'
  );
}

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

export interface ExtractedCoordCandidate {
  title: string;
  x: number;
  y: number;
  category?: string;
}

function collectCoordsFromUnknownJson(
  node: unknown,
  out: ExtractedCoordCandidate[],
  depth = 0,
): void {
  if (out.length >= 40 || depth > 5 || !node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (out.length >= 40) break;
      collectCoordsFromUnknownJson(item, out, depth + 1);
    }
    return;
  }
  const obj = node as Record<string, unknown>;
  const rawX = obj.x ?? obj.lng ?? obj.lon ?? obj.longitude;
  const rawY = obj.y ?? obj.z ?? obj.lat ?? obj.latitude;
  const numX = typeof rawX === 'number' || typeof rawX === 'string' ? Number(rawX) : NaN;
  const numY = typeof rawY === 'number' || typeof rawY === 'string' ? Number(rawY) : NaN;
  if (Number.isFinite(numX) && Number.isFinite(numY)) {
    const rawTitle =
      (typeof obj.title === 'string' && obj.title) ||
      (typeof obj.name === 'string' && obj.name) ||
      (typeof obj.label === 'string' && obj.label) ||
      '';
    const title = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 90);
    if (title.length >= 2 && !/https?:\/\/|<script/i.test(title)) {
      const cat = typeof obj.category === 'string' ? obj.category.trim().slice(0, 32) : undefined;
      out.push({ title, x: numX, y: numY, ...(cat ? { category: cat } : {}) });
    }
  }
  for (const value of Object.values(obj)) {
    if (out.length >= 40) break;
    if (value && typeof value === 'object') {
      collectCoordsFromUnknownJson(value, out, depth + 1);
    }
  }
}

export function extractSanitizedContentPayload(params: {
  rawBody: string;
  contentType: string;
  finalUrl: string;
  truncated: boolean;
}): {
  ok: true;
  mode: 'extract';
  kind: 'json' | 'html' | 'text';
  finalUrl: string;
  contentType: string;
  title: string;
  description: string;
  textExcerpt: string;
  extractedCoords: ExtractedCoordCandidate[];
  links: string[];
  truncated: boolean;
  fetchedAt: string;
} {
  const ct = params.contentType.toLowerCase().split(';')[0].trim();
  const isJson =
    ct.includes('json') ||
    (params.rawBody.trim().startsWith('{') && params.rawBody.trim().endsWith('}')) ||
    (params.rawBody.trim().startsWith('[') && params.rawBody.trim().endsWith(']'));

  const extractedCoords: ExtractedCoordCandidate[] = [];
  const links: string[] = [];

  if (isJson) {
    let title = '';
    let description = '';
    let normalizedText = params.rawBody.trim();
    try {
      const parsed = JSON.parse(params.rawBody) as unknown;
      collectCoordsFromUnknownJson(parsed, extractedCoords);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rec = parsed as Record<string, unknown>;
        if (typeof rec.title === 'string') title = rec.title.trim().slice(0, 140);
        else if (typeof rec.name === 'string') title = rec.name.trim().slice(0, 140);
        if (typeof rec.description === 'string') description = rec.description.trim().slice(0, 320);
      }
      normalizedText = JSON.stringify(parsed);
    } catch {
      // Keep bounded raw text if JSON is partially truncated
    }

    return {
      ok: true,
      mode: 'extract',
      kind: 'json',
      finalUrl: params.finalUrl,
      contentType: ct || 'application/json',
      title,
      description,
      textExcerpt: normalizedText.slice(0, 16_000),
      extractedCoords,
      links,
      truncated: params.truncated || normalizedText.length > 16_000,
      fetchedAt: new Date().toISOString(),
    };
  }

  const isHtml = ct === 'text/html' || ct === 'application/xhtml+xml' || /<html|<body|<head/i.test(params.rawBody);
  if (isHtml) {
    const html = params.rawBody;
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const metaDescMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i) ||
      html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["']/i) ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([\s\S]*?)["']/i);
    const title = decodeBasicHtmlEntities((titleMatch?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 160);
    const description = decodeBasicHtmlEntities((metaDescMatch?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 320);

    // Extract JSON-LD blocks if any exist for game coordinates/guides before stripping scripts
    const ldJsonRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let ldMatch: RegExpExecArray | null;
    while ((ldMatch = ldJsonRegex.exec(html)) !== null && extractedCoords.length < 40) {
      try {
        const parsedLd = JSON.parse(ldMatch[1]) as unknown;
        collectCoordsFromUnknownJson(parsedLd, extractedCoords);
      } catch {
        // ignore invalid JSON-LD
      }
    }

    // Extract safe direct HTTPS map image / guide URLs (skipping google.com/url wrappers & private hosts)
    const hrefRegex = /(?:href|src)=["'](https?:\/\/[^"'\s<>]+)["']/gi;
    const seenLinks = new Set<string>();
    let hrefMatch: RegExpExecArray | null;
    while ((hrefMatch = hrefRegex.exec(html)) !== null && links.length < 20) {
      const check = validateMapProxyTargetUrl(hrefMatch[1]);
      if (check.valid && check.url && !seenLinks.has(check.url.toString())) {
        seenLinks.add(check.url.toString());
        links.push(check.url.toString());
      }
    }

    // Strip all script, style, noscript, svg, comments, and remaining tags
    const strippedText = decodeBasicHtmlEntities(
      html
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(script|style|noscript|svg|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, '\n')
        .replace(/<[^>]+>/g, ' '),
    )
      .replace(/[ \t\r\f\v]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return {
      ok: true,
      mode: 'extract',
      kind: 'html',
      finalUrl: params.finalUrl,
      contentType: ct || 'text/html',
      title,
      description,
      textExcerpt: strippedText.slice(0, 16_000),
      extractedCoords,
      links,
      truncated: params.truncated || strippedText.length > 16_000,
      fetchedAt: new Date().toISOString(),
    };
  }

  const normalizedPlain = params.rawBody.replace(/\s+/g, ' ').trim();
  return {
    ok: true,
    mode: 'extract',
    kind: 'text',
    finalUrl: params.finalUrl,
    contentType: ct || 'text/plain',
    title: '',
    description: '',
    textExcerpt: normalizedPlain.slice(0, 16_000),
    extractedCoords,
    links,
    truncated: params.truncated || normalizedPlain.length > 16_000,
    fetchedAt: new Date().toISOString(),
  };
}

async function readBoundedTextBody(res: Response, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const full = await res.text();
    return { text: full.slice(0, maxBytes), truncated: full.length > maxBytes };
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      const remaining = maxBytes - total;
      if (value.byteLength >= remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder('utf-8', { fatal: false }).decode(merged), truncated };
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
  const mode = (reqUrl.searchParams.get('mode') || 'image').trim().toLowerCase();
  const isExtractMode = mode === 'extract';
  if (mode !== 'image' && mode !== 'extract') {
    return jsonErrorResponse(400, 'Unsupported proxy mode.');
  }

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
        method: !isExtractMode && request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: isExtractMode
            ? 'application/json,application/geo+json,text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5'
            : 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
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
        isExtractMode
          ? `Upstream extract source returned HTTP ${upstreamRes.status}.`
          : `Upstream image server returned HTTP ${upstreamRes.status}.`,
      );
    }

    const contentLengthHeader = upstreamRes.headers.get('content-length');
    const rawContentType = upstreamRes.headers.get('content-type') || '';

    if (isExtractMode) {
      if (contentLengthHeader) {
        const len = Number(contentLengthHeader);
        if (Number.isFinite(len) && len > MAX_EXTRACT_BYTES * 4) {
          return jsonErrorResponse(413, 'Upstream document exceeds maximum extraction limit.');
        }
      }

      if (!isAcceptableExtractContentType(rawContentType, currentUrl)) {
        return jsonErrorResponse(
          415,
          `Upstream resource is not extractable JSON or text/HTML (${rawContentType || 'unknown'}).`,
        );
      }

      const { text, truncated } = await readBoundedTextBody(upstreamRes, MAX_EXTRACT_BYTES);
      const extracted = extractSanitizedContentPayload({
        rawBody: text,
        contentType: rawContentType,
        finalUrl: currentUrl.toString(),
        truncated,
      });

      return new Response(JSON.stringify(extracted), {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (contentLengthHeader) {
      const len = Number(contentLengthHeader);
      if (Number.isFinite(len) && len > MAX_IMAGE_BYTES) {
        return jsonErrorResponse(413, 'Upstream image exceeds maximum allowed size.');
      }
    }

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
      isAbort ? 'Upstream fetch timed out.' : 'Failed to fetch upstream resource.',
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
