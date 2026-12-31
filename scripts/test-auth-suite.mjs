/**
 * VIBEROOM — AUTHENTICATION ARCHITECTURE & MULTI-USER TEST SUITE
 *
 * Uses Vite SSR module loading with mocked Supabase Auth/PostgREST transport
 * (never touches production/staging Supabase, never uses real SMTP or Google OAuth).
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// Ensure Vite SSR initializes isSupabaseConfigured = true even in CI without .env.local
process.env.VITE_SUPABASE_URL =
  process.env.VITE_SUPABASE_URL || 'https://mock-auth-unit.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'mock-publishable-key-for-tests';

function readProjectFile(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function makeFakeSession({ id, email, username, displayName, providers = ['email'], expiresInSec = 3600 }) {
  const identities = providers.map((provider, idx) => ({
    identity_id: `id-${id}-${provider}-${idx}`,
    id: `${id}-${provider}`,
    user_id: id,
    provider,
    identity_data: { email },
  }));

  return {
    access_token: `token-${id}-${Math.random().toString(36).slice(2, 8)}`,
    refresh_token: `refresh-${id}`,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSec,
    user: {
      id,
      email,
      created_at: '2026-12-01T00:00:00.000Z',
      identities,
      user_metadata:
        providers[0] === 'google'
          ? {
              full_name: displayName,
              picture: `https://lh3.googleusercontent.com/${id}.png`,
            }
          : {
              username,
              display_name: displayName,
              favorite_mood: 'chill',
            },
    },
  };
}

async function runAuthSuite() {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const authErrors = await vite.ssrLoadModule('/src/utils/authErrors.ts');
    const cooldownMod = await vite.ssrLoadModule('/src/utils/verificationCooldown.ts');
    const supabaseMod = await vite.ssrLoadModule('/src/services/supabase.ts');
    const authStoreMod = await vite.ssrLoadModule('/src/stores/useAuthStore.ts');
    const roomStoreMod = await vite.ssrLoadModule('/src/stores/useRoomStore.ts');
    const playerStoreMod = await vite.ssrLoadModule('/src/stores/usePlayerStore.ts');

    const { supabase } = supabaseMod;
    const { useAuthStore, mapSupabaseUserToProfile } = authStoreMod;
    const { useRoomStore } = roomStoreMod;
    const { usePlayerStore } = playerStoreMod;

    // Mock DB profiles store
    const dbProfiles = new Map();
    let authListener = null;
    let currentMockSession = null;
    let callCounts = {
      resend: 0,
      refreshSession: 0,
      signInWithOAuth: 0,
      linkIdentity: 0,
      unlinkIdentity: 0,
      resetPasswordForEmail: 0,
      updateUser: 0,
    };

    let mockBehavior = {
      signUpResult: null,
      signInResult: null,
      resendResult: { error: null },
      refreshResult: null,
      oauthResult: { data: { provider: 'google', url: 'https://accounts.google.com/o/oauth2/v2/auth' }, error: null },
      linkResult: { data: { url: 'https://accounts.google.com/link' }, error: null },
      unlinkResult: { error: null },
      resetPasswordResult: { error: null },
      updateUserResult: null,
      getSessionError: null,
    };

    // Stub PostgREST profiles query cleanly
    supabase.from = (table) => {
      assert.equal(table, 'profiles');
      return {
        select: () => ({
          eq: (_col, userId) => ({
            maybeSingle: async () => ({
              data: dbProfiles.get(userId) ?? null,
              error: null,
            }),
          }),
        }),
        update: (updates) => ({
          eq: (_col, userId) => ({
            select: () => ({
              maybeSingle: async () => {
                const existing = dbProfiles.get(userId);
                if (!existing) return { data: null, error: null };
                const updated = { ...existing, ...updates };
                dbProfiles.set(userId, updated);
                return { data: updated, error: null };
              },
            }),
          }),
        }),
      };
    };

    // Stub Supabase Auth APIs cleanly
    supabase.auth.getSession = async () => {
      if (mockBehavior.getSessionError) {
        return { data: { session: null }, error: mockBehavior.getSessionError };
      }
      return { data: { session: currentMockSession }, error: null };
    };
    supabase.auth.refreshSession = async () => {
      callCounts.refreshSession++;
      return mockBehavior.refreshResult;
    };
    supabase.auth.onAuthStateChange = (cb) => {
      authListener = cb;
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListener = null;
            },
          },
        },
      };
    };
    supabase.auth.signUp = async () => mockBehavior.signUpResult;
    supabase.auth.signInWithPassword = async () => mockBehavior.signInResult;
    supabase.auth.signInWithOAuth = async (params) => {
      callCounts.signInWithOAuth++;
      mockBehavior.lastOAuthParams = params;
      return mockBehavior.oauthResult;
    };
    supabase.auth.resend = async (params) => {
      callCounts.resend++;
      mockBehavior.lastResendParams = params;
      await new Promise((r) => setTimeout(r, 15));
      return mockBehavior.resendResult;
    };
    supabase.auth.resetPasswordForEmail = async (email, opts) => {
      callCounts.resetPasswordForEmail++;
      mockBehavior.lastResetParams = { email, opts };
      return mockBehavior.resetPasswordResult;
    };
    supabase.auth.updateUser = async (payload) => {
      callCounts.updateUser++;
      mockBehavior.lastUpdatePayload = payload;
      return mockBehavior.updateUserResult;
    };
    supabase.auth.getUserIdentities = async () => ({
      data: { identities: currentMockSession?.user?.identities ?? [] },
      error: null,
    });
    supabase.auth.linkIdentity = async (params) => {
      callCounts.linkIdentity++;
      mockBehavior.lastLinkParams = params;
      return mockBehavior.linkResult;
    };
    supabase.auth.unlinkIdentity = async (identity) => {
      callCounts.unlinkIdentity++;
      if (!mockBehavior.unlinkResult.error && currentMockSession?.user?.identities) {
        currentMockSession.user.identities = currentMockSession.user.identities.filter(
          (i) => i.identity_id !== identity.identity_id
        );
      }
      return mockBehavior.unlinkResult;
    };
    supabase.auth.signOut = async () => {
      currentMockSession = null;
      if (authListener) {
        authListener('SIGNED_OUT', null);
      }
      return { error: null };
    };

    console.log('--- TEST 1: Error mapping, OAuth errors, cancellation & redirect sanitization ---');
    assert.equal(
      authErrors.mapSupabaseAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }).message,
      'Email or password is incorrect. Please try again.'
    );
    const unverifiedErr = authErrors.mapSupabaseAuthError({
      code: 'email_not_confirmed',
      message: 'Email not confirmed',
    });
    assert.equal(unverifiedErr.emailNotConfirmed, true);
    assert.equal(unverifiedErr.message, 'Please verify your email before continuing.');

    const cancelledErr = authErrors.mapSupabaseAuthError({
      error: 'access_denied',
      message: 'User denied access',
    });
    assert.equal(cancelledErr.isCancelled, true);
    assert.equal(cancelledErr.message, 'Google sign-in was cancelled. You can try again.');

    const expiredLinkErr = authErrors.mapSupabaseAuthError({
      error_code: 'otp_expired',
      message: 'Email link is invalid or has expired',
    });
    assert.equal(expiredLinkErr.isExpiredLink, true);
    assert.match(expiredLinkErr.message, /expired/i);

    const rateLimitErr = authErrors.mapSupabaseAuthError({
      status: 429,
      code: 'over_email_send_rate_limit',
      message: 'For security purposes, you can only request this after 45 seconds.',
    });
    assert.equal(rateLimitErr.isRateLimit, true);
    assert.equal(rateLimitErr.retryAfterSeconds, 45);
    assert.match(rateLimitErr.message, /45 seconds/);

    assert.equal(authErrors.sanitizeRedirectPath('/room/abc?tab=queue'), '/room/abc?tab=queue');
    assert.equal(authErrors.sanitizeRedirectPath('/join?code=VR-1111-2222'), '/join?code=VR-1111-2222');
    assert.equal(authErrors.sanitizeRedirectPath('//evil.example/phish'), '/');
    assert.equal(authErrors.sanitizeRedirectPath('https://evil.example'), '/');
    assert.equal(authErrors.sanitizeRedirectPath('/login'), '/');

    const parsedOAuth = authErrors.parseAuthCallbackParams('?code=pkce123&next=%2Fjoin%3Fcode%3DVR-1234', '');
    assert.equal(parsedOAuth.code, 'pkce123');
    assert.equal(parsedOAuth.next, '/join?code=VR-1234');
    assert.equal(parsedOAuth.hasAuthPayload, true);

    const parsedExpiredHash = authErrors.parseAuthCallbackParams(
      '',
      '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    );
    assert.equal(parsedExpiredHash.errorCode, 'otp_expired');
    assert.equal(parsedExpiredHash.hasAuthPayload, true);

    console.log('--- TEST 2: Email registration, existing account guard & cooldown ---');
    const regEmail = 'member.one@example.com';
    cooldownMod.clearCooldown(cooldownMod.buildCooldownKey('signup_verify', regEmail));
    mockBehavior.signUpResult = {
      data: {
        user: { id: 'user-a', email: regEmail, identities: [{ id: 'id-1' }] },
        session: null,
      },
      error: null,
    };
    const regRes = await useAuthStore.getState().signUp({
      email: regEmail,
      password: 'Password123!',
      username: 'member_one',
      displayName: 'Member One',
      favoriteMood: 'chill',
    });
    assert.equal(regRes.needsEmailVerification, true);
    assert.equal(regRes.error, null);
    assert.ok(
      cooldownMod.getCooldownRemainingSeconds(
        cooldownMod.buildCooldownKey('signup_verify', regEmail)
      ) > 0,
      'Initial verification email must start resend cooldown'
    );

    // Duplicate registration (Supabase empty identities list)
    mockBehavior.signUpResult = {
      data: { user: { id: 'user-a', email: regEmail, identities: [] }, session: null },
      error: null,
    };
    const dupReg = await useAuthStore.getState().signUp({
      email: regEmail,
      password: 'Password123!',
      username: 'member_one',
      displayName: 'Member One',
      favoriteMood: 'chill',
    });
    assert.equal(dupReg.needsEmailVerification, false);
    assert.match(dupReg.error || '', /already exists/i);

    console.log('--- TEST 3: Duplicate resend prevention & Supabase rate-limit handling ---');
    const resendEmail = 'resend.test@example.com';
    const resendKey = cooldownMod.buildCooldownKey('signup_verify', resendEmail);
    cooldownMod.clearCooldown(resendKey);
    callCounts.resend = 0;

    // Concurrent calls for same email deduplicate into 1 network request
    const [r1, r2] = await Promise.all([
      useAuthStore.getState().resendVerificationEmail(resendEmail),
      useAuthStore.getState().resendVerificationEmail(resendEmail),
    ]);
    assert.equal(r1.error, null);
    assert.equal(r2.error, null);
    assert.equal(callCounts.resend, 1, 'Simultaneous resend calls must be deduplicated');

    // Calling again immediately during cooldown must NOT call Supabase
    const r3 = await useAuthStore.getState().resendVerificationEmail(resendEmail);
    assert.equal(callCounts.resend, 1, 'Cooldown must block immediate repeat network call');
    assert.ok((r3.retryAfterSeconds ?? 0) > 0);
    assert.match(r3.error || '', /Please wait/i);

    // Simulated 429 rate-limit response enforces cooldown cleanly without retry loops
    cooldownMod.clearCooldown(resendKey);
    mockBehavior.resendResult = {
      error: {
        status: 429,
        code: 'over_email_send_rate_limit',
        message: 'For security purposes, you can only request this after 55 seconds.',
      },
    };
    const r4 = await useAuthStore.getState().resendVerificationEmail(resendEmail);
    assert.equal(callCounts.resend, 2);
    assert.equal(r4.retryAfterSeconds, 55);
    assert.match(r4.error || '', /Too many verification requests/i);
    assert.ok(cooldownMod.getCooldownRemainingSeconds(resendKey) > 0);

    console.log('--- TEST 4: Google OAuth initiation & Google profile mapping ---');
    callCounts.signInWithOAuth = 0;
    const oauthRes = await useAuthStore.getState().signInWithGoogle({
      nextPath: '/join?code=VR-ABCD-1234',
    });
    assert.equal(oauthRes.error, null);
    assert.equal(callCounts.signInWithOAuth, 1);
    assert.equal(mockBehavior.lastOAuthParams.provider, 'google');
    assert.equal(mockBehavior.lastOAuthParams.options.queryParams.prompt, 'select_account');
    assert.match(
      mockBehavior.lastOAuthParams.options.redirectTo,
      /\/auth\/callback\?next=%2Fjoin%3Fcode%3DVR-ABCD-1234$/
    );

    const googleSession = makeFakeSession({
      id: 'google-user-99',
      email: 'maya.google@gmail.com',
      displayName: 'Maya Google',
      providers: ['google'],
    });
    const mappedGoogleProfile = mapSupabaseUserToProfile(googleSession.user);
    assert.equal(mappedGoogleProfile.id, 'google-user-99');
    assert.equal(mappedGoogleProfile.display_name, 'Maya Google');
    assert.equal(mappedGoogleProfile.avatar_url, 'https://lh3.googleusercontent.com/google-user-99.png');

    console.log('--- TEST 5: Session restoration & expired session recovery ---');
    const sessionA = makeFakeSession({
      id: 'member-a-uuid',
      email: 'member.a@example.com',
      username: 'member_a',
      displayName: 'Member A',
      expiresInSec: -30, // expired token triggers refreshSession()
    });
    const refreshedSessionA = makeFakeSession({
      id: 'member-a-uuid',
      email: 'member.a@example.com',
      username: 'member_a',
      displayName: 'Member A',
      expiresInSec: 3600,
    });
    dbProfiles.set('member-a-uuid', {
      id: 'member-a-uuid',
      username: 'member_a',
      display_name: 'Member A DB',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=member_a',
      bio: 'Account A bio',
      favorite_mood: 'focus',
      created_at: '2026-12-01T00:00:00.000Z',
    });

    currentMockSession = sessionA;
    mockBehavior.refreshResult = { data: { session: refreshedSessionA }, error: null };
    const unsubRestore = useAuthStore.getState().initializeAuth();
    await new Promise((r) => setTimeout(r, 40));

    assert.equal(callCounts.refreshSession, 1);
    assert.equal(useAuthStore.getState().isInitialized, true);
    assert.equal(useAuthStore.getState().user?.id, 'member-a-uuid');
    assert.equal(useAuthStore.getState().user?.display_name, 'Member A DB');
    unsubRestore();

    // Now test unrecoverable expired session
    currentMockSession = sessionA;
    mockBehavior.refreshResult = {
      data: { session: null },
      error: { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' },
    };
    const unsubExpired = useAuthStore.getState().initializeAuth();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(useAuthStore.getState().user, null);
    assert.equal(useAuthStore.getState().session, null);
    assert.match(useAuthStore.getState().sessionExpiredMessage || '', /expired/i);
    unsubExpired();

    console.log('--- TEST 6: Identity linking guard & password recovery ---');
    // Unauthenticated user cannot link Google
    const unauthLink = await useAuthStore.getState().linkGoogleAccount('/profile');
    assert.match(unauthLink.error || '', /signed in/i);

    // Log in Member A (email-only identity)
    mockBehavior.signInResult = {
      data: { session: refreshedSessionA, user: refreshedSessionA.user },
      error: null,
    };
    currentMockSession = refreshedSessionA;
    const loginA = await useAuthStore.getState().signIn('member.a@example.com', 'Password123!');
    assert.equal(loginA.error, null);
    assert.equal(useAuthStore.getState().user?.id, 'member-a-uuid');

    // Authenticated user can initiate linkGoogleAccount
    const linkOk = await useAuthStore.getState().linkGoogleAccount('/profile');
    assert.equal(linkOk.error, null);
    assert.equal(callCounts.linkIdentity, 1);

    // Cannot unlink when only 1 identity exists
    const cantUnlinkSole = await useAuthStore
      .getState()
      .unlinkIdentityAccount(refreshedSessionA.user.identities[0].identity_id);
    assert.match(cantUnlinkSole.error || '', /at least one active sign-in method/i);

    // Can unlink Google when user has both email + google identities
    currentMockSession = makeFakeSession({
      id: 'member-a-uuid',
      email: 'member.a@example.com',
      username: 'member_a',
      displayName: 'Member A',
      providers: ['email', 'google'],
    });
    const googleId = currentMockSession.user.identities[1].identity_id;
    const unlinkOk = await useAuthStore.getState().unlinkIdentityAccount(googleId);
    assert.equal(unlinkOk.error, null);
    assert.equal(callCounts.unlinkIdentity, 1);

    // Password recovery update
    mockBehavior.updateUserResult = { data: { user: refreshedSessionA.user }, error: null };
    const pwResetRes = await useAuthStore.getState().completePasswordReset('NewStrongPass99');
    assert.equal(pwResetRes.error, null);
    assert.equal(callCounts.updateUser, 1);

    console.log('--- TEST 7: Two independent users & zero cross-user store/profile leakage ---');
    // Populate user-scoped Room & Player state while Member A is logged in
    useRoomStore.setState({
      privateRooms: [{ id: 'priv-a', name: 'Member A Secret Lounge', is_private: true }],
      activeRoom: { id: 'priv-a', name: 'Member A Secret Lounge', is_private: true },
      messages: [{ id: 'msg-a', room_id: 'priv-a', user_id: 'member-a-uuid', content: 'Secret A', created_at: new Date().toISOString() }],
      queue: [{ id: 'q-a', room_id: 'priv-a' }],
      members: [{ id: 'm-a', room_id: 'priv-a', user_id: 'member-a-uuid', role: 'host' }],
    });
    usePlayerStore.setState({
      isLocallyPaused: true,
      playbackError: 'Stale error',
    });

    // Member A logs out -> must wipe Member A's room, message, queue & player state
    await useAuthStore.getState().logout();
    assert.equal(useAuthStore.getState().user, null);
    assert.equal(useAuthStore.getState().session, null);
    assert.equal(useRoomStore.getState().privateRooms.length, 0);
    assert.equal(useRoomStore.getState().activeRoom, null);
    assert.equal(useRoomStore.getState().messages.length, 0);
    assert.equal(useRoomStore.getState().queue.length, 0);
    assert.equal(useRoomStore.getState().members.length, 0);
    assert.equal(usePlayerStore.getState().isLocallyPaused, false);
    assert.equal(useAuthStore.getState().sessionExpiredMessage, null, 'Explicit logout must not show session expired');

    // Member B logs in independently -> receives Member B's own isolated profile
    const sessionB = makeFakeSession({
      id: 'member-b-uuid',
      email: 'member.b@example.com',
      username: 'member_b',
      displayName: 'Member B',
    });
    dbProfiles.set('member-b-uuid', {
      id: 'member-b-uuid',
      username: 'member_b',
      display_name: 'Member B DB',
      avatar_url: 'https://api.dicebear.com/7.x/bottts/svg?seed=member_b',
      bio: 'Account B bio',
      favorite_mood: 'energetic',
      created_at: '2026-12-02T00:00:00.000Z',
    });
    mockBehavior.signInResult = {
      data: { session: sessionB, user: sessionB.user },
      error: null,
    };
    const loginB = await useAuthStore.getState().signIn('member.b@example.com', 'OtherPass456!');
    assert.equal(loginB.error, null);
    assert.equal(useAuthStore.getState().user?.id, 'member-b-uuid');
    assert.equal(useAuthStore.getState().user?.username, 'member_b');
    assert.equal(useAuthStore.getState().user?.display_name, 'Member B DB');
    assert.notEqual(useAuthStore.getState().user?.id, 'member-a-uuid');
    assert.equal(useRoomStore.getState().privateRooms.length, 0);

    console.log('--- TEST 8: Vercel SPA routing & UI integration verification ---');
    const vercelConfig = JSON.parse(readProjectFile('vercel.json'));
    assert.ok(Array.isArray(vercelConfig.rewrites) && vercelConfig.rewrites.length > 0);
    assert.equal(vercelConfig.rewrites[0].destination, '/index.html');

    const appTsx = readProjectFile('src/App.tsx');
    assert.match(appTsx, /path="\/auth\/callback"/);
    assert.match(appTsx, /path="\/reset-password"/);

    const loginPage = readProjectFile('src/pages/LoginPage.tsx');
    assert.match(loginPage, /GoogleAuthButton/);
    assert.match(loginPage, /Resend available in/);
    assert.match(loginPage, /Forgot password\?/);

    const registerPage = readProjectFile('src/pages/RegisterPage.tsx');
    assert.match(registerPage, /GoogleAuthButton/);
    assert.match(registerPage, /Resend verification link in/);

    const profilePage = readProjectFile('src/pages/ProfilePage.tsx');
    assert.match(profilePage, /Connected Sign-In Methods/);
    assert.match(profilePage, /Link Google/);

    const guards = readProjectFile('src/components/auth/RouteGuards.tsx');
    assert.match(guards, /!session \|\| !user/);

    console.log('ALL 8 AUTHENTICATION ARCHITECTURE & MULTI-USER CHECKS PASSED');
  } finally {
    await vite.close();
  }
}

runAuthSuite().catch((err) => {
  console.error('AUTH SUITE FAILED:', err);
  process.exit(1);
});
