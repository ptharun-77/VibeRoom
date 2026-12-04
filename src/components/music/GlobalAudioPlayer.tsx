import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, Volume2, VolumeX, Radio, Disc3 } from 'lucide-react';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { getMemberRoleForUser, useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { canControlPlayback } from '../../utils/roomPermissions';
import { shouldResyncPlayerPosition } from '../../services/playbackService';
import { formatTime } from '../../utils/time';

interface GlobalAudioPlayerProps {
  hideBarOnDesktop?: boolean;
}

export const GlobalAudioPlayer: React.FC<GlobalAudioPlayerProps> = ({
  hideBarOnDesktop = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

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

  // Handle time updates from HTML5 audio element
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

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="fixed bottom-3 left-3 right-3 z-40 max-w-5xl mx-auto pointer-events-none">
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

      <motion.div
        initial={{ y: 80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
        className={`pointer-events-auto liquid-glass-panel rounded-[24px] p-2.5 sm:px-5 sm:py-3 flex flex-col md:flex-row items-center justify-between gap-2.5 sm:gap-4 relative overflow-hidden ${
          hideBarOnDesktop ? 'lg:hidden' : ''
        }`}
      >
        {/* Glowing Top Edge Specular Highlight */}
        <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#F09ACB]/55 to-transparent pointer-events-none" />

        {/* 1. Track Info & Compact Artwork */}
        <div className="flex items-center gap-3 w-full md:w-1/3 min-w-0">
          <div className="relative flex-shrink-0">
            <div className="w-11 h-11 rounded-xl overflow-hidden shadow-lg border border-white/15">
              <img
                src={currentTrack.artwork_url || currentTrack.cover_url}
                alt={currentTrack.title}
                className="w-full h-full object-cover"
              />
            </div>
            {isPlaying && (
              <Disc3 className="w-3.5 h-3.5 absolute -top-1 -right-1 text-[#F09ACB] animate-spin" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h4 className="text-xs sm:text-sm font-semibold truncate text-[#F8F4FC] tracking-tight">
              {currentTrack.title}
            </h4>
            <p className="text-[11px] text-[#C4B8D4] truncate">
              {currentTrack.artist}
              {hasRoomHandler && isLocallyPaused && (
                <span className="ml-2 text-[#F09ACB] font-semibold">• Paused locally</span>
              )}
            </p>
          </div>

          {/* Mobile inline Play/Pause */}
          <button
            type="button"
            onClick={handleTogglePlayClick}
            className="md:hidden w-9 h-9 rounded-full bg-[#F8F4FC] text-[#17112F] flex items-center justify-center shadow-md shrink-0 cursor-pointer"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 ml-0.5 fill-current" />
            )}
          </button>

          <AnimatePresence>
            {activeRoom && (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                className="hidden lg:flex items-center gap-1.5 text-[11px] font-medium bg-white/[0.08] text-[#F8F4FC] border border-white/15 px-2.5 py-1 rounded-full shrink-0"
              >
                <Radio className="w-3 h-3 text-[#F09ACB] animate-pulse" />
                <span className="truncate max-w-[110px]">{activeRoom.name}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* 2. Playback Controls & Pink-Lavender Scrub Track */}
        <div className="flex flex-col items-center gap-1.5 w-full md:w-2/4">
          <div className="hidden md:flex items-center gap-4">
            <motion.button
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.93 }}
              onClick={handleTogglePlayClick}
              className="w-10 h-10 rounded-full bg-[#F8F4FC] hover:bg-white text-[#17112F] flex items-center justify-center shadow-[0_6px_20px_rgba(248,244,252,0.28)] cursor-pointer transition"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 ml-0.5 fill-current" />
              )}
            </motion.button>
          </div>

          <div className="w-full flex items-center gap-2.5 text-[10px] sm:text-[11px] text-[#968AA8] font-mono">
            <span className="w-8 sm:w-9 text-right tabular-nums">{formatTime(currentTime)}</span>
            <div className="relative w-full flex items-center">
              <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden relative">
                <motion.div
                  className="h-full bg-gradient-to-r from-[#F09ACB] via-[#D85CBA] to-[#B69AFF] rounded-full shadow-[0_0_10px_rgba(240,154,203,0.45)]"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                disabled={!canSeekPlayer}
                onChange={handleSeekChange}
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
            <span className="w-8 sm:w-9 tabular-nums">{formatTime(duration)}</span>
          </div>
        </div>

        {/* 3. Tactile Volume Slider */}
        <div className="hidden md:flex items-center justify-end gap-3 w-1/3">
          <button
            onClick={toggleMute}
            className="text-[#C4B8D4] hover:text-[#F8F4FC] transition cursor-pointer"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4 text-[#F09ACB]" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <div className="relative w-24 flex items-center">
            <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#B69AFF] to-[#F09ACB] rounded-full"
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
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
};
