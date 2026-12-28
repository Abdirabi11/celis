import type { Category } from '../../generated/prisma/client.js';

/** Listing rules of one category (blueprint §4.1, §4.2). Plain data, safe to pass around. */
export interface CategoryRules {
  /** Listings go into active leaf categories only. */
  acceptsListings: boolean;
  /** 0 is only valid for giveaways; the listing service checks that flag. */
  minPriceMinor: bigint;
  /** null = no upper bound. */
  maxPriceMinor: bigint | null;
  ttlDays: number;
  requiresReview: boolean;
  /** Review applies from this price up; null = at any price. */
  reviewAbovePriceMinor: bigint | null;
}

type CategoryRow = Pick<
  Category,
  'isActive' | 'requiresReview' | 'reviewAbovePriceMinor' | 'maxPriceMinor' | 'listingTtlDays'
>;

export function isLeaf(category: { children: readonly unknown[] }): boolean {
  return category.children.length === 0;
}

/** `children`: the category's active children. */
export function categoryRules(row: CategoryRow & { children: readonly unknown[] }): CategoryRules {
  return {
    acceptsListings: row.isActive && isLeaf(row),
    minPriceMinor: 0n,
    maxPriceMinor: row.maxPriceMinor,
    ttlDays: row.listingTtlDays,
    requiresReview: row.requiresReview,
    reviewAbovePriceMinor: row.reviewAbovePriceMinor,
  };
}

export function isPriceInBounds(rules: CategoryRules, priceMinor: bigint): boolean {
  return (
    priceMinor >= rules.minPriceMinor &&
    (rules.maxPriceMinor === null || priceMinor <= rules.maxPriceMinor)
  );
}

/** Whether a listing at this price must be reviewed because of its category. */
export function needsCategoryReview(rules: CategoryRules, priceMinor: bigint): boolean {
  return (
    rules.requiresReview &&
    (rules.reviewAbovePriceMinor === null || priceMinor >= rules.reviewAbovePriceMinor)
  );
}

export function listingExpiresAt(rules: CategoryRules, publishedAt: Date): Date {
  return new Date(publishedAt.getTime() + rules.ttlDays * 86_400_000);
}
