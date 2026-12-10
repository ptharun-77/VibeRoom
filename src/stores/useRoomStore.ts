import { create } from 'zustand';
import type {
  ChatMessage,
  LiveReaction,
  QueueItem,
  QueueItemStatus,
  Room,
  RoomMember,
  RoomRole,
  Track,
  UserProfile,
} from '../types';
import {
  createRoom as createRoomInService,
  fetchPrivateRooms,
  fetchRoomMembers,
  fetchRooms,
  joinRoom as joinRoomInService,
  leaveRoom as leaveRoomInService,
  removeRoomMember as removeMemberInService,
  updateMemberRole as updateMemberRoleInService,
  type CreateRoomInput,
  type RoomFilterOptions,
} from '../services/roomService';
import { createRoomInvitation } from '../services/invitationService';
import {
  addTrackToQueue as addTrackToQueueInService,
  fetchRoomQueue,
  removeQueueItemFromDb,
  sortQueueItems,
  updateQueueItemStatusInDb,
  voteOnQueueItem as voteOnQueueItemInService,
  type VoteMutationAction,
} from '../services/queueService';
import {
  deleteRoomMessage as deleteRoomMessageInService,
  fetchRoomMessages,
  mergeMessagesChronologically,
  sendRoomMessage as sendRoomMessageInService,
  validateChatMessageContent,
} from '../services/chatService';
import { generateUniqueId } from '../utils/id';

interface RoomState {
  rooms: Room[];
  isLoadingRooms: boolean;
  roomsError: string | null;
  privateRooms: Room[];
  isLoadingPrivateRooms: boolean;
  privateRoomsError: string | null;
  activeRoom: Room | null;
  members: RoomMember[];
  isLoadingMembers: boolean;
  membershipError: string | null;
  queue: QueueItem[];
  isLoadingQueue: boolean;
  queueError: string | null;
  messages: ChatMessage[];
  isLoadingMessages: boolean;
  isLoadingOlderMessages: boolean;
  hasMoreOlderMessages: boolean;
  chatError: string | null;
  liveReactions: LiveReaction[];

  // Discovery & creation actions
  loadRooms: (filters?: RoomFilterOptions) => Promise<void>;
  loadPrivateRooms: () => Promise<void>;
  createRoom: (
    input: CreateRoomInput,
    hostUser: UserProfile
  ) => Promise<{ room: Room | null; error: string | null }>;

  // Membership & role management actions
  loadRoomMembers: (roomId: string) => Promise<void>;
  joinRoom: (
    roomId: string,
    user: UserProfile
  ) => Promise<{ alreadyMember: boolean; error: string | null }>;
  leaveRoom: (roomId: string, userId: string) => Promise<{ error: string | null }>;
  assignMemberRole: (
    roomId: string,
    actorUserId: string,
    targetUserId: string,
    role: 'dj' | 'listener'
  ) => Promise<{ error: string | null }>;
  removeMember: (
    roomId: string,
    actorUserId: string,
    targetUserId: string
  ) => Promise<{ error: string | null }>;
  clearMembershipError: () => void;

  // In-room actions
  setActiveRoom: (room: Room | null) => void;
  setMembers: (members: RoomMember[]) => void;
  setQueue: (queue: QueueItem[]) => void;
  loadRoomQueue: (roomId: string, userId?: string) => Promise<void>;
  suggestTrackToQueue: (
    roomId: string,
    userId: string,
    track: Track
  ) => Promise<{ error: string | null }>;
  castQueueVote: (
    roomId: string,
    queueItemId: string,
    userId: string,
    voteValue: 1 | -1
  ) => Promise<{ action: VoteMutationAction | null; error: string | null }>;
  updateQueueItemStatus: (
    roomId: string,
    actorUserId: string,
    queueItemId: string,
    status: QueueItemStatus
  ) => Promise<{ error: string | null }>;
  removeQueueItem: (
    roomId: string,
    actorUserId: string,
    queueItemId: string
  ) => Promise<{ error: string | null }>;
  clearQueueError: () => void;
  loadRoomMessages: (roomId: string) => Promise<void>;
  loadOlderMessages: (roomId: string) => Promise<void>;
  sendChatMessage: (
    roomId: string,
    user: UserProfile,
    content: string
  ) => Promise<{ message: ChatMessage | null; error: string | null }>;
  retryFailedMessage: (
    roomId: string,
    user: UserProfile,
    tempId: string
  ) => Promise<{ message: ChatMessage | null; error: string | null }>;
  dismissFailedMessage: (tempId: string) => void;
  deleteChatMessage: (
    roomId: string,
    actorUserId: string,
    messageId: string
  ) => Promise<{ error: string | null }>;
  removeMessageById: (messageId: string) => void;
  clearMessages: () => void;
  clearChatError: () => void;
  addMessage: (message: ChatMessage) => void;
  addReaction: (reaction: LiveReaction) => void;
}

let latestQueueRequestSeq = 0;
let latestMessageRequestSeq = 0;

export function getMemberRoleForUser(
  members: RoomMember[],
  userId?: string | null
): RoomRole | null {
  if (!userId) return null;
  return members.find((m) => m.user_id === userId)?.role ?? null;
}

export const useRoomStore = create<RoomState>((set, get) => ({
  rooms: [],
  isLoadingRooms: false,
  roomsError: null,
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

  loadRooms: async (filters) => {
    set({ isLoadingRooms: true, roomsError: null });
    try {
      const rooms = (await fetchRooms(filters)).filter((r) => !r.is_private);
      set({ rooms, isLoadingRooms: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load rooms.';
      set({ rooms: [], isLoadingRooms: false, roomsError: message });
    }
  },

  loadPrivateRooms: async () => {
    set({ isLoadingPrivateRooms: true, privateRoomsError: null });
    try {
      const privateRooms = await fetchPrivateRooms();
      set({ privateRooms, isLoadingPrivateRooms: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load private rooms.';
      set({ privateRooms: [], isLoadingPrivateRooms: false, privateRoomsError: message });
    }
  },

  createRoom: async (input, hostUser) => {
    try {
      const created = await createRoomInService(input, hostUser);

      // For newly created private rooms, immediately issue a hashed invitation via RPC
      let inviteWarning: string | null = null;
      if (created.is_private) {
        try {
          await createRoomInvitation(created.id);
        } catch (invErr) {
          inviteWarning =
            invErr instanceof Error
              ? invErr.message
              : 'Private room created, but invitation could not be generated.';
        }
      }

      let members: RoomMember[] = [];
      let membershipError: string | null = inviteWarning;
      try {
        members = await fetchRoomMembers(created.id);
      } catch (memberErr) {
        membershipError =
          membershipError ||
          (memberErr instanceof Error
            ? memberErr.message
            : 'Room was created, but room members could not be loaded.');
      }

      const syncedRoom: Room = {
        ...created,
        member_count: members.length > 0 ? members.length : created.member_count,
      };

      set((state) => ({
        rooms: syncedRoom.is_private
          ? state.rooms.filter((r) => !r.is_private)
          : [syncedRoom, ...state.rooms.filter((r) => !r.is_private)],
        privateRooms: syncedRoom.is_private
          ? [syncedRoom, ...state.privateRooms.filter((r) => r.id !== syncedRoom.id)]
          : state.privateRooms,
        activeRoom: syncedRoom,
        members,
        membershipError,
      }));
      return { room: syncedRoom, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to create room.';
      return { room: null, error: message };
    }
  },

  loadRoomMembers: async (roomId) => {
    set({ isLoadingMembers: true, membershipError: null });
    try {
      const members = await fetchRoomMembers(roomId);
      set((state) => ({
        members,
        isLoadingMembers: false,
        rooms: state.rooms.map((room) =>
          room.id === roomId ? { ...room, member_count: members.length } : room
        ),
        privateRooms: state.privateRooms.map((room) =>
          room.id === roomId ? { ...room, member_count: members.length } : room
        ),
        activeRoom:
          state.activeRoom?.id === roomId
            ? { ...state.activeRoom, member_count: members.length }
            : state.activeRoom,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load room members.';
      set({ members: [], isLoadingMembers: false, membershipError: message });
    }
  },

  joinRoom: async (roomId, user) => {
    set({ membershipError: null });
    try {
      const { members, alreadyMember, memberCount } = await joinRoomInService(
        roomId,
        user
      );
      set((state) => ({
        members,
        rooms: state.rooms.map((room) =>
          room.id === roomId ? { ...room, member_count: memberCount } : room
        ),
        privateRooms: state.privateRooms.map((room) =>
          room.id === roomId ? { ...room, member_count: memberCount } : room
        ),
        activeRoom:
          state.activeRoom?.id === roomId
            ? { ...state.activeRoom, member_count: memberCount }
            : state.activeRoom,
      }));
      return { alreadyMember, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to join room.';
      set({ membershipError: message });
      return { alreadyMember: false, error: message };
    }
  },

  leaveRoom: async (roomId, userId) => {
    set({ membershipError: null });
    try {
      const { members, memberCount, notMember } = await leaveRoomInService(roomId, userId);
      const notMemberMessage = notMember ? 'You are not a member of this room.' : null;
      set((state) => ({
        members,
        membershipError: notMemberMessage,
        rooms: state.rooms.map((room) =>
          room.id === roomId ? { ...room, member_count: memberCount } : room
        ),
        privateRooms: state.privateRooms.filter((room) => room.id !== roomId),
        activeRoom:
          state.activeRoom?.id === roomId
            ? state.activeRoom.is_private
              ? null
              : { ...state.activeRoom, member_count: memberCount }
            : state.activeRoom,
      }));
      return { error: notMemberMessage };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to leave room.';
      set({ membershipError: message });
      return { error: message };
    }
  },

  assignMemberRole: async (roomId, actorUserId, targetUserId, role) => {
    set({ membershipError: null });
    try {
      const members = await updateMemberRoleInService(
        roomId,
        actorUserId,
        targetUserId,
        role
      );
      set({ members });
      return { error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to update member role.';
      set({ membershipError: message });
      return { error: message };
    }
  },

  removeMember: async (roomId, actorUserId, targetUserId) => {
    set({ membershipError: null });
    try {
      const { members, memberCount } = await removeMemberInService(
        roomId,
        actorUserId,
        targetUserId
      );
      set((state) => ({
        members,
        rooms: state.rooms.map((room) =>
          room.id === roomId ? { ...room, member_count: memberCount } : room
        ),
        privateRooms: state.privateRooms.map((room) =>
          room.id === roomId ? { ...room, member_count: memberCount } : room
        ),
        activeRoom:
          state.activeRoom?.id === roomId
            ? { ...state.activeRoom, member_count: memberCount }
            : state.activeRoom,
      }));
      return { error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to remove member.';
      set({ membershipError: message });
      return { error: message };
    }
  },

  clearMembershipError: () => set({ membershipError: null }),

  setActiveRoom: (activeRoom) => set({ activeRoom }),
  setMembers: (members) => set({ members }),
  setQueue: (queue) => set({ queue: sortQueueItems(queue) }),

  loadRoomQueue: async (roomId, userId) => {
    const requestSeq = ++latestQueueRequestSeq;
    set({ isLoadingQueue: true, queueError: null });
    try {
      const queue = await fetchRoomQueue(roomId, userId);
      if (requestSeq !== latestQueueRequestSeq) return;
      set({ queue, isLoadingQueue: false, queueError: null });
    } catch (err) {
      if (requestSeq !== latestQueueRequestSeq) return;
      const message = err instanceof Error ? err.message : 'Unable to load room queue.';
      set({ queue: [], isLoadingQueue: false, queueError: message });
    }
  },

  suggestTrackToQueue: async (roomId, userId, track) => {
    set({ queueError: null });
    try {
      const { queue } = await addTrackToQueueInService(roomId, userId, track);
      latestQueueRequestSeq++;
      set({ queue, queueError: null });
      return { error: null };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to add track to room queue.';
      set({ queueError: message });
      return { error: message };
    }
  },

  castQueueVote: async (roomId, queueItemId, userId, voteValue) => {
    set({ queueError: null });
    try {
      const { queue, action } = await voteOnQueueItemInService(
        roomId,
        queueItemId,
        userId,
        voteValue
      );
      latestQueueRequestSeq++;
      set({ queue, queueError: null });
      return { action, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to save vote.';
      set({ queueError: message });
      return { action: null, error: message };
    }
  },

  updateQueueItemStatus: async (roomId, actorUserId, queueItemId, status) => {
    set({ queueError: null });
    try {
      const queue = await updateQueueItemStatusInDb(
        roomId,
        actorUserId,
        queueItemId,
        status
      );
      latestQueueRequestSeq++;
      set({ queue, queueError: null });
      return { error: null };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to update queue track status.';
      set({ queueError: message });
      return { error: message };
    }
  },

  removeQueueItem: async (roomId, actorUserId, queueItemId) => {
    set({ queueError: null });
    try {
      const queue = await removeQueueItemFromDb(roomId, actorUserId, queueItemId);
      latestQueueRequestSeq++;
      set({ queue, queueError: null });
      return { error: null };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to remove track from queue.';
      set({ queueError: message });
      return { error: message };
    }
  },

  clearQueueError: () => set({ queueError: null }),

  loadRoomMessages: async (roomId) => {
    const reqSeq = ++latestMessageRequestSeq;
    set({ isLoadingMessages: true, chatError: null });
    try {
      const { messages: loaded, hasMoreOlder } = await fetchRoomMessages(roomId, {
        limit: 40,
      });
      if (reqSeq !== latestMessageRequestSeq) return;

      set((state) => {
        // Keep failed or currently sending optimistic messages for this room
        const unsent = state.messages.filter(
          (m) =>
            m.room_id === roomId &&
            (m.deliveryStatus === 'failed' || m.deliveryStatus === 'sending')
        );
        const existingPersisted = state.messages.filter(
          (m) =>
            m.room_id === roomId &&
            m.deliveryStatus !== 'failed' &&
            m.deliveryStatus !== 'sending'
        );
        const merged = mergeMessagesChronologically(existingPersisted, loaded);
        return {
          messages: [...merged, ...unsent],
          hasMoreOlderMessages: hasMoreOlder,
          isLoadingMessages: false,
          chatError: null,
        };
      });
    } catch (err) {
      if (reqSeq !== latestMessageRequestSeq) return;
      const message =
        err instanceof Error ? err.message : 'Unable to load chat messages.';
      set({ isLoadingMessages: false, chatError: message });
    }
  },

  loadOlderMessages: async (roomId) => {
    const state = get();
    if (state.isLoadingOlderMessages || !state.hasMoreOlderMessages) return;

    const earliestPersisted = state.messages.find(
      (m) =>
        m.room_id === roomId &&
        m.deliveryStatus !== 'failed' &&
        m.deliveryStatus !== 'sending'
    );
    if (!earliestPersisted) return;

    set({ isLoadingOlderMessages: true, chatError: null });
    try {
      const { messages: older, hasMoreOlder } = await fetchRoomMessages(roomId, {
        limit: 40,
        beforeCreatedAt: earliestPersisted.created_at,
      });
      set((current) => {
        const unsent = current.messages.filter(
          (m) =>
            m.room_id === roomId &&
            (m.deliveryStatus === 'failed' || m.deliveryStatus === 'sending')
        );
        const persisted = current.messages.filter(
          (m) =>
            m.room_id === roomId &&
            m.deliveryStatus !== 'failed' &&
            m.deliveryStatus !== 'sending'
        );
        return {
          messages: [...mergeMessagesChronologically(older, persisted), ...unsent],
          hasMoreOlderMessages: hasMoreOlder,
          isLoadingOlderMessages: false,
        };
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load older messages.';
      set({ isLoadingOlderMessages: false, chatError: message });
    }
  },

  sendChatMessage: async (roomId, user, content) => {
    const validationErr = validateChatMessageContent(content);
    if (validationErr) {
      set({ chatError: validationErr });
      return { message: null, error: validationErr };
    }

    const tempId = generateUniqueId('tmp_msg');
    const optimisticMsg: ChatMessage = {
      id: tempId,
      room_id: roomId,
      user_id: user.id,
      content: content.trim(),
      created_at: new Date().toISOString(),
      profile: user,
      deliveryStatus: 'sending',
    };

    set((state) => ({
      messages: [...state.messages, optimisticMsg],
      chatError: null,
    }));

    try {
      const saved = await sendRoomMessageInService(roomId, user.id, content);
      const savedWithProfile: ChatMessage = {
        ...saved,
        profile: saved.profile ?? user,
        deliveryStatus: 'sent',
      };

      set((state) => {
        const withoutTemp = state.messages.filter((m) => m.id !== tempId);
        const unsent = withoutTemp.filter(
          (m) => m.deliveryStatus === 'failed' || m.deliveryStatus === 'sending'
        );
        const persisted = withoutTemp.filter(
          (m) => m.deliveryStatus !== 'failed' && m.deliveryStatus !== 'sending'
        );
        return {
          messages: [
            ...mergeMessagesChronologically(persisted, [savedWithProfile]),
            ...unsent,
          ],
          chatError: null,
        };
      });

      return { message: savedWithProfile, error: null };
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unable to send message.';
      set((state) => ({
        messages: state.messages.map((m) =>
          m.id === tempId
            ? { ...m, deliveryStatus: 'failed', deliveryError: errorMsg }
            : m
        ),
        chatError: errorMsg,
      }));
      return { message: null, error: errorMsg };
    }
  },

  retryFailedMessage: async (roomId, user, tempId) => {
    const target = get().messages.find((m) => m.id === tempId);
    if (!target) {
      return { message: null, error: 'Failed message could not be found.' };
    }

    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === tempId
          ? { ...m, deliveryStatus: 'sending', deliveryError: undefined }
          : m
      ),
      chatError: null,
    }));

    try {
      const saved = await sendRoomMessageInService(roomId, user.id, target.content);
      const savedWithProfile: ChatMessage = {
        ...saved,
        profile: saved.profile ?? user,
        deliveryStatus: 'sent',
      };

      set((state) => {
        const withoutTemp = state.messages.filter((m) => m.id !== tempId);
        const unsent = withoutTemp.filter(
          (m) => m.deliveryStatus === 'failed' || m.deliveryStatus === 'sending'
        );
        const persisted = withoutTemp.filter(
          (m) => m.deliveryStatus !== 'failed' && m.deliveryStatus !== 'sending'
        );
        return {
          messages: [
            ...mergeMessagesChronologically(persisted, [savedWithProfile]),
            ...unsent,
          ],
          chatError: null,
        };
      });

      return { message: savedWithProfile, error: null };
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unable to send message.';
      set((state) => ({
        messages: state.messages.map((m) =>
          m.id === tempId
            ? { ...m, deliveryStatus: 'failed', deliveryError: errorMsg }
            : m
        ),
        chatError: errorMsg,
      }));
      return { message: null, error: errorMsg };
    }
  },

  dismissFailedMessage: (tempId) =>
    set((state) => ({
      messages: state.messages.filter((m) => m.id !== tempId),
    })),

  deleteChatMessage: async (roomId, actorUserId, messageId) => {
    set({ chatError: null });
    try {
      await deleteRoomMessageInService(roomId, actorUserId, messageId);
      set((state) => ({
        messages: state.messages.filter((m) => m.id !== messageId),
      }));
      return { error: null };
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unable to delete message.';
      set({ chatError: errorMsg });
      return { error: errorMsg };
    }
  },

  removeMessageById: (messageId) =>
    set((state) => ({
      messages: state.messages.filter((m) => m.id !== messageId),
    })),

  clearMessages: () => {
    latestMessageRequestSeq++;
    set({
      messages: [],
      isLoadingMessages: false,
      isLoadingOlderMessages: false,
      hasMoreOlderMessages: false,
      chatError: null,
    });
  },

  clearChatError: () => set({ chatError: null }),

  addMessage: (message) =>
    set((state) => {
      const unsent = state.messages.filter(
        (m) => m.deliveryStatus === 'failed' || m.deliveryStatus === 'sending'
      );
      const persisted = state.messages.filter(
        (m) => m.deliveryStatus !== 'failed' && m.deliveryStatus !== 'sending'
      );
      return {
        messages: [
          ...mergeMessagesChronologically(persisted, [
            { ...message, deliveryStatus: 'sent' },
          ]),
          ...unsent,
        ],
      };
    }),
  addReaction: (reaction) =>
    set((state) => ({
      liveReactions: [...state.liveReactions.slice(-20), reaction], // keep max 20 recent
    })),
}));
