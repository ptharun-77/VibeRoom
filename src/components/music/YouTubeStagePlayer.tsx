import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Volume2,
} from 'lucide-react';
import type { PlaybackState, Track } from '../../types';
import {
  getYouTubePlayerErrorMessage,
  getYouTubePlayerVarsForRole,
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayerInstance,
} from '../../services/youtubePlayerApi';
import {
  computeSyncedPositionSeconds,
  evaluateListenerSyncCorrection,
  shouldResyncPlayerPosition,
} from '../../services/playbackService';
import { LiquidButton } from '../ui/LiquidButton';

interface YouTubeStagePlayerProps {
  track: Track;
  isPlaying: boolean;
  targetPositionSeconds: number;
  authoritativePlaybackState?: PlaybackState | null;
  isLocallyPaused?: boolean;
  syncNonce: number;
  volume: number;
  isMuted: boolean;
  canControl: boolean;
  canSkipNext?: boolean;
  autoplayBlocked: boolean;
  onAutoplayBlockedChange: (blocked: boolean) => void;
  onProgress: (currentTime: number, duration: number) => void;
  onNativePlay?: (currentSeconds: number) => void;
  onNativePause?: (currentSeconds: number) => void;
  onNativeSeek?: (currentSeconds: number) => void;
  onListenerLocalPause?: () => void;
  onListenerLocalResume?: () => Promise<void> | void;
  onUnauthorizedSeekCorrected?: () => void;
  onTrackEnded: (videoId: string) => void;
  onPlayerError?: (message: string | null) => void;
  onResyncRequested?: () => void;
  onSkipNext?: () => void;
}

export const YouTubeStagePlayer: React.FC<YouTubeStagePlayerProps> = ({
  track,
  isPlaying,
  targetPositionSeconds,
  authoritativePlaybackState = null,
  isLocallyPaused = false,
  syncNonce,
  volume,
  isMuted,
  canControl,
  canSkipNext = false,
  autoplayBlocked,
  onAutoplayBlockedChange,
  onProgress,
  onNativePlay,
  onNativePause,
  onNativeSeek,
  onListenerLocalPause,
  onListenerLocalResume,
  onUnauthorizedSeekCorrected,
  onTrackEnded,
  onPlayerError,
  onResyncRequested,
  onSkipNext,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const isReadyRef = useRef(false);
  const loadedVideoIdRef = useRef<string>('');
  const suppressEventsUntilRef = useRef<number>(0);
  const lastCorrectionAtMsRef = useRef<number>(0);

  // Latest prop refs for callbacks registered on YT.Player
  const isPlayingRef = useRef(isPlaying);
  const targetPositionRef = useRef(targetPositionSeconds);
  const authoritativeStateRef = useRef(authoritativePlaybackState);
  const isLocallyPausedRef = useRef(isLocallyPaused);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const canControlRef = useRef(canControl);
  const onProgressRef = useRef(onProgress);
  const onNativePlayRef = useRef(onNativePlay);
  const onNativePauseRef = useRef(onNativePause);
  const onNativeSeekRef = useRef(onNativeSeek);
  const onListenerLocalPauseRef = useRef(onListenerLocalPause);
  const onListenerLocalResumeRef = useRef(onListenerLocalResume);
  const onUnauthorizedSeekRef = useRef(onUnauthorizedSeekCorrected);
  const onTrackEndedRef = useRef(onTrackEnded);
  const onPlayerErrorRef = useRef(onPlayerError);
  const onAutoplayBlockedRef = useRef(onAutoplayBlockedChange);
  const lastPolledTimeRef = useRef<number | null>(null);
  const autoplayTimerRef = useRef<number | null>(null);

  isPlayingRef.current = isPlaying;
  targetPositionRef.current = targetPositionSeconds;
  authoritativeStateRef.current = authoritativePlaybackState;
  isLocallyPausedRef.current = isLocallyPaused;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  canControlRef.current = canControl;
  onProgressRef.current = onProgress;
  onNativePlayRef.current = onNativePlay;
  onNativePauseRef.current = onNativePause;
  onNativeSeekRef.current = onNativeSeek;
  onListenerLocalPauseRef.current = onListenerLocalPause;
  onListenerLocalResumeRef.current = onListenerLocalResume;
  onUnauthorizedSeekRef.current = onUnauthorizedSeekCorrected;
  onTrackEndedRef.current = onTrackEnded;
  onPlayerErrorRef.current = onPlayerError;
  onAutoplayBlockedRef.current = onAutoplayBlockedChange;

  const [loadingState, setLoadingState] = useState<{
    key: string;
    loading: boolean;
  }>({ key: '', loading: true });
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string | null;
  }>({ key: '', message: null });
  const [retryCounter, setRetryCounter] = useState(0);

  const videoId = track.provider_item_id || track.videoId || '';
  const activeRunKey = `${videoId}:${canControl ? 'ctrl' : 'lst'}:${retryCounter}`;
  const isLoadingApi = loadingState.key !== activeRunKey && loadingState.loading;
  const localError = errorState.key === activeRunKey ? errorState.message : null;

  const isAuthoritativePlaying = authoritativePlaybackState
    ? authoritativePlaybackState.is_playing
    : isPlaying;

  // Mount / tear down official YT.Player cleanly when retrying or when role permission flips
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !videoId) return;

    let isDisposed = false;
    let progressInterval: number | null = null;
    const runKey = `${videoId}:${canControl ? 'ctrl' : 'lst'}:${retryCounter}`;

    const clearAutoplayTimer = () => {
      if (autoplayTimerRef.current !== null) {
        window.clearTimeout(autoplayTimerRef.current);
        autoplayTimerRef.current = null;
      }
    };

    const getAuthoritativeStartSeconds = () => {
      const ps = authoritativeStateRef.current;
      if (ps) {
        return computeSyncedPositionSeconds(
          ps,
          Date.now(),
          track.duration_seconds || undefined
        );
      }
      return Math.max(0, targetPositionRef.current);
    };

    loadYouTubeIframeApi()
      .then((YT) => {
        if (isDisposed || !containerRef.current) return;

        // Isolate player DOM node inside container so React never reconciles YT's replaced iframe
        containerRef.current.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.className = 'w-full h-full';
        containerRef.current.appendChild(mountEl);

        suppressEventsUntilRef.current = Date.now() + 1400;
        loadedVideoIdRef.current = videoId;

        const playerVars = getYouTubePlayerVarsForRole({
          canControl,
          autoplay: isPlayingRef.current && !isLocallyPausedRef.current,
          origin: window.location.origin,
        });

        const player = new YT.Player(mountEl, {
          width: '100%',
          height: '100%',
          videoId,
          playerVars,
          events: {
            onReady: (event) => {
              if (isDisposed) return;
              const yt = event.target;
              playerRef.current = yt;
              isReadyRef.current = true;
              setLoadingState({ key: runKey, loading: false });

              yt.setVolume(
                Math.round((isMutedRef.current ? 0 : volumeRef.current) * 100)
              );
              if (isMutedRef.current) {
                yt.mute();
              } else {
                yt.unMute();
              }

              const startAt = getAuthoritativeStartSeconds();
              lastPolledTimeRef.current = startAt;
              suppressEventsUntilRef.current = Date.now() + 1200;
              if (startAt > 0.75) {
                yt.seekTo(startAt, true);
              }

              if (isPlayingRef.current && !isLocallyPausedRef.current) {
                yt.playVideo();
                clearAutoplayTimer();
                autoplayTimerRef.current = window.setTimeout(() => {
                  if (isDisposed) return;
                  const state = yt.getPlayerState();
                  if (
                    isPlayingRef.current &&
                    !isLocallyPausedRef.current &&
                    state !== YT_PLAYER_STATE.PLAYING &&
                    state !== YT_PLAYER_STATE.BUFFERING
                  ) {
                    onAutoplayBlockedRef.current(true);
                  }
                }, 1200);
              } else {
                yt.pauseVideo();
              }

              progressInterval = window.setInterval(() => {
                if (isDisposed || !isReadyRef.current) return;
                const current = yt.getCurrentTime();
                const total = yt.getDuration() || track.duration_seconds || 0;
                if (!Number.isFinite(current)) return;

                const prev = lastPolledTimeRef.current;
                lastPolledTimeRef.current = current;
                const nowMs = Date.now();

                if (canControlRef.current) {
                  // Host/DJ native scrub detection broadcasts to room
                  if (
                    prev !== null &&
                    nowMs > suppressEventsUntilRef.current &&
                    Math.abs(current - prev) > 2.5
                  ) {
                    suppressEventsUntilRef.current = nowMs + 900;
                    onNativeSeekRef.current?.(current);
                  }
                } else {
                  // Listener unauthorized seek & drift enforcement
                  const ps = authoritativeStateRef.current;
                  const expectedPos = ps
                    ? computeSyncedPositionSeconds(ps, nowMs, total || undefined)
                    : targetPositionRef.current;
                  const isServerPlaying = ps ? ps.is_playing : isPlayingRef.current;

                  const evalResult = evaluateListenerSyncCorrection({
                    canControl: false,
                    isLocallyPaused: isLocallyPausedRef.current,
                    isPlayingAuthoritative: isServerPlaying,
                    playerState: yt.getPlayerState(),
                    localSeconds: current,
                    previousPolledSeconds: prev,
                    expectedSeconds: expectedPos,
                    nowMs,
                    lastCorrectionAtMs: lastCorrectionAtMsRef.current,
                    graceUntilMs: suppressEventsUntilRef.current,
                    toleranceSeconds: 2.0,
                    cooldownMs: 1800,
                  });

                  if (evalResult.shouldCorrect) {
                    lastCorrectionAtMsRef.current = nowMs;
                    suppressEventsUntilRef.current = nowMs + 1400;
                    lastPolledTimeRef.current = evalResult.targetSeconds;
                    yt.seekTo(evalResult.targetSeconds, true);
                    if (!isServerPlaying) {
                      yt.pauseVideo();
                    }
                    onUnauthorizedSeekRef.current?.();
                  }
                }

                onProgressRef.current(current, total);
              }, 500);
            },
            onStateChange: (event) => {
              if (isDisposed) return;
              const state = event.data;
              const ps = authoritativeStateRef.current;
              const isServerPlaying = ps ? ps.is_playing : isPlayingRef.current;

              if (state === YT_PLAYER_STATE.PLAYING) {
                // Guard against YT seekTo() auto-resuming while room is PAUSED
                if (!isServerPlaying && !canControlRef.current) {
                  suppressEventsUntilRef.current = Date.now() + 900;
                  event.target.pauseVideo();
                  if (ps) {
                    const expectedPausedPos = computeSyncedPositionSeconds(ps, Date.now());
                    if (
                      shouldResyncPlayerPosition(
                        event.target.getCurrentTime() || 0,
                        expectedPausedPos,
                        1.0
                      )
                    ) {
                      event.target.seekTo(expectedPausedPos, true);
                      event.target.pauseVideo();
                    }
                  }
                  onUnauthorizedSeekRef.current?.();
                  return;
                }

                if (!isPlayingRef.current && Date.now() <= suppressEventsUntilRef.current) {
                  event.target.pauseVideo();
                  return;
                }

                // If a locally paused Listener presses Play inside the iframe, re-sync to live timestamp
                if (!canControlRef.current && isLocallyPausedRef.current && isServerPlaying) {
                  clearAutoplayTimer();
                  onAutoplayBlockedRef.current(false);
                  void onListenerLocalResumeRef.current?.();
                  return;
                }

                clearAutoplayTimer();
                onAutoplayBlockedRef.current(false);
                setErrorState({ key: runKey, message: null });
                onPlayerErrorRef.current?.(null);

                if (
                  Date.now() > suppressEventsUntilRef.current &&
                  canControlRef.current &&
                  !isPlayingRef.current
                ) {
                  onNativePlayRef.current?.(event.target.getCurrentTime() || 0);
                }
              } else if (state === YT_PLAYER_STATE.PAUSED) {
                if (Date.now() > suppressEventsUntilRef.current) {
                  if (canControlRef.current && isPlayingRef.current) {
                    onNativePauseRef.current?.(event.target.getCurrentTime() || 0);
                  } else if (
                    !canControlRef.current &&
                    isServerPlaying &&
                    !isLocallyPausedRef.current
                  ) {
                    // Treat Listener iframe pause strictly as a local pause (never broadcast/RPC)
                    onListenerLocalPauseRef.current?.();
                  }
                }
              } else if (state === YT_PLAYER_STATE.ENDED) {
                clearAutoplayTimer();
                if (canControlRef.current) {
                  onTrackEndedRef.current(loadedVideoIdRef.current);
                } else {
                  // Listeners never advance the room queue
                  event.target.pauseVideo();
                }
              }
            },
            onError: (event) => {
              if (isDisposed) return;
              clearAutoplayTimer();
              const msg = getYouTubePlayerErrorMessage(event.data);
              setLoadingState({ key: runKey, loading: false });
              setErrorState({
                key: `${loadedVideoIdRef.current}:${canControl ? 'ctrl' : 'lst'}:${retryCounter}`,
                message: msg,
              });
              onPlayerErrorRef.current?.(msg);
            },
          },
        });

        playerRef.current = player;
      })
      .catch((err) => {
        if (isDisposed) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load the official YouTube IFrame Player.';
        setLoadingState({ key: runKey, loading: false });
        setErrorState({ key: runKey, message: msg });
        onPlayerErrorRef.current?.(msg);
      });

    return () => {
      isDisposed = true;
      isReadyRef.current = false;
      clearAutoplayTimer();
      if (progressInterval !== null) {
        window.clearInterval(progressInterval);
      }
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors when iframe was already detached
        }
        playerRef.current = null;
      }
      if (container) {
        container.innerHTML = '';
      }
    };
    // Recreate YT.Player only on manual retry or role permission flip (Host/DJ <-> Listener)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryCounter, canControl]);

  // Synchronize video switch, Play / Pause / Seek ONLY on authoritative state transitions
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current || !videoId) return;

    suppressEventsUntilRef.current = Date.now() + 1000;
    const ps = authoritativeStateRef.current;
    const targetPos = ps
      ? computeSyncedPositionSeconds(
          ps,
          Date.now(),
          track.duration_seconds || undefined
        )
      : Math.max(0, targetPositionRef.current);

    if (loadedVideoIdRef.current !== videoId) {
      loadedVideoIdRef.current = videoId;
      lastPolledTimeRef.current = targetPos;
      onPlayerErrorRef.current?.(null);

      if (isPlaying && !isLocallyPaused) {
        player.loadVideoById({ videoId, startSeconds: targetPos });
      } else {
        player.cueVideoById({ videoId, startSeconds: targetPos });
      }
      return;
    }

    const currentLocalPos = player.getCurrentTime();
    const ytState = player.getPlayerState();

    if (isPlaying && !isLocallyPaused) {
      if (shouldResyncPlayerPosition(currentLocalPos, targetPos, 0.75)) {
        lastPolledTimeRef.current = targetPos;
        player.seekTo(targetPos, true);
      }
      if (
        ytState !== YT_PLAYER_STATE.PLAYING &&
        ytState !== YT_PLAYER_STATE.BUFFERING
      ) {
        player.playVideo();
        if (autoplayTimerRef.current !== null) {
          window.clearTimeout(autoplayTimerRef.current);
        }
        autoplayTimerRef.current = window.setTimeout(() => {
          if (!isReadyRef.current) return;
          const postState = player.getPlayerState();
          if (
            isPlayingRef.current &&
            !isLocallyPausedRef.current &&
            postState !== YT_PLAYER_STATE.PLAYING &&
            postState !== YT_PLAYER_STATE.BUFFERING
          ) {
            onAutoplayBlockedRef.current(true);
          }
        }, 1200);
      }
    } else {
      if (autoplayTimerRef.current !== null) {
        window.clearTimeout(autoplayTimerRef.current);
        autoplayTimerRef.current = null;
      }
      onAutoplayBlockedRef.current(false);

      if (
        ytState === YT_PLAYER_STATE.PLAYING ||
        ytState === YT_PLAYER_STATE.BUFFERING
      ) {
        player.pauseVideo();
      }
      if (!isLocallyPaused && shouldResyncPlayerPosition(currentLocalPos, targetPos, 1.0)) {
        lastPolledTimeRef.current = targetPos;
        player.seekTo(targetPos, true);
        player.pauseVideo();
      }
    }
  }, [videoId, isPlaying, isLocallyPaused, syncNonce, track.duration_seconds]);

  // Sync volume & mute state cleanly
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;

    if (isMuted || volume === 0) {
      player.mute();
    } else {
      player.unMute();
      player.setVolume(Math.round(volume * 100));
    }
  }, [volume, isMuted]);

  const handleManualSyncPlay = () => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;
    suppressEventsUntilRef.current = Date.now() + 900;
    onAutoplayBlockedChange(false);
    const ps = authoritativeStateRef.current;
    const liveTarget = ps
      ? computeSyncedPositionSeconds(ps, Date.now(), track.duration_seconds || undefined)
      : Math.max(0, targetPositionSeconds);
    if (shouldResyncPlayerPosition(player.getCurrentTime(), liveTarget, 0.75)) {
      player.seekTo(liveTarget, true);
    }
    player.unMute();
    player.setVolume(Math.round((volume || 0.8) * 100));
    player.playVideo();
  };

  return (
    <div className="w-full space-y-3">
      {/* Official YouTube IFrame Container — zero overlays obscuring video, branding, or ads */}
      <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-[#F8F4FC]/16 shadow-[0_20px_50px_rgba(10,6,22,0.78)]">
        <div ref={containerRef} className="w-full h-full" />

        {isLoadingApi && !localError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#100F22]/85 text-xs text-[#C4B8D4] gap-2 pointer-events-none">
            <div className="w-6 h-6 rounded-full border-2 border-[#F09ACB] border-t-transparent animate-spin" />
            <span>Loading official YouTube player...</span>
          </div>
        )}
      </div>

      {/* Role-aware status / Listener Local Pause & Autoplay controls (strictly outside iframe) */}
      {!canControl && !localError && (
        <div className="rounded-2xl bg-[#17112F]/75 border border-[#F8F4FC]/14 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-[#C4B8D4] text-left">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isLocallyPaused
                  ? 'bg-amber-400'
                  : isAuthoritativePlaying
                  ? 'bg-[#F09ACB] animate-pulse'
                  : 'bg-[#968AA8]'
              }`}
            />
            <span>
              {isLocallyPaused
                ? 'Paused locally — the room continues playing live.'
                : isAuthoritativePlaying
                ? 'Synced to Host/DJ playback (native scrub disabled for Listeners).'
                : 'Room playback paused by Host/DJ.'}
            </span>
          </div>

          {isAuthoritativePlaying && (
            <div className="flex items-center gap-2">
              {isLocallyPaused ? (
                <LiquidButton
                  variant="primary"
                  size="sm"
                  onClick={() => void onListenerLocalResume?.()}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Resume Live Sync</span>
                </LiquidButton>
              ) : (
                <LiquidButton
                  variant="glass"
                  size="sm"
                  onClick={() => onListenerLocalPause?.()}
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause Locally</span>
                </LiquidButton>
              )}
            </div>
          )}
        </div>
      )}

      {/* Autoplay policy recovery prompt (outside iframe) */}
      {autoplayBlocked && !isLocallyPaused && !localError && (
        <div
          role="status"
          className="rounded-2xl bg-[#8B5CF6]/18 border border-[#B69AFF]/40 px-4 py-2.5 text-xs text-[#F8F4FC] flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#F09ACB] shrink-0" />
            <span>
              Browser autoplay blocked automatic start. Click to join live audio playback.
            </span>
          </div>
          <LiquidButton
            variant="primary"
            size="sm"
            onClick={() => {
              handleManualSyncPlay();
              onResyncRequested?.();
            }}
          >
            <span>Sync &amp; Play</span>
          </LiquidButton>
        </div>
      )}

      {/* Video unavailable / embedding restricted / network failure banner */}
      {localError && (
        <div
          role="alert"
          className="rounded-2xl bg-red-950/50 border border-red-500/40 px-4 py-3 text-xs text-red-200 space-y-2.5 text-left"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-red-100">YouTube Playback Notice</p>
              <p className="text-red-200/90 leading-relaxed">{localError}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LiquidButton
              variant="glass"
              size="sm"
              onClick={() => setRetryCounter((prev) => prev + 1)}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Player</span>
            </LiquidButton>

            {canControl && canSkipNext && onSkipNext && (
              <LiquidButton variant="primary" size="sm" onClick={onSkipNext}>
                <SkipForward className="w-3.5 h-3.5" />
                <span>Skip to Next Track</span>
              </LiquidButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
