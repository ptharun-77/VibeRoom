/**
 * VIBEROOM — PHASE 9 QUEUE, TRACK & VOTING VERIFICATION TESTS (NON-DESTRUCTIVE, NO DB WRITES)
 * Verifies track mapping, queue item mapping, vote state transitions, vote sorting,
 * duplicate/validation guards, and role permission helpers.
 */

import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase9Tests() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const queueService = await vite.ssrLoadModule('/src/services/queueService.ts');
    const ytSearch = await vite.ssrLoadModule('/src/services/youtubeSearch.ts');
    const perms = await vite.ssrLoadModule('/src/utils/roomPermissions.ts');

    const {
      mapTrackRowToTrack,
      prepareTrackForInsert,
      mapQueueItemRow,
      sortQueueItems,
      computeVoteMutation,
    } = queueService;
    const { convertYouTubeResultToTrack } = ytSearch;

    console.log('--- TEST 1: YouTube & local track mapping enforces schema rules ---');
    const ytTrack = convertYouTubeResultToTrack(
      {
        videoId: 'jfKfPfyJRdk',
        title: 'lofi hip hop radio',
        channelName: 'Lofi Girl',
        thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
        duration: 215,
        durationFormatted: '3:35',
      },
      'focus'
    );

    assert.equal(ytTrack.id, 'youtube:jfKfPfyJRdk');
    assert.equal(ytTrack.provider_item_id, 'jfKfPfyJRdk');
    assert.equal(ytTrack.duration_seconds, 215);
    assert.equal(ytTrack.artwork_url, 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg');
    assert.equal(ytTrack.audio_url, null);

    const preparedYt = prepareTrackForInsert({
      ...ytTrack,
      audio_url: 'https://forbidden-extracted-audio.example/stream.mp3',
    });
    assert.equal(preparedYt.audio_url, null, 'YouTube audio_url must always stay NULL');
    assert.equal(preparedYt.provider_item_id, 'jfKfPfyJRdk');
    assert.equal(preparedYt.duration_seconds, 215);

    assert.throws(
      () =>
        prepareTrackForInsert({
          ...ytTrack,
          provider_item_id: 'bad-id',
          videoId: 'bad-id',
        }),
      /11 valid characters/i
    );

    assert.throws(
      () =>
        prepareTrackForInsert({
          id: 'local:no-audio',
          provider: 'local',
          provider_item_id: 'no-audio',
          title: 'Missing Audio',
          artist: 'Tester',
          duration_seconds: 120,
          artwork_url: 'https://example.com/art.jpg',
          audio_url: null,
          genre: 'Ambient',
          mood: 'chill',
        }),
      /require a valid http\(s\) audio_url/i
    );

    const mappedDbTrack = mapTrackRowToTrack({
      id: 'youtube:LGBYwL-3S3U',
      provider: 'youtube',
      provider_item_id: 'LGBYwL-3S3U',
      title: '90s & 2K Tamil Melody Hits',
      artist: 'A.R. Rahman',
      album: 'Tamil Nostalgia',
      language: 'Tamil',
      duration_seconds: 6136,
      artwork_url: 'https://i.ytimg.com/vi/LGBYwL-3S3U/hqdefault.jpg',
      audio_url: 'https://should-be-cleared.example/audio.mp3',
      genre: 'Tamil Melody',
      mood: 'relaxed',
      created_at: '2026-12-03T00:00:00.000Z',
    });
    assert.equal(mappedDbTrack.audio_url, null);
    assert.equal(mappedDbTrack.videoId, 'LGBYwL-3S3U');

    console.log('--- TEST 2: Queue item mapping & per-user vote badges ---');
    const userVotes = new Map([
      ['q-up', 1],
      ['q-down', -1],
    ]);

    const qUp = mapQueueItemRow(
      {
        id: 'q-up',
        room_id: 'room-1',
        track_id: 'youtube:LGBYwL-3S3U',
        added_by: 'user-a',
        status: 'queued',
        vote_score: 3,
        vote_count: 5,
        created_at: '2026-12-03T10:02:00.000Z',
        track: [
          {
            id: 'youtube:LGBYwL-3S3U',
            provider: 'youtube',
            provider_item_id: 'LGBYwL-3S3U',
            title: 'Tamil Melodies',
            artist: 'A.R. Rahman',
            album: null,
            language: 'Tamil',
            duration_seconds: 300,
            artwork_url: 'https://i.ytimg.com/vi/LGBYwL-3S3U/hqdefault.jpg',
            audio_url: null,
            genre: 'Tamil Melody',
            mood: 'relaxed',
            created_at: '2026-12-03T09:00:00.000Z',
          },
        ],
        added_by_profile: [
          {
            id: 'user-a',
            username: 'arjun',
            display_name: 'Arjun',
            avatar_url: null,
            bio: null,
            favorite_mood: 'relaxed',
            created_at: '2026-12-01T00:00:00.000Z',
          },
        ],
      },
      userVotes
    );

    assert.equal(qUp.has_voted, true);
    assert.equal(qUp.my_vote_value, 1);
    assert.equal(qUp.vote_score, 3);
    assert.equal(qUp.vote_count, 5);
    assert.equal(qUp.track?.audio_url, null);
    assert.equal(qUp.added_by_profile?.username, 'arjun');

    const qDown = mapQueueItemRow(
      {
        id: 'q-down',
        room_id: 'room-1',
        track_id: 'local:tamil-1',
        added_by: 'user-b',
        status: 'queued',
        vote_score: -2,
        vote_count: 2,
        created_at: '2026-12-03T10:01:00.000Z',
        track: null,
        added_by_profile: null,
      },
      userVotes
    );
    assert.equal(qDown.has_voted, true);
    assert.equal(qDown.my_vote_value, -1);
    assert.equal(qDown.vote_score, -2);

    const qNeutralHigh = mapQueueItemRow(
      {
        id: 'q-high',
        room_id: 'room-1',
        track_id: 'local:tamil-2',
        added_by: 'user-c',
        status: 'queued',
        vote_score: 5,
        vote_count: 5,
        created_at: '2026-12-03T10:05:00.000Z',
        track: null,
        added_by_profile: null,
      },
      userVotes
    );
    assert.equal(qNeutralHigh.has_voted, false);
    assert.equal(qNeutralHigh.my_vote_value, undefined);

    const qTieEarly = mapQueueItemRow(
      {
        id: 'q-tie-early',
        room_id: 'room-1',
        track_id: 'local:tamil-3',
        added_by: 'user-d',
        status: 'queued',
        vote_score: 3,
        vote_count: 3,
        created_at: '2026-12-03T10:00:00.000Z',
        track: null,
        added_by_profile: null,
      },
      userVotes
    );

    console.log('--- TEST 3: Vote transitions (+1, -1, change, retract) prevent duplicates ---');
    assert.deepEqual(computeVoteMutation(undefined, 1), { action: 'insert', nextVote: 1 });
    assert.deepEqual(computeVoteMutation(undefined, -1), { action: 'insert', nextVote: -1 });
    assert.deepEqual(computeVoteMutation(1, -1), { action: 'update', nextVote: -1 });
    assert.deepEqual(computeVoteMutation(-1, 1), { action: 'update', nextVote: 1 });
    assert.deepEqual(computeVoteMutation(1, 1), { action: 'delete', nextVote: undefined });
    assert.deepEqual(computeVoteMutation(-1, -1), { action: 'delete', nextVote: undefined });

    console.log('--- TEST 4: Queue sorting by vote_score DESC, then created_at ASC ---');
    const sorted = sortQueueItems([qDown, qUp, qNeutralHigh, qTieEarly]);
    assert.deepEqual(
      sorted.map((q) => q.id),
      ['q-high', 'q-tie-early', 'q-up', 'q-down']
    );

    console.log('--- TEST 5: Role permissions for queue suggestion, status control & removal ---');
    assert.equal(perms.canParticipateInRoom('listener'), true);
    assert.equal(perms.canManageQueue('listener'), false);
    assert.equal(perms.canManageQueue('dj'), true);
    assert.equal(perms.canManageQueue('host'), true);
    assert.equal(perms.canParticipateInRoom(null), false);
    assert.equal(perms.canManageQueue(null), false);

    console.log('ALL 5 PHASE 9 QUEUE & VOTING CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPhase9Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
