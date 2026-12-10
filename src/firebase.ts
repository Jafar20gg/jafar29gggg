import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  confirmPasswordReset,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
  verifyPasswordResetCode,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const DRIVE_BACKUP_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const SCOPES = [DRIVE_BACKUP_SCOPE];

export const firebaseApp = initializeApp(firebaseConfig);
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(firebaseApp);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory cache ONLY for Google Drive OAuth access token (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

// Clean up any legacy emergency override artifact if present
try {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('emergency_owner_session_v1');
  }
} catch {
  // ignore
}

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

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1] : '';
}

export function formatFirebaseAuthError(err: unknown, lang: 'ar' | 'en' | string = 'ar'): {
  code: string;
  cancelled: boolean;
  message: string;
} {
  const code = getFirebaseErrorCode(err);
  const isAr = lang === 'ar';
  const host = typeof window !== 'undefined' ? window.location?.hostname || '' : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      cancelled: true,
      message: isAr ? 'تم إغلاق نافذة تسجيل الدخول قبل إكمالها.' : 'Sign-in popup was closed before completion.',
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? `النطاق الحالي (${host || 'unknown'}) غير مضاف في Firebase Authentication -> Authorized domains لمشروع (${firebaseConfig.projectId}).`
        : `Current domain (${host || 'unknown'}) is not added under Firebase Authentication -> Authorized domains for project (${firebaseConfig.projectId}).`,
    };
  }
  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'المتصفح منع النافذة المنبثقة لتسجيل الدخول. اسمح بالنوافذ المنبثقة لهذا الموقع أو افتحه في متصفح خارجي.'
        : 'Browser blocked the sign-in popup. Please allow popups for this site or open it in a standard browser tab.',
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة. تأكد من تفعيل مزوّد البريد/كلمة المرور أو أعد تعيين كلمة المرور.'
        : 'Invalid email or password. Verify credentials or reset your password.',
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      code,
      cancelled: false,
      message: isAr ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Please enter a valid email address.',
    };
  }
  if (code === 'auth/weak-password') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'كلمة المرور ضعيفة جداً — استخدم 8 أحرف على الأقل مع أرقام أو رموز.'
        : 'Password is too weak — please use at least 8 characters.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'تم حظر المحاولات مؤقتاً لكثرة الطلبات. انتظر دقيقة وحاول مجدداً.'
        : 'Too many attempts. Please wait a minute and try again.',
    };
  }
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'رابط استعادة كلمة المرور منتهي الصلاحية أو استُخدم مسبقاً. اطلب رابطاً جديداً.'
        : 'This password reset link has expired or has already been used. Please request a new link.',
    };
  }
  if (code === 'auth/user-disabled') {
    return {
      code,
      cancelled: false,
      message: isAr ? 'تم تعطيل هذا الحساب مؤقتاً.' : 'This account has been disabled.',
    };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'طريقة تسجيل الدخول هذه غير مفعّلة بعد في إعدادات Firebase Authentication.'
        : 'This sign-in provider is not yet enabled in Firebase Authentication.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'تعذر الاتصال بخوادم المصادقة، تحقق من اتصالك بالإنترنت.'
        : 'Network error while contacting authentication servers. Please check your connection.',
    };
  }
  if (code === 'auth/internal-error' || code === 'auth/web-storage-unsupported') {
    return {
      code,
      cancelled: false,
      message: isAr
        ? 'تعذر حفظ جلسة تسجيل الدخول بسبب قيود الخصوصية/الكوكيز في المتصفح.'
        : 'Could not persist sign-in session due to browser cookie/storage restrictions.',
    };
  }

  return {
    code,
    cancelled: false,
    message: isAr
      ? `تعذر إتمام المصادقة${code ? ` (${code})` : ''}. يرجى المحاولة مرة أخرى.`
      : `Could not complete authentication${code ? ` (${code})` : ''}. Please try again.`,
  };
}

export async function completeGoogleRedirectSignIn(
  lang: 'ar' | 'en' | string = 'ar',
): Promise<{ user: User | null; error: string | null }> {
  try {
    const result = await getRedirectResult(auth);
    return { user: result?.user || null, error: null };
  } catch (err) {
    const formatted = formatFirebaseAuthError(err, lang);
    return {
      user: null,
      error: formatted.cancelled ? null : formatted.message,
    };
  }
}

export async function signInWithGoogle(lang: 'ar' | 'en' | string = 'ar'): Promise<User> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Fallback gracefully if browser blocks persistent storage
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    const isTopLevel =
      typeof window !== 'undefined' &&
      typeof window.top !== 'undefined' &&
      window.self === window.top;

    // On standalone/top-level browsers (like GitHub Pages or mobile Safari), fall back to redirect when popups are blocked
    if (
      isTopLevel &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, googleProvider);
      // Redirect navigates away; return currentUser if immediately available or throw gentle pending error
      if (auth.currentUser) return auth.currentUser;
      throw new Error(
        lang === 'ar'
          ? 'جارٍ التحويل إلى صفحة تسجيل الدخول عبر Google...'
          : 'Redirecting to Google Sign-In...',
      );
    }

    const formatted = formatFirebaseAuthError(err, lang);
    const wrapped = new Error(formatted.message) as Error & { code?: string; cancelled?: boolean };
    wrapped.code = formatted.code;
    wrapped.cancelled = formatted.cancelled;
    throw wrapped;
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

export async function signInWithOwnerEmailPassword(
  email: string,
  password: string,
  lang: 'ar' | 'en' | string = 'ar',
): Promise<User> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error(
      lang === 'ar'
        ? 'أدخل البريد الإلكتروني وكلمة المرور أولاً.'
        : 'Please enter both email and password.',
    );
  }
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Fallback gracefully
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return cred.user;
  } catch (err) {
    const formatted = formatFirebaseAuthError(err, lang);
    const wrapped = new Error(formatted.message) as Error & { code?: string };
    wrapped.code = formatted.code;
    throw wrapped;
  }
}

export async function sendOwnerPasswordResetEmail(
  email: string,
  lang: 'ar' | 'en' | string = 'ar',
): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error(
      lang === 'ar'
        ? 'أدخل بريداً إلكترونياً صحيحاً لإرسال رابط الاستعادة.'
        : 'Enter a valid email address to send the password reset link.',
    );
  }
  try {
    const actionUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : undefined;
    await sendPasswordResetEmail(
      auth,
      cleanEmail,
      actionUrl ? { url: actionUrl, handleCodeInApp: false } : undefined,
    );
  } catch (err) {
    const formatted = formatFirebaseAuthError(err, lang);
    throw new Error(formatted.message);
  }
}

export async function verifyOwnerPasswordResetCode(
  oobCode: string,
  lang: 'ar' | 'en' | string = 'ar',
): Promise<string> {
  try {
    return await verifyPasswordResetCode(auth, oobCode);
  } catch (err) {
    const formatted = formatFirebaseAuthError(err, lang);
    throw new Error(formatted.message);
  }
}

export async function confirmOwnerPasswordReset(
  oobCode: string,
  newPassword: string,
  lang: 'ar' | 'en' | string = 'ar',
): Promise<void> {
  if (newPassword.length < 8) {
    throw new Error(
      lang === 'ar'
        ? 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.'
        : 'New password must be at least 8 characters long.',
    );
  }
  try {
    await confirmPasswordReset(auth, oobCode, newPassword);
  } catch (err) {
    const formatted = formatFirebaseAuthError(err, lang);
    throw new Error(formatted.message);
  }
}

export async function requestEmailVerification(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function signOutUser(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
