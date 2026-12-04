// Supabase Edge Function: search-youtube
// Securely proxies search requests to the YouTube Data API v3 without exposing API credentials.

// Standard CORS headers for Supabase Edge Functions
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

// Response helper
function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

// Robust ISO 8601 duration parser (e.g., PT3M45S, PT1H2M10S, PT45S)
function parseIso8601Duration(duration: string): number {
  if (!duration) return 0;
  const match = duration.match(/P(?:([0-9]+)D)?T(?:([0-9]+)H)?(?:([0-9]+)M)?(?:([0-9]+)S)?/);
  if (!match) return 0;
  const days = parseInt(match[1] || '0', 10);
  const hours = parseInt(match[2] || '0', 10);
  const minutes = parseInt(match[3] || '0', 10);
  const seconds = parseInt(match[4] || '0', 10);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

// Format duration in seconds to m:ss or h:mm:ss
function formatDuration(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds <= 0) return '0:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

// Decode common HTML entities from YouTube titles and channel names
function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  publishedAt?: string;
  duration: number; // in seconds
  durationFormatted: string;
}

// Deno HTTP server handler
Deno.serve(async (req: Request) => {
  // 1. Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 2. Validate Server Secret Configuration
    const apiKey = Deno.env.get('YOUTUBE_API_KEY');
    if (!apiKey || !apiKey.trim()) {
      console.error('[search-youtube] YOUTUBE_API_KEY secret is not configured.');
      return jsonResponse(
        {
          success: false,
          error: 'YouTube search service is not configured. Missing YOUTUBE_API_KEY secret.',
        },
        500
      );
    }

    // 3. Extract and Validate Input Query
    let query = '';
    let pageToken: string | undefined = undefined;
    let limit = 15;

    if (req.method === 'POST') {
      try {
        const body = await req.json();
        query = typeof body.query === 'string' ? body.query : '';
        pageToken = typeof body.pageToken === 'string' && body.pageToken.trim() ? body.pageToken.trim() : undefined;
        if (typeof body.limit === 'number' && body.limit > 0 && body.limit <= 25) {
          limit = Math.floor(body.limit);
        }
      } catch {
        return jsonResponse(
          {
            success: false,
            error: 'Invalid JSON request body.',
          },
          400
        );
      }
    } else if (req.method === 'GET') {
      const url = new URL(req.url);
      query = url.searchParams.get('query') || '';
      const token = url.searchParams.get('pageToken');
      if (token && token.trim()) pageToken = token.trim();
      const limitParam = parseInt(url.searchParams.get('limit') || '15', 10);
      if (!isNaN(limitParam) && limitParam > 0 && limitParam <= 25) {
        limit = limitParam;
      }
    } else {
      return jsonResponse(
        {
          success: false,
          error: 'Method not allowed. Use POST or GET.',
        },
        405
      );
    }

    // Sanitize and validate query length
    query = query.trim();
    if (!query) {
      return jsonResponse(
        {
          success: false,
          error: 'Query parameter cannot be empty.',
        },
        400
      );
    }

    if (query.length > 100) {
      return jsonResponse(
        {
          success: false,
          error: 'Query parameter exceeds maximum length of 100 characters.',
        },
        400
      );
    }

    // 4. Call YouTube Data API v3 search.list endpoint
    const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
    searchUrl.searchParams.set('part', 'snippet');
    searchUrl.searchParams.set('type', 'video');
    searchUrl.searchParams.set('videoEmbeddable', 'true');
    searchUrl.searchParams.set('q', query);
    searchUrl.searchParams.set('maxResults', limit.toString());
    searchUrl.searchParams.set('key', apiKey);
    if (pageToken) {
      searchUrl.searchParams.set('pageToken', pageToken);
    }

    const searchResponse = await fetch(searchUrl.toString(), {
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!searchResponse.ok) {
      const errorData = await searchResponse.json().catch(() => ({}));
      const errorReason = errorData?.error?.errors?.[0]?.reason || errorData?.error?.message || '';

      if (searchResponse.status === 403 && (errorReason.includes('quota') || errorReason.includes('Quota'))) {
        console.warn('[search-youtube] YouTube API quota exceeded.');
        return jsonResponse(
          {
            success: false,
            error: 'YouTube API quota reached. Please try again later.',
          },
          429
        );
      }

      console.error(`[search-youtube] YouTube search failed with status ${searchResponse.status}:`, errorReason);
      return jsonResponse(
        {
          success: false,
          error: 'YouTube search request failed. Please check query or API configuration.',
        },
        searchResponse.status >= 400 && searchResponse.status < 500 ? 400 : 502
      );
    }

    const searchData = await searchResponse.json();
    const items = Array.isArray(searchData.items) ? searchData.items : [];

    // Extract video IDs for videos.list to retrieve accurate duration
    const videoIds: string[] = items
      .map((item: any) => item.id?.videoId)
      .filter((id: any): id is string => typeof id === 'string' && id.length > 0);

    const durationMap = new Map<string, { durationSeconds: number; durationFormatted: string }>();

    // 5. Call YouTube Data API v3 videos.list endpoint for durations
    if (videoIds.length > 0) {
      try {
        const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        videosUrl.searchParams.set('part', 'contentDetails');
        videosUrl.searchParams.set('id', videoIds.join(','));
        videosUrl.searchParams.set('key', apiKey);

        const videosResponse = await fetch(videosUrl.toString(), {
          headers: { 'Accept': 'application/json' },
        });

        if (videosResponse.ok) {
          const videosData = await videosResponse.json();
          if (Array.isArray(videosData.items)) {
            for (const v of videosData.items) {
              const rawIso = v.contentDetails?.duration || '';
              const seconds = parseIso8601Duration(rawIso);
              durationMap.set(v.id, {
                durationSeconds: seconds,
                durationFormatted: formatDuration(seconds),
              });
            }
          }
        }
      } catch (err) {
        console.warn('[search-youtube] Failed to fetch video contentDetails for durations:', err);
      }
    }

    // 6. Map and build clean, consistent response
    const results: YouTubeSearchResult[] = items.map((item: any) => {
      const vid = item.id?.videoId || '';
      const snippet = item.snippet || {};
      const durationInfo = durationMap.get(vid) || {
        durationSeconds: 0,
        durationFormatted: '0:00',
      };

      const thumbnail =
        snippet.thumbnails?.high?.url ||
        snippet.thumbnails?.medium?.url ||
        snippet.thumbnails?.default?.url ||
        `https://img.youtube.com/vi/${vid}/hqdefault.jpg`;

      return {
        videoId: vid,
        title: decodeHtmlEntities(snippet.title || 'Untitled Track'),
        channelName: decodeHtmlEntities(snippet.channelTitle || 'Unknown Artist'),
        thumbnailUrl: thumbnail,
        publishedAt: snippet.publishedAt || undefined,
        duration: durationInfo.durationSeconds,
        durationFormatted: durationInfo.durationFormatted,
      };
    });

    return jsonResponse({
      success: true,
      query,
      results,
      nextPageToken: searchData.nextPageToken || null,
      prevPageToken: searchData.prevPageToken || null,
      totalResults: searchData.pageInfo?.totalResults ?? results.length,
    });
  } catch (err: any) {
    console.error('[search-youtube] Unhandled server error:', err?.message || err);
    return jsonResponse(
      {
        success: false,
        error: 'An unexpected internal error occurred while processing YouTube search.',
      },
      500
    );
  }
});

