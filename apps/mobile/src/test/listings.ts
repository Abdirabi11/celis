import type { Schemas } from '@celis/api-client';

export const idOf = (number: number) =>
  `0193b3c4-5e6f-7a8b-9c0d-${String(number).padStart(12, '0')}`;

export const card = (number: number, change: Partial<Schemas['ListingCard']> = {}) => ({
  id: idOf(number),
  title: `Tecno Spark ${String(number)}`,
  priceMinor: 9500,
  currency: 'USD',
  city: 'Muqdisho',
  district: 'Hodan',
  image: `https://media.test/${String(number)}.webp`,
  blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
  publishedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
  ...change,
});

const base = { required: false, filterable: true, unit: null, sortOrder: 0 };
const category = { maxPriceMinor: null, listingTtlDays: 30, sortOrder: 0, attributes: [] };

export const CATEGORIES: Schemas['CategoriesResponse'] = {
  locale: 'en',
  categories: [
    {
      ...category,
      id: 'c-phones',
      slug: 'phones',
      name: 'Phones',
      icon: 'smartphone',
      attributes: [
        {
          ...base,
          key: 'brand',
          label: 'Brand',
          type: 'enum',
          options: [
            { value: 'samsung', label: 'Samsung' },
            { value: 'tecno', label: 'Tecno' },
            { value: 'nokia', label: 'Nokia' },
          ],
        },
        { ...base, key: 'dual_sim', label: 'Dual SIM', type: 'bool', validation: {} },
        { ...base, key: 'battery', label: 'Battery', type: 'int', unit: '%', validation: {} },
      ],
      children: [
        {
          ...category,
          id: 'c-smart',
          slug: 'smartphones',
          name: 'Smartphones',
          icon: null,
          children: [],
        },
      ],
    },
    { ...category, id: 'c-tv', slug: 'tv', name: 'TVs', icon: 'no-such-icon', children: [] },
  ],
};

const place = { center: null };
export const LOCATIONS: Schemas['LocationsResponse'] = {
  locale: 'en',
  regions: [
    {
      id: 'r',
      slug: 'r',
      countryCode: 'SO',
      name: 'R',
      cities: [
        {
          ...place,
          id: 'p-hargeisa',
          slug: 'hargeisa',
          name: 'Hargeisa',
          isLaunchCity: false,
          districts: [],
        },
        {
          ...place,
          id: 'p-mogadishu',
          slug: 'mogadishu',
          name: 'Mogadishu',
          isLaunchCity: true,
          districts: [
            { ...place, id: 'd-hodan', slug: 'hodan', name: 'Hodan' },
            { ...place, id: 'd-karaan', slug: 'karaan', name: 'Karaan' },
          ],
        },
      ],
    },
  ],
};

const variant = (name: string, w: number) => ({
  url: `https://media.test/${name}.webp`,
  w,
  h: w,
  bytes: 1,
});
const photo = (name: string) => ({
  mediaId: name,
  blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
  variants: {
    thumb: variant(`${name}-thumb`, 200),
    card: variant(`${name}-card`, 400),
    full: variant(`${name}-full`, 1080),
    fullAvif: variant(`${name}-avif`, 1080),
  },
});

export const listing = (
  change: Partial<Schemas['ListingDetail']> = {},
): Schemas['ListingDetail'] => ({
  id: idOf(1),
  status: 'active',
  title: 'Samsung Galaxy A14',
  description: 'Used for a year.',
  priceMinor: 9550,
  currency: 'USD',
  isFree: false,
  isNegotiable: true,
  condition: 'like_new',
  category: { id: 'c-smart', slug: 'smartphones' },
  city: { id: 'p-mogadishu', slug: 'mogadishu' },
  district: { id: 'd-hodan', slug: 'hodan' },
  landmarkText: 'near Bakaara market',
  attributes: { brand: 'samsung', dual_sim: true, battery: 88 },
  contactPrefs: { call: true, whatsapp: true, chat: false },
  photos: [photo('one'), photo('two')],
  seller: {
    id: 'seller',
    displayName: 'Asha',
    avatarUrl: null,
    memberSince: '2026-03-01T00:00:00.000Z',
    badges: ['phone_verified'],
    activeListings: 2,
  },
  viewer: { isFavorite: false, hasBlockedSeller: false },
  viewCount: 12,
  favoriteCount: 0,
  publishedAt: '2026-12-01T00:00:00.000Z',
  bumpedAt: null,
  soldAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  owner: null,
  ...change,
});
