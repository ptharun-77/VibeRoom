export interface MappedAuthError {
  message: string;
  emailNotConfirmed: boolean;
  isExpiredSession: boolean;
  isExpiredLink?: boolean;
  isNetworkError: boolean;
  isRateLimit?: boolean;
  isCancelled?: boolean;
  retryAfterSeconds?: number;
}

export interface ParsedAuthCallbackParams {
  code: string | null;
  type: string | null;
  next: string;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  hasAuthPayload: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;
const AUTH_INTERNAL_ROUTES = new Set([
  '/login',
  '/register',
  '/auth/callback',
  '/reset-password',
]);

export function validateEmailFormat(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Please enter your email address.';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address (for example, name@example.com).';
  }
  return null;
}

export function validatePasswordStrength(password: string): string | null {
  if (!password) {
    return 'Please enter a password.';
  }
  if (password.length < 6) {
    return 'Password is too weak. Use at least 6 characters.';
  }
  return null;
}

export function validateUsernameFormat(username: string): string | null {
  const trimmed = username.trim();
  if (!trimmed) {
    return 'Please choose a username.';
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return 'Username must be 3 to 30 characters using only letters, numbers, and underscores.';
  }
  return null;
}

/**
 * Ensures post-auth redirects stay strictly within the VibeRoom origin and avoid auth loops.
 */
export function sanitizeRedirectPath(candidate: unknown, fallback = '/'): string {
  if (typeof candidate !== 'string') return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  if (trimmed.includes('://') || /[\r\n\0]/.test(trimmed)) {
    return fallback;
  }

  const pathOnly = trimmed.split(/[?#]/)[0] || '/';
  if (AUTH_INTERNAL_ROUTES.has(pathOnly)) {
    return fallback;
  }

  return trimmed;
}

export function buildAuthRedirectUrl(
  origin: string,
  callbackPath: string,
  nextPath?: string
): string {
  const safeOrigin = origin.replace(/\/+$/, '');
  const cleanCallback = callbackPath.startsWith('/') ? callbackPath : `/${callbackPath}`;
  const safeNext = sanitizeRedirectPath(nextPath, '/');
  if (safeNext && safeNext !== '/') {
    const separator = cleanCallback.includes('?') ? '&' : '?';
    return `${safeOrigin}${cleanCallback}${separator}next=${encodeURIComponent(safeNext)}`;
  }
  return `${safeOrigin}${cleanCallback}`;
}

export function parseAuthCallbackParams(
  search: string,
  hash: string
): ParsedAuthCallbackParams {
  const queryParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(rawHash);

  const code = queryParams.get('code') || hashParams.get('code');
  const type = queryParams.get('type') || hashParams.get('type');
  const error = queryParams.get('error') || hashParams.get('error');
  const errorCode = queryParams.get('error_code') || hashParams.get('error_code');
  const errorDescription =
    queryParams.get('error_description') || hashParams.get('error_description');
  const next = sanitizeRedirectPath(queryParams.get('next'), '/');

  const hasTokenHash =
    Boolean(queryParams.get('token_hash')) ||
    Boolean(hashParams.get('access_token')) ||
    Boolean(hashParams.get('refresh_token'));

  return {
    code,
    type,
    next,
    error,
    errorCode,
    errorDescription,
    hasAuthPayload: Boolean(code || hasTokenHash || error || errorCode || errorDescription),
  };
}

/**
 * Translates Supabase AuthError, OAuth callbacks, network failures, and session errors into clear UI messages.
 */
export function mapSupabaseAuthError(error: unknown): MappedAuthError {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as {
          code?: string;
          error_code?: string;
          message?: string;
          error_description?: string;
          status?: number;
          name?: string;
        })
      : null;

  const rawMessage =
    errObj?.message ||
    errObj?.error_description ||
    (typeof error === 'string' ? error : '');
  const msg = rawMessage.toLowerCase();
  const code = (errObj?.code || errObj?.error_code || '').toLowerCase();
  const name = (errObj?.name || '').toLowerCase();

  // 1. Network / connectivity errors
  if (
    name.includes('authretryablefetcherror') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    errObj?.status === 0
  ) {
    return {
      message: 'Connection problem. Please check your internet and try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: true,
    };
  }

  // 2. OAuth user cancellation
  if (
    code === 'access_denied' ||
    msg.includes('access_denied') ||
    msg.includes('user denied') ||
    msg.includes('cancelled') ||
    msg.includes('canceled')
  ) {
    return {
      message: 'Google sign-in was cancelled. You can try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
      isCancelled: true,
    };
  }

  // 3. Expired or invalid verification / recovery / PKCE callback link
  if (
    code === 'otp_expired' ||
    code === 'flow_state_expired' ||
    code === 'flow_state_not_found' ||
    code === 'bad_code_verifier' ||
    msg.includes('email link is invalid or has expired') ||
    msg.includes('token has expired or is invalid') ||
    msg.includes('otp expired') ||
    msg.includes('code verifier') ||
    msg.includes('both auth code and code verifier should be non-empty')
  ) {
    return {
      message: 'This verification link has expired or was already used. Request a new one.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isExpiredLink: true,
      isNetworkError: false,
    };
  }

  // 4. Expired or invalid active session / refresh token
  if (
    code.includes('refresh_token_not_found') ||
    code.includes('session_not_found') ||
    code.includes('session_expired') ||
    msg.includes('invalid refresh token') ||
    msg.includes('refresh token not found') ||
    msg.includes('jwt expired') ||
    msg.includes('session from session_id claim in jwt does not exist')
  ) {
    return {
      message: 'Your session has expired. Please sign in again to continue.',
      emailNotConfirmed: false,
      isExpiredSession: true,
      isNetworkError: false,
    };
  }

  // 5. Email verification required
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return {
      message: 'Please verify your email before continuing.',
      emailNotConfirmed: true,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 6. OAuth / provider / identity linking errors
  if (
    code === 'provider_disabled' ||
    code === 'unsupported_provider' ||
    msg.includes('provider is not enabled') ||
    msg.includes('unsupported provider')
  ) {
    return {
      message:
        'Google sign-in is not enabled on the authentication server yet. Please sign in with email or contact the admin.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  if (
    code === 'identity_already_exists' ||
    msg.includes('identity is already linked') ||
    msg.includes('already linked to another user')
  ) {
    return {
      message: 'This Google account is already linked to another VibeRoom account.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  if (
    code === 'manual_linking_disabled' ||
    msg.includes('manual linking is disabled')
  ) {
    return {
      message: 'Account linking is currently disabled in Supabase Authentication settings.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  if (
    code === 'single_identity_not_deletable' ||
    code === 'email_conflict_identity_not_deletable' ||
    msg.includes('at least one identity')
  ) {
    return {
      message: 'You must keep at least one active sign-in method on your account.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  if (
    code === 'oauth_provider_not_supported' ||
    code === 'bad_oauth_callback' ||
    code === 'bad_oauth_state' ||
    msg.includes('bad_oauth_callback') ||
    msg.includes('invalid state') ||
    msg.includes('unable to exchange external code')
  ) {
    return {
      message: 'Google sign-in could not be completed due to an invalid callback. Please try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 7. Existing account collision
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    msg.includes('already registered') ||
    msg.includes('already exists') ||
    msg.includes('user already registered') ||
    msg.includes('different authentication method')
  ) {
    return {
      message:
        'An account with this email already exists. Try signing in using your original method, then link Google in your Profile.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 8. Incorrect password / invalid login credentials
  if (
    code === 'invalid_credentials' ||
    msg.includes('invalid login credentials') ||
    msg.includes('invalid credentials')
  ) {
    return {
      message: 'Email or password is incorrect. Please try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 9. Weak / same password
  if (
    code === 'weak_password' ||
    msg.includes('password should be at least') ||
    msg.includes('weak password') ||
    msg.includes('password is known to be weak')
  ) {
    return {
      message: 'Password is too weak. Choose at least 6 characters with letters and numbers.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  if (code === 'same_password' || msg.includes('different from the old password')) {
    return {
      message: 'Your new password must be different from your current password.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 10. Invalid email
  if (
    code === 'invalid_email' ||
    code === 'validation_failed' ||
    msg.includes('unable to validate email address') ||
    (msg.includes('email') && msg.includes('invalid'))
  ) {
    return {
      message: 'Please enter a valid email address.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 11. Email / auth rate limiting
  if (
    code.includes('rate_limit') ||
    errObj?.status === 429 ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('too many attempts') ||
    msg.includes('for security purposes, you can only request this after')
  ) {
    const secondsMatch = rawMessage.match(/after\s+(\d+)\s*seconds?/i);
    const retryAfterSeconds = secondsMatch ? Number(secondsMatch[1]) : 60;
    return {
      message: secondsMatch
        ? `Too many verification requests. Please wait ${retryAfterSeconds} seconds before requesting another email.`
        : 'Too many verification requests. Please wait a few minutes before requesting another email.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
      isRateLimit: true,
      retryAfterSeconds,
    };
  }

  return {
    message:
      rawMessage && rawMessage.length <= 180 && !/postgres|sql|stack|token/i.test(rawMessage)
        ? rawMessage
        : 'Authentication could not be completed. Please try again.',
    emailNotConfirmed: false,
    isExpiredSession: false,
    isNetworkError: false,
  };
}
