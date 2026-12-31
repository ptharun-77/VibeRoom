import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Radio,
  Lock,
  Mail,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Clock,
  ArrowLeft,
} from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { LiquidButton } from '../components/ui/LiquidButton';
import { GoogleAuthButton } from '../components/auth/GoogleAuthButton';
import {
  mapSupabaseAuthError,
  parseAuthCallbackParams,
  sanitizeRedirectPath,
  validateEmailFormat,
} from '../utils/authErrors';
import {
  buildCooldownKey,
  getCooldownRemainingSeconds,
} from '../utils/verificationCooldown';

interface LocationState {
  from?: {
    pathname?: string;
    search?: string;
  };
}

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    signIn,
    signInWithGoogle,
    resendVerificationEmail,
    sendPasswordResetEmail,
    authError,
    authSuccessMessage,
    sessionExpiredMessage,
    clearAuthMessages,
  } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    const parsed = parseAuthCallbackParams(location.search, location.hash);
    if (parsed.error || parsed.errorCode || parsed.errorDescription) {
      return mapSupabaseAuthError({
        code: parsed.errorCode || parsed.error || undefined,
        error_code: parsed.errorCode || undefined,
        message: parsed.errorDescription || parsed.error || undefined,
      }).message;
    }
    return null;
  });
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetStatus, setResetStatus] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const locationState = location.state as LocationState | null;
  const redirectTarget = useMemo(() => {
    const rawFrom = locationState?.from?.pathname
      ? `${locationState.from.pathname}${locationState.from.search || ''}`
      : '/';
    return sanitizeRedirectPath(rawFrom, '/');
  }, [locationState?.from?.pathname, locationState?.from?.search]);

  const trimmedEmail = email.trim();
  const activeCooldownKind = showForgotPassword ? 'password_reset' : 'signup_verify';

  const syncCooldownFromStorage = (
    nextEmail: string,
    kind: 'password_reset' | 'signup_verify' = activeCooldownKind
  ) => {
    const clean = nextEmail.trim();
    if (!clean) {
      setCooldownSeconds(0);
      return;
    }
    setCooldownSeconds(getCooldownRemainingSeconds(buildCooldownKey(kind, clean)));
  };

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      if (!trimmedEmail) {
        setCooldownSeconds(0);
        return;
      }
      const next = getCooldownRemainingSeconds(
        buildCooldownKey(activeCooldownKind, trimmedEmail)
      );
      setCooldownSeconds(next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCooldownKind, cooldownSeconds, trimmedEmail]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    setErrorMessage(null);
    setResendStatus(null);
    setResetStatus(null);
    setNeedsVerification(false);

    const emailErr = validateEmailFormat(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    const { error, emailNotConfirmed } = await signIn(email, password);
    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error);
      setNeedsVerification(emailNotConfirmed);
      return;
    }

    navigate(redirectTarget, { replace: true });
  };

  const handleGoogleSignIn = async () => {
    if (isGoogleLoading || isSubmitting) return;
    clearAuthMessages();
    setErrorMessage(null);
    setResendStatus(null);
    setResetStatus(null);
    setIsGoogleLoading(true);
    const { error } = await signInWithGoogle({ nextPath: redirectTarget });
    if (error) {
      setIsGoogleLoading(false);
      setErrorMessage(error);
    }
  };

  const handleResendVerification = async () => {
    if (isResending || cooldownSeconds > 0) return;
    const emailErr = validateEmailFormat(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    clearAuthMessages();
    setErrorMessage(null);
    setIsResending(true);
    setResendStatus(null);
    const { error, retryAfterSeconds } = await resendVerificationEmail(email);
    setIsResending(false);

    if (retryAfterSeconds) {
      setCooldownSeconds(retryAfterSeconds);
    }

    if (error) {
      setErrorMessage(error);
    } else {
      setResendStatus(
        'Verification email sent! Check your inbox and spam folder, then sign in.'
      );
    }
  };

  const handleSendPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingReset || cooldownSeconds > 0) return;
    clearAuthMessages();
    setErrorMessage(null);
    setResetStatus(null);

    const emailErr = validateEmailFormat(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    setIsSendingReset(true);
    const { error, retryAfterSeconds } = await sendPasswordResetEmail(email);
    setIsSendingReset(false);

    if (retryAfterSeconds) {
      setCooldownSeconds(retryAfterSeconds);
    }

    if (error) {
      setErrorMessage(error);
    } else {
      setResetStatus(
        'If an account exists for that email, a password reset link has been sent.'
      );
    }
  };

  const activeError = errorMessage || sessionExpiredMessage || authError;
  const activeSuccess = resendStatus || resetStatus || authSuccessMessage;

  return (
    <div className="max-w-md mx-auto py-8 sm:py-14 space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] flex items-center justify-center mx-auto shadow-lg">
          <Radio className="w-6 h-6 text-[#0A0A0D]" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
          Welcome back
        </h1>
        <p className="text-xs sm:text-sm text-[#B4B4C4]">
          Sign in to join synchronized music rooms.
        </p>
      </div>

      <div className="vr-surface rounded-2xl p-5 sm:p-7 space-y-4">
        {activeError && (
          <div
            role="alert"
            className="rounded-2xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-2 flex-1">
              <p>{activeError}</p>
              {needsVerification && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={isResending || cooldownSeconds > 0}
                    className="text-[#C4B5FD] hover:text-white underline font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1"
                  >
                    {isResending ? (
                      <span>Sending verification link...</span>
                    ) : cooldownSeconds > 0 ? (
                      <>
                        <Clock className="w-3 h-3" />
                        <span>Resend available in {cooldownSeconds}s</span>
                      </>
                    ) : (
                      <span>Resend verification email</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeSuccess && (
          <div
            role="status"
            className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p>{activeSuccess}</p>
          </div>
        )}

        {/* Always-available Google Sign-In option */}
        <GoogleAuthButton
          label="Continue with Google"
          isLoading={isGoogleLoading}
          disabled={isSubmitting || isSendingReset}
          onClick={handleGoogleSignIn}
        />

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-white/[0.08]" />
          <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-[#7C7C8E]">
            or continue with email
          </span>
          <div className="flex-grow border-t border-white/[0.08]" />
        </div>

        {showForgotPassword ? (
          <form onSubmit={handleSendPasswordReset} noValidate className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#F5F5F7]">
                Reset your password
              </h2>
              <p className="text-xs text-[#B4B4C4]">
                Enter your account email and we will send you a password reset link.
              </p>
            </div>

            <div>
              <label
                htmlFor="login-reset-email"
                className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                <input
                  id="login-reset-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="alex@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    syncCooldownFromStorage(e.target.value, 'password_reset');
                  }}
                  disabled={isSendingReset}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>
            </div>

            <LiquidButton
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={isSendingReset || cooldownSeconds > 0}
            >
              {isSendingReset ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending Reset Link...</span>
                </>
              ) : cooldownSeconds > 0 ? (
                <span>Wait {cooldownSeconds}s to Resend</span>
              ) : (
                <span>Send Reset Link</span>
              )}
            </LiquidButton>

            <button
              type="button"
              onClick={() => {
                setShowForgotPassword(false);
                setErrorMessage(null);
                setResetStatus(null);
                syncCooldownFromStorage(email, 'signup_verify');
              }}
              className="w-full text-xs text-[#B4B4C4] hover:text-[#F5F5F7] inline-flex items-center justify-center gap-1.5 py-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to password sign in</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="alex@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    syncCooldownFromStorage(e.target.value, 'signup_verify');
                  }}
                  disabled={isSubmitting || isGoogleLoading}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPassword(true);
                    setErrorMessage(null);
                    setResendStatus(null);
                    syncCooldownFromStorage(email, 'password_reset');
                  }}
                  className="text-[11px] font-semibold text-[#C4B5FD] hover:text-white transition cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isSubmitting || isGoogleLoading}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>
            </div>

            <LiquidButton
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={isSubmitting || isGoogleLoading}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In to VibeRoom</span>
              )}
            </LiquidButton>
          </form>
        )}

        <p className="text-center text-xs text-[#B4B4C4] pt-1">
          New listener?{' '}
          <Link
            to="/register"
            state={locationState}
            className="text-[#1DB954] hover:text-[#1ed760] font-semibold transition"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
};
