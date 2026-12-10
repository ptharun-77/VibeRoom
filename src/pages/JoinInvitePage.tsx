import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  ShieldX,
} from 'lucide-react';
import type { InvitationValidationResult } from '../types';
import { MOOD_CONFIGS } from '../features/mood/moodConfigs';
import {
  acceptRoomInvitation,
  extractInviteTokenOrCode,
  validateRoomInvitation,
} from '../services/invitationService';
import { useRoomStore } from '../stores/useRoomStore';
import { LiquidButton } from '../components/ui/LiquidButton';

export const JoinInvitePage: React.FC = () => {
  const { token: paramToken } = useParams<{ token?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const loadPrivateRooms = useRoomStore((state) => state.loadPrivateRooms);

  const initialInput =
    paramToken || searchParams.get('token') || searchParams.get('code') || '';

  const [inviteInput, setInviteInput] = useState(initialInput);
  const [validation, setValidation] = useState<InvitationValidationResult | null>(null);
  const [isValidating, setIsValidating] = useState(Boolean(initialInput.trim()));
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runValidation = useCallback(async (raw: string) => {
    const cleaned = extractInviteTokenOrCode(raw);
    if (!cleaned) {
      setValidation(null);
      setIsValidating(false);
      return;
    }

    setIsValidating(true);
    setError(null);
    try {
      const res = await validateRoomInvitation(cleaned);
      setValidation(res);
    } catch (err) {
      setValidation(null);
      setError(err instanceof Error ? err.message : 'Unable to validate invitation.');
    } finally {
      setIsValidating(false);
    }
  }, []);

  useEffect(() => {
    if (!initialInput.trim()) return;
    const timer = window.setTimeout(() => {
      setInviteInput(initialInput);
      void runValidation(initialInput);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialInput, runValidation]);

  const handleCheckSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runValidation(inviteInput);
  };

  const handleAcceptInvite = async () => {
    const targetInput = extractInviteTokenOrCode(inviteInput);
    if (!targetInput) return;

    setIsAccepting(true);
    setError(null);
    try {
      const accepted = await acceptRoomInvitation(targetInput);
      await loadPrivateRooms();
      navigate(`/room/${accepted.room_id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join private room.');
    } finally {
      setIsAccepting(false);
    }
  };

  const moodInfo = validation?.mood ? MOOD_CONFIGS[validation.mood] : null;

  return (
    <div className="max-w-lg mx-auto py-6 sm:py-12 space-y-5">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5 text-[#C4B5FD]" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
          Join Private Room
        </h1>
        <p className="text-xs sm:text-sm text-[#B4B4C4] max-w-md mx-auto">
          Paste an invite URL or enter the Host&apos;s code (e.g.{' '}
          <span className="font-mono text-[#C4B5FD]">VR-XXXX-XXXX</span>).
        </p>
      </div>

      <div className="vr-surface rounded-2xl p-4 sm:p-6 space-y-4">
        <form onSubmit={handleCheckSubmit} className="space-y-3">
          <label className="block text-[11px] font-semibold text-[#B4B4C4] uppercase tracking-wider">
            Invitation Link or Code
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C7C8E]" />
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="Paste /join/... link or VR-XXXX-XXXX"
                className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/[0.12] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2 text-sm text-[#F5F5F7] outline-none placeholder-[#7C7C8E]"
              />
            </div>
            <LiquidButton
              type="submit"
              variant="glass"
              size="md"
              isLoading={isValidating}
              disabled={!inviteInput.trim()}
              className="shrink-0"
            >
              <span>{isValidating ? 'Checking...' : 'Verify'}</span>
            </LiquidButton>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-100 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {isValidating && (
          <div className="py-5 flex flex-col items-center gap-2 text-xs text-[#B4B4C4]">
            <Loader2 className="w-5 h-5 animate-spin text-[#1DB954]" />
            <span>Verifying invitation...</span>
          </div>
        )}

        {!isValidating && validation && !validation.valid && (
          <div
            role="status"
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-4 space-y-1.5 text-xs"
          >
            <div className="flex items-center gap-2 font-bold text-rose-200">
              {validation.status === 'expired' ? (
                <Clock className="w-4 h-4 text-amber-300" />
              ) : (
                <ShieldX className="w-4 h-4 text-rose-300" />
              )}
              <span>
                {validation.status === 'expired'
                  ? 'Invitation Expired'
                  : validation.status === 'revoked'
                  ? 'Invitation Revoked'
                  : 'Invalid Invitation'}
              </span>
            </div>
            <p className="text-[#B4B4C4] leading-relaxed">{validation.message}</p>
          </div>
        )}

        {!isValidating && validation?.valid && (
          <div className="rounded-xl bg-[#181822] border border-[#1DB954]/40 p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1DB954]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Verified Private Invite</span>
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F7] truncate">
                  {validation.room_name}
                </h2>
                <p className="text-xs text-[#B4B4C4]">
                  Hosted by <strong className="text-[#F5F5F7]">{validation.host_name || 'Host'}</strong>
                  {validation.genre ? ` · ${validation.genre}` : ''}
                </p>
              </div>

              {moodInfo && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 text-xs font-semibold text-[#F5F5F7] shrink-0">
                  <span>{moodInfo.emoji}</span>
                  <span>{moodInfo.label}</span>
                </span>
              )}
            </div>

            {validation.already_member && (
              <p className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-400/30 rounded-lg px-3 py-2">
                You are already a member of this private room.
              </p>
            )}

            <LiquidButton
              variant="primary"
              size="lg"
              className="w-full"
              isLoading={isAccepting}
              onClick={() => void handleAcceptInvite()}
            >
              <span>
                {validation.already_member
                  ? 'Enter Private Room'
                  : 'Accept Invite & Join Room'}
              </span>
              {!isAccepting && <ArrowRight className="w-4 h-4" />}
            </LiquidButton>
          </div>
        )}

        <div className="pt-2 border-t border-white/[0.08] text-center">
          <Link to="/discover" className="text-xs text-[#B4B4C4] hover:text-[#F5F5F7] transition">
            ← Browse public rooms
          </Link>
        </div>
      </div>
    </div>
  );
};
