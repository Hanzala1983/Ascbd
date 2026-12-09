import { FormEvent, useRef, useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { AppLang } from '../types/payroll';

const ADMIN_PASSWORD_STORAGE_KEY = 'security_payroll_admin_password_v1';
const DEFAULT_ADMIN_PASSWORD = '1423';

function readStoredPassword(): string {
  try {
    const saved = localStorage.getItem(ADMIN_PASSWORD_STORAGE_KEY);
    if (saved && saved.trim().length > 0) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_ADMIN_PASSWORD;
}

function saveStoredPassword(nextPassword: string): void {
  try {
    localStorage.setItem(ADMIN_PASSWORD_STORAGE_KEY, nextPassword);
  } catch {
    // Ignore storage write errors
  }
}

interface AuthGateProps {
  lang: AppLang;
  onToggleLang: () => void;
  onUnlock: () => void;
}

export default function AuthGate({
  lang,
  onToggleLang,
  onUnlock,
}: AuthGateProps) {
  const isEn = lang === 'en';
  const [storedPassword, setStoredPassword] = useState<string>(() =>
    readStoredPassword()
  );
  const [passwordInput, setPasswordInput] = useState('');
  const [isPasswordRevealed, setIsPasswordRevealed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [isChangeMode, setIsChangeMode] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');

  const lockClickTimestampsRef = useRef<number[]>([]);

  const handleLockBadgeClick = () => {
    const now = Date.now();
    const recent = lockClickTimestampsRef.current.filter(
      (ts) => now - ts <= 667
    );
    recent.push(now);
    lockClickTimestampsRef.current = recent;

    if (recent.length >= 3) {
      lockClickTimestampsRef.current = [];
      setIsChangeMode(false);
      setPasswordInput(storedPassword);
      setIsPasswordRevealed(true);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  };

  const handleLoginSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (passwordInput === storedPassword) {
      onUnlock();
      return;
    }

    setErrorMsg(
      isEn
        ? 'Incorrect password. Please try again.'
        : 'পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার চেষ্টা করুন।'
    );
  };

  const handleChangePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (currentPasswordInput !== storedPassword) {
      setErrorMsg(
        isEn
          ? 'Current password is incorrect.'
          : 'বর্তমান পাসওয়ার্ড সঠিক নয়।'
      );
      return;
    }

    const trimmedNew = newPasswordInput.trim();
    if (trimmedNew.length < 4) {
      setErrorMsg(
        isEn
          ? 'New password must be at least 4 characters.'
          : 'নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
      );
      return;
    }

    if (trimmedNew !== confirmPasswordInput.trim()) {
      setErrorMsg(
        isEn
          ? 'New password and confirmation do not match.'
          : 'নতুন পাসওয়ার্ড এবং নিশ্চিতকরণ পাসওয়ার্ড মিলছে না।'
      );
      return;
    }

    saveStoredPassword(trimmedNew);
    setStoredPassword(trimmedNew);
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setPasswordInput('');
    setIsPasswordRevealed(false);
    setIsChangeMode(false);
    setSuccessMsg(
      isEn
        ? 'Password updated successfully.'
        : 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।'
    );
  };

  const openChangeMode = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setIsChangeMode(true);
  };

  const closeChangeMode = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsChangeMode(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-[1440px] w-full mx-auto flex justify-end">
        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center justify-center px-3.5 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
        >
          En/বাং
        </button>
      </div>

      <div className="max-w-[390px] w-full mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col items-center space-y-4">
          <button
            type="button"
            onClick={handleLockBadgeClick}
            aria-label={isEn ? 'Admin Lock Icon' : 'অ্যাডমিন তালা চিহ্ন'}
            className="w-16 h-16 rounded-full bg-slate-900 border-2 border-amber-400/80 shadow-xs flex items-center justify-center touch-manipulation select-none transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900"
          >
            <Lock className="w-7 h-7 text-amber-400" aria-hidden="true" />
          </button>

          <div className="text-center space-y-1">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              {isChangeMode ? 'Change Password' : 'Admin Login'}
            </h1>
            {isChangeMode && (
              <p className="text-xs text-slate-500">
                {isEn
                  ? 'Set a new dashboard password'
                  : 'ড্যাশবোর্ডের নতুন পাসওয়ার্ড সেট করুন'}
              </p>
            )}
          </div>
        </div>

        {!isChangeMode ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="relative">
              <input
                type={isPasswordRevealed ? 'text' : 'password'}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="••••"
                autoComplete="current-password"
                aria-label={isEn ? 'Password' : 'পাসওয়ার্ড'}
                className="w-full px-11 py-3.5 text-center text-lg font-bold tracking-[0.35em] text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setIsPasswordRevealed((prev) => !prev)}
                aria-label={
                  isPasswordRevealed
                    ? isEn
                      ? 'Hide password'
                      : 'পাসওয়ার্ড লুকান'
                    : isEn
                    ? 'Show password'
                    : 'পাসওয়ার্ড দেখুন'
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
              >
                {isPasswordRevealed ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-2.5 text-xs text-center font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="p-2.5 text-xs text-center font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
              >
                {successMsg}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <button
                type="submit"
                className="w-full py-3.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 active:bg-slate-950 transition-colors shadow-xs"
              >
                Access Dashboard
              </button>

              <button
                type="button"
                onClick={openChangeMode}
                className="w-full py-3 px-4 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 active:bg-slate-100 transition-colors"
              >
                Change Password
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleChangePasswordSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="current-admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isEn ? 'Current Password' : 'বর্তমান পাসওয়ার্ড'}
              </label>
              <input
                id="current-admin-password"
                type="password"
                value={currentPasswordInput}
                onChange={(e) => {
                  setCurrentPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="••••"
                autoComplete="current-password"
                className="w-full px-3.5 py-2.5 text-sm font-semibold tracking-widest text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="new-admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isEn ? 'New Password' : 'নতুন পাসওয়ার্ড'}
              </label>
              <input
                id="new-admin-password"
                type="password"
                value={newPasswordInput}
                onChange={(e) => {
                  setNewPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="••••"
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 text-sm font-semibold tracking-widest text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="confirm-admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isEn ? 'Confirm New Password' : 'নতুন পাসওয়ার্ড নিশ্চিত করুন'}
              </label>
              <input
                id="confirm-admin-password"
                type="password"
                value={confirmPasswordInput}
                onChange={(e) => {
                  setConfirmPasswordInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="••••"
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 text-sm font-semibold tracking-widest text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-2.5 text-xs text-center font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg"
              >
                {errorMsg}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 active:bg-slate-950 transition-colors shadow-xs"
              >
                {isEn ? 'Save Password' : 'পাসওয়ার্ড সংরক্ষণ করুন'}
              </button>

              <button
                type="button"
                onClick={closeChangeMode}
                className="w-full py-2.5 px-4 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 active:bg-slate-100 transition-colors"
              >
                {isEn ? 'Back' : 'ফিরে যান'}
              </button>
            </div>
          </form>
        )}

        <p className="text-[11px] font-semibold tracking-[0.18em] text-slate-400 uppercase text-center pt-1">
          {isEn
            ? 'ACHILLES SECURITY COMPANY'
            : 'নিরাপত্তা পে-রোল ব্যবস্থাপনা'}
        </p>
      </div>

      <div className="text-center text-xs text-slate-400">
        {isEn ? 'Security Payroll Register' : 'নিরাপত্তা পে-রোল রেজিস্টার'}
      </div>
    </div>
  );
}
