import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Radio,
  Lock,
  Mail,
  User,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Clock,
} from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { ALL_MOODS } from '../features/mood/moodConfigs';
import type { MoodType } from '../types';
import { LiquidButton } from '../components/ui/LiquidButton';
import { GoogleAuthButton } from '../components/auth/GoogleAuthButton';
import {
  sanitizeRedirectPath,
  validateEmailFormat,
  validatePasswordStrength,
  validateUsernameFormat,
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

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signUp, signInWithGoogle, resendVerificationEmail, clearAuthMessages } =
    useAuthStore();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [favoriteMood, setFavoriteMood] = useState<MoodType>('chill');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const locationState = location.state as LocationState | null;
  const redirectTarget = useMemo(() => {
    const rawFrom = locationState?.from?.pathname
      ? `${locationState.from.pathname}${locationState.from.search || ''}`
      : '/';
    return sanitizeRedirectPath(rawFrom, '/');
  }, [locationState?.from?.pathname, locationState?.from?.search]);

  useEffect(() => {
    if (!verificationSentTo || cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const next = getCooldownRemainingSeconds(
        buildCooldownKey('signup_verify', verificationSentTo)
      );
      setCooldownSeconds(next);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds, verificationSentTo]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    setErrorMessage(null);
    setResendMessage(null);

    const usernameErr = validateUsernameFormat(username);
    if (usernameErr) {
      setErrorMessage(usernameErr);
      return;
    }

    if (!displayName.trim()) {
      setErrorMessage('Please enter a display name.');
      return;
    }

    const emailErr = validateEmailFormat(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    const passwordErr = validatePasswordStrength(password);
    if (passwordErr) {
      setErrorMessage(passwordErr);
      return;
    }

    setIsSubmitting(true);
    const { needsEmailVerification, error } = await signUp({
      email,
      password,
      username,
      displayName,
      favoriteMood,
    });
    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error);
      const wait = getCooldownRemainingSeconds(buildCooldownKey('signup_verify', email));
      if (wait > 0) setCooldownSeconds(wait);
      return;
    }

    if (needsEmailVerification) {
      const targetEmail = email.trim();
      setVerificationSentTo(targetEmail);
      setCooldownSeconds(
        getCooldownRemainingSeconds(buildCooldownKey('signup_verify', targetEmail))
      );
      return;
    }

    navigate(redirectTarget, { replace: true });
  };

  const handleGoogleSignUp = async () => {
    if (isGoogleLoading || isSubmitting) return;
    clearAuthMessages();
    setErrorMessage(null);
    setResendMessage(null);
    setIsGoogleLoading(true);
    const { error } = await signInWithGoogle({ nextPath: redirectTarget });
    if (error) {
      setIsGoogleLoading(false);
      setErrorMessage(error);
    }
  };

  const handleResend = async () => {
    if (!verificationSentTo || isResending || cooldownSeconds > 0) return;
    setIsResending(true);
    setErrorMessage(null);
    setResendMessage(null);
    const { error, retryAfterSeconds } = await resendVerificationEmail(verificationSentTo);
    setIsResending(false);

    if (retryAfterSeconds) {
      setCooldownSeconds(retryAfterSeconds);
    }

    if (error) {
      setErrorMessage(error);
    } else {
      setResendMessage('A fresh verification link has been sent to your inbox.');
    }
  };

  return (
    <div className="max-w-md mx-auto py-6 sm:py-12 space-y-5">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] flex items-center justify-center mx-auto shadow-lg">
          <Radio className="w-6 h-6 text-[#0A0A0D]" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
          Join VibeRoom
        </h1>
        <p className="text-xs sm:text-sm text-[#B4B4C4]">
          Create an account to host rooms, vote, and listen live.
        </p>
      </div>

      <div className="vr-surface rounded-2xl p-5 sm:p-7 space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <p>{errorMessage}</p>
          </div>
        )}

        {verificationSentTo ? (
          <div className="space-y-4 py-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-white">Verify your email</h2>
              <p className="text-xs text-gray-300 leading-relaxed">
                We sent a confirmation link to{' '}
                <span className="font-semibold text-[#C4B5FD]">{verificationSentTo}</span>.
                Open the link in your inbox (or spam folder) to verify your account before signing in.
              </p>
            </div>

            {resendMessage && (
              <p
                role="status"
                className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2"
              >
                {resendMessage}
              </p>
            )}

            <div className="space-y-3 pt-2">
              <Link to="/login" state={locationState} className="block">
                <LiquidButton variant="primary" size="lg" className="w-full">
                  Continue to Sign In
                </LiquidButton>
              </Link>
              <button
                type="button"
                onClick={handleResend}
                disabled={isResending || cooldownSeconds > 0}
                className="text-xs text-[#C4B5FD] hover:text-white underline font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {isResending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending verification email...</span>
                  </>
                ) : cooldownSeconds > 0 ? (
                  <>
                    <Clock className="w-3.5 h-3.5" />
                    <span>Resend verification link in {cooldownSeconds}s</span>
                  </>
                ) : (
                  <span>Didn&rsquo;t receive it? Resend verification link</span>
                )}
              </button>
            </div>
          </div>
        ) : (
          <>
            <GoogleAuthButton
              label="Continue with Google"
              isLoading={isGoogleLoading}
              disabled={isSubmitting}
              onClick={handleGoogleSignUp}
            />

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-white/[0.08]" />
              <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-[#7C7C8E]">
                or sign up with email
              </span>
              <div className="flex-grow border-t border-white/[0.08]" />
            </div>

            <form onSubmit={handleRegister} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="register-username"
                  className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5"
                >
                  Username *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                  <input
                    id="register-username"
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="soundwave99"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={isSubmitting || isGoogleLoading}
                    className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="register-display-name"
                  className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5"
                >
                  Display Name *
                </label>
                <input
                  id="register-display-name"
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="e.g. Maya Lin"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={isSubmitting || isGoogleLoading}
                  className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl px-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="register-email"
                  className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5"
                >
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                  <input
                    id="register-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="maya@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isSubmitting || isGoogleLoading}
                    className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="register-password"
                  className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5"
                >
                  Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                  <input
                    id="register-password"
                    type="password"
                    required
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isSubmitting || isGoogleLoading}
                    className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Primary Frequency / Mood
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {ALL_MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setFavoriteMood(m.id)}
                      disabled={isSubmitting || isGoogleLoading}
                      className={`p-2 rounded-xl border text-[11px] font-medium flex flex-col items-center justify-center transition cursor-pointer ${
                        favoriteMood === m.id
                          ? `bg-gradient-to-br ${m.bgGradient} border-[#1DB954] text-[#F5F5F7]`
                          : 'bg-[#0A0A0D] border-white/10 text-[#B4B4C4]'
                      }`}
                    >
                      <span className="text-lg">{m.emoji}</span>
                      <span className="truncate w-full text-center mt-1 text-[10px]">{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <LiquidButton
                type="submit"
                variant="primary"
                size="lg"
                className="w-full mt-2"
                disabled={isSubmitting || isGoogleLoading}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  <span>Create VibeRoom Account</span>
                )}
              </LiquidButton>
            </form>
          </>
        )}

        <p className="text-center text-xs text-[#B4B4C4] pt-1">
          Already a member?{' '}
          <Link
            to="/login"
            state={locationState}
            className="text-[#1DB954] hover:text-[#1ed760] font-semibold transition"
          >
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
};
