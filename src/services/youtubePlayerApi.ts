/**
 * Official YouTube IFrame Player API loader and typed bindings.
 * Loads https://www.youtube.com/iframe_api at most once without exposing any API keys.
 */

export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
  destroy: () => void;
}

export interface YTPlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId: string;
  playerVars?: Record<string, string | number | undefined>;
  events?: {
    onReady?: (event: { target: YTPlayerInstance }) => void;
    onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
    onError?: (event: { target: YTPlayerInstance; data: number }) => void;
  };
}

export interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: YTPlayerOptions
  ) => YTPlayerInstance;
  PlayerState?: typeof YT_PLAYER_STATE;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YOUTUBE_IFRAME_API_URL = 'https://www.youtube.com/iframe_api';
const API_LOAD_TIMEOUT_MS = 12000;

let apiLoadPromise: Promise<YTNamespace> | null = null;

/**
 * Loads the official YouTube IFrame Player API script cleanly and resolves window.YT.
 */
export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('YouTube Player API requires a browser environment.')
    );
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      apiLoadPromise = null;
      reject(
        new Error(
          'Timed out loading the official YouTube IFrame Player. Check your network connection or content blocker.'
        )
      );
    }, API_LOAD_TIMEOUT_MS);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
    };

    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousCallback === 'function') {
        try {
          previousCallback();
        } catch {
          // Ignore errors from unrelated listeners
        }
      }
      if (settled) return;
      if (window.YT && typeof window.YT.Player === 'function') {
        settled = true;
        cleanup();
        resolve(window.YT);
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_URL}"]`
    );

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = YOUTUBE_IFRAME_API_URL;
      script.async = true;
      script.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        apiLoadPromise = null;
        reject(
          new Error(
            'Unable to load YouTube IFrame Player API script. Verify internet access or disable strict script blocking.'
          )
        );
      };
      document.head.appendChild(script);
    } else if (window.YT && typeof window.YT.Player === 'function') {
      settled = true;
      cleanup();
      resolve(window.YT);
    }
  });

  return apiLoadPromise;
}

/**
 * Builds official YouTube IFrame Player API playerVars based on room role.
 * Host & DJ receive standard interactive player controls (`controls: 1`, `disablekb: 0`).
 * Listeners have native scrub controls and keyboard seek shortcuts disabled (`controls: 0`, `disablekb: 1`).
 */
export function getYouTubePlayerVarsForRole(params: {
  canControl: boolean;
  autoplay: boolean;
  origin?: string;
}): Record<string, string | number | undefined> {
  return {
    autoplay: params.autoplay ? 1 : 0,
    controls: params.canControl ? 1 : 0,
    disablekb: params.canControl ? 0 : 1,
    enablejsapi: 1,
    playsinline: 1,
    rel: 0,
    origin: params.origin,
  };
}

/**
 * Maps official YouTube IFrame Player error codes to clear, user-friendly descriptions.
 */
export function getYouTubePlayerErrorMessage(errorCode: number): string {
  switch (errorCode) {
    case 2:
      return 'Invalid YouTube video identifier. This track cannot be played.';
    case 5:
      return 'YouTube HTML5 player encountered an unexpected playback error.';
    case 100:
      return 'This YouTube video was removed or marked private.';
    case 101:
    case 150:
      return 'This YouTube video owner has restricted embedded playback on third-party sites.';
    default:
      return `YouTube playback error (code ${errorCode}).`;
  }
}
