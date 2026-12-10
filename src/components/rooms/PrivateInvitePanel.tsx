import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldOff,
  AlertCircle,
} from 'lucide-react';
import type { IssuedRoomInvitation, RoomInvitationStatus } from '../../types';
import {
  createRoomInvitation,
  getCachedHostInvitation,
  getRoomInvitationStatus,
  revokeRoomInvitations,
} from '../../services/invitationService';
import { LiquidButton } from '../ui/LiquidButton';

interface PrivateInvitePanelProps {
  roomId: string;
  userId: string;
  isHost: boolean;
}

const EXPIRY_OPTIONS = [
  { label: '24 hours', hours: 24 },
  { label: '7 days', hours: 168 },
  { label: '30 days', hours: 720 },
];

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Unknown';
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const PrivateInvitePanel: React.FC<PrivateInvitePanelProps> = ({
  roomId,
  userId,
  isHost,
}) => {
  const [statusMeta, setStatusMeta] = useState<RoomInvitationStatus | null>(null);
  const [issuedInvite, setIssuedInvite] = useState<IssuedRoomInvitation | null>(() =>
    isHost ? getCachedHostInvitation(roomId, userId) : null
  );
  const [expiresHours, setExpiresHours] = useState<number>(168);
  const [isLoading, setIsLoading] = useState(isHost);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'link' | 'code' | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isHost) return;
    setIsLoading(true);
    setError(null);
    try {
      const nextStatus = await getRoomInvitationStatus(roomId);
      setStatusMeta(nextStatus);
      const cached = getCachedHostInvitation(roomId, userId);
      if (
        cached &&
        nextStatus.status === 'active' &&
        nextStatus.invitation_id === cached.invitation_id
      ) {
        setIssuedInvite(cached);
      } else if (nextStatus.status !== 'active') {
        setIssuedInvite(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load invitation details.');
    } finally {
      setIsLoading(false);
    }
  }, [roomId, userId, isHost]);

  useEffect(() => {
    if (!isHost) return;
    let cancelled = false;
    getRoomInvitationStatus(roomId)
      .then((nextStatus) => {
        if (cancelled) return;
        setStatusMeta(nextStatus);
        const cached = getCachedHostInvitation(roomId, userId);
        if (
          cached &&
          nextStatus.status === 'active' &&
          nextStatus.invitation_id === cached.invitation_id
        ) {
          setIssuedInvite(cached);
        } else if (nextStatus.status !== 'active') {
          setIssuedInvite(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load invitation details.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, userId, isHost]);

  const handleGenerateOrRegenerate = async () => {
    setIsMutating(true);
    setError(null);
    try {
      const issued = await createRoomInvitation(roomId, expiresHours);
      setIssuedInvite(issued);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate invitation.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleRevoke = async () => {
    setIsMutating(true);
    setError(null);
    try {
      await revokeRoomInvitations(roomId);
      setIssuedInvite(null);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke invitations.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleCopy = async (value: string, field: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2200);
    } catch {
      setError('Clipboard access blocked. Please select and copy the value manually.');
    }
  };

  if (!isHost) {
    return (
      <div className="rounded-2xl bg-[#F09ACB]/10 border border-[#F09ACB]/30 px-4 py-3 text-xs text-[#F8F4FC] flex items-center gap-2.5">
        <Lock className="w-4 h-4 text-[#F09ACB] shrink-0" />
        <span>
          This is an invitation-only private room. Only the Host can generate or revoke invite links.
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#121217] border border-violet-500/35 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-400/35 flex items-center justify-center text-[#C4B5FD]">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#F5F5F7]">Private Room Invitations</h3>
            <p className="text-[11px] text-[#B4B4C4]">
              Only authenticated users with a valid link or code can join.
            </p>
          </div>
        </div>

        {statusMeta && (
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
              statusMeta.status === 'active'
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35'
                : statusMeta.status === 'revoked'
                ? 'bg-rose-500/15 text-rose-200 border-rose-400/35'
                : 'bg-amber-500/15 text-amber-200 border-amber-400/35'
            }`}
          >
            {statusMeta.status === 'none' ? 'No active invite' : statusMeta.status}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-950/60 border border-rose-400/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="py-4 flex items-center justify-center gap-2 text-xs text-[#C4B8D4]">
          <Loader2 className="w-4 h-4 animate-spin text-[#F09ACB]" />
          <span>Checking invitation status...</span>
        </div>
      ) : issuedInvite && statusMeta?.status === 'active' ? (
        <div className="space-y-3">
          {/* Shareable Link */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#B4B4C4] flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#1DB954]" />
              <span>Shareable Invite Link</span>
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={issuedInvite.invite_url}
                aria-label="Private room invite URL"
                className="flex-1 min-w-0 min-h-[40px] bg-[#0A0A0D] border border-white/12 rounded-xl px-3 py-2 text-xs text-[#F5F5F7] font-mono outline-none select-all"
              />
              <LiquidButton
                variant="primary"
                size="sm"
                onClick={() => void handleCopy(issuedInvite.invite_url, 'link')}
                className="shrink-0"
              >
                {copiedField === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </>
                )}
              </LiquidButton>
            </div>
          </div>

          {/* Human-Readable Code */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#B4B4C4] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>Invitation Code</span>
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={issuedInvite.invite_code}
                aria-label="Private room invite code"
                className="flex-1 min-w-0 min-h-[40px] bg-[#0A0A0D] border border-white/12 rounded-xl px-3 py-2 text-xs text-[#C4B5FD] font-mono font-bold tracking-wider outline-none select-all"
              />
              <LiquidButton
                variant="glass"
                size="sm"
                onClick={() => void handleCopy(issuedInvite.invite_code, 'code')}
                className="shrink-0"
              >
                {copiedField === 'code' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#1DB954]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </LiquidButton>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#968AA8]">
            <span>Expires: {formatDateTime(statusMeta.expires_at)}</span>
            <span>Joined with invite: {statusMeta.use_count ?? 0}</span>
          </div>
        </div>
      ) : statusMeta?.status === 'active' ? (
        <div className="rounded-xl bg-white/[0.05] border border-white/12 p-3 text-xs text-[#C4B8D4] space-y-1">
          <p className="font-semibold text-[#F8F4FC]">
            An active invitation exists (expires {formatDateTime(statusMeta.expires_at)}).
          </p>
          <p className="text-[11px] text-[#968AA8]">
            For security, plaintext tokens are never stored in the database. Click{' '}
            <strong>Regenerate Invite</strong> to issue a new copyable link and code (previous invites will be revoked).
          </p>
        </div>
      ) : (
        <div className="rounded-xl bg-white/[0.05] border border-white/12 p-3 text-xs text-[#C4B8D4]">
          {statusMeta?.status === 'revoked'
            ? 'All prior invitations were revoked. Generate a new invite to let friends join.'
            : statusMeta?.status === 'expired'
            ? 'Your previous invitation expired. Generate a fresh invite link and code.'
            : 'No active invitation generated yet.'}
        </div>
      )}

      {/* Host Controls: Expiry + Regenerate / Generate + Revoke */}
      <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <label htmlFor={`invite-expiry-${roomId}`} className="text-[11px] text-[#968AA8]">
            Expires in:
          </label>
          <select
            id={`invite-expiry-${roomId}`}
            value={expiresHours}
            onChange={(e) => setExpiresHours(Number(e.target.value))}
            disabled={isMutating}
            className="bg-[#100F22] border border-white/14 rounded-full px-3 py-1 text-[11px] text-[#F8F4FC] outline-none cursor-pointer"
          >
            {EXPIRY_OPTIONS.map((opt) => (
              <option key={opt.hours} value={opt.hours}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LiquidButton
            variant="accent"
            size="sm"
            disabled={isMutating}
            onClick={() => void handleGenerateOrRegenerate()}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isMutating ? 'animate-spin' : ''}`} />
            <span>
              {statusMeta?.status === 'active' ? 'Regenerate Invite' : 'Generate Invite'}
            </span>
          </LiquidButton>

          {statusMeta?.status === 'active' && (
            <LiquidButton
              variant="danger"
              size="sm"
              disabled={isMutating}
              onClick={() => void handleRevoke()}
            >
              <ShieldOff className="w-3.5 h-3.5" />
              <span>Revoke</span>
            </LiquidButton>
          )}
        </div>
      </div>
    </div>
  );
};
