/**
 * External Backend & Static Persistence Configuration
 * --------------------------------------------------
 * By default ('auto'), the app loads static JSON files from `./data/...`
 * and stores visitor markers, votes, and drafts locally in LocalStorage.
 * If Firebase is signed in or Supabase public credentials are configured,
 * community data syncs with the cloud backend as well.
 *
 * To connect Supabase in the future:
 * 1. Set VITE_BACKEND_PROVIDER="supabase" (or leave "auto") in your repo secrets / .env
 * 2. Set VITE_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
 * 3. Set VITE_SUPABASE_ANON_KEY="YOUR_PUBLIC_ANON_KEY"
 */
import {
  DEFAULT_PRIMARY_OWNER_EMAIL,
  getPrimaryOwnerEmail,
  isAuthorizedAdminEmail,
} from '../services/adminAccessService';

export type BackendProviderMode = 'auto' | 'local' | 'firebase' | 'supabase';

export interface BackendConfig {
  provider: BackendProviderMode;
  ownerAdminEmail: string;
  staticCatalogPath: string;
  staticMapsDir: string;
  antiSpam: {
    markerCooldownMs: number;
    autoVerifyMinConfirms: number;
    autoVerifyMinRatio: number;
    autoDeleteMinRejects: number;
    autoDeleteNetScore: number;
  };
  supabase: {
    url: string;
    anonKey: string;
    markersTable: string;
    votesTable: string;
  };
}

function readEnv(key: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.[key]?.trim() || '';
  } catch {
    return '';
  }
}

const rawProvider = readEnv('VITE_BACKEND_PROVIDER') as BackendProviderMode;
const validProviders: readonly BackendProviderMode[] = ['auto', 'local', 'firebase', 'supabase'];

export const BACKEND_CONFIG: BackendConfig = {
  provider: validProviders.includes(rawProvider) ? rawProvider : 'auto',
  ownerAdminEmail: getPrimaryOwnerEmail(readEnv('VITE_ADMIN_EMAIL') || DEFAULT_PRIMARY_OWNER_EMAIL),
  staticCatalogPath: './data/games.json',
  staticMapsDir: './data/maps',
  antiSpam: {
    markerCooldownMs: 30_000,
    autoVerifyMinConfirms: 5,
    autoVerifyMinRatio: 0.7,
    autoDeleteMinRejects: 3,
    autoDeleteNetScore: -3,
  },
  supabase: {
    url: readEnv('VITE_SUPABASE_URL').replace(/\/+$/, ''),
    anonKey: readEnv('VITE_SUPABASE_ANON_KEY'),
    markersTable: readEnv('VITE_SUPABASE_MARKERS_TABLE') || 'community_markers',
    votesTable: readEnv('VITE_SUPABASE_VOTES_TABLE') || 'marker_votes',
  },
};

export function isOwnerAdminEmail(email: string | null | undefined): boolean {
  return isAuthorizedAdminEmail(email, readEnv('VITE_ADMIN_EMAIL') || DEFAULT_PRIMARY_OWNER_EMAIL);
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    BACKEND_CONFIG.supabase.url &&
      BACKEND_CONFIG.supabase.anonKey &&
      /^https:\/\/.+/.test(BACKEND_CONFIG.supabase.url),
  );
}

export function resolveActiveBackendProvider(): 'local' | 'firebase' | 'supabase' {
  if (BACKEND_CONFIG.provider === 'local') return 'local';
  if (BACKEND_CONFIG.provider === 'supabase') {
    return isSupabaseConfigured() ? 'supabase' : 'local';
  }
  if (BACKEND_CONFIG.provider === 'firebase') return 'firebase';
  if (isSupabaseConfigured()) return 'supabase';
  return 'firebase';
}
