import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Filter,
  KeyRound,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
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
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const deletedRoomFromState = (location.state as { deletedRoomName?: string } | null)?.deletedRoomName;
  const [deletedBannerName, setDeletedBannerName] = useState<string | null>(
    deletedRoomFromState || null
  );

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

  useEffect(() => {
    if (deletedRoomFromState) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
  }, [deletedRoomFromState, location.pathname, location.search, navigate]);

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
    <div className="space-y-5 sm:space-y-7">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
            Discover Public Rooms
          </h1>
          <p className="text-xs sm:text-sm text-[#B4B4C4]">
            Browse open listening lounges by mood, genre, or host.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/join">
            <LiquidButton variant="glass" size="sm">
              <KeyRound className="w-3.5 h-3.5 text-[#C4B5FD]" />
              <span>Join via Invite</span>
            </LiquidButton>
          </Link>

          {outletContext?.openCreateModal && (
            <LiquidButton
              variant="primary"
              size="sm"
              onClick={outletContext.openCreateModal}
            >
              <Plus className="w-4 h-4" />
              <span>{user ? 'Create Room' : 'Sign In to Create'}</span>
            </LiquidButton>
          )}
        </div>
      </div>

      {deletedBannerName && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 text-xs text-emerald-100 bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 rounded-xl"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#1DB954] shrink-0" />
            <span className="truncate">
              Room <strong>&ldquo;{deletedBannerName}&rdquo;</strong> was permanently deleted.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDeletedBannerName(null)}
            className="text-emerald-200/80 hover:text-white p-1 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {roomsError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-200 bg-rose-950/50 border border-rose-500/35 p-4 rounded-xl"
        >
          <span>{roomsError}</span>
          <LiquidButton variant="glass" size="sm" onClick={() => void loadRooms()}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </LiquidButton>
        </div>
      )}

      {/* Search & Filters */}
      <div className="vr-surface rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7C7C8E]" />
            <input
              type="search"
              placeholder="Search rooms, hosts, or genres..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[42px] bg-[#0A0A0D]/70 border border-white/[0.1] focus:border-[#1DB954] rounded-xl pl-10 pr-4 py-2 text-sm text-[#F5F5F7] outline-none transition placeholder-[#7C7C8E]"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Filter className="w-4 h-4 text-[#7C7C8E] hidden sm:block" />
            <select
              value={selectedGenre}
              onChange={(e) => setSelectedGenre(e.target.value)}
              aria-label="Filter by genre"
              className="w-full md:w-48 min-h-[42px] bg-[#0A0A0D] border border-white/[0.1] focus:border-[#1DB954] rounded-xl px-3.5 py-2 text-sm text-[#F5F5F7] outline-none cursor-pointer"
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

        {/* Scrollable Mood Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => handleMoodChange('all')}
            className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer shrink-0 ${
              selectedMood === 'all'
                ? 'bg-[#F5F5F7] text-[#0A0A0D]'
                : 'liquid-pill text-[#B4B4C4] hover:text-[#F5F5F7]'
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
                className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-[#1DB954] text-[#07150C]'
                    : 'liquid-pill text-[#B4B4C4] hover:text-[#F5F5F7]'
                }`}
              >
                <span>{m.emoji}</span>
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-[#B4B4C4]">
        <span>
          Showing <strong className="text-[#F5F5F7]">{filteredRooms.length}</strong> public room
          {filteredRooms.length === 1 ? '' : 's'}
        </span>
        {(search || selectedMood !== 'all' || selectedGenre !== 'all') && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-[#1DB954] hover:text-[#1ed760] font-semibold cursor-pointer"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Responsive Grid */}
      {isLoadingRooms ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-20 sm:h-64 rounded-xl sm:rounded-2xl vr-surface animate-pulse" />
          ))}
        </div>
      ) : filteredRooms.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {filteredRooms.map((room) => (
            <RoomCard key={room.id} room={room} onPreviewTrack={handlePreviewTrack} />
          ))}
        </div>
      ) : (
        <div className="vr-surface rounded-2xl py-12 px-4 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center mx-auto">
            <Radio className="w-5 h-5 text-[#1DB954]" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#F5F5F7]">No public rooms match</h3>
            <p className="text-xs text-[#B4B4C4] max-w-md mx-auto">
              {rooms.length === 0
                ? 'Be the first to launch a public listening room.'
                : 'Adjust your mood, genre, or search filter, or create a new room.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {(search || selectedMood !== 'all' || selectedGenre !== 'all') && (
              <LiquidButton variant="glass" size="sm" onClick={handleResetFilters}>
                Reset Filters
              </LiquidButton>
            )}
            {outletContext?.openCreateModal && (
              <LiquidButton variant="primary" size="sm" onClick={outletContext.openCreateModal}>
                <Sparkles className="w-3.5 h-3.5" />
                <span>{user ? 'Create Public Room' : 'Sign In to Create'}</span>
              </LiquidButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
