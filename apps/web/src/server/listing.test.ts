import { describe, expect, it } from 'vitest';

import type { AttributeSchema, ListingDetail } from '@celis/contracts';
import { attributeRows } from '@celis/contracts/catalog';
import { listingIdInPath, listingIdOf, listingPath } from '@celis/contracts/listing-url';

import { listingMetadata, productData } from './listing-seo';

const ID = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
const variant = (name: string, w: number) => ({
  url: `https://media.test/${name}.webp`,
  w,
  h: w,
  bytes: 1,
});
const LISTING: ListingDetail = {
  id: ID,
  status: 'active',
  title: 'Samsung Galaxy A14',
  description: 'Fiican.\nWax yar baa la isticmaalay.',
  priceMinor: 9550,
  currency: 'USD',
  isFree: false,
  isNegotiable: true,
  condition: 'like_new',
  category: { id: ID, slug: 'smartphones' },
  city: { id: ID, slug: 'mogadishu' },
  district: null,
  landmarkText: null,
  attributes: {},
  contactPrefs: { call: true, whatsapp: true, chat: false },
  photos: [
    {
      mediaId: ID,
      blurhash: null,
      variants: {
        thumb: variant('thumb', 200),
        card: variant('card', 400),
        full: variant('full', 1080),
        fullAvif: variant('avif', 1080),
      },
    },
  ],
  seller: {
    id: ID,
    displayName: 'Asha',
    avatarUrl: null,
    memberSince: '2026-01-01T00:00:00.000Z',
    badges: [],
    activeListings: 1,
  },
  viewer: null,
  viewCount: 0,
  favoriteCount: 0,
  publishedAt: '2026-12-01T00:00:00.000Z',
  bumpedAt: null,
  soldAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  owner: null,
};
const TEXTS = { price: '$95.50', condition: 'Sida cusub', place: 'Muqdisho' };
const URL = `https://celis.test/so/listing/${ID}-samsung-galaxy-a14`;

describe('address', () => {
  it.each([
    ['Samsung Galaxy A14', '-samsung-galaxy-a14'],
    ['  Kursi — crème & "cad"!! ', '-kursi-creme-cad'],
    ['رواية عربية', ''],
    ['x'.repeat(80), `-${'x'.repeat(60)}`],
  ])('%s', (title, words) => {
    expect(listingPath(ID, title)).toBe(`/listing/${ID}${words}`);
  });

  it('needs only the ID', () => {
    for (const part of [ID, `${ID}-`, `${ID}-old-title`, ID.toUpperCase()]) {
      expect(listingIdOf(part)).toBe(ID);
    }
    for (const part of ['', 'x', `${ID}0`, `a-${ID}`]) expect(listingIdOf(part)).toBeNull();
    expect(listingIdInPath(`/listing/${ID}-a`)).toBe(ID);
    expect(listingIdInPath(`/listing/${ID}/edit`)).toBeNull();
    expect(listingIdInPath(`/u/${ID}`)).toBeNull();
  });
});

describe('link previews', () => {
  it('have the small photo, the price and the place', () => {
    const image = {
      url: 'https://media.test/card.webp',
      width: 400,
      height: 400,
      type: 'image/webp',
      alt: 'Samsung Galaxy A14',
    };
    const title = 'Samsung Galaxy A14 – $95.50';
    const description = 'Sida cusub · Muqdisho. Fiican. Wax yar baa la isticmaalay.';
    const metadata = listingMetadata(LISTING, 'so', TEXTS);
    expect(metadata).toMatchObject({
      title,
      description,
      alternates: { canonical: URL },
      openGraph: {
        type: 'website',
        siteName: 'Celis',
        locale: 'so_SO',
        url: URL,
        title,
        description,
        images: [image],
      },
      twitter: { card: 'summary_large_image', title, description, images: [image] },
    });
    expect(metadata).not.toHaveProperty('robots');
  });

  it('are short, and work without a photo', () => {
    const long = { ...LISTING, photos: [], description: 'waa fiican '.repeat(50) };
    const { description, openGraph, twitter } = listingMetadata(long, 'en', TEXTS);
    expect(description?.length).toBeLessThanOrEqual(200);
    expect(description).toMatch(/…$/);
    expect(openGraph).not.toHaveProperty('images');
    expect(twitter).toMatchObject({ card: 'summary' });
  });

  it('search engines get what is online or sold, and nothing else', () => {
    const robots = (status: ListingDetail['status']) =>
      listingMetadata({ ...LISTING, status }, 'so', TEXTS).robots;
    expect(robots('sold')).toBeUndefined();
    expect(robots('pending_review')).toEqual({ index: false });
    expect(robots('expired')).toEqual({ index: false });
  });
});

it('structured data: price, currency and availability', () => {
  const names = { category: 'Taleefanno', city: 'Muqdisho' };
  expect(productData(LISTING, 'so', names)).toMatchObject({
    '@type': 'Product',
    name: 'Samsung Galaxy A14',
    image: ['https://media.test/full.webp'],
    url: URL,
    offers: {
      '@type': 'Offer',
      price: '95.5',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/UsedCondition',
    },
  });
  expect(productData({ ...LISTING, status: 'sold' }, 'so', names).offers.availability).toBe(
    'https://schema.org/SoldOut',
  );
});

it('attributes as text, in the order of the category, without unknown ones', () => {
  const base = { required: false, filterable: false, unit: null, sortOrder: 0 };
  const options = ['a', 'b'].map((value) => ({ value, label: value.toUpperCase() }));
  const schemas = [
    { ...base, key: 'storage', label: 'Storage', type: 'enum', unit: 'GB', options },
    { ...base, key: 'extras', label: 'Extras', type: 'multi_enum', options },
    { ...base, key: 'dual', label: 'Dual SIM', type: 'bool' },
    { ...base, key: 'year', label: 'Year', type: 'int', unit: 'y' },
    { ...base, key: 'old', label: 'Old', type: 'enum', options },
    { ...base, key: 'none', label: 'None', type: 'text' },
  ] as unknown as AttributeSchema[];
  const values = { year: 2024, storage: 'a', extras: ['a', 'b'], dual: false, old: 'gone', x: 1 };
  const words = { yes: 'Yes', no: 'No', list: new Intl.ListFormat('en', { type: 'unit' }) };
  expect(attributeRows(schemas, values, words).map(({ key, text }) => [key, text])).toEqual([
    ['storage', 'A'],
    ['extras', 'A, B'],
    ['dual', 'No'],
    ['year', '2024 y'],
  ]);
});
