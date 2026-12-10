import React, { useEffect, useState } from 'react';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { auth } from '../firebase';
import { isRtlLocale } from '../i18n/platformI18n';
import type { PlatformLocale } from '../types';

interface CustomPasswordResetProps {
  lang?: PlatformLocale;
  onDone: (openLoginGate?: boolean) => void;
}

export const CustomPasswordReset: React.FC<CustomPasswordResetProps> = ({
  lang = 'ar',
  onDone,
}) => {
  const isAr = lang === 'ar';
  const isRtl = isRtlLocale(lang);

  const [paramsState] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return {
        mode: params.get('mode') || '',
        oobCode: params.get('oobCode') || '',
      };
    } catch {
      return { mode: '', oobCode: '' };
    }
  });

  const { mode, oobCode } = paramsState;
  const [email, setEmail] = useState<string>('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [status, setStatus] = useState<
    'checking' | 'ready' | 'saving' | 'success' | 'invalid'
  >('checking');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (mode !== 'resetPassword') return;
    if (!oobCode) {
      setStatus('invalid');
      setErrorMsg(
        isAr
          ? 'رابط إعادة تعيين كلمة المرور غير مكتمل أو يفتقد رمز التحقق.'
          : 'Password reset link is incomplete or missing the verification code.',
      );
      return;
    }

    let cancelled = false;
    setStatus('checking');
    verifyPasswordResetCode(auth, oobCode)
      .then((userEmail) => {
        if (cancelled) return;
        setEmail(userEmail);
        setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('invalid');
        setErrorMsg(
          isAr
            ? 'انتهت صلاحية هذا الرابط أو تم استخدامه مسبقاً. اطلب رابطاً جديداً وافتحه مباشرة في المتصفح.'
            : 'This reset link has expired or was already used. Request a new link and open it directly in your browser.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [mode, oobCode, isAr]);

  const cleanResetUrlParams = () => {
    try {
      const url = new URL(window.location.href);
      for (const key of ['mode', 'oobCode', 'apiKey', 'lang', 'continueUrl']) {
        url.searchParams.delete(key);
      }
      window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    } catch {
      // ignore history cleanup errors
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setErrorMsg(
        isAr
          ? 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.'
          : 'New password must be at least 8 characters long.',
      );
      return;
    }
    if (newPassword !== confirmPass) {
      setErrorMsg(
        isAr
          ? 'كلمتا المرور غير متطابقتين.'
          : 'Password and confirmation do not match.',
      );
      return;
    }

    try {
      setStatus('saving');
      setErrorMsg('');
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus('success');
      cleanResetUrlParams();
    } catch {
      setStatus('invalid');
      setErrorMsg(
        isAr
          ? 'تعذر حفظ كلمة المرور الجديدة لأن الرابط انتهت صلاحيته أو استُخدم مسبقاً. اطلب رابطاً جديداً.'
          : 'Could not save the new password because the link expired or was already used. Request a new link.',
      );
    }
  };

  if (mode !== 'resetPassword') return null;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-reset-title"
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4 text-slate-100"
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#0d1420] p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 id="custom-reset-title" className="text-base sm:text-lg font-bold text-white">
              {isAr ? 'تعيين كلمة مرور جديدة للمالك' : 'Set New Owner Password'}
            </h2>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'تحقق آمن داخل الموقع دون استهلاك الرابط قبل الحفظ'
                : 'In-app verification without consuming the code until save'}
            </p>
          </div>
        </div>

        {status === 'checking' && (
          <p className="rounded-xl border border-white/10 bg-slate-900/80 p-4 text-sm text-slate-300 text-center">
            {isAr ? 'جارٍ التحقق من صلاحية الرابط...' : 'Verifying reset link...'}
          </p>
        )}

        {status === 'invalid' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-3.5 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                cleanResetUrlParams();
                onDone(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-sm font-semibold text-white cursor-pointer transition-colors"
            >
              {isAr ? 'العودة إلى الموقع' : 'Return to Platform'}
            </button>
          </div>
        )}

        {(status === 'ready' || status === 'saving') && (
          <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-3.5">
            {email && (
              <p className="text-xs text-slate-300 bg-slate-900/70 border border-white/10 rounded-xl px-3.5 py-2">
                {isAr ? 'الحساب:' : 'Account:'}{' '}
                <span className="font-mono text-amber-300" dir="ltr">
                  {email}
                </span>
              </p>
            )}

            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                placeholder={
                  isAr
                    ? 'كلمة المرور الجديدة (8 أحرف على الأقل)'
                    : 'New password (8+ characters)'
                }
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950 ps-3.5 pe-10 text-sm text-white focus:outline-none focus:border-amber-400"
                required
              />
              <button
                type="button"
                onClick={() => setShowPass((p) => !p)}
                aria-label={isAr ? 'إظهار أو إخفاء كلمة المرور' : 'Toggle visibility'}
                className="absolute inset-y-0 end-0 px-3 text-slate-400 hover:text-white flex items-center cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <input
              type={showPass ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              placeholder={
                isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm new password'
              }
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-950 px-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
              required
            />

            {errorMsg && (
              <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="submit"
                disabled={status === 'saving'}
                className="flex-1 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-sm font-bold text-slate-950 cursor-pointer transition-colors"
              >
                {status === 'saving'
                  ? isAr
                    ? 'جارٍ الحفظ...'
                    : 'Saving...'
                  : isAr
                    ? 'حفظ كلمة المرور الجديدة'
                    : 'Save New Password'}
              </button>
              <button
                type="button"
                disabled={status === 'saving'}
                onClick={() => {
                  cleanResetUrlParams();
                  onDone(false);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer transition-colors"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </form>
        )}

        {status === 'success' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-3.5 text-xs sm:text-sm text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? 'تم تغيير كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.'
                  : 'Password updated successfully. You can now sign in with your new password.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDone(true)}
              className="w-full min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-sm font-bold text-slate-950 cursor-pointer transition-colors"
            >
              {isAr ? 'الانتقال لتسجيل الدخول' : 'Continue to Sign-In'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
