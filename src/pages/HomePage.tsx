import React, { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  Disc3,
  KeyRound,
  Lock,
  Play,
  Pause,
  Plus,
  Radio,
  RefreshCw,
} from 'lucide-react';
import type { Track } from '../types';
import { ALL_MOODS, MOOD_CONFIGS } from '../features/mood/moodConfigs';
import { SAMPLE_TRACKS } from '../assets/sampleTracks';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useRoomStore } from '../stores/useRoomStore';
import { useAuthStore } from '../stores/useAuthStore';
import { formatTime } from '../utils/time';
import { RoomCard } from '../components/rooms/RoomCard';
import { LiquidButton } from '../components/ui/LiquidButton';

interface OutletContextType {
  openCreateModal: () => void;
}

export const HomePage: React.FC = () => {
  const { openCreateModal } = useOutletContext<OutletContextType>();
  const user = useAuthStore((state) => state.user);
  const { currentTrack, isPlaying, setCurrentTrack, togglePlay, play } = usePlayerStore();
  const {
    rooms,
    isLoadingRooms,
    roomsError,
    loadRooms,
    privateRooms,
    loadPrivateRooms,
    activeRoom,
  } = useRoomStore();

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (user?.id) {
      void loadPrivateRooms();
    }
  }, [user?.id, loadPrivateRooms]);

  const [greetingLabel] = useState(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  });

  const firstName = user?.display_name?.trim().split(/\s+/)[0] || '';
  const activeMood = activeRoom?.mood || user?.favorite_mood || 'chill';

  const discoverableRooms = useMemo(() => {
    return [...rooms]
      .sort((a, b) => (b.member_count ?? 0) - (a.member_count ?? 0))
      .slice(0, 8);
  }, [rooms]);

  const handlePreviewTrack = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlay();
      return;
    }
    setCurrentTrack(track);
    play();
  };

  return (
    <div className="space-y-7 sm:space-y-9">
      {/* 1. Compact Mobile-First Welcome & Immediate Actions */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#F5F5F7] tracking-tight">
            {greetingLabel}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-xs sm:text-sm text-[#B4B4C4]">
            Jump into a live public lounge or start a private session with friends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LiquidButton variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="w-4 h-4" />
            <span>Create Room</span>
          </LiquidButton>

          <Link to="/join">
            <LiquidButton variant="glass" size="sm">
              <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>Join Invite</span>
            </LiquidButton>
          </Link>
        </div>
      </section>

      {/* Active Lounge Quick Resume Banner (when a session is open) */}
      {activeRoom && (
        <Link
          to={`/room/${activeRoom.id}`}
          className="vr-surface-interactive rounded-xl sm:rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 border border-[#1DB954]/30"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/30 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-[#1DB954]" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1DB954]">
                Continue Listening
              </p>
              <p className="text-sm font-bold text-[#F5F5F7] truncate">
                {activeRoom.name}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5F5F7] shrink-0">
            <span>Enter</span>
            <ArrowRight className="w-4 h-4 text-[#1DB954]" />
          </span>
        </Link>
      )}

      {/* 2. Mood Discovery Strip (horizontal scroll on mobile, clean grid on tablet/desktop) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#F5F5F7]">
            Browse by Mood
          </h2>
          <Link
            to="/moods"
            className="text-xs font-semibold text-[#B4B4C4] hover:text-[#F5F5F7] transition"
          >
            See all
          </Link>
        </div>

        <div className="flex sm:grid sm:grid-cols-5 gap-2.5 overflow-x-auto pb-1 no-scrollbar">
          {ALL_MOODS.map((m) => {
            const isCurrent = activeMood === m.id;
            return (
              <Link
                key={m.id}
                to={`/moods?mood=${m.id}`}
                className={`min-w-[126px] sm:min-w-0 rounded-xl p-3 sm:p-3.5 bg-gradient-to-br ${m.bgGradient} border transition ${
                  isCurrent
                    ? 'border-[#1DB954]/70'
                    : m.accentBorder
                } flex items-center sm:flex-col sm:items-start gap-2.5 shrink-0`}
              >
                <span className="text-lg sm:text-xl leading-none">{m.emoji}</span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-[#F5F5F7] truncate">
                    {m.label}
                  </p>
                  <p className="hidden sm:block text-[11px] text-[#B4B4C4] truncate mt-0.5">
                    Rooms & vibes
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Live Public Rooms */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F7]">
              Live Public Rooms
            </h2>
            <p className="text-xs text-[#7C7C8E]">
              Open community sessions powered by real-time sync
            </p>
          </div>
          <Link
            to="/discover"
            className="text-xs font-semibold text-[#1DB954] hover:text-[#1ed760] flex items-center gap-1 transition shrink-0"
          >
            <span>Discover All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {roomsError && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200 bg-rose-950/50 border border-rose-500/35 p-4 rounded-xl"
          >
            <span>{roomsError}</span>
            <LiquidButton variant="glass" size="sm" onClick={() => void loadRooms()}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </LiquidButton>
          </div>
        )}

        {isLoadingRooms ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 sm:h-64 rounded-xl sm:rounded-2xl vr-surface animate-pulse" />
            ))}
          </div>
        ) : discoverableRooms.length === 0 && !roomsError ? (
          <div className="vr-surface rounded-2xl p-6 sm:p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center mx-auto">
              <Radio className="w-5 h-5 text-[#1DB954]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#F5F5F7]">No public rooms live yet</h3>
              <p className="text-xs text-[#B4B4C4] max-w-md mx-auto">
                Start the first public listening room and invite listeners to suggest tracks together.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <LiquidButton variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="w-4 h-4" />
                <span>Create First Room</span>
              </LiquidButton>
              <Link to="/discover">
                <LiquidButton variant="glass" size="sm">
                  <span>Open Discover</span>
                </LiquidButton>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
            {discoverableRooms.map((room) => (
              <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
            ))}
          </div>
        )}
      </section>

      {/* 4. Private Rooms Entry / Your Private Lounges (never mixed into public listings) */}
      {user && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#C4B5FD]" />
              <h2 className="font-display text-lg font-bold text-[#F5F5F7]">
                Private Lounges
              </h2>
            </div>
            <Link
              to="/rooms"
              className="text-xs font-semibold text-[#C4B5FD] hover:text-[#F5F5F7] transition"
            >
              Manage →
            </Link>
          </div>

          {privateRooms.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {privateRooms.slice(0, 4).map((room) => (
                <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
              ))}
            </div>
          ) : (
            <div className="vr-surface rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#B4B4C4]">
                Host an invite-only private room or join with an invitation link or code.
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link to="/join">
                  <LiquidButton variant="glass" size="sm">
                    <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
                    <span>Join via Invite</span>
                  </LiquidButton>
                </Link>
                <LiquidButton variant="accent" size="sm" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Private Room</span>
                </LiquidButton>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 5. Quick Sound Library Previews */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Disc3 className="w-4 h-4 text-[#1DB954]" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#F5F5F7]">
              Preview Catalogue
            </h2>
          </div>
          <Link
            to="/library"
            className="text-xs font-semibold text-[#B4B4C4] hover:text-[#F5F5F7] transition"
          >
            All tracks →
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
          {SAMPLE_TRACKS.slice(0, 3).map((track) => {
            const isCurrent = currentTrack?.id === track.id;
            const isTrackPlaying = isCurrent && isPlaying;
            const moodMeta = MOOD_CONFIGS[track.mood] || MOOD_CONFIGS.chill;

            return (
              <button
                key={track.id}
                type="button"
                onClick={() => handlePreviewTrack(track)}
                className={`vr-surface-interactive rounded-xl p-2.5 flex items-center justify-between gap-3 text-left cursor-pointer ${
                  isCurrent ? 'border-[#1DB954]/50 bg-[#181822]' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0">
                    <img
                      src={track.artwork_url || track.cover_url}
                      alt={track.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`text-xs sm:text-sm font-semibold truncate ${
                        isCurrent ? 'text-[#1DB954]' : 'text-[#F5F5F7]'
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-[11px] text-[#7C7C8E] truncate">
                      {track.artist} · {moodMeta.label}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono text-[#7C7C8E] tabular-nums hidden sm:inline">
                    {formatTime(track.duration_seconds)}
                  </span>
                  <span className="w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-[#F5F5F7]">
                    {isTrackPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-current text-[#1DB954]" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
