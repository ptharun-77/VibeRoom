/**
 * VIBEROOM — LIVE STAGING PRIVATE ROOMS & INVITATIONS INTEGRATION SUITE
 *
 * Executes live end-to-end tests against a SEPARATE staging Supabase project ONLY using
 * two independent pre-created staging accounts (Account A = Host, Account B = Guest/Listener)
 * plus an anonymous client.
 *
 * Required PowerShell environment variables (never uses production or service-role key):
 *   $env:STAGING_SUPABASE_URL = "https://tgvtwwsoqinjtyldohvc.supabase.co"
 *   $env:STAGING_SUPABASE_PUBLISHABLE_KEY = "<staging-publishable-key>"
 *   $env:STAGING_TEST_A_EMAIL = "<staging-user-a-email>"
 *   $env:STAGING_TEST_A_PASSWORD = "<staging-user-a-password>"
 *   $env:STAGING_TEST_B_EMAIL = "<staging-user-b-email>"
 *   $env:STAGING_TEST_B_PASSWORD = "<staging-user-b-password>"
 *   node scripts/test-phase13-private-rooms-staging.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const PRODUCTION_REF = 'nepkjbljrhvnawfuyklv';

function readStagingEnvFile() {
  const filePath = path.resolve(process.cwd(), '.env.staging');
  if (!fs.existsSync(filePath)) return {};
  const values = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    values[key] = value;
  }
  return values;
}

function isServiceRoleKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      return payload?.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
}

const fileEnv = readStagingEnvFile();
const stagingUrl = (process.env.STAGING_SUPABASE_URL || fileEnv.STAGING_SUPABASE_URL || '').trim();
const stagingKey = (
  process.env.STAGING_SUPABASE_PUBLISHABLE_KEY ||
  process.env.STAGING_SUPABASE_ANON_KEY ||
  fileEnv.STAGING_SUPABASE_PUBLISHABLE_KEY ||
  fileEnv.STAGING_SUPABASE_ANON_KEY ||
  ''
).trim();

const emailA = (process.env.STAGING_TEST_A_EMAIL || fileEnv.STAGING_TEST_A_EMAIL || '').trim();
const passA = process.env.STAGING_TEST_A_PASSWORD || fileEnv.STAGING_TEST_A_PASSWORD || '';
const emailB = (process.env.STAGING_TEST_B_EMAIL || fileEnv.STAGING_TEST_B_EMAIL || '').trim();
const passB = process.env.STAGING_TEST_B_PASSWORD || fileEnv.STAGING_TEST_B_PASSWORD || '';

if (!stagingUrl || !stagingKey || !emailA || !passA || !emailB || !passB) {
  console.error(
    'Missing staging env credentials. Set STAGING_SUPABASE_URL, STAGING_SUPABASE_PUBLISHABLE_KEY, STAGING_TEST_A_EMAIL, STAGING_TEST_A_PASSWORD, STAGING_TEST_B_EMAIL, and STAGING_TEST_B_PASSWORD.'
  );
  process.exit(1);
}

if (stagingUrl.includes(PRODUCTION_REF)) {
  console.error(`ABORTED: Refusing to run staging tests against production (${PRODUCTION_REF}).`);
  process.exit(1);
}

if (isServiceRoleKey(stagingKey)) {
  console.error('ABORTED: Service-role keys are strictly forbidden.');
  process.exit(1);
}

function createEphemeralClient() {
  return createClient(stagingUrl, stagingKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function runLivePrivateRoomsStagingSuite() {
  console.log('===============================================================');
  console.log('    VIBEROOM PRIVATE ROOMS LIVE STAGING INTEGRATION SUITE      ');
  console.log('===============================================================\n');
  console.log('Target Staging Endpoint:', stagingUrl);

  const anonClient = createEphemeralClient();
  const hostClient = createEphemeralClient();
  const guestClient = createEphemeralClient();

  const { data: signInA, error: errA } = await hostClient.auth.signInWithPassword({
    email: emailA,
    password: passA,
  });
  assert.ifError(errA);
  const userA = signInA.user;
  assert.ok(userA?.id, 'Account A sign-in required');

  const { data: signInB, error: errB } = await guestClient.auth.signInWithPassword({
    email: emailB,
    password: passB,
  });
  assert.ifError(errB);
  const userB = signInB.user;
  assert.ok(userB?.id, 'Account B sign-in required');
  assert.notEqual(userA.id, userB.id, 'Account A and Account B must be distinct users');

  const suffix = Date.now().toString(36);
  const publicRoomId = `room-pub-${suffix}`;
  const privateRoomId = `room-priv-${suffix}`;

  try {
    // 1. Create Public Room (Account A)
    console.log('1. Creating public room & verifying public discovery parity...');
    const { error: pubInsErr } = await hostClient.from('rooms').insert({
      id: publicRoomId,
      name: `Staging Public ${suffix}`,
      description: 'Public discovery parity check',
      mood: 'chill',
      genre: 'Lo-Fi',
      is_private: false,
      created_by: userA.id,
    });
    assert.ifError(pubInsErr);

    const { data: anonPubRooms, error: anonPubErr } = await anonClient
      .from('rooms')
      .select('id, is_private')
      .eq('id', publicRoomId);
    assert.ifError(anonPubErr);
    assert.equal(anonPubRooms?.length, 1, 'Public room must remain discoverable anonymously');

    // 2. Create Private Room (Account A) & generate hashed invite
    console.log('2. Creating private room & generating cryptographic invite...');
    const { error: privInsErr } = await hostClient.from('rooms').insert({
      id: privateRoomId,
      name: `Staging Private ${suffix}`,
      description: 'Invitation-only verification room',
      mood: 'focus',
      genre: 'Synthwave',
      is_private: true,
      created_by: userA.id,
    });
    assert.ifError(privInsErr);

    const { data: invite1, error: invCreateErr } = await hostClient.rpc(
      'create_room_invitation',
      { p_room_id: privateRoomId, p_expires_in_hours: 24 }
    );
    assert.ifError(invCreateErr);
    assert.ok(invite1?.invite_token, 'Invite token must be issued once to Host');
    assert.match(invite1?.invite_code || '', /^VR-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // 3. Private room excluded from public discovery & unreadable by unauthorized users
    console.log('3. Verifying private room hidden from anon & Account B before invite...');
    const { data: anonPrivRead } = await anonClient
      .from('rooms')
      .select('id')
      .eq('id', privateRoomId);
    assert.equal(anonPrivRead?.length ?? 0, 0, 'Anon must never see private rooms');

    const { data: guestPreRead } = await guestClient
      .from('rooms')
      .select('id')
      .eq('id', privateRoomId);
    assert.equal(guestPreRead?.length ?? 0, 0, 'Uninvited Account B must never see private room');

    const { data: guestPublicFilter } = await guestClient
      .from('rooms')
      .select('id')
      .eq('is_private', false)
      .eq('id', privateRoomId);
    assert.equal(guestPublicFilter?.length ?? 0, 0);

    // Direct SELECT on room_invitations must fail for all non-privileged clients
    const { error: directInvErr } = await guestClient
      .from('room_invitations')
      .select('id, token_hash')
      .limit(1);
    assert.ok(directInvErr, 'Direct SELECT on room_invitations must be rejected');

    // 4. Unauthorized direct INSERT into room_members for private room MUST fail
    console.log('4. Verifying direct room_members INSERT is blocked for private rooms...');
    const { error: directJoinErr } = await guestClient.from('room_members').insert({
      room_id: privateRoomId,
      user_id: userB.id,
      role: 'listener',
    });
    assert.ok(directJoinErr, 'Direct INSERT into room_members for private room must be rejected by RLS');

    // 5. Anonymous & invalid invitation checks
    console.log('5. Verifying anonymous rejection & invalid invite rejection...');
    const { error: anonValidateErr } = await anonClient.rpc('validate_room_invitation', {
      p_token_or_code: invite1.invite_token,
    });
    assert.ok(anonValidateErr, 'Anonymous user must not validate invitations');

    const { data: invalidCheck, error: invalidCheckErr } = await guestClient.rpc(
      'validate_room_invitation',
      { p_token_or_code: 'invalid-token-xyz-123' }
    );
    assert.ifError(invalidCheckErr);
    assert.equal(invalidCheck?.valid, false);
    assert.equal(invalidCheck?.status, 'invalid');

    const { error: badAcceptErr } = await guestClient.rpc('accept_room_invitation', {
      p_token_or_code: 'VR-ZZZZ-0000',
    });
    assert.ok(badAcceptErr, 'Accepting invalid invite must fail');

    // 6. Invite rotation & revocation checks
    console.log('6. Verifying invitation rotation revokes previous token...');
    const { data: invite2, error: invRotateErr } = await hostClient.rpc(
      'create_room_invitation',
      { p_room_id: privateRoomId, p_expires_in_hours: 24 }
    );
    assert.ifError(invRotateErr);

    const { data: oldCheck } = await guestClient.rpc('validate_room_invitation', {
      p_token_or_code: invite1.invite_token,
    });
    assert.equal(oldCheck?.valid, false);
    assert.equal(oldCheck?.status, 'revoked');

    const { error: oldAcceptErr } = await guestClient.rpc('accept_room_invitation', {
      p_token_or_code: invite1.invite_code,
    });
    assert.ok(oldAcceptErr, 'Revoked old invite code must be rejected');

    // 7. Account B validates & accepts latest invite code -> joins as Listener
    console.log('7. Account B validating & accepting latest invite code...');
    const { data: validCheck, error: validCheckErr } = await guestClient.rpc(
      'validate_room_invitation',
      { p_token_or_code: invite2.invite_code }
    );
    assert.ifError(validCheckErr);
    assert.equal(validCheck?.valid, true);
    assert.equal(validCheck?.room_id, privateRoomId);

    const { data: acceptRes1, error: acceptErr1 } = await guestClient.rpc(
      'accept_room_invitation',
      { p_token_or_code: invite2.invite_code }
    );
    assert.ifError(acceptErr1);
    assert.equal(acceptRes1?.room_id, privateRoomId);
    assert.equal(acceptRes1?.already_member, false);
    assert.equal(acceptRes1?.role, 'listener');

    // Duplicate accept prevented cleanly
    const { data: acceptResDup, error: acceptErrDup } = await guestClient.rpc(
      'accept_room_invitation',
      { p_token_or_code: invite2.invite_token }
    );
    assert.ifError(acceptErrDup);
    assert.equal(acceptResDup?.already_member, true);

    // Account B now reads private room & posts chat message
    console.log('8. Verifying invited Account B accesses private room chat & playback RLS...');
    const { data: guestPostJoinRoom, error: guestPostJoinErr } = await guestClient
      .from('rooms')
      .select('id, name, is_private')
      .eq('id', privateRoomId)
      .single();
    assert.ifError(guestPostJoinErr);
    assert.equal(guestPostJoinRoom.id, privateRoomId);
    assert.equal(guestPostJoinRoom.is_private, true);

    const { error: msgErr } = await guestClient.from('messages').insert({
      room_id: privateRoomId,
      user_id: userB.id,
      content: 'Private room staging smoke check',
    });
    assert.ifError(msgErr);

    // 9. Host revokes active invite & removes Account B -> Account B loses access immediately
    console.log('9. Host revoking invite & removing Account B...');
    const { data: revokeRes, error: revokeErr } = await hostClient.rpc(
      'revoke_room_invitations',
      { p_room_id: privateRoomId }
    );
    assert.ifError(revokeErr);
    assert.ok((revokeRes?.revoked_count ?? 0) >= 1);

    const { error: kickErr } = await hostClient
      .from('room_members')
      .delete()
      .eq('room_id', privateRoomId)
      .eq('user_id', userB.id);
    assert.ifError(kickErr);

    const { data: guestPostKickRoom } = await guestClient
      .from('rooms')
      .select('id')
      .eq('id', privateRoomId);
    assert.equal(
      guestPostKickRoom?.length ?? 0,
      0,
      'Removed user must immediately lose private room read access'
    );

    const { error: kickedMsgErr } = await guestClient.from('messages').insert({
      room_id: privateRoomId,
      user_id: userB.id,
      content: 'Should be blocked after removal',
    });
    assert.ok(kickedMsgErr, 'Removed user must be blocked from sending private chat');

    // 10. Private Realtime channel authorization check (subscribe rejection for non-member)
    console.log('10. Checking private Realtime authorization boundary for non-member...');
    await guestClient.realtime.setAuth(signInB.session.access_token);
    const realtimeOutcome = await new Promise((resolve) => {
      const ch = guestClient.channel(`room:${privateRoomId}`, {
        config: { private: true },
      });
      const timer = setTimeout(() => {
        void ch.unsubscribe();
        resolve('TIMEOUT_REJECTED');
      }, 4500);
      ch.subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer);
          void ch.unsubscribe();
          resolve(status);
        } else if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          void ch.unsubscribe();
          resolve('SUBSCRIBED');
        }
      });
    });
    assert.notEqual(
      realtimeOutcome,
      'SUBSCRIBED',
      'Non-member must NOT subscribe to private Realtime room channel'
    );

    console.log('\nALL LIVE STAGING PRIVATE ROOM INTEGRATION CHECKS PASSED!');
  } finally {
    // Non-destructive cleanup of test rooms only
    await hostClient.from('rooms').delete().eq('id', privateRoomId);
    await hostClient.from('rooms').delete().eq('id', publicRoomId);
  }
}

runLivePrivateRoomsStagingSuite().catch((err) => {
  console.error('\nSTAGING PRIVATE ROOM TEST FAILED:', err);
  process.exit(1);
});
