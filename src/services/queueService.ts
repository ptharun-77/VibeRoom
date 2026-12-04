import { supabase, isSupabaseConfigured } from './supabase';
import type {
  MoodType,
  QueueItem,
  QueueItemStatus,
  Track,
  UserProfile,
} from '../types';

const VALID_MOODS: ReadonlySet<MoodType> = new Set([
  'happy',
  'chill',
  'focus',
  'energetic',
  'relaxed',
]);

const VALID_QUEUE_STATUSES: ReadonlySet<QueueItemStatus> = new Set([
  'queued',
  'playing',
  'played',
]);

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const HTTP_URL_REGEX = /^https?:\/\/\S+/i;

const TRACK_SELECT = `
  id,
  provider,
  provider_item_id,
  title,
  artist,
  album,
  language,
  duration_seconds,
  artwork_url,
  audio_url,
  genre,
  mood,
  created_at
`;

const ROOM_QUEUE_SELECT = `
  id,
  room_id,
  track_id,
  added_by,
  status,
  vote_score,
  vote_count,
  created_at,
  track:tracks (
    id,
    provider,
    provider_item_id,
    title,
    artist,
    album,
    language,
    duration_seconds,
    artwork_url,
    audio_url,
    genre,
    mood,
    created_at
  ),
  added_by_profile:profiles!room_queue_added_by_fkey (
    id,
    username,
    display_name,
    avatar_url,
    bio,
    favorite_mood,
    created_at
  )
`;

export interface RawTrackRecord {
  id: string;
  provider: 'youtube' | 'jamendo' | 'local';
  provider_item_id: string;
  title: string;
  artist: string;
  album: string | null;
  language: string | null;
  duration_seconds: number;
  artwork_url: string;
  audio_url: string | null;
  genre: string;
  mood: string;
  created_at: string;
}

export interface RawProfileRecord {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  favorite_mood: string | null;
  created_at: string;
}

export interface RawQueueItemRecord {
  id: string;
  room_id: string;
  track_id: string;
  added_by: string;
  status: string;
  vote_score: number;
  vote_count: number;
  created_at: string;
  track?: RawTrackRecord | RawTrackRecord[] | null;
  added_by_profile?: RawProfileRecord | RawProfileRecord[] | null;
}

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function mapTrackRowToTrack(row: RawTrackRecord): Track {
  const safeMood: MoodType = VALID_MOODS.has(row.mood as MoodType)
    ? (row.mood as MoodType)
    : 'chill';
  const isYouTube = row.provider === 'youtube';

  return {
    id: row.id,
    provider: row.provider,
    provider_item_id: row.provider_item_id,
    title: row.title,
    artist: row.artist,
    album: row.album ?? undefined,
    language: row.language ?? undefined,
    duration_seconds: row.duration_seconds,
    duration: row.duration_seconds,
    artwork_url: row.artwork_url,
    cover_url: row.artwork_url,
    audio_url: isYouTube ? null : row.audio_url,
    genre: row.genre,
    mood: safeMood,
    created_at: row.created_at,
    videoId: isYouTube ? row.provider_item_id : undefined,
  };
}

function mapProfileRecord(row: RawProfileRecord | null): UserProfile | undefined {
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

export function mapQueueItemRow(
  row: RawQueueItemRecord,
  myVotesByQueueItemId: ReadonlyMap<string, 1 | -1> = new Map()
): QueueItem {
  const trackRow = unwrapRelation(row.track);
  const profileRow = unwrapRelation(row.added_by_profile);
  const myVote = myVotesByQueueItemId.get(row.id);

  return {
    id: row.id,
    room_id: row.room_id,
    track_id: row.track_id,
    added_by: row.added_by,
    status: VALID_QUEUE_STATUSES.has(row.status as QueueItemStatus)
      ? (row.status as QueueItemStatus)
      : 'queued',
    vote_score: Number(row.vote_score ?? 0),
    vote_count: Math.max(0, Number(row.vote_count ?? 0)),
    created_at: row.created_at,
    track: trackRow ? mapTrackRowToTrack(trackRow) : undefined,
    added_by_profile: mapProfileRecord(profileRow),
    has_voted: myVote === 1 || myVote === -1,
    my_vote_value: myVote,
  };
}

export function sortQueueItems(items: QueueItem[]): QueueItem[] {
  return [...items].sort(
    (a, b) =>
      b.vote_score - a.vote_score || a.created_at.localeCompare(b.created_at)
  );
}

export type VoteMutationAction = 'insert' | 'update' | 'delete';

export function computeVoteMutation(
  currentVote: 1 | -1 | undefined,
  requestedVote: 1 | -1
): { action: VoteMutationAction; nextVote: 1 | -1 | undefined } {
  if (currentVote === undefined) {
    return { action: 'insert', nextVote: requestedVote };
  }
  if (currentVote === requestedVote) {
    return { action: 'delete', nextVote: undefined };
  }
  return { action: 'update', nextVote: requestedVote };
}

export interface NormalizedTrackInsert {
  id: string;
  provider: 'youtube' | 'jamendo' | 'local';
  provider_item_id: string;
  title: string;
  artist: string;
  album: string | null;
  language: string;
  duration_seconds: number;
  artwork_url: string;
  audio_url: string | null;
  genre: string;
  mood: MoodType;
}

export function prepareTrackForInsert(track: Track): NormalizedTrackInsert {
  const provider = track.provider;
  if (provider !== 'youtube' && provider !== 'jamendo' && provider !== 'local') {
    throw new Error('Unsupported track provider.');
  }

  const providerItemId = (
    track.provider_item_id ||
    track.videoId ||
    track.id.replace(/^(youtube|jamendo|local):/, '')
  ).trim();

  if (!providerItemId) {
    throw new Error('Track identifier is missing.');
  }

  if (provider === 'youtube' && !YOUTUBE_ID_REGEX.test(providerItemId)) {
    throw new Error('Invalid YouTube video identifier (must be 11 valid characters).');
  }

  const title = track.title.trim().slice(0, 250);
  if (!title) {
    throw new Error('Track title is required.');
  }

  const artist = (track.artist || 'Unknown Artist').trim().slice(0, 150);
  if (!artist) {
    throw new Error('Track artist is required.');
  }

  const rawDuration = Number(track.duration_seconds ?? track.duration ?? 180);
  const durationSeconds = Math.max(
    5,
    Math.min(86400, Number.isFinite(rawDuration) ? Math.round(rawDuration) : 180)
  );

  const artworkUrl = (track.artwork_url || track.cover_url || '').trim();
  if (!HTTP_URL_REGEX.test(artworkUrl)) {
    throw new Error('Track artwork URL must be a valid http(s) URL.');
  }

  const audioUrl =
    provider === 'youtube'
      ? null
      : (track.audio_url || '').trim() || null;

  if (provider !== 'youtube' && (!audioUrl || !HTTP_URL_REGEX.test(audioUrl))) {
    throw new Error('Non-YouTube tracks require a valid http(s) audio_url.');
  }

  const mood: MoodType = VALID_MOODS.has(track.mood) ? track.mood : 'chill';
  const genre = (track.genre || (provider === 'youtube' ? 'YouTube' : 'Tamil Melody'))
    .trim()
    .slice(0, 100);
  const album = track.album ? track.album.trim().slice(0, 200) : null;
  const language = (track.language || 'Tamil').trim().slice(0, 50);

  const normalizedId =
    track.id && track.id.trim()
      ? track.id.trim()
      : `${provider}:${providerItemId}`;

  return {
    id: normalizedId,
    provider,
    provider_item_id: providerItemId,
    title,
    artist,
    album,
    language,
    duration_seconds: durationSeconds,
    artwork_url: artworkUrl,
    audio_url: audioUrl,
    genre: genre || 'Music',
    mood,
  };
}

function mapQueueDbError(
  error: unknown,
  action: 'load' | 'track' | 'add' | 'vote' | 'status' | 'remove'
): string {
  if (!error || typeof error !== 'object') {
    return 'Unable to complete queue operation.';
  }

  const err = error as { code?: string; message?: string };
  const rawMessage = err.message || '';
  const msg = rawMessage.toLowerCase();

  if (err.code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    if (msg.includes('permission denied for table tracks')) {
      return 'Database permission denied on public.tracks. Verify GRANT SELECT, INSERT privileges in staging.';
    }
    if (msg.includes('permission denied for table room_queue')) {
      return 'Database permission denied on public.room_queue. Verify GRANT SELECT, INSERT, UPDATE, DELETE privileges in staging.';
    }
    if (msg.includes('permission denied for table votes')) {
      return 'Database permission denied on public.votes. Verify GRANT SELECT, INSERT, UPDATE, DELETE privileges in staging.';
    }
    switch (action) {
      case 'load':
        return 'Join this room as a member to view the live queue and vote counts.';
      case 'track':
        return 'Permission denied while saving track metadata to the catalog.';
      case 'add':
        return 'Only active room members can suggest tracks to this queue.';
      case 'vote':
        return 'Only active room members can vote on queued tracks.';
      case 'status':
        return 'Only the Room Host or designated DJs can update queue track status.';
      case 'remove':
        return 'Only the track submitter, Room Host, or designated DJs can remove this queue item.';
    }
  }

  if (err.code === '23505' || msg.includes('duplicate key')) {
    return action === 'vote'
      ? 'Duplicate vote prevented by database constraint.'
      : 'This item already exists in the database.';
  }

  if (err.code === '23514' || msg.includes('check constraint')) {
    return 'Track or queue entry failed database validation rules.';
  }

  if (err.code === '23503' || msg.includes('foreign key')) {
    return 'Referenced room, track, or user profile could not be found.';
  }

  if (msg.includes('active room member')) {
    return 'You must be an active room member to vote or suggest tracks.';
  }

  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error: unable to reach VibeRoom database.';
  }

  return rawMessage || 'Unable to complete queue operation.';
}

async function requireAuthenticatedUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }
  const { data, error } = await supabase.auth.getSession();
  const authUserId = data.session?.user?.id;
  if (error || !authUserId) {
    throw new Error('You must be signed in to access or modify the room queue.');
  }
  return authUserId;
}

/**
 * Ensures a Track exists in public.tracks using check-then-insert (since tracks has INSERT RLS, no UPDATE RLS).
 */
export async function ensureTrackInDatabase(track: Track): Promise<Track> {
  await requireAuthenticatedUserId();
  const normalized = prepareTrackForInsert(track);

  const { data: existingRow, error: selectErr } = await supabase
    .from('tracks')
    .select(TRACK_SELECT)
    .eq('provider', normalized.provider)
    .eq('provider_item_id', normalized.provider_item_id)
    .maybeSingle();

  if (selectErr) {
    throw new Error(mapQueueDbError(selectErr, 'track'));
  }

  if (existingRow) {
    return mapTrackRowToTrack((existingRow as unknown) as RawTrackRecord);
  }

  const { data: insertedRow, error: insertErr } = await supabase
    .from('tracks')
    .insert(normalized)
    .select(TRACK_SELECT)
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      const { data: raceRow, error: raceErr } = await supabase
        .from('tracks')
        .select(TRACK_SELECT)
        .eq('provider', normalized.provider)
        .eq('provider_item_id', normalized.provider_item_id)
        .maybeSingle();

      if (!raceErr && raceRow) {
        return mapTrackRowToTrack((raceRow as unknown) as RawTrackRecord);
      }
    }
    throw new Error(mapQueueDbError(insertErr, 'track'));
  }

  if (!insertedRow) {
    throw new Error('Track persistence could not be verified.');
  }

  return mapTrackRowToTrack((insertedRow as unknown) as RawTrackRecord);
}

/**
 * Fetches persisted queued tracks for a room along with the signed-in user's votes.
 * Sorted by net vote_score descending, then FIFO created_at ascending.
 */
export async function fetchRoomQueue(
  roomId: string,
  userId?: string
): Promise<QueueItem[]> {
  const authUserId = await requireAuthenticatedUserId();
  if (userId && userId !== authUserId) {
    throw new Error('Session mismatch while loading room queue.');
  }

  const [queueRes, votesRes] = await Promise.all([
    supabase
      .from('room_queue')
      .select(ROOM_QUEUE_SELECT)
      .eq('room_id', roomId)
      .eq('status', 'queued')
      .order('vote_score', { ascending: false })
      .order('created_at', { ascending: true }),
    supabase
      .from('votes')
      .select('queue_item_id, vote_value')
      .eq('room_id', roomId)
      .eq('user_id', authUserId),
  ]);

  if (queueRes.error) {
    throw new Error(mapQueueDbError(queueRes.error, 'load'));
  }

  if (votesRes.error) {
    throw new Error(mapQueueDbError(votesRes.error, 'vote'));
  }

  const myVotes = new Map<string, 1 | -1>();
  for (const row of votesRes.data ?? []) {
    const v = row as { queue_item_id: string; vote_value: number };
    if (v.vote_value === 1 || v.vote_value === -1) {
      myVotes.set(v.queue_item_id, v.vote_value);
    }
  }

  const queueRows = ((queueRes.data ?? []) as unknown) as RawQueueItemRecord[];
  const mapped = queueRows.map((row) => mapQueueItemRow(row, myVotes));
  return sortQueueItems(mapped);
}

/**
 * Persists track metadata if needed and adds the track to public.room_queue.
 * Initial vote_score/vote_count are inserted as 0 (per RLS) and incremented atomically by DB triggers.
 */
export async function addTrackToQueue(
  roomId: string,
  userId: string,
  track: Track
): Promise<{ queue: QueueItem[]; addedItem: QueueItem | null }> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== userId) {
    throw new Error('Session mismatch: you can only suggest tracks for your own account.');
  }

  const persistedTrack = await ensureTrackInDatabase(track);

  const { data: duplicateRows, error: dupCheckErr } = await supabase
    .from('room_queue')
    .select('id')
    .eq('room_id', roomId)
    .eq('track_id', persistedTrack.id)
    .eq('status', 'queued')
    .limit(1);

  if (dupCheckErr) {
    throw new Error(mapQueueDbError(dupCheckErr, 'add'));
  }

  if (duplicateRows && duplicateRows.length > 0) {
    throw new Error('This track is already in the active queue. Vote on it instead!');
  }

  const { data: insertedRow, error: insertErr } = await supabase
    .from('room_queue')
    .insert({
      room_id: roomId,
      track_id: persistedTrack.id,
      added_by: authUserId,
      status: 'queued',
      vote_score: 0,
      vote_count: 0,
    })
    .select('id')
    .single();

  if (insertErr) {
    throw new Error(mapQueueDbError(insertErr, 'add'));
  }

  if (!insertedRow) {
    throw new Error('Queue track insertion could not be verified.');
  }

  const queue = await fetchRoomQueue(roomId, authUserId);
  const insertedId = (insertedRow as { id: string }).id;
  const addedItem = queue.find((item) => item.id === insertedId) || null;

  return { queue, addedItem };
}

/**
 * Casts (+1 / -1), changes (+1 <-> -1), or retracts a vote in public.votes.
 * Database triggers (enforce_vote_integrity & update_queue_vote_count) maintain vote_score and vote_count.
 */
export async function voteOnQueueItem(
  roomId: string,
  queueItemId: string,
  userId: string,
  requestedVote: 1 | -1
): Promise<{ queue: QueueItem[]; action: VoteMutationAction }> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== userId) {
    throw new Error('Session mismatch: you can only vote with your own account.');
  }

  if (requestedVote !== 1 && requestedVote !== -1) {
    throw new Error('Vote value must be +1 or -1.');
  }

  const { data: existingVoteRow, error: existingErr } = await supabase
    .from('votes')
    .select('id, vote_value')
    .eq('queue_item_id', queueItemId)
    .eq('user_id', authUserId)
    .maybeSingle();

  if (existingErr) {
    throw new Error(mapQueueDbError(existingErr, 'vote'));
  }

  const currentVoteValue =
    existingVoteRow &&
    ((existingVoteRow as { vote_value: number }).vote_value === 1 ||
      (existingVoteRow as { vote_value: number }).vote_value === -1)
      ? ((existingVoteRow as { vote_value: 1 | -1 }).vote_value)
      : undefined;

  const { action } = computeVoteMutation(currentVoteValue, requestedVote);

  if (action === 'insert') {
    const { data: insertedVote, error: insertErr } = await supabase
      .from('votes')
      .insert({
        queue_item_id: queueItemId,
        user_id: authUserId,
        room_id: roomId,
        vote_value: requestedVote,
      })
      .select('id')
      .single();

    if (insertErr) {
      if (insertErr.code === '23505') {
        const refreshed = await fetchRoomQueue(roomId, authUserId);
        return { queue: refreshed, action: 'insert' };
      }
      throw new Error(mapQueueDbError(insertErr, 'vote'));
    }

    if (!insertedVote) {
      throw new Error('Vote insert could not be verified.');
    }
  } else if (action === 'update') {
    const { data: updatedRows, error: updateErr } = await supabase
      .from('votes')
      .update({ vote_value: requestedVote })
      .eq('queue_item_id', queueItemId)
      .eq('user_id', authUserId)
      .select('id, vote_value');

    if (updateErr) {
      throw new Error(mapQueueDbError(updateErr, 'vote'));
    }

    if (!updatedRows || updatedRows.length === 0) {
      throw new Error('Vote change could not be verified.');
    }
  } else {
    const { data: deletedRows, error: deleteErr } = await supabase
      .from('votes')
      .delete()
      .eq('queue_item_id', queueItemId)
      .eq('user_id', authUserId)
      .select('id');

    if (deleteErr) {
      throw new Error(mapQueueDbError(deleteErr, 'vote'));
    }

    if (!deletedRows || deletedRows.length === 0) {
      throw new Error('Vote removal could not be verified.');
    }
  }

  const queue = await fetchRoomQueue(roomId, authUserId);
  return { queue, action };
}

/**
 * Updates a queue item's status ('playing', 'played', or 'queued').
 * Restricted to Room Host and DJs by RLS ("Host and DJs can update queue status").
 */
export async function updateQueueItemStatusInDb(
  roomId: string,
  actorUserId: string,
  queueItemId: string,
  status: QueueItemStatus
): Promise<QueueItem[]> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== actorUserId) {
    throw new Error('Session mismatch while updating queue status.');
  }

  const { data: updatedRows, error: updateErr } = await supabase
    .from('room_queue')
    .update({ status })
    .eq('id', queueItemId)
    .eq('room_id', roomId)
    .select('id, status');

  if (updateErr) {
    throw new Error(mapQueueDbError(updateErr, 'status'));
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new Error(
      'Permission denied or queue item missing: only the Room Host or DJs can update queue status.'
    );
  }

  return fetchRoomQueue(roomId, authUserId);
}

/**
 * Removes a queue item from public.room_queue.
 * Restricted to the item submitter, Room Host, or DJs by RLS ("Authorized users can remove queue items").
 */
export async function removeQueueItemFromDb(
  roomId: string,
  actorUserId: string,
  queueItemId: string
): Promise<QueueItem[]> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== actorUserId) {
    throw new Error('Session mismatch while removing queue item.');
  }

  const { data: deletedRows, error: deleteErr } = await supabase
    .from('room_queue')
    .delete()
    .eq('id', queueItemId)
    .eq('room_id', roomId)
    .select('id');

  if (deleteErr) {
    throw new Error(mapQueueDbError(deleteErr, 'remove'));
  }

  if (!deletedRows || deletedRows.length === 0) {
    throw new Error(
      'Permission denied or item already removed: only the submitter, Host, or DJs can delete queue items.'
    );
  }

  return fetchRoomQueue(roomId, authUserId);
}
