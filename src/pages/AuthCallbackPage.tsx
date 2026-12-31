import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, Radio } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { LiquidButton } from '../components/ui/LiquidButton';
import {
  mapSupabaseAuthError,
  parseAuthCallbackParams,
  sanitizeRedirectPath,
} from '../utils/authErrors';

export const AuthCallbackPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    session,
    isInitialized,
    isLoading,
    isPasswordRecovery,
    setAuthMessages,
  } = useAuthStore();

  const parsed = useMemo(
    () => parseAuthCallbackParams(location.search, location.hash),
    [location.search, location.hash]
  );

  const initialUrlError = useMemo(() => {
    if (parsed.error || parsed.errorCode || parsed.errorDescription) {
      return mapSupabaseAuthError({
        code: parsed.errorCode || parsed.error || undefined,
        error_code: parsed.errorCode || undefined,
        message: parsed.errorDescription || parsed.error || undefined,
      }).message;
    }
    return null;
  }, [parsed.error, parsed.errorCode, parsed.errorDescription]);

  const [waitedForExchange, setWaitedForExchange] = useState(false);

  const callbackError =
    initialUrlError ||
    (waitedForExchange && isInitialized && !isLoading && !session?.user && parsed.hasAuthPayload
      ? 'This verification or sign-in link has expired or could not be verified. Please sign in or request a new link.'
      : null);

  useEffect(() => {
    if (initialUrlError) return;
    if (!isInitialized || isLoading) return;

    const queryNext = new URLSearchParams(location.search).get('next');
    const isRecoveryFlow =
      isPasswordRecovery ||
      parsed.type === 'recovery' ||
      queryNext === '/reset-password';

    if (session?.user) {
      if (isRecoveryFlow) {
        navigate('/reset-password', { replace: true });
        return;
      }

      if (parsed.type === 'signup') {
        setAuthMessages({
          authSuccessMessage: 'Email verified. Welcome to VibeRoom!',
          authError: null,
        });
      } else {
        setAuthMessages({
          authSuccessMessage:
            parsed.next === '/profile'
              ? 'Google account verified for your VibeRoom profile.'
              : 'Login successful. Welcome to VibeRoom.',
          authError: null,
        });
      }

      const destination = sanitizeRedirectPath(parsed.next, '/');
      const timer = window.setTimeout(() => {
        navigate(destination, { replace: true });
      }, 150);
      return () => window.clearTimeout(timer);
    }

    if (!parsed.hasAuthPayload) {
      navigate('/login', { replace: true });
      return;
    }

    if (!waitedForExchange) {
      const graceTimer = window.setTimeout(() => {
        setWaitedForExchange(true);
      }, 1500);
      return () => window.clearTimeout(graceTimer);
    }
  }, [
    initialUrlError,
    isInitialized,
    isLoading,
    isPasswordRecovery,
    location.search,
    navigate,
    parsed.hasAuthPayload,
    parsed.next,
    parsed.type,
    session,
    setAuthMessages,
    waitedForExchange,
  ]);

  return (
    <div className="max-w-md mx-auto py-12 sm:py-16">
      <div className="vr-surface rounded-2xl p-6 sm:p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] flex items-center justify-center mx-auto shadow-lg">
          <Radio className="w-6 h-6 text-[#0A0A0D]" />
        </div>

        {callbackError ? (
          <div className="space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5 text-red-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-[#F5F5F7]">
                Sign-in could not be completed
              </h1>
              <p role="alert" className="text-xs sm:text-sm text-red-200 leading-relaxed">
                {callbackError}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <Link to="/login" className="flex-1">
                <LiquidButton variant="primary" size="md" className="w-full">
                  Back to Sign In
                </LiquidButton>
              </Link>
              <Link to="/register" className="flex-1">
                <LiquidButton variant="glass" size="md" className="w-full">
                  Create Account
                </LiquidButton>
              </Link>
            </div>
          </div>
        ) : session?.user ? (
          <div className="space-y-3 py-2">
            <CheckCircle2 className="w-8 h-8 text-[#1DB954] mx-auto" />
            <h1 className="font-display text-xl font-bold text-[#F5F5F7]">
              Signed in! Redirecting to VibeRoom...
            </h1>
            <p className="text-xs text-[#B4B4C4]">Taking you into VibeRoom...</p>
          </div>
        ) : (
          <div className="space-y-3 py-2">
            <Loader2 className="w-7 h-7 text-[#1DB954] animate-spin mx-auto" />
            <h1 className="font-display text-xl font-bold text-[#F5F5F7]">
              Verifying your session
            </h1>
            <p className="text-xs text-[#B4B4C4]">Completing authentication...</p>
          </div>
        )}
      </div>
    </div>
  );
};
