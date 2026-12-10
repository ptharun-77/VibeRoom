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
  const [isValidating, setIsValidating] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runValidation = useCallback(async (raw: string) => {
    const cleaned = extractInviteTokenOrCode(raw);
    if (!cleaned) {
      setValidation(null);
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
    <div className="max-w-lg mx-auto pt-8 sm:pt-12 px-2 space-y-6">
      <div className="text-center space-y-2.5">
        <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#F09ACB] via-[#D85CBA] to-[#8B5CF6] flex items-center justify-center mx-auto shadow-[0_0_28px_rgba(240,154,203,0.4)] border border-white/25">
          <Lock className="w-6 h-6 text-[#F8F4FC]" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#F8F4FC] tracking-tight">
          Join Private Listening Room
        </h1>
        <p className="text-xs sm:text-sm text-[#C4B8D4] max-w-md mx-auto">
          Paste an invitation link or enter the Host&apos;s invitation code (e.g.{' '}
          <span className="font-mono text-[#F09ACB]">VR-XXXX-XXXX</span>).
        </p>
      </div>

      <div className="liquid-glass-panel rounded-[28px] p-6 sm:p-7 space-y-5 relative overflow-hidden">
        <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#F09ACB]/55 to-transparent pointer-events-none" />

        <form onSubmit={handleCheckSubmit} className="space-y-3">
          <label className="block text-[11px] font-semibold text-[#C4B8D4] uppercase tracking-wider">
            Invitation Link or Code
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <KeyRound className="w-4 h-4 absolute left-3.5 top-3 text-[#968AA8]" />
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="Paste /join/... URL or VR-XXXX-XXXX"
                className="w-full bg-white/[0.06] border border-white/14 focus:border-[#F09ACB]/65 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-[#F8F4FC] outline-none placeholder-[#968AA8]"
              />
            </div>
            <LiquidButton
              type="submit"
              variant="glass"
              size="sm"
              disabled={isValidating || !inviteInput.trim()}
              className="py-2.5 px-4 shrink-0"
            >
              {isValidating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Checking...</span>
                </>
              ) : (
                <span>Verify Invite</span>
              )}
            </LiquidButton>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-950/55 border border-rose-400/40 px-4 py-3 text-xs text-rose-100 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {isValidating && (
          <div className="py-6 flex flex-col items-center gap-2 text-xs text-[#C4B8D4]">
            <Loader2 className="w-5 h-5 animate-spin text-[#F09ACB]" />
            <span>Validating invitation securely...</span>
          </div>
        )}

        {!isValidating && validation && !validation.valid && (
          <div
            role="status"
            className="rounded-2xl bg-rose-500/12 border border-rose-400/35 p-4 space-y-2 text-xs"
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
            <p className="text-[#C4B8D4] leading-relaxed">{validation.message}</p>
          </div>
        )}

        {!isValidating && validation?.valid && (
          <div className="rounded-[22px] bg-white/[0.06] border border-[#F09ACB]/40 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F09ACB]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Verified Private Room Invite</span>
                </div>
                <h2 className="text-xl font-bold text-[#F8F4FC]">{validation.room_name}</h2>
                <p className="text-xs text-[#C4B8D4]">
                  Hosted by <strong className="text-[#F8F4FC]">{validation.host_name || 'Host'}</strong>
                  {validation.genre ? ` · ${validation.genre}` : ''}
                </p>
              </div>

              {moodInfo && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#17112F]/80 border border-white/15 text-xs font-semibold text-[#F8F4FC] shrink-0">
                  <span>{moodInfo.emoji}</span>
                  <span>{moodInfo.label}</span>
                </span>
              )}
            </div>

            {validation.already_member && (
              <p className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-3 py-2">
                You are already a member of this private room.
              </p>
            )}

            <LiquidButton
              variant="primary"
              size="lg"
              className="w-full"
              disabled={isAccepting}
              onClick={() => void handleAcceptInvite()}
            >
              {isAccepting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Joining Private Room...</span>
                </>
              ) : (
                <>
                  <span>
                    {validation.already_member
                      ? 'Enter Private Room'
                      : 'Accept Invite & Join Room'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </LiquidButton>
          </div>
        )}

        <div className="pt-2 border-t border-white/10 text-center">
          <Link
            to="/discover"
            className="text-xs text-[#C4B8D4] hover:text-[#F8F4FC] transition"
          >
            ← Browse public rooms instead
          </Link>
        </div>
      </div>
    </div>
  );
};
