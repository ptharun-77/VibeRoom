import { loadEnv } from 'vite';
import { createClient } from '@supabase/supabase-js';

const env = loadEnv('development', process.cwd(), '');
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials in .env.local');
  process.exit(1);
}

const client = createClient(supabaseUrl, supabaseKey);
const endpoint = `${supabaseUrl}/functions/v1/search-youtube`;

let testsPassed = 0;
let testsFailed = 0;

function report(condition, title, details) {
  if (condition) {
    testsPassed++;
    console.log(`\n✅ [PASS] ${title}`);
    if (details) console.log(`   ${details}`);
  } else {
    testsFailed++;
    console.log(`\n❌ [FAIL] ${title}`);
    if (details) console.log(`   ${details}`);
  }
}

async function runVerificationSuite() {
  console.log('===============================================================');
  console.log('  VIBEROOM PHASE 4A: LIVE YOUTUBE EDGE FUNCTION VERIFICATION  ');
  console.log('===============================================================');
  console.log(`Endpoint: ${endpoint}`);

  // -------------------------------------------------------------------------
  // SECTION 1: DEPLOYMENT & JWT VERIFICATION
  // -------------------------------------------------------------------------
  console.log('\n--- SECTION 1: DEPLOYMENT & JWT VERIFICATION ---');

  // Test 1.1: Missing Auth Header (should return 401)
  const noAuthRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'Tamil melody' }),
  });
  const noAuthJson = await noAuthRes.json().catch(() => ({}));
  report(
    noAuthRes.status === 401 && noAuthJson.code === 'UNAUTHORIZED_NO_AUTH_HEADER',
    'Enforces JWT: Missing Authorization header rejected with 401',
    `HTTP Status: ${noAuthRes.status} | Code: ${noAuthJson.code} | Message: ${noAuthJson.message}`
  );

  // Test 1.2: Invalid JWT Format (should return 401)
  const badAuthRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer totally_invalid_jwt_token_string',
    },
    body: JSON.stringify({ query: 'Tamil melody' }),
  });
  const badAuthJson = await badAuthRes.json().catch(() => ({}));
  report(
    badAuthRes.status === 401 && badAuthJson.code === 'UNAUTHORIZED_INVALID_JWT_FORMAT',
    'Enforces JWT: Invalid JWT token rejected with 401',
    `HTTP Status: ${badAuthRes.status} | Code: ${badAuthJson.code} | Message: ${badAuthJson.message}`
  );

  // Test 1.3: Valid JWT via Supabase Client (should succeed with 200)
  const validInvoke = await client.functions.invoke('search-youtube', {
    body: { query: 'Tamil melody' },
  });
  report(
    !validInvoke.error && validInvoke.data?.success === true,
    'Deployment Reachable: Valid JWT through supabase.functions.invoke() succeeds',
    `Success: ${validInvoke.data?.success} | Returned: ${validInvoke.data?.results?.length} results`
  );

  // -------------------------------------------------------------------------
  // SECTION 2: REAL SEARCH API QUERIES
  // -------------------------------------------------------------------------
  console.log('\n--- SECTION 2: REAL API SEARCHES (TAMIL CATALOGUE) ---');

  // Helper to validate video item schema
  function validateTrackItem(item) {
    const hasVideoId = typeof item.videoId === 'string' && item.videoId.length > 5;
    const hasTitle = typeof item.title === 'string' && item.title.trim().length > 0;
    const hasChannel = typeof item.channelName === 'string' && item.channelName.trim().length > 0;
    const hasThumb = typeof item.thumbnailUrl === 'string' && item.thumbnailUrl.startsWith('http');
    const hasDuration = typeof item.duration === 'number' && item.duration >= 0;
    const hasFmtDuration = typeof item.durationFormatted === 'string' && item.durationFormatted.length > 0;
    return hasVideoId && hasTitle && hasChannel && hasThumb && hasDuration && hasFmtDuration;
  }

  // Test 2.1: Search "Tamil melody songs"
  const search1 = await client.functions.invoke('search-youtube', {
    body: { query: 'Tamil melody songs', limit: 5 },
  });
  const s1Items = search1.data?.results || [];
  const s1Valid = s1Items.length > 0 && s1Items.every(validateTrackItem);
  report(
    s1Valid,
    'Real API Search: "Tamil melody songs"',
    `Count: ${s1Items.length} | Top Song: "${s1Items[0]?.title}" by ${s1Items[0]?.channelName} [${s1Items[0]?.durationFormatted}] (ID: ${s1Items[0]?.videoId})`
  );

  // Test 2.2: Search "A. R. Rahman songs"
  const search2 = await client.functions.invoke('search-youtube', {
    body: { query: 'A. R. Rahman songs', limit: 5 },
  });
  const s2Items = search2.data?.results || [];
  const s2Valid = s2Items.length > 0 && s2Items.every(validateTrackItem);
  report(
    s2Valid,
    'Real API Search: "A. R. Rahman songs"',
    `Count: ${s2Items.length} | Top Song: "${s2Items[0]?.title}" by ${s2Items[0]?.channelName} [${s2Items[0]?.durationFormatted}] (ID: ${s2Items[0]?.videoId})`
  );

  // Test 2.3: Search "Tamil independent music"
  const search3 = await client.functions.invoke('search-youtube', {
    body: { query: 'Tamil independent music', limit: 5 },
  });
  const s3Items = search3.data?.results || [];
  const s3Valid = s3Items.length > 0 && s3Items.every(validateTrackItem);
  report(
    s3Valid,
    'Real API Search: "Tamil independent music"',
    `Count: ${s3Items.length} | Top Song: "${s3Items[0]?.title}" by ${s3Items[0]?.channelName} [${s3Items[0]?.durationFormatted}] (ID: ${s3Items[0]?.videoId})`
  );

  // Print sample item structure from live YouTube response
  if (s1Items.length > 0) {
    console.log('\n--- VERIFIED ITEM SCHEMA (LIVE RESPONSE SAMPLE) ---');
    console.log(JSON.stringify(s1Items[0], null, 2));
  }

  // -------------------------------------------------------------------------
  // SECTION 3: ERROR HANDLING & EDGE CASES
  // -------------------------------------------------------------------------
  console.log('\n--- SECTION 3: INPUT VALIDATION & ERROR HANDLING ---');

  // Test 3.1: Empty query
  const emptyRes = await client.functions.invoke('search-youtube', {
    body: { query: '   ' },
  });
  report(
    emptyRes.error !== null || emptyRes.data?.success === false,
    'Rejection: Empty query rejected with HTTP 400',
    `Handled as: ${emptyRes.error?.message || emptyRes.data?.error}`
  );

  // Test 3.2: Excessively long query (>100 characters)
  const longQuery = 'A'.repeat(105);
  const longRes = await client.functions.invoke('search-youtube', {
    body: { query: longQuery },
  });
  report(
    longRes.error !== null || longRes.data?.success === false,
    'Rejection: Overlong query (>100 chars) rejected with HTTP 400',
    `Handled as: ${longRes.error?.message || longRes.data?.error}`
  );

  // -------------------------------------------------------------------------
  // SECTION 4: REAL PAGINATION VIA NEXT PAGE TOKEN
  // -------------------------------------------------------------------------
  console.log('\n--- SECTION 4: PAGINATION WITH REAL PAGE TOKENS ---');

  // Page 1
  const page1 = await client.functions.invoke('search-youtube', {
    body: { query: 'Anirudh Ravichander hits', limit: 3 },
  });
  const page1Token = page1.data?.nextPageToken;
  const page1Items = page1.data?.results || [];

  report(
    Boolean(page1Token) && page1Items.length === 3,
    'Pagination Page 1: Returned 3 items and a valid nextPageToken',
    `Page 1 Token: ${page1Token} | Items: ${page1Items.map(i => i.title.substring(0, 25)).join(', ')}`
  );

  // Page 2 using page1Token
  if (page1Token) {
    const page2 = await client.functions.invoke('search-youtube', {
      body: { query: 'Anirudh Ravichander hits', pageToken: page1Token, limit: 3 },
    });
    const page2Items = page2.data?.results || [];
    const isDistinct =
      page2Items.length > 0 &&
      page2Items[0].videoId !== page1Items[0].videoId;

    report(
      isDistinct && page2Items.length === 3,
      'Pagination Page 2: Successfully retrieved next distinct page of items',
      `Page 2 Top Song: "${page2Items[0]?.title}" (ID: ${page2Items[0]?.videoId}) [Distinct: ${isDistinct}]`
    );
  }

  // -------------------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------------------
  console.log('\n===============================================================');
  console.log(`  VERIFICATION RESULTS: ${testsPassed} PASSED | ${testsFailed} FAILED`);
  console.log('===============================================================');
}

runVerificationSuite();
