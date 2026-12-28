import { SetMetadata } from '@nestjs/common';

import { TRUST_TIERS } from '@celis/contracts';

import type { RateLimitRule } from './rate-limit.types.js';

export const RATE_LIMIT_METADATA = 'celis:rate-limit';

const BUCKET_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function assertPositiveInteger(value: number, what: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`@RateLimit: ${what} must be a positive integer (got ${String(value)})`);
  }
}

/** Validates a rule when the decorator is applied, so mistakes fail at boot, not per request. */
export function validateRule(rule: RateLimitRule): RateLimitRule {
  if (!BUCKET_PATTERN.test(rule.bucket)) {
    throw new Error(`@RateLimit: bucket "${rule.bucket}" must be kebab-case (a-z, 0-9, -)`);
  }
  assertPositiveInteger(rule.windowSec, `windowSec of "${rule.bucket}"`);
  if (typeof rule.limit === 'number') {
    assertPositiveInteger(rule.limit, `limit of "${rule.bucket}"`);
  } else {
    for (const tier of TRUST_TIERS) {
      assertPositiveInteger(rule.limit[tier], `limit.${tier} of "${rule.bucket}"`);
    }
  }
  return rule;
}

/**
 * Rate-limits a route (or every route of a controller) with Redis sliding-window
 * counters. Several rules may be given; the request must pass all of them.
 *
 * @example
 * @RateLimit({ ...RATE_LIMIT_POLICIES.contactReveal, key: 'user' })
 * @RateLimit({ key: 'device', bucket: 'otp-request', limit: 1, windowSec: 60, failClosed: true })
 */
export const RateLimit = (
  ...rules: [RateLimitRule, ...RateLimitRule[]]
): MethodDecorator & ClassDecorator => SetMetadata(RATE_LIMIT_METADATA, rules.map(validateRule));
