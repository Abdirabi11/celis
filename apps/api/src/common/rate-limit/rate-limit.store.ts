import { Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';

import { InjectRedis } from '../../infra/redis/redis.module.js';

import {
  isAllowed,
  remainingAfterHit,
  retryAfterMs,
  retryAfterSeconds,
  windowPosition,
} from './sliding-window.js';

import type { RateLimitCheck, RateLimitCheckResult, RateLimitOutcome } from './rate-limit.types.js';
import type { WindowPosition } from './sliding-window.js';

/** Storage for rate-limit counters. Injected as a class token so tests can swap it. */
export abstract class RateLimitStore {
  /**
   * Atomically checks every counter and, only if all pass, increments them all.
   * A request blocked by one rule therefore does not use up the others.
   */
  abstract hit(checks: readonly RateLimitCheck[], nowMs: number): Promise<RateLimitOutcome>;
}

/** Counts read (denied) or written (allowed) for one check: [cur, prev]. */
export type CounterPair = readonly [cur: number, prev: number];

/** Turns the raw counters into per-check results using the sliding-window math. */
export function buildOutcome(
  checks: readonly RateLimitCheck[],
  positions: readonly WindowPosition[],
  allowed: boolean,
  counters: readonly CounterPair[],
): RateLimitOutcome {
  const results = checks.map((check, i): RateLimitCheckResult => {
    const [cur, prev] = counters[i] ?? [0, 0];
    const position = positions[i] ?? windowPosition(0, check.windowMs);
    if (allowed) {
      return {
        limit: check.limit,
        remaining: remainingAfterHit(prev, cur, position.weight, check.limit),
        retryAfterSec: 0,
      };
    }
    if (isAllowed(prev, cur, position.weight, check.limit)) {
      // This check would have passed; another one blocked the request.
      return {
        limit: check.limit,
        remaining: Math.max(0, Math.floor(check.limit - (prev * position.weight + cur))),
        retryAfterSec: 0,
      };
    }
    const waitMs = retryAfterMs({
      prev,
      cur,
      elapsedMs: position.elapsedMs,
      windowMs: check.windowMs,
      limit: check.limit,
    });
    return { limit: check.limit, remaining: 0, retryAfterSec: retryAfterSeconds(waitMs) };
  });
  return { allowed, results };
}

/**
 * KEYS: per check i (1-based) → KEYS[2i-1] current window, KEYS[2i] previous window.
 * ARGV: per check → limit, weight, ttlMs (3 values each).
 * Returns { allowed (1/0), cur1, prev1, cur2, prev2, ... }; cur is post-increment when allowed.
 * The allow rule `prev * weight + cur + 1 <= limit` must match sliding-window.ts.
 */
const HIT_SCRIPT = `
local n = #KEYS / 2
local counts = {}
local allowed = 1
for i = 1, n do
  local cur = tonumber(redis.call('GET', KEYS[2 * i - 1]) or '0')
  local prev = tonumber(redis.call('GET', KEYS[2 * i]) or '0')
  local limit = tonumber(ARGV[3 * i - 2])
  local weight = tonumber(ARGV[3 * i - 1])
  counts[2 * i - 1] = cur
  counts[2 * i] = prev
  if prev * weight + cur + 1 > limit then
    allowed = 0
  end
end
if allowed == 1 then
  for i = 1, n do
    local value = redis.call('INCR', KEYS[2 * i - 1])
    if value == 1 then
      redis.call('PEXPIRE', KEYS[2 * i - 1], tonumber(ARGV[3 * i]))
    end
    counts[2 * i - 1] = value
  end
end
local result = { allowed }
for i = 1, #counts do
  result[i + 1] = counts[i]
end
return result
`;

/** Redis implementation: one Lua script call per request, whatever the number of rules. */
@Injectable()
export class RedisRateLimitStore extends RateLimitStore {
  constructor(@InjectRedis() private readonly redis: Redis) {
    super();
  }

  async hit(checks: readonly RateLimitCheck[], nowMs: number): Promise<RateLimitOutcome> {
    if (checks.length === 0) return { allowed: true, results: [] };
    const positions = checks.map((check) => windowPosition(nowMs, check.windowMs));
    const keys = checks.flatMap((check, i) => {
      const index = positions[i]?.index ?? 0;
      return [`${check.key}:${String(index)}`, `${check.key}:${String(index - 1)}`];
    });
    const args = checks.flatMap((check, i) => [
      String(check.limit),
      String(positions[i]?.weight ?? 1),
      // The current window's counter is read as "previous" during the next window.
      String(check.windowMs * 2),
    ]);
    const raw = (await this.redis.eval(HIT_SCRIPT, keys.length, ...keys, ...args)) as number[];
    const counters = checks.map((_, i): CounterPair => [raw[2 * i + 1] ?? 0, raw[2 * i + 2] ?? 0]);
    return buildOutcome(checks, positions, raw[0] === 1, counters);
  }
}
