import React, { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Search, Radio, Filter, PlusCircle, Sparkles, RefreshCw, Lock } from 'lucide-react';
import type { MoodType, Track } from '../types';
import { ALL_MOODS, MOOD_CONFIGS } from '../features/mood/moodConfigs';
import { ROOM_GENRES } from '../services/roomService';
import { useAuthStore } from '../stores/useAuthStore';
import { useRoomStore } from '../stores/useRoomStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { RoomCard } from '../components/rooms/RoomCard';
import { LiquidButton } from '../components/ui/LiquidButton';

interface OutletContextType {
  openCreateModal?: () => void;
}

export const DiscoverPage: React.FC = () => {
  const outletContext = useOutletContext<OutletContextType | null>();
  const [searchParams, setSearchParams] = useSearchParams();

  const user = useAuthStore((state) => state.user);
  const { rooms, isLoadingRooms, roomsError, loadRooms } = useRoomStore();
  const { setCurrentTrack, play } = usePlayerStore();

  const initialMoodParam = searchParams.get('mood') as MoodType | null;
  const initialMood: MoodType | 'all' =
    initialMoodParam && MOOD_CONFIGS[initialMoodParam] ? initialMoodParam : 'all';
  const initialQuery = searchParams.get('q') || '';

  const [search, setSearch] = useState(initialQuery);
  const [selectedMood, setSelectedMood] = useState<MoodType | 'all'>(initialMood);
  const [selectedGenre, setSelectedGenre] = useState<string>('all');

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const handleMoodChange = (mood: MoodType | 'all') => {
    setSelectedMood(mood);
    if (mood === 'all') {
      searchParams.delete('mood');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ mood }, { replace: true });
    }
  };

  const handlePreviewTrack = (track: Track) => {
    setCurrentTrack(track);
    play();
  };

  const filteredRooms = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rooms.filter((r) => {
      if (r.is_private) return false;
      const matchesMood = selectedMood === 'all' || r.mood === selectedMood;
      const matchesGenre = selectedGenre === 'all' || r.genre === selectedGenre;
      const hostName = r.host?.display_name.toLowerCase() || '';
      const hostUsername = r.host?.username.toLowerCase() || '';
      const matchesSearch =
        !query ||
        r.name.toLowerCase().includes(query) ||
        r.description.toLowerCase().includes(query) ||
        r.genre.toLowerCase().includes(query) ||
        r.mood.toLowerCase().includes(query) ||
        hostName.includes(query) ||
        hostUsername.includes(query);

      return matchesMood && matchesGenre && matchesSearch;
    });
  }, [rooms, search, selectedMood, selectedGenre]);

  const handleResetFilters = () => {
    setSearch('');
    setSelectedGenre('all');
    handleMoodChange('all');
  };

  return (
    <div className="pt-4 sm:pt-6 space-y-7">
      {/* Page Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs text-[#C4B8D4]">
            <Sparkles className="w-3.5 h-3.5 text-[#F09ACB]" />
            <span>Public Room Directory</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#F8F4FC] tracking-tight flex items-center gap-3">
            <span>Discover Listening Rooms</span>
          </h1>
          <p className="text-sm text-[#C4B8D4]">
            Explore live public rooms by mood, genre, or host — or launch your own shared session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <Link to="/join">
            <LiquidButton variant="glass" size="md" className="whitespace-nowrap">
              <Lock className="w-4 h-4 text-[#F09ACB]" />
              <span>Join via Invite</span>
            </LiquidButton>
          </Link>

          {outletContext?.openCreateModal && (
            <LiquidButton
              variant="primary"
              size="md"
              onClick={outletContext.openCreateModal}
              className="whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{user ? 'Create Room' : 'Sign In to Create Room'}</span>
            </LiquidButton>
          )}
        </div>
      </div>

      {roomsError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200 bg-rose-950/50 border border-rose-400/35 p-4 rounded-2xl shadow-lg"
        >
          <span>{roomsError}</span>
          <LiquidButton variant="glass" size="sm" onClick={() => void loadRooms()}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </LiquidButton>
        </div>
      )}

      {/* Glass Search, Genre & Mood Filter Panel */}
      <div className="liquid-glass-panel rounded-[24px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-4 top-3.5 text-[#968AA8]" />
            <input
              type="text"
              placeholder="Search public rooms by name, host, genre, or mood..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white/[0.06] border border-[#F8F4FC]/14 focus:border-[#F09ACB]/60 focus:bg-white/[0.09] rounded-full pl-11 pr-4 py-2.5 text-sm text-[#F8F4FC] outline-none transition placeholder-[#968AA8]"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Filter className="w-4 h-4 text-[#B69AFF] hidden sm:block" />
            <select
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
              aria-label="Filter by genre"
              className="w-full sm:w-auto bg-[#17112F]/90 border border-[#F8F4FC]/14 focus:border-[#B69AFF]/60 rounded-full px-4 py-2.5 text-sm text-[#F8F4FC] outline-none cursor-pointer transition"
            >
              <option value="all">All Genres</option>
              {ROOM_GENRES.map((genre) => (
                <option key={genre} value={genre}>
                  {genre}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Liquid Mood Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => handleMoodChange('all')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer shrink-0 ${
              selectedMood === 'all'
                ? 'bg-[#F8F4FC] text-[#17112F] shadow-sm'
                : 'liquid-pill text-[#C4B8D4] hover:text-[#F8F4FC]'
            }`}
          >
            All Moods
          </button>

          {ALL_MOODS.map((m) => {
            const isSelected = selectedMood === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleMoodChange(m.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-[#F8F4FC] text-[#17112F] shadow-sm'
                    : 'liquid-pill text-[#C4B8D4] hover:text-[#F8F4FC]'
                }`}
              >
                <span>{m.emoji}</span>
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between text-xs text-[#C4B8D4]">
        <span>
          Showing <strong className="text-[#F8F4FC]">{filteredRooms.length}</strong> public room
          {filteredRooms.length === 1 ? '' : 's'}
        </span>
        {(search || selectedMood !== 'all' || selectedGenre !== 'all') && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-[#F09ACB] hover:text-[#F8F4FC] font-medium transition cursor-pointer"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Room Cards Grid */}
      {isLoadingRooms ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-72 rounded-[22px] liquid-glass animate-pulse"
            />
          ))}
        </div>
      ) : filteredRooms.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredRooms.map((room) => (
            <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
          ))}
        </div>
      ) : (
        <div className="text-center py-16 px-4 liquid-glass-panel rounded-[28px] space-y-4">
          <div className="w-14 h-14 bg-white/[0.08] border border-white/15 rounded-2xl flex items-center justify-center mx-auto">
            <Radio className="w-6 h-6 text-[#F09ACB]" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-[#F8F4FC]">No public rooms match your filters</h3>
            <p className="text-xs text-[#C4B8D4] max-w-md mx-auto">
              {rooms.length === 0
                ? 'No public rooms have been created yet. Start the first live lounge for the community!'
                : 'Try adjusting your mood, genre, or search filter, or launch a new room.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {(search || selectedMood !== 'all' || selectedGenre !== 'all') && (
              <LiquidButton variant="glass" size="sm" onClick={handleResetFilters}>
                Reset Filters
              </LiquidButton>
            )}
            {outletContext?.openCreateModal && (
              <LiquidButton variant="primary" size="sm" onClick={outletContext.openCreateModal}>
                <Sparkles className="w-3.5 h-3.5" />
                <span>{user ? 'Create Public Room' : 'Sign In to Create Room'}</span>
              </LiquidButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
