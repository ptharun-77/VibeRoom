/**
 * VIBEROOM — STAGING DATABASE SECURITY VALIDATION SUITE
 *
 * Run against a SEPARATE staging Supabase project ONLY:
 *   $env:STAGING_SUPABASE_URL = "https://<staging-ref>.supabase.co"
 *   $env:STAGING_SUPABASE_PUBLISHABLE_KEY = "<staging-publishable-key>"
 *   node scripts/test-database-security.mjs
 *
 * Security safeguards:
 *   - Reads STAGING_SUPABASE_URL and STAGING_SUPABASE_PUBLISHABLE_KEY (or STAGING_SUPABASE_ANON_KEY) exclusively.
 *   - Never reads .env.local or falls back to VITE_SUPABASE_* variables.
 *   - Aborts immediately before any network request if URL references production (nepkjbljrhvnawfuyklv).
 *   - Rejects service-role / secret keys.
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

const stagingFileEnv = readStagingEnvFile();
const stagingUrl = (
  process.env.STAGING_SUPABASE_URL ||
  stagingFileEnv.STAGING_SUPABASE_URL ||
  ''
).trim();
const stagingKey = (
  process.env.STAGING_SUPABASE_PUBLISHABLE_KEY ||
  process.env.STAGING_SUPABASE_ANON_KEY ||
  stagingFileEnv.STAGING_SUPABASE_PUBLISHABLE_KEY ||
  stagingFileEnv.STAGING_SUPABASE_ANON_KEY ||
  ''
).trim();

if (!stagingUrl || !stagingKey) {
  console.error(
    'Missing staging credentials. Set STAGING_SUPABASE_URL and STAGING_SUPABASE_PUBLISHABLE_KEY (or STAGING_SUPABASE_ANON_KEY).'
  );
  process.exit(1);
}

if (stagingUrl.includes(PRODUCTION_REF)) {
  console.error(
    `ABORTED: Refusing to run database security tests against production Supabase project (${PRODUCTION_REF}).`
  );
  process.exit(1);
}

if (isServiceRoleKey(stagingKey)) {
  console.error(
    'ABORTED: Service-role / secret keys are forbidden in this script. Use the staging publishable/anon key only.'
  );
  process.exit(1);
}

const anonClient = createClient(stagingUrl, stagingKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

console.log('===============================================================');
console.log('       VIBEROOM DATABASE SECURITY VALIDATION SUITE            ');
console.log('===============================================================\n');

async function runSecuritySuite() {
  console.log('Target Endpoint:', stagingUrl);
  console.log('Client State: Anonymous Visitor (Publishable Key Only)\n');

  // TEST 1: Anonymous Access Restrictions
  console.log('--- TEST 1: Anonymous Access Restrictions ---');
  const { data: publicRooms, error: roomsErr } = await anonClient
    .from('rooms')
    .select('id, name')
    .limit(1);
  console.log(
    '1.1 Anonymous SELECT public rooms:',
    roomsErr ? `FAILED (${roomsErr.message})` : `ALLOWED (${publicRooms?.length} rooms)`
  );
  assert.ifError(roomsErr);

  const { error: anonRoomInsErr } = await anonClient.from('rooms').insert({
    id: 'hacked-room',
    name: 'Malicious Room',
    created_by: '00000000-0000-0000-0000-000000000000',
  });
  console.log(
    '1.2 Anonymous INSERT into rooms rejected:',
    Boolean(anonRoomInsErr),
    anonRoomInsErr ? `[${anonRoomInsErr.code}: ${anonRoomInsErr.message}]` : 'VULNERABILITY: Allowed!'
  );
  assert.ok(anonRoomInsErr, 'Anonymous INSERT into rooms must be rejected');

  const { error: anonQueueInsErr } = await anonClient.from('room_queue').insert({
    room_id: 'any-room',
    track_id: 'any-track',
    added_by: '00000000-0000-0000-0000-000000000000',
    status: 'playing',
    vote_score: 9999,
  });
  console.log(
    '1.3 Anonymous INSERT into queue rejected:',
    Boolean(anonQueueInsErr),
    anonQueueInsErr ? `[${anonQueueInsErr.code}: ${anonQueueInsErr.message}]` : 'VULNERABILITY: Allowed!'
  );
  assert.ok(anonQueueInsErr, 'Anonymous INSERT into room_queue must be rejected');

  const { error: anonPlayUpdateErr } = await anonClient
    .from('playback_state')
    .update({ is_playing: true })
    .eq('room_id', 'any-room');
  console.log(
    '1.4 Anonymous UPDATE playback_state rejected:',
    Boolean(anonPlayUpdateErr),
    anonPlayUpdateErr
      ? `[${anonPlayUpdateErr.code}: ${anonPlayUpdateErr.message}]`
      : 'VULNERABILITY: Allowed!'
  );
  assert.ok(anonPlayUpdateErr, 'Anonymous UPDATE on playback_state must be rejected');

  const { error: anonPlayInsertErr } = await anonClient
    .from('playback_state')
    .insert({ room_id: 'any-room', is_playing: true });
  console.log(
    '1.5 Anonymous INSERT playback_state rejected:',
    Boolean(anonPlayInsertErr),
    anonPlayInsertErr
      ? `[${anonPlayInsertErr.code}: ${anonPlayInsertErr.message}]`
      : 'VULNERABILITY: Allowed!'
  );
  assert.ok(anonPlayInsertErr, 'Anonymous INSERT on playback_state must be rejected');

  const { error: anonPlayDeleteErr } = await anonClient
    .from('playback_state')
    .delete()
    .eq('room_id', 'any-room');
  console.log(
    '1.6 Anonymous DELETE playback_state rejected:',
    Boolean(anonPlayDeleteErr),
    anonPlayDeleteErr
      ? `[${anonPlayDeleteErr.code}: ${anonPlayDeleteErr.message}]`
      : 'VULNERABILITY: Allowed!'
  );
  assert.ok(anonPlayDeleteErr, 'Anonymous DELETE on playback_state must be rejected');

  // TEST 2: Profile Email Isolation Check
  console.log('\n--- TEST 2: Profile Privacy & Email Isolation ---');
  const { data: profileColumns, error: profErr } = await anonClient
    .from('profiles')
    .select('*')
    .limit(1);
  assert.ifError(profErr);

  if (profileColumns && profileColumns.length > 0) {
    const keys = Object.keys(profileColumns[0]);
    const hasEmail = keys.includes('email');
    console.log(
      '2.1 Profiles table exposes email:',
      hasEmail ? 'VULNERABILITY: Email exposed!' : 'SECURE: No email column'
    );
    assert.equal(hasEmail, false, 'profiles table must never expose an email column');
  } else {
    console.log('2.1 Profiles checked (table empty or awaiting records).');
  }

  console.log('\n===============================================================');
  console.log(' ALL STAGING ANONYMOUS SECURITY CHECKS PASSED!                 ');
  console.log('===============================================================\n');
}

runSecuritySuite().catch((err) => {
  console.error('\nSECURITY TEST FAILED:', err);
  process.exit(1);
});
