/**
 * VIBEROOM — PHASE 10 YOUTUBE PLAYER & PLAYBACK SYNC TESTS (NON-DESTRUCTIVE, NO DB WRITES)
 * Verifies player error mapping, playback row mapping, latency-adjusted timestamps,
 * track-completion anti-duplicate leader scheduling, PlayerStore version monotonicity,
 * and role playback permissions.
 */

import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase10Tests() {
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

    const { getYouTubePlayerErrorMessage } = ytApiMod;
    const {
      mapPlaybackRow,
      computeSyncedPositionSeconds,
      shouldResyncPlayerPosition,
      getAutoAdvanceSchedule,
    } = playbackMod;
    const { usePlayerStore } = playerStoreMod;

    console.log('--- TEST 1: YouTube IFrame player error code mapping ---');
    assert.match(getYouTubePlayerErrorMessage(2), /invalid youtube video/i);
    assert.match(getYouTubePlayerErrorMessage(5), /html5/i);
    assert.match(getYouTubePlayerErrorMessage(100), /removed or marked private/i);
    assert.match(getYouTubePlayerErrorMessage(101), /restricted embedded/i);
    assert.match(getYouTubePlayerErrorMessage(150), /restricted embedded/i);
    assert.match(getYouTubePlayerErrorMessage(999), /999/);

    console.log('--- TEST 2: Playback row mapping & latency-adjusted timestamp sync ---');
    const baseIso = '2026-12-03T12:00:00.000Z';
    const mappedSnapshot = mapPlaybackRow({
      room_id: 'room-yt-1',
      track_id: 'youtube:LGBYwL-3S3U',
      is_playing: true,
      position_seconds: '42.50',
      version: '3',
      updated_by: 'host-uuid-1',
      updated_at: baseIso,
      track: {
        id: 'youtube:LGBYwL-3S3U',
        provider: 'youtube',
        provider_item_id: 'LGBYwL-3S3U',
        title: '90s & 2K Tamil Melody Hits',
        artist: 'A.R. Rahman',
        album: 'Tamil Nostalgia',
        language: 'Tamil',
        duration_seconds: 300,
        artwork_url: 'https://i.ytimg.com/vi/LGBYwL-3S3U/hqdefault.jpg',
        audio_url: 'https://forbidden.example/stream.mp3',
        genre: 'Tamil Melody',
        mood: 'relaxed',
        created_at: baseIso,
      },
    });

    assert.equal(mappedSnapshot.playbackState.version, 3);
    assert.equal(mappedSnapshot.playbackState.position_seconds, 42.5);
    assert.equal(mappedSnapshot.playbackState.is_playing, true);
    assert.equal(mappedSnapshot.track?.provider_item_id, 'LGBYwL-3S3U');
    assert.equal(mappedSnapshot.track?.audio_url, null);

    const pausedPos = computeSyncedPositionSeconds(
      { is_playing: false, position_seconds: 50, updated_at: baseIso },
      Date.parse('2026-12-03T12:00:25.000Z'),
      300
    );
    assert.equal(pausedPos, 50, 'Paused playback must not drift forward');

    const playingPos = computeSyncedPositionSeconds(
      { is_playing: true, position_seconds: 50, updated_at: baseIso },
      Date.parse('2026-12-03T12:00:12.500Z'),
      300
    );
    assert.equal(playingPos, 62.5, 'Playing state should advance by elapsed server latency');

    const cappedPos = computeSyncedPositionSeconds(
      { is_playing: true, position_seconds: 295, updated_at: baseIso },
      Date.parse('2026-12-03T12:00:30.000Z'),
      300
    );
    assert.equal(cappedPos, 300, 'Computed position should clamp at track duration');

    assert.equal(shouldResyncPlayerPosition(61.5, 62.5, 1.75), false);
    assert.equal(shouldResyncPlayerPosition(59.0, 62.5, 1.75), true);

    console.log('--- TEST 3: Duplicate track-completion leader scheduling ---');
    const members = [
      { id: 'm1', room_id: 'room-yt-1', user_id: 'host-1', role: 'host', joined_at: '2026-12-03T10:00:00Z' },
      { id: 'm2', room_id: 'room-yt-1', user_id: 'dj-1', role: 'dj', joined_at: '2026-12-03T10:01:00Z' },
      { id: 'm3', room_id: 'room-yt-1', user_id: 'dj-2', role: 'dj', joined_at: '2026-12-03T10:02:00Z' },
      { id: 'm4', room_id: 'room-yt-1', user_id: 'lst-1', role: 'listener', joined_at: '2026-12-03T10:03:00Z' },
    ];

    assert.deepEqual(getAutoAdvanceSchedule('listener', members, 'lst-1'), {
      canAdvance: false,
      delayMs: 0,
    });
    assert.deepEqual(getAutoAdvanceSchedule(null, members, 'anon'), {
      canAdvance: false,
      delayMs: 0,
    });
    assert.deepEqual(getAutoAdvanceSchedule('host', members, 'host-1'), {
      canAdvance: true,
      delayMs: 0,
    });
    assert.deepEqual(getAutoAdvanceSchedule('dj', members, 'dj-1'), {
      canAdvance: true,
      delayMs: 1200,
    });
    assert.deepEqual(getAutoAdvanceSchedule('dj', members, 'dj-2'), {
      canAdvance: true,
      delayMs: 1700,
    });

    console.log('--- TEST 4: PlayerStore state management & version monotonicity ---');
    usePlayerStore.getState().resetRoomPlayback();

    const snapV2 = mapPlaybackRow({
      room_id: 'room-yt-1',
      track_id: 'youtube:jR3rWCBeO6M',
      is_playing: true,
      position_seconds: 15,
      version: 2,
      updated_by: 'host-1',
      updated_at: new Date().toISOString(),
      track: {
        id: 'youtube:jR3rWCBeO6M',
        provider: 'youtube',
        provider_item_id: 'jR3rWCBeO6M',
        title: 'Track V2',
        artist: 'Artist V2',
        album: null,
        language: 'Tamil',
        duration_seconds: 240,
        artwork_url: 'https://i.ytimg.com/vi/jR3rWCBeO6M/hqdefault.jpg',
        audio_url: null,
        genre: 'YouTube',
        mood: 'happy',
        created_at: baseIso,
      },
    });
    usePlayerStore.getState().applyServerPlaybackState(snapV2);
    assert.equal(usePlayerStore.getState().playbackState?.version, 2);
    assert.equal(usePlayerStore.getState().currentTrack?.provider_item_id, 'jR3rWCBeO6M');
    assert.equal(usePlayerStore.getState().isPlaying, true);

    // Out-of-order stale version 1 update must be ignored
    const staleV1 = mapPlaybackRow({
      room_id: 'room-yt-1',
      track_id: 'youtube:LGBYwL-3S3U',
      is_playing: false,
      position_seconds: 0,
      version: 1,
      updated_by: 'host-1',
      updated_at: baseIso,
      track: mappedSnapshot.track
        ? {
            id: mappedSnapshot.track.id,
            provider: 'youtube',
            provider_item_id: mappedSnapshot.track.provider_item_id,
            title: mappedSnapshot.track.title,
            artist: mappedSnapshot.track.artist,
            album: null,
            language: 'Tamil',
            duration_seconds: 300,
            artwork_url: mappedSnapshot.track.artwork_url,
            audio_url: null,
            genre: 'YouTube',
            mood: 'chill',
            created_at: baseIso,
          }
        : null,
    });
    usePlayerStore.getState().applyServerPlaybackState(staleV1);
    assert.equal(usePlayerStore.getState().playbackState?.version, 2);
    assert.equal(usePlayerStore.getState().currentTrack?.provider_item_id, 'jR3rWCBeO6M');
    assert.equal(usePlayerStore.getState().isPlaying, true);

    usePlayerStore.getState().resetRoomPlayback();
    assert.equal(usePlayerStore.getState().playbackState, null);
    assert.equal(usePlayerStore.getState().isPlaying, false);

    console.log('--- TEST 5: Role playback authorization ---');
    assert.equal(permsMod.canControlPlayback('host'), true);
    assert.equal(permsMod.canControlPlayback('dj'), true);
    assert.equal(permsMod.canControlPlayback('listener'), false);
    assert.equal(permsMod.canControlPlayback(null), false);
    assert.match(permsMod.getUnauthorizedActionMessage('playback', 'listener'), /host and designated djs/i);

    console.log('ALL 5 PHASE 10 YOUTUBE PLAYER & SYNC CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPhase10Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
