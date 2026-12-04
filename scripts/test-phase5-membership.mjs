/**
 * VIBEROOM — PHASE 5 MEMBERSHIP & ROLE MANAGEMENT VERIFICATION SUITE
 * Executes directly against the TypeScript service, store, and permission helpers via Vite SSR loader.
 */

import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPhase5Tests() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    await vite.ssrLoadModule('/src/services/roomService.ts');
    const roomStoreMod = await vite.ssrLoadModule('/src/stores/useRoomStore.ts');
    const perms = await vite.ssrLoadModule('/src/utils/roomPermissions.ts');
    const sampleTracksMod = await vite.ssrLoadModule('/src/assets/sampleTracks.ts');

    const { useRoomStore, getMemberRoleForUser } = roomStoreMod;

    const hostUser = {
      id: 'usr_test_host',
      username: 'test_host',
      display_name: 'Host User',
      created_at: '2026-11-27T00:00:00Z',
    };

    const listenerUser = {
      id: 'usr_test_listener',
      username: 'test_listener',
      display_name: 'Listener User',
      created_at: '2026-11-27T00:01:00Z',
    };

    const secondUser = {
      id: 'usr_test_guest',
      username: 'test_guest',
      display_name: 'Guest User',
      created_at: '2026-11-27T00:02:00Z',
    };

    console.log('--- TEST 1: Room Creation initializes Host membership ---');
    await useRoomStore.getState().loadRooms();
    const createRes = await useRoomStore.getState().createRoom(
      {
        name: 'Phase 5 Test Lounge',
        description: 'Testing membership and roles.',
        mood: 'focus',
        genre: 'Synthwave',
        isPrivate: false,
      },
      hostUser
    );
    assert.equal(createRes.error, null);
    assert.ok(createRes.room, 'Room should be created');
    const createdRoomId = createRes.room.id;

    let state = useRoomStore.getState();
    assert.equal(getMemberRoleForUser(state.members, hostUser.id), 'host');
    const initialMemberCount = state.members.length;
    assert.equal(initialMemberCount, 1, 'New room must start with only the Host member (no fake members)');
    assert.equal(state.activeRoom?.member_count, initialMemberCount);
    console.log(`PASS 1: Host assigned on creation (${initialMemberCount} member, zero fake members).`);

    console.log('--- TEST 2: Join Public Room & Prevent Duplicate Membership ---');
    const join1 = await useRoomStore.getState().joinRoom(createdRoomId, listenerUser);
    assert.equal(join1.error, null);
    assert.equal(join1.alreadyMember, false);

    state = useRoomStore.getState();
    assert.equal(getMemberRoleForUser(state.members, listenerUser.id), 'listener');
    assert.equal(state.members.length, initialMemberCount + 1);
    assert.equal(state.activeRoom?.member_count, initialMemberCount + 1);
    const updatedRoomCard = state.rooms.find((r) => r.id === createdRoomId);
    assert.equal(updatedRoomCard?.member_count, initialMemberCount + 1);

    // Attempt duplicate join
    const joinDup = await useRoomStore.getState().joinRoom(createdRoomId, listenerUser);
    assert.equal(joinDup.error, null);
    assert.equal(joinDup.alreadyMember, true);
    assert.equal(useRoomStore.getState().members.length, initialMemberCount + 1);
    console.log('PASS 2: Joined as Listener and prevented duplicate membership.');

    console.log('--- TEST 3: Role Permissions (Host, DJ, Listener, Non-member) ---');
    assert.equal(perms.canControlPlayback('host'), true);
    assert.equal(perms.canManageRoles('host'), true);
    assert.equal(perms.canRemoveMembers('host'), true);

    assert.equal(perms.canControlPlayback('dj'), true);
    assert.equal(perms.canManageQueue('dj'), true);
    assert.equal(perms.canManageRoles('dj'), false);
    assert.equal(perms.canRemoveMembers('dj'), false);

    assert.equal(perms.canParticipateInRoom('listener'), true);
    assert.equal(perms.canControlPlayback('listener'), false);
    assert.equal(perms.canManageQueue('listener'), false);
    assert.equal(perms.canManageRoles('listener'), false);
    assert.equal(perms.canRemoveMembers('listener'), false);

    assert.equal(perms.canParticipateInRoom(null), false);
    assert.equal(perms.canControlPlayback(null), false);
    console.log('PASS 3: Role capability boundaries verified for Host, DJ, Listener, and non-member.');

    console.log('--- TEST 4: Host Assigns & Removes DJ Privileges ---');
    // Listener cannot promote someone else or themselves
    const unauthPromote = await useRoomStore
      .getState()
      .assignMemberRole(createdRoomId, listenerUser.id, listenerUser.id, 'dj');
    assert.ok(unauthPromote.error, 'Listener must be rejected when assigning DJ role');

    // Host assigns DJ to listenerUser
    const promoteRes = await useRoomStore
      .getState()
      .assignMemberRole(createdRoomId, hostUser.id, listenerUser.id, 'dj');
    assert.equal(promoteRes.error, null);
    assert.equal(getMemberRoleForUser(useRoomStore.getState().members, listenerUser.id), 'dj');

    // Host removes DJ privilege back to listener
    const demoteRes = await useRoomStore
      .getState()
      .assignMemberRole(createdRoomId, hostUser.id, listenerUser.id, 'listener');
    assert.equal(demoteRes.error, null);
    assert.equal(getMemberRoleForUser(useRoomStore.getState().members, listenerUser.id), 'listener');

    // Host cannot demote themselves
    const selfDemote = await useRoomStore
      .getState()
      .assignMemberRole(createdRoomId, hostUser.id, hostUser.id, 'listener');
    assert.ok(selfDemote.error, 'Host cannot be demoted');
    console.log('PASS 4: DJ role assignment/removal and Host immutability verified.');

    console.log('--- TEST 5: Member Removal & Leave Room ---');
    // Join secondUser so we can test removal and leave
    await useRoomStore.getState().joinRoom(createdRoomId, secondUser);
    assert.equal(useRoomStore.getState().members.length, initialMemberCount + 2);

    // Non-host cannot remove a member
    const unauthKick = await useRoomStore
      .getState()
      .removeMember(createdRoomId, listenerUser.id, secondUser.id);
    assert.ok(unauthKick.error, 'Non-host must not be allowed to remove members');

    // Host removes secondUser
    const hostKick = await useRoomStore
      .getState()
      .removeMember(createdRoomId, hostUser.id, secondUser.id);
    assert.equal(hostKick.error, null);
    assert.equal(getMemberRoleForUser(useRoomStore.getState().members, secondUser.id), null);
    assert.equal(useRoomStore.getState().members.length, initialMemberCount + 1);

    // Listener leaves room voluntarily
    const leaveRes = await useRoomStore.getState().leaveRoom(createdRoomId, listenerUser.id);
    assert.equal(leaveRes.error, null);
    assert.equal(getMemberRoleForUser(useRoomStore.getState().members, listenerUser.id), null);
    assert.equal(useRoomStore.getState().members.length, initialMemberCount);
    assert.equal(useRoomStore.getState().activeRoom?.member_count, initialMemberCount);

    // Host cannot leave own room
    const hostLeave = await useRoomStore.getState().leaveRoom(createdRoomId, hostUser.id);
    assert.ok(hostLeave.error, 'Host must not be able to leave their own room');
    console.log('PASS 5: Host removal, self-leave, and Host protection verified.');

    console.log('--- TEST 6: V1 Public-Only Room Enforcement ---');
    const privCreate = await useRoomStore.getState().createRoom(
      {
        name: 'Forbidden Private Lounge',
        description: 'Should be rejected in V1 public-only mode.',
        mood: 'chill',
        genre: 'Lo-Fi',
        isPrivate: true,
      },
      hostUser
    );
    assert.ok(privCreate.error, 'Private room creation must be rejected in V1 public-only mode');
    console.log('PASS 6: Private room creation blocked for V1 public-only mode.');

    console.log('--- TEST 7: Schema Alignment (Track IDs & Queue vote_score) ---');
    for (const track of sampleTracksMod.SAMPLE_TRACKS) {
      assert.equal(track.provider, 'local');
      assert.ok(track.id.startsWith('local:'), `Sample track ${track.id} must match seed ID`);
      assert.ok(track.provider_item_id, 'provider_item_id must be present');
      assert.ok(track.duration_seconds >= 5, 'duration_seconds must satisfy DB CHECK');
      assert.ok(track.artwork_url, 'artwork_url must be present');
    }
    useRoomStore.getState().setQueue([
      {
        id: 'q-a',
        room_id: createdRoomId,
        track_id: sampleTracksMod.SAMPLE_TRACKS[0].id,
        added_by: hostUser.id,
        status: 'queued',
        vote_score: 2,
        vote_count: 2,
        created_at: '2026-11-27T00:00:00Z',
        has_voted: false,
      },
      {
        id: 'q-b',
        room_id: createdRoomId,
        track_id: sampleTracksMod.SAMPLE_TRACKS[1].id,
        added_by: hostUser.id,
        status: 'queued',
        vote_score: 2,
        vote_count: 2,
        created_at: '2026-11-27T00:01:00Z',
        has_voted: false,
      },
    ]);
    useRoomStore.getState().voteQueueItem('q-b', hostUser.id);
    const rankedQueue = useRoomStore.getState().queue;
    assert.equal(rankedQueue[0].id, 'q-b');
    assert.equal(rankedQueue[0].vote_score, 3);
    assert.equal(rankedQueue[0].vote_count, 3);
    console.log('PASS 7: Sample track IDs, DB fields, and vote_score ranking verified.');

    console.log('\nALL PHASE 5 + SCHEMA ALIGNMENT TESTS PASSED SUCCESSFULLY!');
  } finally {
    await vite.close();
  }
}

runPhase5Tests().catch((err) => {
  console.error('TEST SUITE FAILED:', err);
  process.exit(1);
});
