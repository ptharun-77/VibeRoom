import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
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
    <div className="max-w-md mx-auto px-4 py-16 space-y-6">
      <div className="text-center space-y-2.5">
        <motion.div
          whileHover={{ scale: 1.08, rotate: 6 }}
          className="w-14 h-14 rounded-full bg-gradient-to-br from-[#F09ACB] via-[#D85CBA] to-[#8B5CF6] flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(240,154,203,0.45)] border border-white/25"
        >
          <Radio className="w-7 h-7 text-[#F8F4FC]" />
        </motion.div>
        <h1 className="text-3xl font-bold text-[#F8F4FC] tracking-tight">
          Welcome back to VibeRoom
        </h1>
        <p className="text-xs text-[#C4B8D4]">
          Enter your credentials to tune into live synchronized music lounges.
        </p>
      </div>

      <div className="liquid-glass-panel rounded-[28px] p-7 space-y-5 relative overflow-hidden">
        <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#F09ACB]/55 to-transparent pointer-events-none" />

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
                className="w-full bg-white/[0.06] border border-white/14 focus:border-[#F09ACB]/65 focus:bg-white/[0.09] rounded-2xl pl-10 pr-4 py-3 text-xs text-[#F8F4FC] outline-none transition placeholder-[#968AA8] disabled:opacity-60"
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
                className="w-full bg-white/[0.06] border border-white/14 focus:border-[#F09ACB]/65 focus:bg-white/[0.09] rounded-2xl pl-10 pr-4 py-3 text-xs text-[#F8F4FC] outline-none transition placeholder-[#968AA8] disabled:opacity-60"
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

        <p className="text-center text-xs text-[#C4B8D4] pt-1">
          New listener?{' '}
          <Link to="/register" className="text-[#F09ACB] hover:text-[#F8F4FC] font-semibold transition">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
};
