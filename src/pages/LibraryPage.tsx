import React, { useState } from 'react';
import { Search, Play, Pause, Clock, Disc3 } from 'lucide-react';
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
    <div className="space-y-5 sm:space-y-7">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
          Sound Library
        </h1>
        <p className="text-xs sm:text-sm text-[#B4B4C4] max-w-xl">
          Royalty-free preview tracks available for lobby playback and room presets.
        </p>
      </div>

      {/* Search & Filter Bar */}
      <div className="vr-surface rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C7C8E]" />
          <input
            type="search"
            placeholder="Search tracks, artists, or genres..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[42px] bg-[#0A0A0D]/70 border border-white/[0.1] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E]"
          />
        </div>

        <select
          value={selectedMood}
          onChange={(e) => setSelectedMood(e.target.value)}
          aria-label="Filter library by mood"
          className="w-full sm:w-44 min-h-[42px] bg-[#0A0A0D] border border-white/[0.1] focus:border-[#1DB954] rounded-xl px-3.5 py-2 text-sm text-[#F5F5F7] outline-none cursor-pointer"
        >
          <option value="all">All Moods</option>
          <option value="chill">Chill</option>
          <option value="happy">Happy</option>
          <option value="focus">Focus</option>
          <option value="energetic">Energetic</option>
          <option value="relaxed">Relaxed</option>
        </select>
      </div>

      {/* Mobile Compact Track Cards (< md) */}
      <div className="md:hidden space-y-2">
        {filteredTracks.map((track) => {
          const isCurrent = currentTrack?.id === track.id;
          const isTrackPlaying = isCurrent && isPlaying;
          const moodInfo = MOOD_CONFIGS[track.mood] || MOOD_CONFIGS.chill;

          return (
            <button
              key={track.id}
              type="button"
              onClick={() => handlePlayTrack(track)}
              className={`w-full vr-surface-interactive rounded-xl p-2.5 flex items-center justify-between gap-3 text-left cursor-pointer ${
                isCurrent ? 'border-[#1DB954]/50 bg-[#181822]' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0">
                  <img
                    src={track.artwork_url || track.cover_url}
                    alt={track.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-sm font-semibold truncate ${
                      isCurrent ? 'text-[#1DB954]' : 'text-[#F5F5F7]'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="text-xs text-[#B4B4C4] truncate">
                    {track.artist} · {moodInfo.label}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono text-[#7C7C8E] tabular-nums">
                  {formatTime(track.duration_seconds || track.duration || 0)}
                </span>
                <span className="w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-[#F5F5F7]">
                  {isTrackPlaying ? (
                    <Pause className="w-4 h-4 fill-current text-[#1DB954]" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop / Tablet Track Table (md+) */}
      <div className="hidden md:block vr-surface rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-[#7C7C8E] bg-white/[0.02]">
                <th className="py-3.5 px-5 w-14 text-center">#</th>
                <th className="py-3.5 px-4">Track</th>
                <th className="py-3.5 px-4">Mood</th>
                <th className="py-3.5 px-4">Genre</th>
                <th className="py-3.5 px-5 text-right">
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
                  <tr
                    key={track.id}
                    onClick={() => handlePlayTrack(track)}
                    className={`group cursor-pointer transition-colors hover:bg-white/[0.05] ${
                      isCurrent ? 'bg-white/[0.07]' : ''
                    }`}
                  >
                    <td className="py-3 px-5 text-center">
                      {isTrackPlaying ? (
                        <div className="w-7 h-7 rounded-full bg-[#1DB954] text-[#07150C] flex items-center justify-center mx-auto">
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        </div>
                      ) : isCurrent ? (
                        <div className="w-7 h-7 rounded-full bg-[#1DB954]/20 text-[#1DB954] flex items-center justify-center mx-auto">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      ) : (
                        <>
                          <span className="text-xs font-mono text-[#7C7C8E] group-hover:hidden">
                            {index + 1}
                          </span>
                          <Play className="w-3.5 h-3.5 text-[#F5F5F7] hidden group-hover:inline-block mx-auto fill-current" />
                        </>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0">
                          <img
                            src={track.artwork_url || track.cover_url}
                            alt={track.title}
                            className="w-full h-full object-cover"
                          />
                          {isTrackPlaying && (
                            <Disc3 className="w-3.5 h-3.5 text-[#1DB954] absolute bottom-0.5 right-0.5 animate-spin" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`font-semibold truncate ${
                              isCurrent ? 'text-[#1DB954]' : 'text-[#F5F5F7]'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-[#B4B4C4] truncate">{track.artist}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-[#F5F5F7]">
                        <span>{moodInfo.emoji}</span>
                        <span>{moodInfo.label}</span>
                      </span>
                    </td>

                    <td className="py-3 px-4 text-xs text-[#B4B4C4]">{track.genre}</td>

                    <td className="py-3 px-5 text-right text-xs font-mono text-[#7C7C8E] tabular-nums">
                      {formatTime(track.duration_seconds || track.duration || 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredTracks.length === 0 && (
          <div className="p-10 text-center text-sm text-[#B4B4C4]">
            No library tracks match your search.
          </div>
        )}
      </div>

      {filteredTracks.length === 0 && (
        <div className="md:hidden vr-surface rounded-xl p-8 text-center text-sm text-[#B4B4C4]">
          No library tracks match your search.
        </div>
      )}
    </div>
  );
};
