import React, { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Radio, Sparkles } from 'lucide-react';
import type { MoodType, Track } from '../types';
import { ALL_MOODS, MOOD_CONFIGS } from '../features/mood/moodConfigs';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useRoomStore } from '../stores/useRoomStore';
import { RoomCard } from '../components/rooms/RoomCard';

export const MoodDiscoveryPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMood = searchParams.get('mood') as MoodType;
  const selectedMood: MoodType = urlMood && MOOD_CONFIGS[urlMood] ? urlMood : 'chill';

  const { setCurrentTrack, play } = usePlayerStore();
  const { rooms, loadRooms } = useRoomStore();

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const handleSelectMood = (mood: MoodType) => {
    setSearchParams({ mood });
  };

  const handlePreviewTrack = (track: Track) => {
    setCurrentTrack(track);
    play();
  };

  const currentMoodConfig = MOOD_CONFIGS[selectedMood];
  const activeRooms = useMemo(
    () => rooms.filter((room) => !room.is_private && room.mood === selectedMood),
    [rooms, selectedMood]
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1DB954]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Mood Stations</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
          Filter by Atmosphere
        </h1>
        <p className="text-xs sm:text-sm text-[#B4B4C4] max-w-xl">
          Pick a mood to explore public rooms tuned to that frequency.
        </p>
      </div>

      {/* Responsive Mood Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
        {ALL_MOODS.map((m) => {
          const isSelected = selectedMood === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectMood(m.id)}
              className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl text-left transition cursor-pointer bg-gradient-to-br ${m.bgGradient} border ${
                isSelected
                  ? 'border-[#1DB954] ring-1 ring-[#1DB954]/50'
                  : `${m.accentBorder} opacity-85 hover:opacity-100`
              } flex flex-col justify-between min-h-[96px]`}
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl">{m.emoji}</span>
                {isSelected && (
                  <span className="px-2 py-0.5 rounded-full bg-[#1DB954] text-[#07150C] text-[10px] font-bold">
                    Active
                  </span>
                )}
              </div>
              <div className="pt-2">
                <p className="text-sm font-bold text-[#F5F5F7]">{m.label}</p>
                <p className="text-[11px] text-[#B4B4C4] line-clamp-1">{m.description}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Mood Banner */}
      <div className="vr-surface rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-2xl sm:text-3xl shrink-0">
            {currentMoodConfig.emoji}
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2 className="font-display text-lg sm:text-2xl font-bold text-[#F5F5F7]">
              {currentMoodConfig.label} Rooms
            </h2>
            <p className="text-xs text-[#B4B4C4]">{currentMoodConfig.description}</p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-xs font-semibold text-[#F5F5F7] self-start sm:self-center shrink-0">
          <Radio className="w-3.5 h-3.5 text-[#1DB954]" />
          <span>
            {activeRooms.length} Live {activeRooms.length === 1 ? 'Room' : 'Rooms'}
          </span>
        </span>
      </div>

      {/* Filtered Room Grid */}
      {activeRooms.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {activeRooms.map((room) => (
            <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
          ))}
        </div>
      ) : (
        <div className="vr-surface rounded-2xl py-12 px-4 text-center space-y-2">
          <span className="text-3xl block">{currentMoodConfig.emoji}</span>
          <h3 className="text-sm sm:text-base font-bold text-[#F5F5F7]">
            No active {currentMoodConfig.label.toLowerCase()} rooms right now
          </h3>
          <p className="text-xs text-[#B4B4C4] max-w-sm mx-auto">
            Try another mood above or create a public {currentMoodConfig.label.toLowerCase()} room.
          </p>
        </div>
      )}
    </div>
  );
};
