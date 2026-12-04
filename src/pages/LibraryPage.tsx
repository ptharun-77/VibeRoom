import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Play, Pause, Library, Clock, Disc3 } from 'lucide-react';
import { SAMPLE_TRACKS } from '../assets/sampleTracks';
import { usePlayerStore } from '../stores/usePlayerStore';
import { formatTime } from '../utils/time';
import { MOOD_CONFIGS } from '../features/mood/moodConfigs';
import type { Track } from '../types';

export const LibraryPage: React.FC = () => {
  const { currentTrack, isPlaying, togglePlay, setCurrentTrack } = usePlayerStore();
  const [search, setSearch] = useState('');
  const [selectedMood, setSelectedMood] = useState<string>('all');

  const filteredTracks = SAMPLE_TRACKS.filter((track) => {
    const matchesSearch =
      track.title.toLowerCase().includes(search.toLowerCase()) ||
      track.artist.toLowerCase().includes(search.toLowerCase()) ||
      track.genre.toLowerCase().includes(search.toLowerCase());
    const matchesMood = selectedMood === 'all' || track.mood === selectedMood;
    return matchesSearch && matchesMood;
  });

  const handlePlayTrack = (track: Track) => {
    if (currentTrack?.id === track.id) {
      togglePlay();
    } else {
      setCurrentTrack(track);
    }
  };

  return (
    <div className="pt-4 sm:pt-6 space-y-7">
      {/* Editorial Header */}
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-2 text-xs text-[#C4B8D4]">
          <Library className="w-3.5 h-3.5 text-[#F09ACB]" />
          <span>Royalty-Free Preview Catalogue</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-[#F8F4FC] tracking-tight">
          Sound Library
        </h1>
        <p className="text-sm text-[#C4B8D4] max-w-xl">
          Instant preview tracks licensed for local atmosphere and lobby exploration.
        </p>
      </div>

      {/* Glass Search & Mood Filter */}
      <div className="liquid-glass-panel rounded-[22px] p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-4 top-3 text-[#968AA8]" />
          <input
            type="text"
            placeholder="Search tracks by title, artist, or genre..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white/[0.06] border border-[#F8F4FC]/14 focus:border-[#F09ACB]/60 focus:bg-white/[0.09] rounded-full pl-11 pr-4 py-2.5 text-sm text-[#F8F4FC] outline-none transition placeholder-[#968AA8]"
          />
        </div>

        <select
          value={selectedMood}
          onChange={(e) => setSelectedMood(e.target.value)}
          aria-label="Filter library by mood"
          className="w-full sm:w-48 bg-[#17112F]/90 border border-[#F8F4FC]/14 focus:border-[#B69AFF]/60 rounded-full px-4 py-2.5 text-sm text-[#F8F4FC] outline-none cursor-pointer transition"
        >
          <option value="all">All Moods</option>
          <option value="chill">Chill</option>
          <option value="happy">Happy</option>
          <option value="focus">Focus</option>
          <option value="energetic">Energetic</option>
          <option value="relaxed">Relaxed</option>
        </select>
      </div>

      {/* Mobile Card List (zero horizontal overflow at 375px / 390px) */}
      <div className="md:hidden space-y-2.5">
        {filteredTracks.map((track) => {
          const isCurrent = currentTrack?.id === track.id;
          const isTrackPlaying = isCurrent && isPlaying;
          const moodInfo = MOOD_CONFIGS[track.mood] || MOOD_CONFIGS.chill;

          return (
            <button
              key={track.id}
              type="button"
              onClick={() => handlePlayTrack(track)}
              className={`w-full liquid-glass-card rounded-[18px] p-3 flex items-center justify-between gap-3 text-left cursor-pointer ${
                isCurrent ? 'border-[#F09ACB]/50 bg-white/[0.09]' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-white/15 shrink-0">
                  <img
                    src={track.artwork_url || track.cover_url}
                    alt={track.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                    {isTrackPlaying ? (
                      <Pause className="w-4 h-4 text-[#F8F4FC] fill-current" />
                    ) : (
                      <Play className="w-4 h-4 text-[#F8F4FC] fill-current ml-0.5" />
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F8F4FC] truncate">{track.title}</p>
                  <p className="text-xs text-[#C4B8D4] truncate">
                    {track.artist} · {moodInfo.emoji} {moodInfo.label}
                  </p>
                </div>
              </div>

              <span className="text-xs font-mono text-[#968AA8] shrink-0">
                {formatTime(track.duration_seconds || track.duration || 0)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Desktop / Tablet Liquid Glass Track Table */}
      <div className="hidden md:block liquid-glass-panel rounded-[26px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#968AA8] bg-white/[0.03]">
                <th className="py-4 px-5 w-14 text-center">#</th>
                <th className="py-4 px-4">Track</th>
                <th className="py-4 px-4">Mood</th>
                <th className="py-4 px-4">Genre</th>
                <th className="py-4 px-5 text-right">
                  <Clock className="w-3.5 h-3.5 inline-block" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {filteredTracks.map((track, index) => {
                const isCurrent = currentTrack?.id === track.id;
                const isTrackPlaying = isCurrent && isPlaying;
                const moodInfo = MOOD_CONFIGS[track.mood] || MOOD_CONFIGS.chill;

                return (
                  <motion.tr
                    key={track.id}
                    whileHover={{ backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
                    onClick={() => handlePlayTrack(track)}
                    className={`group cursor-pointer transition-colors ${
                      isCurrent ? 'bg-white/[0.08]' : ''
                    }`}
                  >
                    <td className="py-3.5 px-5 text-center">
                      {isTrackPlaying ? (
                        <div className="w-7 h-7 rounded-full bg-[#F8F4FC] text-[#17112F] flex items-center justify-center mx-auto shadow-sm">
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        </div>
                      ) : isCurrent ? (
                        <div className="w-7 h-7 rounded-full bg-[#F09ACB]/25 text-[#F09ACB] flex items-center justify-center mx-auto">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      ) : (
                        <span className="text-xs font-mono text-[#968AA8] group-hover:hidden">
                          {index + 1}
                        </span>
                      )}
                      {!isCurrent && (
                        <Play className="w-3.5 h-3.5 text-[#F8F4FC] hidden group-hover:inline-block mx-auto fill-current" />
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3.5">
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden border border-white/15 shrink-0">
                          <img
                            src={track.artwork_url || track.cover_url}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                          {isTrackPlaying && (
                            <Disc3 className="w-3.5 h-3.5 text-[#F09ACB] absolute bottom-0.5 right-0.5 animate-spin drop-shadow" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`font-semibold truncate transition-colors ${
                              isCurrent
                                ? 'text-[#F09ACB]'
                                : 'text-[#F8F4FC] group-hover:text-[#F09ACB]'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-[#C4B8D4] truncate">{track.artist}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-white/[0.07] border border-white/12 text-[#F8F4FC]">
                        <span>{moodInfo.emoji}</span>
                        <span>{moodInfo.label}</span>
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-xs text-[#C4B8D4]">{track.genre}</td>

                    <td className="py-3.5 px-5 text-right text-xs font-mono text-[#968AA8] tabular-nums">
                      {formatTime(track.duration_seconds || track.duration || 0)}
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredTracks.length === 0 && (
          <div className="p-12 text-center text-sm text-[#C4B8D4]">
            No library tracks match your search criteria.
          </div>
        )}
      </div>

      {filteredTracks.length === 0 && (
        <div className="md:hidden liquid-glass rounded-[22px] p-10 text-center text-sm text-[#C4B8D4]">
          No library tracks match your search criteria.
        </div>
      )}
    </div>
  );
};
