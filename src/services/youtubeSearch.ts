import { supabase, isSupabaseConfigured } from './supabase';
import type { Track, MoodType } from '../types';

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  publishedAt?: string;
  duration: number; // in seconds
  durationFormatted: string;
}

export interface YouTubeSearchResponse {
  success: boolean;
  query: string;
  results: YouTubeSearchResult[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  error?: string;
}

// In-memory cache for repeated queries
interface CacheEntry {
  timestamp: number;
  data: YouTubeSearchResponse;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const searchCache = new Map<string, CacheEntry>();

// In-flight request deduplication map
const pendingRequests = new Map<string, Promise<YouTubeSearchResponse>>();

/**
 * Searches YouTube videos via the secure Supabase Edge Function 'search-youtube'.
 * Includes in-memory caching and in-flight deduplication.
 */
export async function searchYouTube(
  query: string,
  pageToken?: string,
  limit = 15
): Promise<YouTubeSearchResponse> {
  const sanitizedQuery = query.trim();

  // Return empty immediately if query is blank
  if (!sanitizedQuery) {
    return {
      success: true,
      query: '',
      results: [],
      nextPageToken: null,
      prevPageToken: null,
      totalResults: 0,
    };
  }

  const cacheKey = `${sanitizedQuery.toLowerCase()}::${pageToken || ''}::${limit}`;

  // 1. Check in-memory cache
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  // 2. Check in-flight duplicate requests
  const existingRequest = pendingRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  // 3. Execute request via Supabase Edge Function
  const requestPromise = (async (): Promise<YouTubeSearchResponse> => {
    try {
      if (!isSupabaseConfigured) {
        return {
          success: false,
          query: sanitizedQuery,
          results: [],
          nextPageToken: null,
          prevPageToken: null,
          totalResults: 0,
          error: 'Supabase credentials are not configured in .env.local.',
        };
      }

      const { data, error } = await supabase.functions.invoke('search-youtube', {
        body: {
          query: sanitizedQuery,
          pageToken,
          limit,
        },
      });

      if (error) {
        let errorMessage = 'Failed to search YouTube.';
        try {
          if (typeof error === 'object' && error !== null && 'message' in error) {
            errorMessage = String(error.message);
          }
        } catch {
          // Fallback to default message
        }

        // Check if edge function returned a specific JSON error
        if (data && typeof data === 'object' && 'error' in data) {
          errorMessage = data.error;
        }

        return {
          success: false,
          query: sanitizedQuery,
          results: [],
          nextPageToken: null,
          prevPageToken: null,
          totalResults: 0,
          error: errorMessage,
        };
      }

      if (!data || !data.success) {
        return {
          success: false,
          query: sanitizedQuery,
          results: [],
          nextPageToken: null,
          prevPageToken: null,
          totalResults: 0,
          error: data?.error || 'No results returned from YouTube search service.',
        };
      }

      const response: YouTubeSearchResponse = {
        success: true,
        query: sanitizedQuery,
        results: Array.isArray(data.results) ? data.results : [],
        nextPageToken: data.nextPageToken || null,
        prevPageToken: data.prevPageToken || null,
        totalResults: typeof data.totalResults === 'number' ? data.totalResults : data.results?.length || 0,
      };

      // Store in cache
      searchCache.set(cacheKey, {
        timestamp: Date.now(),
        data: response,
      });

      return response;
    } catch (err: any) {
      return {
        success: false,
        query: sanitizedQuery,
        results: [],
        nextPageToken: null,
        prevPageToken: null,
        totalResults: 0,
        error: err?.message || 'Network error while contacting YouTube search service.',
      };
    } finally {
      pendingRequests.delete(cacheKey);
    }
  })();

  pendingRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

/**
 * Converts a YouTubeSearchResult into a VibeRoom Track model aligned with public.tracks.
 * Strictly enforces audio_url: null to satisfy chk_youtube_no_audio_url.
 */
export function convertYouTubeResultToTrack(
  result: YouTubeSearchResult,
  mood: MoodType = 'chill'
): Track {
  const durationSeconds = Math.max(5, Math.min(86400, result.duration || 180));
  return {
    id: `youtube:${result.videoId}`,
    provider: 'youtube',
    provider_item_id: result.videoId,
    title: result.title,
    artist: result.channelName,
    duration_seconds: durationSeconds,
    duration: durationSeconds,
    artwork_url: result.thumbnailUrl,
    cover_url: result.thumbnailUrl,
    audio_url: null,
    genre: 'YouTube',
    mood,
    videoId: result.videoId,
  };
}

/**
 * Clears the in-memory YouTube search cache.
 */
export function clearYouTubeSearchCache(): void {
  searchCache.clear();
}

