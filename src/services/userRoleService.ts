import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, isFirestoreCloudEnabled } from '../firebase';
import { isOwnerAdminEmail, resolveActiveBackendProvider } from '../config/backendConfig';
import type { ServerAdminSession } from './adminServerAuthService';
import { handleFirestoreError, OperationType } from './communityMarkersService';

export type AccountRole = 'admin' | 'user';

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  role: AccountRole;
  createdAtMs: number;
  updatedAtMs: number;
}

export function resolveInitialRoleForEmail(email: string | null | undefined): AccountRole {
  return isOwnerAdminEmail(email) ? 'admin' : 'user';
}

export function isEffectiveAdminSession(params: {
  user: User | null;
  userRole: AccountRole;
  serverAdminSession?: ServerAdminSession | null;
}): boolean {
  if (params.serverAdminSession?.authenticated) return true;
  if (!params.user) return false;
  return params.userRole === 'admin' || isOwnerAdminEmail(params.user.email);
}

export function isRegularSignedInUser(params: {
  user: User | null;
  userRole: AccountRole;
  serverAdminSession?: ServerAdminSession | null;
}): boolean {
  if (!params.user) return false;
  return !isEffectiveAdminSession(params);
}

export async function syncSignedInUserProfile(user: User): Promise<AccountRole> {
  const fallbackRole = resolveInitialRoleForEmail(user.email);
  if (
    resolveActiveBackendProvider() !== 'firebase' ||
    !isFirestoreCloudEnabled() ||
    !user.emailVerified ||
    !user.email
  ) {
    return fallbackRole;
  }

  const profilePath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const cleanName = (user.displayName || user.email.split('@')[0] || 'Explorer').trim().slice(0, 80);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email.trim().slice(0, 160),
        displayName: cleanName,
        role: fallbackRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return fallbackRole;
    }

    const data = snap.data();
    const docRole: AccountRole = data?.role === 'admin' ? 'admin' : 'user';
    if (cleanName && data?.displayName !== cleanName) {
      await updateDoc(ref, {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
    return docRole === 'admin' || isOwnerAdminEmail(user.email) ? 'admin' : 'user';
  } catch (err) {
    console.warn(`User profile sync fallback for ${profilePath}:`, err);
    return fallbackRole;
  }
}

export function subscribeMyUserRole(
  user: User | null,
  onRole: (role: AccountRole) => void,
): () => void {
  if (!user) {
    onRole('user');
    return () => {};
  }

  const initialRole = resolveInitialRoleForEmail(user.email);
  onRole(initialRole);

  if (resolveActiveBackendProvider() !== 'firebase' || !isFirestoreCloudEnabled()) {
    return () => {};
  }

  void syncSignedInUserProfile(user).then((resolved) => {
    onRole(resolved);
  });

  const unsub = onSnapshot(
    doc(db, 'users', user.uid),
    (snap) => {
      if (snap.exists()) {
        const docRole = snap.data()?.role === 'admin' ? 'admin' : 'user';
        onRole(docRole === 'admin' || isOwnerAdminEmail(user.email) ? 'admin' : 'user');
      } else {
        onRole(initialRole);
      }
    },
    (err) => {
      console.warn(`Role subscription fallback for users/${user.uid}:`, err);
      onRole(initialRole);
    },
  );

  return unsub;
}

export async function listUserProfilesForAdmin(): Promise<UserProfileRecord[]> {
  if (resolveActiveBackendProvider() !== 'firebase' || !isFirestoreCloudEnabled()) return [];
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        email: String(data.email || ''),
        displayName: String(data.displayName || data.email || d.id),
        role: data.role === 'admin' ? 'admin' : 'user',
        createdAtMs:
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : 0,
        updatedAtMs:
          data.updatedAt && typeof data.updatedAt.toMillis === 'function'
            ? data.updatedAt.toMillis()
            : 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserAccountRole(
  targetUid: string,
  nextRole: AccountRole,
): Promise<void> {
  if (!isFirestoreCloudEnabled()) return;
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
