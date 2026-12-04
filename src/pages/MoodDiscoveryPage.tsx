import React, { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Radio } from 'lucide-react';
import type { MoodType, Track } from '../types';
import { ALL_MOODS, MOOD_CONFIGS } from '../features/mood/moodConfigs';
import { SAMPLE_TRACKS } from '../assets/sampleTracks';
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
    <div className="pt-4 sm:pt-6 space-y-8">
      {/* Editorial Header */}
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 text-xs text-[#C4B8D4]">
          <Sparkles className="w-3.5 h-3.5 text-[#F09ACB]" />
          <span>Mood Frequency Engine</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#F8F4FC] tracking-tight">
          How does tonight feel?
        </h1>
        <p className="text-sm text-[#C4B8D4] max-w-2xl leading-relaxed">
          Pick a mood spectrum to filter live public listening rooms tuned to that atmosphere.
        </p>
      </div>

      {/* 5 Gradient Liquid-Glass Mood Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {ALL_MOODS.map((m, idx) => {
          const isSelected = selectedMood === m.id;
          const tileArt = SAMPLE_TRACKS[idx % SAMPLE_TRACKS.length].artwork_url;

          return (
            <motion.button
              key={m.id}
              type="button"
              onClick={() => handleSelectMood(m.id)}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.98 }}
              className={`relative p-4 h-32 rounded-[20px] flex flex-col justify-between text-left transition-all cursor-pointer overflow-hidden bg-gradient-to-br ${m.bgGradient} border ${
                isSelected
                  ? 'border-[#F8F4FC]/80 ring-1 ring-[#F8F4FC]/45 shadow-[0_14px_34px_rgba(240,154,203,0.22)]'
                  : `${m.accentBorder} opacity-88 hover:opacity-100`
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="w-12 h-9 rounded-lg overflow-hidden border border-white/25 relative">
                  <img src={tileArt} alt={m.label} className="w-full h-full object-cover" />
                  <span className="absolute inset-0 bg-black/25 flex items-center justify-center text-sm">
                    {m.emoji}
                  </span>
                </div>
                {isSelected && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F8F4FC] text-[#17112F] text-[10px] font-bold">
                    Selected
                  </span>
                )}
              </div>

              <div>
                <div className="text-base font-bold text-[#F8F4FC] tracking-tight">{m.label}</div>
                <div className="text-[11px] text-[#F8F4FC]/75 truncate">
                  {m.description}
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Selected Mood Showcase Banner */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selectedMood}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.25 }}
          className="liquid-glass-panel rounded-[28px] p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative overflow-hidden"
        >
          <div className="flex items-center gap-4 sm:gap-5 relative z-10">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-white/15 to-white/5 border border-white/20 flex items-center justify-center text-4xl shadow-xl shrink-0">
              {currentMoodConfig.emoji}
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F09ACB]">
                Active Atmosphere
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#F8F4FC] tracking-tight">
                {currentMoodConfig.label} Frequency
              </h2>
              <p className="text-xs sm:text-sm text-[#C4B8D4] max-w-xl leading-relaxed">
                {currentMoodConfig.description}
              </p>
            </div>
          </div>

          <div className="px-4 py-2 rounded-full bg-white/[0.08] border border-white/14 text-xs text-[#F8F4FC] font-semibold shrink-0 flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-[#F09ACB]" />
            <span>
              {activeRooms.length} Live {activeRooms.length === 1 ? 'Room' : 'Rooms'}
            </span>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Filtered Room Grid */}
      <section className="space-y-4">
        <h3 className="text-lg font-bold text-[#F8F4FC]">
          Live {currentMoodConfig.label} Rooms
        </h3>

        {activeRooms.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {activeRooms.map((room) => (
              <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
            ))}
          </div>
        ) : (
          <div className="text-center py-14 px-4 liquid-glass rounded-[24px] space-y-2">
            <span className="text-4xl block mb-2">{currentMoodConfig.emoji}</span>
            <h4 className="text-base font-bold text-[#F8F4FC]">
              No active {currentMoodConfig.label.toLowerCase()} rooms right now
            </h4>
            <p className="text-xs text-[#C4B8D4] max-w-sm mx-auto">
              Switch moods above or create a public {currentMoodConfig.label.toLowerCase()} room from the top bar.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
