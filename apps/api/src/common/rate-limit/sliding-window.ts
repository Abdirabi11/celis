/**
 * Sliding-window counter (the "weighted two fixed windows" algorithm).
 *
 * Time is cut into fixed windows of `windowMs`. For a request at `now` we keep
 * the count of the current window (`cur`) and of the previous one (`prev`), and
 * estimate the number of hits in the last `windowMs` as
 *
 *     estimate = prev × weight + cur,   weight = (windowMs − elapsed) / windowMs
 *
 * i.e. the share of the previous window that still overlaps the sliding window.
 * A hit is allowed when `estimate + 1 ≤ limit`. Two integers per key, O(1) memory,
 * no burst at window edges. The Redis Lua script applies exactly this rule with
 * the weight computed here, so these pure functions are the single source of truth.
 */

export interface WindowPosition {
  /** Index of the current fixed window: floor(now / windowMs). */
  index: number;
  /** Milliseconds since the current window started. */
  elapsedMs: number;
  /** Share of the previous window still inside the sliding window, in (0, 1]. */
  weight: number;
}

export function windowPosition(nowMs: number, windowMs: number): WindowPosition {
  const index = Math.floor(nowMs / windowMs);
  const elapsedMs = nowMs - index * windowMs;
  return { index, elapsedMs, weight: (windowMs - elapsedMs) / windowMs };
}

export function estimateHits(prev: number, cur: number, weight: number): number {
  return prev * weight + cur;
}

/** Same expression, same evaluation order as the Lua script. */
export function isAllowed(prev: number, cur: number, weight: number, limit: number): boolean {
  return prev * weight + cur + 1 <= limit;
}

/** Hits left after an allowed hit (`cur` already includes it). */
export function remainingAfterHit(
  prev: number,
  cur: number,
  weight: number,
  limit: number,
): number {
  return Math.max(0, Math.floor(limit - estimateHits(prev, cur, weight)));
}

export interface DeniedState {
  prev: number;
  cur: number;
  elapsedMs: number;
  windowMs: number;
  limit: number;
}

/**
 * Milliseconds until one more hit would be allowed, for a denied request
 * (`prev`/`cur` are the counts that caused the denial).
 */
export function retryAfterMs({ prev, cur, elapsedMs, windowMs, limit }: DeniedState): number {
  const allowance = limit - 1; // estimate that must not be exceeded before the hit
  if (cur > allowance) {
    // The current window alone is full: wait for it to end, then for its count
    // (now the previous window) to decay: cur × (1 − t/w) ≤ allowance.
    const untilNextWindow = windowMs - elapsedMs;
    const decay = cur > 0 ? windowMs * (1 - allowance / cur) : 0;
    return untilNextWindow + Math.max(0, decay);
  }
  if (prev <= 0) return 0;
  // Wait for the previous window's share to decay:
  // prev × (w − elapsed − t) / w ≤ allowance − cur.
  const wait = windowMs - elapsedMs - (windowMs * (allowance - cur)) / prev;
  return Math.max(0, wait);
}

/** Retry-After header value: whole seconds, at least 1. */
export function retryAfterSeconds(ms: number): number {
  return Math.max(1, Math.ceil(ms / 1000));
}
