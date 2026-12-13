export interface AdminAuthPagesEnv {
  ADMIN_PASSCODE?: string;
  ADMIN_SESSION_SECRET?: string;
  [key: string]: unknown;
}

export interface AdminAuthPagesContext {
  request: Request;
  env?: AdminAuthPagesEnv;
  params?: { path?: string | string[] };
}

interface EdgeAdminTokenPayload {
  sub: 'owner';
  role: 'owner';
  source: 'env';
  iat: number;
  exp: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function readEnvStr(env: AdminAuthPagesEnv | undefined, key: string): string {
  const fromEnv = env && typeof env[key] === 'string' ? (env[key] as string).trim() : '';
  if (fromEnv) return fromEnv;
  if (typeof process !== 'undefined' && process.env) {
    return (process.env[key] || '').trim();
  }
  return '';
}

function corsHeaders(request: Request): Record<string, string> {
  const reqOrigin = request.headers.get('origin');
  const reqUrl = new URL(request.url);
  const allowedOrigin = reqOrigin || reqUrl.origin;
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function toBufferSource(bytes: Uint8Array): BufferSource {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', toBufferSource(encoder.encode(value)));
  return new Uint8Array(digest);
}

async function deriveSessionSecret(passcode: string, configuredSecret: string): Promise<Uint8Array> {
  if (configuredSecret) {
    return sha256Bytes(`atlas-admin-secret:${configuredSecret}`);
  }
  return sha256Bytes(`atlas-edge-session:${passcode}:v1`);
}

async function signHmacToken(payload: EdgeAdminTokenPayload, secretBytes: Uint8Array): Promise<string> {
  const encodedPayload = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw',
    toBufferSource(secretBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, toBufferSource(encoder.encode(encodedPayload)));
  return `${encodedPayload}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyHmacToken(
  token: string,
  secretBytes: Uint8Array,
): Promise<EdgeAdminTokenPayload | null> {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      toBufferSource(secretBytes),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const sigBytes = fromBase64Url(providedSig);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      toBufferSource(sigBytes),
      toBufferSource(encoder.encode(encodedPayload)),
    );
    if (!valid) return null;

    const payload = JSON.parse(
      decoder.decode(fromBase64Url(encodedPayload)),
    ) as EdgeAdminTokenPayload;
    if (!payload || payload.sub !== 'owner' || payload.role !== 'owner') return null;
    if (typeof payload.exp !== 'number' || Date.now() >= payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function handleEdgeAdminAuthRequest(
  request: Request,
  env?: AdminAuthPagesEnv,
): Promise<Response> {
  const headers = corsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  const url = new URL(request.url);
  const subPath = url.pathname.replace(/^\/api\/admin-auth\/?/, '').replace(/\/+$/, '').toLowerCase();
  const passcode = readEnvStr(env, 'ADMIN_PASSCODE');
  const sessionSecret = readEnvStr(env, 'ADMIN_SESSION_SECRET');

  if (subPath === 'status' && request.method === 'GET') {
    if (!passcode) {
      return new Response(
        JSON.stringify({
          available: false,
          mode: 'needs_claim',
          source: 'unclaimed',
          reason: 'Set ADMIN_PASSCODE in Cloudflare Pages environment secrets or sign in with Google.',
        }),
        { status: 200, headers },
      );
    }
    return new Response(
      JSON.stringify({
        available: true,
        mode: 'passcode_ready',
        source: 'env',
      }),
      { status: 200, headers },
    );
  }

  if (subPath === 'login' && request.method === 'POST') {
    if (!passcode) {
      return new Response(
        JSON.stringify({
          error: 'ADMIN_PASSCODE is not configured on Cloudflare Pages secrets. Sign in with Google Owner account instead.',
          code: 'PASSCODE_NOT_CONFIGURED',
        }),
        { status: 503, headers },
      );
    }

    let body: { password?: unknown } = {};
    try {
      body = (await request.json()) as { password?: unknown };
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON body.', code: 'INVALID_JSON' }), {
        status: 400,
        headers,
      });
    }

    const candidate = typeof body.password === 'string' ? body.password.trim() : '';
    if (!candidate) {
      return new Response(JSON.stringify({ error: 'Password is required.', code: 'MISSING_PASSWORD' }), {
        status: 400,
        headers,
      });
    }

    const [a, b] = await Promise.all([sha256Bytes(candidate), sha256Bytes(passcode)]);
    if (!timingSafeEqualBytes(a, b)) {
      return new Response(JSON.stringify({ error: 'Invalid admin passcode.', code: 'INVALID_CREDENTIALS' }), {
        status: 401,
        headers,
      });
    }

    const iat = Date.now();
    const exp = iat + SESSION_TTL_MS;
    const secretBytes = await deriveSessionSecret(passcode, sessionSecret);
    const token = await signHmacToken(
      { sub: 'owner', role: 'owner', source: 'env', iat, exp },
      secretBytes,
    );

    return new Response(
      JSON.stringify({
        token,
        expiresAt: exp,
        role: 'owner',
        source: 'env',
      }),
      { status: 200, headers },
    );
  }

  if (subPath === 'session' && request.method === 'GET') {
    if (!passcode) {
      return new Response(JSON.stringify({ authenticated: false }), { status: 401, headers });
    }
    const authHeader = request.headers.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ authenticated: false }), { status: 401, headers });
    }
    const token = authHeader.slice(7).trim();
    const secretBytes = await deriveSessionSecret(passcode, sessionSecret);
    const payload = await verifyHmacToken(token, secretBytes);
    if (!payload) {
      return new Response(JSON.stringify({ authenticated: false }), { status: 401, headers });
    }
    return new Response(
      JSON.stringify({
        authenticated: true,
        role: payload.role,
        source: payload.source,
        expiresAt: payload.exp,
      }),
      { status: 200, headers },
    );
  }

  if (subPath === 'logout' && request.method === 'POST') {
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }

  return new Response(JSON.stringify({ error: 'Unsupported admin-auth route.' }), {
    status: 404,
    headers,
  });
}

export async function onRequest(context: AdminAuthPagesContext): Promise<Response> {
  return handleEdgeAdminAuthRequest(context.request, context.env);
}
