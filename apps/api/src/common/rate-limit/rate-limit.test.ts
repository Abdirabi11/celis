import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { AppError } from '../errors/app-error.js';

import { RATE_LIMIT_POLICIES } from './policies.js';
import {
  NO_RATE_LIMIT_METADATA,
  RateLimit,
  RATE_LIMIT_METADATA,
  validateRule,
} from './rate-limit.decorator.js';
import {
  buildChecks,
  rateLimitHeaders,
  RateLimitGuard,
  resolveIdentity,
  resolveLimit,
} from './rate-limit.guard.js';
import { buildOutcome, RateLimitStore } from './rate-limit.store.js';
import {
  estimateHits,
  isAllowed,
  remainingAfterHit,
  retryAfterMs,
  retryAfterSeconds,
  windowPosition,
} from './sliding-window.js';

import type { CounterPair } from './rate-limit.store.js';
import type { RateLimitCheck, RateLimitOutcome, RateLimitRule } from './rate-limit.types.js';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** In-memory twin of the Redis Lua script: same rule, same atomic all-or-nothing increment. */
class MemoryRateLimitStore extends RateLimitStore {
  readonly counters = new Map<string, number>();

  hit(checks: readonly RateLimitCheck[], nowMs: number): Promise<RateLimitOutcome> {
    const positions = checks.map((check) => windowPosition(nowMs, check.windowMs));
    const keys = checks.map((check, i) => {
      const index = positions[i]?.index ?? 0;
      return [`${check.key}:${String(index)}`, `${check.key}:${String(index - 1)}`] as const;
    });
    const read = (key: string) => this.counters.get(key) ?? 0;
    const allowed = checks.every((check, i) => {
      const [curKey, prevKey] = keys[i] ?? ['', ''];
      return isAllowed(read(prevKey), read(curKey), positions[i]?.weight ?? 1, check.limit);
    });
    const counters = keys.map(([curKey, prevKey]): CounterPair => {
      if (allowed) this.counters.set(curKey, read(curKey) + 1);
      return [read(curKey), read(prevKey)];
    });
    return Promise.resolve(buildOutcome(checks, positions, allowed, counters));
  }
}

const MINUTE_MS = 60_000;

describe('sliding window math', () => {
  it('locates the current window and the weight of the previous one', () => {
    expect(windowPosition(0, MINUTE_MS)).toEqual({ index: 0, elapsedMs: 0, weight: 1 });
    expect(windowPosition(90_000, MINUTE_MS)).toEqual({ index: 1, elapsedMs: 30_000, weight: 0.5 });
    expect(windowPosition(179_999, MINUTE_MS).index).toBe(2);
  });

  it('weights the previous window by its remaining overlap', () => {
    expect(estimateHits(10, 2, 0.25)).toBe(4.5);
    expect(isAllowed(10, 0, 0.5, 6)).toBe(true); // 5 + 0 + 1 ≤ 6
    expect(isAllowed(10, 1, 0.5, 6)).toBe(false); // 5 + 1 + 1 > 6
    expect(remainingAfterHit(10, 1, 0.5, 10)).toBe(4); // floor(10 − 6)
  });

  it('computes Retry-After when the previous window is what blocks (worked example)', () => {
    // limit 10/min, 30 s into the window, prev 10, cur 5 → estimate 10, denied.
    // Allowed once 10 × (60 − 30 − t)/60 + 5 + 1 ≤ 10 → t = 6 s.
    expect(
      retryAfterMs({ prev: 10, cur: 5, elapsedMs: 30_000, windowMs: MINUTE_MS, limit: 10 }),
    ).toBe(6_000);
  });

  it('computes Retry-After when the current window alone is full (worked example)', () => {
    // limit 3/min, 10 s in, cur 3 → wait 50 s for the next window, then 3 × (1 − t/60) ≤ 2 → t = 20 s.
    expect(
      retryAfterMs({ prev: 0, cur: 3, elapsedMs: 10_000, windowMs: MINUTE_MS, limit: 3 }),
    ).toBeCloseTo(70_000, 6);
  });

  it('rounds Retry-After up to whole seconds, minimum 1', () => {
    expect(retryAfterSeconds(0)).toBe(1);
    expect(retryAfterSeconds(1)).toBe(1);
    expect(retryAfterSeconds(1_001)).toBe(2);
    expect(retryAfterSeconds(6_000)).toBe(6);
  });

  it('predicts Retry-After exactly: allowed right after it, still denied just before', async () => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (let run = 0; run < 300; run++) {
      const store = new MemoryRateLimitStore();
      const limit = 1 + Math.floor(random() * 20);
      const windowMs = (1 + Math.floor(random() * 120)) * 1000;
      const check: RateLimitCheck = { key: `k${String(run)}`, limit, windowMs };
      let now = Math.floor(random() * 10 * windowMs);
      // Hit until denied, with random gaps so both windows hold counts.
      let outcome = await store.hit([check], now);
      for (let guard = 0; outcome.allowed && guard < 10_000; guard++) {
        now += Math.floor(random() * (windowMs / limit));
        outcome = await store.hit([check], now);
      }
      expect(outcome.allowed).toBe(false);
      const position = windowPosition(now, windowMs);
      const curKey = `${check.key}:${String(position.index)}`;
      const prevKey = `${check.key}:${String(position.index - 1)}`;
      const waitMs = retryAfterMs({
        prev: store.counters.get(prevKey) ?? 0,
        cur: store.counters.get(curKey) ?? 0,
        elapsedMs: position.elapsedMs,
        windowMs,
        limit,
      });
      const probe = new MemoryRateLimitStore();
      for (const [key, value] of store.counters) probe.counters.set(key, value);
      const probeAt = async (t: number) => (await probe.hit([check], t)).allowed;
      if (waitMs >= 2) expect(await probeAt(now + Math.floor(waitMs) - 1)).toBe(false);
      expect(await probeAt(now + Math.ceil(waitMs) + 1)).toBe(true);
    }
  });
});

describe('MemoryRateLimitStore (mirror of the Lua script)', () => {
  it('allows `limit` hits, then denies with Retry-After', async () => {
    const store = new MemoryRateLimitStore();
    const check = { key: 'rl:test:ip:1:60', limit: 3, windowMs: MINUTE_MS };
    const remaining: number[] = [];
    for (let i = 0; i < 3; i++) {
      const outcome = await store.hit([check], 1_000 + i);
      expect(outcome.allowed).toBe(true);
      remaining.push(outcome.results[0]?.remaining ?? -1);
    }
    expect(remaining).toEqual([2, 1, 0]);
    const denied = await store.hit([check], 1_003);
    expect(denied).toEqual({
      allowed: false,
      results: [{ limit: 3, remaining: 0, retryAfterSec: 79 }],
    });
  });

  it('is all-or-nothing across rules: a denial consumes no other counter', async () => {
    const store = new MemoryRateLimitStore();
    const perMinute = { key: 'a', limit: 1, windowMs: MINUTE_MS };
    const perHour = { key: 'b', limit: 5, windowMs: 60 * MINUTE_MS };
    expect((await store.hit([perMinute, perHour], 0)).allowed).toBe(true);
    const outcome = await store.hit([perMinute, perHour], 1_000);
    expect(outcome.allowed).toBe(false);
    expect(outcome.results.map((r) => r.retryAfterSec > 0)).toEqual([true, false]);
    expect(store.counters.get('b:0')).toBe(1);
  });
});

describe('limits per tier (§4.4)', () => {
  it('scales limits per tier', () => {
    const rule: RateLimitRule = { ...RATE_LIMIT_POLICIES.publishListing, key: 'user' };
    expect(resolveLimit(rule, 'new')).toBe(3);
    expect(resolveLimit(rule, 'established')).toBe(10);
    expect(resolveLimit(rule, 'pro')).toBe(50);
    expect(resolveLimit({ ...rule, limit: 7 }, 'pro')).toBe(7);
  });

  it('keeps every §4.4 policy valid', () => {
    for (const policy of Object.values(RATE_LIMIT_POLICIES)) {
      expect(() => validateRule({ ...policy, key: 'user' })).not.toThrow();
    }
  });
});

describe('@RateLimit', () => {
  it('stores validated rules as metadata', () => {
    class Controller {
      @RateLimit({ key: 'ip', bucket: 'otp-request', limit: 1, windowSec: 60 })
      handler(): void {}
    }
    // eslint-disable-next-line @typescript-eslint/unbound-method -- reads metadata off the function, never calls it
    expect(Reflect.getMetadata(RATE_LIMIT_METADATA, Controller.prototype.handler)).toEqual([
      { key: 'ip', bucket: 'otp-request', limit: 1, windowSec: 60 },
    ]);
  });

  it.each([
    [{ key: 'ip', bucket: 'Bad Bucket', limit: 1, windowSec: 60 }, /kebab-case/],
    [{ key: 'ip', bucket: 'b', limit: 0, windowSec: 60 }, /limit of "b"/],
    [{ key: 'ip', bucket: 'b', limit: 1, windowSec: 1.5 }, /windowSec/],
    [
      { key: 'ip', bucket: 'b', limit: { new: 1, established: 0, pro: 1 }, windowSec: 60 },
      /limit.established/,
    ],
  ] as const)('rejects invalid rule %#', (rule, message) => {
    expect(() => validateRule(rule)).toThrow(message);
  });
});

describe('identity and keys', () => {
  const anonymous = { ip: '203.0.113.7', deviceId: undefined, user: undefined };
  const withDevice = { ...anonymous, deviceId: 'd-1' };
  const signedIn = {
    ...withDevice,
    user: {
      id: 'u-1',
      role: 'user' as const,
      status: 'active' as const,
      trustTier: 'established' as const,
      sessionFamilyId: 'f-1',
    },
  };
  const rule = (key: RateLimitRule['key']): RateLimitRule => ({
    key,
    bucket: 'b',
    limit: 1,
    windowSec: 60,
  });

  it('falls back user → device → ip', () => {
    expect(resolveIdentity(rule('user'), signedIn)).toBe('user:u-1');
    expect(resolveIdentity(rule('user'), withDevice)).toBe('device:d-1');
    expect(resolveIdentity(rule('user'), anonymous)).toBe('ip:203.0.113.7');
    expect(resolveIdentity(rule('device'), signedIn)).toBe('device:d-1');
    expect(resolveIdentity(rule('ip'), signedIn)).toBe('ip:203.0.113.7');
  });

  it('builds keys per bucket, identity and window, with the tier limit', () => {
    const policy: RateLimitRule = { ...RATE_LIMIT_POLICIES.contactReveal, key: 'user' };
    expect(buildChecks([policy], signedIn)).toEqual([
      { key: 'rl:contact-reveal:user:u-1:86400', limit: 60, windowMs: 86_400_000 },
    ]);
    // Anonymous requests get the strictest ("new") tier.
    expect(buildChecks([policy], anonymous)[0]?.limit).toBe(15);
  });

  it('reports headers for the tightest rule and the longest wait', () => {
    expect(
      rateLimitHeaders({
        allowed: false,
        results: [
          { limit: 5, remaining: 2, retryAfterSec: 0 },
          { limit: 1, remaining: 0, retryAfterSec: 42 },
        ],
      }),
    ).toEqual({ 'RateLimit-Limit': '1', 'RateLimit-Remaining': '0', 'Retry-After': '42' });
    expect(
      rateLimitHeaders({ allowed: true, results: [{ limit: 5, remaining: 4, retryAfterSec: 0 }] }),
    ).toEqual({ 'RateLimit-Limit': '5', 'RateLimit-Remaining': '4' });
  });
});

describe('RateLimitGuard', () => {
  function setup(
    rules: RateLimitRule[] | undefined,
    store: RateLimitStore,
    over: { user?: { id: string }; method?: string; isRepeat?: boolean; exempt?: boolean } = {},
  ) {
    const headers: Record<string, string> = {};
    const request = {
      ip: '198.51.100.1',
      deviceId: undefined,
      user: over.user,
      method: over.method ?? 'GET',
      idempotency: over.isRepeat ? { isRepeat: true } : undefined,
    } as unknown as FastifyRequest;
    const reply = {
      headers: (values: Record<string, string>) => Object.assign(headers, values),
    } as unknown as FastifyReply;
    const context = {
      getType: () => 'http',
      getHandler: () => () => undefined,
      getClass: () => Object,
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => reply }),
    } as unknown as ExecutionContext;
    const reflector = {
      getAllAndOverride: (key: string) => (key === NO_RATE_LIMIT_METADATA ? over.exempt : rules),
    } as unknown as Reflector;
    return { guard: new RateLimitGuard(reflector, store), context, headers };
  }

  const rule: RateLimitRule = { key: 'ip', bucket: 'test', limit: 2, windowSec: 60 };

  it.each([
    ['visitors, per address', {}, 'rl:api-anonymous:ip:198.51.100.1:60'],
    ['reading, per account', { user: { id: 'u1' } }, 'rl:api-read:user:u1:60'],
    ['writing', { user: { id: 'u1' }, method: 'POST' }, 'rl:api-write:user:u1:60'],
  ])('has a ceiling for undecorated routes: %s', async (_name, over, key) => {
    const store = new MemoryRateLimitStore();
    const hit = vi.spyOn(store, 'hit');
    const { guard, context, headers } = setup(undefined, store, over);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit.mock.calls[0]?.[0]).toMatchObject([{ key }]);
    expect(headers).toEqual({});
  });

  it.each([{ exempt: true }, { isRepeat: true }])('does not count %j', async (over) => {
    const store = new MemoryRateLimitStore();
    const hit = vi.spyOn(store, 'hit');
    const { guard, context } = setup([rule], store, over);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(hit).not.toHaveBeenCalled();
  });

  it('sets headers, then throws RATE_LIMITED with Retry-After', async () => {
    const store = new MemoryRateLimitStore();
    const { guard, context, headers } = setup([rule], store);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(headers).toEqual({ 'RateLimit-Limit': '2', 'RateLimit-Remaining': '1' });
    await guard.canActivate(context);
    const error = await guard.canActivate(context).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    expect(Number((error as AppError).headers['Retry-After'])).toBeGreaterThanOrEqual(1);
    expect(headers['RateLimit-Remaining']).toBe('0');
  });

  it('fails open when the store is down, unless a rule is failClosed', async () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const broken = new (class extends RateLimitStore {
      hit(): Promise<RateLimitOutcome> {
        return Promise.reject(new Error('ECONNREFUSED'));
      }
    })();
    const open = setup([rule], broken);
    await expect(open.guard.canActivate(open.context)).resolves.toBe(true);
    const closed = setup([{ ...rule, failClosed: true }], broken);
    await expect(closed.guard.canActivate(closed.context)).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      status: 503,
    });
    expect(logged).toHaveBeenCalledTimes(2);
  });
});
