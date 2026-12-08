import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { BRAND_ASSETS, DEFAULT_WHATSAPP_NUMBER } from '../constants/assets';
import { signInWithGoogleFirebase } from '../lib/firebase';
import type { AuthSession, BranchConfig } from '../types';
import { classifyIdentifier, isValidBranchCode, isValidEmail } from '../utils/validation';
import { BrandLogo } from './BrandMark';
import { PWAInstallButton } from './PWAControls';

interface LoginScreenProps {
  branch: BranchConfig;
  onAuthenticated: (session: AuthSession) => void;
  onNavigate?: (path: string) => void;
}

interface OtpChallengeState {
  challengeId: string;
  maskedDestination: string;
  expiresAt: number;
  deliveryMode: 'live' | 'sandbox';
  sandboxOtp?: string;
}

function formatOtpRemaining(expiresAt: number, nowMs: number): string {
  const secs = Math.max(0, Math.floor((expiresAt - nowMs) / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  branch,
  onAuthenticated,
}) => {
  const [restaurantCode, setRestaurantCode] = useState(branch.code || 'SB-GOP-01');
  const [showCodeField, setShowCodeField] = useState(false);
  const [mode, setMode] = useState<'login' | 'otp' | 'forgot'>('login');

  // Login form state
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'identifier' | 'password'>('identifier');

  // Server auth status
  const [needsFirstRunClaim, setNeedsFirstRunClaim] = useState(false);

  // Step-2 Owner Email OTP state
  const [loginOtpChallenge, setLoginOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [loginOtpCode, setLoginOtpCode] = useState('');

  // Forgot Password 3-step Email OTP state (request → verify code → set new password)
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotChallenge, setForgotChallenge] = useState<OtpChallengeState | null>(null);
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotCodeVerified, setForgotCodeVerified] = useState(false);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [illustrationFailed, setIllustrationFailed] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => {
        setNeedsFirstRunClaim(Boolean(data.needsFirstRunClaim));
        if (data.restaurantCode) setRestaurantCode(data.restaurantCode);
      })
      .catch(() => {});
  }, []);

  // Tick 1s countdown whenever an Email OTP challenge is active
  useEffect(() => {
    if (!loginOtpChallenge && !forgotChallenge) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [loginOtpChallenge, forgotChallenge]);

  const openForgotFlow = () => {
    setError(null);
    setNotice(null);
    const trimmed = emailOrPhone.trim();
    setForgotIdentifier(trimmed.includes('@') ? trimmed : '');
    setForgotChallenge(null);
    setForgotOtpCode('');
    setForgotCodeVerified(false);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setMode('forgot');
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (showCodeField && !isValidBranchCode(restaurantCode)) {
      setError('Sahi Branch ID / Restaurant Code dalein (e.g. SB-GOP-01).');
      return;
    }

    const trimmed = emailOrPhone.trim();
    if (!trimmed) {
      setError('Apna sahi Email address ya 10-digit Mobile number dalein.');
      return;
    }

    const idType = classifyIdentifier(trimmed);
    if (!idType) {
      setError(
        trimmed.includes('@')
          ? 'Sahi Email address dalein (e.g. name@gmail.com).'
          : 'Sahi Email address (name@gmail.com) ya 10-digit Mobile number dalein (e.g. 8400705030).'
      );
      return;
    }

    if (step === 'identifier') {
      setStep('password');
      return;
    }

    if (!password.trim()) {
      setError('Aage badhne ke liye apna password dalein.');
      return;
    }

    if (needsFirstRunClaim && password.length < 6) {
      setError('Admin password kam se kam 6 characters ka hona chahiye.');
      return;
    }

    setBusy(true);
    try {
      const endpoint = needsFirstRunClaim ? '/api/auth/bootstrap' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emailOrPhone: trimmed,
          password,
          restaurantCode: restaurantCode.trim() || branch.code,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sign-in failed.');

      if (data.requiresOtp && data.challengeId) {
        setLoginOtpChallenge({
          challengeId: data.challengeId,
          maskedDestination: data.maskedDestination || '',
          expiresAt: Number(data.expiresAt) || Date.now() + 5 * 60 * 1000,
          deliveryMode: data.deliveryMode === 'live' ? 'live' : 'sandbox',
          sandboxOtp: data.sandboxOtp,
        });
        setLoginOtpCode('');
        setMode('otp');
        return;
      }

      onAuthenticated(data.session as AuthSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyLoginOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginOtpChallenge) return;
    setError(null);
    const code = loginOtpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Please enter the 6-digit OTP code.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: loginOtpChallenge.challengeId,
          otp: code,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid or expired OTP.');
      onAuthenticated(data.session as AuthSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async (target: 'login' | 'forgot') => {
    const active = target === 'login' ? loginOtpChallenge : forgotChallenge;
    if (!active) return;
    setError(null);
    setResendBusy(true);
    try {
      const res = await fetch('/api/auth/otp/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: active.challengeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not resend security code.');
      const updated: OtpChallengeState = {
        challengeId: data.challengeId || active.challengeId,
        maskedDestination: data.maskedDestination || active.maskedDestination,
        expiresAt: Number(data.expiresAt) || Date.now() + 5 * 60 * 1000,
        deliveryMode: data.deliveryMode === 'live' ? 'live' : 'sandbox',
        sandboxOtp: data.sandboxOtp,
      };
      if (target === 'login') {
        setLoginOtpChallenge(updated);
        setLoginOtpCode('');
      } else {
        setForgotChallenge(updated);
        setForgotOtpCode('');
        setForgotCodeVerified(false);
      }
      setNotice(`Fresh 6-digit security code sent to ${updated.maskedDestination}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend security code.');
    } finally {
      setResendBusy(false);
    }
  };

  const handleRequestForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmed = forgotIdentifier.trim();
    if (!trimmed || !isValidEmail(trimmed)) {
      setError('Apna sahi registered email address dalein (e.g. name@gmail.com).');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send email security code.');
      setForgotChallenge({
        challengeId: data.challengeId,
        maskedDestination: data.maskedDestination || '',
        expiresAt: Number(data.expiresAt) || Date.now() + 5 * 60 * 1000,
        deliveryMode: data.deliveryMode === 'live' ? 'live' : 'sandbox',
        sandboxOtp: data.sandboxOtp,
      });
      setForgotOtpCode('');
      setForgotCodeVerified(false);
      setNotice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start password reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotChallenge) return;
    setError(null);
    setNotice(null);
    if (forgotChallenge.expiresAt <= Date.now()) {
      setError('Security code expire ho gaya hai. Resend Code par click karein.');
      return;
    }
    if (!/^\d{6}$/.test(forgotOtpCode.trim())) {
      setError('Email par bheja gaya sahi 6-digit security code dalein.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: forgotChallenge.challengeId,
          otp: forgotOtpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid security code.');
      setForgotCodeVerified(true);
      setNotice('Code verified! Ab apna naya password set karein.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotChallenge || !forgotCodeVerified) return;
    setError(null);
    if (forgotNewPassword.length < 6) {
      setError('New password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setError('New password aur confirm password match nahi kar rahe.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: forgotChallenge.challengeId,
          otp: forgotOtpCode.trim(),
          newPassword: forgotNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password reset failed.');
      setEmailOrPhone(forgotIdentifier.trim());
      setPassword('');
      setStep('password');
      setForgotChallenge(null);
      setForgotCodeVerified(false);
      setForgotOtpCode('');
      setMode('login');
      setNotice(data.message || 'Password updated successfully. Sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleBusy(true);
    try {
      const { user, role } = await signInWithGoogleFirebase();
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/google-bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          role,
          restaurantCode: restaurantCode.trim() || branch.code,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start Google session.');

      if (data.requiresOtp && data.challengeId) {
        setLoginOtpChallenge({
          challengeId: data.challengeId,
          maskedDestination: data.maskedDestination || '',
          expiresAt: Number(data.expiresAt) || Date.now() + 5 * 60 * 1000,
          deliveryMode: data.deliveryMode === 'live' ? 'live' : 'sandbox',
          sandboxOtp: data.sandboxOtp,
        });
        setLoginOtpCode('');
        setMode('otp');
        return;
      }

      onAuthenticated(data.session as AuthSession);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const whatsappHref = `https://wa.me/${(branch.whatsapp || DEFAULT_WHATSAPP_NUMBER).replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
    'Hello Spicy Bite Restaurant, I need access to the POS / RMS staff account.'
  )}`;

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col">
      {/* Clean 3-zone header bar */}
      <header className="w-full max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <BrandLogo logoUrl={branch.logoUrl} size="sm" />
          <span className="text-base font-display font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {branch.name}
          </span>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Contact {branch.phone}
          </a>
          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Split Login Canvas */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-sm">
          {/* Left Panel: Friendly Illustration (coffee mug, laptop) + bold "Welcome!" */}
          <div className="lg:col-span-6 bg-[#F4F7FB] p-8 sm:p-12 flex flex-col items-center justify-center text-center border-b lg:border-b-0 lg:border-r border-slate-200/80">
            <div className="w-full max-w-sm rounded-xl overflow-hidden bg-[#F4F7FB]">
              {!illustrationFailed ? (
                <img
                  src={BRAND_ASSETS.loginIllustration}
                  alt="Friendly workspace with coffee mug and laptop"
                  referrerPolicy="no-referrer"
                  onError={() => setIllustrationFailed(true)}
                  className="w-full aspect-[4/3] object-cover rounded-xl"
                />
              ) : (
                <div className="w-full aspect-[4/3] rounded-xl bg-blue-50 flex items-center justify-center text-blue-700 font-display font-bold">
                  Spicy Bite POS Workspace
                </div>
              )}
            </div>

            <h1 className="mt-7 text-3xl sm:text-4xl font-display font-extrabold tracking-tight text-slate-900">
              Welcome!
            </h1>
            <p className="mt-2 text-sm text-slate-600 max-w-xs leading-relaxed">
              Manage dine-in floor tables, instant KOT billing, kitchen display, and dynamic QR menus in real time.
            </p>
          </div>

          {/* Right Panel: Sign In / OTP / Forgot Password Card */}
          <div className="lg:col-span-6 p-8 sm:p-11 flex flex-col justify-center bg-white">
            <div className="max-w-sm w-full mx-auto">
              <div className="flex items-center justify-between">
                <BrandLogo logoUrl={branch.logoUrl} size="md" />
                {mode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => setShowCodeField((v) => !v)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors"
                  >
                    {showCodeField ? 'Hide Branch ID' : `ID: ${restaurantCode}`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setNotice(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Sign In
                  </button>
                )}
              </div>

              {/* MODE 1: STANDARD LOGIN */}
              {mode === 'login' && (
                <>
                  <div className="mt-5">
                    <h2 className="text-2xl font-display font-extrabold tracking-tight text-slate-900">
                      Sign In
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5">to access Account</p>
                  </div>

                  {notice && (
                    <div className="mt-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      <span>{notice}</span>
                    </div>
                  )}

                  <form onSubmit={handleContinue} className="mt-4 space-y-3.5">
                    {showCodeField && (
                      <div>
                        <label
                          htmlFor="restaurant-code"
                          className="block text-xs font-medium text-slate-600 mb-1"
                        >
                          Restaurant Code / Branch ID
                        </label>
                        <input
                          id="restaurant-code"
                          type="text"
                          value={restaurantCode}
                          onChange={(e) => setRestaurantCode(e.target.value)}
                          placeholder="SB-GOP-01"
                          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="login-identifier" className="sr-only">
                        Email address or mobile number
                      </label>
                      <input
                        id="login-identifier"
                        type="text"
                        autoComplete="username"
                        value={emailOrPhone}
                        onChange={(e) => {
                          setEmailOrPhone(e.target.value);
                          setError(null);
                          if (step === 'password') setStep('identifier');
                        }}
                        placeholder="Email address or mobile number"
                        aria-invalid={Boolean(error && step === 'identifier')}
                        className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                          error && step === 'identifier'
                            ? 'border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-red-100'
                            : 'border-slate-300 focus:border-blue-600 focus:ring-blue-100'
                        }`}
                      />
                    </div>

                    {step === 'password' && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="login-password"
                            className="text-xs font-medium text-slate-600 flex items-center gap-1"
                          >
                            <Lock className="w-3 h-3" />
                            {needsFirstRunClaim ? 'Create First-Run Admin Password' : 'Password'}
                          </label>
                          {!needsFirstRunClaim && (
                            <button
                              type="button"
                              onClick={openForgotFlow}
                              className="text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <input
                          id="login-password"
                          type="password"
                          autoFocus
                          autoComplete={needsFirstRunClaim ? 'new-password' : 'current-password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setError(null);
                          }}
                          placeholder={
                            needsFirstRunClaim
                              ? 'Set a password (min 6 characters)'
                              : 'Enter account password'
                          }
                          aria-invalid={Boolean(error && step === 'password')}
                          className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                            error && step === 'password'
                              ? 'border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-red-100'
                              : 'border-slate-300 focus:border-blue-600 focus:ring-blue-100'
                          }`}
                        />
                        {needsFirstRunClaim && (
                          <p className="mt-1.5 text-[11px] text-slate-500 flex items-start gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                            <span>
                              First-time setup: enter the registered Owner email to lock your account password.
                            </span>
                          </p>
                        )}
                      </div>
                    )}

                    {error && (
                      <div
                        role="alert"
                        className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700"
                      >
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <span>
                        {busy
                          ? 'Please wait...'
                          : step === 'identifier'
                            ? 'Continue'
                            : needsFirstRunClaim
                              ? 'Claim Owner & Continue'
                              : 'Sign In'}
                      </span>
                      {!busy && <ArrowRight className="w-4 h-4" />}
                    </button>

                    {step === 'identifier' && !needsFirstRunClaim && (
                      <div className="text-right">
                        <button
                          type="button"
                          onClick={openForgotFlow}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          Forgot password? Reset with OTP
                        </button>
                      </div>
                    )}
                  </form>

                  {/* "or" Divider */}
                  <div className="my-5 flex items-center gap-3">
                    <div className="flex-1 h-px bg-slate-200" />
                    <span className="text-xs font-medium text-slate-400">or</span>
                    <div className="flex-1 h-px bg-slate-200" />
                  </div>

                  {/* Google Sign-In Button */}
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={handleGoogleSignIn}
                    className="w-full rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 py-2.5 px-4 text-sm font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3a7.17 7.17 0 0 1-10.67-3.76H1.39v3.09A12 12 0 0 0 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.38 14.33A7.2 7.2 0 0 1 5 12c0-.81.14-1.6.38-2.33V6.58H1.39a12 12 0 0 0 0 10.84l3.99-3.09Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.39 6.58l3.99 3.09A7.17 7.17 0 0 1 12 4.75Z"
                      />
                    </svg>
                    <span>{googleBusy ? 'Connecting Google...' : 'Sign in with Google'}</span>
                  </button>
                  <p className="mt-2 text-[11px] text-center text-slate-400">
                    Only registered Owner &amp; staff Gmail accounts are permitted.
                  </p>
                </>
              )}

              {/* MODE 2: EMAIL 2-STEP OTP VERIFICATION */}
              {mode === 'otp' && loginOtpChallenge && (
                <form onSubmit={handleVerifyLoginOtp} noValidate className="mt-5 space-y-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md mb-2">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Email Security Verification
                    </div>
                    <h2 className="text-xl font-display font-extrabold text-slate-900">
                      Enter 6-Digit Email Code
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Sent via <span className="font-semibold text-slate-700">Email</span> to{' '}
                      <span className="font-mono font-semibold">{loginOtpChallenge.maskedDestination}</span>
                    </p>
                  </div>

                  {loginOtpChallenge.deliveryMode === 'sandbox' && loginOtpChallenge.sandboxOtp && (
                    <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">Preview Email Code:</span>
                        <span className="font-mono text-base font-extrabold tracking-widest bg-white px-2.5 py-0.5 rounded border border-amber-300">
                          {loginOtpChallenge.sandboxOtp}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-800">
                        Preview mode active. Add <code className="font-mono">RESEND_API_KEY</code> in Secrets to send live emails.
                      </p>
                      <button
                        type="button"
                        onClick={() => setLoginOtpCode(loginOtpChallenge.sandboxOtp || '')}
                        className="text-[11px] font-semibold text-amber-900 underline"
                      >
                        Tap to fill code
                      </button>
                    </div>
                  )}

                  {notice && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                      {notice}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="owner-otp-input" className="text-xs font-medium text-slate-600">
                        6-Digit Verification Code
                      </label>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold ${
                          loginOtpChallenge.expiresAt <= nowMs ? 'text-red-600' : 'text-slate-500'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {loginOtpChallenge.expiresAt <= nowMs
                          ? 'Expired'
                          : formatOtpRemaining(loginOtpChallenge.expiresAt, nowMs)}
                      </span>
                    </div>
                    <input
                      id="owner-otp-input"
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      maxLength={6}
                      value={loginOtpCode}
                      onChange={(e) => {
                        setLoginOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setError(null);
                      }}
                      placeholder="••••••"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-3 text-center text-xl font-mono font-bold tracking-[0.4em] text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                    />
                  </div>

                  {error && (
                    <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span>{busy ? 'Verifying...' : 'Verify & Open Dashboard'}</span>
                    {!busy && <ArrowRight className="w-4 h-4" />}
                  </button>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      disabled={resendBusy}
                      onClick={() => void handleResendOtp('login')}
                      className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Resend Email Code
                    </button>
                    <span className="text-[11px] text-slate-400">Valid for 5 min</span>
                  </div>
                </form>
              )}

              {/* MODE 3: COST-EFFECTIVE EMAIL OTP FORGOT PASSWORD (3 STRICT STEPS) */}
              {mode === 'forgot' && (
                <div className="mt-5 space-y-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md mb-2">
                      <KeyRound className="w-3.5 h-3.5" />
                      Email Security Code · Step {!forgotChallenge ? '1 of 3' : !forgotCodeVerified ? '2 of 3' : '3 of 3'}
                    </div>
                    <h2 className="text-xl font-display font-extrabold text-slate-900">
                      {!forgotChallenge
                        ? 'Reset Password'
                        : !forgotCodeVerified
                          ? 'Verify Email Code'
                          : 'Set New Password'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {!forgotChallenge
                        ? 'Enter your registered email address to receive a time-limited 6-digit security code.'
                        : !forgotCodeVerified
                          ? `Enter the 6-digit code sent to ${forgotChallenge.maskedDestination} to unlock password reset.`
                          : 'Code verified. Choose a strong new password (minimum 6 characters).'}
                    </p>
                  </div>

                  {/* STEP 1: Enter registered Email */}
                  {!forgotChallenge && (
                    <form onSubmit={handleRequestForgotOtp} noValidate className="space-y-3.5">
                      <div>
                        <label htmlFor="forgot-identifier" className="block text-xs font-medium text-slate-600 mb-1">
                          Registered Email Address
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="forgot-identifier"
                            type="email"
                            autoFocus
                            value={forgotIdentifier}
                            onChange={(e) => {
                              setForgotIdentifier(e.target.value);
                              setError(null);
                            }}
                            placeholder="Enter registered email address"
                            aria-invalid={Boolean(error)}
                            className={`w-full rounded-lg border pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                              error
                                ? 'border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-red-100'
                                : 'border-slate-300 focus:border-blue-600 focus:ring-blue-100'
                            }`}
                          />
                        </div>
                      </div>

                      {error && (
                        <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        <span>{busy ? 'Sending Code...' : 'Send 6-Digit Email Code'}</span>
                        {!busy && <ArrowRight className="w-4 h-4" />}
                      </button>
                    </form>
                  )}

                  {/* STEP 2: Verify 6-Digit Email Code BEFORE showing New Password inputs */}
                  {forgotChallenge && !forgotCodeVerified && (
                    <form onSubmit={handleVerifyForgotOtp} noValidate className="space-y-3">
                      {forgotChallenge.deliveryMode === 'sandbox' && forgotChallenge.sandboxOtp && (
                        <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold">Preview Email Code:</span>
                            <span className="font-mono text-base font-extrabold tracking-widest bg-white px-2.5 py-0.5 rounded border border-amber-300">
                              {forgotChallenge.sandboxOtp}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setForgotOtpCode(forgotChallenge.sandboxOtp || '')}
                            className="text-[11px] font-semibold text-amber-900 underline"
                          >
                            Tap to fill code
                          </button>
                        </div>
                      )}

                      {notice && (
                        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                          {notice}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label htmlFor="forgot-otp-input" className="text-xs font-medium text-slate-600">
                            6-Digit Security Code
                          </label>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold ${
                              forgotChallenge.expiresAt <= nowMs ? 'text-red-600' : 'text-slate-500'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {forgotChallenge.expiresAt <= nowMs
                              ? 'Expired'
                              : formatOtpRemaining(forgotChallenge.expiresAt, nowMs)}
                          </span>
                        </div>
                        <input
                          id="forgot-otp-input"
                          type="text"
                          inputMode="numeric"
                          autoFocus
                          maxLength={6}
                          value={forgotOtpCode}
                          onChange={(e) => {
                            setForgotOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                            setError(null);
                          }}
                          placeholder="••••••"
                          aria-invalid={Boolean(error)}
                          className={`w-full rounded-lg border px-3.5 py-3 text-center text-xl font-mono font-bold tracking-[0.4em] focus:outline-none ${
                            error
                              ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                              : 'border-slate-300 focus:border-blue-600'
                          }`}
                        />
                      </div>

                      {error && (
                        <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        <span>{busy ? 'Verifying Code...' : 'Verify Security Code'}</span>
                        {!busy && <ArrowRight className="w-4 h-4" />}
                      </button>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <button
                          type="button"
                          disabled={resendBusy}
                          onClick={() => void handleResendOtp('forgot')}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Resend Code
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotChallenge(null);
                            setForgotCodeVerified(false);
                            setError(null);
                          }}
                          className="text-blue-600 hover:text-blue-700 font-medium"
                        >
                          Change email
                        </button>
                      </div>
                    </form>
                  )}

                  {/* STEP 3: New Password Form (ONLY unlocked after 6-digit code verified on server) */}
                  {forgotChallenge && forgotCodeVerified && (
                    <form onSubmit={handleResetForgotPassword} noValidate className="space-y-3">
                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          Verified: <strong className="font-mono">{forgotChallenge.maskedDestination}</strong>
                        </span>
                      </div>

                      <input
                        type="password"
                        autoFocus
                        autoComplete="new-password"
                        value={forgotNewPassword}
                        onChange={(e) => {
                          setForgotNewPassword(e.target.value);
                          setError(null);
                        }}
                        placeholder="New password (min 6 characters)"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={forgotConfirmPassword}
                        onChange={(e) => {
                          setForgotConfirmPassword(e.target.value);
                          setError(null);
                        }}
                        placeholder="Confirm new password"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />

                      {error && (
                        <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-semibold transition-colors disabled:opacity-60"
                      >
                        {busy ? 'Updating Password...' : 'Save New Password'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Footer */}
              <p className="mt-6 text-center text-xs text-slate-500">
                New in Spicy Bite?{' '}
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5"
                >
                  Contact Us
                  <ExternalLink className="w-3 h-3" />
                </a>
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
