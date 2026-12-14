import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  EmailAuthProvider,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
  User,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { PlatformLocale } from './types';

export const DRIVE_BACKUP_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const REDIRECT_STARTED_CODE = 'auth/redirect-initiated';

const optionalDatabaseId = (
  firebaseConfig as { firestoreDatabaseId?: string }
).firestoreDatabaseId?.trim();

const explicitFirestoreEnabled = (
  firebaseConfig as { firestoreEnabled?: boolean }
).firestoreEnabled;

export function isFirestoreCloudEnabled(): boolean {
  if (explicitFirestoreEnabled === true) return true;
  if (
    optionalDatabaseId &&
    optionalDatabaseId !== '(default)' &&
    explicitFirestoreEnabled !== false
  ) {
    return true;
  }
  return false;
}

export const firebaseApp = initializeApp(firebaseConfig);
export const db = optionalDatabaseId
  ? getFirestore(firebaseApp, optionalDatabaseId)
  : getFirestore(firebaseApp);
export const auth = getAuth(firebaseApp);

// Strict minimal identity scopes only (openid, email, profile) — never request Drive or extra scopes on sign-in
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function getFirebaseAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  const raw = err instanceof Error ? err.message : String(err || '');
  const match = raw.match(/\((auth\/[a-z0-9-]+)\)/i) || raw.match(/(auth\/[a-z0-9-]+)/i);
  return match ? match[1].toLowerCase() : '';
}

export function formatFirebaseAuthError(err: unknown, lang: PlatformLocale = 'ar'): string {
  const isAr = lang === 'ar';
  const code = getFirebaseAuthErrorCode(err);
  const raw = err instanceof Error ? err.message : String(err || '');
  const currentHost =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : '';

  if (code === 'auth/unauthorized-domain' || raw.includes('unauthorized-domain')) {
    return isAr
      ? `النطاق الحالي (${currentHost || 'preview'}) غير مضاف في Authorized Domains داخل Firebase Console. أضفه في إعدادات المصادقة أو استخدم الدخول بكلمة مرور الخادم أدناه فوراً.`
      : `Current domain (${currentHost || 'preview'}) is not in Firebase Authorized Domains. Add it in Firebase Console or use Server Owner Passcode below.`;
  }
  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/popup-blocked-iframe' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return isAr
      ? 'المتصفح أو نافذة المعاينة المدمجة حظر نافذة Google المنبثقة. افتح الموقع في تبويب مستقل أو استخدم الدخول بكلمة مرور المالك أدناه.'
      : 'Browser or embedded preview blocked the Google popup. Open the app in a standalone tab or use the Server Owner Passcode below.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return isAr
      ? 'تم إغلاق نافذة تسجيل الدخول قبل الإتمام.'
      : 'Sign-in window was closed before completing.';
  }
  if (code === 'auth/operation-not-allowed' || raw.includes('PASSWORD_LOGIN_DISABLED')) {
    return isAr
      ? 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل في Firebase Console — استخدم Google أو كلمة مرور الخادم.'
      : 'Email/Password sign-in is disabled in Firebase Console — use Google Sign-In or Server Owner Passcode.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return isAr
      ? 'البريد أو كلمة المرور غير صحيحة، أو لم تُربط كلمة مرور بحساب Google بعد.'
      : 'Incorrect email or password, or no password is linked to this Google account yet.';
  }
  if (code === 'auth/too-many-requests') {
    return isAr
      ? 'محاولات كثيرة متتالية. انتظر قليلاً ثم أعد المحاولة.'
      : 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return isAr
      ? 'تعذر الاتصال بخدمة المصادقة. تحقق من الشبكة أو مانع الإعلانات.'
      : 'Network error reaching Firebase Auth. Check your connection or ad-blocker.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return isAr
      ? 'المتصفح يمنع تخزين الجلسة (Third-Party Cookies). فعّل الكوكيز أو افتح الموقع في متصفح Chrome/Safari مباشرة.'
      : 'Browser blocked web storage / third-party cookies required for redirect sign-in. Enable cookies or use a standard browser tab.';
  }
  return isAr
    ? `تعذر إتمام تسجيل الدخول عبر Google (${code || 'auth-error'}). يمكنك استخدام كلمة مرور المالك أدناه.`
    : `Google Sign-In failed (${code || 'auth-error'}). You can use the Server Owner Passcode below.`;
}

// Strict in-memory cache ONLY for Google Drive OAuth access token (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedDriveAccessToken = null;
  }
});

export function getInMemoryDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearInMemoryDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export async function consumeFirebaseRedirectResult(): Promise<{
  user: User | null;
  error: unknown | null;
}> {
  try {
    const result = await getRedirectResult(auth);
    return { user: result?.user ?? null, error: null };
  } catch (err) {
    return { user: null, error: err };
  }
}

export async function signInWithGoogle(): Promise<User> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // ignore storage-restricted persistence errors and proceed with default auth persistence
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    const code = getFirebaseAuthErrorCode(err);
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      if (!isEmbeddedIframe()) {
        await signInWithRedirect(auth, googleProvider);
        const redirectErr = new Error('Redirecting to Google Sign-In...') as Error & {
          code?: string;
        };
        redirectErr.code = REDIRECT_STARTED_CODE;
        throw redirectErr;
      }
      const iframeErr = new Error('Google popup was blocked inside embedded frame.') as Error & {
        code?: string;
      };
      iframeErr.code = 'auth/popup-blocked-iframe';
      throw iframeErr;
    }
    throw err;
  }
}

/**
 * Interactive OAuth flow requesting Google Drive file scope (`drive.file`)
 * strictly on explicit user action, caching the access token in memory only.
 */
export async function authorizeGoogleDriveAccess(): Promise<{
  user: User;
  accessToken: string;
}> {
  const driveProvider = new GoogleAuthProvider();
  driveProvider.addScope(DRIVE_BACKUP_SCOPE);
  driveProvider.setCustomParameters({ prompt: 'consent select_account' });

  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Drive access token from Google sign-in.');
  }
  cachedDriveAccessToken = credential.accessToken;
  return { user: result.user, accessToken: cachedDriveAccessToken };
}

export async function signInAdminWithEmail(email: string, password: string): Promise<User> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // ignore persistence warning
  }
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export function hasPasswordAuthProvider(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ mode: 'updated' | 'linked' }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated admin session found.');
  }

  if (!hasPasswordAuthProvider(user)) {
    const cred = EmailAuthProvider.credential(user.email, newPassword);
    await linkWithCredential(user, cred);
    return { mode: 'linked' };
  }

  if (currentPassword.trim()) {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
  }
  await updatePassword(user, newPassword);
  return { mode: 'updated' };
}

export async function changeAdminEmail(
  currentPassword: string,
  newEmail: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated admin session found.');
  }

  if (hasPasswordAuthProvider(user) && currentPassword.trim()) {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
  }

  await verifyBeforeUpdateEmail(user, newEmail.trim());
}

export async function sendAdminPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

async function testConnection(): Promise<void> {
  if (!isFirestoreCloudEnabled()) return;
  try {
    await getDoc(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore server offline — continuing with local cache.');
    }
  }
}

const isVitestUnitTest =
  typeof process !== 'undefined' && Boolean(process.env?.VITEST);

if (!isVitestUnitTest && isFirestoreCloudEnabled()) {
  void testConnection();
}
