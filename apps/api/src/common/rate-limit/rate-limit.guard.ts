import { Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ERROR_CODES, RATE_LIMIT_HEADERS } from '@celis/contracts';
import type { TrustTier } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import { RATE_LIMIT_METADATA } from './rate-limit.decorator.js';
import { RateLimitStore } from './rate-limit.store.js';

import type { RateLimitCheck, RateLimitOutcome, RateLimitRule } from './rate-limit.types.js';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Tier used when no user is signed in: the strictest one. */
export const ANONYMOUS_TIER: TrustTier = 'new';

export function resolveLimit(rule: RateLimitRule, tier: TrustTier): number {
  return typeof rule.limit === 'number' ? rule.limit : rule.limit[tier];
}

/**
 * The identity a rule counts against. `user` falls back to the device, then
 * the IP, for anonymous requests; `device` falls back to the IP.
 */
export function resolveIdentity(
  rule: RateLimitRule,
  request: Pick<FastifyRequest, 'ip' | 'deviceId' | 'user'>,
): string {
  if (rule.key === 'user' && request.user) return `user:${request.user.id}`;
  if (rule.key !== 'ip' && request.deviceId) return `device:${request.deviceId}`;
  return `ip:${request.ip}`;
}

export function buildChecks(
  rules: readonly RateLimitRule[],
  request: Pick<FastifyRequest, 'ip' | 'deviceId' | 'user'>,
): RateLimitCheck[] {
  const tier = request.user?.trustTier ?? ANONYMOUS_TIER;
  return rules.map((rule) => ({
    key: `rl:${rule.bucket}:${resolveIdentity(rule, request)}:${String(rule.windowSec)}`,
    limit: resolveLimit(rule, tier),
    windowMs: rule.windowSec * 1000,
  }));
}

/** Headers for the most restrictive result (fewest hits remaining). */
export function rateLimitHeaders(outcome: RateLimitOutcome): Record<string, string> {
  const tightest = outcome.results.reduce((a, b) => (b.remaining < a.remaining ? b : a));
  const headers: Record<string, string> = {
    [RATE_LIMIT_HEADERS.limit]: String(tightest.limit),
    [RATE_LIMIT_HEADERS.remaining]: String(tightest.remaining),
  };
  if (!outcome.allowed) {
    const retryAfter = Math.max(1, ...outcome.results.map((result) => result.retryAfterSec));
    headers[RATE_LIMIT_HEADERS.retryAfter] = String(retryAfter);
  }
  return headers;
}

export interface ConsumeOptions {
  /** Reject with 503 when the store is unreachable (instead of letting the request through). */
  failClosed: boolean;
  /** Buckets, for the error log. */
  buckets: string[];
  logger: Logger;
}

/**
 * Checks and consumes rate-limit counters. Returns the headers to send;
 * throws RATE_LIMITED (429, with Retry-After) when any check fails. Used by
 * the guard and by services that limit on values only they know (e.g. the
 * phone number of an OTP request).
 */
export async function consumeRateLimits(
  store: RateLimitStore,
  checks: readonly RateLimitCheck[],
  options: ConsumeOptions,
): Promise<Record<string, string>> {
  let outcome: RateLimitOutcome;
  try {
    outcome = await store.hit(checks, Date.now());
  } catch (error) {
    options.logger.error(
      { err: error, buckets: options.buckets, failClosed: options.failClosed },
      'Rate limiter unavailable',
    );
    if (options.failClosed) {
      throw new AppError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Service temporarily unavailable', {
        headers: { [RATE_LIMIT_HEADERS.retryAfter]: '30' },
        cause: error,
      });
    }
    return {};
  }
  const headers = rateLimitHeaders(outcome);
  if (!outcome.allowed) {
    const retryAfterSec = Number(headers[RATE_LIMIT_HEADERS.retryAfter]);
    throw new AppError(ERROR_CODES.RATE_LIMITED, 'Too many requests, try again later', {
      details: { retryAfterSec },
      headers,
    });
  }
  return headers;
}

/** Global guard enforcing @RateLimit rules. Routes without the decorator are not limited. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger('RateLimit');

  constructor(
    private readonly reflector: Reflector,
    private readonly store: RateLimitStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const rules = this.reflector.getAllAndOverride<RateLimitRule[] | undefined>(
      RATE_LIMIT_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (!rules || rules.length === 0) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const headers = await consumeRateLimits(this.store, buildChecks(rules, request), {
      failClosed: rules.some((rule) => rule.failClosed === true),
      buckets: rules.map((rule) => rule.bucket),
      logger: this.logger,
    });
    void reply.headers(headers);
    return true;
  }
}
