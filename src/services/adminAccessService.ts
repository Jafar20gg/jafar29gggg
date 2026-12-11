export type AdminAccessRole = 'owner' | 'admin' | 'moderator';

export interface AdminPersonEntry {
  id: string;
  name: string;
  email: string;
  role: AdminAccessRole;
  addedAtMs: number;
}

export const DEFAULT_PRIMARY_OWNER_EMAIL = 'jafar20gg@gmail.com';
export const DEFAULT_AUTHORIZED_OWNER_EMAILS: readonly string[] = [
  'jafar20gg@gmail.com',
  'x2b5tarsdq@gmail.com',
  'kamxn87dk@gmail.com',
];
export const ADMIN_ACCESS_EVENT = 'atlas:admin-access-updated';

const ADMIN_ROSTER_STORAGE_KEY = 'owner_admin_access_roster_v1';
const PRIMARY_EMAIL_OVERRIDE_KEY = 'owner_primary_email_override_v1';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function dispatchAdminAccessUpdate() {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ADMIN_ACCESS_EVENT));
    }
  } catch {
    // ignore
  }
}

export function getPrimaryOwnerEmail(envDefault?: string): string {
  try {
    const override = getSafeStorage()?.getItem(PRIMARY_EMAIL_OVERRIDE_KEY)?.trim().toLowerCase();
    if (override && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(override)) {
      return override;
    }
  } catch {
    // ignore
  }
  return (envDefault || DEFAULT_PRIMARY_OWNER_EMAIL).trim().toLowerCase();
}

export function setPrimaryOwnerEmail(newEmail: string): string {
  const clean = newEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new Error('Invalid email format.');
  }
  try {
    getSafeStorage()?.setItem(PRIMARY_EMAIL_OVERRIDE_KEY, clean);
    dispatchAdminAccessUpdate();
  } catch {
    // ignore
  }
  return clean;
}

export function loadAdminRoster(): AdminPersonEntry[] {
  try {
    const raw = getSafeStorage()?.getItem(ADMIN_ROSTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AdminPersonEntry =>
          Boolean(
            item &&
              typeof item.id === 'string' &&
              typeof item.email === 'string' &&
              typeof item.name === 'string',
          ),
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

function saveAdminRoster(list: AdminPersonEntry[]): AdminPersonEntry[] {
  const clean = list.slice(0, 50);
  try {
    getSafeStorage()?.setItem(ADMIN_ROSTER_STORAGE_KEY, JSON.stringify(clean));
    dispatchAdminAccessUpdate();
  } catch {
    // ignore
  }
  return clean;
}

export function addAdminPerson(input: {
  name: string;
  email: string;
  role: 'admin' | 'moderator';
}): AdminPersonEntry[] {
  const cleanName = input.name.trim().slice(0, 60);
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Valid name and email are required.');
  }

  const current = loadAdminRoster();
  if (
    cleanEmail === getPrimaryOwnerEmail() ||
    DEFAULT_AUTHORIZED_OWNER_EMAILS.includes(cleanEmail) ||
    current.some((p) => p.email.toLowerCase() === cleanEmail)
  ) {
    throw new Error('This email already has admin access.');
  }

  const entry: AdminPersonEntry = {
    id: `adm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    email: cleanEmail,
    role: input.role,
    addedAtMs: Date.now(),
  };

  return saveAdminRoster([entry, ...current]);
}

export function removeAdminPerson(id: string): AdminPersonEntry[] {
  const remaining = loadAdminRoster().filter((p) => p.id !== id);
  return saveAdminRoster(remaining);
}

export function isAuthorizedAdminEmail(
  email: string | null | undefined,
  envDefault?: string,
): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  if (DEFAULT_AUTHORIZED_OWNER_EMAILS.includes(normalized)) return true;
  if (normalized === getPrimaryOwnerEmail(envDefault)) return true;

  return loadAdminRoster().some((p) => p.email.trim().toLowerCase() === normalized);
}
