import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { PlatformLocale } from '../types';
import {
  changeAdminEmail,
  changeAdminPassword,
  hasPasswordAuthProvider,
  sendAdminPasswordReset,
} from '../firebase';
import { isOwnerAdminEmail } from '../config/backendConfig';
import {
  addAdminPerson,
  ADMIN_ACCESS_EVENT,
  DEFAULT_PRIMARY_OWNER_EMAIL,
  getPrimaryOwnerEmail,
  loadAdminRoster,
  removeAdminPerson,
  setPrimaryOwnerEmail,
  type AdminPersonEntry,
} from '../services/adminAccessService';

import {
  changeServerAdminPassword,
  type ServerAdminSession,
} from '../services/adminServerAuthService';

interface AdminAccountSecurityPanelProps {
  lang: PlatformLocale;
  user: User | null;
  serverAdminSession?: ServerAdminSession | null;
  onNotice?: (notice: { type: 'ok' | 'err'; text: string }) => void;
}

export const AdminAccountSecurityPanel: React.FC<AdminAccountSecurityPanelProps> = ({
  lang,
  user,
  serverAdminSession = null,
  onNotice,
}) => {
  const isAr = lang === 'ar';
  const isFirebaseOwner = Boolean(user && isOwnerAdminEmail(user.email));
  const isServerOwner = Boolean(serverAdminSession?.authenticated);
  const isOwner = isFirebaseOwner || isServerOwner;
  const hasPassword = hasPasswordAuthProvider(user);

  // Roster & Primary Email State
  const [primaryEmail, setPrimaryEmailState] = useState<string>(() => getPrimaryOwnerEmail());
  const [roster, setRoster] = useState<AdminPersonEntry[]>(() => loadAdminRoster());

  // Change Password Form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Change Email Form
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);

  // Add Person Form
  const [personName, setPersonName] = useState('');
  const [personEmail, setPersonEmail] = useState('');
  const [personRole, setPersonRole] = useState<'admin' | 'moderator'>('admin');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [localFeedback, setLocalFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    const sync = () => {
      setPrimaryEmailState(getPrimaryOwnerEmail());
      setRoster(loadAdminRoster());
    };
    window.addEventListener(ADMIN_ACCESS_EVENT, sync);
    return () => window.removeEventListener(ADMIN_ACCESS_EVENT, sync);
  }, []);

  if (!isOwner) {
    return (
      <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-6 text-center text-xs text-slate-400">
        {isAr
          ? 'هذه الإعدادات متاحة فقط بعد تسجيل الدخول بحساب المسؤول.'
          : 'Account and access controls are available after signing in as an authorized admin.'}
      </div>
    );
  }

  const pushFeedback = (type: 'ok' | 'err', text: string) => {
    setLocalFeedback({ type, text });
    onNotice?.({ type, text });
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const needsCurrentPass = Boolean((user && hasPassword) || (!user && isServerOwner));
    if (needsCurrentPass && !currentPassword.trim()) {
      pushFeedback(
        'err',
        isAr
          ? 'يرجى إدخال كلمة المرور الحالية أولاً للتحقق.'
          : 'Please enter your current password first.',
      );
      return;
    }
    if (newPassword.length < 6) {
      pushFeedback(
        'err',
        isAr
          ? 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.'
          : 'New password must be at least 6 characters.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      pushFeedback(
        'err',
        isAr
          ? 'كلمة المرور الجديدة وتأكيدها غير متطابقتين.'
          : 'New password and confirmation do not match.',
      );
      return;
    }

    setPasswordBusy(true);
    try {
      if (!user && isServerOwner) {
        await changeServerAdminPassword(currentPassword, newPassword);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        pushFeedback(
          'ok',
          isAr
            ? 'تم تحديث كلمة مرور المالك على الخادم بنجاح.'
            : 'Server owner password updated successfully.',
        );
        return;
      }
      const res = await changeAdminPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      pushFeedback(
        'ok',
        res.mode === 'linked'
          ? isAr
            ? 'تم ربط كلمة مرور جديدة بحسابك بنجاح — يمكنك الآن الدخول بها مع البريد الإلكتروني.'
            : 'Password linked to your Google account — you can now sign in with Email & Password too.'
          : isAr
          ? 'تم تحديث كلمة المرور بنجاح في Firebase Authentication.'
          : 'Password updated successfully in Firebase Authentication.',
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/wrong-password') || raw.includes('auth/invalid-credential')) {
        pushFeedback(
          'err',
          isAr ? 'كلمة المرور الحالية غير صحيحة.' : 'Current password is incorrect.',
        );
      } else if (raw.includes('auth/requires-recent-login')) {
        pushFeedback(
          'err',
          isAr
            ? 'لأسباب أمنية، يرجى تسجيل الخروج وإعادة الدخول ثم تغيير كلمة المرور.'
            : 'Please sign out and sign back in recently before updating your password.',
        );
      } else {
        pushFeedback('err', raw);
      }
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    const targetEmail = user?.email || primaryEmail;
    if (!targetEmail) return;
    setPasswordBusy(true);
    try {
      await sendAdminPasswordReset(targetEmail);
      pushFeedback(
        'ok',
        isAr
          ? `تم إرسال رابط إعادة تعيين كلمة المرور إلى ${targetEmail}.`
          : `Password reset email sent to ${targetEmail}.`,
      );
    } catch (err) {
      pushFeedback('err', err instanceof Error ? err.message : String(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      pushFeedback(
        'err',
        isAr
          ? 'تغيير بريد Firebase يتطلب تسجيل الدخول عبر Google أولاً.'
          : 'Updating Firebase email requires signing in with Google first.',
      );
      return;
    }
    const clean = newAdminEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      pushFeedback(
        'err',
        isAr ? 'يرجى إدخال بريد إلكتروني صحيح.' : 'Please enter a valid email address.',
      );
      return;
    }
    if (hasPassword && !emailConfirmPassword.trim()) {
      pushFeedback(
        'err',
        isAr
          ? 'يرجى إدخال كلمة المرور الحالية لتأكيد تغيير البريد.'
          : 'Please enter your current password to confirm email change.',
      );
      return;
    }

    setEmailBusy(true);
    try {
      await changeAdminEmail(emailConfirmPassword, clean);
      setPrimaryOwnerEmail(clean);
      setPrimaryEmailState(getPrimaryOwnerEmail());
      setNewAdminEmail('');
      setEmailConfirmPassword('');
      pushFeedback(
        'ok',
        isAr
          ? `تم إرسال رابط تأكيد البريد الجديد إلى (${clean}) وإضافته كبريد مسؤول معتمد.`
          : `Verification link sent to (${clean}) and registered as the authorized admin email.`,
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/requires-recent-login')) {
        pushFeedback(
          'err',
          isAr
            ? 'يرجى تسجيل الخروج وإعادة الدخول حديثاً قبل تغيير البريد الإلكتروني.'
            : 'Please sign out and sign back in recently before changing email.',
        );
      } else if (raw.includes('auth/wrong-password') || raw.includes('auth/invalid-credential')) {
        pushFeedback(
          'err',
          isAr ? 'كلمة المرور الحالية غير صحيحة.' : 'Current password is incorrect.',
        );
      } else {
        pushFeedback('err', raw);
      }
    } finally {
      setEmailBusy(false);
    }
  };

  const handleAddPerson = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = addAdminPerson({
        name: personName,
        email: personEmail,
        role: personRole,
      });
      setRoster(next);
      setPersonName('');
      setPersonEmail('');
      setPersonRole('admin');
      pushFeedback(
        'ok',
        isAr
          ? 'تمت إضافة الشخص إلى قائمة المسؤولين المصرح لهم بنجاح.'
          : 'Added person to the authorized admin roster.',
      );
    } catch (err) {
      pushFeedback('err', err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {isAr
                ? 'إدارة حساب المسؤول وتغيير كلمة المرور وإضافة الأشخاص'
                : 'Admin Account, Password, Email & Authorized People'}
            </span>
          </h3>
          <p className="text-xs text-slate-400">
            {isAr
              ? `الحساب المسجّل حالياً: ${user?.email || 'جلسة الخادم الموثقة'} · المالك الرئيسي: ${primaryEmail}`
              : `Signed in as: ${user?.email || 'Verified Server Owner Session'} · Primary owner: ${primaryEmail}`}
          </p>
        </div>

        {user && (
          <button
            type="button"
            disabled={passwordBusy}
            onClick={() => void handleSendResetEmail()}
            className="min-h-[38px] px-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer disabled:opacity-50"
          >
            {isAr ? 'إرسال رابط تعيين كلمة المرور للبريد' : 'Send Password Reset Email'}
          </button>
        )}
      </div>

      {localFeedback && (
        <div
          role={localFeedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 border text-xs flex items-center gap-2 ${
            localFeedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {localFeedback.type === 'ok' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{localFeedback.text}</span>
        </div>
      )}

      {/* Password & Email Two-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Change Password Card */}
        <form
          onSubmit={(e) => void handlePasswordChange(e)}
          className="rounded-2xl bg-slate-900/60 border border-white/10 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {!user && isServerOwner
                  ? isAr
                    ? 'تغيير كلمة مرور الخادم'
                    : 'Change Server Owner Password'
                  : hasPassword
                    ? isAr
                      ? 'تغيير كلمة المرور'
                      : 'Change Password'
                    : isAr
                      ? 'تعيين كلمة مرور للحساب'
                      : 'Set Account Password'}
              </span>
            </h4>
            <button
              type="button"
              onClick={() => setShowPasswords((p) => !p)}
              className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              {showPasswords ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إخفاء' : 'Hide'}</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إظهار' : 'Show'}</span>
                </>
              )}
            </button>
          </div>

          {(hasPassword || (!user && isServerOwner)) && (
            <div className="space-y-1">
              <label
                htmlFor="sec-current-password"
                className="block text-[11px] font-semibold text-slate-300"
              >
                {isAr ? 'كلمة المرور الحالية' : 'Current Password'}
              </label>
              <input
                id="sec-current-password"
                type={showPasswords ? 'text' : 'password'}
                dir="ltr"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
              />
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="sec-new-password"
              className="block text-[11px] font-semibold text-slate-300"
            >
              {isAr ? 'كلمة المرور الجديدة' : 'New Password'}
            </label>
            <input
              id="sec-new-password"
              type={showPasswords ? 'text' : 'password'}
              dir="ltr"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="sec-confirm-password"
              className="block text-[11px] font-semibold text-slate-300"
            >
              {isAr ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
            </label>
            <input
              id="sec-confirm-password"
              type={showPasswords ? 'text' : 'password'}
              dir="ltr"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={passwordBusy}
            className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-bold cursor-pointer"
          >
            {passwordBusy
              ? isAr
                ? 'جارٍ الحفظ...'
                : 'Updating...'
              : hasPassword || (!user && isServerOwner)
                ? isAr
                  ? 'حفظ كلمة المرور الجديدة'
                  : 'Update Password'
                : isAr
                  ? 'ربط وتفعيل كلمة المرور'
                  : 'Set Password for Email Login'}
          </button>
        </form>

        {/* Change Email Card */}
        <form
          onSubmit={(e) => void handleEmailChange(e)}
          className="rounded-2xl bg-slate-900/60 border border-white/10 p-5 space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="border-b border-white/10 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{isAr ? 'تغيير البريد الإلكتروني للمسؤول' : 'Change Admin Email'}</span>
              </h4>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sec-new-email"
                className="block text-[11px] font-semibold text-slate-300"
              >
                {isAr ? 'البريد الإلكتروني الجديد' : 'New Admin Email'}
              </label>
              <input
                id="sec-new-email"
                type="email"
                dir="ltr"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="new-admin@example.com"
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
              />
            </div>

            {hasPassword && (
              <div className="space-y-1">
                <label
                  htmlFor="sec-email-password"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  {isAr ? 'كلمة المرور الحالية للتأكيد' : 'Current Password to Verify'}
                </label>
                <input
                  id="sec-email-password"
                  type="password"
                  dir="ltr"
                  value={emailConfirmPassword}
                  onChange={(e) => setEmailConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
                />
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isAr
                ? 'سيرسل Firebase رسالة تأكيد إلى البريد الجديد، ويتم اعتماده تلقائياً كبريد المسؤول الرئيسي.'
                : 'Firebase sends a verification link to the new address and registers it as the authorized primary admin email.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={emailBusy}
            className="w-full min-h-[42px] rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-xs font-bold cursor-pointer"
          >
            {emailBusy
              ? isAr
                ? 'جارٍ الإرسال...'
                : 'Sending Verification...'
              : isAr
              ? 'تحديث وإرسال تأكيد البريد'
              : 'Update & Verify New Email'}
          </button>
        </form>
      </div>

      {/* Add & Manage Authorized People */}
      <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {isAr
                  ? 'إضافة وإدارة الأشخاص المصرح لهم بالإدارة'
                  : 'Add & Manage Authorized People'}
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-1">
              {isAr
                ? 'يمكن للأشخاص المضافين هنا الدخول إلى بوابة الإدارة باستخدام حسابهم في Google أو عبر البريد الإلكتروني المسجل.'
                : 'Added people can access the admin panel using their verified Google or Firebase Email account.'}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-300 tabular-nums">
            {roster.length + 1}
          </span>
        </div>

        <form
          onSubmit={handleAddPerson}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-4 space-y-1">
            <label
              htmlFor="add-person-name"
              className="block text-[11px] font-semibold text-slate-300"
            >
              {isAr ? 'اسم الشخص' : 'Person Name'}
            </label>
            <input
              id="add-person-name"
              type="text"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder={isAr ? 'مثال: أحمد - مشرف الخرائط' : 'e.g. Alex - Co-Admin'}
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <label
              htmlFor="add-person-email"
              className="block text-[11px] font-semibold text-slate-300"
            >
              {isAr ? 'البريد الإلكتروني للشخص' : 'Person Email'}
            </label>
            <input
              id="add-person-email"
              type="email"
              dir="ltr"
              value={personEmail}
              onChange={(e) => setPersonEmail(e.target.value)}
              placeholder="person@gmail.com"
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            />
          </div>

          <div className="md:col-span-2 space-y-1">
            <label
              htmlFor="add-person-role"
              className="block text-[11px] font-semibold text-slate-300"
            >
              {isAr ? 'الصلاحية' : 'Role'}
            </label>
            <select
              id="add-person-role"
              value={personRole}
              onChange={(e) => setPersonRole(e.target.value as 'admin' | 'moderator')}
              className="w-full min-h-[40px] px-2.5 rounded-xl bg-slate-950 border border-white/15 text-xs text-white"
            >
              <option value="admin">{isAr ? 'مسؤول' : 'Admin'}</option>
              <option value="moderator">{isAr ? 'مشرف' : 'Moderator'}</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full min-h-[40px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'إضافة شخص' : 'Add'}</span>
            </button>
          </div>
        </form>

        {/* Roster List */}
        <div className="space-y-2">
          {/* Primary Owner Row */}
          <div className="rounded-xl bg-slate-950/80 border border-amber-400/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <span>{isAr ? 'المالك الرئيسي' : 'Primary Owner'}</span>
                <span className="text-[11px] text-amber-300 font-normal">
                  · {primaryEmail}
                </span>
              </div>
              {primaryEmail !== DEFAULT_PRIMARY_OWNER_EMAIL && (
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? `البريد الافتراضي للنظام السحابي: ${DEFAULT_PRIMARY_OWNER_EMAIL}`
                    : `Default cloud owner: ${DEFAULT_PRIMARY_OWNER_EMAIL}`}
                </p>
              )}
            </div>
            <span className="text-[11px] font-semibold text-amber-300">
              {isAr ? 'محمي' : 'Protected'}
            </span>
          </div>

          {roster.map((person) => (
            <div
              key={person.id}
              className="rounded-xl bg-slate-950/70 border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>{person.name}</span>
                  <span className="text-[11px] text-slate-400 font-normal">
                    · {person.role === 'admin' ? (isAr ? 'مسؤول' : 'Admin') : isAr ? 'مشرف' : 'Moderator'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 font-mono" dir="ltr">
                  {person.email}
                </p>
              </div>

              {confirmRemoveId === person.id ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRoster(removeAdminPerson(person.id));
                      setConfirmRemoveId(null);
                      pushFeedback(
                        'ok',
                        isAr ? 'تمت إزالة الشخص من الإدارة.' : 'Person removed from admin roster.',
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {isAr ? 'تأكيد الإزالة' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveId(null)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-300 text-xs cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRemoveId(person.id)}
                  aria-label={isAr ? 'إزالة الشخص' : 'Remove person'}
                  className="min-h-[36px] px-3 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? 'إزالة' : 'Remove'}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
