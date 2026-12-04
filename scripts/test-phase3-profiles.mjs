/**
 * VIBEROOM — PHASE 3 STAGING PROFILE & RLS RUNTIME TEST SUITE
 *
 * Supports two modes against a SEPARATE staging Supabase project ONLY:
 *
 * Mode A (Recommended — avoids email rate limits via pre-created staging accounts):
 *   STAGING_SUPABASE_URL="https://<staging-ref>.supabase.co"
 *   STAGING_SUPABASE_PUBLISHABLE_KEY="<staging-publishable-key>"
 *   STAGING_TEST_A_EMAIL="yourname+vibe_a@gmail.com"
 *   STAGING_TEST_A_PASSWORD="<password-a>"
 *   STAGING_TEST_B_EMAIL="yourname+vibe_b@gmail.com"
 *   STAGING_TEST_B_PASSWORD="<password-b>"
 *   node scripts/test-phase3-profiles.mjs
 *
 * Mode B (Fresh signup test — triggers confirmation email unless disabled in Staging):
 *   STAGING_SUPABASE_URL="https://<staging-ref>.supabase.co"
 *   STAGING_SUPABASE_PUBLISHABLE_KEY="<staging-publishable-key>"
 *   STAGING_TEST_EMAIL="yourname@gmail.com"
 *   node scripts/test-phase3-profiles.mjs
 */

import { loadEnv } from 'vite';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';

const PRODUCTION_REF = 'nepkjbljrhvnawfuyklv';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const stagingEnv = loadEnv('staging', process.cwd(), '');
const stagingUrl = (
  process.env.STAGING_SUPABASE_URL ||
  stagingEnv.STAGING_SUPABASE_URL ||
  ''
).trim();
const stagingKey = (
  process.env.STAGING_SUPABASE_PUBLISHABLE_KEY ||
  process.env.STAGING_SUPABASE_ANON_KEY ||
  stagingEnv.STAGING_SUPABASE_PUBLISHABLE_KEY ||
  stagingEnv.STAGING_SUPABASE_ANON_KEY ||
  ''
).trim();

const userAEmail = (
  process.env.STAGING_TEST_A_EMAIL ||
  stagingEnv.STAGING_TEST_A_EMAIL ||
  ''
).trim();
const userAPassword =
  process.env.STAGING_TEST_A_PASSWORD || stagingEnv.STAGING_TEST_A_PASSWORD || '';
const userBEmail = (
  process.env.STAGING_TEST_B_EMAIL ||
  stagingEnv.STAGING_TEST_B_EMAIL ||
  ''
).trim();
const userBPassword =
  process.env.STAGING_TEST_B_PASSWORD || stagingEnv.STAGING_TEST_B_PASSWORD || '';

const rawBaseEmail = (
  process.env.STAGING_TEST_EMAIL ||
  stagingEnv.STAGING_TEST_EMAIL ||
  ''
).trim();

if (!stagingUrl || !stagingKey) {
  console.error(
    'Missing staging credentials. Set STAGING_SUPABASE_URL and STAGING_SUPABASE_PUBLISHABLE_KEY (or create .env.staging).'
  );
  process.exit(1);
}

if (stagingUrl.includes(PRODUCTION_REF)) {
  console.error(
    `ABORTED: Refusing to run write tests against production Supabase project (${PRODUCTION_REF}). Use a separate staging project.`
  );
  process.exit(1);
}

if (isServiceRoleKey(stagingKey)) {
  console.error(
    'ABORTED: Service-role / secret keys must never be used in this RLS test script. Provide the staging publishable/anon key only.'
  );
  process.exit(1);
}

const hasAnyReuseVar = Boolean(
  userAEmail || userAPassword || userBEmail || userBPassword
);
const useReusableAccounts = Boolean(
  userAEmail && userAPassword && userBEmail && userBPassword
);

if (hasAnyReuseVar && !useReusableAccounts) {
  console.error(
    'Incomplete reusable test credentials. Set ALL four variables: STAGING_TEST_A_EMAIL, STAGING_TEST_A_PASSWORD, STAGING_TEST_B_EMAIL, and STAGING_TEST_B_PASSWORD.'
  );
  process.exit(1);
}

if (useReusableAccounts) {
  if (!EMAIL_REGEX.test(userAEmail) || !EMAIL_REGEX.test(userBEmail)) {
    console.error('Invalid email format in STAGING_TEST_A_EMAIL or STAGING_TEST_B_EMAIL.');
    process.exit(1);
  }
  if (userAEmail.toLowerCase() === userBEmail.toLowerCase()) {
    console.error(
      'STAGING_TEST_A_EMAIL and STAGING_TEST_B_EMAIL must be two different accounts for cross-user RLS testing.'
    );
    process.exit(1);
  }
} else {
  if (!rawBaseEmail || !EMAIL_REGEX.test(rawBaseEmail)) {
    console.error(
      'Missing auth test configuration. Either provide STAGING_TEST_A_EMAIL/PASSWORD + STAGING_TEST_B_EMAIL/PASSWORD (recommended), or set STAGING_TEST_EMAIL to a valid email address.'
    );
    process.exit(1);
  }

  const emailParts = rawBaseEmail.split('@');
  if (emailParts.length !== 2 || !emailParts[0] || !emailParts[1] || !emailParts[0].split('+')[0]) {
    console.error('Invalid STAGING_TEST_EMAIL format. Expected <local-part>@<domain>.');
    process.exit(1);
  }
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

function isEmailRateLimitError(error) {
  if (!error) return false;
  const code = String(error.code || '').toLowerCase();
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    error.status === 429 ||
    msg.includes('rate limit')
  );
}

function handleAuthFailureGracefully(actionLabel, error) {
  if (isEmailRateLimitError(error)) {
    console.error(`\nRATE LIMIT ERROR during ${actionLabel}: ${error.message}`);
    console.error(
      'Supabase Auth rejected signup due to the outbound email rate limit. Stopping immediately without further auth.signUp() calls.'
    );
    console.error(
      'To rerun safely without hitting email rate limits, sign in with two pre-created staging accounts instead:'
    );
    console.error(
      '  STAGING_TEST_A_EMAIL, STAGING_TEST_A_PASSWORD, STAGING_TEST_B_EMAIL, STAGING_TEST_B_PASSWORD'
    );
    console.error(
      'Alternatively, wait for the Supabase rate-limit window to reset or disable "Confirm email" in Staging Auth settings.'
    );
    process.exit(1);
  }

  console.error(`\nAUTH ERROR during ${actionLabel}: ${error.message}`);
  process.exit(1);
}

function createAnonClient() {
  return createClient(stagingUrl, stagingKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function runProfileTests() {
  const runId = Date.now().toString(36);
  const anonClient = createAnonClient();
  const userAClient = createAnonClient();
  const userBClient = createAnonClient();

  console.log('===============================================================');
  console.log('   VIBEROOM PHASE 3: STAGING PROFILE & RLS TEST SUITE          ');
  console.log('===============================================================');
  console.log('Staging Endpoint:', stagingUrl);
  console.log(
    'Auth Mode:',
    useReusableAccounts ? 'Reusable Staging Accounts (signInWithPassword)' : 'Fresh Signup (signUp)'
  );

  let userAId = '';
  let userBId = '';

  // -----------------------------------------------------------------
  // TEST 1: Authenticate / Create Two Independent Test Accounts
  // -----------------------------------------------------------------
  if (useReusableAccounts) {
    console.log('\n--- TEST 1: Independent Login for Pre-Created Staging Accounts ---');

    const signInA = await userAClient.auth.signInWithPassword({
      email: userAEmail,
      password: userAPassword,
    });
    if (signInA.error) {
      handleAuthFailureGracefully('User A signInWithPassword', signInA.error);
    }
    assert.ok(signInA.data.user && signInA.data.session, 'User A must obtain an active session');

    const signInB = await userBClient.auth.signInWithPassword({
      email: userBEmail,
      password: userBPassword,
    });
    if (signInB.error) {
      handleAuthFailureGracefully('User B signInWithPassword', signInB.error);
    }
    assert.ok(signInB.data.user && signInB.data.session, 'User B must obtain an active session');

    userAId = signInA.data.user.id;
    userBId = signInB.data.user.id;
    assert.notEqual(
      userAId,
      userBId,
      'User A and User B must have distinct auth user IDs for cross-user RLS testing'
    );
    console.log('PASS 1.1: Authenticated two independent pre-created staging accounts.');
  } else {
    console.log('\n--- TEST 1: Signup & Trigger-Driven Profile Creation ---');
    const [rawLocal, emailDomain] = rawBaseEmail.split('@');
    const baseLocalPart = rawLocal.split('+')[0];
    const emailA = `${baseLocalPart}+vibe_stage_a_${runId}@${emailDomain}`;
    const emailB = `${baseLocalPart}+vibe_stage_b_${runId}@${emailDomain}`;
    assert.ok(EMAIL_REGEX.test(emailA), 'Generated emailA alias must be a valid email address');
    assert.ok(EMAIL_REGEX.test(emailB), 'Generated emailB alias must be a valid email address');
    const password = `VibeStage!${runId}99`;

    // Single attempt per user; abort immediately on rate-limit error without calling signUp again
    const signupA = await userAClient.auth.signUp({
      email: emailA,
      password,
      options: {
        data: {
          username: `stage_user_a_${runId}`,
          display_name: 'Stage User A',
          favorite_mood: 'focus',
          bio: 'Testing database-backed profiles.',
        },
      },
    });
    if (signupA.error) {
      handleAuthFailureGracefully('User A signUp', signupA.error);
    }
    assert.ok(signupA.data.user, 'User A auth record must be created');

    const signupB = await userBClient.auth.signUp({
      email: emailB,
      password,
      options: {
        data: {
          username: `stage_user_b_${runId}`,
          display_name: 'Stage User B',
          favorite_mood: 'chill',
        },
      },
    });
    if (signupB.error) {
      handleAuthFailureGracefully('User B signUp', signupB.error);
    }
    assert.ok(signupB.data.user, 'User B auth record must be created');

    if (!signupA.data.session || !signupB.data.session) {
      console.error(
        '\nINCOMPLETE: Staging project has email confirmation enabled, so signUp returned no active session.'
      );
      console.error(
        'Confirm both test accounts in your inbox (or disable "Confirm email" on Staging) and rerun with STAGING_TEST_A_* / STAGING_TEST_B_* credentials to execute Tests 2-4.'
      );
      process.exit(1);
    }

    userAId = signupA.data.user.id;
    userBId = signupB.data.user.id;
    assert.notEqual(userAId, userBId, 'User A and User B must have distinct IDs');
    console.log('PASS 1.1: Created two authenticated staging users via signUp.');
  }

  // -----------------------------------------------------------------
  // TEST 2: Profile retrieval (public & authenticated, zero email leak)
  // -----------------------------------------------------------------
  console.log('\n--- TEST 2: Profile Retrieval & Privacy ---');
  const { data: anonReadA, error: anonReadErr } = await anonClient
    .from('profiles')
    .select('*')
    .eq('id', userAId)
    .single();
  assert.ifError(anonReadErr);
  assert.equal(anonReadA.id, userAId);
  assert.ok(
    typeof anonReadA.username === 'string' && anonReadA.username.length >= 3,
    'Profile row must have a valid username created by handle_new_user / backfill'
  );
  assert.ok(
    typeof anonReadA.display_name === 'string' && anonReadA.display_name.length >= 1,
    'Profile row must have a valid display_name'
  );
  assert.equal('email' in anonReadA, false, 'profiles must never expose email column');

  const { data: anonReadB, error: anonReadBErr } = await anonClient
    .from('profiles')
    .select('id, username')
    .eq('id', userBId)
    .single();
  assert.ifError(anonReadBErr);
  assert.equal(anonReadB.id, userBId);
  console.log('PASS 2.1: Verified public.profiles records for both users with zero email column.');

  // -----------------------------------------------------------------
  // TEST 3: Self profile updates & trigger/constraint protection
  // -----------------------------------------------------------------
  console.log('\n--- TEST 3: Profile Update & Constraint Validation ---');
  const nextBio = `Updated bio in public.profiles at ${new Date().toISOString()}`;
  const nextDisplayName = `Stage User A (${runId})`;
  const { data: updatedA, error: updateAErr } = await userAClient
    .from('profiles')
    .update({
      bio: nextBio,
      display_name: nextDisplayName,
      favorite_mood: 'energetic',
      created_at: '1999-01-01T00:00:00Z', // Attempt to forge immutable timestamp
    })
    .eq('id', userAId)
    .select('*')
    .single();
  assert.ifError(updateAErr);
  assert.equal(updatedA.bio, nextBio);
  assert.equal(updatedA.display_name, nextDisplayName);
  assert.equal(updatedA.favorite_mood, 'energetic');
  assert.equal(
    updatedA.created_at,
    anonReadA.created_at,
    'trg_protect_profile_fields must keep created_at immutable'
  );
  console.log('PASS 3.1: Self-update persisted to public.profiles while created_at stayed immutable.');

  // Verify database CHECK constraint rejects > 500 char bio
  const { error: badBioErr } = await userAClient
    .from('profiles')
    .update({ bio: 'x'.repeat(501) })
    .eq('id', userAId);
  assert.ok(badBioErr, 'CHECK constraint must reject bio > 500 chars');
  console.log(`PASS 3.2: Invalid bio rejected by DB (${badBioErr.code}).`);

  // Verify persistence independent of user_metadata
  const { data: freshProfileA, error: freshErr } = await anonClient
    .from('profiles')
    .select('bio, display_name, favorite_mood')
    .eq('id', userAId)
    .single();
  assert.ifError(freshErr);
  assert.equal(freshProfileA.bio, nextBio);
  assert.equal(freshProfileA.display_name, nextDisplayName);
  console.log('PASS 3.3: Profile changes persisted in public.profiles independently of user_metadata.');

  // -----------------------------------------------------------------
  // TEST 4: Unauthorized access prevention
  // -----------------------------------------------------------------
  console.log('\n--- TEST 4: Unauthorized Access Prevention ---');

  // 4.1 Anonymous UPDATE rejected
  const { error: anonUpdErr } = await anonClient
    .from('profiles')
    .update({ bio: 'Hacked by anon' })
    .eq('id', userAId);
  assert.ok(anonUpdErr, 'Anonymous UPDATE must be rejected');
  console.log(`PASS 4.1: Anonymous UPDATE rejected (${anonUpdErr.code}).`);

  // 4.2 Anonymous INSERT rejected
  const { error: anonInsErr } = await anonClient.from('profiles').insert({
    id: userAId,
    username: 'anon_spoof',
    display_name: 'Anon Spoof',
  });
  assert.ok(anonInsErr, 'Anonymous INSERT must be rejected');
  console.log(`PASS 4.2: Anonymous INSERT rejected (${anonInsErr.code}).`);

  // 4.3 Cross-user UPDATE (User A trying to edit User B) returns 0 rows
  const { data: crossUpdData, error: crossUpdErr } = await userAClient
    .from('profiles')
    .update({ bio: 'Tampered by User A' })
    .eq('id', userBId)
    .select('*');
  assert.ifError(crossUpdErr);
  assert.equal(crossUpdData.length, 0, 'User A must NOT modify User B profile');
  console.log('PASS 4.3: Cross-user UPDATE blocked by RLS (0 rows modified).');

  // 4.4 Direct INSERT spoofing by User A for User B's UUID rejected
  const { error: spoofInsErr } = await userAClient.from('profiles').insert({
    id: userBId,
    username: 'spoofed_b',
    display_name: 'Spoofed B',
  });
  assert.ok(spoofInsErr, 'Direct INSERT on profiles must be rejected');
  console.log(`PASS 4.4: Direct INSERT rejected (${spoofInsErr.code}).`);

  // 4.5 Direct DELETE rejected (even for own profile)
  const { error: delErr } = await userAClient.from('profiles').delete().eq('id', userAId);
  assert.ok(delErr, 'Direct DELETE on profiles must be rejected');
  console.log(`PASS 4.5: Direct DELETE rejected (${delErr.code}).`);

  console.log('\n===============================================================');
  console.log(' ALL PHASE 3 STAGING PROFILE & RLS CHECKS PASSED!              ');
  console.log('===============================================================\n');
}

runProfileTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
