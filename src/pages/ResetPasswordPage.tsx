import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Lock } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { LiquidButton } from '../components/ui/LiquidButton';
import { validatePasswordStrength } from '../utils/authErrors';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { session, isInitialized, isLoading, completePasswordReset } = useAuthStore();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      setErrorMessage(strengthErr);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please enter the same password twice.');
      return;
    }

    setIsSubmitting(true);
    const { error } = await completePasswordReset(newPassword);
    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    setSuccessMessage('Your password has been updated. Redirecting you to VibeRoom...');
    window.setTimeout(() => {
      navigate('/', { replace: true });
    }, 1200);
  };

  if (!isInitialized || isLoading) {
    return (
      <div className="max-w-md mx-auto py-14 text-center">
        <Loader2 className="w-7 h-7 text-[#1DB954] animate-spin mx-auto" />
        <p className="text-xs text-[#B4B4C4] mt-3">Validating recovery link...</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto py-8 sm:py-14 space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] flex items-center justify-center mx-auto shadow-lg">
          <KeyRound className="w-6 h-6 text-[#0A0A0D]" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
          Reset Password
        </h1>
        <p className="text-xs sm:text-sm text-[#B4B4C4]">
          Choose a new password for your VibeRoom account.
        </p>
      </div>

      <div className="vr-surface rounded-2xl p-5 sm:p-7 space-y-4">
        {!session ? (
          <div className="text-center space-y-4 py-2">
            <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-xs sm:text-sm text-[#B4B4C4] leading-relaxed">
              Your password reset link is missing or has expired. Request a new password reset link from the Sign In page.
            </p>
            <Link to="/login" className="block">
              <LiquidButton variant="primary" size="md" className="w-full">
                Back to Sign In
              </LiquidButton>
            </Link>
          </div>
        ) : successMessage ? (
          <div
            role="status"
            className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-center space-y-3"
          >
            <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
            <p className="text-xs sm:text-sm text-emerald-200">{successMessage}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="rounded-2xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <p>{errorMessage}</p>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-400" />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
                  <span>Updating Password...</span>
                </>
              ) : (
                <span>Update Password</span>
              )}
            </LiquidButton>
          </form>
        )}
      </div>
    </div>
  );
};
