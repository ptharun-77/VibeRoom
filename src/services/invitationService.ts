import { supabase, isSupabaseConfigured } from './supabase';
import type {
  AcceptInvitationResult,
  InvitationValidationResult,
  IssuedRoomInvitation,
  MoodType,
  RoomInvitationStatus,
} from '../types';

const INVITE_CACHE_PREFIX = 'vr_host_invite_v1';

function getSessionStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function getOriginSafe(explicitOrigin?: string): string {
  if (explicitOrigin) return explicitOrigin.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'http://localhost:5173';
}

export function buildInviteUrl(inviteToken: string, origin?: string): string {
  const base = getOriginSafe(origin);
  return `${base}/join/${encodeURIComponent(inviteToken.trim())}`;
}

/**
 * Extracts a raw invitation token or human-readable invite code from:
 * - Full URLs like https://host/join/<token> or https://host/join?code=VR-XXXX-XXXX
 * - Relative paths like /join/<token>
 * - Raw tokens or VR-XXXX-XXXX codes
 */
export function extractInviteTokenOrCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Try parsing full URL or path-with-origin
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    try {
      const parsed = new URL(trimmed, 'https://viberoom.local');
      const codeParam = parsed.searchParams.get('code') || parsed.searchParams.get('token');
      if (codeParam && codeParam.trim()) {
        return codeParam.trim();
      }
      const match = parsed.pathname.match(/\/join\/([^/?#]+)/i);
      if (match?.[1]) {
        return decodeURIComponent(match[1]).trim();
      }
    } catch {
      // Fall through to raw string handling
    }
  }

  return trimmed;
}

export function isLikelyHumanInviteCode(input: string): boolean {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return cleaned.length === 8 || (cleaned.length === 10 && cleaned.startsWith('VR'));
}

export function getCachedHostInvitation(
  roomId: string,
  userId: string
): IssuedRoomInvitation | null {
  const storage = getSessionStorageSafe();
  if (!storage || !roomId || !userId) return null;

  try {
    const raw = storage.getItem(`${INVITE_CACHE_PREFIX}:${roomId}:${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IssuedRoomInvitation;
    if (!parsed?.invite_token || !parsed?.invite_code || !parsed?.expires_at) {
      return null;
    }
    if (new Date(parsed.expires_at).getTime() <= Date.now()) {
      storage.removeItem(`${INVITE_CACHE_PREFIX}:${roomId}:${userId}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedHostInvitation(
  roomId: string,
  userId: string,
  invite: IssuedRoomInvitation
): void {
  const storage = getSessionStorageSafe();
  if (!storage || !roomId || !userId) return;
  try {
    storage.setItem(`${INVITE_CACHE_PREFIX}:${roomId}:${userId}`, JSON.stringify(invite));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearCachedHostInvitation(roomId: string, userId: string): void {
  const storage = getSessionStorageSafe();
  if (!storage || !roomId || !userId) return;
  try {
    storage.removeItem(`${INVITE_CACHE_PREFIX}:${roomId}:${userId}`);
  } catch {
    // Ignore storage errors
  }
}

function mapInvitationError(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;
  const err = error as { code?: string; message?: string };
  const msg = err.message || '';
  const lower = msg.toLowerCase();

  if (err.code === 'PGRST202' || lower.includes('could not find the function')) {
    return 'Private Room database functions are not deployed yet. Apply the Private Rooms SQL migration in staging first.';
  }
  if (msg.includes('INVITE_REVOKED')) {
    return 'This invitation has been revoked by the Room Host.';
  }
  if (msg.includes('INVITE_EXPIRED')) {
    return 'This invitation has expired. Ask the Room Host for a new invite.';
  }
  if (msg.includes('INVITE_INVALID')) {
    return 'This invitation link or code is invalid.';
  }
  if (msg.includes('AUTH_REQUIRED') || lower.includes('authentication required')) {
    return 'Please sign in to access or accept a private room invitation.';
  }
  if (lower.includes('permission denied')) {
    return 'Permission denied: only the Room Host can manage room invitations.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network error: unable to verify invitation with Supabase.';
  }

  return msg || fallback;
}

async function requireSessionUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Check your staging credentials.');
  }
  const { data, error } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (error || !userId) {
    throw new Error('Please sign in first to use private room invitations.');
  }
  return userId;
}

/**
 * Generates or regenerates a hashed invitation token & human-readable code via SECURITY DEFINER RPC.
 * Previous active invitations for this room are revoked automatically on rotation.
 */
export async function createRoomInvitation(
  roomId: string,
  expiresInHours = 168
): Promise<IssuedRoomInvitation> {
  const userId = await requireSessionUserId();

  const { data, error } = await supabase.rpc('create_room_invitation', {
    p_room_id: roomId,
    p_expires_in_hours: expiresInHours,
  });

  if (error || !data) {
    throw new Error(mapInvitationError(error, 'Unable to generate room invitation.'));
  }

  const raw = data as {
    invitation_id: string;
    room_id: string;
    invite_token: string;
    invite_code: string;
    expires_at: string;
    created_at: string;
  };

  const issued: IssuedRoomInvitation = {
    invitation_id: raw.invitation_id,
    room_id: raw.room_id,
    invite_token: raw.invite_token,
    invite_code: raw.invite_code,
    invite_url: buildInviteUrl(raw.invite_token),
    expires_at: raw.expires_at,
    created_at: raw.created_at,
  };

  saveCachedHostInvitation(roomId, userId, issued);
  return issued;
}

/**
 * Revokes all active invitations for a private room (Host-only).
 */
export async function revokeRoomInvitations(roomId: string): Promise<number> {
  const userId = await requireSessionUserId();

  const { data, error } = await supabase.rpc('revoke_room_invitations', {
    p_room_id: roomId,
  });

  if (error) {
    throw new Error(mapInvitationError(error, 'Unable to revoke room invitations.'));
  }

  clearCachedHostInvitation(roomId, userId);
  const payload = (data || {}) as { revoked_count?: number };
  return Number(payload.revoked_count ?? 0);
}

/**
 * Reads non-secret metadata for the latest invitation of a private room (Host-only).
 */
export async function getRoomInvitationStatus(
  roomId: string
): Promise<RoomInvitationStatus> {
  await requireSessionUserId();

  const { data, error } = await supabase.rpc('get_room_invitation_status', {
    p_room_id: roomId,
  });

  if (error || !data) {
    throw new Error(mapInvitationError(error, 'Unable to load invitation status.'));
  }

  return data as RoomInvitationStatus;
}

/**
 * Validates an invitation token or code without mutating membership (Authenticated callers only).
 */
export async function validateRoomInvitation(
  rawTokenOrCode: string
): Promise<InvitationValidationResult> {
  await requireSessionUserId();

  const extracted = extractInviteTokenOrCode(rawTokenOrCode);
  if (!extracted) {
    return {
      valid: false,
      status: 'invalid',
      message: 'Please enter an invitation link or code.',
    };
  }

  const { data, error } = await supabase.rpc('validate_room_invitation', {
    p_token_or_code: extracted,
  });

  if (error || !data) {
    throw new Error(mapInvitationError(error, 'Unable to validate invitation.'));
  }

  const raw = data as InvitationValidationResult & { mood?: string };
  return {
    ...raw,
    mood: raw.mood as MoodType | undefined,
  };
}

/**
 * Accepts a verified invitation token or code and atomically inserts the authenticated user as Listener.
 */
export async function acceptRoomInvitation(
  rawTokenOrCode: string
): Promise<AcceptInvitationResult> {
  await requireSessionUserId();

  const extracted = extractInviteTokenOrCode(rawTokenOrCode);
  if (!extracted) {
    throw new Error('Please enter a valid invitation link or code.');
  }

  const { data, error } = await supabase.rpc('accept_room_invitation', {
    p_token_or_code: extracted,
  });

  if (error || !data) {
    throw new Error(mapInvitationError(error, 'Unable to accept invitation.'));
  }

  return data as AcceptInvitationResult;
}
