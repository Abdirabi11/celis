import type { ListingStatus, ModerationCase } from '@celis/contracts';

import type { ReviewView } from '@/lib/review';

const AT = '2026-12-30T08:00:00.000Z';
export const uuid = (n: number) => `019b0000-0000-7000-8000-${String(n).padStart(12, '0')}`;

export const person = (changes = {}) => ({
  id: uuid(900),
  displayName: 'Cali Seller',
  status: 'active' as const,
  trustScore: 50,
  strikes: 0,
  ...changes,
});

/** Case n is about listing 100 + n. */
export const makeCase = (n: number, changes: Partial<ModerationCase> = {}): ModerationCase => ({
  id: uuid(n),
  targetType: 'listing',
  targetId: uuid(100 + n),
  source: 'new_user',
  priority: 50,
  details: { reasons: ['new_seller'] },
  createdAt: AT,
  claim: null,
  listing: {
    id: uuid(100 + n),
    title: `Phone ${String(n)}`,
    status: 'pending_review',
    priceMinor: 12_000,
    currency: 'USD',
    categoryId: uuid(800),
    cityId: uuid(801),
    image: null,
  },
  owner: person(),
  appeal: null,
  ...changes,
});

export function makeReview(
  n: number,
  {
    status = 'pending_review',
    seller = {},
    ...changes
  }: Partial<Omit<ReviewView, 'seller'>> & {
    status?: ListingStatus;
    seller?: Partial<ReviewView['seller']>;
  } = {},
): ReviewView {
  const place = (id: number) => ({ id: uuid(id), slug: 'x' });
  return {
    listing: {
      id: uuid(100 + n),
      status,
      title: `Phone ${String(n)}`,
      description: 'Used for a year',
      priceMinor: 12_000,
      currency: 'USD',
      isFree: false,
      isNegotiable: false,
      condition: 'good',
      category: place(800),
      city: place(801),
      district: null,
      landmarkText: null,
      attributes: {},
      contactPrefs: { call: true, whatsapp: true, chat: false },
      photos: [],
      seller: { id: uuid(900), displayName: 'Cali Seller', avatarUrl: null, memberSince: AT },
      viewCount: 0,
      favoriteCount: 0,
      publishedAt: null,
      bumpedAt: null,
      soldAt: null,
      createdAt: AT,
      updatedAt: AT,
      owner: null,
    },
    case: makeCase(n),
    terms: [],
    priceRange: null,
    matches: [],
    history: [],
    names: { category: 'Phones', city: 'Mogadishu', district: null, attributes: [] },
    ...changes,
    seller: {
      ...person(),
      role: 'user',
      locale: 'so',
      trustTier: 'new',
      createdAt: AT,
      listingCounts: { pending_review: 1 },
      otherListings: [],
      linkedAccounts: [],
      ...seller,
    },
  };
}
