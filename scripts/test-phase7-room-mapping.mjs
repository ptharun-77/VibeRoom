/**
 * VIBEROOM — PHASE 7 ROOM DISCOVERY & MAPPING UNIT TESTS (NON-DESTRUCTIVE, NO DB WRITES)
 * Verifies validateCreateRoomInput and mapRoomRowToRoom against real PostgreSQL/PostgREST shapes.
 */

import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase7UnitTests() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const roomService = await vite.ssrLoadModule('/src/services/roomService.ts');
    const { validateCreateRoomInput, mapRoomRowToRoom } = roomService;

    console.log('--- TEST 1: Public & Private room validation ---');
    assert.equal(
      validateCreateRoomInput({
        name: 'Late Night Synth',
        description: 'Chill beats',
        mood: 'chill',
        genre: 'Synthwave',
        isPrivate: false,
      }),
      null
    );
    assert.equal(
      validateCreateRoomInput({
        name: 'Secret Room',
        description: 'Invite-only listening lounge',
        mood: 'chill',
        genre: 'Lo-Fi',
        isPrivate: true,
      }),
      null
    );
    assert.match(
      validateCreateRoomInput({
        name: 'AB',
        description: '',
        mood: 'focus',
        genre: 'Ambient',
      }) || '',
      /at least 3/i
    );

    console.log('--- TEST 2: Mapping UUID room with nullable fields & array PostgREST joins ---');
    const mappedFull = mapRoomRowToRoom({
      id: '9d8e7c6b-5a4f-4321-8765-1234567890ab',
      name: 'Midnight Lo-Fi Lounge',
      description: null,
      mood: 'chill',
      genre: 'Lo-Fi',
      community_tag: null,
      created_by: '11111111-2222-4333-8444-555555555555',
      current_track_id: '22222222-3333-4444-8555-666666666666',
      created_at: '2026-12-02T10:00:00.000Z',
      updated_at: '2026-12-02T10:05:00.000Z',
      host: [
        {
          id: '11111111-2222-4333-8444-555555555555',
          username: 'arjun_dev',
          display_name: 'Arjun Dev',
          avatar_url: null,
          bio: null,
          favorite_mood: null,
          created_at: '2026-12-01T00:00:00.000Z',
        },
      ],
      current_track: [
        {
          id: '22222222-3333-4444-8555-666666666666',
          provider: 'youtube',
          provider_item_id: 'jfKfPfyJRdk',
          title: 'Lofi Beats',
          artist: 'Lofi Girl',
          album: null,
          language: null,
          duration_seconds: 240,
          artwork_url: 'https://img.youtube.com/vi/jfKfPfyJRdk/hqdefault.jpg',
          audio_url: 'https://should-be-nulled.example/audio.mp3',
          genre: 'Lo-Fi',
          mood: 'chill',
          created_at: '2026-12-01T00:00:00.000Z',
        },
      ],
      room_members: [{ count: 3 }],
    });

    assert.equal(mappedFull.id, '9d8e7c6b-5a4f-4321-8765-1234567890ab');
    assert.equal(mappedFull.description, '');
    assert.equal(mappedFull.is_private, false);
    assert.equal(mappedFull.community_tag, undefined);
    assert.equal(mappedFull.host?.username, 'arjun_dev');
    assert.equal(mappedFull.host?.favorite_mood, 'chill');
    assert.equal(mappedFull.current_track?.provider_item_id, 'jfKfPfyJRdk');
    assert.equal(mappedFull.current_track?.audio_url, null);
    assert.equal(mappedFull.current_track?.videoId, 'jfKfPfyJRdk');
    assert.equal(mappedFull.member_count, 3);

    console.log('--- TEST 3: Mapping core room row without current_track or room_members ---');
    const mappedCore = mapRoomRowToRoom({
      id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      name: 'Acoustic Mornings',
      description: 'Warm melodies',
      mood: 'unknown-mood',
      genre: 'Acoustic',
      community_tag: 'Chennai',
      created_by: '11111111-2222-4333-8444-555555555555',
      current_track_id: null,
      created_at: '2026-12-02T11:00:00.000Z',
      updated_at: '2026-12-02T11:00:00.000Z',
      host: {
        id: '11111111-2222-4333-8444-555555555555',
        username: 'kavya_vibes',
        display_name: 'Kavya',
        avatar_url: 'https://example.com/a.png',
        bio: 'Music fan',
        favorite_mood: 'relaxed',
        created_at: '2026-12-01T00:00:00.000Z',
      },
      current_track: null,
      room_members: null,
    });

    assert.equal(mappedCore.mood, 'chill');
    assert.equal(mappedCore.current_track_id, null);
    assert.equal(mappedCore.current_track, undefined);
    assert.equal(mappedCore.member_count, undefined);
    assert.equal(mappedCore.community_tag, 'Chennai');

    console.log('ALL 3 PHASE 7 ROOM MAPPING CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPhase7UnitTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
