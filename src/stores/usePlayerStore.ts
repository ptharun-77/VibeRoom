import { create } from 'zustand';
import type { PlaybackState, Track } from '../types';
import { SAMPLE_TRACKS } from '../assets/sampleTracks';
import {
  computeSyncedPositionSeconds,
  fetchRoomPlaybackState,
  PlaybackConflictError,
  updateRoomPlaybackState,
  type PlaybackSnapshot,
} from '../services/playbackService';

export interface RoomPlaybackControls {
  roomId: string;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onTrackEnded?: (trackId: string) => void;
}

interface PlayerState {
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;

  // Authoritative room playback synchronization state
  playbackState: PlaybackState | null;
  isSyncingPlayback: boolean;
  playbackError: string | null;
  autoplayBlocked: boolean;
  isLocallyPaused: boolean;
  syncNonce: number;
  roomControls: RoomPlaybackControls | null;

  // Actions
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setCurrentTrack: (track: Track | null, autoPlay?: boolean) => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  updateProgress: (currentTime: number, duration: number) => void;

  // Room sync actions
  setAutoplayBlocked: (blocked: boolean) => void;
  setListenerLocalPause: (paused: boolean) => void;
  setPlaybackError: (error: string | null) => void;
  setRoomControls: (controls: RoomPlaybackControls | null) => void;
  applyServerPlaybackState: (
    snapshot: PlaybackSnapshot,
    fallbackTrack?: Track | null
  ) => void;
  loadRoomPlaybackState: (
    roomId: string,
    fallbackTrack?: Track | null
  ) => Promise<PlaybackSnapshot | null>;
  syncRoomPlayback: (params: {
    roomId: string;
    trackId: string | null;
    isPlaying: boolean;
    positionSeconds: number;
    expectedVersion?: number;
    fallbackTrack?: Track | null;
  }) => Promise<{
    snapshot: PlaybackSnapshot | null;
    conflict: boolean;
    error: string | null;
  }>;
  resetRoomPlayback: () => void;
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: SAMPLE_TRACKS[0],
  isPlaying: false,
  currentTime: 0,
  duration: SAMPLE_TRACKS[0].duration_seconds,
  volume: 0.8,
  isMuted: false,

  playbackState: null,
  isSyncingPlayback: false,
  playbackError: null,
  autoplayBlocked: false,
  isLocallyPaused: false,
  syncNonce: 0,
  roomControls: null,

  play: () => set({ isPlaying: true }),
  pause: () => set({ isPlaying: false }),
  togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying })),
  setCurrentTrack: (track, autoPlay = true) =>
    set({
      currentTrack: track,
      currentTime: 0,
      duration: track ? (track.duration_seconds ?? track.duration ?? 0) : 0,
      isPlaying: track ? autoPlay : false,
      autoplayBlocked: false,
    }),
  seek: (currentTime) =>
    set((state) => ({
      currentTime: Math.max(0, currentTime),
      syncNonce: state.syncNonce + 1,
    })),
  setVolume: (volume) => set({ volume, isMuted: volume === 0 }),
  toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),
  updateProgress: (currentTime, duration) =>
    set({
      currentTime: Math.max(0, currentTime),
      duration: duration > 0 ? duration : 0,
    }),

  setAutoplayBlocked: (autoplayBlocked) => set({ autoplayBlocked }),
  setListenerLocalPause: (isLocallyPaused) =>
    set((state) => ({
      isLocallyPaused,
      isPlaying: isLocallyPaused
        ? false
        : state.playbackState?.is_playing ?? state.isPlaying,
      autoplayBlocked: isLocallyPaused ? false : state.autoplayBlocked,
    })),
  setPlaybackError: (playbackError) => set({ playbackError }),
  setRoomControls: (roomControls) => set({ roomControls }),

  applyServerPlaybackState: (snapshot, fallbackTrack = null) =>
    set((state) => {
      const incoming = snapshot.playbackState;
      const existing = state.playbackState;
      if (existing && existing.room_id === incoming.room_id) {
        if (incoming.version < existing.version) {
          return state;
        }
        const incomingTrackId = snapshot.track?.id ?? incoming.track_id;
        const alreadyCurrent =
          incoming.version === existing.version &&
          existing.is_playing === incoming.is_playing &&
          existing.track_id === incoming.track_id &&
          existing.position_seconds === incoming.position_seconds &&
          existing.updated_at === incoming.updated_at &&
          (!incomingTrackId || state.currentTrack?.id === incomingTrackId);
        if (alreadyCurrent) {
          return state;
        }
      }

      const resolvedTrack =
        snapshot.track ??
        (incoming.track_id && state.currentTrack?.id === incoming.track_id
          ? state.currentTrack
          : incoming.track_id === null
          ? fallbackTrack
          : state.currentTrack);

      const maxDur = resolvedTrack
        ? resolvedTrack.duration_seconds ?? resolvedTrack.duration
        : undefined;
      const syncedPos = computeSyncedPositionSeconds(
        incoming,
        Date.now(),
        maxDur
      );

      const shouldRemainPausedLocally =
        state.isLocallyPaused && incoming.is_playing;

      return {
        playbackState: incoming,
        currentTrack: resolvedTrack,
        isLocallyPaused: shouldRemainPausedLocally,
        isPlaying: shouldRemainPausedLocally ? false : incoming.is_playing,
        currentTime: syncedPos,
        duration: resolvedTrack
          ? (resolvedTrack.duration_seconds ?? resolvedTrack.duration ?? 0)
          : 0,
        playbackError: null,
        syncNonce: state.syncNonce + 1,
      };
    }),

  loadRoomPlaybackState: async (roomId, fallbackTrack = null) => {
    set({ isSyncingPlayback: true, playbackError: null });
    try {
      const snapshot = await fetchRoomPlaybackState(roomId);
      if (snapshot) {
        get().applyServerPlaybackState(snapshot, fallbackTrack);
      }
      set({ isSyncingPlayback: false });
      return snapshot;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load playback state.';
      set({ isSyncingPlayback: false, playbackError: message });
      return null;
    }
  },

  syncRoomPlayback: async ({
    roomId,
    trackId,
    isPlaying,
    positionSeconds,
    expectedVersion,
    fallbackTrack = null,
  }) => {
    set({ isSyncingPlayback: true, playbackError: null });
    try {
      let versionToUse = expectedVersion;
      if (versionToUse === undefined) {
        const currentPs = get().playbackState;
        if (currentPs && currentPs.room_id === roomId) {
          versionToUse = currentPs.version;
        } else {
          const fresh = await fetchRoomPlaybackState(roomId);
          versionToUse = fresh?.playbackState.version ?? 1;
        }
      }

      const snapshot = await updateRoomPlaybackState({
        roomId,
        trackId,
        isPlaying,
        positionSeconds,
        expectedVersion: versionToUse,
      });

      get().applyServerPlaybackState(snapshot, fallbackTrack);
      set({ isSyncingPlayback: false, playbackError: null });
      return { snapshot, conflict: false, error: null };
    } catch (err) {
      if (err instanceof PlaybackConflictError) {
        const latest = await fetchRoomPlaybackState(roomId).catch(() => null);
        if (latest) {
          get().applyServerPlaybackState(latest, fallbackTrack);
        }
        set({ isSyncingPlayback: false, playbackError: err.message });
        return { snapshot: latest, conflict: true, error: err.message };
      }

      const message =
        err instanceof Error ? err.message : 'Unable to sync playback.';
      set({ isSyncingPlayback: false, playbackError: message });
      return { snapshot: null, conflict: false, error: message };
    }
  },

  resetRoomPlayback: () =>
    set({
      playbackState: null,
      isSyncingPlayback: false,
      playbackError: null,
      autoplayBlocked: false,
      isLocallyPaused: false,
      roomControls: null,
      isPlaying: false,
    }),
}));
