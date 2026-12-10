import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Radio,
  ChevronUp,
  ChevronDown,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { getMemberRoleForUser, useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { canControlPlayback } from '../../utils/roomPermissions';
import { shouldResyncPlayerPosition } from '../../services/playbackService';
import { formatTime } from '../../utils/time';

export const GlobalAudioPlayer: React.FC = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);

  const {
    currentTrack,
    isPlaying,
    isLocallyPaused,
    currentTime,
    duration,
    volume,
    isMuted,
    syncNonce,
    roomControls,
    togglePlay,
    updateProgress,
    seek,
    setVolume,
    toggleMute,
    setAutoplayBlocked,
  } = usePlayerStore();

  const activeRoom = useRoomStore((state) => state.activeRoom);
  const members = useRoomStore((state) => state.members);
  const user = useAuthStore((state) => state.user);
  const currentUserRole = getMemberRoleForUser(members, user?.id);
  const isYouTubeTrack = currentTrack?.provider === 'youtube';
  const hasRoomHandler = Boolean(
    roomControls && activeRoom && roomControls.roomId === activeRoom.id
  );
  const canSeekPlayer = !hasRoomHandler || canControlPlayback(currentUserRole);

  // Sync HTML5 audio element ONLY for non-YouTube tracks with a real audio_url
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (!currentTrack || currentTrack.provider === 'youtube' || !currentTrack.audio_url) {
      audioEl.pause();
      return;
    }

    if (isPlaying) {
      audioEl.play().catch((err) => {
        console.warn('Playback prevented by browser autoplay policy:', err);
        setAutoplayBlocked(true);
      });
    } else {
      audioEl.pause();
    }
  }, [isPlaying, currentTrack, setAutoplayBlocked]);

  // Apply authoritative server seeks to HTML5 audio element
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !currentTrack || currentTrack.provider === 'youtube' || !currentTrack.audio_url) {
      return;
    }
    if (shouldResyncPlayerPosition(audioEl.currentTime, currentTime, 1.75)) {
      audioEl.currentTime = Math.max(0, currentTime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncNonce, currentTrack?.id]);

  // Sync volume
  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  const handleTimeUpdate = () => {
    if (!audioRef.current || isYouTubeTrack) return;
    updateProgress(
      audioRef.current.currentTime,
      audioRef.current.duration || currentTrack?.duration_seconds || currentTrack?.duration || 0
    );
  };

  const handleTogglePlayClick = () => {
    if (hasRoomHandler && roomControls) {
      roomControls.onTogglePlay();
      return;
    }
    togglePlay();
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    if (hasRoomHandler && roomControls) {
      roomControls.onSeek(newTime);
      return;
    }
    seek(newTime);
    if (audioRef.current && !isYouTubeTrack) {
      audioRef.current.currentTime = newTime;
    }
  };

  if (!currentTrack) return null;

  const effectiveDuration = duration || currentTrack.duration_seconds || currentTrack.duration || 0;
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <>
      <audio
        ref={audioRef}
        src={!isYouTubeTrack && currentTrack.audio_url ? currentTrack.audio_url : undefined}
        onTimeUpdate={handleTimeUpdate}
        onEnded={() => {
          if (hasRoomHandler && roomControls?.onTrackEnded && !isYouTubeTrack) {
            roomControls.onTrackEnded(currentTrack.id);
          }
        }}
      />

      {/* MOBILE COMPACT MINI-PLAYER (Positioned cleanly above fixed bottom nav) */}
      <div className="md:hidden fixed bottom-[calc(4.15rem+env(safe-area-inset-bottom))] left-2 right-2 z-30">
        <div className="rounded-xl bg-[#181822]/95 backdrop-blur-xl border border-white/[0.1] shadow-[0_12px_32px_rgba(0,0,0,0.6)] overflow-hidden">
          {/* Thin top progress indicator */}
          <div className="h-[2px] w-full bg-white/10">
            <div
              className="h-full bg-[#1DB954] transition-[width] duration-150"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="px-2.5 py-2 flex items-center justify-between gap-2.5">
            {/* Expandable Track Metadata Button */}
            <button
              type="button"
              onClick={() => setIsMobileExpanded(true)}
              aria-label="Expand now playing controls"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <img
                src={currentTrack.artwork_url || currentTrack.cover_url}
                alt={currentTrack.title}
                className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#F5F5F7] truncate leading-tight">
                  {currentTrack.title}
                </p>
                <p className="text-[11px] text-[#B4B4C4] truncate mt-0.5 flex items-center gap-1">
                  <span className="truncate">{currentTrack.artist}</span>
                  {hasRoomHandler && isLocallyPaused && (
                    <span className="text-amber-300 font-semibold shrink-0">• Paused</span>
                  )}
                </p>
              </div>
              <ChevronUp className="w-4 h-4 text-[#7C7C8E] shrink-0" />
            </button>

            {/* Touch-friendly Play/Pause */}
            <button
              type="button"
              onClick={handleTogglePlayClick}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-10 h-10 rounded-full bg-[#F5F5F7] active:bg-white/90 text-[#0A0A0D] flex items-center justify-center shrink-0 cursor-pointer transition active:scale-95"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE EXPANDED FULL PLAYER SHEET */}
      <AnimatePresence>
        {isMobileExpanded && (
          <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileExpanded(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-md"
            />

            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              role="dialog"
              aria-modal="true"
              aria-label="Expanded player"
              className="relative z-10 rounded-t-3xl bg-[#121218] border-t border-white/12 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsMobileExpanded(false)}
                  aria-label="Minimize player"
                  className="w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center text-[#B4B4C4] cursor-pointer"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B4B4C4]">
                  {activeRoom ? activeRoom.name : 'Now Playing'}
                </span>
                {activeRoom ? (
                  <Link
                    to={`/room/${activeRoom.id}`}
                    onClick={() => setIsMobileExpanded(false)}
                    aria-label="Open active room"
                    className="w-9 h-9 rounded-full bg-white/[0.07] flex items-center justify-center text-[#1DB954]"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                ) : (
                  <div className="w-9" />
                )}
              </div>

              <div className="w-56 h-56 mx-auto rounded-2xl overflow-hidden border border-white/12 shadow-2xl">
                <img
                  src={currentTrack.artwork_url || currentTrack.cover_url}
                  alt={currentTrack.title}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="text-center space-y-1">
                <h3 className="font-display text-lg font-bold text-[#F5F5F7] line-clamp-2">
                  {currentTrack.title}
                </h3>
                <p className="text-xs text-[#B4B4C4]">{currentTrack.artist}</p>
                {hasRoomHandler && !canSeekPlayer && (
                  <p className="text-[11px] text-[#7C7C8E] inline-flex items-center gap-1 pt-1">
                    <Lock className="w-3 h-3 text-amber-300" />
                    <span>Playback synced by Host/DJ</span>
                  </p>
                )}
              </div>

              {/* Scrub Bar */}
              <div className="space-y-1.5">
                <div className="relative h-6 flex items-center">
                  <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#1DB954] rounded-full"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration || 100}
                    value={Math.min(currentTime, effectiveDuration || 100)}
                    disabled={!canSeekPlayer}
                    onChange={handleSeekChange}
                    aria-label="Seek playback position"
                    className={`absolute inset-0 w-full h-full opacity-0 ${
                      canSeekPlayer ? 'cursor-pointer' : 'cursor-not-allowed'
                    }`}
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-[#7C7C8E] tabular-nums">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(effectiveDuration)}</span>
                </div>
              </div>

              {/* Play/Pause & Volume Row */}
              <div className="flex items-center justify-between gap-4 pt-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="w-11 h-11 rounded-full bg-white/[0.07] flex items-center justify-center text-[#B4B4C4] cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-5 h-5 text-rose-400" />
                  ) : (
                    <Volume2 className="w-5 h-5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlayClick}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-14 h-14 rounded-full bg-[#1DB954] text-[#07150C] flex items-center justify-center shadow-lg cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>

                <div className="w-24 relative flex items-center h-11">
                  <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#8B5CF6] rounded-full"
                      style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(parseFloat(e.target.value))}
                    aria-label="Volume"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DESKTOP & TABLET PERSISTENT BOTTOM BAR (md+) */}
      <div className="hidden md:block fixed bottom-3 left-4 right-4 z-40 max-w-7xl mx-auto pointer-events-none">
        <div className="pointer-events-auto rounded-2xl bg-[#121218]/95 backdrop-blur-xl border border-white/[0.1] px-5 py-3 shadow-[0_18px_45px_rgba(0,0,0,0.65)] grid grid-cols-12 items-center gap-4">
          {/* Left: Artwork & Track Info */}
          <div className="col-span-4 flex items-center gap-3 min-w-0">
            <img
              src={currentTrack.artwork_url || currentTrack.cover_url}
              alt={currentTrack.title}
              className="w-12 h-12 rounded-xl object-cover border border-white/10 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold truncate text-[#F5F5F7]">
                {currentTrack.title}
              </h4>
              <p className="text-xs text-[#B4B4C4] truncate">
                {currentTrack.artist}
                {hasRoomHandler && isLocallyPaused && (
                  <span className="ml-2 text-amber-300 font-semibold">• Paused locally</span>
                )}
              </p>
            </div>
            {activeRoom && (
              <Link
                to={`/room/${activeRoom.id}`}
                className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.1] text-[#F5F5F7] border border-white/10 px-2.5 py-1 rounded-full shrink-0 transition"
              >
                <Radio className="w-3 h-3 text-[#1DB954]" />
                <span className="truncate max-w-[110px]">{activeRoom.name}</span>
              </Link>
            )}
          </div>

          {/* Center: Play/Pause & Scrub Bar */}
          <div className="col-span-5 flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlayClick}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-9 h-9 rounded-full bg-[#F5F5F7] hover:bg-white text-[#0A0A0D] flex items-center justify-center shadow transition hover:scale-105 active:scale-95 cursor-pointer"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 ml-0.5 fill-current" />
              )}
            </button>

            <div className="w-full flex items-center gap-2.5 text-[11px] text-[#7C7C8E] font-mono tabular-nums">
              <span className="w-9 text-right">{formatTime(currentTime)}</span>
              <div className="relative w-full h-4 flex items-center">
                <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1DB954] rounded-full"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration || 100}
                  value={Math.min(currentTime, effectiveDuration || 100)}
                  disabled={!canSeekPlayer}
                  onChange={handleSeekChange}
                  aria-label="Scrub track"
                  className={`absolute inset-0 w-full h-full opacity-0 ${
                    canSeekPlayer ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                  title={
                    canSeekPlayer
                      ? 'Scrub audio'
                      : 'Seeking is restricted to Room Host and DJs'
                  }
                />
              </div>
              <span className="w-9">{formatTime(effectiveDuration)}</span>
            </div>
          </div>

          {/* Right: Volume Controls */}
          <div className="col-span-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="text-[#B4B4C4] hover:text-[#F5F5F7] transition cursor-pointer p-1.5"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <div className="relative w-24 h-5 flex items-center">
              <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#8B5CF6] rounded-full"
                  style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                aria-label="Volume"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
