export interface MappedAuthError {
  message: string;
  emailNotConfirmed: boolean;
  isExpiredSession: boolean;
  isNetworkError: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;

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
 * Translates Supabase AuthError, network failures, and session errors into clear UI messages.
 */
export function mapSupabaseAuthError(error: unknown): MappedAuthError {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { code?: string; message?: string; status?: number; name?: string })
      : null;

  const rawMessage = errObj?.message || (typeof error === 'string' ? error : '');
  const msg = rawMessage.toLowerCase();
  const code = (errObj?.code || '').toLowerCase();
  const name = (errObj?.name || '').toLowerCase();

  // 1. Network / connectivity errors
  if (
    name.includes('authretryablefetcherror') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch') ||
    errObj?.status === 0
  ) {
    return {
      message: 'Network error: Unable to connect to VibeRoom authentication servers. Check your connection and try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: true,
    };
  }

  // 2. Expired or invalid session / refresh token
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

  // 3. Email verification required
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return {
      message: 'Email verification required. Please check your inbox and confirm your email address before signing in.',
      emailNotConfirmed: true,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 4. Existing account
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    msg.includes('already registered') ||
    msg.includes('already exists') ||
    msg.includes('user already registered')
  ) {
    return {
      message: 'An account with this email already exists. Try signing in instead.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 5. Incorrect password / invalid login credentials
  if (
    code === 'invalid_credentials' ||
    msg.includes('invalid login credentials') ||
    msg.includes('invalid credentials')
  ) {
    return {
      message: 'Incorrect email or password. Please verify your credentials and try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 6. Weak password
  if (
    code === 'weak_password' ||
    msg.includes('password should be at least') ||
    msg.includes('weak password') ||
    msg.includes('password is known to be weak')
  ) {
    return {
      message: 'Password is too weak. Choose a stronger password with at least 6 characters (mix letters and numbers).',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  // 7. Invalid email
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

  // 8. Rate limiting
  if (
    code.includes('rate_limit') ||
    errObj?.status === 429 ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('for security purposes, you can only request this after')
  ) {
    return {
      message: 'Too many authentication attempts. Please wait a moment and try again.',
      emailNotConfirmed: false,
      isExpiredSession: false,
      isNetworkError: false,
    };
  }

  return {
    message: rawMessage || 'Authentication failed. Please try again.',
    emailNotConfirmed: false,
    isExpiredSession: false,
    isNetworkError: false,
  };
}

