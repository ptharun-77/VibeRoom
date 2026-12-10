/**
 * VIBEROOM — PRIVATE ROOMS & INVITATION SYSTEM UNIT TEST SUITE
 * Non-destructive checks against migration SQL, services, Zustand store, and UI structure.
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

async function runPrivateRoomsUnitSuite() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const roomService = await vite.ssrLoadModule('/src/services/roomService.ts');
    const inviteService = await vite.ssrLoadModule('/src/services/invitationService.ts');
    const roomStoreMod = await vite.ssrLoadModule('/src/stores/useRoomStore.ts');

    const { validateCreateRoomInput, mapRoomRowToRoom } = roomService;
    const {
      buildInviteUrl,
      extractInviteTokenOrCode,
      isLikelyHumanInviteCode,
    } = inviteService;
    const { useRoomStore } = roomStoreMod;

    console.log('--- UNIT TEST 1: Room creation visibility validation (public & private) ---');
    assert.equal(
      validateCreateRoomInput({
        name: 'Public Vinyl Lounge',
        description: 'Open room',
        mood: 'chill',
        genre: 'Lo-Fi',
        isPrivate: false,
      }),
      null
    );
    assert.equal(
      validateCreateRoomInput({
        name: 'Midnight Sanctuary',
        description: 'Invite-only listening',
        mood: 'relaxed',
        genre: 'Ambient',
        isPrivate: true,
      }),
      null
    );

    console.log('--- UNIT TEST 2: mapRoomRowToRoom preserves is_private visibility accurately ---');
    const privateMapped = mapRoomRowToRoom({
      id: 'room-priv-1',
      name: 'Secret Frequency',
      description: 'Private sessions only',
      mood: 'focus',
      genre: 'Synthwave',
      community_tag: null,
      is_private: true,
      created_by: '11111111-2222-4333-8444-555555555555',
      current_track_id: null,
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-10T10:00:00.000Z',
      host: null,
      current_track: null,
      room_members: [{ count: 1 }],
    });
    assert.equal(privateMapped.is_private, true);

    const publicMapped = mapRoomRowToRoom({
      id: 'room-pub-1',
      name: 'Open Lounge',
      description: null,
      mood: 'chill',
      genre: 'Lo-Fi',
      community_tag: null,
      is_private: false,
      created_by: '11111111-2222-4333-8444-555555555555',
      current_track_id: null,
      created_at: '2026-12-10T10:00:00.000Z',
      updated_at: '2026-12-10T10:00:00.000Z',
      host: null,
      current_track: null,
      room_members: null,
    });
    assert.equal(publicMapped.is_private, false);

    console.log('--- UNIT TEST 3: Invitation token & human code parsing & normalization ---');
    const urlBuilt = buildInviteUrl('abcdef1234567890', 'https://viberoom.example/');
    assert.equal(urlBuilt, 'https://viberoom.example/join/abcdef1234567890');
    assert.equal(
      extractInviteTokenOrCode('https://viberoom.example/join/abcdef1234567890'),
      'abcdef1234567890'
    );
    assert.equal(
      extractInviteTokenOrCode('/join/deadbeef1234'),
      'deadbeef1234'
    );
    assert.equal(
      extractInviteTokenOrCode('https://viberoom.example/join?code=VR-AB12-CD34'),
      'VR-AB12-CD34'
    );
    assert.equal(extractInviteTokenOrCode('  vr-ab12-cd34  '), 'vr-ab12-cd34');
    assert.equal(extractInviteTokenOrCode('   '), '');
    assert.equal(isLikelyHumanInviteCode('VR-7K9M-2P4X'), true);
    assert.equal(isLikelyHumanInviteCode('7K9M2P4X'), true);
    assert.equal(isLikelyHumanInviteCode('not-a-code-at-all'), false);

    console.log('--- UNIT TEST 4: Zustand store isolates privateRooms from public rooms ---');
    useRoomStore.setState({
      rooms: [publicMapped],
      privateRooms: [privateMapped],
      activeRoom: privateMapped,
    });
    const state = useRoomStore.getState();
    assert.equal(state.rooms.some((r) => r.is_private), false);
    assert.equal(state.privateRooms.length, 1);
    assert.equal(state.privateRooms[0].id, 'room-priv-1');

    console.log('--- UNIT TEST 5: Versioned SQL migration security invariants ---');
    const migrationSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261210120000_private_rooms_and_invitations.sql'),
      'utf8'
    );
    // Visibility & immutability
    assert.match(migrationSql, /ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE/i);
    assert.match(migrationSql, /NEW\.is_private := OLD\.is_private/i);
    // Hashed-only storage (token_hash + code_hash) & direct table access revoked
    assert.match(migrationSql, /token_hash TEXT UNIQUE NOT NULL/i);
    assert.match(migrationSql, /code_hash TEXT UNIQUE NOT NULL/i);
    assert.doesNotMatch(migrationSql, /pg_catalog\.trim\s*\(/i);
    assert.match(migrationSql, /pg_catalog\.btrim\s*\(/i);
    assert.match(
      migrationSql,
      /REVOKE ALL ON TABLE public\.room_invitations FROM PUBLIC, anon, authenticated/i
    );

    const repairSql = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261210130000_repair_invitation_btrim.sql'),
      'utf8'
    );
    assert.doesNotMatch(repairSql, /pg_catalog\.trim\s*\(/i);
    assert.match(repairSql, /pg_catalog\.btrim\s*\(/i);
    assert.match(repairSql, /CREATE OR REPLACE FUNCTION public\.validate_room_invitation/i);
    assert.match(repairSql, /CREATE OR REPLACE FUNCTION public\.accept_room_invitation/i);
    // Expiry & revocation enforced
    assert.match(migrationSql, /v_inv\.revoked_at IS NOT NULL/i);
    assert.match(migrationSql, /v_inv\.expires_at <= pg_catalog\.now\(\)/i);
    // Public discovery excludes private rooms; direct room_members INSERT blocked for private rooms
    assert.match(migrationSql, /is_private = FALSE/i);
    assert.match(migrationSql, /public\.is_public_room\(room_id\)/i);
    // RPC execution strictly authenticated-only
    assert.match(
      migrationSql,
      /GRANT EXECUTE ON FUNCTION public\.accept_room_invitation\(TEXT\) TO authenticated/i
    );
    assert.doesNotMatch(
      migrationSql,
      /GRANT EXECUTE ON FUNCTION public\.(create|revoke|get|validate|accept)_room_invitation.*anon/i
    );

    console.log('--- UNIT TEST 6: UI & Routing Private Room coverage checks ---');
    const appText = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.match(appText, /path="\/join"/);
    assert.match(appText, /path="\/join\/:token"/);

    const modalText = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/rooms/CreateRoomModal.tsx'),
      'utf8'
    );
    assert.match(modalText, /Public Room/);
    assert.match(modalText, /Private Room/);

    const roomPageText = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/RoomPage.tsx'),
      'utf8'
    );
    assert.match(roomPageText, /PrivateInvitePanel/);
    assert.match(roomPageText, /Private Room Access Required/);

    console.log('ALL 6 PRIVATE ROOM UNIT & SECURITY INVARIANT CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runPrivateRoomsUnitSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
