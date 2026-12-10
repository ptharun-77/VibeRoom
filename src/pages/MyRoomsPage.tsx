import React, { useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  KeyRound,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  User,
} from 'lucide-react';
import type { Track } from '../types';
import { useAuthStore } from '../stores/useAuthStore';
import { useRoomStore } from '../stores/useRoomStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { RoomCard } from '../components/rooms/RoomCard';
import { LiquidButton } from '../components/ui/LiquidButton';

interface OutletContextType {
  openCreateModal?: () => void;
}

export const MyRoomsPage: React.FC = () => {
  const outletContext = useOutletContext<OutletContextType | null>();
  const user = useAuthStore((state) => state.user);
  const {
    rooms,
    privateRooms,
    isLoadingPrivateRooms,
    privateRoomsError,
    activeRoom,
    loadRooms,
    loadPrivateRooms,
  } = useRoomStore();
  const { setCurrentTrack, play } = usePlayerStore();

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (user?.id) {
      void loadPrivateRooms();
    }
  }, [user?.id, loadPrivateRooms]);

  const userId = user?.id;
  const hostedPublicRooms = useMemo(() => {
    if (!userId) return [];
    return rooms.filter((r) => r.created_by === userId && !r.is_private);
  }, [rooms, userId]);

  const handlePreviewTrack = (track: Track) => {
    setCurrentTrack(track);
    play();
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-8 sm:py-14 space-y-5">
        <div className="vr-surface rounded-2xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5 text-[#C4B5FD]" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F5F5F7]">
              Sign in for My Rooms
            </h1>
            <p className="text-xs sm:text-sm text-[#B4B4C4] max-w-md mx-auto">
              Access your invitation-only private lounges, rooms you host, and redeem invite codes.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
            <Link to="/login">
              <LiquidButton variant="primary" size="md" className="w-full sm:w-auto">
                <User className="w-4 h-4" />
                <span>Sign In</span>
              </LiquidButton>
            </Link>
            <Link to="/discover">
              <LiquidButton variant="glass" size="md" className="w-full sm:w-auto">
                <span>Browse Public Rooms</span>
              </LiquidButton>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
            My Rooms
          </h1>
          <p className="text-xs sm:text-sm text-[#B4B4C4]">
            Your private invite-only lounges, hosted rooms, and active sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/join">
            <LiquidButton variant="glass" size="sm">
              <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>Join via Invite</span>
            </LiquidButton>
          </Link>

          {outletContext?.openCreateModal && (
            <LiquidButton
              variant="primary"
              size="sm"
              onClick={outletContext.openCreateModal}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Room</span>
            </LiquidButton>
          )}
        </div>
      </div>

      {/* Active Session Quick Return */}
      {activeRoom && (
        <Link
          to={`/room/${activeRoom.id}`}
          className="vr-surface-interactive rounded-2xl p-4 flex items-center justify-between gap-3 border border-[#1DB954]/30"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/35 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-[#1DB954]" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1DB954]">
                Active Lounge
              </p>
              <p className="text-sm font-bold text-[#F5F5F7] truncate">{activeRoom.name}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5F5F7] shrink-0">
            <span>Return</span>
            <ArrowRight className="w-4 h-4 text-[#1DB954]" />
          </span>
        </Link>
      )}

      {/* Private Rooms Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#C4B5FD]" />
            <h2 className="font-display text-lg font-bold text-[#F5F5F7]">
              Private Lounges ({privateRooms.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void loadPrivateRooms()}
            disabled={isLoadingPrivateRooms}
            className="inline-flex items-center gap-1.5 text-xs text-[#B4B4C4] hover:text-[#F5F5F7] px-2.5 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.08] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPrivateRooms ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {privateRoomsError && (
          <div
            role="alert"
            className="rounded-xl bg-rose-950/50 border border-rose-500/35 px-4 py-3 text-xs text-rose-200"
          >
            {privateRoomsError}
          </div>
        )}

        {isLoadingPrivateRooms ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {[1, 2].map((n) => (
              <div key={n} className="h-32 sm:h-56 rounded-2xl vr-surface animate-pulse" />
            ))}
          </div>
        ) : privateRooms.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {privateRooms.map((room) => (
              <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
            ))}
          </div>
        ) : (
          <div className="vr-surface rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[#F5F5F7]">No private rooms joined yet</p>
            <p className="text-xs text-[#B4B4C4] max-w-md mx-auto">
              Create an invite-only Private Room or paste a friend&apos;s invite link or code.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/join">
                <LiquidButton variant="glass" size="sm">
                  <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  <span>Redeem Invite</span>
                </LiquidButton>
              </Link>
              {outletContext?.openCreateModal && (
                <LiquidButton variant="accent" size="sm" onClick={outletContext.openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Private Room</span>
                </LiquidButton>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Hosted Public Rooms */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-[#F5F5F7]">
          Public Rooms You Host ({hostedPublicRooms.length})
        </h2>

        {hostedPublicRooms.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {hostedPublicRooms.map((room) => (
              <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
            ))}
          </div>
        ) : (
          <div className="vr-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#B4B4C4]">
              You aren&apos;t hosting any public rooms yet.
            </p>
            {outletContext?.openCreateModal && (
              <LiquidButton variant="glass" size="sm" onClick={outletContext.openCreateModal}>
                <Plus className="w-3.5 h-3.5" />
                <span>Launch Public Room</span>
              </LiquidButton>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
