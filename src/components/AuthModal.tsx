import { Check, KeyRound, Mail, UserPlus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { UserProfile } from '../shared/types';

export type AuthModalTab = 'signin' | 'register' | 'reset';

interface AuthModalProps {
  openOrbit?:()=>void;
  initialTab?: AuthModalTab;
  prefillIdentifier?: string;
  onClose: () => void;
  onAuthSuccess: (token: string, user: UserProfile) => void;
}

export function AuthModal({
  openOrbit,
  initialTab = 'register',
  prefillIdentifier = '',
  onClose,
  onAuthSuccess,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthModalTab>(initialTab);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [verificationStep, setVerificationStep] = useState(false);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [previewVerificationCode, setPreviewVerificationCode] = useState<string | null>(null);

  // Sign-in state
  const [loginIdentifier, setLoginIdentifier] = useState(prefillIdentifier);
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Create account state
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState('');
  const [regLocation, setRegLocation] = useState('');

  // Reset password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);

  const switchTab = (next: AuthModalTab) => {
    setShowPassword(false);
    setTab(next);
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier.trim(),
          password: loginPassword,
          rememberMe,
        }),
      });
      const payload = (await response.json()) as {
        token?: string;
        user?: UserProfile;
        error?: string;
        verificationRequired?: boolean;
        verificationToken?: string;
        email?: string;
      };
      if (response.status === 403 && payload.verificationRequired && payload.verificationToken) {
        setVerificationToken(payload.verificationToken);
        setRegEmail(payload.email ?? loginIdentifier.trim());
        setPreviewVerificationCode(null);
        setVerificationCode('');
        setVerificationStep(true);
        setTab('register');
        setStatusMsg('Please verify your email before signing in. You can request a new code below.');
        return;
      }
      if (!response.ok || !payload.token || !payload.user) {
        throw new Error(payload.error ?? 'Unable to sign in.');
      }
      onAuthSuccess(payload.token, payload.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: regName.trim(),
          username: regUsername.trim().toLowerCase(),
          email: regEmail.trim().toLowerCase(),
          password: regPassword,
          role: regRole.trim(),
          location: regLocation.trim(),
        }),
      });
      const payload = (await response.json()) as {
        token?: string;
        user?: UserProfile;
        verificationPreviewCode?: string;
        verificationEmailSent?: boolean;
        message?: string;
        error?: string;
      };
      if (!response.ok || !payload.token || !payload.user) {
        throw new Error(payload.error ?? 'Unable to create account.');
      }
      setVerificationToken(payload.token);
      setPreviewVerificationCode(payload.verificationPreviewCode ?? null);
      setVerificationStep(true);
      setStatusMsg(payload.message ?? (payload.verificationEmailSent
        ? `Verification code sent to ${regEmail.trim()}. Check your inbox and spam folder.`
        : 'Your account is pending verification. Email delivery failed; use Resend code to try again.'));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to create account.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSubmitting(true);
    try {
      if (!verificationToken) throw new Error('Please sign in again to request a new code.');
      const response = await fetch('/api/auth/verify-request', {
        method: 'POST',
        headers: { Authorization: `Bearer ${verificationToken}` },
      });
      const payload = (await response.json()) as {
        message?: string;
        emailSent?: boolean;
        previewCode?: string;
        alreadyVerified?: boolean;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error ?? 'Unable to resend verification code.');
      setPreviewVerificationCode(payload.previewCode ?? null);
      setStatusMsg(payload.message ?? (payload.emailSent
        ? 'A new verification code was sent. Check your inbox and spam folder.'
        : 'Email delivery failed. Please try again later.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to resend verification code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      if (!verificationToken) {
        throw new Error('Your signup session has expired. Please sign in and request a new verification code.');
      }
      const response = await fetch('/api/auth/verify-confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${verificationToken}`,
        },
        body: JSON.stringify({ code: verificationCode.trim() }),
      });
      const payload = (await response.json()) as {
        user?: UserProfile;
        error?: string;
      };
      if (!response.ok || !payload.user) {
        throw new Error(payload.error ?? 'Unable to verify your email.');
      }
      onAuthSuccess(verificationToken, payload.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify your email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetRequest = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/reset-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail.trim().toLowerCase() }),
      });
      const payload = (await response.json()) as {
        message?: string;
        previewCode?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Unable to request reset code.');
      }
      setStatusMsg(
        payload.message ??
          'Verification code generated. Enter it below with your new password.'
      );
      if (payload.previewCode) {
        setPreviewResetCode(payload.previewCode);
      }
      setResetStep('confirm');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to request reset code.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/reset-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail.trim().toLowerCase(),
          code: resetCode.trim(),
          newPassword: resetNewPassword,
        }),
      });
      const payload = (await response.json()) as {
        token?: string;
        user?: UserProfile;
        error?: string;
      };
      if (!response.ok || !payload.token || !payload.user) {
        throw new Error(payload.error ?? 'Unable to reset password.');
      }
      onAuthSuccess(payload.token, payload.user);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reset password.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#3A3B3C] dark:bg-[#242526]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
          <h2
            id="auth-modal-title"
            className="font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]"
          >
            {/^\/admin(?:\/slots)?\/?$/.test(window.location.pathname) ? (location.pathname.includes('/slots')?'Slots Admin':'Chatter Admin') : 'Chatter Account'}
          </h2>
          {openOrbit&&<button type="button" onClick={openOrbit} className="rounded-xl bg-indigo-700 px-3 py-2 text-sm font-bold text-white">Orbit Games</button>}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 border-b border-slate-200 bg-[#F7F8FA] p-1.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
              tab === 'register'
                ? 'bg-white text-[#0084FF] shadow-xs dark:bg-[#242526] dark:text-[#4599FF]'
                : 'text-[#65676B] hover:text-[#050505] dark:text-[#B0B3B8]'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => switchTab('signin')}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
              tab === 'signin'
                ? 'bg-white text-[#0084FF] shadow-xs dark:bg-[#242526] dark:text-[#4599FF]'
                : 'text-[#65676B] hover:text-[#050505] dark:text-[#B0B3B8]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchTab('reset')}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
              tab === 'reset'
                ? 'bg-white text-[#0084FF] shadow-xs dark:bg-[#242526] dark:text-[#4599FF]'
                : 'text-[#65676B] hover:text-[#050505] dark:text-[#B0B3B8]'
            }`}
          >
            Reset Password
          </button>
        </div>

        <div className="chat-scroll flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {tab === 'register' && verificationStep && (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <p className="text-sm leading-relaxed text-[#65676B] dark:text-[#B0B3B8]">
                Enter the 6-digit code we emailed to <strong>{regEmail}</strong>. The code expires in 15 minutes.
              </p>
              {previewVerificationCode && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  Preview code: <span className="font-mono font-bold tracking-wider">{previewVerificationCode}</span>
                </div>
              )}
              <div>
                <label htmlFor="verification-code" className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">
                  6-digit verification code
                </label>
                <input
                  id="verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="\d{6}"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-3 font-mono text-center text-lg tracking-[0.4em] text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
              </div>
              <button type="submit" disabled={isSubmitting || verificationCode.length !== 6} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50">
                <Check className="h-4 w-4" />
                <span>{isSubmitting ? 'Verifying...' : 'Verify Email'}</span>
              </button>
              <button type="button" onClick={handleResendVerification} disabled={isSubmitting} className="w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#0084FF] hover:bg-[#F0F2F5] disabled:opacity-50 dark:hover:bg-[#3A3B3C]">
                {isSubmitting ? 'Sending...' : 'Resend code'}
              </button>
              <button type="button" onClick={() => { setVerificationStep(false); setVerificationCode(''); setStatusMsg(null); }} className="w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]">
                Back to sign up
              </button>
            </form>
          )}

          {tab === 'register' && !verificationStep && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-name"
                    className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-username"
                    className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Username
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    required
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="alex.rivera"
                    className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                >
                  Email address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                >
                  Password (8+ characters)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={8}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reg-role"
                    className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Role (optional)
                  </label>
                  <input
                    id="reg-role"
                    type="text"
                    value={regRole}
                    onChange={(e) => setRegRole(e.target.value)}
                    placeholder="Designer"
                    className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-location"
                    className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                  >
                    Location (optional)
                  </label>
                  <input
                    id="reg-location"
                    type="text"
                    value={regLocation}
                    onChange={(e) => setRegLocation(e.target.value)}
                    placeholder="Austin, TX"
                    className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                <span>{isSubmitting ? 'Creating account...' : 'Create account'}</span>
              </button>
            </form>
          )}

          {tab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                >
                  Email or username
                </label>
                <input
                  id="login-identifier" autoComplete="username"
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="maya@chatter.app or maya.lin"
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                >
                  Password
                </label>
                <div className="relative">
                <input
                  style={{paddingRight: 72}}
                  id="login-password"
                  autoComplete="current-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
                <button type="button" aria-controls="login-password"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(value => !value)}
                  className="absolute inset-y-0 right-0 px-4 font-semibold text-blue-700 dark:text-blue-300">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0084FF] focus:ring-[#0084FF]"
                />
                Always remember me on this device
              </label>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => switchTab('reset')}
                  className="font-medium text-[#0084FF] hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                <span>{isSubmitting ? 'Signing in...' : 'Sign in'}</span>
              </button>
            </form>
          )}

          {tab === 'reset' && (
            <div className="space-y-4">
              {resetStep === 'request' ? (
                <form onSubmit={handleResetRequest} className="space-y-4">
                  <p className="text-xs leading-relaxed text-[#65676B] dark:text-[#B0B3B8]">
                    Enter your account email to generate a 6-digit password reset code.
                  </p>
                  <div>
                    <label
                      htmlFor="reset-email"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      Account email
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="maya@chatter.app"
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
                  >
                    <Mail className="h-4 w-4" />
                    <span>{isSubmitting ? 'Generating code...' : 'Send reset code'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetConfirm} className="space-y-3.5">
                  {previewResetCode && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                      Preview mode code (no email server configured):{' '}
                      <span className="font-mono font-bold tracking-wider">
                        {previewResetCode}
                      </span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="reset-code"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      6-digit verification code
                    </label>
                    <input
                      id="reset-code"
                      type="text"
                      required
                      pattern="\d{6}"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 font-mono text-sm tracking-widest text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reset-new-pw"
                      className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                    >
                      New password (8+ characters)
                    </label>
                    <input
                      id="reset-new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setResetStep('request');
                        setPreviewResetCode(null);
                      }}
                      className="rounded-xl px-3 py-2 text-xs font-semibold text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex-1 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
                    >
                      {isSubmitting ? 'Resetting...' : 'Reset password'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
