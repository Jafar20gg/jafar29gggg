import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Lock, RefreshCw, X } from 'lucide-react';
import {
  confirmOwnerPasswordReset,
  verifyOwnerPasswordResetCode,
} from '../firebase';
import { isRtlLocale } from '../i18n';
import { PlatformLocale } from '../types';

interface CustomPasswordResetProps {
  oobCode: string;
  lang: PlatformLocale;
  onDismiss: () => void;
  onSuccessOpenSignIn: () => void;
}

export const CustomPasswordReset: React.FC<CustomPasswordResetProps> = ({
  oobCode,
  lang,
  onDismiss,
  onSuccessOpenSignIn,
}) => {
  const isAr = lang === 'ar';
  const isRtl = isRtlLocale(lang);

  const [verifying, setVerifying] = useState(true);
  const [targetEmail, setTargetEmail] = useState<string>('');
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Verify the reset code on mount ONLY — never auto-consume confirmPasswordReset on page load
  // so corporate email scanners cannot accidentally burn the token.
  useEffect(() => {
    let cancelled = false;
    setVerifying(true);
    setVerifyError(null);
    void verifyOwnerPasswordResetCode(oobCode, lang)
      .then((email) => {
        if (cancelled) return;
        setTargetEmail(email);
      })
      .catch((err) => {
        if (cancelled) return;
        setVerifyError(
          err instanceof Error
            ? err.message
            : isAr
            ? 'رابط إعادة التعيين غير صالح أو منتهي الصلاحية.'
            : 'This password reset link is invalid or expired.',
        );
      })
      .finally(() => {
        if (!cancelled) setVerifying(false);
      });
    return () => {
      cancelled = true;
    };
  }, [oobCode, lang, isAr]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (newPassword.length < 8) {
      setSubmitError(
        isAr
          ? 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.'
          : 'New password must be at least 8 characters.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setSubmitError(
        isAr
          ? 'كلمتا المرور غير متطابقتين.'
          : 'The two passwords do not match.',
      );
      return;
    }
    setSubmitting(true);
    try {
      await confirmOwnerPasswordReset(oobCode, newPassword, lang);
      setDone(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر تحديث كلمة المرور.'
          : 'Failed to update password.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1200] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="custom-password-reset-modal"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0b1018] border border-white/10 p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white">
                {isAr ? 'إعادة تعيين كلمة مرور المالك' : 'Reset Owner Password'}
              </h2>
              {targetEmail && (
                <p className="text-xs text-slate-400 truncate font-mono" dir="ltr">
                  {targetEmail}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {verifying ? (
          <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-300">
            <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />
            <span>
              {isAr ? 'جارٍ التحقق من صلاحية رابط الاستعادة...' : 'Verifying reset link...'}
            </span>
          </div>
        ) : verifyError ? (
          <div className="space-y-4">
            <p className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200 leading-relaxed">
              {verifyError}
            </p>
            <button
              type="button"
              onClick={onDismiss}
              className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
            >
              {isAr ? 'العودة إلى الموقع' : 'Back to Site'}
            </button>
          </div>
        ) : done ? (
          <div className="space-y-4 text-center">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center justify-center mx-auto">
              <Check className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-white">
              {isAr
                ? 'تم تحديث كلمة المرور بنجاح!'
                : 'Your password has been updated!'}
            </p>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'يمكنك الآن تسجيل الدخول ببريدك وكلمة المرور الجديدة.'
                : 'You can now sign in with your email and new password.'}
            </p>
            <button
              type="button"
              onClick={onSuccessOpenSignIn}
              className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm cursor-pointer"
            >
              {isAr ? 'تسجيل الدخول الآن' : 'Sign In Now'}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {submitError && (
              <p className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 text-xs text-rose-200">
                {submitError}
              </p>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                {isAr ? 'كلمة المرور الجديدة (8 أحرف فأكثر)' : 'New Password (min 8 chars)'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  dir="ltr"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 ps-9 pe-10 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 end-3 flex items-center text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                {isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={8}
                dir="ltr"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>
                {submitting
                  ? isAr
                    ? 'جارٍ الحفظ...'
                    : 'Updating...'
                  : isAr
                  ? 'حفظ كلمة المرور الجديدة'
                  : 'Save New Password'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
