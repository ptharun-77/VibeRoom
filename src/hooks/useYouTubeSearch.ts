import { useState, useEffect, useRef, useCallback } from 'react';
import { searchYouTube, type YouTubeSearchResult } from '../services/youtubeSearch';

interface UseYouTubeSearchOptions {
  debounceMs?: number;
  initialQuery?: string;
  limit?: number;
}

export function useYouTubeSearch(options: UseYouTubeSearchOptions = {}) {
  const { debounceMs = 450, initialQuery = '', limit = 15 } = options;

  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const lastSearchedQueryRef = useRef<string>('');
  const activeRequestIdRef = useRef<number>(0);

  // Debounced search effect
  useEffect(() => {
    const trimmed = query.trim();

    const timer = setTimeout(() => {
      if (!trimmed) {
        setResults([]);
        setNextPageToken(null);
        setError(null);
        setIsLoading(false);
        setHasSearched(false);
        lastSearchedQueryRef.current = '';
        return;
      }

      const currentRequestId = ++activeRequestIdRef.current;
      setIsLoading(true);
      setError(null);
      setHasSearched(true);
      lastSearchedQueryRef.current = trimmed;

      searchYouTube(trimmed, undefined, limit)
        .then((res) => {
          if (activeRequestIdRef.current !== currentRequestId) return;

          if (res.success) {
            setResults(res.results);
            setNextPageToken(res.nextPageToken);
            setError(null);
          } else {
            setResults([]);
            setNextPageToken(null);
            setError(res.error || 'Failed to search YouTube videos.');
          }
        })
        .catch((err) => {
          if (activeRequestIdRef.current !== currentRequestId) return;
          setResults([]);
          setNextPageToken(null);
          setError(err?.message || 'Network error while searching YouTube.');
        })
        .finally(() => {
          if (activeRequestIdRef.current === currentRequestId) {
            setIsLoading(false);
          }
        });
    }, trimmed ? debounceMs : 0);

    return () => clearTimeout(timer);
  }, [query, debounceMs, limit]);

  // Load next page for pagination
  const loadMore = useCallback(async () => {
    const activeQuery = lastSearchedQueryRef.current;
    if (!activeQuery || !nextPageToken || isLoadingMore) return;

    setIsLoadingMore(true);
    try {
      const res = await searchYouTube(activeQuery, nextPageToken, limit);
      if (res.success) {
        setResults((prev) => [...prev, ...res.results]);
        setNextPageToken(res.nextPageToken);
      } else {
        setError(res.error || 'Failed to load more results.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error fetching next page.');
    } finally {
      setIsLoadingMore(false);
    }
  }, [nextPageToken, isLoadingMore, limit]);

  const reset = useCallback(() => {
    setQuery('');
    setResults([]);
    setNextPageToken(null);
    setError(null);
    setIsLoading(false);
    setHasSearched(false);
    lastSearchedQueryRef.current = '';
  }, []);

  return {
    query,
    setQuery,
    results,
    nextPageToken,
    isLoading,
    isLoadingMore,
    error,
    hasSearched,
    loadMore,
    reset,
  };
}
