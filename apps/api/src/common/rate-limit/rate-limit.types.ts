import type { TrustTier } from '@celis/contracts';

/** What a counter is keyed on. `user` falls back to device, then IP, for anonymous requests. */
export type RateLimitKey = 'user' | 'ip' | 'device';

export type TierLimits = Readonly<Record<TrustTier, number>>;

export interface RateLimitRule {
  key: RateLimitKey;
  /** Hits allowed per window: one number, or one per trust tier (§4.4). */
  limit: number | TierLimits;
  windowSec: number;
  /** Counter namespace, e.g. `otp-request`. Lower-case letters, digits and dashes. */
  bucket: string;
  /**
   * When Redis is unreachable: false (default) lets the request through and logs
   * an error; true rejects it with 503 (use for costly actions such as sending SMS).
   */
  failClosed?: boolean;
}

/** One counter to check and increment. */
export interface RateLimitCheck {
  /** Full counter key without the window suffix, e.g. `rl:otp-request:device:<uuid>:60`. */
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitCheckResult {
  limit: number;
  /** Hits left in the sliding window (0 when denied). */
  remaining: number;
  /** Seconds until a hit would be allowed; 0 when this check passed. */
  retryAfterSec: number;
}

export interface RateLimitOutcome {
  /** True only when every check passed; then (and only then) all counters were incremented. */
  allowed: boolean;
  results: RateLimitCheckResult[];
}
