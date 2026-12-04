import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import {
  fetchTrackById,
  isAuthorizedPlaybackBroadcast,
  type PlaybackSnapshot,
} from '../services/playbackService';
import { useRoomStore } from '../stores/useRoomStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import type { ChatMessage, LiveReaction, PlaybackState, Track } from '../types';

export type RealtimeConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'subscribed'
  | 'error';

interface UseRealtimeRoomOptions {
  isMember?: boolean;
}

/**
 * Enables real-time multi-user synchronization for rooms across:
 * - Playback state (fast Broadcast + authoritative Postgres Changes with version checks)
 * - Democratic queue & votes
 * - Persistent chat messages & live emoji reactions
 * - Room membership & roles
 *
 * Subscribes once per active joined room, sets Realtime auth JWT for private channel RLS,
 * reconciles missed state from PostgreSQL on subscribe/reconnect, and cleans up cleanly.
 */
export function useRealtimeRoom(
  roomId: string | undefined,
  options: UseRealtimeRoomOptions = {}
) {
  const isMember = Boolean(options.isMember);
  const subscriptionKey =
    roomId && isSupabaseConfigured && isMember ? roomId : null;

  const channelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef(false);

  const [connectionState, setConnectionState] = useState<{
    key: string | null;
    status: RealtimeConnectionStatus;
    error: string | null;
  }>({
    key: null,
    status: 'idle',
    error: null,
  });

  useEffect(() => {
    if (!subscriptionKey) {
      channelRef.current = null;
      isSubscribedRef.current = false;
      return;
    }

    let isDisposed = false;
    let activeChannel: RealtimeChannel | null = null;
    let queueSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let memberSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let lastReconcileAtMs = 0;
    const seenReactionIds = new Set<string>();

    const reconcileFromDatabase = () => {
      if (isDisposed) return;
      const now = Date.now();
      if (now - lastReconcileAtMs < 1200) return;
      lastReconcileAtMs = now;

      const fallbackRoomTrack =
        useRoomStore.getState().activeRoom?.current_track ?? null;
      void usePlayerStore
        .getState()
        .loadRoomPlaybackState(subscriptionKey, fallbackRoomTrack);
      void useRoomStore.getState().loadRoomQueue(subscriptionKey);
      void useRoomStore.getState().loadRoomMessages(subscriptionKey);
      void useRoomStore.getState().loadRoomMembers(subscriptionKey);
    };

    const scheduleQueueSync = () => {
      if (isDisposed) return;
      if (queueSyncTimer) clearTimeout(queueSyncTimer);
      queueSyncTimer = setTimeout(() => {
        queueSyncTimer = null;
        if (!isDisposed) {
          void useRoomStore.getState().loadRoomQueue(subscriptionKey);
        }
      }, 75);
    };

    const scheduleMemberSync = () => {
      if (isDisposed) return;
      if (memberSyncTimer) clearTimeout(memberSyncTimer);
      memberSyncTimer = setTimeout(() => {
        memberSyncTimer = null;
        if (!isDisposed) {
          void useRoomStore.getState().loadRoomMembers(subscriptionKey);
        }
      }, 75);
    };

    const applyIncomingPlayback = async (incoming: PlaybackState, preResolvedTrack?: Track | null) => {
      if (isDisposed) return;
      const player = usePlayerStore.getState();
      const currentPs = player.playbackState;

      if (
        currentPs &&
        currentPs.room_id === incoming.room_id &&
        incoming.version <= currentPs.version
      ) {
        return;
      }

      let resolvedTrack: Track | null = preResolvedTrack ?? null;
      if (incoming.track_id && !resolvedTrack) {
        if (player.currentTrack?.id === incoming.track_id) {
          resolvedTrack = player.currentTrack;
        } else {
          const roomState = useRoomStore.getState();
          const queueTrack = roomState.queue.find(
            (q) => q.track_id === incoming.track_id
          )?.track;
          const roomTrack =
            roomState.activeRoom?.current_track?.id === incoming.track_id
              ? roomState.activeRoom.current_track
              : undefined;

          resolvedTrack =
            queueTrack || roomTrack || (await fetchTrackById(incoming.track_id));
        }
      }

      if (isDisposed) return;
      const fallbackRoomTrack =
        useRoomStore.getState().activeRoom?.current_track ?? null;

      usePlayerStore
        .getState()
        .applyServerPlaybackState(
          { playbackState: incoming, track: resolvedTrack },
          fallbackRoomTrack
        );
    };

    const setupRealtimeChannel = async () => {
      // Ensure Realtime WebSocket carries the current authenticated JWT for private channel RLS
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          await supabase.realtime.setAuth(data.session.access_token);
        }
      } catch {
        // Proceed with existing client session auth if setAuth throws
      }

      if (isDisposed) return;

      const channel = supabase.channel(`room:${subscriptionKey}`, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: subscriptionKey },
        },
      });
      activeChannel = channel;
      channelRef.current = channel;
      isSubscribedRef.current = false;

      // 1a. Fast-path Playback Sync Broadcast (sub-second delivery after RPC commits)
      channel.on('broadcast', { event: 'playback_sync' }, ({ payload }) => {
        const snapshot = payload as PlaybackSnapshot | undefined;
        if (!snapshot?.playbackState) return;
        if (snapshot.playbackState.room_id !== subscriptionKey) return;

        const roomState = useRoomStore.getState();
        if (
          !isAuthorizedPlaybackBroadcast(
            snapshot,
            roomState.members,
            roomState.activeRoom?.created_by
          )
        ) {
          return;
        }

        void applyIncomingPlayback(snapshot.playbackState, snapshot.track ?? null);
      });

      // 1b. Ephemeral Floating Reactions Broadcast (paired with persisted public.messages row)
      channel.on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const rx = payload as LiveReaction | undefined;
        if (!rx?.id || seenReactionIds.has(rx.id)) return;
        seenReactionIds.add(rx.id);
        if (seenReactionIds.size > 100) {
          const oldest = seenReactionIds.values().next().value;
          if (oldest) seenReactionIds.delete(oldest);
        }
        useRoomStore.getState().addReaction(rx);
      });

      // 2. Authoritative Postgres Changes for Playback State (persistence guarantee + fallback)
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'playback_state',
          filter: `room_id=eq.${subscriptionKey}`,
        },
        (payload) => {
          if (isDisposed || !payload.new || typeof payload.new !== 'object') return;
          const row = payload.new as {
            room_id: string;
            track_id: string | null;
            is_playing: boolean;
            position_seconds: number | string;
            version: number | string;
            updated_by?: string | null;
            updated_at: string;
          };

          const incomingVersion = Number(row.version ?? 1);
          const nextState: PlaybackState = {
            room_id: row.room_id,
            track_id: row.track_id ?? null,
            is_playing: Boolean(row.is_playing),
            position_seconds: Math.max(0, Number(row.position_seconds ?? 0) || 0),
            version: Number.isFinite(incomingVersion) ? incomingVersion : 1,
            updated_by: row.updated_by ?? undefined,
            updated_at: row.updated_at,
          };

          void applyIncomingPlayback(nextState);
        }
      );

      // 3. Democratic Queue & Votes Changes
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_queue',
          filter: `room_id=eq.${subscriptionKey}`,
        },
        () => {
          scheduleQueueSync();
        }
      );

      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'votes',
          filter: `room_id=eq.${subscriptionKey}`,
        },
        () => {
          scheduleQueueSync();
        }
      );

      // 4. Persistent Room Chat Messages (INSERT + DELETE)
      channel.on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${subscriptionKey}`,
        },
        async (payload) => {
          const rawMsg = payload.new as ChatMessage;
          const memberProfile = useRoomStore
            .getState()
            .members.find((m) => m.user_id === rawMsg.user_id)?.profile;

          let profile = memberProfile;
          if (!profile) {
            const { data } = await supabase
              .from('profiles')
              .select(
                'id, username, display_name, avatar_url, bio, favorite_mood, created_at'
              )
              .eq('id', rawMsg.user_id)
              .maybeSingle();
            if (data) {
              profile = data;
            }
          }

          if (!isDisposed) {
            useRoomStore.getState().addMessage({
              ...rawMsg,
              profile,
              deliveryStatus: 'sent',
            });
          }
        }
      );

      channel.on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${subscriptionKey}`,
        },
        (payload) => {
          const oldRow = payload.old as { id?: string } | undefined;
          if (oldRow?.id && !isDisposed) {
            useRoomStore.getState().removeMessageById(oldRow.id);
          }
        }
      );

      // 5. Room Membership & Role Changes
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_members',
          filter: `room_id=eq.${subscriptionKey}`,
        },
        () => {
          scheduleMemberSync();
        }
      );

      channel.subscribe((status, err) => {
        if (isDisposed) return;

        if (status === 'SUBSCRIBED') {
          isSubscribedRef.current = true;
          setConnectionState({
            key: subscriptionKey,
            status: 'subscribed',
            error: null,
          });

          // Reconcile state from database on subscribe and after WebSocket reconnects
          reconcileFromDatabase();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          isSubscribedRef.current = false;
          setConnectionState({
            key: subscriptionKey,
            status: 'error',
            error:
              err?.message ||
              'Realtime connection degraded. Reconnecting or use Resync / Refresh.',
          });
        } else if (status === 'CLOSED') {
          isSubscribedRef.current = false;
          setConnectionState({
            key: subscriptionKey,
            status: 'idle',
            error: null,
          });
        }
      });
    };

    const handleVisibilityOrOnline = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        reconcileFromDatabase();
      }
    };

    const handleOnline = () => {
      reconcileFromDatabase();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    void setupRealtimeChannel();

    return () => {
      isDisposed = true;
      isSubscribedRef.current = false;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      if (channelRef.current === activeChannel) {
        channelRef.current = null;
      }
      if (queueSyncTimer) clearTimeout(queueSyncTimer);
      if (memberSyncTimer) clearTimeout(memberSyncTimer);
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [subscriptionKey]);

  const broadcastPlaybackSync = useCallback((snapshot: PlaybackSnapshot) => {
    const ch = channelRef.current;
    if (!ch || !isSubscribedRef.current) return;
    void ch.send({
      type: 'broadcast',
      event: 'playback_sync',
      payload: snapshot,
    });
  }, []);

  const broadcastReaction = useCallback((reaction: LiveReaction) => {
    const ch = channelRef.current;
    if (!ch || !isSubscribedRef.current) return;
    void ch.send({
      type: 'broadcast',
      event: 'reaction',
      payload: reaction,
    });
  }, []);

  const isActiveTarget = subscriptionKey !== null;
  const realtimeStatus: RealtimeConnectionStatus = !isActiveTarget
    ? 'idle'
    : connectionState.key === subscriptionKey
    ? connectionState.status
    : 'connecting';
  const realtimeError =
    isActiveTarget && connectionState.key === subscriptionKey
      ? connectionState.error
      : null;

  return {
    realtimeStatus,
    realtimeError,
    broadcastPlaybackSync,
    broadcastReaction,
  };
}
