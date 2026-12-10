import React from 'react';
import { Link } from 'react-router-dom';
import { Users, Play, Disc3, Lock } from 'lucide-react';
import type { Room, Track } from '../../types';
import { MOOD_CONFIGS } from '../../features/mood/moodConfigs';
import { SAMPLE_TRACKS } from '../../assets/sampleTracks';
import { useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';

interface RoomCardProps {
  room: Room;
  onPreviewTrack?: (track: Track) => void;
}

export const RoomCard: React.FC<RoomCardProps> = ({ room, onPreviewTrack }) => {
  const joinRoom = useRoomStore((state) => state.joinRoom);
  const currentUser = useAuthStore((state) => state.user);
  const moodConfig = MOOD_CONFIGS[room.mood] || MOOD_CONFIGS.chill;

  const fallbackIndex =
    Math.abs(room.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)) %
    SAMPLE_TRACKS.length;
  const coverImage =
    room.current_track?.artwork_url ||
    room.current_track?.cover_url ||
    SAMPLE_TRACKS[fallbackIndex].artwork_url;

  const listenerCount = room.member_count ?? 1;
  const hostDisplay = room.host?.display_name
    ? room.host.display_name
    : room.host?.username
    ? `@${room.host.username}`
    : moodConfig.label;

  const handleEnterClick = () => {
    if (currentUser && !room.is_private) {
      void joinRoom(room.id, currentUser);
    }
  };

  return (
    <div className="vr-surface-interactive rounded-xl sm:rounded-2xl overflow-hidden group">
      {/* MOBILE LAYOUT (< 640px): Compact horizontal Spotify-like row (zero oversized cards) */}
      <div className="sm:hidden flex items-center gap-3 p-2.5">
        <Link
          to={`/room/${room.id}`}
          onClick={handleEnterClick}
          className="relative w-16 h-16 rounded-lg overflow-hidden bg-[#181820] shrink-0"
        >
          <img
            src={coverImage}
            alt={room.name}
            loading="lazy"
            className="w-full h-full object-cover"
          />
          {room.is_private && (
            <span className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/75 flex items-center justify-center">
              <Lock className="w-2.5 h-2.5 text-[#C4B5FD]" />
            </span>
          )}
        </Link>

        <Link
          to={`/room/${room.id}`}
          onClick={handleEnterClick}
          className="min-w-0 flex-1 space-y-1"
        >
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-bold text-[#F5F5F7] truncate">{room.name}</h3>
          </div>
          <p className="text-xs text-[#B4B4C4] truncate">
            {moodConfig.emoji} {moodConfig.label} · {room.genre}
          </p>
          <p className="text-[11px] text-[#7C7C8E] flex items-center gap-2 truncate">
            <span className="truncate">{hostDisplay}</span>
            <span>•</span>
            <span className="inline-flex items-center gap-1 shrink-0">
              <Users className="w-3 h-3" />
              <span>{listenerCount}</span>
            </span>
          </p>
        </Link>

        <Link
          to={`/room/${room.id}`}
          onClick={handleEnterClick}
          aria-label={`Enter ${room.name}`}
          className="w-10 h-10 rounded-full bg-[#1DB954] active:bg-[#17a349] text-[#07150C] flex items-center justify-center shrink-0 shadow"
        >
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </Link>
      </div>

      {/* TABLET & DESKTOP LAYOUT (>= 640px): Artwork-forward grid card */}
      <div className="hidden sm:flex sm:flex-col sm:justify-between h-full p-3.5 gap-3">
        <div className="space-y-3">
          <div className="relative aspect-square rounded-xl overflow-hidden bg-[#181820] border border-white/[0.06]">
            <Link
              to={`/room/${room.id}`}
              onClick={handleEnterClick}
              className="block w-full h-full"
            >
              <img
                src={coverImage}
                alt={room.name}
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
            </Link>

            {/* Top Badges */}
            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-black/70 text-[#F5F5F7] border border-white/10">
                <span>{moodConfig.emoji}</span>
                <span>{moodConfig.label}</span>
              </span>

              <div className="flex items-center gap-1.5">
                {room.is_private && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-950/90 text-[#C4B5FD] border border-violet-400/40">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Private</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-black/70 text-[#B4B4C4] border border-white/10">
                  <Users className="w-3 h-3 text-[#1DB954]" />
                  <span>{listenerCount}</span>
                </span>
              </div>
            </div>

            {/* Bottom-Left Preview Track Button (when present) */}
            {onPreviewTrack && room.current_track && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onPreviewTrack(room.current_track!);
                }}
                className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/75 hover:bg-black/90 border border-white/15 text-[11px] text-[#F5F5F7] transition cursor-pointer max-w-[65%]"
                title="Preview current track"
              >
                <Disc3 className="w-3 h-3 text-[#1DB954] shrink-0" />
                <span className="truncate">{room.current_track.title}</span>
              </button>
            )}

            {/* Bottom-Right Spotify-style Emerald Play / Join CTA */}
            <Link
              to={`/room/${room.id}`}
              onClick={handleEnterClick}
              aria-label={`Enter ${room.name}`}
              className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-[#07150C] flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </Link>
          </div>

          <Link
            to={`/room/${room.id}`}
            onClick={handleEnterClick}
            className="block space-y-1 px-0.5"
          >
            <div className="flex items-center gap-1.5">
              {room.is_private && <Lock className="w-3.5 h-3.5 text-[#C4B5FD] shrink-0" />}
              <h3 className="text-sm font-bold text-[#F5F5F7] group-hover:text-[#1DB954] transition-colors truncate">
                {room.name}
              </h3>
            </div>
            <p className="text-xs text-[#B4B4C4] truncate">
              {hostDisplay} · {room.genre}
            </p>
          </Link>
        </div>
      </div>
    </div>
  );
};
