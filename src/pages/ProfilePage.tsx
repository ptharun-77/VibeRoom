import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Radio,
  ThumbsUp,
  LogOut,
  Check,
  Edit3,
  AlertCircle,
  ShieldCheck,
  Link2,
  Unlink,
  Mail,
} from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';
import { LiquidButton } from '../components/ui/LiquidButton';
import { MOOD_CONFIGS } from '../features/mood/moodConfigs';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    user,
    session,
    identities,
    authSuccessMessage,
    updateProfile,
    loadIdentities,
    linkGoogleAccount,
    unlinkIdentityAccount,
    logout,
  } = useAuthStore();
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioText, setBioText] = useState(user?.bio || '');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSavingBio, setIsSavingBio] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [identityMessage, setIdentityMessage] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.id) {
      void loadIdentities();
    }
  }, [user?.id, loadIdentities]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const moodConfig = MOOD_CONFIGS[user.favorite_mood || 'chill'] || MOOD_CONFIGS.chill;
  const googleIdentity = identities.find((id) => id.provider === 'google');
  const emailIdentity = identities.find((id) => id.provider === 'email');
  const canUnlinkGoogle = Boolean(googleIdentity && identities.length > 1);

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

  const handleLinkGoogle = async () => {
    setIdentityError(null);
    setIdentityMessage(null);
    setIsLinkingGoogle(true);
    const { error } = await linkGoogleAccount('/profile');
    if (error) {
      setIsLinkingGoogle(false);
      setIdentityError(error);
    }
  };

  const handleUnlinkGoogle = async () => {
    if (!googleIdentity) return;
    setIdentityError(null);
    setIdentityMessage(null);
    setUnlinkingId(googleIdentity.identity_id);
    const { error } = await unlinkIdentityAccount(googleIdentity.identity_id);
    setUnlinkingId(null);

    if (error) {
      setIdentityError(error);
    } else {
      setIdentityMessage('Google sign-in has been unlinked from this account.');
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="max-w-4xl mx-auto py-4 sm:py-8 space-y-6">
      {/* Profile Header Card */}
      <div className="vr-surface rounded-2xl p-5 sm:p-8 flex flex-col sm:flex-row items-center gap-5 sm:gap-7">
        <div className="relative shrink-0">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border border-white/15 bg-[#181820]">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.display_name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#1DB954] to-[#8B5CF6] flex items-center justify-center text-[#07150C] text-2xl font-extrabold">
                {user.display_name.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <span
            aria-hidden="true"
            className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#1DB954] border-2 border-[#121217]"
          />
        </div>

        <div className="flex-1 text-center sm:text-left space-y-1.5 min-w-0 w-full">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F5F5F7] truncate">
              {user.display_name}
            </h1>
            <span className="text-xs text-[#C4B5FD] font-mono bg-white/[0.06] border border-white/10 px-2.5 py-0.5 rounded-full inline-block self-center sm:self-auto">
              @{user.username}
            </span>
          </div>

          {session?.user?.email && (
            <p className="text-xs text-[#8E8EA0] truncate">{session.user.email}</p>
          )}

          {isEditingBio ? (
            <div className="mt-2 space-y-2">
              <textarea
                value={bioText}
                onChange={(e) => setBioText(e.target.value)}
                disabled={isSavingBio}
                maxLength={500}
                rows={2}
                className="w-full bg-[#0A0A0D] border border-white/15 focus:border-[#1DB954] rounded-xl p-3 text-sm text-[#F5F5F7] outline-none disabled:opacity-60"
              />
              {saveError && (
                <p className="text-xs text-rose-300 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                  <span>{saveError}</span>
                </p>
              )}
              <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                <LiquidButton
                  variant="primary"
                  size="sm"
                  onClick={handleSaveBio}
                  isLoading={isSavingBio}
                >
                  Save Bio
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
            <button
              type="button"
              onClick={() => {
                setBioText(user.bio || '');
                setSaveError(null);
                setIsEditingBio(true);
              }}
              className="text-xs sm:text-sm text-[#B4B4C4] hover:text-[#F5F5F7] transition inline-flex items-center gap-1.5 cursor-pointer pt-1"
              title="Click to edit bio"
            >
              <span>{user.bio || 'Add a bio...'}</span>
              <Edit3 className="w-3.5 h-3.5 text-[#7C7C8E]" />
            </button>
          )}

          {savedSuccess && (
            <p className="text-xs text-[#1DB954] flex items-center justify-center sm:justify-start gap-1 pt-1 font-medium">
              <Check className="w-3.5 h-3.5" />
              <span>Bio updated!</span>
            </p>
          )}
        </div>

        <LiquidButton
          variant="danger"
          size="sm"
          onClick={handleLogout}
          isLoading={isLoggingOut}
          className="w-full sm:w-auto shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{isLoggingOut ? 'Signing Out...' : 'Sign Out'}</span>
        </LiquidButton>
      </div>

      {/* Account Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="vr-surface rounded-2xl p-4 sm:p-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-[#1DB954] shrink-0">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-[#7C7C8E]">Account Status</p>
            <p className="text-base font-bold text-[#F5F5F7] mt-0.5">Active Member</p>
          </div>
        </div>

        <div className="vr-surface rounded-2xl p-4 sm:p-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-[#C4B5FD] shrink-0">
            <ThumbsUp className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-[#7C7C8E]">Room Access</p>
            <p className="text-base font-bold text-[#F5F5F7] mt-0.5">Public &amp; Private</p>
          </div>
        </div>

        <div className="vr-surface rounded-2xl p-4 sm:p-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-[#F5F5F7] shrink-0">
            <Sparkles className="w-5 h-5 text-[#1DB954]" />
          </div>
          <div>
            <p className="text-xs text-[#7C7C8E]">Favorite Mood</p>
            <p className="text-base font-bold text-[#F5F5F7] mt-0.5">
              {moodConfig.label} {moodConfig.emoji}
            </p>
          </div>
        </div>
      </div>

      {/* Connected Sign-In Methods & Identity Linking */}
      <div className="vr-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1DB954]" />
              <h2 className="font-display text-base sm:text-lg font-bold text-[#F5F5F7]">
                Connected Sign-In Methods
              </h2>
            </div>
            <p className="text-xs text-[#B4B4C4]">
              Link Google to your verified account so you can sign in seamlessly with either method.
            </p>
          </div>
        </div>

        {identityError && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{identityError}</span>
          </div>
        )}

        {(identityMessage || authSuccessMessage) && (
          <div
            role="status"
            className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2"
          >
            <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{identityMessage || authSuccessMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/[0.06] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4 text-[#C4B5FD]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F5F5F7]">Email &amp; Password</p>
                <p className="text-xs text-[#8E8EA0] truncate">
                  {emailIdentity ? 'Connected & verified' : 'Not configured'}
                </p>
              </div>
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                emailIdentity
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-white/[0.05] text-[#8E8EA0] border border-white/10'
              }`}
            >
              {emailIdentity ? 'Active' : 'Inactive'}
            </span>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shrink-0">
                <span className="text-xs font-extrabold text-[#121217]">G</span>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F5F5F7]">Google OAuth</p>
                <p className="text-xs text-[#8E8EA0] truncate">
                  {googleIdentity ? 'Linked to this account' : 'Not linked yet'}
                </p>
              </div>
            </div>

            {googleIdentity ? (
              canUnlinkGoogle ? (
                <LiquidButton
                  variant="glass"
                  size="sm"
                  onClick={handleUnlinkGoogle}
                  isLoading={unlinkingId === googleIdentity.identity_id}
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Unlink</span>
                </LiquidButton>
              ) : (
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                  Primary
                </span>
              )
            ) : (
              <LiquidButton
                variant="secondary"
                size="sm"
                onClick={handleLinkGoogle}
                isLoading={isLinkingGoogle}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Link Google</span>
              </LiquidButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
