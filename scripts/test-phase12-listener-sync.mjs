/**
 * VIBEROOM — PHASE 12 LISTENER PLAYBACK RESTRICTIONS & STRONG SYNC VERIFICATION
 * Non-destructive automated tests covering all 10 Phase 12 test requirements.
 */

import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase12Tests() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const ytApiMod = await vite.ssrLoadModule('/src/services/youtubePlayerApi.ts');
    const playbackMod = await vite.ssrLoadModule('/src/services/playbackService.ts');
    const playerStoreMod = await vite.ssrLoadModule('/src/stores/usePlayerStore.ts');
    const permsMod = await vite.ssrLoadModule('/src/utils/roomPermissions.ts');

    const { getYouTubePlayerVarsForRole, YT_PLAYER_STATE } = ytApiMod;
    const {
      mapPlaybackRow,
      computeSyncedPositionSeconds,
      isAuthorizedPlaybackBroadcast,
      evaluateListenerSyncCorrection,
      getAutoAdvanceSchedule,
    } = playbackMod;
    const { usePlayerStore } = playerStoreMod;

    const roomMembers = [
      { id: 'm-host', room_id: 'room-12', user_id: 'user-host', role: 'host', joined_at: '2026-12-04T08:00:00Z' },
      { id: 'm-dj', room_id: 'room-12', user_id: 'user-dj', role: 'dj', joined_at: '2026-12-04T08:01:00Z' },
      { id: 'm-lst', room_id: 'room-12', user_id: 'user-lst', role: 'listener', joined_at: '2026-12-04T08:02:00Z' },
    ];

    const makeSnapshot = (opts) =>
      mapPlaybackRow({
        room_id: opts.roomId ?? 'room-12',
        track_id: 'youtube:LGBYwL-3S3U',
        is_playing: opts.isPlaying ?? true,
        position_seconds: opts.pos ?? 30,
        version: opts.version ?? 2,
        updated_by: opts.updatedBy === undefined ? 'user-host' : opts.updatedBy,
        updated_at: opts.updatedAt ?? '2026-12-04T09:00:00.000Z',
        track: {
          id: 'youtube:LGBYwL-3S3U',
          provider: 'youtube',
          provider_item_id: 'LGBYwL-3S3U',
          title: 'Melody Hits',
          artist: 'A.R. Rahman',
          album: null,
          language: 'Tamil',
          duration_seconds: 300,
          artwork_url: 'https://i.ytimg.com/vi/LGBYwL-3S3U/hqdefault.jpg',
          audio_url: null,
          genre: 'YouTube',
          mood: 'chill',
          created_at: '2026-12-04T08:00:00.000Z',
        },
      });

    console.log('--- TEST 1 & 2: Host & DJ can play, pause, seek, and hold interactive controls ---');
    assert.equal(permsMod.canControlPlayback('host'), true);
    assert.equal(permsMod.canControlPlayback('dj'), true);

    const hostVars = getYouTubePlayerVarsForRole({
      canControl: true,
      autoplay: true,
      origin: 'https://viberoom.staging',
    });
    assert.equal(hostVars.controls, 1);
    assert.equal(hostVars.disablekb, 0);

    console.log('--- TEST 3 & 4: Listener cannot seek, advance track, or broadcast playback commands ---');
    assert.equal(permsMod.canControlPlayback('listener'), false);
    assert.equal(permsMod.canManageQueue('listener'), false);
    assert.equal(
      getAutoAdvanceSchedule('listener', roomMembers, 'user-lst').canAdvance,
      false
    );

    const listenerVars = getYouTubePlayerVarsForRole({
      canControl: false,
      autoplay: true,
      origin: 'https://viberoom.staging',
    });
    assert.equal(listenerVars.controls, 0, 'Listener native YouTube controls must be hidden');
    assert.equal(listenerVars.disablekb, 1, 'Listener YouTube keyboard seek shortcuts must be disabled');

    assert.equal(
      isAuthorizedPlaybackBroadcast(
        makeSnapshot({ updatedBy: 'user-host' }),
        roomMembers,
        'user-host'
      ),
      true
    );
    assert.equal(
      isAuthorizedPlaybackBroadcast(
        makeSnapshot({ updatedBy: 'user-dj' }),
        roomMembers,
        'user-host'
      ),
      true
    );
    assert.equal(
      isAuthorizedPlaybackBroadcast(
        makeSnapshot({ updatedBy: 'user-lst' }),
        roomMembers,
        'user-host'
      ),
      false,
      'Broadcasts from Listeners must be rejected'
    );
    assert.equal(
      isAuthorizedPlaybackBroadcast(
        makeSnapshot({ updatedBy: null }),
        roomMembers,
        'user-host'
      ),
      false,
      'Broadcasts without updated_by sender identity must be rejected'
    );

    console.log('--- TEST 5 & 6: Listener local pause leaves room authoritative state intact & resume resyncs ---');
    usePlayerStore.getState().resetRoomPlayback();
    const t0 = Date.parse('2026-12-04T09:00:00.000Z');
    const liveSnap = makeSnapshot({
      isPlaying: true,
      pos: 20,
      version: 4,
      updatedAt: new Date(t0).toISOString(),
    });
    usePlayerStore.getState().applyServerPlaybackState(liveSnap);
    assert.equal(usePlayerStore.getState().isPlaying, true);
    assert.equal(usePlayerStore.getState().isLocallyPaused, false);

    // Listener clicks Pause Locally
    usePlayerStore.getState().setListenerLocalPause(true);
    assert.equal(usePlayerStore.getState().isLocallyPaused, true);
    assert.equal(usePlayerStore.getState().isPlaying, false);
    assert.equal(
      usePlayerStore.getState().playbackState?.is_playing,
      true,
      'Authoritative server room playback_state remains playing for other users'
    );
    assert.equal(usePlayerStore.getState().playbackState?.version, 4);

    // Later server v5 seek arrives while Listener is still locally paused -> stay locally paused
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnapshot({ isPlaying: true, pos: 80, version: 5, updatedAt: new Date(t0 + 5000).toISOString() })
    );
    assert.equal(usePlayerStore.getState().isLocallyPaused, true);
    assert.equal(usePlayerStore.getState().isPlaying, false);
    assert.equal(usePlayerStore.getState().playbackState?.version, 5);

    // Listener clicks Resume Live Sync -> unpauses and applies live computed server position
    usePlayerStore.getState().setListenerLocalPause(false);
    const liveRejoinedPos = computeSyncedPositionSeconds(
      { is_playing: true, position_seconds: 80, updated_at: new Date(t0 + 5000).toISOString() },
      t0 + 15000,
      300
    );
    assert.equal(liveRejoinedPos, 90);
    assert.equal(usePlayerStore.getState().isPlaying, true);
    assert.equal(usePlayerStore.getState().isLocallyPaused, false);

    console.log('--- TEST 7 & 8: Unauthorized Listener seek is detected/corrected without infinite loops ---');
    const seekEval = evaluateListenerSyncCorrection({
      canControl: false,
      isLocallyPaused: false,
      isPlayingAuthoritative: true,
      playerState: YT_PLAYER_STATE.PLAYING,
      localSeconds: 185,
      previousPolledSeconds: 91,
      expectedSeconds: 92,
      nowMs: 10000,
      lastCorrectionAtMs: 0,
      graceUntilMs: 0,
      toleranceSeconds: 2.0,
      cooldownMs: 1800,
    });
    assert.equal(seekEval.shouldCorrect, true);
    assert.equal(seekEval.reason, 'unauthorized_seek');
    assert.equal(seekEval.targetSeconds, 92);

    // Immediately re-evaluating inside cooldown/grace window must NOT loop-seek
    const cooldownEval = evaluateListenerSyncCorrection({
      canControl: false,
      isLocallyPaused: false,
      isPlayingAuthoritative: true,
      playerState: YT_PLAYER_STATE.PLAYING,
      localSeconds: 185,
      previousPolledSeconds: 185,
      expectedSeconds: 92.5,
      nowMs: 10500,
      lastCorrectionAtMs: 10000,
      graceUntilMs: 11400,
      toleranceSeconds: 2.0,
      cooldownMs: 1800,
    });
    assert.equal(cooldownEval.shouldCorrect, false);
    assert.equal(cooldownEval.reason, 'cooldown_or_grace');

    // Buffering must not trigger seek corrections
    const bufferingEval = evaluateListenerSyncCorrection({
      canControl: false,
      isLocallyPaused: false,
      isPlayingAuthoritative: true,
      playerState: YT_PLAYER_STATE.BUFFERING,
      localSeconds: 0,
      previousPolledSeconds: 92,
      expectedSeconds: 95,
      nowMs: 20000,
      lastCorrectionAtMs: 0,
      graceUntilMs: 0,
    });
    assert.equal(bufferingEval.shouldCorrect, false);
    assert.equal(bufferingEval.reason, 'player_not_active');

    // Listener local pause must NOT be auto-corrected away
    const pausedEval = evaluateListenerSyncCorrection({
      canControl: false,
      isLocallyPaused: true,
      isPlayingAuthoritative: true,
      playerState: YT_PLAYER_STATE.PAUSED,
      localSeconds: 92,
      previousPolledSeconds: 92,
      expectedSeconds: 150,
      nowMs: 20000,
      lastCorrectionAtMs: 0,
      graceUntilMs: 0,
    });
    assert.equal(pausedEval.shouldCorrect, false);
    assert.equal(pausedEval.reason, 'listener_local_pause');

    // Normal jitter within tolerance (< 2.0s) is not corrected
    const jitterEval = evaluateListenerSyncCorrection({
      canControl: false,
      isLocallyPaused: false,
      isPlayingAuthoritative: true,
      playerState: YT_PLAYER_STATE.PLAYING,
      localSeconds: 91.0,
      previousPolledSeconds: 90.5,
      expectedSeconds: 92.1,
      nowMs: 20000,
      lastCorrectionAtMs: 0,
      graceUntilMs: 0,
      toleranceSeconds: 2.0,
    });
    assert.equal(jitterEval.shouldCorrect, false);
    assert.equal(jitterEval.reason, 'within_tolerance');

    console.log('--- TEST 9 & 10: Role transitions & reconnect reconciliation ---');
    // Promoted DJ -> listener role demotion immediately revokes broadcast acceptance & playback control
    const demotedMembers = roomMembers.map((m) =>
      m.user_id === 'user-dj' ? { ...m, role: 'listener' } : m
    );
    assert.equal(
      isAuthorizedPlaybackBroadcast(
        makeSnapshot({ updatedBy: 'user-dj' }),
        demotedMembers,
        'user-host'
      ),
      false,
      'Demoted DJ must no longer be accepted for playback_sync broadcasts'
    );

    // Host pauses room (v6) on reconnect -> clears listener local pause and brings room to paused state
    usePlayerStore.getState().setListenerLocalPause(true);
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnapshot({ isPlaying: false, pos: 111.5, version: 6 })
    );
    assert.equal(usePlayerStore.getState().isPlaying, false);
    assert.equal(usePlayerStore.getState().isLocallyPaused, false);
    assert.equal(usePlayerStore.getState().currentTime, 111.5);
    assert.equal(usePlayerStore.getState().playbackState?.version, 6);

    console.log('ALL 10 PHASE 12 LISTENER RESTRICTION & STRONG SYNC CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPhase12Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
