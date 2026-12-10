import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  Radio,
  ThumbsUp,
  ThumbsDown,
  Plus,
  SkipForward,
  Play,
  Pause,
  MessageSquare,
  ListMusic,
  Share2,
  Check,
  Disc3,
  Sparkles,
  Search,
  Loader2,
  Music,
  LogOut,
  UserPlus,
  Lock,
  AlertCircle,
  Trash2,
  Crown,
  Headphones,
  RefreshCw,
} from 'lucide-react';
import type { LiveReaction, QueueItem, Track } from '../types';
import { SAMPLE_TRACKS } from '../assets/sampleTracks';
import { MOOD_CONFIGS } from '../features/mood/moodConfigs';
import { getMemberRoleForUser, useRoomStore } from '../stores/useRoomStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useYouTubeSearch } from '../hooks/useYouTubeSearch';
import { useRealtimeRoom } from '../hooks/useRealtimeRoom';
import { convertYouTubeResultToTrack } from '../services/youtubeSearch';
import { getRoomById } from '../services/roomService';
import { getAutoAdvanceSchedule } from '../services/playbackService';
import {
  computeEmojiReactionCounts,
  STAGE_REACTION_EMOJIS,
} from '../services/chatService';
import {
  ROLE_META,
  canControlPlayback,
  canManageQueue,
  canParticipateInRoom,
  getUnauthorizedActionMessage,
} from '../utils/roomPermissions';
import { formatTime, getCurrentIsoTimestamp } from '../utils/time';
import { generateUniqueId } from '../utils/id';
import { VinylRecord3D } from '../components/music/VinylRecord3D';
import { YouTubeStagePlayer } from '../components/music/YouTubeStagePlayer';
import { AudioWaveformVisualizer } from '../components/music/AudioWaveformVisualizer';
import { RoomMembersPanel } from '../components/rooms/RoomMembersPanel';
import { RoomChatPanel } from '../components/rooms/RoomChatPanel';
import { PrivateInvitePanel } from '../components/rooms/PrivateInvitePanel';
import { LiquidButton } from '../components/ui/LiquidButton';
import { GlassCard } from '../components/ui/GlassCard';

const YouTubeIcon = ({ className = 'w-3.5 h-3.5' }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

export const RoomPage: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    playbackState,
    isSyncingPlayback,
    playbackError,
    autoplayBlocked,
    isLocallyPaused,
    syncNonce,
    pause,
    setCurrentTrack,
    updateProgress,
    setAutoplayBlocked,
    setListenerLocalPause,
    setPlaybackError,
    setRoomControls,
    loadRoomPlaybackState,
    syncRoomPlayback,
    resetRoomPlayback,
  } = usePlayerStore();

  const {
    activeRoom,
    setActiveRoom,
    members,
    isLoadingMembers,
    membershipError,
    clearMembershipError,
    loadRoomMembers,
    joinRoom,
    leaveRoom,
    assignMemberRole,
    removeMember,
    queue,
    isLoadingQueue,
    queueError,
    clearQueueError,
    setQueue,
    loadRoomQueue,
    suggestTrackToQueue,
    castQueueVote,
    updateQueueItemStatus,
    removeQueueItem,
    messages,
    isLoadingMessages,
    isLoadingOlderMessages,
    hasMoreOlderMessages,
    chatError,
    loadRoomMessages,
    loadOlderMessages,
    sendChatMessage,
    retryFailedMessage,
    dismissFailedMessage,
    deleteChatMessage,
    clearMessages,
    clearChatError,
    liveReactions,
    addReaction,
  } = useRoomStore();

  const [isAddSongModalOpen, setIsAddSongModalOpen] = useState(false);
  const [isInvitePanelOpen, setIsInvitePanelOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'youtube' | 'preset'>('youtube');
  const [activeTab, setActiveTab] = useState<'queue' | 'chat' | 'members'>('queue');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isLoadingRoom, setIsLoadingRoom] = useState(true);
  const [roomLoadError, setRoomLoadError] = useState<string | null>(null);
  const [roomNotFound, setRoomNotFound] = useState(false);
  const [roomReloadKey, setRoomReloadKey] = useState(0);
  const [isMembershipBusy, setIsMembershipBusy] = useState(false);
  const [busyQueueItemId, setBusyQueueItemId] = useState<string | null>(null);
  const [isSubmittingTrack, setIsSubmittingTrack] = useState(false);
  const [modalQueueError, setModalQueueError] = useState<string | null>(null);
  const [ytStageError, setYtStageError] = useState<string | null>(null);

  const handledEndKeyRef = useRef<string | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const isAdvancingRef = useRef<boolean>(false);

  const {
    query: ytQuery,
    setQuery: setYtQuery,
    results: ytResults,
    nextPageToken: ytNextPageToken,
    isLoading: isYtLoading,
    isLoadingMore: isYtLoadingMore,
    error: ytError,
    hasSearched: ytHasSearched,
    loadMore: loadMoreYt,
  } = useYouTubeSearch({ debounceMs: 450 });

  const currentUserRole = getMemberRoleForUser(members, user?.id);
  const canControl = canControlPlayback(currentUserRole);
  const canManageRoomQueue = canManageQueue(currentUserRole);
  const isMember = canParticipateInRoom(currentUserRole);

  const {
    realtimeStatus,
    realtimeError,
    broadcastPlaybackSync,
    broadcastReaction,
  } = useRealtimeRoom(activeRoom?.id, {
    isMember,
  });

  const showNotice = useCallback((message: string) => {
    setStatusMessage(null);
    setPermissionNotice(message);
  }, []);

  const showStatus = useCallback(
    (message: string) => {
      setPermissionNotice(null);
      clearMembershipError();
      setStatusMessage(message);
      setTimeout(() => setStatusMessage(null), 3000);
    },
    [clearMembershipError]
  );

  // Initialize room metadata and membership list from live room state
  useEffect(() => {
    let isCancelled = false;

    const hydrateRoom = async () => {
      if (!roomId) {
        setActiveRoom(null);
        setRoomNotFound(true);
        setRoomLoadError(null);
        setIsLoadingRoom(false);
        return;
      }

      setIsLoadingRoom(true);
      setRoomLoadError(null);
      setRoomNotFound(false);
      useRoomStore.getState().setMembers([]);
      useRoomStore.getState().setQueue([]);
      clearQueueError();
      clearMessages();
      resetRoomPlayback();
      handledEndKeyRef.current = null;

      try {
        const storeRooms = useRoomStore.getState().rooms;
        const fromStore =
          storeRooms.find((r) => r.id === roomId) ||
          (useRoomStore.getState().activeRoom?.id === roomId
            ? useRoomStore.getState().activeRoom
            : null);

        const resolvedRoom = fromStore || (await getRoomById(roomId));
        if (isCancelled) return;

        if (!resolvedRoom) {
          setActiveRoom(null);
          setRoomNotFound(true);
          setIsLoadingRoom(false);
          return;
        }

        setActiveRoom(resolvedRoom);
        setIsInvitePanelOpen(Boolean(resolvedRoom.is_private && resolvedRoom.created_by === useAuthStore.getState().user?.id));
        await loadRoomMembers(resolvedRoom.id);
        if (isCancelled) return;

        const hydratedRole = getMemberRoleForUser(
          useRoomStore.getState().members,
          useAuthStore.getState().user?.id
        );
        if (!canParticipateInRoom(hydratedRole) && !usePlayerStore.getState().currentTrack) {
          setCurrentTrack(resolvedRoom.current_track || null, false);
        }

        setIsLoadingRoom(false);
      } catch (err) {
        if (isCancelled) return;
        setActiveRoom(null);
        setRoomLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load this public listening room right now.'
        );
        setIsLoadingRoom(false);
      }
    };

    void hydrateRoom();
    return () => {
      isCancelled = true;
    };
  }, [roomId, roomReloadKey, setActiveRoom, loadRoomMembers, setCurrentTrack, clearQueueError, clearMessages, resetRoomPlayback]);

  // Clear room playback bindings & timers on unmount
  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      resetRoomPlayback();
    };
  }, [resetRoomPlayback]);

  // Clear pending auto-advance fallback timer whenever server playback version advances
  useEffect(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, [playbackState?.version, playbackState?.track_id]);

  // Fetch persisted queue, votes, chat messages, and playback_state for active members
  useEffect(() => {
    if (!activeRoom?.id || !isMember || !user?.id) {
      setQueue([]);
      clearMessages();
      return;
    }
    void loadRoomQueue(activeRoom.id, user.id);
    void loadRoomMessages(activeRoom.id);
    void loadRoomPlaybackState(activeRoom.id, activeRoom.current_track ?? null);
  }, [
    activeRoom?.id,
    activeRoom?.current_track,
    isMember,
    user?.id,
    loadRoomQueue,
    loadRoomMessages,
    loadRoomPlaybackState,
    setQueue,
    clearMessages,
  ]);

  const handleJoinRoom = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (!activeRoom) {
      showNotice('Room details are still loading or unavailable.');
      return;
    }
    setIsMembershipBusy(true);
    try {
      const { alreadyMember, error } = await joinRoom(activeRoom.id, user);
      if (error) {
        showNotice(error);
        return;
      }
      showStatus(
        alreadyMember
          ? 'You are already a member of this room.'
          : 'Joined room as Listener! You can now suggest tracks, vote, and chat.'
      );
    } finally {
      setIsMembershipBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!user || !activeRoom) return;
    setIsMembershipBusy(true);
    try {
      const { error } = await leaveRoom(activeRoom.id, user.id);
      if (error) {
        showNotice(error);
        return;
      }
      showStatus('You left this room.');
    } finally {
      setIsMembershipBusy(false);
    }
  };

  const handleAssignRole = async (targetUserId: string, role: 'dj' | 'listener') => {
    if (!user || !activeRoom) return;
    if (currentUserRole !== 'host') {
      showNotice(getUnauthorizedActionMessage('role_manage', currentUserRole));
      return;
    }
    const { error } = await assignMemberRole(activeRoom.id, user.id, targetUserId, role);
    if (error) {
      showNotice(error);
      return;
    }
    showStatus(role === 'dj' ? 'DJ privileges assigned.' : 'DJ privileges removed.');
  };

  const handleRemoveMember = async (targetUserId: string) => {
    if (!user || !activeRoom) return;
    if (currentUserRole !== 'host') {
      showNotice(getUnauthorizedActionMessage('member_remove', currentUserRole));
      return;
    }
    const { error } = await removeMember(activeRoom.id, user.id, targetUserId);
    if (error) {
      showNotice(error);
      return;
    }
    showStatus('Member removed from the room.');
  };

  const syncAndBroadcastPlayback = useCallback(
    async (params: {
      roomId: string;
      trackId: string | null;
      isPlaying: boolean;
      positionSeconds: number;
      expectedVersion?: number;
      fallbackTrack?: Track | null;
    }) => {
      const res = await syncRoomPlayback(params);
      if (!res.error && res.snapshot) {
        broadcastPlaybackSync(res.snapshot);
      }
      return res;
    },
    [syncRoomPlayback, broadcastPlaybackSync]
  );

  const advanceToNextTrack = useCallback(
    async (options: {
      fromTrackEnded: boolean;
      expectedVersionOverride?: number;
    }) => {
      if (!activeRoom || !user || isAdvancingRef.current) return;
      if (!canControlPlayback(getMemberRoleForUser(useRoomStore.getState().members, user.id))) {
        return;
      }

      isAdvancingRef.current = true;
      try {
        const latestQueue = useRoomStore.getState().queue;
        const latestPlayer = usePlayerStore.getState();
        const nextInLine = latestQueue.find(
          (item) => item.status === 'queued' && item.track
        );

        if (nextInLine && nextInLine.track) {
          setBusyQueueItemId(nextInLine.id);
          const { conflict, error } = await syncAndBroadcastPlayback({
            roomId: activeRoom.id,
            trackId: nextInLine.track_id,
            isPlaying: true,
            positionSeconds: 0,
            expectedVersion: options.expectedVersionOverride,
            fallbackTrack: nextInLine.track,
          });

          if (conflict) {
            return;
          }
          if (error) {
            showNotice(error);
            return;
          }

          const statusRes = await updateQueueItemStatus(
            activeRoom.id,
            user.id,
            nextInLine.id,
            'played'
          );
          if (statusRes.error) {
            showNotice(statusRes.error);
          } else if (!options.fromTrackEnded) {
            showStatus(`Now playing: ${nextInLine.track.title}`);
          }
        } else if (options.fromTrackEnded) {
          await syncAndBroadcastPlayback({
            roomId: activeRoom.id,
            trackId: latestPlayer.currentTrack?.id ?? null,
            isPlaying: false,
            positionSeconds:
              latestPlayer.duration || latestPlayer.currentTime || 0,
            expectedVersion: options.expectedVersionOverride,
            fallbackTrack: latestPlayer.currentTrack,
          });
        } else {
          showNotice('Queue is empty. Suggest a track first to advance playback.');
        }
      } finally {
        setBusyQueueItemId(null);
        isAdvancingRef.current = false;
      }
    },
    [activeRoom, user, syncAndBroadcastPlayback, updateQueueItemStatus, showNotice, showStatus]
  );

  const handleTrackEnded = useCallback(
    (endedTrackOrVideoId: string) => {
      if (!activeRoom || !user) return;

      const schedule = getAutoAdvanceSchedule(currentUserRole, members, user.id);
      if (!schedule.canAdvance) {
        pause();
        return;
      }

      const currentVersion = playbackState?.version;
      const dedupeKey = `${currentTrack?.id ?? endedTrackOrVideoId}@v${currentVersion ?? 0}`;
      if (handledEndKeyRef.current === dedupeKey) {
        return;
      }
      handledEndKeyRef.current = dedupeKey;

      const executeAdvance = () => {
        const latestPs = usePlayerStore.getState().playbackState;
        if (
          currentVersion !== undefined &&
          latestPs &&
          latestPs.version !== currentVersion
        ) {
          return;
        }
        void advanceToNextTrack({
          fromTrackEnded: true,
          expectedVersionOverride: currentVersion,
        });
      };

      if (schedule.delayMs <= 0) {
        executeAdvance();
      } else {
        if (autoAdvanceTimerRef.current !== null) {
          window.clearTimeout(autoAdvanceTimerRef.current);
        }
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          autoAdvanceTimerRef.current = null;
          executeAdvance();
        }, schedule.delayMs);
      }
    },
    [
      activeRoom,
      user,
      currentUserRole,
      members,
      playbackState?.version,
      currentTrack?.id,
      pause,
      advanceToNextTrack,
    ]
  );

  const handleListenerLocalPause = useCallback(() => {
    if (canControl) return;
    setListenerLocalPause(true);
    showStatus('Paused locally — the room continues playing live.');
  }, [canControl, setListenerLocalPause, showStatus]);

  const handleListenerLocalResume = useCallback(async () => {
    if (!activeRoom || !isMember) return;
    setListenerLocalPause(false);
    await loadRoomPlaybackState(activeRoom.id, activeRoom.current_track ?? null);
    showStatus('Resumed and resynced to live room position.');
  }, [activeRoom, isMember, setListenerLocalPause, loadRoomPlaybackState, showStatus]);

  const handleUnauthorizedSeekCorrected = useCallback(() => {
    showNotice('Playback position is controlled by the Room Host or DJ. Restored live room sync.');
  }, [showNotice]);

  const handlePlaybackToggle = useCallback(async () => {
    if (!canControl) {
      if (isMember && playbackState?.is_playing) {
        if (isLocallyPaused) {
          await handleListenerLocalResume();
        } else {
          handleListenerLocalPause();
        }
        return;
      }
      showNotice(getUnauthorizedActionMessage('playback', currentUserRole));
      return;
    }
    if (!activeRoom) return;

    const targetTrack =
      currentTrack || queue[0]?.track || activeRoom.current_track || null;
    if (!targetTrack) {
      showNotice('Suggest a track in the queue first to start playback.');
      return;
    }

    if (!currentTrack && queue[0]) {
      await advanceToNextTrack({ fromTrackEnded: false });
      return;
    }

    const { error } = await syncAndBroadcastPlayback({
      roomId: activeRoom.id,
      trackId: targetTrack.id,
      isPlaying: !isPlaying,
      positionSeconds: currentTime,
      fallbackTrack: targetTrack,
    });
    if (error) {
      showNotice(error);
    }
  }, [
    canControl,
    isMember,
    playbackState?.is_playing,
    isLocallyPaused,
    handleListenerLocalResume,
    handleListenerLocalPause,
    currentUserRole,
    activeRoom,
    currentTrack,
    queue,
    isPlaying,
    currentTime,
    advanceToNextTrack,
    syncAndBroadcastPlayback,
    showNotice,
  ]);

  const handlePlaybackSeek = useCallback(
    async (seconds: number) => {
      if (!canControl) {
        showNotice(getUnauthorizedActionMessage('playback', currentUserRole));
        return;
      }
      if (!activeRoom || !currentTrack) return;

      const { error } = await syncAndBroadcastPlayback({
        roomId: activeRoom.id,
        trackId: currentTrack.id,
        isPlaying,
        positionSeconds: seconds,
        fallbackTrack: currentTrack,
      });
      if (error) {
        showNotice(error);
      }
    },
    [canControl, currentUserRole, activeRoom, currentTrack, isPlaying, syncAndBroadcastPlayback, showNotice]
  );

  const handleNativeYouTubePlay = useCallback(
    (seconds: number) => {
      if (!canControl || !activeRoom || !currentTrack) return;
      void syncAndBroadcastPlayback({
        roomId: activeRoom.id,
        trackId: currentTrack.id,
        isPlaying: true,
        positionSeconds: seconds,
        fallbackTrack: currentTrack,
      });
    },
    [canControl, activeRoom, currentTrack, syncAndBroadcastPlayback]
  );

  const handleNativeYouTubePause = useCallback(
    (seconds: number) => {
      if (!canControl || !activeRoom || !currentTrack) return;
      void syncAndBroadcastPlayback({
        roomId: activeRoom.id,
        trackId: currentTrack.id,
        isPlaying: false,
        positionSeconds: seconds,
        fallbackTrack: currentTrack,
      });
    },
    [canControl, activeRoom, currentTrack, syncAndBroadcastPlayback]
  );

  const handleNativeYouTubeSeek = useCallback(
    (seconds: number) => {
      if (!canControl || !activeRoom || !currentTrack) return;
      void syncAndBroadcastPlayback({
        roomId: activeRoom.id,
        trackId: currentTrack.id,
        isPlaying,
        positionSeconds: seconds,
        fallbackTrack: currentTrack,
      });
    },
    [canControl, activeRoom, currentTrack, isPlaying, syncAndBroadcastPlayback]
  );

  const handleSkipNext = async () => {
    if (!canControl) {
      showNotice(getUnauthorizedActionMessage('playback', currentUserRole));
      return;
    }
    await advanceToNextTrack({ fromTrackEnded: false });
  };

  // Connect GlobalAudioPlayer controls cleanly to room authorization & RPC sync
  useEffect(() => {
    if (!activeRoom?.id) {
      setRoomControls(null);
      return;
    }
    setRoomControls({
      roomId: activeRoom.id,
      onTogglePlay: () => {
        void handlePlaybackToggle();
      },
      onSeek: (seconds) => {
        void handlePlaybackSeek(seconds);
      },
      onTrackEnded: handleTrackEnded,
    });
    return () => {
      setRoomControls(null);
    };
  }, [
    activeRoom?.id,
    handlePlaybackToggle,
    handlePlaybackSeek,
    handleTrackEnded,
    setRoomControls,
  ]);

  const handleOpenSuggestModal = () => {
    if (!isMember) {
      showNotice(getUnauthorizedActionMessage('participate', currentUserRole));
      return;
    }
    setModalQueueError(null);
    setIsAddSongModalOpen(true);
  };

  const handleVoteTrack = async (queueItemId: string, voteValue: 1 | -1) => {
    if (!isMember || !user || !activeRoom) {
      showNotice(getUnauthorizedActionMessage('participate', currentUserRole));
      return;
    }
    if (busyQueueItemId === queueItemId) return;

    setBusyQueueItemId(queueItemId);
    try {
      const { error } = await castQueueVote(
        activeRoom.id,
        queueItemId,
        user.id,
        voteValue
      );
      if (error) {
        showNotice(error);
      }
    } finally {
      setBusyQueueItemId(null);
    }
  };

  const handleRemoveQueueItem = async (item: QueueItem) => {
    if (!user || !activeRoom) return;
    const isSubmitter = item.added_by === user.id;
    if (!canManageRoomQueue && !isSubmitter) {
      showNotice(getUnauthorizedActionMessage('queue_manage', currentUserRole));
      return;
    }
    if (busyQueueItemId === item.id) return;

    setBusyQueueItemId(item.id);
    try {
      const { error } = await removeQueueItem(activeRoom.id, user.id, item.id);
      if (error) {
        showNotice(error);
        return;
      }
      showStatus('Removed track from the room queue.');
    } finally {
      setBusyQueueItemId(null);
    }
  };

  const handleSendReaction = async (emoji: string) => {
    if (!isMember || !user || !activeRoom) {
      showNotice(getUnauthorizedActionMessage('participate', currentUserRole));
      return;
    }

    const reaction: LiveReaction = {
      id: generateUniqueId('rx'),
      room_id: activeRoom.id,
      user_id: user.id,
      emoji,
      created_at: getCurrentIsoTimestamp(),
    };

    // Instant floating animation across active Realtime members + persistent DB record
    addReaction(reaction);
    broadcastReaction(reaction);

    const { error } = await sendChatMessage(activeRoom.id, user, emoji);
    if (error) {
      showNotice(error);
    }
  };

  const handleAddTrackToQueue = async (track: Track) => {
    if (!isMember || !user || !activeRoom) {
      showNotice(getUnauthorizedActionMessage('participate', currentUserRole));
      return;
    }
    if (isSubmittingTrack) return;

    setIsSubmittingTrack(true);
    setModalQueueError(null);
    try {
      const { error } = await suggestTrackToQueue(activeRoom.id, user.id, track);
      if (error) {
        setModalQueueError(error);
        return;
      }
      setIsAddSongModalOpen(false);
      showStatus(`Added "${track.title}" to the room queue.`);
    } finally {
      setIsSubmittingTrack(false);
    }
  };

  const handleCopyRoomLink = () => {
    const shareUrl = window.location.href;
    navigator.clipboard?.writeText(shareUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const reactionCounts = computeEmojiReactionCounts(messages);
  const moodConfig = activeRoom ? MOOD_CONFIGS[activeRoom.mood] : MOOD_CONFIGS.chill;
  const activeAlert =
    permissionNotice ||
    membershipError ||
    queueError ||
    realtimeError ||
    playbackError ||
    ytStageError ||
    chatError;
  const memberCount = isLoadingMembers
    ? (activeRoom?.member_count ?? 0)
    : members.length;

  if (isLoadingRoom) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-8 py-16">
        <div className="rounded-3xl liquid-glass border border-white/10 p-10 text-center space-y-4">
          <Loader2 className="w-8 h-8 text-[#F09ACB] animate-spin mx-auto" />
          <p className="text-base font-semibold text-[#F8F4FC]">Tuning into listening room...</p>
          <p className="text-xs text-[#C4B8D4]">Loading room details from VibeRoom.</p>
        </div>
      </div>
    );
  }

  if (roomLoadError || roomNotFound || !activeRoom) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-16">
        <div className="rounded-[28px] liquid-glass-panel p-10 text-center space-y-4">
          <AlertCircle className="w-9 h-9 text-rose-400 mx-auto" />
          <h1 className="text-xl font-bold text-[#F8F4FC]">
            {roomLoadError ? 'Unable to load listening room' : 'Room unavailable or private'}
          </h1>
          <p className="text-xs text-[#C4B8D4] max-w-md mx-auto leading-relaxed">
            {roomLoadError ||
              'This room either does not exist or is an invitation-only private room that requires a valid invite link or code.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {roomLoadError && (
              <LiquidButton
                variant="glass"
                size="sm"
                onClick={() => setRoomReloadKey((prev) => prev + 1)}
              >
                Retry
              </LiquidButton>
            )}
            <LiquidButton variant="accent" size="sm" onClick={() => navigate('/join')}>
              <Lock className="w-3.5 h-3.5" />
              <span>Join with Invite</span>
            </LiquidButton>
            <LiquidButton variant="primary" size="sm" onClick={() => navigate('/discover')}>
              Back to Discover
            </LiquidButton>
          </div>
        </div>
      </div>
    );
  }

  // Strictly block private room stage view if the user lost membership or is not invited
  if (activeRoom.is_private && !isMember && !isLoadingMembers) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-8 py-16">
        <div className="rounded-[28px] liquid-glass-panel p-10 text-center space-y-4">
          <Lock className="w-9 h-9 text-[#F09ACB] mx-auto" />
          <h1 className="text-xl font-bold text-[#F8F4FC]">Private Room Access Required</h1>
          <p className="text-xs text-[#C4B8D4] max-w-md mx-auto leading-relaxed">
            You are not an active member of this private room. Ask the Host for an invitation link or code to join.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <LiquidButton variant="primary" size="sm" onClick={() => navigate('/join')}>
              <Lock className="w-3.5 h-3.5" />
              <span>Redeem Invite</span>
            </LiquidButton>
            <LiquidButton variant="glass" size="sm" onClick={() => navigate('/discover')}>
              Back to Discover
            </LiquidButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-3 sm:pt-5 space-y-5 sm:space-y-6">
      {/* Floating Animated Emojis Canvas */}
      <div className="fixed bottom-28 right-6 sm:right-8 pointer-events-none z-50 flex flex-col gap-3 items-end">
        <AnimatePresence>
          {liveReactions.slice(-6).map((rx) => (
            <motion.div
              key={rx.id}
              initial={{ opacity: 0, y: 24, scale: 0.6 }}
              animate={{ opacity: 1, y: 0, scale: 1.15 }}
              exit={{ opacity: 0, y: -36, scale: 0.85 }}
              transition={{ duration: 0.45, type: 'spring' }}
              className="text-3xl sm:text-4xl filter drop-shadow-[0_0_12px_rgba(240,154,203,0.45)]"
            >
              {rx.emoji}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 1. Room Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-6 rounded-[26px] liquid-glass-panel relative overflow-hidden">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-[#F09ACB]/25 to-[#8B5CF6]/25 border border-[#F09ACB]/35 flex items-center justify-center text-[#F09ACB] shadow-[0_0_18px_rgba(240,154,203,0.22)] shrink-0">
            <Radio className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-bold text-[#F8F4FC] tracking-tight truncate max-w-full">
                {activeRoom?.name}
              </h1>
              {activeRoom?.is_private && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F09ACB]/18 border border-[#F09ACB]/45 text-[#F8F4FC]">
                  <Lock className="w-3 h-3 text-[#F09ACB]" />
                  <span>Private</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full liquid-pill text-[#F8F4FC]">
                <span>{moodConfig.emoji}</span>
                <span>{moodConfig.label}</span>
              </span>
              {currentUserRole ? (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${ROLE_META[currentUserRole].badgeClass}`}
                >
                  {currentUserRole === 'host' && <Crown className="w-3 h-3" />}
                  {currentUserRole === 'dj' && <Disc3 className="w-3 h-3" />}
                  {currentUserRole === 'listener' && <Headphones className="w-3 h-3" />}
                  <span>{ROLE_META[currentUserRole].label}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/15 text-[#C4B8D4]">
                  Preview Mode
                </span>
              )}

              {/* Authoritative Sync Connection Indicator */}
              {isMember && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-mono px-2.5 py-0.5 rounded-full border ${
                    realtimeStatus === 'subscribed'
                      ? 'bg-[#B69AFF]/15 text-[#F8F4FC] border-[#B69AFF]/40'
                      : realtimeStatus === 'error'
                      ? 'bg-rose-500/15 text-rose-200 border-rose-500/35'
                      : 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      realtimeStatus === 'subscribed'
                        ? 'bg-[#F09ACB]'
                        : realtimeStatus === 'error'
                        ? 'bg-rose-400'
                        : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                  <span>
                    {realtimeStatus === 'subscribed'
                      ? 'Synced Live'
                      : realtimeStatus === 'error'
                      ? 'Sync Reconnecting'
                      : 'Connecting Sync...'}
                  </span>
                </span>
              )}
            </div>
            {activeRoom?.description && (
              <p className="text-xs text-[#C4B8D4] mt-1 leading-relaxed">
                {activeRoom.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
          {activeRoom?.is_private && currentUserRole === 'host' && (
            <LiquidButton
              variant="accent"
              size="sm"
              onClick={() => setIsInvitePanelOpen((prev) => !prev)}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{isInvitePanelOpen ? 'Hide Invites' : 'Invite Friends'}</span>
            </LiquidButton>
          )}

          {!activeRoom?.is_private && (
            <motion.button
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={handleCopyRoomLink}
              className="flex items-center gap-1.5 text-xs font-medium liquid-pill text-[#F8F4FC] px-3.5 py-2 rounded-full cursor-pointer"
            >
              {copiedInvite ? (
                <Check className="w-3.5 h-3.5 text-[#F09ACB]" />
              ) : (
                <Share2 className="w-3.5 h-3.5 text-[#B69AFF]" />
              )}
              <span>{copiedInvite ? 'Link Copied' : 'Share Room'}</span>
            </motion.button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className="flex items-center gap-1.5 text-xs font-mono text-[#F8F4FC] bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 px-3.5 py-2 rounded-full transition cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#B69AFF]" />
            <span>{memberCount} listening</span>
          </button>

          {!currentUserRole ? (
            <LiquidButton
              variant="primary"
              size="sm"
              onClick={handleJoinRoom}
              disabled={isMembershipBusy || isLoadingMembers}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isMembershipBusy ? 'Joining...' : 'Join Room'}</span>
            </LiquidButton>
          ) : currentUserRole !== 'host' ? (
            <LiquidButton
              variant="danger"
              size="sm"
              onClick={handleLeaveRoom}
              disabled={isMembershipBusy || isLoadingMembers}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isMembershipBusy ? 'Leaving...' : 'Leave Room'}</span>
            </LiquidButton>
          ) : null}
        </div>
      </div>

      {/* Membership / Permission Feedback Banners */}
      <AnimatePresence>
        {activeAlert && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role="alert"
            className="rounded-2xl bg-amber-500/10 border border-amber-500/35 px-4 py-3 text-xs text-amber-100 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{activeAlert}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPermissionNotice(null);
                clearMembershipError();
                clearQueueError();
                clearChatError();
                setPlaybackError(null);
                setYtStageError(null);
              }}
              className="text-amber-200/80 hover:text-white text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </motion.div>
        )}

        {statusMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role="status"
            className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2.5"
          >
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Host Private Room Invitation Management Drawer */}
      <AnimatePresence>
        {activeRoom?.is_private && isInvitePanelOpen && user && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
          >
            <PrivateInvitePanel
              roomId={activeRoom.id}
              userId={user.id}
              isHost={currentUserRole === 'host'}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-Member Join Prompt (public rooms only) */}
      {!activeRoom?.is_private && !currentUserRole && !isLoadingMembers && (
        <div className="rounded-2xl liquid-glass border border-purple-500/30 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-gray-200">
            You are currently previewing this room. Join as a Listener to suggest songs, vote in the queue, and chat.
          </p>
          <LiquidButton
            variant="primary"
            size="sm"
            onClick={handleJoinRoom}
            disabled={isMembershipBusy}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{isMembershipBusy ? 'Joining...' : 'Join Room as Listener'}</span>
          </LiquidButton>
        </div>
      )}

      {/* 2. Main Stage: 3D Turntable Vinyl (Left) & Queue/Chat/Members (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Stage: Player, Now Playing & Sync Controls */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <div className="relative rounded-[28px] liquid-glass-panel p-4 sm:p-7 flex flex-col items-center text-center overflow-hidden">
            {/* Top Light Accent */}
            <span className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#F09ACB]/60 to-transparent pointer-events-none" />

            {/* Official YouTube Stage Player or Signature 3D Vinyl Turntable */}
            {currentTrack?.provider === 'youtube' ? (
              <YouTubeStagePlayer
                track={currentTrack}
                isPlaying={isPlaying}
                targetPositionSeconds={currentTime}
                authoritativePlaybackState={playbackState}
                isLocallyPaused={isLocallyPaused}
                syncNonce={syncNonce}
                volume={volume}
                isMuted={isMuted}
                canControl={canControl}
                canSkipNext={queue.length > 0}
                autoplayBlocked={autoplayBlocked}
                onAutoplayBlockedChange={setAutoplayBlocked}
                onProgress={updateProgress}
                onNativePlay={handleNativeYouTubePlay}
                onNativePause={handleNativeYouTubePause}
                onNativeSeek={handleNativeYouTubeSeek}
                onListenerLocalPause={handleListenerLocalPause}
                onListenerLocalResume={handleListenerLocalResume}
                onUnauthorizedSeekCorrected={handleUnauthorizedSeekCorrected}
                onTrackEnded={handleTrackEnded}
                onPlayerError={setYtStageError}
                onResyncRequested={() => {
                  if (activeRoom && isMember) {
                    void loadRoomPlaybackState(
                      activeRoom.id,
                      activeRoom.current_track ?? null
                    );
                  }
                }}
                onSkipNext={() => void handleSkipNext()}
              />
            ) : currentTrack ? (
              <VinylRecord3D
                track={currentTrack}
                isPlaying={isPlaying}
                onTogglePlay={() => void handlePlaybackToggle()}
              />
            ) : (
              <div className="w-full aspect-video rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <Disc3 className="w-10 h-10 text-purple-400/80" />
                <p className="text-sm font-bold text-white">No track playing yet</p>
                <p className="text-xs text-gray-400 max-w-sm">
                  Suggest a YouTube song or preset track in the room queue, then press Play Next to start synchronized listening.
                </p>
              </div>
            )}

            {/* Track Info */}
            <div className="mt-4 space-y-1">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {currentTrack?.provider === 'youtube' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30">
                    <YouTubeIcon className="w-3 h-3" />
                    <span>Now Playing • YouTube</span>
                  </span>
                )}
                {playbackState && (
                  <span className="text-[10px] font-mono text-gray-400 bg-white/[0.04] border border-white/10 px-2 py-0.5 rounded-full">
                    Sync v{playbackState.version}
                  </span>
                )}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {currentTrack?.title || 'Waiting for Track'}
              </h2>
              <p className="text-sm text-purple-400 font-semibold tracking-wide">
                {currentTrack?.artist || activeRoom?.name}
              </p>
              {currentTrack?.album && (
                <p className="text-xs text-gray-500 font-mono">{currentTrack.album}</p>
              )}
            </div>

            {/* Interactive Audio Waveform Visualizer & Seek */}
            <div className="w-full max-w-md mt-6 space-y-1.5">
              <AudioWaveformVisualizer
                isPlaying={isPlaying}
                currentTime={currentTime}
                duration={duration}
                canSeek={canControl}
                onSeek={(seconds) => void handlePlaybackSeek(seconds)}
                barCount={38}
                height={40}
              />
              <div className="flex justify-between text-[11px] text-gray-400 font-mono tabular-nums px-1">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Host / DJ Playback Controls */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
              <motion.button
                whileHover={canControl ? { scale: 1.06 } : undefined}
                whileTap={canControl ? { scale: 0.94 } : undefined}
                disabled={isSyncingPlayback}
                onClick={() => void handlePlaybackToggle()}
                className={`w-14 h-14 rounded-full bg-[#F8F4FC] hover:bg-white text-[#17112F] flex items-center justify-center shadow-[0_10px_28px_rgba(248,244,252,0.28)] cursor-pointer transition disabled:opacity-50 ${
                  !canControl ? 'opacity-65' : ''
                }`}
                title={
                  canControl
                    ? isPlaying
                      ? 'Pause shared room playback'
                      : 'Play shared room playback'
                    : isMember && playbackState?.is_playing
                    ? isLocallyPaused
                      ? 'Resume live sync playback'
                      : 'Pause playback locally'
                    : 'Host or DJ role required to control playback'
                }
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 fill-current" />
                ) : (
                  <Play className="w-6 h-6 ml-0.5 fill-current" />
                )}
              </motion.button>

              <LiquidButton
                variant="glass"
                size="md"
                disabled={isSyncingPlayback}
                onClick={() => void handleSkipNext()}
                className={`font-semibold ${!canControl ? 'opacity-65' : ''}`}
              >
                <SkipForward className="w-4 h-4 text-[#F09ACB]" />
                <span>Play Next in Queue</span>
              </LiquidButton>

              {isMember && activeRoom && (
                <LiquidButton
                  variant="glass"
                  size="sm"
                  disabled={isSyncingPlayback}
                  onClick={() =>
                    void loadRoomPlaybackState(
                      activeRoom.id,
                      activeRoom.current_track ?? null
                    )
                  }
                  title="Resync player to live room timestamp"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#B69AFF] ${
                      isSyncingPlayback ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Resync</span>
                </LiquidButton>
              )}
            </div>

            {!canControl && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] text-zinc-400">
                <Lock className="w-3 h-3 text-amber-300" />
                <span>
                  {isMember && playbackState?.is_playing
                    ? isLocallyPaused
                      ? 'Paused locally — click Play or Resume Live Sync to rejoin.'
                      : 'Shared track & seek controls belong to Host/DJ. You can pause locally.'
                    : 'Shared playback controls require Host or DJ role.'}
                </span>
              </div>
            )}

            {/* Live Track Reactions Picker */}
            <div className="mt-7 pt-5 border-t border-white/10 w-full flex flex-col items-center gap-2.5">
              <span className="text-[11px] uppercase tracking-wider text-[#C4B8D4] font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#F09ACB]" />
                <span>React to currently playing music</span>
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {STAGE_REACTION_EMOJIS.map((emoji) => {
                  const count = reactionCounts[emoji] ?? 0;
                  return (
                    <motion.button
                      key={emoji}
                      whileHover={{ scale: 1.12, y: -2 }}
                      whileTap={{ scale: 0.92 }}
                      onClick={() => void handleSendReaction(emoji)}
                      className="inline-flex items-center gap-1.5 text-xl px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-[#F09ACB]/18 border border-white/12 hover:border-[#F09ACB]/45 shadow-md transition-colors cursor-pointer select-none"
                      title={`React ${emoji} (${count} persisted in room)`}
                    >
                      <span>{emoji}</span>
                      {count > 0 && (
                        <span className="text-[11px] font-mono font-bold text-[#F09ACB]">
                          {count}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Stage: Democratic Queue, Live Chat & Members Tabs */}
        <div className="lg:col-span-5 flex flex-col rounded-[28px] liquid-glass-panel overflow-hidden min-h-[460px] h-[540px] lg:h-[680px] min-w-0">
          {/* Tab Selector */}
          <div className="flex border-b border-white/10 bg-white/[0.03]">
            <button
              onClick={() => setActiveTab('queue')}
              className={`flex-1 py-4 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                activeTab === 'queue' ? 'text-[#F8F4FC]' : 'text-[#968AA8] hover:text-[#F8F4FC]'
              }`}
            >
              <ListMusic className="w-4 h-4 text-[#F09ACB]" />
              <span>Queue ({queue.length})</span>
              {activeTab === 'queue' && (
                <motion.div
                  layoutId="activeRoomTab"
                  className="absolute bottom-0 inset-x-0 h-0.5 bg-gradient-to-r from-[#F09ACB] to-[#B69AFF] shadow-[0_0_10px_rgba(240,154,203,0.75)]"
                />
              )}
            </button>

            <button
              onClick={() => setActiveTab('chat')}
              className={`flex-1 py-4 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                activeTab === 'chat' ? 'text-[#F8F4FC]' : 'text-[#968AA8] hover:text-[#F8F4FC]'
              }`}
            >
              <MessageSquare className="w-4 h-4 text-[#B69AFF]" />
              <span>Chat ({messages.length})</span>
              {activeTab === 'chat' && (
                <motion.div
                  layoutId="activeRoomTab"
                  className="absolute bottom-0 inset-x-0 h-0.5 bg-gradient-to-r from-[#F09ACB] to-[#B69AFF] shadow-[0_0_10px_rgba(240,154,203,0.75)]"
                />
              )}
            </button>

            <button
              onClick={() => setActiveTab('members')}
              className={`flex-1 py-4 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                activeTab === 'members' ? 'text-[#F8F4FC]' : 'text-[#968AA8] hover:text-[#F8F4FC]'
              }`}
            >
              <Users className="w-4 h-4 text-[#849BFF]" />
              <span>Members ({memberCount})</span>
              {activeTab === 'members' && (
                <motion.div
                  layoutId="activeRoomTab"
                  className="absolute bottom-0 inset-x-0 h-0.5 bg-gradient-to-r from-[#F09ACB] to-[#B69AFF] shadow-[0_0_10px_rgba(240,154,203,0.75)]"
                />
              )}
            </button>
          </div>

          {/* Tab 1: Queue Content */}
          {activeTab === 'queue' && (
            <div className="flex-1 flex flex-col p-5 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="space-y-0.5">
                  <p className="text-[11px] text-gray-400">
                    Tracks sorted democratically by net vote score.
                  </p>
                  {isMember && (
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-gray-400">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          realtimeStatus === 'subscribed'
                            ? 'bg-emerald-400'
                            : realtimeStatus === 'error'
                            ? 'bg-red-400'
                            : 'bg-amber-400 animate-pulse'
                        }`}
                      />
                      <span>
                        {realtimeStatus === 'subscribed'
                          ? 'Live queue sync'
                          : realtimeStatus === 'error'
                          ? 'Sync degraded'
                          : 'Connecting sync...'}
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isMember && activeRoom && user && (
                    <button
                      type="button"
                      onClick={() => void loadRoomQueue(activeRoom.id, user.id)}
                      disabled={isLoadingQueue}
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-gray-300 hover:text-white transition cursor-pointer disabled:opacity-50"
                      title="Refresh queue"
                      aria-label="Refresh room queue"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingQueue ? 'animate-spin' : ''}`}
                      />
                    </button>
                  )}

                  <LiquidButton
                    variant="primary"
                    size="sm"
                    onClick={handleOpenSuggestModal}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Suggest Song</span>
                  </LiquidButton>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {!isMember ? (
                  <div className="text-center py-12 px-4 space-y-3">
                    <Lock className="w-6 h-6 text-purple-300 mx-auto opacity-75" />
                    <p className="text-xs font-semibold text-gray-200">
                      Queue is visible to room members
                    </p>
                    <p className="text-[11px] text-gray-400 max-w-xs mx-auto">
                      Join this room as a Listener to view queued tracks, suggest YouTube songs, and vote.
                    </p>
                    <LiquidButton
                      variant="primary"
                      size="sm"
                      onClick={handleJoinRoom}
                      disabled={isMembershipBusy}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isMembershipBusy ? 'Joining...' : 'Join Room'}</span>
                    </LiquidButton>
                  </div>
                ) : isLoadingQueue && queue.length === 0 ? (
                  <div className="text-center py-16 text-gray-400 text-xs flex flex-col items-center gap-2">
                    <Loader2 className="w-5 h-5 text-purple-400 animate-spin" />
                    <span>Loading persisted room queue...</span>
                  </div>
                ) : queue.length === 0 ? (
                  <div className="text-center py-16 text-gray-500 text-xs font-medium">
                    Queue is empty. Be the first to suggest a track!
                  </div>
                ) : (
                  queue.map((item, index) => {
                    const canRemoveItem = canManageRoomQueue || item.added_by === user?.id;
                    const isItemBusy = busyQueueItemId === item.id;
                    const isUpvoted = item.my_vote_value === 1;
                    const isDownvoted = item.my_vote_value === -1;

                    return (
                      <motion.div
                        key={item.id}
                        layout
                        transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                        className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 hover:border-purple-400/30 transition shadow-sm"
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <span className="text-xs font-bold font-mono text-purple-400 w-5 shrink-0">
                            #{index + 1}
                          </span>
                          {item.track && (
                            <img
                              src={item.track.artwork_url || item.track.cover_url}
                              alt={item.track.title}
                              className="w-11 h-11 rounded-xl object-cover shadow-md flex-shrink-0"
                            />
                          )}
                          <div className="overflow-hidden">
                            <p className="text-xs font-bold text-white truncate">
                              {item.track?.title || 'Queued Track'}
                            </p>
                            <p className="text-[11px] text-gray-400 truncate">
                              {item.track?.artist || 'Unknown Artist'} • by{' '}
                              {item.added_by_profile?.display_name || 'Member'}
                            </p>
                            <p className="text-[10px] text-gray-500 font-mono">
                              {item.vote_count} vote{item.vote_count === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <motion.button
                            whileHover={!isItemBusy ? { scale: 1.08 } : undefined}
                            whileTap={!isItemBusy ? { scale: 0.92 } : undefined}
                            type="button"
                            disabled={isItemBusy}
                            onClick={() => void handleVoteTrack(item.id, 1)}
                            className={`p-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                              isUpvoted
                                ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-[0_0_12px_rgba(139,92,246,0.5)] border border-white/25'
                                : 'bg-white/[0.04] text-gray-300 border border-white/10 hover:border-purple-400/50 hover:text-white'
                            }`}
                            title={
                              isUpvoted
                                ? 'Remove upvote (+1)'
                                : 'Upvote (+1)'
                            }
                            aria-label={isUpvoted ? 'Remove upvote' : 'Upvote track'}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                          </motion.button>

                          <span
                            className="min-w-[2rem] text-center text-xs font-bold font-mono text-white px-1"
                            title={`Net score: ${item.vote_score} (${item.vote_count} total votes)`}
                          >
                            {item.vote_score}
                          </span>

                          <motion.button
                            whileHover={!isItemBusy ? { scale: 1.08 } : undefined}
                            whileTap={!isItemBusy ? { scale: 0.92 } : undefined}
                            type="button"
                            disabled={isItemBusy}
                            onClick={() => void handleVoteTrack(item.id, -1)}
                            className={`p-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                              isDownvoted
                                ? 'bg-rose-600/80 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)] border border-rose-300/30'
                                : 'bg-white/[0.04] text-gray-300 border border-white/10 hover:border-rose-400/50 hover:text-rose-200'
                            }`}
                            title={
                              isDownvoted
                                ? 'Remove downvote (-1)'
                                : 'Downvote (-1)'
                            }
                            aria-label={isDownvoted ? 'Remove downvote' : 'Downvote track'}
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                          </motion.button>

                          {canRemoveItem && (
                            <button
                              type="button"
                              disabled={isItemBusy}
                              onClick={() => void handleRemoveQueueItem(item)}
                              className="p-1.5 rounded-xl bg-white/[0.04] hover:bg-red-500/20 text-gray-400 hover:text-red-300 border border-white/10 hover:border-red-500/30 transition cursor-pointer disabled:opacity-50 ml-0.5"
                              title="Remove from queue"
                              aria-label={`Remove ${item.track?.title || 'track'} from queue`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Live Persistent Chat Content */}
          {activeTab === 'chat' && (
            <RoomChatPanel
              messages={messages}
              members={members}
              currentUser={user}
              isMember={isMember}
              canModerateChat={canManageRoomQueue}
              isLoadingMessages={isLoadingMessages}
              isLoadingOlder={isLoadingOlderMessages}
              hasMoreOlder={hasMoreOlderMessages}
              chatError={chatError}
              realtimeStatus={realtimeStatus}
              onJoinRoom={handleJoinRoom}
              onRefreshMessages={() =>
                activeRoom && void loadRoomMessages(activeRoom.id)
              }
              onLoadOlder={() =>
                activeRoom && void loadOlderMessages(activeRoom.id)
              }
              onSendMessage={async (content) => {
                if (!activeRoom || !user) {
                  return { error: 'You must be signed in as a member to chat.' };
                }
                const res = await sendChatMessage(activeRoom.id, user, content);
                return { error: res.error };
              }}
              onRetryFailed={async (tempId) => {
                if (!activeRoom || !user) return;
                await retryFailedMessage(activeRoom.id, user, tempId);
              }}
              onDismissFailed={dismissFailedMessage}
              onDeleteMessage={async (messageId) => {
                if (!activeRoom || !user) return;
                const res = await deleteChatMessage(activeRoom.id, user.id, messageId);
                if (res.error) showNotice(res.error);
              }}
            />
          )}

          {/* Tab 3: Room Members & Role Management */}
          {activeTab === 'members' && (
            <RoomMembersPanel
              members={members}
              currentUserId={user?.id}
              currentUserRole={currentUserRole}
              isPrivateRoom={Boolean(activeRoom?.is_private)}
              isLoading={isLoadingMembers}
              isMutating={isMembershipBusy}
              onJoinRoom={handleJoinRoom}
              onRefresh={() => activeRoom && void loadRoomMembers(activeRoom.id)}
              onAssignRole={handleAssignRole}
              onRemoveMember={handleRemoveMember}
            />
          )}
        </div>
      </div>

      {/* Suggest Song Modal */}
      <AnimatePresence>
        {isAddSongModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddSongModalOpen(false)}
              className="fixed inset-0 bg-[#100F22]/80 backdrop-blur-xl"
            />

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              transition={{ type: 'spring', stiffness: 350, damping: 28 }}
              className="liquid-glass-panel rounded-[28px] w-full max-w-md p-6 text-[#F8F4FC] relative z-10"
            >
              <div className="flex justify-between items-center mb-3">
                <h3 className="font-bold text-base tracking-tight flex items-center gap-2">
                  <Disc3 className="w-4 h-4 text-purple-400" />
                  <span>Suggest Song to Queue</span>
                </h3>
                <button
                  onClick={() => {
                    setModalQueueError(null);
                    setIsAddSongModalOpen(false);
                  }}
                  className="text-gray-400 hover:text-white p-1 rounded-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {modalQueueError && (
                <div
                  role="alert"
                  className="mb-3 p-2.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{modalQueueError}</span>
                </div>
              )}

              {/* Source Mode Switcher */}
              <div className="flex bg-white/[0.04] p-1 rounded-2xl border border-white/10 mb-3.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setModalTab('youtube')}
                  className={`flex-1 py-1.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    modalTab === 'youtube'
                      ? 'bg-purple-600/40 text-white shadow-sm border border-purple-400/30'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <YouTubeIcon className="w-3.5 h-3.5 text-red-500" />
                  <span>YouTube Search</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('preset')}
                  className={`flex-1 py-1.5 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    modalTab === 'preset'
                      ? 'bg-purple-600/40 text-white shadow-sm border border-purple-400/30'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Music className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Preset Library</span>
                </button>
              </div>

              {modalTab === 'youtube' ? (
                <div className="space-y-3">
                  {/* Search Input with 450ms Debounce */}
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-3 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search songs, artists, or Tamil tracks..."
                      value={ytQuery}
                      onChange={(e) => setYtQuery(e.target.value)}
                      className="w-full bg-white/[0.04] border border-white/10 focus:border-purple-400 focus:bg-white/[0.07] rounded-2xl pl-10 pr-10 py-2.5 text-xs text-white outline-none transition placeholder-gray-500 shadow-inner"
                      autoFocus
                    />
                    {isYtLoading && (
                      <Loader2 className="w-4 h-4 absolute right-3.5 top-3 text-purple-400 animate-spin" />
                    )}
                  </div>

                  {/* Results Container */}
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {ytError && (
                      <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-300">
                        <p className="font-semibold mb-1">Search Service Notice</p>
                        <p className="text-[11px] text-red-200/80 leading-relaxed">{ytError}</p>
                      </div>
                    )}

                    {!ytQuery.trim() && !ytError && (
                      <div className="text-center py-7 text-gray-500 text-xs">
                        <YouTubeIcon className="w-8 h-8 mx-auto mb-2 opacity-30 text-red-500" />
                        <p className="text-gray-400 font-medium">Type any song name or artist</p>
                        <p className="text-[10px] text-gray-600 mt-1">450ms debounced secure Edge Function query</p>
                      </div>
                    )}

                    {ytHasSearched && !isYtLoading && ytResults.length === 0 && !ytError && (
                      <div className="text-center py-7 text-gray-400 text-xs">
                        <p>No YouTube videos matched "{ytQuery}"</p>
                        <p className="text-[11px] text-gray-500 mt-1">Try another keyword or artist name.</p>
                      </div>
                    )}

                    {ytResults.map((item) => (
                      <GlassCard
                        key={item.videoId}
                        enableTilt={false}
                        className="flex items-center justify-between p-2.5 rounded-2xl gap-2 hover:border-purple-500/40 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              className="w-12 h-10 rounded-xl object-cover border border-white/10"
                              loading="lazy"
                            />
                            {item.durationFormatted && item.durationFormatted !== '0:00' && (
                              <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-[9px] font-mono font-semibold px-1 rounded text-gray-200">
                                {item.durationFormatted}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate" title={item.title}>
                              {item.title}
                            </p>
                            <p className="text-[11px] text-gray-400 truncate">
                              {item.channelName}
                            </p>
                          </div>
                        </div>

                        <LiquidButton
                          variant="primary"
                          size="sm"
                          disabled={isSubmittingTrack}
                          className="shrink-0 px-3 py-1.5"
                          onClick={() => {
                            const track = convertYouTubeResultToTrack(item, activeRoom?.mood || 'chill');
                            void handleAddTrackToQueue(track);
                          }}
                        >
                          {isSubmittingTrack ? 'Adding...' : 'Add'}
                        </LiquidButton>
                      </GlassCard>
                    ))}

                    {ytNextPageToken && !isYtLoading && (
                      <div className="pt-2 text-center">
                        <button
                          type="button"
                          onClick={loadMoreYt}
                          disabled={isYtLoadingMore}
                          className="text-xs text-purple-300 hover:text-purple-200 underline disabled:opacity-50 cursor-pointer"
                        >
                          {isYtLoadingMore ? 'Loading more...' : 'Load more results'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  <p className="text-[11px] text-gray-400 mb-2 leading-relaxed">
                    Choose from local authorized tracks for this room:
                  </p>
                  {SAMPLE_TRACKS.map((track) => (
                    <GlassCard
                      key={track.id}
                      enableTilt={false}
                      className="flex items-center justify-between p-3 rounded-2xl"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={track.artwork_url || track.cover_url}
                          alt={track.title}
                          className="w-11 h-11 rounded-xl object-cover"
                        />
                        <div>
                          <p className="text-xs font-bold text-white">{track.title}</p>
                          <p className="text-[11px] text-gray-400">{track.artist}</p>
                        </div>
                      </div>

                      <LiquidButton
                        variant="primary"
                        size="sm"
                        disabled={isSubmittingTrack}
                        onClick={() => void handleAddTrackToQueue(track)}
                      >
                        {isSubmittingTrack ? 'Adding...' : 'Add'}
                      </LiquidButton>
                    </GlassCard>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
