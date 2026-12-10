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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Liquid backdrop with heavy blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={resetAndClose}
            className="fixed inset-0 bg-[#100F22]/80 backdrop-blur-xl"
          />

          {/* Modal Card with 3D Spring Zoom */}
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
            className="liquid-glass-panel rounded-[28px] w-full max-w-lg p-6 sm:p-8 text-[#F8F4FC] relative z-10 overflow-hidden"
          >
            {/* Top Light Flare */}
            <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#F09ACB]/60 to-transparent pointer-events-none" />

            <button
              type="button"
              onClick={resetAndClose}
              className="absolute top-5 right-5 p-1.5 rounded-full text-[#C4B8D4] hover:text-[#F8F4FC] hover:bg-white/10 transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 mb-5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F09ACB]/25 to-[#8B5CF6]/25 border border-[#F09ACB]/35 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-[#F09ACB]" />
              </div>
              <h2 className="text-xl font-bold text-[#F8F4FC] tracking-tight">Create a Music Room</h2>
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
                  className="w-full bg-white/[0.06] border border-white/14 focus:border-[#F09ACB]/65 focus:bg-white/[0.09] rounded-2xl px-4 py-2.5 text-sm outline-none text-[#F8F4FC] transition placeholder-[#968AA8] disabled:opacity-60"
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
                  className="w-full bg-white/[0.06] border border-white/14 focus:border-[#F09ACB]/65 focus:bg-white/[0.09] rounded-2xl px-4 py-2.5 text-sm outline-none text-[#F8F4FC] transition placeholder-[#968AA8] disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Select Room Mood
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {ALL_MOODS.map((m) => (
                    <motion.button
                      key={m.id}
                      type="button"
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setMood(m.id)}
                      disabled={isSubmitting}
                      className={`flex flex-col items-center justify-center p-2.5 rounded-2xl border text-xs font-medium transition cursor-pointer ${
                        mood === m.id
                          ? `bg-gradient-to-br ${m.bgGradient} border-[#F8F4FC]/75 text-[#F8F4FC] shadow-lg`
                          : 'bg-white/[0.05] border-white/12 text-[#C4B8D4] hover:border-white/25'
                      }`}
                    >
                      <span className="text-xl mb-1">{m.emoji}</span>
                      <span className="truncate w-full text-center text-[11px]">{m.label}</span>
                    </motion.button>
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
                  className="w-full bg-[#17112F] border border-white/14 focus:border-[#B69AFF]/65 rounded-2xl px-4 py-2.5 text-sm outline-none text-[#F8F4FC] transition cursor-pointer"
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
                <label className="block text-[11px] font-semibold text-[#C4B8D4] uppercase tracking-wider">
                  Room Privacy
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setIsPrivate(false)}
                    className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                      !isPrivate
                        ? 'bg-white/[0.1] border-[#B69AFF] text-[#F8F4FC] shadow-[0_0_16px_rgba(182,154,255,0.22)]'
                        : 'bg-white/[0.04] border-white/12 text-[#C4B8D4] hover:border-white/25'
                    }`}
                  >
                    <Globe className="w-4 h-4 text-[#B69AFF] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-[#F8F4FC]">Public Room</p>
                      <p className="text-[11px] text-[#968AA8] leading-snug mt-0.5">
                        Open to everyone in public discovery
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setIsPrivate(true)}
                    className={`p-3 rounded-2xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
                      isPrivate
                        ? 'bg-[#F09ACB]/15 border-[#F09ACB] text-[#F8F4FC] shadow-[0_0_18px_rgba(240,154,203,0.25)]'
                        : 'bg-white/[0.04] border-white/12 text-[#C4B8D4] hover:border-white/25'
                    }`}
                  >
                    <Lock className="w-4 h-4 text-[#F09ACB] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-[#F8F4FC]">Private Room</p>
                      <p className="text-[11px] text-[#968AA8] leading-snug mt-0.5">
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
