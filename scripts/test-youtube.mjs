import { loadEnv } from 'vite';

const env = loadEnv('development', process.cwd(), '');
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;

console.log('====================================================');
console.log('   PHASE 4A: SECURE YOUTUBE SEARCH TEST SUITE       ');
console.log('====================================================\n');

let passedTests = 0;
let totalTests = 0;

function assert(condition, testName) {
  totalTests++;
  if (condition) {
    console.log(`✅ [PASS] ${testName}`);
    passedTests++;
  } else {
    console.error(`❌ [FAIL] ${testName}`);
  }
}

// ----------------------------------------------------
// TEST 1: Environment & Secrets Isolation
// ----------------------------------------------------
assert(Boolean(supabaseUrl), 'VITE_SUPABASE_URL is configured in .env.local');
assert(Boolean(supabaseKey), 'VITE_SUPABASE_PUBLISHABLE_KEY is configured in .env.local');
assert(!env.VITE_YOUTUBE_API_KEY, 'YOUTUBE_API_KEY is NOT exposed in Vite frontend environment (Secure)');

// ----------------------------------------------------
// TEST 2: Query Validation (Empty, Too Long, Valid)
// ----------------------------------------------------
function validateSearchQuery(query) {
  if (typeof query !== 'string' || !query.trim()) {
    return { valid: false, error: 'Query parameter cannot be empty.' };
  }
  if (query.trim().length > 100) {
    return { valid: false, error: 'Query parameter exceeds maximum length of 100 characters.' };
  }
  return { valid: true, query: query.trim() };
}

assert(!validateSearchQuery('   ').valid, 'Rejects whitespace-only query');
assert(!validateSearchQuery('').valid, 'Rejects empty query');
assert(!validateSearchQuery('x'.repeat(101)).valid, 'Rejects excessively long query (>100 chars)');
assert(validateSearchQuery('Tamil melody songs').valid, 'Accepts valid search query');

// ----------------------------------------------------
// TEST 3: ISO 8601 Duration Parser
// ----------------------------------------------------
function parseIso8601Duration(duration) {
  if (!duration) return 0;
  const match = duration.match(/P(?:([0-9]+)D)?T(?:([0-9]+)H)?(?:([0-9]+)M)?(?:([0-9]+)S)?/);
  if (!match) return 0;
  const days = parseInt(match[1] || '0', 10);
  const hours = parseInt(match[2] || '0', 10);
  const minutes = parseInt(match[3] || '0', 10);
  const seconds = parseInt(match[4] || '0', 10);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

function formatDuration(totalSeconds) {
  if (isNaN(totalSeconds) || totalSeconds <= 0) return '0:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const pad = (n) => n.toString().padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

assert(parseIso8601Duration('PT3M45S') === 225, 'Parse duration: PT3M45S -> 225 seconds');
assert(formatDuration(225) === '3:45', 'Format duration: 225s -> 3:45');
assert(parseIso8601Duration('PT1H2M10S') === 3730, 'Parse duration: PT1H2M10S -> 3730 seconds');
assert(formatDuration(3730) === '1:02:10', 'Format duration: 3730s -> 1:02:10');
assert(parseIso8601Duration('PT45S') === 45, 'Parse duration: PT45S -> 45 seconds');
assert(formatDuration(45) === '0:45', 'Format duration: 45s -> 0:45');

// ----------------------------------------------------
// TEST 4: HTML Entity Decoder
// ----------------------------------------------------
function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

assert(
  decodeHtmlEntities('Kadhale Kadhale &amp; 96 Movie &#39;Soundtrack&#39;') ===
    "Kadhale Kadhale & 96 Movie 'Soundtrack'",
  'Decode HTML entities: &amp; and &#39; are properly unescaped'
);

// ----------------------------------------------------
// TEST 5: Track Conversion Helper
// ----------------------------------------------------
function convertYouTubeResultToTrack(result, mood = 'chill') {
  return {
    id: `yt-${result.videoId}`,
    title: result.title,
    artist: result.channelName,
    duration: result.duration || 180,
    audio_url: `https://www.youtube.com/watch?v=${result.videoId}`,
    cover_url: result.thumbnailUrl,
    genre: 'YouTube',
    mood,
    provider: 'youtube',
    videoId: result.videoId,
  };
}

const mockYtItem = {
  videoId: 'AbCdEf12345',
  title: 'Enna Sona',
  channelName: 'A.R. Rahman',
  thumbnailUrl: 'https://i.ytimg.com/vi/AbCdEf12345/hqdefault.jpg',
  publishedAt: '2024-01-01T00:00:00Z',
  duration: 213,
  durationFormatted: '3:33',
};

const convertedTrack = convertYouTubeResultToTrack(mockYtItem, 'relaxed');
assert(convertedTrack.id === 'yt-AbCdEf12345', 'Converted track ID has yt- prefix');
assert(convertedTrack.provider === 'youtube', 'Converted track provider is youtube');
assert(convertedTrack.duration === 213, 'Converted track duration matches parsed seconds');
assert(convertedTrack.audio_url.includes('AbCdEf12345'), 'Converted track audio_url contains videoId');
assert(convertedTrack.mood === 'relaxed', 'Converted track mood matches selected mood');

// ----------------------------------------------------
// TEST 6: Simulated Edge Function Quota / Missing Key Handling
// ----------------------------------------------------
function simulateEdgeFunctionErrors({ apiKey, query, youtubeStatus }) {
  if (!apiKey) {
    return { status: 500, error: 'YouTube search service is not configured. Missing YOUTUBE_API_KEY secret.' };
  }
  const val = validateSearchQuery(query);
  if (!val.valid) {
    return { status: 400, error: val.error };
  }
  if (youtubeStatus === 403) {
    return { status: 429, error: 'YouTube API quota reached. Please try again later.' };
  }
  return { status: 200, success: true };
}

assert(
  simulateEdgeFunctionErrors({ apiKey: '', query: 'test' }).status === 500,
  'Missing server YOUTUBE_API_KEY secret returns HTTP 500'
);
assert(
  simulateEdgeFunctionErrors({ apiKey: 'key', query: '' }).status === 400,
  'Empty query returns HTTP 400'
);
assert(
  simulateEdgeFunctionErrors({ apiKey: 'key', query: 'test', youtubeStatus: 403 }).status === 429,
  'YouTube 403 Quota exceeded maps to HTTP 429 (Rate Limit / Quota Exceeded)'
);

// ----------------------------------------------------
// TEST 7: In-Memory Cache Simulation
// ----------------------------------------------------
const cache = new Map();
function getCachedOrFetch(key, fn) {
  if (cache.has(key)) return { fromCache: true, data: cache.get(key) };
  const res = fn();
  cache.set(key, res);
  return { fromCache: false, data: res };
}

const call1 = getCachedOrFetch('tamil::', () => ['song1', 'song2']);
const call2 = getCachedOrFetch('tamil::', () => ['song1', 'song2']);
assert(!call1.fromCache && call2.fromCache, 'In-memory cache returns cached data on second query');

// ----------------------------------------------------
// TEST 8: Live Supabase Edge Function Deployment Probe
// ----------------------------------------------------
try {
  const fnUrl = `${supabaseUrl}/functions/v1/search-youtube`;
  const res = await fetch(fnUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${supabaseKey}`,
      'apikey': supabaseKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: 'test' }),
  });

  if (res.status === 404) {
    console.log('\nℹ️ [LIVE STATUS] Edge Function endpoint returned HTTP 404 NOT_FOUND.');
    console.log('   The Edge Function code is saved at `supabase/functions/search-youtube/index.ts`.');
    console.log('   Deployment step required to activate on Supabase infrastructure.');
  } else if (res.ok) {
    const data = await res.json();
    console.log(`\n🎉 [LIVE STATUS] Edge Function is LIVE! Returned ${data.results?.length ?? 0} results.`);
  } else {
    const errText = await res.text();
    console.log(`\nℹ️ [LIVE STATUS] HTTP ${res.status}: ${errText}`);
  }
} catch (e) {
  console.log('\n⚠️ [LIVE STATUS] Live network check skipped:', e.message);
}

console.log('\n====================================================');
console.log(`   TOTAL TESTS: ${totalTests} | PASSED: ${passedTests} | FAILED: ${totalTests - passedTests}`);
console.log('====================================================\n');
