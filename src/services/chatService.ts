import { supabase, isSupabaseConfigured } from './supabase';
import type { ChatMessage, MoodType, UserProfile } from '../types';

export const STAGE_REACTION_EMOJIS = ['❤️', '🔥', '🎧', '😌', '🙌'] as const;
export const PICKER_EMOJIS = [
  '❤️',
  '🔥',
  '🎧',
  '😌',
  '🙌',
  '🎵',
  '🎶',
  '✨',
  '👏',
  '🥳',
  '💯',
  '🤩',
  '😎',
  '💜',
  '💚',
] as const;

const STAGE_REACTION_SET: ReadonlySet<string> = new Set(STAGE_REACTION_EMOJIS);

const VALID_MOODS: ReadonlySet<MoodType> = new Set([
  'happy',
  'chill',
  'focus',
  'energetic',
  'relaxed',
]);

const MESSAGE_SELECT = `
  id,
  room_id,
  user_id,
  content,
  created_at,
  profile:profiles!messages_user_id_fkey (
    id,
    username,
    display_name,
    avatar_url,
    bio,
    favorite_mood,
    created_at
  )
`;

export interface RawMessageProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  favorite_mood: string | null;
  created_at: string;
}

export interface RawMessageRow {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profile?: RawMessageProfile | RawMessageProfile[] | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function mapProfileRow(row: RawMessageProfile | null): UserProfile | undefined {
  if (!row) return undefined;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url ?? undefined,
    bio: row.bio ?? undefined,
    favorite_mood:
      row.favorite_mood && VALID_MOODS.has(row.favorite_mood as MoodType)
        ? (row.favorite_mood as MoodType)
        : 'chill',
    created_at: row.created_at,
  };
}

export function mapMessageRow(row: RawMessageRow): ChatMessage {
  return {
    id: row.id,
    room_id: row.room_id,
    user_id: row.user_id,
    content: row.content,
    created_at: row.created_at,
    profile: mapProfileRow(unwrapSingle(row.profile)),
  };
}

export function isStageEmojiReaction(content: string): boolean {
  return STAGE_REACTION_SET.has(content.trim());
}

export function computeEmojiReactionCounts(
  messages: readonly Pick<ChatMessage, 'content'>[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const msg of messages) {
    const trimmed = msg.content.trim();
    if (STAGE_REACTION_SET.has(trimmed)) {
      counts[trimmed] = (counts[trimmed] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * Deduplicates messages by persisted ID and returns them sorted chronologically ascending.
 */
export function mergeMessagesChronologically(
  existing: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const msg of existing) {
    byId.set(msg.id, msg);
  }
  for (const msg of incoming) {
    const prev = byId.get(msg.id);
    byId.set(msg.id, prev ? { ...prev, ...msg, profile: msg.profile ?? prev.profile } : msg);
  }
  return Array.from(byId.values()).sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
  );
}

export function validateChatMessageContent(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed) {
    return 'Message cannot be empty.';
  }
  if (content.length > 1000) {
    return 'Message must be 1000 characters or fewer.';
  }
  return null;
}

function mapChatDbError(
  error: unknown,
  action: 'load' | 'send' | 'delete'
): string {
  if (!error || typeof error !== 'object') {
    return 'Unable to process chat request.';
  }

  const err = error as { code?: string; message?: string };
  const rawMessage = err.message || '';
  const msg = rawMessage.toLowerCase();

  if (
    err.code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security')
  ) {
    if (msg.includes('permission denied for table messages')) {
      return 'Database permission denied on public.messages. Verify GRANT SELECT, INSERT, DELETE privileges for authenticated users in staging.';
    }
    switch (action) {
      case 'load':
        return 'Join this room as a member to view room chat history.';
      case 'send':
        return 'Permission denied: only signed-in room members can send chat messages.';
      case 'delete':
        return 'Permission denied: only the sender, Host, or DJs can delete this message.';
    }
  }

  if (err.code === '23514' || msg.includes('check constraint')) {
    return 'Message failed validation (must be 1–1000 non-whitespace characters).';
  }

  if (err.code === '23503' || msg.includes('foreign key')) {
    return 'Referenced room or user profile does not exist.';
  }

  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error: unable to reach VibeRoom chat service.';
  }

  return rawMessage || 'Unable to process chat request.';
}

async function requireAuthenticatedSessionUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }
  const { data, error } = await supabase.auth.getSession();
  const authUserId = data.session?.user?.id;
  if (error || !authUserId) {
    throw new Error('You must be signed in to read or send room chat.');
  }
  return authUserId;
}

/**
 * Fetches persisted room chat messages in chronological order (oldest -> newest)
 * with cursor-based pagination for loading older history.
 */
export async function fetchRoomMessages(
  roomId: string,
  options: { limit?: number; beforeCreatedAt?: string } = {}
): Promise<{ messages: ChatMessage[]; hasMoreOlder: boolean }> {
  await requireAuthenticatedSessionUserId();

  const limit = Math.max(1, Math.min(100, options.limit ?? 40));
  let query = supabase
    .from('messages')
    .select(MESSAGE_SELECT)
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (options.beforeCreatedAt) {
    query = query.lt('created_at', options.beforeCreatedAt);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(mapChatDbError(error, 'load'));
  }

  const rawRows = ((data ?? []) as unknown) as RawMessageRow[];
  const hasMoreOlder = rawRows.length > limit;
  const pageRows = rawRows.slice(0, limit).map(mapMessageRow);

  return {
    messages: mergeMessagesChronologically([], pageRows),
    hasMoreOlder,
  };
}

/**
 * Persists a chat message or emoji reaction to public.messages using the active auth session.
 * Never swallows errors or fakes persistence.
 */
export async function sendRoomMessage(
  roomId: string,
  userId: string,
  content: string
): Promise<ChatMessage> {
  const authUserId = await requireAuthenticatedSessionUserId();
  if (authUserId !== userId) {
    throw new Error('Session mismatch: you cannot send messages as another user.');
  }

  const validationErr = validateChatMessageContent(content);
  if (validationErr) {
    throw new Error(validationErr);
  }

  const trimmed = content.trim();
  const { data, error } = await supabase
    .from('messages')
    .insert({
      room_id: roomId,
      user_id: authUserId,
      content: trimmed,
    })
    .select(MESSAGE_SELECT)
    .single();

  if (error || !data) {
    throw new Error(mapChatDbError(error, 'send'));
  }

  return mapMessageRow((data as unknown) as RawMessageRow);
}

/**
 * Deletes a persisted message if authorized by RLS (sender, Host, or DJ).
 */
export async function deleteRoomMessage(
  roomId: string,
  actorUserId: string,
  messageId: string
): Promise<void> {
  const authUserId = await requireAuthenticatedSessionUserId();
  if (authUserId !== actorUserId) {
    throw new Error('Session mismatch while deleting message.');
  }

  const { data, error } = await supabase
    .from('messages')
    .delete()
    .eq('id', messageId)
    .eq('room_id', roomId)
    .select('id');

  if (error) {
    throw new Error(mapChatDbError(error, 'delete'));
  }

  if (!data || data.length === 0) {
    throw new Error(
      'Permission denied or message already deleted.'
    );
  }
}
