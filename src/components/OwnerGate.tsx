import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { OwnerAuthState } from '../types';

interface OwnerGateProps {
  t: TranslationMessages;
  authState: OwnerAuthState;
  onGoogleSignIn: () => Promise<void>;
  onPasscodeSubmit: (password: string) => Promise<{ ok: boolean; error?: string }>;
  onBackToPortal: () => void;
}

export const OwnerGate: React.FC<OwnerGateProps> = ({
  t,
  authState,
  onGoogleSignIn,
  onPasscodeSubmit,
  onBackToPortal,
}) => {
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePasscodeForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onPasscodeSubmit(passcode.trim());
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Authentication failed');
    } else {
      setPasscode('');
    }
  };

  const handleGoogleClick = async () => {
    setGoogleLoading(true);
    setErrorMsg(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-12 sm:py-16 pb-28 md:pb-16">
      <div className="bg-[#11141B] border border-[#D4AF37]/35 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3 border-b border-[#D4AF37]/20 pb-4">
          <div className="w-11 h-11 rounded-xl bg-[#151922] border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-[#D4AF37]" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F5F3EE]">
              {t.admin.gateTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#9CA3AF] mt-1">{t.admin.gateSubtitle}</p>
          </div>
        </div>

        {/* Google Auth Verification for Verified Owner */}
        <div className="space-y-3">
          <button
            type="button"
            disabled={googleLoading}
            onClick={handleGoogleClick}
            className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#D4AF37] text-[#0A0C10] font-semibold text-sm hover:bg-[#e2be4b] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{googleLoading ? '...' : t.admin.googleSignIn}</span>
          </button>
          <p className="text-xs text-[#9CA3AF] leading-relaxed">{t.admin.googleOnlyNotice}</p>
        </div>

        {authState.passcodeMode === 'passcode_ready' && (
          <form onSubmit={handlePasscodeForm} className="space-y-4 pt-3 border-t border-[#D4AF37]/15">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#D4AF37] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={t.admin.passcodePlaceholder}
                className="w-full min-h-[46px] ps-10 pe-4 py-2.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || passcode.trim().length < 4}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-lg border border-[#D4AF37]/50 bg-[#151922] text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:opacity-50 transition-colors"
            >
              {t.admin.unlockStudio}
            </button>
          </form>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-red-950/50 border border-red-500/40 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="pt-2 border-t border-[#D4AF37]/15">
          <button
            type="button"
            onClick={onBackToPortal}
            className="w-full min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/25 bg-[#0A0C10] text-xs font-semibold text-[#9CA3AF] hover:text-[#F5F3EE] hover:border-[#D4AF37]/60 flex items-center justify-center gap-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.nav.backToPortal}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
