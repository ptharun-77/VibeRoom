import { supabase, isSupabaseConfigured } from './supabase';
import type { MoodType, UserProfile } from '../types';

export const PROFILE_SELECT_COLUMNS =
  'id, username, display_name, avatar_url, bio, favorite_mood, created_at';

export type ProfileUpdateInput = Partial<
  Pick<UserProfile, 'display_name' | 'avatar_url' | 'bio' | 'favorite_mood'>
>;

interface DbErrorLike {
  code?: string;
  message?: string;
}

export function isMissingProfilesTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as DbErrorLike;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    msg.includes('relation "public.profiles" does not exist') ||
    msg.includes("could not find the table 'public.profiles'")
  );
}

function mapProfileDbError(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'Unable to update profile in database.';
  }
  const err = error as DbErrorLike;
  const msg = (err.message || '').toLowerCase();

  if (err.code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
    return 'Permission denied: you can only modify your own profile.';
  }
  if (err.code === '23514' || msg.includes('check constraint')) {
    if (msg.includes('bio')) {
      return 'Bio must be 500 characters or fewer.';
    }
    if (msg.includes('display_name')) {
      return 'Display name must be between 1 and 100 characters.';
    }
    if (msg.includes('avatar_url')) {
      return 'Avatar URL must be a valid http(s) URL.';
    }
    if (msg.includes('favorite_mood')) {
      return 'Invalid mood selection.';
    }
    return 'Profile fields failed database validation.';
  }
  if (err.code === '23505' || msg.includes('unique')) {
    return 'That username is already taken.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error: unable to reach VibeRoom database.';
  }

  return err.message || 'Unable to save profile changes.';
}

export async function getProfileById(userId: string): Promise<{
  profile: UserProfile | null;
  tableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { profile: null, tableMissing: true, error: 'Supabase is not configured.' };
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT_COLUMNS)
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      if (isMissingProfilesTableError(error)) {
        return { profile: null, tableMissing: true, error: null };
      }
      return { profile: null, tableMissing: false, error: mapProfileDbError(error) };
    }

    if (!data) {
      return { profile: null, tableMissing: false, error: null };
    }

    const row = data as {
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      bio: string | null;
      favorite_mood: MoodType | null;
      created_at: string;
    };

    return {
      profile: {
        id: row.id,
        username: row.username,
        display_name: row.display_name,
        avatar_url: row.avatar_url || undefined,
        bio: row.bio || undefined,
        favorite_mood: row.favorite_mood || 'chill',
        created_at: row.created_at,
      },
      tableMissing: false,
      error: null,
    };
  } catch (err) {
    return { profile: null, tableMissing: false, error: mapProfileDbError(err) };
  }
}

export async function updateOwnProfile(
  userId: string,
  updates: ProfileUpdateInput
): Promise<{
  profile: UserProfile | null;
  tableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return { profile: null, tableMissing: true, error: 'Supabase is not configured.' };
  }

  const sanitizedUpdates: Record<string, unknown> = {};
  if (typeof updates.display_name === 'string') {
    const trimmed = updates.display_name.trim();
    if (!trimmed) {
      return { profile: null, tableMissing: false, error: 'Display name cannot be empty.' };
    }
    sanitizedUpdates.display_name = trimmed;
  }
  if (typeof updates.bio === 'string') {
    if (updates.bio.length > 500) {
      return { profile: null, tableMissing: false, error: 'Bio must be 500 characters or fewer.' };
    }
    sanitizedUpdates.bio = updates.bio;
  }
  if (typeof updates.avatar_url === 'string') {
    sanitizedUpdates.avatar_url = updates.avatar_url.trim();
  }
  if (updates.favorite_mood) {
    sanitizedUpdates.favorite_mood = updates.favorite_mood;
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .update(sanitizedUpdates)
      .eq('id', userId)
      .select(PROFILE_SELECT_COLUMNS)
      .maybeSingle();

    if (error) {
      if (isMissingProfilesTableError(error)) {
        return { profile: null, tableMissing: true, error: null };
      }
      return { profile: null, tableMissing: false, error: mapProfileDbError(error) };
    }

    if (!data) {
      return {
        profile: null,
        tableMissing: false,
        error: 'Profile row not found or update was rejected by row-level security.',
      };
    }

    const row = data as {
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      bio: string | null;
      favorite_mood: MoodType | null;
      created_at: string;
    };

    return {
      profile: {
        id: row.id,
        username: row.username,
        display_name: row.display_name,
        avatar_url: row.avatar_url || undefined,
        bio: row.bio || undefined,
        favorite_mood: row.favorite_mood || 'chill',
        created_at: row.created_at,
      },
      tableMissing: false,
      error: null,
    };
  } catch (err) {
    return { profile: null, tableMissing: false, error: mapProfileDbError(err) };
  }
}
