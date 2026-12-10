import React, { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Radio,
  ArrowRight,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ListMusic,
  RefreshCw,
  Users,
  Plus,
  Lock,
} from 'lucide-react';
import type { Track } from '../types';
import { ALL_MOODS, MOOD_CONFIGS } from '../features/mood/moodConfigs';
import { SAMPLE_TRACKS } from '../assets/sampleTracks';
import { usePlayerStore } from '../stores/usePlayerStore';
import { getMemberRoleForUser, useRoomStore } from '../stores/useRoomStore';
import { useAuthStore } from '../stores/useAuthStore';
import { canControlPlayback } from '../utils/roomPermissions';
import { formatTime } from '../utils/time';
import { RoomCard } from '../components/rooms/RoomCard';
import { LiquidButton } from '../components/ui/LiquidButton';

interface OutletContextType {
  openCreateModal: () => void;
}

export const HomePage: React.FC = () => {
  const { openCreateModal } = useOutletContext<OutletContextType>();
  const user = useAuthStore((state) => state.user);
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    roomControls,
    setCurrentTrack,
    play,
    togglePlay,
    seek,
    toggleMute,
  } = usePlayerStore();
  const {
    rooms,
    isLoadingRooms,
    roomsError,
    loadRooms,
    privateRooms,
    loadPrivateRooms,
    activeRoom,
    queue,
    members,
    joinRoom,
  } = useRoomStore();

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (user?.id) {
      void loadPrivateRooms();
    }
  }, [user?.id, loadPrivateRooms]);

  const handlePreviewTrack = (track: Track) => {
    setCurrentTrack(track);
    play();
  };

  const activeMood = activeRoom?.mood || user?.favorite_mood || 'chill';
  const activeMoodConfig = MOOD_CONFIGS[activeMood] || MOOD_CONFIGS.chill;
  const firstName = user?.display_name?.trim().split(/\s+/)[0] || 'Listener';

  const [formattedDayTime] = useState(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        weekday: 'long',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date());
    } catch {
      return 'Live Session';
    }
  });

  const showcaseRooms = useMemo(() => {
    return [...rooms]
      .sort((a, b) => (b.member_count ?? 0) - (a.member_count ?? 0))
      .slice(0, 4);
  }, [rooms]);

  const jumpBackRooms = useMemo(() => {
    const ordered = activeRoom
      ? [activeRoom, ...rooms.filter((r) => r.id !== activeRoom.id)]
      : rooms;
    return ordered.slice(0, 3);
  }, [activeRoom, rooms]);

  // Right Now Playing Panel State
  const displayTrack = currentTrack || SAMPLE_TRACKS[0];
  const displayArtwork =
    displayTrack.artwork_url || displayTrack.cover_url || SAMPLE_TRACKS[0].artwork_url;
  const currentUserRole = getMemberRoleForUser(members, user?.id);
  const hasRoomHandler = Boolean(
    roomControls && activeRoom && roomControls.roomId === activeRoom.id
  );
  const canControlPanel = !hasRoomHandler || canControlPlayback(currentUserRole);
  const effectiveDuration =
    duration || displayTrack.duration_seconds || displayTrack.duration || 0;
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  const handlePanelTogglePlay = () => {
    if (!currentTrack) {
      handlePreviewTrack(displayTrack);
      return;
    }
    if (hasRoomHandler && roomControls) {
      roomControls.onTogglePlay();
      return;
    }
    togglePlay();
  };

  const handlePanelSeek = (nextSeconds: number) => {
    if (!canControlPanel) return;
    const clamped = Math.max(0, Math.min(effectiveDuration || 0, nextSeconds));
    if (hasRoomHandler && roomControls) {
      roomControls.onSeek(clamped);
      return;
    }
    seek(clamped);
  };

  const upNextTracks = useMemo(() => {
    if (activeRoom && queue.length > 0) {
      return queue
        .filter((item): item is typeof item & { track: Track } => Boolean(item.track))
        .slice(0, 3)
        .map((item) => ({
          id: item.id,
          title: item.track.title,
          subtitle: `${item.track.artist} · ${item.vote_score} score`,
          artwork: item.track.artwork_url || item.track.cover_url || SAMPLE_TRACKS[0].artwork_url,
          durationSeconds: item.track.duration_seconds || item.track.duration || 0,
          track: item.track,
          isRoomQueue: true,
        }));
    }

    return SAMPLE_TRACKS.filter((t) => t.id !== displayTrack.id)
      .slice(0, 3)
      .map((track) => ({
        id: track.id,
        title: track.title,
        subtitle: `${track.artist} · ${MOOD_CONFIGS[track.mood]?.label || track.mood}`,
        artwork: track.artwork_url || track.cover_url || SAMPLE_TRACKS[0].artwork_url,
        durationSeconds: track.duration_seconds || track.duration || 0,
        track,
        isRoomQueue: false,
      }));
  }, [activeRoom, queue, displayTrack.id]);

  return (
    <div className="pt-3 sm:pt-5 grid grid-cols-1 lg:grid-cols-12 gap-7 xl:gap-8 items-start">
      {/* LEFT MAIN COLUMN (~66%): Greeting, Moods, Showcase Rooms, Jump Back In */}
      <div className="lg:col-span-8 space-y-8 min-w-0">
        {/* 1. Expressive Greeting Header */}
        <section className="space-y-2.5 pt-1">
          <div className="inline-flex items-center gap-2 text-xs text-[#C4B8D4]">
            <Sparkles className="w-3.5 h-3.5 text-[#F09ACB]" />
            <span>
              {formattedDayTime} · colours follow your mood
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl xl:text-[44px] font-bold tracking-tight text-[#F8F4FC] leading-[1.12]">
            Tonight feels{' '}
            <span className="text-gradient-vibe lowercase">
              {activeMoodConfig.label}
            </span>
            , {firstName}.
          </h1>
        </section>

        {/* 2. Pick a mood (5 colorful liquid-glass mood tiles) */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F8F4FC] tracking-tight">
              Pick a mood
            </h2>
            <Link
              to="/moods"
              className="text-xs font-medium text-[#C4B8D4] hover:text-[#F8F4FC] transition"
            >
              All 5 moods
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {ALL_MOODS.map((m, idx) => {
              const isCurrentMood = activeMood === m.id;
              const tileArtwork = SAMPLE_TRACKS[idx % SAMPLE_TRACKS.length].artwork_url;

              return (
                <Link key={m.id} to={`/moods?mood=${m.id}`} className="group block">
                  <motion.div
                    whileHover={{ y: -3 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                    className={`relative h-[106px] rounded-[18px] p-3.5 flex flex-col justify-between overflow-hidden bg-gradient-to-br ${m.bgGradient} border transition-all duration-200 shadow-lg ${
                      isCurrentMood
                        ? 'border-[#F8F4FC]/75 ring-1 ring-[#F8F4FC]/40 shadow-[0_12px_30px_rgba(240,154,203,0.22)]'
                        : `${m.accentBorder} opacity-92 hover:opacity-100`
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-11 h-8 rounded-lg overflow-hidden border border-white/25 shadow-sm relative shrink-0">
                        <img
                          src={tileArtwork}
                          alt={m.label}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-black/20 flex items-center justify-center text-xs">
                          {m.emoji}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-sm font-bold text-[#F8F4FC] tracking-tight truncate">
                        {m.label}
                      </span>
                      {isCurrentMood && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F8F4FC] text-[#17112F] text-[10px] font-bold leading-none shrink-0">
                          Now
                        </span>
                      )}
                    </div>
                  </motion.div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 3. Live Public Rooms Showcase (4-up grid matching reference showcase) */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F8F4FC] tracking-tight">
              For a {activeMoodConfig.label.toLowerCase()} night
            </h2>
            <Link
              to="/discover"
              className="text-xs font-medium text-[#C4B8D4] hover:text-[#F8F4FC] transition"
            >
              See more
            </Link>
          </div>

          {roomsError && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200 bg-rose-950/50 border border-rose-400/35 p-4 rounded-2xl"
            >
              <span>{roomsError}</span>
              <LiquidButton variant="glass" size="sm" onClick={() => void loadRooms()}>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </LiquidButton>
            </div>
          )}

          {isLoadingRooms ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-64 rounded-[22px] liquid-glass animate-pulse"
                />
              ))}
            </div>
          ) : showcaseRooms.length === 0 && !roomsError ? (
            <div className="rounded-[24px] liquid-glass p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-center mx-auto">
                <Radio className="w-5 h-5 text-[#F09ACB]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#F8F4FC]">
                  No public rooms live yet
                </h3>
                <p className="text-xs text-[#C4B8D4] max-w-md mx-auto">
                  Start the first public listening room and invite listeners to queue tracks together.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <LiquidButton variant="primary" size="sm" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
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
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {showcaseRooms.map((room) => (
                <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
              ))}
            </div>
          )}
        </section>

        {/* 3b. Your Private Rooms (authenticated members/hosts only; never mixed with public listings) */}
        {user && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#F09ACB]" />
                <h2 className="text-base sm:text-lg font-bold text-[#F8F4FC] tracking-tight">
                  Your private lounges
                </h2>
              </div>
              <Link
                to="/join"
                className="text-xs font-medium text-[#F09ACB] hover:text-[#F8F4FC] transition"
              >
                Join with invite →
              </Link>
            </div>

            {privateRooms.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {privateRooms.slice(0, 4).map((room) => (
                  <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
                ))}
              </div>
            ) : (
              <div className="rounded-[20px] liquid-glass p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#C4B8D4]">
                  Host an invitation-only lounge or redeem a friend&apos;s invite code.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <Link to="/join">
                    <LiquidButton variant="glass" size="sm">
                      <Lock className="w-3.5 h-3.5 text-[#F09ACB]" />
                      <span>Join with Invite</span>
                    </LiquidButton>
                  </Link>
                  <LiquidButton variant="primary" size="sm" onClick={openCreateModal}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Private Room</span>
                  </LiquidButton>
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. Jump Back In (compact horizontal liquid-glass strips) */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-bold text-[#F8F4FC] tracking-tight">
              Jump back in
            </h2>
            <Link
              to={jumpBackRooms.length > 0 ? '/discover' : '/library'}
              className="text-xs font-medium text-[#C4B8D4] hover:text-[#F8F4FC] flex items-center gap-1 transition"
            >
              <span>{jumpBackRooms.length > 0 ? 'All rooms' : 'Track library'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {jumpBackRooms.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {jumpBackRooms.map((room, index) => {
                const m = MOOD_CONFIGS[room.mood] || MOOD_CONFIGS.chill;
                const thumb =
                  room.current_track?.artwork_url ||
                  room.current_track?.cover_url ||
                  SAMPLE_TRACKS[index % SAMPLE_TRACKS.length].artwork_url;

                return (
                  <Link
                    key={`jump-${room.id}`}
                    to={`/room/${room.id}`}
                    onClick={() => {
                      if (user) {
                        void joinRoom(room.id, user);
                      }
                    }}
                    className="liquid-glass-card rounded-[18px] p-2.5 flex items-center gap-3 group"
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/15 shrink-0">
                      <img src={thumb} alt={room.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#F8F4FC] group-hover:text-[#F09ACB] transition-colors truncate">
                        {room.name}
                      </p>
                      <p className="text-[11px] text-[#C4B8D4] truncate flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: m.color }}
                        />
                        <span>{m.label}</span>
                        <span>·</span>
                        <span>{room.member_count ?? 1} listening</span>
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SAMPLE_TRACKS.slice(0, 3).map((track) => {
                const m = MOOD_CONFIGS[track.mood] || MOOD_CONFIGS.chill;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handlePreviewTrack(track)}
                    className="liquid-glass-card rounded-[18px] p-2.5 flex items-center gap-3 text-left group cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/15 shrink-0">
                      <img
                        src={track.artwork_url || track.cover_url}
                        alt={track.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#F8F4FC] group-hover:text-[#F09ACB] transition-colors truncate">
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#C4B8D4] truncate flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: m.color }}
                        />
                        <span className="truncate">{m.label} preview</span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN (~34%): Frosted Violet-Indigo Now Playing & Queue Glass Panel */}
      <aside className="lg:col-span-4 w-full">
        <div className="liquid-glass-panel rounded-[28px] p-5 sm:p-6 space-y-5 lg:sticky lg:top-24">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C4B8D4]">
              Now Playing
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#100F22]/65 border border-white/12 text-[11px] font-semibold text-[#F8F4FC]">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor:
                    MOOD_CONFIGS[displayTrack.mood]?.color || activeMoodConfig.color,
                }}
              />
              <span>
                {MOOD_CONFIGS[displayTrack.mood]?.label || activeMoodConfig.label}
              </span>
            </span>
          </div>

          {/* Square Artwork + Track Metadata + Quick Icon Actions */}
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-white/15 shadow-[0_14px_32px_rgba(10,6,22,0.55)] shrink-0">
              <img
                src={displayArtwork}
                alt={displayTrack.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div>
                <h3 className="text-lg font-bold text-[#F8F4FC] leading-snug line-clamp-2 tracking-tight">
                  {displayTrack.title}
                </h3>
                <p className="text-xs text-[#C4B8D4] truncate mt-0.5">
                  {displayTrack.artist}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 flex items-center justify-center text-[#C4B8D4] hover:text-[#F8F4FC] transition cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#F09ACB]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>

                <Link
                  to={activeRoom ? `/room/${activeRoom.id}` : '/discover'}
                  aria-label={activeRoom ? `Open ${activeRoom.name}` : 'Discover rooms'}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 flex items-center justify-center text-[#C4B8D4] hover:text-[#F8F4FC] transition"
                  title={activeRoom ? `Return to ${activeRoom.name}` : 'Discover live rooms'}
                >
                  <Radio className="w-3.5 h-3.5" />
                </Link>

                <Link
                  to="/library"
                  aria-label="Open track library"
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 flex items-center justify-center text-[#C4B8D4] hover:text-[#F8F4FC] transition"
                  title="Browse sample tracks"
                >
                  <ListMusic className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Scrub Bar */}
          <div className="space-y-1.5 pt-1">
            <div className="relative h-4 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#F09ACB] via-[#D85CBA] to-[#B69AFF] transition-[width] duration-150"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={effectiveDuration || 100}
                value={Math.min(currentTime, effectiveDuration || 100)}
                disabled={!canControlPanel}
                onChange={(e) => handlePanelSeek(parseFloat(e.target.value))}
                aria-label="Seek playback position"
                className={`absolute inset-0 w-full h-full opacity-0 ${
                  canControlPanel ? 'cursor-pointer' : 'cursor-not-allowed'
                }`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[#968AA8] tabular-nums">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(effectiveDuration)}</span>
            </div>
          </div>

          {/* Transport Controls with Crisp White Circular Play/Pause Center */}
          <div className="flex items-center justify-center gap-4 py-1">
            <button
              type="button"
              onClick={() => handlePanelSeek(currentTime - 10)}
              disabled={!canControlPanel}
              aria-label="Rewind 10 seconds"
              className={`w-10 h-10 rounded-full bg-white/[0.07] border border-white/12 flex items-center justify-center text-[#C4B8D4] hover:text-[#F8F4FC] hover:bg-white/[0.12] transition ${
                canControlPanel ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
              }`}
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handlePanelTogglePlay}
              aria-label={isPlaying && currentTrack ? 'Pause' : 'Play'}
              className="w-14 h-14 rounded-full bg-[#F8F4FC] hover:bg-white text-[#17112F] flex items-center justify-center shadow-[0_10px_28px_rgba(248,244,252,0.28)] cursor-pointer transition"
            >
              {isPlaying && currentTrack ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </motion.button>

            <button
              type="button"
              onClick={() => handlePanelSeek(currentTime + 10)}
              disabled={!canControlPanel}
              aria-label="Forward 10 seconds"
              className={`w-10 h-10 rounded-full bg-white/[0.07] border border-white/12 flex items-center justify-center text-[#C4B8D4] hover:text-[#F8F4FC] hover:bg-white/[0.12] transition ${
                canControlPanel ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
              }`}
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Room Session Pulse (100% real room/session data) */}
          <div className="rounded-[20px] bg-white/[0.06] border border-white/12 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8F4FC]">
                Room pulse
              </span>
              {activeRoom ? (
                <Link
                  to={`/room/${activeRoom.id}`}
                  className="text-[11px] font-semibold text-[#F09ACB] hover:text-[#F8F4FC] transition"
                >
                  Open room →
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="text-[11px] font-semibold text-[#B69AFF] hover:text-[#F8F4FC] transition cursor-pointer"
                >
                  Start a room +
                </button>
              )}
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#C4B8D4]">Active room</span>
                <span className="font-semibold text-[#F8F4FC] truncate max-w-[170px]">
                  {activeRoom ? activeRoom.name : 'Public Lobby'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#C4B8D4]">Live rooms online</span>
                <span className="font-semibold text-[#F8F4FC] inline-flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-[#B69AFF]" />
                  <span>{rooms.length}</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#C4B8D4]">Audio mode</span>
                <span className="font-semibold text-[#F09ACB]">
                  {displayTrack.provider === 'youtube' ? 'YouTube Stage' : 'Preview Stream'}
                </span>
              </div>
            </div>
          </div>

          {/* Up Next List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F8F4FC]">
                Up next
              </span>
              <span className="text-[11px] text-[#968AA8]">
                {activeRoom && queue.length > 0 ? 'Room Queue' : 'Previews'}
              </span>
            </div>

            <div className="space-y-2">
              {upNextTracks.map((item) => {
                const isActiveItem = currentTrack?.id === item.track.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!item.isRoomQueue) {
                        handlePreviewTrack(item.track);
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-2 rounded-2xl transition text-left ${
                      item.isRoomQueue ? 'cursor-default' : 'cursor-pointer hover:bg-white/[0.08]'
                    } ${isActiveItem ? 'bg-white/[0.1] border border-white/15' : 'border border-transparent'}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/10 shrink-0">
                        <img
                          src={item.artwork}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F8F4FC] truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-[#968AA8] truncate">
                          • {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <span className="text-[11px] font-mono text-[#968AA8] tabular-nums shrink-0">
                      {formatTime(item.durationSeconds)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
