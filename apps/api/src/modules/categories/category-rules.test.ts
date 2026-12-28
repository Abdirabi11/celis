import { describe, expect, it } from 'vitest';

import {
  categoryRules,
  isPriceInBounds,
  listingExpiresAt,
  needsCategoryReview,
} from './category-rules.js';

const row = {
  isActive: true,
  requiresReview: false,
  reviewAbovePriceMinor: null,
  maxPriceMinor: null,
  listingTtlDays: 30,
  children: [],
};

describe('category rules', () => {
  it('accepts listings in active leaves only', () => {
    expect(categoryRules(row).acceptsListings).toBe(true);
    expect(categoryRules({ ...row, children: [{}] }).acceptsListings).toBe(false);
    expect(categoryRules({ ...row, isActive: false }).acceptsListings).toBe(false);
  });

  it('checks price bounds, inclusive', () => {
    const rules = categoryRules({ ...row, maxPriceMinor: 100n });
    expect([-1n, 0n, 100n, 101n].map((price) => isPriceInBounds(rules, price))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(isPriceInBounds(categoryRules(row), 10n ** 15n)).toBe(true);
  });

  it('requires review always, from a threshold, or never', () => {
    const always = categoryRules({ ...row, requiresReview: true });
    const above = categoryRules({ ...row, requiresReview: true, reviewAbovePriceMinor: 30_000n });
    const never = categoryRules({ ...row, reviewAbovePriceMinor: 30_000n });
    expect(needsCategoryReview(always, 0n)).toBe(true);
    expect(needsCategoryReview(above, 29_999n)).toBe(false);
    expect(needsCategoryReview(above, 30_000n)).toBe(true);
    expect(needsCategoryReview(never, 99_999n)).toBe(false);
  });

  it('computes the expiry date from the TTL', () => {
    expect(listingExpiresAt(categoryRules(row), new Date('2026-01-01T00:00:00Z'))).toEqual(
      new Date('2026-01-31T00:00:00Z'),
    );
  });
});
