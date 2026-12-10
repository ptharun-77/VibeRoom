/**
 * VIBEROOM — PHASE 11 PLAYBACK SYNC, PERSISTENT CHAT, EMOJI REACTIONS & UI CHECKS
 * Non-destructive automated tests (no live Supabase writes or production access).
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase11Tests() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const playbackMod = await vite.ssrLoadModule('/src/services/playbackService.ts');
    const playerStoreMod = await vite.ssrLoadModule('/src/stores/usePlayerStore.ts');
    const chatMod = await vite.ssrLoadModule('/src/services/chatService.ts');
    const roomStoreMod = await vite.ssrLoadModule('/src/stores/useRoomStore.ts');
    const permsMod = await vite.ssrLoadModule('/src/utils/roomPermissions.ts');

    const {
      mapPlaybackRow,
      computeSyncedPositionSeconds,
      shouldResyncPlayerPosition,
      getAutoAdvanceSchedule,
    } = playbackMod;
    const { usePlayerStore } = playerStoreMod;
    const {
      mapMessageRow,
      mergeMessagesChronologically,
      validateChatMessageContent,
      isStageEmojiReaction,
      computeEmojiReactionCounts,
      STAGE_REACTION_EMOJIS,
      PICKER_EMOJIS,
    } = chatMod;
    const { useRoomStore } = roomStoreMod;

    // =========================================================================
    // 1. PLAYBACK SYNCHRONIZATION TESTS
    // =========================================================================
    console.log('--- PLAYBACK TEST 1-5: Pause, Play, Seek & Track change propagation ---');
    usePlayerStore.getState().resetRoomPlayback();

    const makeSnap = (opts) =>
      mapPlaybackRow({
        room_id: 'room-sync-1',
        track_id: opts.trackId,
        is_playing: opts.isPlaying,
        position_seconds: opts.pos,
        version: opts.version,
        updated_by: opts.actorId ?? 'host-1',
        updated_at: opts.updatedAt ?? new Date().toISOString(),
        track: {
          id: opts.trackId,
          provider: 'youtube',
          provider_item_id: opts.videoId,
          title: opts.title,
          artist: 'Test Artist',
          album: null,
          language: 'Tamil',
          duration_seconds: 240,
          artwork_url: `https://i.ytimg.com/vi/${opts.videoId}/hqdefault.jpg`,
          audio_url: null,
          genre: 'YouTube',
          mood: 'chill',
          created_at: '2026-12-03T10:00:00.000Z',
        },
      });

    // Host starts playback (v2)
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:LGBYwL-3S3U',
        videoId: 'LGBYwL-3S3U',
        title: 'Melody Mix',
        isPlaying: true,
        pos: 10,
        version: 2,
      })
    );
    assert.equal(usePlayerStore.getState().isPlaying, true);
    assert.equal(usePlayerStore.getState().playbackState?.version, 2);

    // Host pauses (v3) -> Listener immediately receives isPlaying: false
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:LGBYwL-3S3U',
        videoId: 'LGBYwL-3S3U',
        title: 'Melody Mix',
        isPlaying: false,
        pos: 45.5,
        version: 3,
      })
    );
    assert.equal(usePlayerStore.getState().isPlaying, false);
    assert.equal(usePlayerStore.getState().currentTime, 45.5);
    assert.equal(usePlayerStore.getState().playbackState?.version, 3);

    // DJ pauses/seeks (v4 -> v5)
    assert.equal(permsMod.canControlPlayback('dj'), true);
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:LGBYwL-3S3U',
        videoId: 'LGBYwL-3S3U',
        title: 'Melody Mix',
        isPlaying: true,
        pos: 120,
        version: 4,
        actorId: 'dj-1',
      })
    );
    assert.equal(usePlayerStore.getState().isPlaying, true);
    assert.ok(usePlayerStore.getState().currentTime >= 120);
    assert.equal(shouldResyncPlayerPosition(45.5, 120, 0.75), true);

    // Track change propagates (v5)
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:jR3rWCBeO6M',
        videoId: 'jR3rWCBeO6M',
        title: 'Second Track',
        isPlaying: true,
        pos: 0,
        version: 5,
      })
    );
    assert.equal(usePlayerStore.getState().currentTrack?.provider_item_id, 'jR3rWCBeO6M');
    assert.equal(usePlayerStore.getState().playbackState?.version, 5);

    console.log('--- PLAYBACK TEST 6-7: Outdated versions ignored & reconnect recovery ---');
    // Stale v3 pause must NOT overwrite active v5
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:LGBYwL-3S3U',
        videoId: 'LGBYwL-3S3U',
        title: 'Old Track',
        isPlaying: false,
        pos: 12,
        version: 3,
      })
    );
    assert.equal(usePlayerStore.getState().playbackState?.version, 5);
    assert.equal(usePlayerStore.getState().currentTrack?.provider_item_id, 'jR3rWCBeO6M');
    assert.equal(usePlayerStore.getState().isPlaying, true);

    // Identical v5 echo does not bump syncNonce unnecessarily
    const prevNonce = usePlayerStore.getState().syncNonce;
    const sameIso = usePlayerStore.getState().playbackState?.updated_at;
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:jR3rWCBeO6M',
        videoId: 'jR3rWCBeO6M',
        title: 'Second Track',
        isPlaying: true,
        pos: 0,
        version: 5,
        updatedAt: sameIso,
      })
    );
    assert.equal(usePlayerStore.getState().syncNonce, prevNonce);

    // Reconnect recovers newer v6 state
    usePlayerStore.getState().applyServerPlaybackState(
      makeSnap({
        trackId: 'youtube:jR3rWCBeO6M',
        videoId: 'jR3rWCBeO6M',
        title: 'Second Track',
        isPlaying: false,
        pos: 88.25,
        version: 6,
      })
    );
    assert.equal(usePlayerStore.getState().isPlaying, false);
    assert.equal(usePlayerStore.getState().currentTime, 88.25);

    console.log('--- PLAYBACK TEST 8: Duplicate track advancement prevented ---');
    const members = [
      { id: 'm1', room_id: 'room-sync-1', user_id: 'host-1', role: 'host', joined_at: '2026-12-03T10:00:00Z' },
      { id: 'm2', room_id: 'room-sync-1', user_id: 'dj-1', role: 'dj', joined_at: '2026-12-03T10:01:00Z' },
      { id: 'm3', room_id: 'room-sync-1', user_id: 'lst-1', role: 'listener', joined_at: '2026-12-03T10:02:00Z' },
    ];
    assert.equal(getAutoAdvanceSchedule('host', members, 'host-1').delayMs, 0);
    assert.equal(getAutoAdvanceSchedule('dj', members, 'dj-1').delayMs, 1200);
    assert.equal(getAutoAdvanceSchedule('listener', members, 'lst-1').canAdvance, false);
    assert.equal(
      computeSyncedPositionSeconds(
        { is_playing: false, position_seconds: 88.25, updated_at: '2026-12-03T10:00:00.000Z' },
        Date.parse('2026-12-03T10:05:00.000Z')
      ),
      88.25
    );

    // =========================================================================
    // 2. CHAT PERSISTENCE, REALTIME DEDUPE, EMOJIS & AUTHORIZATION TESTS
    // =========================================================================
    console.log('--- CHAT TEST 1-4: Validation, chronological order & duplicate prevention ---');
    assert.match(validateChatMessageContent('   ') || '', /empty/i);
    assert.match(validateChatMessageContent('a'.repeat(1001)) || '', /1000/i);
    assert.equal(validateChatMessageContent('Great track! 🔥'), null);

    const msg1 = mapMessageRow({
      id: 'msg-1',
      room_id: 'room-sync-1',
      user_id: 'user-a',
      content: 'First message',
      created_at: '2026-12-03T12:00:00.000Z',
      profile: [
        {
          id: 'user-a',
          username: 'arjun',
          display_name: 'Arjun',
          avatar_url: null,
          bio: null,
          favorite_mood: 'chill',
          created_at: '2026-12-01T00:00:00.000Z',
        },
      ],
    });
    const msg2 = mapMessageRow({
      id: 'msg-2',
      room_id: 'room-sync-1',
      user_id: 'user-b',
      content: '🔥',
      created_at: '2026-12-03T12:01:00.000Z',
      profile: null,
    });

    const merged = mergeMessagesChronologically([msg2, msg1], [msg1, msg2]);
    assert.equal(merged.length, 2, 'Duplicate message IDs must be deduplicated');
    assert.deepEqual(
      merged.map((m) => m.id),
      ['msg-1', 'msg-2']
    );

    useRoomStore.getState().clearMessages();
    useRoomStore.getState().addMessage(msg2);
    useRoomStore.getState().addMessage(msg1);
    useRoomStore.getState().addMessage(msg1);
    assert.equal(useRoomStore.getState().messages.length, 2);
    assert.deepEqual(
      useRoomStore.getState().messages.map((m) => m.id),
      ['msg-1', 'msg-2']
    );

    console.log('--- CHAT TEST 5: Emoji picker & persisted reaction counts ---');
    assert.ok(STAGE_REACTION_EMOJIS.includes('🔥'));
    assert.ok(PICKER_EMOJIS.includes('🎧'));
    assert.equal(isStageEmojiReaction('🔥'), true);
    assert.equal(isStageEmojiReaction('Hello world'), false);
    const reactionCounts = computeEmojiReactionCounts([
      msg1,
      msg2,
      { content: '❤️' },
      { content: '🔥' },
    ]);
    assert.equal(reactionCounts['🔥'], 2);
    assert.equal(reactionCounts['❤️'], 1);

    console.log('--- CHAT TEST 6-7: Unauthorized / unauthenticated send fails visibly & is retained ---');
    const failedRes = await useRoomStore.getState().sendChatMessage(
      'room-sync-1',
      {
        id: 'user-unauth',
        username: 'guest',
        display_name: 'Guest',
        created_at: '2026-12-01T00:00:00Z',
      },
      'Should retain failed bubble'
    );
    assert.ok(failedRes.error, 'Unauthenticated/mocked send must reject clearly');
    const failedEntry = useRoomStore
      .getState()
      .messages.find((m) => m.deliveryStatus === 'failed');
    assert.ok(failedEntry, 'Failed message should stay visible for Retry/Dismiss');
    assert.ok(failedEntry.deliveryError);
    useRoomStore.getState().dismissFailedMessage(failedEntry.id);
    assert.equal(
      useRoomStore.getState().messages.some((m) => m.id === failedEntry.id),
      false
    );

    // =========================================================================
    // 3. UI, RESPONSIVE & ACCESSIBILITY STRUCTURE CHECKS
    // =========================================================================
    console.log('--- UI TEST 1-5: Charcoal palette, reduced-motion, mobile bottom nav & room layout ---');
    const cssText = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    assert.match(cssText, /--bg-charcoal:\s*#121217/i);
    assert.match(cssText, /--accent-emerald:\s*#1DB954/i);
    assert.match(cssText, /@media\s*\(prefers-reduced-motion:\s*reduce\)/i);

    const appText = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.match(appText, /<MotionConfig\s+reducedMotion="user">/);

    const sidebarText = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/Sidebar.tsx'),
      'utf8'
    );
    assert.match(sidebarText, /hidden lg:flex/);

    const bottomNavText = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/MobileBottomNav.tsx'),
      'utf8'
    );
    assert.match(bottomNavText, /aria-label="Mobile bottom navigation"/);
    assert.match(bottomNavText, /md:hidden/);

    const roomPageText = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/RoomPage.tsx'),
      'utf8'
    );
    assert.match(roomPageText, /Synced Live/);
    assert.match(roomPageText, /lg:col-span-7/);
    assert.match(roomPageText, /lg:col-span-5/);

    console.log('ALL PHASE 11 PLAYBACK SYNC, CHAT, EMOJI & UI CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPhase11Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
