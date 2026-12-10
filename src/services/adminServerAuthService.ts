export interface ServerAdminAuthStatus {
  available: boolean;
  mode: 'needs_claim' | 'passcode_ready';
  source: 'env' | 'claimed' | 'unclaimed';
}

export interface ServerAdminSession {
  authenticated: boolean;
  role: 'owner';
  source: 'env' | 'claimed';
  expiresAt: number;
}

// Strict in-memory Bearer token ONLY (never stored in localStorage or sessionStorage)
let inMemoryAdminBearerToken: string | null = null;

export function getInMemoryAdminBearerToken(): string | null {
  return inMemoryAdminBearerToken;
}

export function clearInMemoryAdminBearerToken(): void {
  inMemoryAdminBearerToken = null;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function fetchServerAdminStatus(): Promise<ServerAdminAuthStatus | null> {
  try {
    const res = await fetch('/api/admin-auth/status', { method: 'GET' });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as Partial<ServerAdminAuthStatus>;
    if (!data?.available || !data.mode || !data.source) return null;
    return {
      available: true,
      mode: data.mode,
      source: data.source,
    };
  } catch {
    return null;
  }
}

export async function claimServerAdminPassword(password: string): Promise<ServerAdminSession> {
  const res = await fetch('/api/admin-auth/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || typeof data.token !== 'string') {
    throw new Error(
      typeof data.error === 'string' ? data.error : 'Could not set first-run owner password.',
    );
  }
  inMemoryAdminBearerToken = data.token;
  return {
    authenticated: true,
    role: 'owner',
    source: data.source === 'env' ? 'env' : 'claimed',
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000,
  };
}

export async function loginWithServerAdminPasscode(password: string): Promise<ServerAdminSession> {
  const res = await fetch('/api/admin-auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || typeof data.token !== 'string') {
    const err = new Error(
      typeof data.error === 'string' ? data.error : 'Invalid owner password.',
    ) as Error & { code?: string };
    if (typeof data.code === 'string') err.code = data.code;
    throw err;
  }
  inMemoryAdminBearerToken = data.token;
  return {
    authenticated: true,
    role: 'owner',
    source: data.source === 'env' ? 'env' : 'claimed',
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000,
  };
}

export async function verifyServerAdminSession(): Promise<ServerAdminSession | null> {
  if (!inMemoryAdminBearerToken) return null;
  try {
    const res = await fetch('/api/admin-auth/session', {
      method: 'GET',
      headers: { Authorization: `Bearer ${inMemoryAdminBearerToken}` },
    });
    if (!res.ok) {
      inMemoryAdminBearerToken = null;
      return null;
    }
    const data = await parseJsonSafe(res);
    if (!data.authenticated) {
      inMemoryAdminBearerToken = null;
      return null;
    }
    return {
      authenticated: true,
      role: 'owner',
      source: data.source === 'env' ? 'env' : 'claimed',
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000,
    };
  } catch {
    return null;
  }
}

export async function logoutServerAdmin(): Promise<void> {
  const token = inMemoryAdminBearerToken;
  inMemoryAdminBearerToken = null;
  if (!token) return;
  try {
    await fetch('/api/admin-auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore network errors on logout
  }
}

export async function changeServerAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!inMemoryAdminBearerToken) {
    throw new Error('Not authenticated with a server owner session.');
  }
  const res = await fetch('/api/admin-auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminBearerToken}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(
      typeof data.error === 'string' ? data.error : 'Could not update server password.',
    );
  }
}
