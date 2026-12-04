import { supabase, isSupabaseConfigured } from './supabase';
import { mapTrackRowToTrack, type RawTrackRecord } from './queueService';
import type { PlaybackState, RoomMember, RoomRole, Track } from '../types';

export interface PlaybackSnapshot {
  playbackState: PlaybackState;
  track: Track | null;
}

export class PlaybackConflictError extends Error {
  constructor(message = 'Playback state changed by another Host or DJ. Resyncing latest version.') {
    super(message);
    this.name = 'PlaybackConflictError';
  }
}

interface RawPlaybackRow {
  room_id: string;
  track_id: string | null;
  is_playing: boolean;
  position_seconds: number | string;
  version: number | string;
  updated_by: string | null;
  updated_at: string;
  track?: RawTrackRecord | RawTrackRecord[] | null;
}

const PLAYBACK_SELECT = `
  room_id,
  track_id,
  is_playing,
  position_seconds,
  version,
  updated_by,
  updated_at,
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
  )
`;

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

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function mapPlaybackRow(row: RawPlaybackRow): PlaybackSnapshot {
  const trackRow = unwrapSingle(row.track);
  const numericPosition = Number(row.position_seconds ?? 0);
  const numericVersion = Number(row.version ?? 1);

  return {
    playbackState: {
      room_id: row.room_id,
      track_id: row.track_id ?? null,
      is_playing: Boolean(row.is_playing),
      position_seconds:
        Number.isFinite(numericPosition) && numericPosition >= 0
          ? numericPosition
          : 0,
      version:
        Number.isFinite(numericVersion) && numericVersion >= 1
          ? numericVersion
          : 1,
      updated_by: row.updated_by ?? undefined,
      updated_at: row.updated_at,
    },
    track: trackRow ? mapTrackRowToTrack(trackRow) : null,
  };
}

/**
 * Computes the drift-adjusted playback timestamp in seconds from a server PlaybackState snapshot.
 */
export function computeSyncedPositionSeconds(
  state: Pick<PlaybackState, 'is_playing' | 'position_seconds' | 'updated_at'>,
  nowMs = Date.now(),
  maxDurationSeconds?: number
): number {
  const basePosition = Math.max(0, Number(state.position_seconds) || 0);
  if (!state.is_playing) {
    return maxDurationSeconds && maxDurationSeconds > 0
      ? Math.min(maxDurationSeconds, basePosition)
      : basePosition;
  }

  const updatedMs = Date.parse(state.updated_at);
  const elapsedSeconds = Number.isFinite(updatedMs)
    ? Math.max(0, (nowMs - updatedMs) / 1000)
    : 0;

  const computed = basePosition + elapsedSeconds;
  if (maxDurationSeconds && maxDurationSeconds > 0) {
    return Math.min(maxDurationSeconds, computed);
  }
  return computed;
}

/**
 * Returns true if the local player position has drifted beyond the acceptable sync tolerance.
 */
export function shouldResyncPlayerPosition(
  localSeconds: number,
  expectedSeconds: number,
  toleranceSeconds = 1.75
): boolean {
  if (!Number.isFinite(localSeconds) || !Number.isFinite(expectedSeconds)) {
    return false;
  }
  return Math.abs(localSeconds - expectedSeconds) > toleranceSeconds;
}

/**
 * Validates that an incoming Realtime playback_sync broadcast originated from an authorized Host or DJ.
 * Rejects spoofed playback broadcasts sent by Listeners or unknown users.
 */
export function isAuthorizedPlaybackBroadcast(
  snapshot: PlaybackSnapshot | null | undefined,
  members: readonly RoomMember[],
  roomCreatedBy?: string | null
): boolean {
  if (!snapshot?.playbackState?.room_id) {
    return false;
  }

  const senderId = snapshot.playbackState.updated_by;
  if (!senderId) {
    return false;
  }

  if (roomCreatedBy && senderId === roomCreatedBy) {
    return true;
  }

  const senderMember = members.find(
    (m) => m.room_id === snapshot.playbackState.room_id && m.user_id === senderId
  );
  return senderMember?.role === 'host' || senderMember?.role === 'dj';
}

export interface ListenerSyncEvaluationInput {
  canControl: boolean;
  isLocallyPaused: boolean;
  isPlayingAuthoritative: boolean;
  playerState?: number;
  localSeconds: number;
  previousPolledSeconds?: number | null;
  expectedSeconds: number;
  nowMs: number;
  lastCorrectionAtMs: number;
  graceUntilMs: number;
  toleranceSeconds?: number;
  cooldownMs?: number;
}

export interface ListenerSyncEvaluationResult {
  shouldCorrect: boolean;
  targetSeconds: number;
  reason:
    | 'authorized_controller'
    | 'listener_local_pause'
    | 'player_not_active'
    | 'cooldown_or_grace'
    | 'unauthorized_seek'
    | 'drift_exceeded'
    | 'within_tolerance';
}

/**
 * Evaluates whether a Listener's local player position has drifted or jumped due to an unauthorized seek,
 * using grace windows and cooldowns to avoid infinite correction loops and respect local pause state.
 */
export function evaluateListenerSyncCorrection(
  input: ListenerSyncEvaluationInput
): ListenerSyncEvaluationResult {
  const safeExpected = Math.max(
    0,
    Number.isFinite(input.expectedSeconds) ? input.expectedSeconds : 0
  );

  if (input.canControl) {
    return {
      shouldCorrect: false,
      targetSeconds: safeExpected,
      reason: 'authorized_controller',
    };
  }

  if (input.isLocallyPaused) {
    return {
      shouldCorrect: false,
      targetSeconds: safeExpected,
      reason: 'listener_local_pause',
    };
  }

  // Skip while YouTube player is buffering (3) or unstarted (-1)
  if (input.playerState === 3 || input.playerState === -1) {
    return {
      shouldCorrect: false,
      targetSeconds: safeExpected,
      reason: 'player_not_active',
    };
  }

  const cooldownMs = input.cooldownMs ?? 1800;
  if (
    input.nowMs < input.graceUntilMs ||
    input.nowMs - input.lastCorrectionAtMs < cooldownMs
  ) {
    return {
      shouldCorrect: false,
      targetSeconds: safeExpected,
      reason: 'cooldown_or_grace',
    };
  }

  const tolerance = input.toleranceSeconds ?? 2.0;
  const activeThreshold = input.isPlayingAuthoritative
    ? tolerance
    : Math.min(tolerance, 1.25);

  const drift = Math.abs(input.localSeconds - safeExpected);
  const suddenJump =
    input.previousPolledSeconds !== null &&
    input.previousPolledSeconds !== undefined
      ? Math.abs(input.localSeconds - input.previousPolledSeconds)
      : 0;

  if (suddenJump > 2.25 && drift > 1.0) {
    return {
      shouldCorrect: true,
      targetSeconds: safeExpected,
      reason: 'unauthorized_seek',
    };
  }

  if (drift > activeThreshold) {
    return {
      shouldCorrect: true,
      targetSeconds: safeExpected,
      reason: 'drift_exceeded',
    };
  }

  return {
    shouldCorrect: false,
    targetSeconds: safeExpected,
    reason: 'within_tolerance',
  };
}

/**
 * Determines whether a Host/DJ client should lead automatic track advancement on video END,
 * and adds a staggered grace delay for DJs when an active Host exists to prevent race collisions.
 */
export function getAutoAdvanceSchedule(
  role: RoomRole | null,
  members: RoomMember[],
  currentUserId?: string
): { canAdvance: boolean; delayMs: number } {
  if (role !== 'host' && role !== 'dj') {
    return { canAdvance: false, delayMs: 0 };
  }

  if (role === 'host') {
    return { canAdvance: true, delayMs: 0 };
  }

  const hasHostMember = members.some((m) => m.role === 'host');
  const djs = members
    .filter((m) => m.role === 'dj')
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  const djIndex = Math.max(
    0,
    djs.findIndex((d) => d.user_id === currentUserId)
  );

  // Give Host first attempt; stagger DJ fallback by 1.2s + 500ms per DJ rank.
  // Optimistic locking (p_expected_version) guarantees only one update ever commits.
  return {
    canAdvance: true,
    delayMs: hasHostMember ? 1200 + djIndex * 500 : djIndex * 500,
  };
}

function mapPlaybackDbError(error: unknown): string {
  if (!error || typeof error !== 'object') {
    return 'Unable to synchronize room playback state.';
  }

  const err = error as { code?: string; message?: string };
  const rawMessage = err.message || '';
  const msg = rawMessage.toLowerCase();

  if (msg.includes('playback conflict')) {
    return rawMessage;
  }
  if (
    err.code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('only room host')
  ) {
    if (msg.includes('permission denied for table playback_state')) {
      return 'Database permission denied on public.playback_state. Verify GRANT SELECT for authenticated members in staging.';
    }
    return 'Only the Room Host or designated DJs can control synchronized room playback.';
  }
  if (err.code === '23503' || msg.includes('foreign key')) {
    return 'Selected track is not saved in public.tracks yet.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error: unable to reach VibeRoom playback service.';
  }

  return rawMessage || 'Unable to synchronize room playback state.';
}

async function requireAuthenticatedSessionUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }
  const { data, error } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (error || !userId) {
    throw new Error('You must be signed in to sync room playback.');
  }
  return userId;
}

/**
 * Reads the authoritative playback_state row (plus joined track metadata) for a room.
 */
export async function fetchRoomPlaybackState(
  roomId: string
): Promise<PlaybackSnapshot | null> {
  await requireAuthenticatedSessionUserId();

  const { data, error } = await supabase
    .from('playback_state')
    .select(PLAYBACK_SELECT)
    .eq('room_id', roomId)
    .maybeSingle();

  if (error) {
    throw new Error(mapPlaybackDbError(error));
  }

  if (!data) {
    return null;
  }

  return mapPlaybackRow((data as unknown) as RawPlaybackRow);
}

/**
 * Fetches track metadata by ID from public.tracks (used when Realtime playback_state changes track_id).
 */
export async function fetchTrackById(trackId: string): Promise<Track | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('tracks')
    .select(TRACK_SELECT)
    .eq('id', trackId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }
  return mapTrackRowToTrack((data as unknown) as RawTrackRecord);
}

/**
 * Updates playback_state exclusively via the hardened update_playback_state() RPC
 * with optimistic concurrency protection (p_expected_version).
 */
export async function updateRoomPlaybackState(params: {
  roomId: string;
  trackId: string | null;
  isPlaying: boolean;
  positionSeconds: number;
  expectedVersion: number;
}): Promise<PlaybackSnapshot> {
  await requireAuthenticatedSessionUserId();

  const clampedPosition = Number(
    Math.max(0, Number.isFinite(params.positionSeconds) ? params.positionSeconds : 0).toFixed(2)
  );

  const { data, error } = await supabase.rpc('update_playback_state', {
    p_room_id: params.roomId,
    p_track_id: params.trackId,
    p_is_playing: params.isPlaying,
    p_position_seconds: clampedPosition,
    p_expected_version: params.expectedVersion,
  });

  if (error) {
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('playback conflict')) {
      throw new PlaybackConflictError(error.message);
    }
    throw new Error(mapPlaybackDbError(error));
  }

  if (!data) {
    throw new Error('Playback state update returned no data.');
  }

  const rawRow = Array.isArray(data)
    ? ((data[0] as unknown) as RawPlaybackRow)
    : ((data as unknown) as RawPlaybackRow);

  const mapped = mapPlaybackRow(rawRow);
  let resolvedTrack: Track | null = null;
  if (mapped.playbackState.track_id) {
    resolvedTrack = await fetchTrackById(mapped.playbackState.track_id);
  }

  return {
    playbackState: mapped.playbackState,
    track: resolvedTrack,
  };
}
