import { supabase, isSupabaseConfigured } from './supabase';
import type { MoodType, Room, RoomMember, RoomRole, Track, UserProfile } from '../types';
import { generateUniqueId } from '../utils/id';

export const ROOM_GENRES = [
  'Lo-Fi',
  'Synthwave',
  'Tamil Melody',
  'EDM',
  'Ambient',
  'Acoustic',
  'Indie Pop',
  'Coding Focus',
] as const;

export interface CreateRoomInput {
  name: string;
  description: string;
  mood: MoodType;
  genre: string;
  isPrivate?: boolean;
}

export interface RoomFilterOptions {
  search?: string;
  mood?: MoodType | 'all';
  genre?: string;
}

const VALID_MOODS: ReadonlySet<MoodType> = new Set([
  'happy',
  'chill',
  'focus',
  'energetic',
  'relaxed',
]);

// Core projection guaranteed to work with GRANT SELECT on public.rooms + public.profiles
const ROOM_SELECT_CORE = `
  id,
  name,
  description,
  mood,
  genre,
  community_tag,
  is_private,
  created_by,
  current_track_id,
  created_at,
  updated_at,
  host:profiles!rooms_created_by_fkey (
    id,
    username,
    display_name,
    avatar_url,
    bio,
    favorite_mood,
    created_at
  )
`;

// Full projection including current track preview and member count
const ROOM_SELECT_FULL = `
  ${ROOM_SELECT_CORE},
  current_track:tracks!rooms_current_track_id_fkey (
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
  room_members ( count )
`;

interface RawProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  favorite_mood: MoodType | null;
  created_at: string;
}

interface RawTrackRow {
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
  mood: MoodType;
  created_at: string;
}

interface RawRoomRow {
  id: string;
  name: string;
  description: string | null;
  mood: string;
  genre: string;
  community_tag: string | null;
  is_private?: boolean | null;
  created_by: string;
  current_track_id: string | null;
  created_at: string;
  updated_at: string;
  host?: RawProfileRow | RawProfileRow[] | null;
  current_track?: RawTrackRow | RawTrackRow[] | null;
  room_members?: Array<{ count: number }> | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function mapProfileRow(row: RawProfileRow | null): UserProfile | undefined {
  if (!row) return undefined;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url ?? undefined,
    bio: row.bio ?? undefined,
    favorite_mood: row.favorite_mood && VALID_MOODS.has(row.favorite_mood)
      ? row.favorite_mood
      : 'chill',
    created_at: row.created_at,
  };
}

function mapTrackRow(row: RawTrackRow | null): Track | undefined {
  if (!row) return undefined;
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
    audio_url: row.provider === 'youtube' ? null : row.audio_url,
    genre: row.genre,
    mood: VALID_MOODS.has(row.mood) ? row.mood : 'chill',
    created_at: row.created_at,
    videoId: row.provider === 'youtube' ? row.provider_item_id : undefined,
  };
}

export function mapRoomRowToRoom(row: RawRoomRow): Room {
  const host = mapProfileRow(unwrapSingle(row.host));
  const currentTrack = mapTrackRow(unwrapSingle(row.current_track));
  const memberCountValue = Array.isArray(row.room_members) && row.room_members.length > 0
    ? Number(row.room_members[0]?.count ?? 1)
    : undefined;

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    mood: VALID_MOODS.has(row.mood as MoodType) ? (row.mood as MoodType) : 'chill',
    genre: row.genre,
    community_tag: row.community_tag ?? undefined,
    is_private: Boolean(row.is_private),
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    current_track_id: row.current_track_id,
    host,
    current_track: currentTrack,
    member_count: Number.isFinite(memberCountValue) ? memberCountValue : undefined,
  };
}

function isRelationPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42501' &&
    (msg.includes('tracks') || msg.includes('room_members'))
  );
}

function mapRoomDbError(error: unknown, action: 'load' | 'create'): string {
  if (!error || typeof error !== 'object') {
    return action === 'create' ? 'Unable to create room.' : 'Unable to load rooms.';
  }
  const err = error as { code?: string; message?: string };
  const msg = (err.message || '').toLowerCase();

  if (err.code === '42703' || (msg.includes('column') && msg.includes('is_private'))) {
    return 'Private room schema is missing on this database. Apply the Private Rooms SQL migration in staging first.';
  }
  if (err.code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    return action === 'create'
      ? 'Permission denied: you must be signed in with INSERT permissions on rooms to create a room.'
      : 'Permission denied while reading public rooms from the database.';
  }
  if (err.code === '23503' || msg.includes('foreign key')) {
    return 'Your user profile is missing in public.profiles. Ensure Phase 3 profile triggers/backfill have run.';
  }
  if (err.code === '23514' || msg.includes('check constraint')) {
    return 'Room details failed database validation (name must be 3-100 characters, description up to 500 characters).';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error: unable to reach VibeRoom database.';
  }

  return err.message || (action === 'create' ? 'Unable to create room.' : 'Unable to load rooms.');
}

// Temporary note: public.room_members is queried directly from Supabase; no client-side overlay.

const ROOM_MEMBER_SELECT = `
  id,
  room_id,
  user_id,
  role,
  joined_at,
  profile:profiles!room_members_user_id_fkey (
    id,
    username,
    display_name,
    avatar_url,
    bio,
    favorite_mood,
    created_at
  )
`;

export interface RawRoomMemberRow {
  id: string;
  room_id: string;
  user_id: string;
  role: string;
  joined_at: string;
  profile?: RawProfileRow | RawProfileRow[] | null;
}

const VALID_ROLES: ReadonlySet<RoomRole> = new Set(['host', 'dj', 'listener']);

export function mapRoomMemberRow(row: RawRoomMemberRow): RoomMember {
  return {
    id: row.id,
    room_id: row.room_id,
    user_id: row.user_id,
    role: VALID_ROLES.has(row.role as RoomRole) ? (row.role as RoomRole) : 'listener',
    joined_at: row.joined_at,
    profile: mapProfileRow(unwrapSingle(row.profile)),
  };
}

function mapMembershipDbError(
  error: unknown,
  action: 'load' | 'join' | 'leave' | 'role' | 'remove'
): string {
  if (!error || typeof error !== 'object') {
    return 'Unable to update room membership.';
  }

  const err = error as { code?: string; message?: string };
  const rawMessage = err.message || '';
  const msg = rawMessage.toLowerCase();

  if (err.code === '42703' || (msg.includes('column') && msg.includes('is_private'))) {
    return 'Private room schema is missing on this database. Apply the Private Rooms SQL migration in staging first.';
  }
  if (err.code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    if (msg.includes('permission denied for table room_members')) {
      return 'Database permission denied on public.room_members. Verify GRANT SELECT/INSERT/UPDATE/DELETE privileges in staging.';
    }
    switch (action) {
      case 'join':
        return 'Permission denied: authenticated users can only join rooms as listeners.';
      case 'leave':
        return 'Permission denied: only non-host members can leave this room.';
      case 'role':
        return 'Permission denied: only the Room Host can assign or remove DJ privileges.';
      case 'remove':
        return 'Permission denied: only the Room Host can remove non-host members.';
      case 'load':
        return 'Permission denied while reading room participants.';
    }
  }

  if (err.code === '23505' || msg.includes('duplicate key')) {
    return 'You are already a member of this room.';
  }

  if (err.code === '23503' || msg.includes('foreign key')) {
    return 'Room or user profile record could not be found in the database.';
  }

  if (msg.includes('room owner cannot be removed')) {
    return 'The Room Host cannot be removed from their own room.';
  }

  if (msg.includes('room owner cannot be demoted') || msg.includes('invalid role assignment')) {
    return 'Room Host privileges cannot be modified or demoted.';
  }

  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Network error: unable to reach VibeRoom database.';
  }

  return rawMessage || 'Unable to update room membership.';
}

async function requireAuthenticatedUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }
  const { data, error } = await supabase.auth.getSession();
  const authUserId = data.session?.user?.id;
  if (error || !authUserId) {
    throw new Error('You must be signed in to manage room membership.');
  }
  return authUserId;
}

const ROLE_SORT_PRIORITY: Record<RoomRole, number> = {
  host: 0,
  dj: 1,
  listener: 2,
};

export function sortMembersByRole(members: RoomMember[]): RoomMember[] {
  return [...members].sort((a, b) => {
    const roleDiff = ROLE_SORT_PRIORITY[a.role] - ROLE_SORT_PRIORITY[b.role];
    if (roleDiff !== 0) return roleDiff;
    return a.joined_at.localeCompare(b.joined_at);
  });
}

export function validateCreateRoomInput(input: CreateRoomInput): string | null {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return 'Room name is required.';
  }
  if (trimmedName.length < 3) {
    return 'Room name must be at least 3 characters.';
  }
  if (trimmedName.length > 100) {
    return 'Room name must be 100 characters or fewer.';
  }
  if (input.description.trim().length > 500) {
    return 'Description must be 500 characters or fewer.';
  }
  if (!input.genre.trim()) {
    return 'Please select a genre.';
  }
  return null;
}

/**
 * Fetches live PUBLIC rooms from Supabase public.rooms.
 * Private rooms are strictly excluded from public discovery and search.
 */
export async function fetchRooms(filters: RoomFilterOptions = {}): Promise<Room[]> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }

  const runQuery = async (selectClause: string) => {
    let query = supabase
      .from('rooms')
      .select(selectClause)
      .eq('is_private', false)
      .order('created_at', { ascending: false });

    if (filters.mood && filters.mood !== 'all') {
      query = query.eq('mood', filters.mood);
    }
    if (filters.genre && filters.genre !== 'all') {
      query = query.eq('genre', filters.genre);
    }

    return query;
  };

  let { data, error } = await runQuery(ROOM_SELECT_FULL);
  let rowsInput: unknown = data;

  // If tracks or room_members lack SELECT grants yet, fall back to core rooms + profiles join
  if (error && isRelationPermissionError(error)) {
    console.warn('[VibeRoom] Missing SELECT grant on tracks or room_members; loading core room fields.');
    const fallback = await runQuery(ROOM_SELECT_CORE);
    rowsInput = fallback.data;
    error = fallback.error;
  }

  if (error) {
    throw new Error(mapRoomDbError(error, 'load'));
  }

  const rows = ((rowsInput ?? []) as unknown) as RawRoomRow[];
  const mapped = rows.map(mapRoomRowToRoom).filter((room) => !room.is_private);

  const searchQuery = (filters.search || '').trim().toLowerCase();
  if (!searchQuery) {
    return mapped;
  }

  return mapped.filter((room) => {
    const hostName = room.host?.display_name.toLowerCase() || '';
    const hostUsername = room.host?.username.toLowerCase() || '';
    return (
      room.name.toLowerCase().includes(searchQuery) ||
      room.description.toLowerCase().includes(searchQuery) ||
      room.genre.toLowerCase().includes(searchQuery) ||
      room.mood.toLowerCase().includes(searchQuery) ||
      hostName.includes(searchQuery) ||
      hostUsername.includes(searchQuery)
    );
  });
}

/**
 * Fetches PRIVATE rooms that the signed-in user hosts or has joined.
 * RLS prevents any non-member from reading private room rows.
 */
export async function fetchPrivateRooms(): Promise<Room[]> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your staging credentials.');
  }

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const authUserId = sessionData.session?.user?.id;
  if (sessionErr || !authUserId) {
    return [];
  }

  let { data, error } = await supabase
    .from('rooms')
    .select(ROOM_SELECT_FULL)
    .eq('is_private', true)
    .order('created_at', { ascending: false });
  let rowsInput: unknown = data;

  if (error && isRelationPermissionError(error)) {
    const fallback = await supabase
      .from('rooms')
      .select(ROOM_SELECT_CORE)
      .eq('is_private', true)
      .order('created_at', { ascending: false });
    rowsInput = fallback.data;
    error = fallback.error;
  }

  if (error) {
    throw new Error(mapRoomDbError(error, 'load'));
  }

  const rows = ((rowsInput ?? []) as unknown) as RawRoomRow[];
  return rows.map(mapRoomRowToRoom).filter((room) => Boolean(room.is_private));
}

/**
 * Retrieves a single public room by ID from Supabase public.rooms.
 */
export async function getRoomById(roomId: string): Promise<Room | null> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured.');
  }

  let { data, error } = await supabase
    .from('rooms')
    .select(ROOM_SELECT_FULL)
    .eq('id', roomId)
    .maybeSingle();
  let rowInput: unknown = data;

  if (error && isRelationPermissionError(error)) {
    const fallback = await supabase
      .from('rooms')
      .select(ROOM_SELECT_CORE)
      .eq('id', roomId)
      .maybeSingle();
    rowInput = fallback.data;
    error = fallback.error;
  }

  if (error) {
    throw new Error(mapRoomDbError(error, 'load'));
  }

  if (!rowInput) {
    return null;
  }

  return mapRoomRowToRoom(rowInput as RawRoomRow);
}

/**
 * Creates a real public room in Supabase public.rooms using the active authenticated session.
 * Anonymous callers are rejected before any database write is attempted.
 */
export async function createRoom(
  input: CreateRoomInput,
  hostUser: UserProfile
): Promise<Room> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }

  const validationError = validateCreateRoomInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const authUserId = sessionData.session?.user?.id;
  if (sessionErr || !authUserId) {
    throw new Error('You must be signed in to create a room.');
  }

  // Safely resolve an existing track matching the mood if readable; otherwise leave null to avoid FK failure
  let defaultTrackId: string | null = null;
  try {
    const { data: trackRow } = await supabase
      .from('tracks')
      .select('id')
      .eq('mood', input.mood)
      .limit(1)
      .maybeSingle();
    if (trackRow && typeof (trackRow as { id?: unknown }).id === 'string') {
      defaultTrackId = (trackRow as { id: string }).id;
    }
  } catch {
    defaultTrackId = null;
  }

  const roomId = generateUniqueId('room');
  const trimmedName = input.name.trim();
  const trimmedDescription = input.description.trim();

  const { data, error } = await supabase
    .from('rooms')
    .insert({
      id: roomId,
      name: trimmedName,
      description: trimmedDescription || null,
      mood: input.mood,
      genre: input.genre.trim(),
      is_private: Boolean(input.isPrivate),
      created_by: authUserId,
      current_track_id: defaultTrackId,
    })
    .select(ROOM_SELECT_CORE)
    .single();

  if (error || !data) {
    throw new Error(mapRoomDbError(error, 'create'));
  }

  const createdRoom = mapRoomRowToRoom((data as unknown) as RawRoomRow);
  if (!createdRoom.host) {
    createdRoom.host = hostUser;
  }
  createdRoom.member_count = 1;

  return createdRoom;
}

/**
 * Retrieves live room members from Supabase public.room_members ordered by role and join time.
 */
export async function fetchRoomMembers(roomId: string): Promise<RoomMember[]> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your .env.local credentials.');
  }

  const { data, error } = await supabase
    .from('room_members')
    .select(ROOM_MEMBER_SELECT)
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true });

  if (error) {
    throw new Error(mapMembershipDbError(error, 'load'));
  }

  const rows = ((data ?? []) as unknown) as RawRoomMemberRow[];
  return sortMembersByRole(rows.map(mapRoomMemberRow));
}

/**
 * Joins a public room in Supabase public.room_members as a 'listener'.
 * Prevents duplicate memberships and respects database UNIQUE(room_id, user_id) + RLS.
 */
export async function joinRoom(
  roomId: string,
  user: UserProfile
): Promise<{
  member: RoomMember;
  members: RoomMember[];
  alreadyMember: boolean;
  memberCount: number;
}> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== user.id) {
    throw new Error('Session mismatch: signed-in user does not match membership request.');
  }

  const room = await getRoomById(roomId);
  if (!room) {
    throw new Error('Room not found.');
  }

  const existingMembers = await fetchRoomMembers(roomId);
  const existing = existingMembers.find((m) => m.user_id === authUserId);

  if (existing) {
    return {
      member: existing,
      members: existingMembers,
      alreadyMember: true,
      memberCount: existingMembers.length,
    };
  }

  if (room.is_private) {
    throw new Error(
      'This is an invitation-only private room. Use a valid invitation link or code to join.'
    );
  }

  if (room.created_by === authUserId) {
    throw new Error(
      'Room Host membership record is missing. Verify the on_room_created database trigger is active.'
    );
  }

  const { data: insertedRow, error: insertError } = await supabase
    .from('room_members')
    .insert({
      room_id: roomId,
      user_id: authUserId,
      role: 'listener',
    })
    .select(ROOM_MEMBER_SELECT)
    .single();

  if (insertError) {
    if (insertError.code === '23505') {
      const currentMembers = await fetchRoomMembers(roomId);
      const raceExisting = currentMembers.find((m) => m.user_id === authUserId);
      if (raceExisting) {
        return {
          member: raceExisting,
          members: currentMembers,
          alreadyMember: true,
          memberCount: currentMembers.length,
        };
      }
    }
    throw new Error(mapMembershipDbError(insertError, 'join'));
  }

  if (!insertedRow) {
    throw new Error('Room membership insert could not be verified.');
  }

  const updatedMembers = await fetchRoomMembers(roomId);
  const resolvedMember =
    updatedMembers.find((m) => m.user_id === authUserId) ||
    mapRoomMemberRow((insertedRow as unknown) as RawRoomMemberRow);

  return {
    member: resolvedMember,
    members: updatedMembers,
    alreadyMember: false,
    memberCount: updatedMembers.length,
  };
}

/**
 * Leaves a public room by deleting the authenticated user's row in public.room_members.
 * Prevents the Room Host from leaving and verifies database deletion.
 */
export async function leaveRoom(
  roomId: string,
  userId: string
): Promise<{ members: RoomMember[]; memberCount: number; notMember: boolean }> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== userId) {
    throw new Error('You can only leave a room for your own signed-in account.');
  }

  const room = await getRoomById(roomId);
  if (!room) {
    throw new Error('Room not found.');
  }

  const existingMembers = await fetchRoomMembers(roomId);
  const current = existingMembers.find((m) => m.user_id === authUserId);

  if (room.created_by === authUserId || current?.role === 'host') {
    throw new Error('The Room Host cannot leave their own room.');
  }

  if (!current) {
    return {
      members: existingMembers,
      memberCount: existingMembers.length,
      notMember: true,
    };
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from('room_members')
    .delete()
    .eq('room_id', roomId)
    .eq('user_id', authUserId)
    .select('id');

  if (deleteError) {
    throw new Error(mapMembershipDbError(deleteError, 'leave'));
  }

  if (!deletedRows || deletedRows.length === 0) {
    throw new Error('Unable to verify leaving this room. Refresh and check your membership status.');
  }

  const updatedMembers = await fetchRoomMembers(roomId);
  return {
    members: updatedMembers,
    memberCount: updatedMembers.length,
    notMember: false,
  };
}

/**
 * Updates a non-host member's role ('dj' or 'listener') in Supabase public.room_members.
 * Restricted to the Room Host and backed by RLS + protect_room_member_fields trigger.
 */
export async function updateMemberRole(
  roomId: string,
  actorUserId: string,
  targetUserId: string,
  newRole: 'dj' | 'listener'
): Promise<RoomMember[]> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== actorUserId) {
    throw new Error('Session mismatch: signed-in user does not match role manager.');
  }

  if (newRole !== 'dj' && newRole !== 'listener') {
    throw new Error('Invalid role assignment: only dj or listener roles can be assigned.');
  }

  const room = await getRoomById(roomId);
  if (!room) {
    throw new Error('Room not found.');
  }

  const existingMembers = await fetchRoomMembers(roomId);
  const actor = existingMembers.find((m) => m.user_id === authUserId);
  const isOwner = room.created_by === authUserId || actor?.role === 'host';

  if (!isOwner) {
    throw new Error('Permission denied: only the Room Host can assign or remove DJ privileges.');
  }

  const target = existingMembers.find((m) => m.user_id === targetUserId);
  if (!target) {
    throw new Error('Member not found in this room.');
  }

  if (
    target.role === 'host' ||
    target.user_id === room.created_by ||
    target.user_id === authUserId
  ) {
    throw new Error('Room Host privileges cannot be modified or demoted.');
  }

  const { data: updatedRows, error: updateError } = await supabase
    .from('room_members')
    .update({ role: newRole })
    .eq('room_id', roomId)
    .eq('user_id', targetUserId)
    .select('id, role');

  if (updateError) {
    throw new Error(mapMembershipDbError(updateError, 'role'));
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new Error(
      'Role update could not be verified. Only the Room Host can modify active non-host members.'
    );
  }

  return fetchRoomMembers(roomId);
}

/**
 * Removes a non-host member from Supabase public.room_members.
 * Restricted to the Room Host and backed by RLS + protect_room_owner_removal trigger.
 */
export async function removeRoomMember(
  roomId: string,
  actorUserId: string,
  targetUserId: string
): Promise<{ members: RoomMember[]; memberCount: number }> {
  const authUserId = await requireAuthenticatedUserId();
  if (authUserId !== actorUserId) {
    throw new Error('Session mismatch: signed-in user does not match room host.');
  }

  const room = await getRoomById(roomId);
  if (!room) {
    throw new Error('Room not found.');
  }

  const existingMembers = await fetchRoomMembers(roomId);
  const actor = existingMembers.find((m) => m.user_id === authUserId);
  const isOwner = room.created_by === authUserId || actor?.role === 'host';

  if (!isOwner) {
    throw new Error('Permission denied: only the Room Host can remove members.');
  }

  const target = existingMembers.find((m) => m.user_id === targetUserId);
  if (!target) {
    throw new Error('Member not found in this room.');
  }

  if (
    target.role === 'host' ||
    target.user_id === room.created_by ||
    target.user_id === authUserId
  ) {
    throw new Error('The Room Host cannot be removed from their own room.');
  }

  const { data: deletedRows, error: deleteError } = await supabase
    .from('room_members')
    .delete()
    .eq('room_id', roomId)
    .eq('user_id', targetUserId)
    .select('id');

  if (deleteError) {
    throw new Error(mapMembershipDbError(deleteError, 'remove'));
  }

  if (!deletedRows || deletedRows.length === 0) {
    throw new Error(
      'Member removal could not be verified. Only the Room Host can remove active non-host members.'
    );
  }

  const updatedMembers = await fetchRoomMembers(roomId);
  return {
    members: updatedMembers,
    memberCount: updatedMembers.length,
  };
}
