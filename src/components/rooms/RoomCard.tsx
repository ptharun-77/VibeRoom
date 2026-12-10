import React from 'react';
import { Link } from 'react-router-dom';
import { Users, Play, Disc3, Lock } from 'lucide-react';
import type { Room } from '../../types';
import { MOOD_CONFIGS } from '../../features/mood/moodConfigs';
import { SAMPLE_TRACKS } from '../../assets/sampleTracks';
import { GlassCard } from '../ui/GlassCard';
import { useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';

interface RoomCardProps {
  room: Room;
  onPreviewTrack?: (track: any) => void;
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

  return (
    <GlassCard
      enableTilt={true}
      maxTilt={7}
      glowColor={`${moodConfig.color}40`}
      className="h-full flex flex-col justify-between group p-3.5"
    >
      <div className="space-y-3">
        {/* Square / Artwork-Forward Visual matching the liquid-glass cards */}
        <div className="relative aspect-[4/3] sm:aspect-square rounded-[16px] overflow-hidden bg-[#17112F] border border-white/10 shadow-lg">
          <img
            src={coverImage}
            alt={room.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#100F22]/90 via-[#17112F]/20 to-transparent" />

          {/* Top Left Mood Pill */}
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#17112F]/75 backdrop-blur-md text-[#F8F4FC] border border-white/15">
              <span>{moodConfig.emoji}</span>
              <span>{moodConfig.label}</span>
            </span>

            <div className="flex items-center gap-1.5">
              {room.is_private && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F09ACB]/20 backdrop-blur-md text-[#F8F4FC] border border-[#F09ACB]/45">
                  <Lock className="w-2.5 h-2.5 text-[#F09ACB]" />
                  <span>Private</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#17112F]/75 backdrop-blur-md text-[#C4B8D4] border border-white/10">
                <Users className="w-3 h-3 text-[#B69AFF]" />
                <span>{listenerCount}</span>
              </span>
            </div>
          </div>

          {/* Bottom-Right Crisp White Circular Play / Join Button */}
          <Link
            to={`/room/${room.id}`}
            onClick={() => {
              if (currentUser) {
                void joinRoom(room.id, currentUser);
              }
            }}
            aria-label={`Enter ${room.name}`}
            className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-[#F8F4FC] hover:bg-white text-[#17112F] flex items-center justify-center shadow-[0_6px_20px_rgba(10,6,22,0.55)] transition-transform duration-200 group-hover:scale-105"
          >
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </Link>

          {/* Optional Preview Trigger on Bottom-Left if current_track present */}
          {onPreviewTrack && room.current_track && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onPreviewTrack(room.current_track);
              }}
              className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#17112F]/80 backdrop-blur-md border border-white/15 text-[11px] text-[#F8F4FC] hover:border-[#F09ACB]/60 transition cursor-pointer"
              title="Preview current track"
            >
              <Disc3 className="w-3 h-3 text-[#F09ACB] animate-spin" />
              <span className="truncate max-w-[115px]">{room.current_track.title}</span>
            </button>
          )}
        </div>

        {/* Clean Title & Concise Subtitle Below Artwork */}
        <Link
          to={`/room/${room.id}`}
          onClick={() => {
            if (currentUser) {
              void joinRoom(room.id, currentUser);
            }
          }}
          className="block space-y-1 px-0.5"
        >
          <div className="flex items-center gap-1.5">
            {room.is_private && <Lock className="w-3 h-3 text-[#F09ACB] shrink-0" />}
            <h3 className="text-sm sm:text-base font-bold text-[#F8F4FC] group-hover:text-[#F09ACB] transition-colors truncate">
              {room.name}
            </h3>
          </div>
          <p className="text-xs text-[#C4B8D4] truncate flex items-center gap-1.5">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: moodConfig.color }}
            />
            <span className="truncate">
              {room.host?.display_name
                ? `Hosted by ${room.host.display_name}`
                : room.host?.username
                ? `Hosted by @${room.host.username}`
                : moodConfig.label}
              {room.genre ? ` · ${room.genre}` : ''}
            </span>
          </p>
        </Link>
      </div>
    </GlassCard>
  );
};
