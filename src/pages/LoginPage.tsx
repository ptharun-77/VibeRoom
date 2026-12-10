import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Radio, Lock, Mail, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { LiquidButton } from '../components/ui/LiquidButton';
import { validateEmailFormat } from '../utils/authErrors';

interface LocationState {
  from?: {
    pathname?: string;
  };
}

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, resendVerificationEmail, sessionExpiredMessage, clearAuthMessages } =
    useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const locationState = location.state as LocationState | null;
  const redirectTarget =
    locationState?.from?.pathname &&
    locationState.from.pathname !== '/login' &&
    locationState.from.pathname !== '/register'
      ? locationState.from.pathname
      : '/';

  useEffect(() => {
    return () => {
      clearAuthMessages();
    };
  }, [clearAuthMessages]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setResendStatus(null);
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

  const handleResendVerification = async () => {
    const emailErr = validateEmailFormat(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    setIsResending(true);
    setResendStatus(null);
    const { error } = await resendVerificationEmail(email);
    setIsResending(false);

    if (error) {
      setErrorMessage(error);
    } else {
      setResendStatus('Verification email sent! Please check your inbox and spam folder.');
    }
  };

  const activeError = errorMessage || sessionExpiredMessage;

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
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={isResending}
                  className="text-purple-300 hover:text-purple-200 underline font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {isResending ? 'Sending verification link...' : 'Resend verification email'}
                </button>
              )}
            </div>
          </div>
        )}

        {resendStatus && (
          <div
            role="status"
            className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-200 flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p>{resendStatus}</p>
          </div>
        )}

        <form onSubmit={handleLogin} noValidate className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="alex@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSubmitting}
                className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
              />
            </div>
          </div>

          <LiquidButton
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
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

        <p className="text-center text-xs text-[#B4B4C4] pt-1">
          New listener?{' '}
          <Link to="/register" className="text-[#1DB954] hover:text-[#1ed760] font-semibold transition">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
};
