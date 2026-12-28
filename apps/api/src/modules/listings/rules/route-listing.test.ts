import { describe, expect, it } from 'vitest';

import { routeListing } from './route-listing.js';

import type { ListingFindings, ReviewReason } from './route-listing.js';

const clean: ListingFindings = {
  trustTier: 'established',
  hasBlockedTerm: false,
  hasSuspiciousTerm: false,
  contactInfoRemoved: false,
  categoryNeedsReview: false,
  categoryChanged: false,
  hasCopiedPhoto: false,
  hasLinkedDuplicate: false,
};

describe('routeListing', () => {
  it.each(['established', 'pro'] as const)('puts clean listings of %s sellers online', (tier) => {
    expect(routeListing({ ...clean, trustTier: tier })).toEqual({ status: 'active' });
  });

  it.each<[ReviewReason, Partial<ListingFindings>, string]>([
    ['new_seller', { trustTier: 'new' }, 'new_user'],
    ['suspicious_term', { hasSuspiciousTerm: true }, 'keyword'],
    ['contact_info', { contactInfoRemoved: true }, 'keyword'],
    ['restricted_category', { categoryNeedsReview: true }, 'auto'],
    ['category_changed', { categoryChanged: true }, 'auto'],
    ['copied_photo', { hasCopiedPhoto: true }, 'auto'],
    ['linked_account', { hasLinkedDuplicate: true }, 'auto'],
  ])('sends %s to review', (reason, finding, source) => {
    expect(routeListing({ ...clean, ...finding })).toMatchObject({
      status: 'pending_review',
      reasons: [reason],
      source,
    });
  });

  it('rejects blocked terms whatever else was found', () => {
    expect(
      routeListing({ ...clean, trustTier: 'pro', hasBlockedTerm: true, hasCopiedPhoto: true }),
    ).toEqual({ status: 'rejected', reason: 'prohibited_item' });
  });

  it('lists every reason, the most serious first', () => {
    expect(
      routeListing({ ...clean, trustTier: 'new', contactInfoRemoved: true, hasCopiedPhoto: true }),
    ).toMatchObject({
      reasons: ['copied_photo', 'contact_info', 'new_seller'],
      source: 'auto',
      priority: 70,
    });
  });
});
