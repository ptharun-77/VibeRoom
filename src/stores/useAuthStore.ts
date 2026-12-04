import { create } from 'zustand';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import { getProfileById, updateOwnProfile } from '../services/profileService';
import type { MoodType, UserProfile } from '../types';
import { mapSupabaseAuthError } from '../utils/authErrors';

export interface SignUpParams {
  email: string;
  password: string;
  username: string;
  displayName: string;
  favoriteMood: MoodType;
}

export interface SignUpResult {
  needsEmailVerification: boolean;
  error: string | null;
}

export interface SignInResult {
  error: string | null;
  emailNotConfirmed: boolean;
}

interface AuthState {
  user: UserProfile | null;
  session: Session | null;
  isLoading: boolean;
  isInitialized: boolean;
  authError: string | null;
  sessionExpiredMessage: string | null;
  initializeAuth: () => () => void;
  signUp: (params: SignUpParams) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  resendVerificationEmail: (email: string) => Promise<{ error: string | null }>;
  logout: () => Promise<void>;
  updateProfile: (
    updates: Partial<Pick<UserProfile, 'bio' | 'display_name' | 'favorite_mood' | 'avatar_url'>>
  ) => Promise<{ error: string | null }>;
  setUser: (user: UserProfile | null) => void;
  setLoading: (isLoading: boolean) => void;
  clearAuthMessages: () => void;
}

let isExplicitSignOut = false;

function mapSupabaseUserToProfile(
  authUser: User,
  dbProfile?: Partial<UserProfile> | null
): UserProfile {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const fallbackName =
    typeof meta.username === 'string' && meta.username.trim()
      ? meta.username.trim()
      : authUser.email?.split('@')[0]?.replace(/[^a-zA-Z0-9_]/g, '_') || 'listener';

  const username = dbProfile?.username || fallbackName;
  const displayName =
    dbProfile?.display_name ||
    (typeof meta.display_name === 'string' && meta.display_name.trim()
      ? meta.display_name.trim()
      : username);

  const favoriteMood =
    dbProfile?.favorite_mood ||
    (typeof meta.favorite_mood === 'string' ? (meta.favorite_mood as MoodType) : 'chill');

  const avatarUrl =
    dbProfile?.avatar_url ||
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()
      ? meta.avatar_url
      : `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(username)}`);

  const bio =
    dbProfile?.bio ??
    (typeof meta.bio === 'string' && meta.bio.trim()
      ? meta.bio
      : `Tuned to ${favoriteMood} frequencies. Connected on VibeRoom.`);

  return {
    id: authUser.id,
    username,
    display_name: displayName,
    avatar_url: avatarUrl,
    bio,
    favorite_mood: favoriteMood,
    created_at: dbProfile?.created_at || authUser.created_at || new Date().toISOString(),
  };
}

async function fetchDbProfileIfAvailable(authUser: User): Promise<UserProfile> {
  const { profile, tableMissing } = await getProfileById(authUser.id);

  // Authoritative path: when public.profiles exists and has the user's row, use it directly
  if (!tableMissing && profile) {
    return profile;
  }

  // Fallback for pre-migration environments where public.profiles has not been deployed yet
  return mapSupabaseUserToProfile(authUser);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  isLoading: true,
  isInitialized: false,
  authError: null,
  sessionExpiredMessage: null,

  setUser: (user) => set({ user }),
  setLoading: (isLoading) => set({ isLoading }),
  clearAuthMessages: () => set({ authError: null, sessionExpiredMessage: null }),

  initializeAuth: () => {
    if (!isSupabaseConfigured) {
      set({
        user: null,
        session: null,
        isLoading: false,
        isInitialized: true,
        authError: 'Supabase credentials are missing. Check your .env.local configuration.',
      });
      return () => { };
    }

    let isDisposed = false;

    const syncSession = async (nextSession: Session | null) => {
      if (isDisposed) return;

      if (!nextSession?.user) {
        set({
          user: null,
          session: null,
          isLoading: false,
          isInitialized: true,
        });
        return;
      }

      const immediate = mapSupabaseUserToProfile(nextSession.user);
      set({
        user: immediate,
        session: nextSession,
        isLoading: false,
        isInitialized: true,
        authError: null,
        sessionExpiredMessage: null,
      });

      const enriched = await fetchDbProfileIfAvailable(nextSession.user);
      if (!isDisposed && get().session?.user.id === nextSession.user.id) {
        set({ user: enriched });
      }
    };

    const restoreSession = async () => {
      set({ isLoading: true });
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) {
          const mapped = mapSupabaseAuthError(error);
          if (mapped.isExpiredSession) {
            await supabase.auth.signOut({ scope: 'local' });
            if (!isDisposed) {
              set({
                user: null,
                session: null,
                isLoading: false,
                isInitialized: true,
                sessionExpiredMessage: mapped.message,
              });
            }
            return;
          }

          if (!isDisposed) {
            set({
              user: null,
              session: null,
              isLoading: false,
              isInitialized: true,
              authError: mapped.message,
            });
          }
          return;
        }

        let activeSession = data.session;

        // If a stored session has already passed its expiration timestamp, attempt refresh once
        if (activeSession?.expires_at && activeSession.expires_at * 1000 <= Date.now()) {
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
          if (refreshErr || !refreshed.session) {
            await supabase.auth.signOut({ scope: 'local' });
            if (!isDisposed) {
              set({
                user: null,
                session: null,
                isLoading: false,
                isInitialized: true,
                sessionExpiredMessage: 'Your session has expired. Please sign in again to continue.',
              });
            }
            return;
          }
          activeSession = refreshed.session;
        }

        await syncSession(activeSession);
      } catch (err) {
        const mapped = mapSupabaseAuthError(err);
        if (!isDisposed) {
          set({
            user: null,
            session: null,
            isLoading: false,
            isInitialized: true,
            authError: mapped.message,
            sessionExpiredMessage: mapped.isExpiredSession ? mapped.message : null,
          });
        }
      }
    };

    void restoreSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (isDisposed) return;

      if (event === 'SIGNED_OUT') {
        const hadActiveSession = Boolean(get().session || get().user);
        const manualLogout = isExplicitSignOut;
        isExplicitSignOut = false;

        set({
          user: null,
          session: null,
          isLoading: false,
          isInitialized: true,
          authError: null,
          sessionExpiredMessage:
            !manualLogout && hadActiveSession
              ? 'Your session has expired. Please sign in again to continue.'
              : null,
        });
        return;
      }

      if (event === 'TOKEN_REFRESHED' && !nextSession) {
        set({
          user: null,
          session: null,
          isLoading: false,
          isInitialized: true,
          sessionExpiredMessage: 'Your session has expired. Please sign in again to continue.',
        });
        return;
      }

      if (nextSession?.user) {
        const immediate = mapSupabaseUserToProfile(nextSession.user);
        set({
          user: immediate,
          session: nextSession,
          isLoading: false,
          isInitialized: true,
          authError: null,
          sessionExpiredMessage: null,
        });

        void fetchDbProfileIfAvailable(nextSession.user).then((enriched) => {
          if (!isDisposed && get().session?.user.id === nextSession.user.id) {
            set({ user: enriched });
          }
        });
      }
    });

    return () => {
      isDisposed = true;
      subscription.unsubscribe();
    };
  },

  signUp: async ({ email, password, username, displayName, favoriteMood }) => {
    if (!isSupabaseConfigured) {
      const msg = 'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.';
      set({ authError: msg });
      return { needsEmailVerification: false, error: msg };
    }

    set({ authError: null, sessionExpiredMessage: null });

    const trimmedEmail = email.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanDisplayName = displayName.trim() || cleanUsername;
    const avatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanUsername)}`;
    const defaultBio = `Tuned to ${favoriteMood} frequencies. Connected on VibeRoom.`;

    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            username: cleanUsername,
            display_name: cleanDisplayName,
            avatar_url: avatarUrl,
            favorite_mood: favoriteMood,
            bio: defaultBio,
          },
        },
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        set({ authError: mapped.message });
        return { needsEmailVerification: false, error: mapped.message };
      }

      // Supabase returns empty identities array when email enumeration protection hides duplicate registration
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        const existingMsg = 'An account with this email already exists. Please sign in instead.';
        set({ authError: existingMsg });
        return { needsEmailVerification: false, error: existingMsg };
      }

      // Email confirmation is enabled: user exists, session is null until link is clicked
      if (data.user && !data.session) {
        return { needsEmailVerification: true, error: null };
      }

      if (data.session?.user) {
        const profile = await fetchDbProfileIfAvailable(data.session.user);
        set({
          user: profile,
          session: data.session,
          isLoading: false,
          isInitialized: true,
          authError: null,
        });
      }

      return { needsEmailVerification: false, error: null };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      set({ authError: mapped.message });
      return { needsEmailVerification: false, error: mapped.message };
    }
  },

  signIn: async (email, password) => {
    if (!isSupabaseConfigured) {
      const msg = 'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.';
      set({ authError: msg });
      return { error: msg, emailNotConfirmed: false };
    }

    set({ authError: null, sessionExpiredMessage: null });

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        set({ authError: mapped.message });
        return { error: mapped.message, emailNotConfirmed: mapped.emailNotConfirmed };
      }

      if (data.session?.user) {
        const profile = await fetchDbProfileIfAvailable(data.session.user);
        set({
          user: profile,
          session: data.session,
          isLoading: false,
          isInitialized: true,
          authError: null,
          sessionExpiredMessage: null,
        });
      }

      return { error: null, emailNotConfirmed: false };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      set({ authError: mapped.message });
      return { error: mapped.message, emailNotConfirmed: mapped.emailNotConfirmed };
    }
  },

  resendVerificationEmail: async (email) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        return { error: mapped.message };
      }

      return { error: null };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      return { error: mapped.message };
    }
  },

  logout: async () => {
    isExplicitSignOut = true;
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
    } finally {
      set({
        user: null,
        session: null,
        isLoading: false,
        authError: null,
        sessionExpiredMessage: null,
      });
    }
  },

  updateProfile: async (updates) => {
    const currentUser = get().user;
    if (!currentUser) {
      return { error: 'You must be signed in to update your profile.' };
    }

    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    try {
      // 1. Primary authoritative write to public.profiles (enforces RLS auth.uid() = id & CHECK constraints)
      const { profile: dbProfile, tableMissing, error: dbErr } = await updateOwnProfile(
        currentUser.id,
        updates
      );

      if (!tableMissing) {
        if (dbErr || !dbProfile) {
          return { error: dbErr || 'Unable to update your profile.' };
        }
        set({ user: dbProfile });
        return { error: null };
      }

      // 2. Pre-migration fallback only: persist to user_metadata until Phase 3 SQL is deployed
      const { data: authData, error: authUpdateErr } = await supabase.auth.updateUser({
        data: updates,
      });

      if (authUpdateErr) {
        const mapped = mapSupabaseAuthError(authUpdateErr);
        if (mapped.isExpiredSession) {
          await supabase.auth.signOut({ scope: 'local' });
          set({
            user: null,
            session: null,
            sessionExpiredMessage: mapped.message,
          });
        }
        return { error: mapped.message };
      }

      const nextUser = authData.user
        ? mapSupabaseUserToProfile(authData.user, { ...currentUser, ...updates })
        : { ...currentUser, ...updates };

      set({ user: nextUser });
      return { error: null };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      return { error: mapped.message };
    }
  },
}));
