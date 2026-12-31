export const DEFAULT_VERIFICATION_COOLDOWN_SECONDS = 60;

const STORAGE_PREFIX = 'viberoom_auth_cooldown_';
const memoryCooldowns = new Map<string, number>();

export type CooldownKind = 'signup_verify' | 'password_reset';

export function buildCooldownKey(kind: CooldownKind, email: string): string {
  return `${STORAGE_PREFIX}${kind}_${email.trim().toLowerCase()}`;
}

function readDeadline(key: string): number {
  const memDeadline = memoryCooldowns.get(key) ?? 0;

  if (typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(key);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > memDeadline) {
          return parsed;
        }
      }
    } catch {
      // Ignore restricted storage contexts (e.g. private browsing)
    }
  }

  return memDeadline;
}

function writeDeadline(key: string, deadlineMs: number): void {
  if (deadlineMs <= 0) {
    memoryCooldowns.delete(key);
  } else {
    memoryCooldowns.set(key, deadlineMs);
  }

  if (typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
    try {
      if (deadlineMs <= 0) {
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, String(deadlineMs));
      }
    } catch {
      // Ignore restricted storage contexts
    }
  }
}

export function getCooldownRemainingSeconds(
  key: string,
  nowMs = Date.now()
): number {
  const deadline = readDeadline(key);
  if (!deadline || deadline <= nowMs) {
    if (deadline) writeDeadline(key, 0);
    return 0;
  }
  return Math.ceil((deadline - nowMs) / 1000);
}

export function startCooldown(
  key: string,
  seconds = DEFAULT_VERIFICATION_COOLDOWN_SECONDS,
  nowMs = Date.now()
): number {
  const safeSeconds = Math.max(1, Math.round(seconds));
  const deadline = nowMs + safeSeconds * 1000;
  writeDeadline(key, deadline);
  return safeSeconds;
}

export function clearCooldown(key: string): void {
  writeDeadline(key, 0);
}
