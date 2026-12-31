import { create } from 'zustand';
import type { Session, User, UserIdentity } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import { getProfileById, updateOwnProfile } from '../services/profileService';
import type { MoodType, UserProfile } from '../types';
import {
  buildAuthRedirectUrl,
  mapSupabaseAuthError,
  sanitizeRedirectPath,
} from '../utils/authErrors';
import {
  buildCooldownKey,
  DEFAULT_VERIFICATION_COOLDOWN_SECONDS,
  getCooldownRemainingSeconds,
  startCooldown,
} from '../utils/verificationCooldown';
import { useRoomStore } from './useRoomStore';
import { usePlayerStore } from './usePlayerStore';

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

export interface ResendResult {
  error: string | null;
  retryAfterSeconds?: number;
}

interface AuthState {
  user: UserProfile | null;
  session: Session | null;
  identities: UserIdentity[];
  isLoading: boolean;
  isInitialized: boolean;
  isPasswordRecovery: boolean;
  authError: string | null;
  authSuccessMessage: string | null;
  sessionExpiredMessage: string | null;
  initializeAuth: () => () => void;
  signUp: (params: SignUpParams) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signInWithGoogle: (options?: { nextPath?: string }) => Promise<{ error: string | null }>;
  resendVerificationEmail: (email: string) => Promise<ResendResult>;
  sendPasswordResetEmail: (email: string) => Promise<ResendResult>;
  completePasswordReset: (newPassword: string) => Promise<{ error: string | null }>;
  loadIdentities: () => Promise<UserIdentity[]>;
  linkGoogleAccount: (nextPath?: string) => Promise<{ error: string | null }>;
  unlinkIdentityAccount: (identityId: string) => Promise<{ error: string | null }>;
  logout: () => Promise<void>;
  updateProfile: (
    updates: Partial<Pick<UserProfile, 'bio' | 'display_name' | 'favorite_mood' | 'avatar_url'>>
  ) => Promise<{ error: string | null }>;
  setUser: (user: UserProfile | null) => void;
  setLoading: (isLoading: boolean) => void;
  clearAuthMessages: () => void;
  setAuthMessages: (messages: {
    authError?: string | null;
    authSuccessMessage?: string | null;
    sessionExpiredMessage?: string | null;
  }) => void;
}

let isExplicitSignOut = false;
let authSyncSequence = 0;
const inFlightProfileLoads = new Map<string, Promise<UserProfile>>();
const inFlightResendRequests = new Map<string, Promise<ResendResult>>();

function getAppOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:5173';
}

function resetUserScopedStores(): void {
  useRoomStore.setState({
    privateRooms: [],
    isLoadingPrivateRooms: false,
    privateRoomsError: null,
    activeRoom: null,
    members: [],
    isLoadingMembers: false,
    membershipError: null,
    queue: [],
    isLoadingQueue: false,
    queueError: null,
    messages: [],
    isLoadingMessages: false,
    isLoadingOlderMessages: false,
    hasMoreOlderMessages: false,
    chatError: null,
    liveReactions: [],
  });
  usePlayerStore.getState().resetRoomPlayback();
}

export function mapSupabaseUserToProfile(
  authUser: User,
  dbProfile?: Partial<UserProfile> | null
): UserProfile {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const emailLocal = authUser.email?.split('@')[0]?.replace(/[^a-zA-Z0-9_]/g, '_') || '';

  const fallbackName =
    typeof meta.username === 'string' && meta.username.trim()
      ? meta.username.trim()
      : emailLocal.length >= 3
      ? emailLocal
      : `vibe_${authUser.id.slice(0, 8)}`;

  const metaDisplayName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    '';

  const username = dbProfile?.username || fallbackName;
  const displayName = dbProfile?.display_name || metaDisplayName || username;

  const favoriteMood =
    dbProfile?.favorite_mood ||
    (typeof meta.favorite_mood === 'string' ? (meta.favorite_mood as MoodType) : 'chill');

  const metaAvatarUrl =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    '';

  const avatarUrl =
    dbProfile?.avatar_url ||
    metaAvatarUrl ||
    `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(username)}`;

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
  const existingRequest = inFlightProfileLoads.get(authUser.id);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async () => {
    const { profile, tableMissing } = await getProfileById(authUser.id);
    if (!tableMissing && profile) {
      return profile;
    }
    return mapSupabaseUserToProfile(authUser);
  })().finally(() => {
    inFlightProfileLoads.delete(authUser.id);
  });

  inFlightProfileLoads.set(authUser.id, request);
  return request;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  identities: [],
  isLoading: true,
  isInitialized: false,
  isPasswordRecovery: false,
  authError: null,
  authSuccessMessage: null,
  sessionExpiredMessage: null,

  setUser: (user) => set({ user }),
  setLoading: (isLoading) => set({ isLoading }),
  clearAuthMessages: () =>
    set({
      authError: null,
      authSuccessMessage: null,
      sessionExpiredMessage: null,
    }),
  setAuthMessages: (messages) =>
    set((state) => ({
      authError:
        messages.authError !== undefined ? messages.authError : state.authError,
      authSuccessMessage:
        messages.authSuccessMessage !== undefined
          ? messages.authSuccessMessage
          : state.authSuccessMessage,
      sessionExpiredMessage:
        messages.sessionExpiredMessage !== undefined
          ? messages.sessionExpiredMessage
          : state.sessionExpiredMessage,
    })),

  initializeAuth: () => {
    if (!isSupabaseConfigured) {
      set({
        user: null,
        session: null,
        identities: [],
        isLoading: false,
        isInitialized: true,
        authError: 'Supabase credentials are missing. Check your .env.local configuration.',
      });
      return () => {};
    }

    let isDisposed = false;
    let isRestoring = true;

    const applyAuthenticatedSession = async (
      nextSession: Session,
      options?: { preserveExistingProfile?: boolean; isRecovery?: boolean }
    ) => {
      if (isDisposed) return;

      const syncId = ++authSyncSequence;
      const previousUserId = get().session?.user.id ?? get().user?.id ?? null;
      const nextUserId = nextSession.user.id;
      const userChanged = Boolean(previousUserId && previousUserId !== nextUserId);

      if (userChanged) {
        resetUserScopedStores();
      }

      const existingSameUser =
        !userChanged &&
        options?.preserveExistingProfile &&
        get().user?.id === nextUserId
          ? get().user
          : null;

      const immediate = existingSameUser ?? mapSupabaseUserToProfile(nextSession.user);

      set({
        user: immediate,
        session: nextSession,
        identities: nextSession.user.identities ?? [],
        isLoading: false,
        isInitialized: true,
        isPasswordRecovery: options?.isRecovery ?? get().isPasswordRecovery,
        authError: null,
        sessionExpiredMessage: null,
      });

      const enriched = await fetchDbProfileIfAvailable(nextSession.user);
      if (
        !isDisposed &&
        syncId === authSyncSequence &&
        get().session?.user.id === nextUserId
      ) {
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
            resetUserScopedStores();
            if (!isDisposed) {
              set({
                user: null,
                session: null,
                identities: [],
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
              identities: [],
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
            resetUserScopedStores();
            if (!isDisposed) {
              set({
                user: null,
                session: null,
                identities: [],
                isLoading: false,
                isInitialized: true,
                sessionExpiredMessage: 'Your session has expired. Please sign in again to continue.',
              });
            }
            return;
          }
          activeSession = refreshed.session;
        }

        if (!activeSession?.user) {
          if (!isDisposed) {
            set({
              user: null,
              session: null,
              identities: [],
              isLoading: false,
              isInitialized: true,
            });
          }
          return;
        }

        await applyAuthenticatedSession(activeSession, {
          preserveExistingProfile: true,
        });
      } catch (err) {
        const mapped = mapSupabaseAuthError(err);
        if (!isDisposed) {
          set({
            user: null,
            session: null,
            identities: [],
            isLoading: false,
            isInitialized: true,
            authError: mapped.message,
            sessionExpiredMessage: mapped.isExpiredSession ? mapped.message : null,
          });
        }
      } finally {
        isRestoring = false;
      }
    };

    void restoreSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (isDisposed) return;

      if (event === 'INITIAL_SESSION' && isRestoring) {
        // Let restoreSession finish expiry checks before flipping isInitialized
        return;
      }

      if (event === 'SIGNED_OUT') {
        authSyncSequence++;
        const hadActiveSession = Boolean(get().session || get().user);
        const manualLogout = isExplicitSignOut;
        isExplicitSignOut = false;

        resetUserScopedStores();

        set({
          user: null,
          session: null,
          identities: [],
          isLoading: false,
          isInitialized: true,
          isPasswordRecovery: false,
          authError: null,
          sessionExpiredMessage:
            !manualLogout && hadActiveSession
              ? 'Your session has expired. Please sign in again to continue.'
              : null,
        });
        return;
      }

      if (event === 'TOKEN_REFRESHED' && !nextSession) {
        authSyncSequence++;
        resetUserScopedStores();
        set({
          user: null,
          session: null,
          identities: [],
          isLoading: false,
          isInitialized: true,
          isPasswordRecovery: false,
          sessionExpiredMessage: 'Your session has expired. Please sign in again to continue.',
        });
        return;
      }

      if (nextSession?.user) {
        const currentSession = get().session;
        const sameAccessToken =
          currentSession?.access_token === nextSession.access_token &&
          currentSession?.user.id === nextSession.user.id &&
          get().isInitialized;

        if (event === 'INITIAL_SESSION' && sameAccessToken) {
          return;
        }

        void applyAuthenticatedSession(nextSession, {
          preserveExistingProfile:
            event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION',
          isRecovery: event === 'PASSWORD_RECOVERY' ? true : undefined,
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
      const msg =
        'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.';
      set({ authError: msg });
      return { needsEmailVerification: false, error: msg };
    }

    set({ authError: null, authSuccessMessage: null, sessionExpiredMessage: null });

    const trimmedEmail = email.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanDisplayName = displayName.trim() || cleanUsername;
    const avatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanUsername)}`;
    const defaultBio = `Tuned to ${favoriteMood} frequencies. Connected on VibeRoom.`;
    const emailRedirectTo = buildAuthRedirectUrl(getAppOrigin(), '/auth/callback');

    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo,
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
        if (mapped.isRateLimit) {
          startCooldown(
            buildCooldownKey('signup_verify', trimmedEmail),
            mapped.retryAfterSeconds ?? DEFAULT_VERIFICATION_COOLDOWN_SECONDS
          );
        }
        set({ authError: mapped.message });
        return { needsEmailVerification: false, error: mapped.message };
      }

      // Supabase returns empty identities array when email enumeration protection hides duplicate registration
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        const existingMsg =
          'An account with this email already exists. Try signing in using your original method, then link Google in your Profile.';
        set({ authError: existingMsg });
        return { needsEmailVerification: false, error: existingMsg };
      }

      // Email confirmation is enabled: user exists, session is null until link is clicked
      if (data.user && !data.session) {
        startCooldown(
          buildCooldownKey('signup_verify', trimmedEmail),
          DEFAULT_VERIFICATION_COOLDOWN_SECONDS
        );
        return { needsEmailVerification: true, error: null };
      }

      if (data.session?.user) {
        const previousUserId = get().session?.user.id ?? get().user?.id;
        if (previousUserId && previousUserId !== data.session.user.id) {
          resetUserScopedStores();
        }
        const profile = await fetchDbProfileIfAvailable(data.session.user);
        set({
          user: profile,
          session: data.session,
          identities: data.session.user.identities ?? [],
          isLoading: false,
          isInitialized: true,
          authError: null,
          authSuccessMessage: 'Login successful. Welcome to VibeRoom.',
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
      const msg =
        'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.';
      set({ authError: msg });
      return { error: msg, emailNotConfirmed: false };
    }

    set({ authError: null, authSuccessMessage: null, sessionExpiredMessage: null });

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
        const previousUserId = get().session?.user.id ?? get().user?.id;
        if (previousUserId && previousUserId !== data.session.user.id) {
          resetUserScopedStores();
        }
        const syncId = ++authSyncSequence;
        const profile = await fetchDbProfileIfAvailable(data.session.user);
        if (syncId === authSyncSequence) {
          set({
            user: profile,
            session: data.session,
            identities: data.session.user.identities ?? [],
            isLoading: false,
            isInitialized: true,
            isPasswordRecovery: false,
            authError: null,
            authSuccessMessage: 'Login successful. Welcome to VibeRoom.',
            sessionExpiredMessage: null,
          });
        }
      }

      return { error: null, emailNotConfirmed: false };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      set({ authError: mapped.message });
      return { error: mapped.message, emailNotConfirmed: mapped.emailNotConfirmed };
    }
  },

  signInWithGoogle: async (options) => {
    if (!isSupabaseConfigured) {
      const msg =
        'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.';
      set({ authError: msg });
      return { error: msg };
    }

    set({ authError: null, authSuccessMessage: null, sessionExpiredMessage: null });

    const safeNext = sanitizeRedirectPath(options?.nextPath, '/');
    const redirectTo = buildAuthRedirectUrl(getAppOrigin(), '/auth/callback', safeNext);

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        set({ authError: mapped.message });
        return { error: mapped.message };
      }

      return { error: null };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      set({ authError: mapped.message });
      return { error: mapped.message };
    }
  },

  resendVerificationEmail: async (email) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    const trimmedEmail = email.trim();
    const cooldownKey = buildCooldownKey('signup_verify', trimmedEmail);
    const remaining = getCooldownRemainingSeconds(cooldownKey);
    if (remaining > 0) {
      return {
        error: `Please wait ${remaining} seconds before requesting another verification email.`,
        retryAfterSeconds: remaining,
      };
    }

    const normalized = trimmedEmail.toLowerCase();
    const existing = inFlightResendRequests.get(normalized);
    if (existing) {
      return existing;
    }

    const request = (async (): Promise<ResendResult> => {
      try {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: trimmedEmail,
          options: {
            emailRedirectTo: buildAuthRedirectUrl(getAppOrigin(), '/auth/callback'),
          },
        });

        if (error) {
          const mapped = mapSupabaseAuthError(error);
          if (mapped.isRateLimit) {
            const wait = startCooldown(
              cooldownKey,
              mapped.retryAfterSeconds ?? DEFAULT_VERIFICATION_COOLDOWN_SECONDS
            );
            return { error: mapped.message, retryAfterSeconds: wait };
          }
          return { error: mapped.message };
        }

        const wait = startCooldown(cooldownKey, DEFAULT_VERIFICATION_COOLDOWN_SECONDS);
        return { error: null, retryAfterSeconds: wait };
      } catch (err) {
        const mapped = mapSupabaseAuthError(err);
        return { error: mapped.message };
      } finally {
        inFlightResendRequests.delete(normalized);
      }
    })();

    inFlightResendRequests.set(normalized, request);
    return request;
  },

  sendPasswordResetEmail: async (email) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    const trimmedEmail = email.trim();
    const cooldownKey = buildCooldownKey('password_reset', trimmedEmail);
    const remaining = getCooldownRemainingSeconds(cooldownKey);
    if (remaining > 0) {
      return {
        error: `Please wait ${remaining} seconds before requesting another password reset email.`,
        retryAfterSeconds: remaining,
      };
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: buildAuthRedirectUrl(getAppOrigin(), '/auth/callback', '/reset-password'),
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        if (mapped.isRateLimit) {
          const wait = startCooldown(
            cooldownKey,
            mapped.retryAfterSeconds ?? DEFAULT_VERIFICATION_COOLDOWN_SECONDS
          );
          return { error: mapped.message, retryAfterSeconds: wait };
        }
        return { error: mapped.message };
      }

      const wait = startCooldown(cooldownKey, DEFAULT_VERIFICATION_COOLDOWN_SECONDS);
      return { error: null, retryAfterSeconds: wait };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      return { error: mapped.message };
    }
  },

  completePasswordReset: async (newPassword) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    try {
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error);
        return { error: mapped.message };
      }

      if (data.user) {
        const profile = await fetchDbProfileIfAvailable(data.user);
        set({
          user: profile,
          identities: data.user.identities ?? get().identities,
          isPasswordRecovery: false,
          authError: null,
          authSuccessMessage: 'Password updated successfully.',
        });
      } else {
        set({
          isPasswordRecovery: false,
          authError: null,
          authSuccessMessage: 'Password updated successfully.',
        });
      }

      return { error: null };
    } catch (err) {
      const mapped = mapSupabaseAuthError(err);
      return { error: mapped.message };
    }
  },

  loadIdentities: async () => {
    if (!isSupabaseConfigured || !get().session) {
      return [];
    }

    try {
      const { data, error } = await supabase.auth.getUserIdentities();
      if (error || !data?.identities) {
        return get().identities;
      }
      set({ identities: data.identities });
      return data.identities;
    } catch {
      return get().identities;
    }
  },

  linkGoogleAccount: async (nextPath = '/profile') => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured.' };
    }

    const activeSession = get().session;
    if (!activeSession?.user) {
      return { error: 'You must be signed in before linking a Google account.' };
    }

    try {
      const redirectTo = buildAuthRedirectUrl(
        getAppOrigin(),
        '/auth/callback',
        sanitizeRedirectPath(nextPath, '/profile')
      );

      const { error } = await supabase.auth.linkIdentity({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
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

  unlinkIdentityAccount: async (identityId) => {
    if (!isSupabaseConfigured || !get().session) {
      return { error: 'You must be signed in to manage linked sign-in methods.' };
    }

    try {
      const { data, error: listErr } = await supabase.auth.getUserIdentities();
      if (listErr) {
        return { error: mapSupabaseAuthError(listErr).message };
      }

      const identities = data?.identities ?? [];
      if (identities.length <= 1) {
        return {
          error: 'You must keep at least one active sign-in method on your account.',
        };
      }

      const target = identities.find((id) => id.identity_id === identityId);
      if (!target) {
        return { error: 'Sign-in method not found on your account.' };
      }

      const { error: unlinkErr } = await supabase.auth.unlinkIdentity(target);
      if (unlinkErr) {
        return { error: mapSupabaseAuthError(unlinkErr).message };
      }

      const refreshed = await get().loadIdentities();
      set({
        identities: refreshed,
        authSuccessMessage: 'Sign-in method disconnected from your account.',
      });
      return { error: null };
    } catch (err) {
      return { error: mapSupabaseAuthError(err).message };
    }
  },

  logout: async () => {
    isExplicitSignOut = true;
    authSyncSequence++;
    resetUserScopedStores();

    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
    } finally {
      set({
        user: null,
        session: null,
        identities: [],
        isLoading: false,
        isPasswordRecovery: false,
        authError: null,
        authSuccessMessage: null,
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

      const { data: authData, error: authUpdateErr } = await supabase.auth.updateUser({
        data: updates,
      });

      if (authUpdateErr) {
        const mapped = mapSupabaseAuthError(authUpdateErr);
        if (mapped.isExpiredSession) {
          await supabase.auth.signOut({ scope: 'local' });
          resetUserScopedStores();
          set({
            user: null,
            session: null,
            identities: [],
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
