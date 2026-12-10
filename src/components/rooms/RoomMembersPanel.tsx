import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Crown,
  Disc3,
  Headphones,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import type { RoomMember, RoomRole } from '../../types';
import { ROLE_META, canManageRoles } from '../../utils/roomPermissions';
import { LiquidButton } from '../ui/LiquidButton';

interface RoomMembersPanelProps {
  members: RoomMember[];
  currentUserId?: string;
  currentUserRole: RoomRole | null;
  isPrivateRoom?: boolean;
  isLoading: boolean;
  isMutating?: boolean;
  onJoinRoom: () => void;
  onRefresh?: () => void;
  onAssignRole: (targetUserId: string, role: 'dj' | 'listener') => Promise<void>;
  onRemoveMember: (targetUserId: string) => Promise<void>;
}

const RoleIcon: React.FC<{ role: RoomRole }> = ({ role }) => {
  switch (role) {
    case 'host':
      return <Crown className="w-3 h-3 text-amber-300" />;
    case 'dj':
      return <Disc3 className="w-3 h-3 text-cyan-300" />;
    case 'listener':
      return <Headphones className="w-3 h-3 text-purple-300" />;
  }
};

export const RoomMembersPanel: React.FC<RoomMembersPanelProps> = ({
  members,
  currentUserId,
  currentUserRole,
  isPrivateRoom = false,
  isLoading,
  isMutating = false,
  onJoinRoom,
  onRefresh,
  onAssignRole,
  onRemoveMember,
}) => {
  const [confirmRemoveTarget, setConfirmRemoveTarget] = useState<RoomMember | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const isHost = canManageRoles(currentUserRole);
  const currentHost = members.find((m) => m.role === 'host');
  const activeDjs = members.filter((m) => m.role === 'dj');

  const handleToggleDj = async (member: RoomMember) => {
    setBusyMemberId(member.user_id);
    const nextRole = member.role === 'dj' ? 'listener' : 'dj';
    await onAssignRole(member.user_id, nextRole);
    setBusyMemberId(null);
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveTarget) return;
    setBusyMemberId(confirmRemoveTarget.user_id);
    await onRemoveMember(confirmRemoveTarget.user_id);
    setBusyMemberId(null);
    setConfirmRemoveTarget(null);
  };

  return (
    <div className="flex-1 flex flex-col p-5 overflow-hidden space-y-4">
      {/* Current User Role Card */}
      <div className="p-3.5 rounded-2xl bg-white/[0.06] border border-white/12 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#B69AFF]" />
            <span className="text-xs font-bold text-[#F8F4FC]">Your Room Role</span>
          </div>

          {currentUserRole ? (
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${ROLE_META[currentUserRole].badgeClass}`}
            >
              <RoleIcon role={currentUserRole} />
              <span>{ROLE_META[currentUserRole].label}</span>
            </span>
          ) : (
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/5 border border-white/15 text-gray-300">
              Not Joined
            </span>
          )}
        </div>

        {currentUserRole ? (
          <p className="text-[11px] text-gray-400 leading-relaxed">
            {ROLE_META[currentUserRole].description}
          </p>
        ) : isPrivateRoom ? (
          <p className="text-[11px] text-[#C4B8D4] pt-1">
            Invitation required to join this private room.
          </p>
        ) : (
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-gray-400">
              Join to suggest songs, vote, and chat with members.
            </p>
            <LiquidButton
              variant="primary"
              size="sm"
              onClick={onJoinRoom}
              disabled={isMutating}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isMutating ? 'Joining...' : 'Join Room'}</span>
            </LiquidButton>
          </div>
        )}
      </div>

      {/* Host & DJ Quick Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.03] border border-white/10">
            <Crown className="w-3 h-3 text-amber-300" />
            <span>Host: {currentHost?.profile?.display_name || 'Unassigned'}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.03] border border-white/10">
            <Disc3 className="w-3 h-3 text-cyan-300" />
            <span>
              DJ{activeDjs.length === 1 ? '' : 's'}:{' '}
              {activeDjs.length > 0
                ? activeDjs.map((d) => d.profile?.display_name || d.profile?.username).join(', ')
                : 'None assigned'}
            </span>
          </span>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || isMutating}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.03] border border-white/10 hover:border-purple-400/40 text-gray-300 hover:text-white transition cursor-pointer disabled:opacity-50"
            title="Refresh room members"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Member Removal Confirmation Prompt */}
      <AnimatePresence>
        {confirmRemoveTarget && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="dialog"
            aria-label="Confirm member removal"
            className="p-3.5 rounded-2xl bg-red-950/50 border border-red-500/40 space-y-2.5"
          >
            <div className="flex items-start gap-2.5 text-xs text-red-100">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Remove {confirmRemoveTarget.profile?.display_name || 'this member'}?
                </p>
                <p className="text-[11px] text-red-200/80 mt-0.5">
                  They will be disconnected from the member list and lose queue/chat access until they rejoin.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <LiquidButton
                variant="glass"
                size="sm"
                onClick={() => setConfirmRemoveTarget(null)}
                disabled={busyMemberId === confirmRemoveTarget.user_id}
              >
                Cancel
              </LiquidButton>
              <LiquidButton
                variant="danger"
                size="sm"
                onClick={handleConfirmRemove}
                disabled={busyMemberId === confirmRemoveTarget.user_id}
              >
                {busyMemberId === confirmRemoveTarget.user_id ? 'Removing...' : 'Confirm Remove'}
              </LiquidButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Participant List */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
        {isLoading ? (
          <div className="text-center py-12 text-xs text-gray-400 animate-pulse">
            Loading room participants...
          </div>
        ) : members.length === 0 ? (
          <div className="text-center py-12 text-xs text-gray-500">
            <Users className="w-6 h-6 mx-auto mb-2 opacity-40" />
            <p>No active members in this room yet.</p>
          </div>
        ) : (
          members.map((member) => {
            const displayName = member.profile?.display_name || 'VibeRoom Listener';
            const username = member.profile?.username || 'listener';
            const avatarUrl = member.profile?.avatar_url;
            const isSelf = member.user_id === currentUserId;
            const isBusy = isMutating || busyMemberId === member.user_id;
            const roleMeta = ROLE_META[member.role];

            return (
              <div
                key={member.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/[0.05] border border-white/10 hover:border-[#B69AFF]/35 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F09ACB]/35 to-[#8B5CF6]/45 border border-white/15 flex items-center justify-center text-xs font-bold text-[#F8F4FC] shrink-0">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-[#F8F4FC] truncate">{displayName}</p>
                      {isSelf && (
                        <span className="text-[10px] font-semibold text-[#F09ACB] bg-[#F09ACB]/15 border border-[#F09ACB]/35 px-1.5 py-0.2 rounded-full">
                          You
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#968AA8] font-mono truncate">@{username}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full border ${roleMeta.badgeClass}`}
                  >
                    <RoleIcon role={member.role} />
                    <span>{roleMeta.label}</span>
                  </span>

                  {/* Host Management Controls for non-host participants */}
                  {isHost && member.role !== 'host' && !isSelf && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleDj(member)}
                        disabled={isBusy}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                          member.role === 'dj'
                            ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/25'
                            : 'bg-white/[0.04] border-white/10 text-gray-200 hover:border-cyan-400/40 hover:text-cyan-200'
                        }`}
                        title={member.role === 'dj' ? 'Remove DJ role' : 'Assign DJ role'}
                      >
                        {member.role === 'dj' ? 'Remove DJ' : 'Make DJ'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmRemoveTarget(member)}
                        disabled={isBusy}
                        className="p-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/25 border border-red-500/25 text-red-300 transition cursor-pointer disabled:opacity-50"
                        title={`Remove ${displayName}`}
                        aria-label={`Remove ${displayName}`}
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
