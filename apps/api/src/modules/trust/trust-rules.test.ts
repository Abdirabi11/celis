import { describe, expect, it } from 'vitest';

import { calculateTrust, getTier, TRUST_RULES } from './trust-rules.js';

import type { TrustFacts } from './trust-rules.js';

const now = new Date('2026-12-15T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

const nothing: TrustFacts = {
  phoneVerified: 0,
  listingSold: 0,
  listingRejected: 0,
  reportUpheld: 0,
  blockReceived: 0,
};
const score = (facts: Partial<TrustFacts> = {}, age = 0) =>
  calculateTrust({ ...nothing, ...facts }, daysAgo(age), now).score;

describe('calculateTrust', () => {
  it('starts at 50', () => {
    expect(calculateTrust(nothing, now, now)).toEqual({ score: 50, factors: {} });
  });

  it.each([
    ['a verified phone', { phoneVerified: 1 }, 55],
    ['one sale', { listingSold: 1 }, 52],
    ['many sales, capped', { listingSold: 500 }, 70],
    ['one rejection', { listingRejected: 1 }, 45],
    ['many rejections, capped', { listingRejected: 50 }, 20],
    ['one upheld report', { reportUpheld: 1 }, 35],
    ['one block', { blockReceived: 1 }, 47],
    ['many blocks, capped', { blockReceived: 1000 }, 41],
  ] as const)('%s', (_name, facts, expected) => {
    expect(score(facts)).toBe(expected);
  });

  it.each([
    [29.9, 50],
    [30, 55],
    [89.9, 55],
    [90, 60],
    [365, 65],
    [4000, 65],
  ])('after %d days: %d', (age, expected) => {
    expect(score({}, age)).toBe(expected);
  });

  it('stays between 0 and 100 and names what counted', () => {
    const worst = { listingRejected: 99, reportUpheld: 99, blockReceived: 99 };
    expect(calculateTrust({ ...nothing, ...worst }, now, now)).toEqual({
      score: 0,
      factors: { listingRejected: -30, reportUpheld: -60, blockReceived: -9 },
    });
    expect(score({ phoneVerified: 1, listingSold: 99 }, 999)).toBeLessThanOrEqual(100);
  });

  it('does not let blocks alone make an established account new again', () => {
    const user = {
      role: 'user',
      createdAt: daysAgo(8),
      trustScore: 50 + TRUST_RULES.blockReceived.max,
    };
    expect(getTier({ ...user, role: 'user' }, now)).toBe('established');
  });
});

describe('getTier (§4.4)', () => {
  it.each([
    [{ createdAt: daysAgo(1), trustScore: 90, role: 'user' }, 'new'],
    [{ createdAt: daysAgo(6.999), trustScore: 50, role: 'user' }, 'new'],
    [{ createdAt: daysAgo(30), trustScore: 39, role: 'user' }, 'new'],
    [{ createdAt: daysAgo(7), trustScore: 40, role: 'user' }, 'established'],
    [{ createdAt: daysAgo(400), trustScore: 80, role: 'moderator' }, 'established'],
    [{ createdAt: daysAgo(1), trustScore: 10, role: 'pro' }, 'pro'],
  ] as const)('%j → %s', (user, tier) => {
    expect(getTier(user, now)).toBe(tier);
  });
});
