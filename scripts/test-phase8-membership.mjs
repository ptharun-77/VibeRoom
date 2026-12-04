/**
 * VIBEROOM — PHASE 8 MEMBERSHIP MAPPING & PERMISSION TESTS (NON-DESTRUCTIVE, NO DB WRITES)
 * Verifies mapRoomMemberRow, sortMembersByRole, getMemberRoleForUser, and roomPermissions helpers.
 */

import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase8Tests() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const roomService = await vite.ssrLoadModule('/src/services/roomService.ts');
    const roomStoreMod = await vite.ssrLoadModule('/src/stores/useRoomStore.ts');
    const perms = await vite.ssrLoadModule('/src/utils/roomPermissions.ts');

    const { mapRoomMemberRow, sortMembersByRole } = roomService;
    const { getMemberRoleForUser } = roomStoreMod;

    console.log('--- TEST 1: mapRoomMemberRow handles PostgREST array & object joins ---');
    const hostRow = mapRoomMemberRow({
      id: '11111111-1111-4111-8111-111111111111',
      room_id: 'room-abc',
      user_id: 'aaaa1111-1111-4111-8111-111111111111',
      role: 'host',
      joined_at: '2026-12-02T10:00:00.000Z',
      profile: [
        {
          id: 'aaaa1111-1111-4111-8111-111111111111',
          username: 'host_user',
          display_name: 'Room Host',
          avatar_url: null,
          bio: null,
          favorite_mood: null,
          created_at: '2026-12-01T00:00:00.000Z',
        },
      ],
    });

    assert.equal(hostRow.role, 'host');
    assert.equal(hostRow.profile?.username, 'host_user');
    assert.equal(hostRow.profile?.avatar_url, undefined);
    assert.equal(hostRow.profile?.favorite_mood, 'chill');

    const djRow = mapRoomMemberRow({
      id: '22222222-2222-4222-8222-222222222222',
      room_id: 'room-abc',
      user_id: 'bbbb2222-2222-4222-8222-222222222222',
      role: 'dj',
      joined_at: '2026-12-02T10:02:00.000Z',
      profile: {
        id: 'bbbb2222-2222-4222-8222-222222222222',
        username: 'dj_user',
        display_name: 'Guest DJ',
        avatar_url: 'https://example.com/dj.png',
        bio: 'Spinning synthwave',
        favorite_mood: 'energetic',
        created_at: '2026-12-01T00:00:00.000Z',
      },
    });

    assert.equal(djRow.role, 'dj');
    assert.equal(djRow.profile?.favorite_mood, 'energetic');
    assert.equal(djRow.profile?.avatar_url, 'https://example.com/dj.png');

    const listenerFallbackRow = mapRoomMemberRow({
      id: '33333333-3333-4333-8333-333333333333',
      room_id: 'room-abc',
      user_id: 'cccc3333-3333-4333-8333-333333333333',
      role: 'unexpected-role',
      joined_at: '2026-12-02T10:01:00.000Z',
      profile: null,
    });

    assert.equal(listenerFallbackRow.role, 'listener');
    assert.equal(listenerFallbackRow.profile, undefined);

    const earlyListenerRow = mapRoomMemberRow({
      id: '44444444-4444-4444-8444-444444444444',
      room_id: 'room-abc',
      user_id: 'dddd4444-4444-4444-8444-444444444444',
      role: 'listener',
      joined_at: '2026-12-02T10:00:30.000Z',
      profile: null,
    });

    console.log('--- TEST 2: sortMembersByRole orders Host -> DJ -> Listener and FIFO joined_at ---');
    const sorted = sortMembersByRole([
      listenerFallbackRow,
      djRow,
      earlyListenerRow,
      hostRow,
    ]);
    assert.deepEqual(
      sorted.map((m) => m.id),
      [hostRow.id, djRow.id, earlyListenerRow.id, listenerFallbackRow.id]
    );

    console.log('--- TEST 3: getMemberRoleForUser handles Host, DJ, Listener, and non-members ---');
    assert.equal(getMemberRoleForUser(sorted, hostRow.user_id), 'host');
    assert.equal(getMemberRoleForUser(sorted, djRow.user_id), 'dj');
    assert.equal(getMemberRoleForUser(sorted, earlyListenerRow.user_id), 'listener');
    assert.equal(getMemberRoleForUser(sorted, 'non-member-uuid'), null);
    assert.equal(getMemberRoleForUser(sorted, undefined), null);
    assert.equal(getMemberRoleForUser(sorted, null), null);

    console.log('--- TEST 4: Role permission matrix enforces Host/DJ/Listener boundaries ---');
    // Host permissions
    assert.equal(perms.canControlPlayback('host'), true);
    assert.equal(perms.canManageQueue('host'), true);
    assert.equal(perms.canManageRoles('host'), true);
    assert.equal(perms.canRemoveMembers('host'), true);
    assert.equal(perms.canParticipateInRoom('host'), true);

    // DJ permissions
    assert.equal(perms.canControlPlayback('dj'), true);
    assert.equal(perms.canManageQueue('dj'), true);
    assert.equal(perms.canManageRoles('dj'), false);
    assert.equal(perms.canRemoveMembers('dj'), false);
    assert.equal(perms.canParticipateInRoom('dj'), true);

    // Listener permissions
    assert.equal(perms.canControlPlayback('listener'), false);
    assert.equal(perms.canManageQueue('listener'), false);
    assert.equal(perms.canManageRoles('listener'), false);
    assert.equal(perms.canRemoveMembers('listener'), false);
    assert.equal(perms.canParticipateInRoom('listener'), true);

    // Non-member permissions
    assert.equal(perms.canControlPlayback(null), false);
    assert.equal(perms.canManageQueue(null), false);
    assert.equal(perms.canManageRoles(null), false);
    assert.equal(perms.canRemoveMembers(null), false);
    assert.equal(perms.canParticipateInRoom(null), false);

    assert.match(perms.getUnauthorizedActionMessage('participate', null), /join this room/i);
    assert.match(perms.getUnauthorizedActionMessage('role_manage', 'dj'), /host/i);
    assert.match(perms.getUnauthorizedActionMessage('playback', 'listener'), /host and designated djs/i);

    console.log('ALL 4 PHASE 8 MEMBERSHIP & PERMISSION CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPhase8Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
