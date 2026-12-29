import { describe, expect, it } from 'vitest';

import { isSearchable, toListingDocument } from './listing-document.js';
import { catalog, daysAgo, NOW, row } from './testing/fixtures.js';

const document = (over: Partial<typeof row> = {}) =>
  toListingDocument({ ...row, ...over }, catalog, 'https://cdn.test', NOW);

describe('toListingDocument', () => {
  it('maps a listing', () => {
    expect(document()).toEqual({
      id: 'l1',
      status: 'active',
      title: 'Samsung A15',
      description: 'x'.repeat(500),
      category_ids: ['c-el', 'c-ph'],
      category_names: ['Elektaroonig', 'Electronics', 'Taleefanno', 'Phones', 'هواتف'],
      price_minor: 12_000,
      currency: 'USD',
      condition: 'good',
      city_id: 'mog',
      district_id: 'mog-c',
      seller_id: 's1',
      seller_trust_tier: 'established',
      published_at: daysAgo(5).getTime(),
      bumped_at: null,
      rank_at: daysAgo(5).getTime(),
      expires_at: daysAgo(-25).getTime(),
      image: 'https://cdn.test/media/m1/card.webp',
      blurhash: 'LEHV6n',
      // "model" is not filterable, so it stays out. false is a value.
      attr_brand: 'samsung',
      attr_dual_sim: false,
      attr_extras: ['box'],
    });
  });

  it('ranks by the last bump', () => {
    expect(document({ bumpedAt: daysAgo(1) }).rank_at).toBe(daysAgo(1).getTime());
  });

  it('works without photo, district and expiry date', () => {
    expect(document({ media: [], districtId: null, expiresAt: null })).toMatchObject({
      image: null,
      blurhash: null,
      district_id: null,
      expires_at: expect.any(Number) as number,
    });
  });

  it('shortens the description between characters, not inside an emoji', () => {
    expect(document({ description: '📱'.repeat(501) }).description).toBe('📱'.repeat(500));
  });

  it('fails for a category that does not exist', () => {
    expect(() => document({ categoryId: 'nope' })).toThrow('nope');
  });
});

describe('isSearchable', () => {
  it.each(['draft', 'pending_review', 'rejected', 'sold', 'expired', 'removed'] as const)(
    'leaves out %s listings',
    (status) => {
      expect(isSearchable({ ...row, status }, NOW)).toBe(false);
    },
  );

  it('leaves out expired listings and those of blocked sellers', () => {
    const seller = (status: typeof row.seller.status) => ({ ...row.seller, status });
    expect(isSearchable(row, NOW)).toBe(true);
    expect(isSearchable({ ...row, expiresAt: NOW }, NOW)).toBe(false);
    expect(isSearchable({ ...row, seller: seller('limited') }, NOW)).toBe(true);
    expect(isSearchable({ ...row, seller: seller('banned') }, NOW)).toBe(false);
    expect(isSearchable({ ...row, seller: seller('suspended') }, NOW)).toBe(false);
  });
});
