import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Globe, Lock, Sparkles, AlertCircle, Loader2 } from 'lucide-react';
import type { MoodType } from '../../types';
import { ALL_MOODS } from '../mood/moodConfigs';
import { useRoomStore } from '../../stores/useRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { ROOM_GENRES, validateCreateRoomInput } from '../../services/roomService';
import { LiquidButton } from '../../components/ui/LiquidButton';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const createRoom = useRoomStore((state) => state.createRoom);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mood, setMood] = useState<MoodType>('chill');
  const [genre, setGenre] = useState<string>(ROOM_GENRES[0]);
  const [isPrivate, setIsPrivate] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetAndClose = () => {
    setFormError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!user) {
      resetAndClose();
      navigate('/login');
      return;
    }

    const input = {
      name,
      description,
      mood,
      genre,
      isPrivate,
    };

    const validationError = validateCreateRoomInput(input);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSubmitting(true);
    const { room, error } = await createRoom(input, user);
    setIsSubmitting(false);

    if (error || !room) {
      setFormError(error || 'Unable to create room. Please try again.');
      return;
    }

    setName('');
    setDescription('');
    setMood('chill');
    setGenre(ROOM_GENRES[0]);
    setIsPrivate(false);
    setFormError(null);
    onClose();
    navigate(`/room/${room.id}`);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={resetAndClose}
            className="fixed inset-0 bg-black/80 backdrop-blur-md"
          />

          {/* Responsive Dialog / Mobile Bottom Sheet */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            role="dialog"
            aria-modal="true"
            aria-label="Create a Music Room"
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#121217] border border-white/12 p-5 sm:p-7 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#F5F5F7] relative z-10 shadow-2xl"
          >
            <button
              type="button"
              onClick={resetAndClose}
              className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center rounded-full text-[#B4B4C4] hover:text-[#F5F5F7] hover:bg-white/10 transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 mb-4 pr-10">
              <div className="w-9 h-9 rounded-xl bg-[#1DB954]/15 border border-[#1DB954]/35 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#1DB954]" />
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5F5F7] tracking-tight">
                Create a Music Room
              </h2>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 rounded-2xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <p>{formError}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {!user && (
                <div
                  role="status"
                  className="rounded-2xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs text-amber-200"
                >
                  Please sign in to create a public listening room.
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Room Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  placeholder="e.g. Midnight Lo-Fi Sanctuary"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/12 focus:border-[#1DB954] rounded-xl px-3.5 py-2.5 text-sm outline-none text-[#F5F5F7] transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Description
                </label>
                <input
                  type="text"
                  maxLength={500}
                  placeholder="What is the mood of this room?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/12 focus:border-[#1DB954] rounded-xl px-3.5 py-2.5 text-sm outline-none text-[#F5F5F7] transition placeholder-[#7C7C8E] disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Select Room Mood
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {ALL_MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMood(m.id)}
                      disabled={isSubmitting}
                      className={`min-h-[60px] flex flex-col items-center justify-center p-2 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        mood === m.id
                          ? `bg-gradient-to-br ${m.bgGradient} border-[#1DB954] text-[#F5F5F7]`
                          : 'bg-[#0A0A0D] border-white/10 text-[#B4B4C4] hover:border-white/25'
                      }`}
                    >
                      <span className="text-lg mb-1">{m.emoji}</span>
                      <span className="truncate w-full text-center text-[11px]">{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                  Genre / Sound Tag
                </label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] bg-[#0A0A0D] border border-white/12 focus:border-[#1DB954] rounded-xl px-3.5 py-2.5 text-sm outline-none text-[#F5F5F7] transition cursor-pointer"
                >
                  {ROOM_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              {/* Room Visibility Selector (Public vs Private Invite-Only) */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                <label className="block text-[11px] font-semibold text-[#B4B4C4] uppercase tracking-wider">
                  Room Privacy
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setIsPrivate(false)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                      !isPrivate
                        ? 'bg-[#1DB954]/12 border-[#1DB954] text-[#F5F5F7]'
                        : 'bg-[#0A0A0D] border-white/10 text-[#B4B4C4] hover:border-white/25'
                    }`}
                  >
                    <Globe className="w-4 h-4 text-[#1DB954] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-[#F5F5F7]">Public Room</p>
                      <p className="text-[11px] text-[#7C7C8E] leading-snug mt-0.5">
                        Open to everyone in public discovery
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setIsPrivate(true)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                      isPrivate
                        ? 'bg-violet-500/15 border-[#8B5CF6] text-[#F5F5F7]'
                        : 'bg-[#0A0A0D] border-white/10 text-[#B4B4C4] hover:border-white/25'
                    }`}
                  >
                    <Lock className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-[#F5F5F7]">Private Room</p>
                      <p className="text-[11px] text-[#7C7C8E] leading-snug mt-0.5">
                        Invite-only via secure link &amp; code
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div className="pt-3">
                <LiquidButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Room...</span>
                    </>
                  ) : (
                    <span>Launch Room Session</span>
                  )}
                </LiquidButton>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
