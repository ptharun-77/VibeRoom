import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sparkles, Radio, ThumbsUp, LogOut, Check, Edit3, AlertCircle } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { GlassCard } from '../components/ui/GlassCard';
import { LiquidButton } from '../components/ui/LiquidButton';
import { MOOD_CONFIGS } from '../features/mood/moodConfigs';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, updateProfile, logout } = useAuthStore();
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioText, setBioText] = useState(user?.bio || '');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSavingBio, setIsSavingBio] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const moodConfig = MOOD_CONFIGS[user.favorite_mood || 'chill'] || MOOD_CONFIGS.chill;

  const handleSaveBio = async () => {
    setSaveError(null);
    setIsSavingBio(true);
    const { error } = await updateProfile({ bio: bioText.trim() });
    setIsSavingBio(false);

    if (error) {
      setSaveError(error);
      return;
    }

    setIsEditingBio(false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Profile Card Header */}
      <div className="rounded-[28px] liquid-glass-panel p-7 sm:p-10 flex flex-col sm:flex-row items-center gap-7 relative overflow-hidden">
        <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#F09ACB]/55 to-transparent pointer-events-none" />

        <div className="relative">
          <motion.div
            whileHover={{ scale: 1.05, rotate: 3 }}
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl overflow-hidden border-2 border-[#F09ACB]/45 p-1 shadow-2xl"
          >
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.display_name}
                className="w-full h-full object-cover rounded-2xl"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#F09ACB] via-[#D85CBA] to-[#8B5CF6] rounded-2xl flex items-center justify-center text-[#17112F] text-3xl font-extrabold">
                {user.display_name.charAt(0).toUpperCase()}
              </div>
            )}
          </motion.div>
          <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#F09ACB] border-2 border-[#17112F] shadow-md" />
        </div>

        <div className="flex-1 text-center sm:text-left space-y-1.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F8F4FC] tracking-tight">
              {user.display_name}
            </h1>
            <span className="text-xs text-[#F09ACB] font-mono bg-white/[0.08] border border-white/15 px-3 py-0.5 rounded-full inline-block self-center sm:self-auto">
              @{user.username}
            </span>
          </div>

          {isEditingBio ? (
            <div className="mt-3 space-y-2">
              <textarea
                value={bioText}
                onChange={(e) => setBioText(e.target.value)}
                disabled={isSavingBio}
                maxLength={500}
                className="w-full bg-white/[0.04] border border-white/10 focus:border-purple-400 rounded-2xl p-3 text-xs text-white outline-none shadow-inner disabled:opacity-60"
                rows={2}
              />
              {saveError && (
                <p className="text-xs text-red-300 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                  <span>{saveError}</span>
                </p>
              )}
              <div className="flex gap-2">
                <LiquidButton
                  variant="primary"
                  size="sm"
                  onClick={handleSaveBio}
                  disabled={isSavingBio}
                >
                  {isSavingBio ? 'Saving...' : 'Save Bio'}
                </LiquidButton>
                <LiquidButton
                  variant="glass"
                  size="sm"
                  onClick={() => {
                    setIsEditingBio(false);
                    setSaveError(null);
                    setBioText(user.bio || '');
                  }}
                  disabled={isSavingBio}
                >
                  Cancel
                </LiquidButton>
              </div>
            </div>
          ) : (
            <div
              onClick={() => {
                setBioText(user.bio || '');
                setSaveError(null);
                setIsEditingBio(true);
              }}
              className="text-xs text-gray-300 cursor-pointer hover:text-white transition flex items-center justify-center sm:justify-start gap-1.5 group pt-1"
              title="Click to edit bio"
            >
              <span>{user.bio || 'Add a bio...'}</span>
              <Edit3 className="w-3 h-3 text-gray-500 group-hover:text-purple-300 transition" />
            </div>
          )}

          {savedSuccess && (
            <p className="text-xs text-emerald-400 flex items-center justify-center sm:justify-start gap-1 mt-1 font-medium">
              <Check className="w-3.5 h-3.5" />
              <span>Bio updated successfully!</span>
            </p>
          )}
        </div>

        <LiquidButton
          variant="danger"
          size="sm"
          onClick={handleLogout}
          disabled={isLoggingOut}
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{isLoggingOut ? 'Signing Out...' : 'Sign Out'}</span>
        </LiquidButton>
      </div>

      {/* Member Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <GlassCard maxTilt={6} glowColor="rgba(182, 154, 255, 0.25)" className="p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#8B5CF6]/20 border border-[#B69AFF]/35 flex items-center justify-center text-[#B69AFF] shadow-md">
              <Radio className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#C4B8D4]">Account Status</p>
              <p className="text-xl font-bold text-[#F8F4FC] tracking-tight mt-0.5">Active Member</p>
            </div>
          </div>
        </GlassCard>

        <GlassCard maxTilt={6} glowColor="rgba(240, 154, 203, 0.25)" className="p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F09ACB]/20 border border-[#F09ACB]/35 flex items-center justify-center text-[#F09ACB] shadow-md">
              <ThumbsUp className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#C4B8D4]">Room Access</p>
              <p className="text-xl font-bold text-[#F8F4FC] tracking-tight mt-0.5">Public Rooms</p>
            </div>
          </div>
        </GlassCard>

        <GlassCard maxTilt={6} glowColor="rgba(132, 155, 255, 0.25)" className="p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#849BFF]/20 border border-[#849BFF]/35 flex items-center justify-center text-[#849BFF] shadow-md">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-[#C4B8D4]">Favorite Frequency</p>
              <p className="text-xl font-bold text-[#F8F4FC] tracking-tight mt-0.5">
                {moodConfig.label} {moodConfig.emoji}
              </p>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
};
