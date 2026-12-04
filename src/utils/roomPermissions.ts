import type { RoomRole } from '../types';

export interface RoleMeta {
  label: string;
  description: string;
  badgeClass: string;
}

export const ROLE_META: Record<RoomRole, RoleMeta> = {
  host: {
    label: 'Host',
    description: 'Controls playback, queue, DJ assignments, and room membership.',
    badgeClass:
      'text-amber-300 bg-amber-950/70 border-amber-500/40 shadow-[0_0_12px_rgba(245,158,11,0.2)]',
  },
  dj: {
    label: 'DJ',
    description: 'Controls synchronized playback and manages the democratic queue.',
    badgeClass:
      'text-cyan-300 bg-cyan-950/70 border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.2)]',
  },
  listener: {
    label: 'Listener',
    description: 'Can suggest songs, upvote tracks, chat, and send live reactions.',
    badgeClass: 'text-purple-200 bg-purple-950/60 border-purple-500/30',
  },
};

export function canControlPlayback(role: RoomRole | null): boolean {
  return role === 'host' || role === 'dj';
}

export function canManageQueue(role: RoomRole | null): boolean {
  return role === 'host' || role === 'dj';
}

export function canManageRoles(role: RoomRole | null): boolean {
  return role === 'host';
}

export function canRemoveMembers(role: RoomRole | null): boolean {
  return role === 'host';
}

export function canParticipateInRoom(role: RoomRole | null): boolean {
  return role === 'host' || role === 'dj' || role === 'listener';
}

export function getUnauthorizedActionMessage(
  action: 'playback' | 'queue_manage' | 'role_manage' | 'member_remove' | 'participate',
  role: RoomRole | null
): string {
  if (!role) {
    return 'Join this room as a listener first to participate in the session.';
  }

  switch (action) {
    case 'playback':
      return 'Playback controls are restricted to the Room Host and designated DJs. Listeners can suggest songs and vote in the queue.';
    case 'queue_manage':
      return 'Only the Room Host, designated DJs, or the track submitter can remove tracks from the queue.';
    case 'role_manage':
      return 'Only the Room Host can assign or remove DJ privileges.';
    case 'member_remove':
      return 'Only the Room Host can remove members from the room.';
    case 'participate':
      return 'Join this room to suggest tracks, vote, chat, and react.';
  }
}
