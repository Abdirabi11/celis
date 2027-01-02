import { inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import type { AttributeSchema, Category, City } from '@celis/contracts';
import { categoryPath, filterableAttributes, fitToCatalog } from '@celis/contracts/catalog';
import { listingPath } from '@celis/contracts/listing-url';

import { NO_FILTERS } from '@/lib/search-url';

import { formatAge, formatPrice } from './format';
import { toCard } from './listings';
import { placeholderOf } from './placeholder';
import { alternates, itemList, jsonLd } from './seo';
import { sitemapIndex, urlSet } from './sitemap';

const category = (slug: string, more: Partial<Category> = {}): Category => ({
  id: slug,
  slug,
  name: slug,
  icon: null,
  sortOrder: 0,
  maxPriceMinor: null,
  listingTtlDays: 30,
  attributes: [],
  children: [],
  ...more,
});
const choice = (key: string, values: string[], filterable = true): AttributeSchema => ({
  key,
  label: key,
  required: false,
  filterable,
  unit: null,
  sortOrder: 0,
  type: 'enum',
  options: values.map((value) => ({ value, label: value })),
});
const CATALOG = {
  categories: [
    category('books'),
    category('phones', {
      children: [
        category('smartphones', {
          attributes: [choice('brand', ['samsung', 'tecno']), choice('imei', ['x'], false)],
        }),
        category('feature-phones', { attributes: [choice('brand', ['nokia', 'tecno'])] }),
      ],
    }),
  ],
  cities: ['mogadishu', 'hargeisa'].map((slug): City => ({
    id: slug,
    slug,
    name: slug,
    isLaunchCity: slug === 'mogadishu',
    center: null,
    districts: [{ id: `${slug}-1`, slug: `${slug}-1`, name: 'One', center: null }],
  })),
};

describe('catalog', () => {
  it('finds a category and those above it', () => {
    const slugs = (slug: string | null) =>
      categoryPath(CATALOG.categories, slug).map((found) => found.slug);
    expect(slugs('smartphones')).toEqual(['phones', 'smartphones']);
    expect(slugs('cars')).toEqual([]);
    expect(slugs(null)).toEqual([]);
  });

  it('offers the attributes of everything below, each once', () => {
    const [phones] = categoryPath(CATALOG.categories, 'phones');
    const [brand, ...others] = filterableAttributes(phones);
    expect(others).toEqual([]);
    expect(brand && 'options' in brand && brand.options.map(({ value }) => value)).toEqual([
      'samsung',
      'tecno',
      'nokia',
    ]);
    expect(filterableAttributes(undefined)).toEqual([]);
  });

  it('drops filters that the API would refuse', () => {
    const fit = (change: object) => fitToCatalog({ ...NO_FILTERS, ...change }, CATALOG);
    const good = {
      ...NO_FILTERS,
      category: 'smartphones',
      city: 'mogadishu',
      district: 'mogadishu-1',
      attrs: { brand: ['samsung'] },
    };
    expect(fit(good)).toEqual(good);
    // The district of another city, as sent by the form without scripts.
    expect(fit({ ...good, city: 'hargeisa' })).toMatchObject({ city: 'hargeisa', district: null });
    expect(fit({ ...good, category: 'books' }).attrs).toEqual({});
    expect(fit({ ...good, attrs: { brand: ['samsung', 'gone'], imei: ['x'] } }).attrs).toEqual({
      brand: ['samsung'],
    });
    expect(fit({ category: 'cars', city: 'paris', sort: 'relevance' })).toEqual(NO_FILTERS);
  });
});

describe('cards', () => {
  const listing = {
    id: '01a2c281-d605-798b-a317-12cdaa79a4e4',
    title: 'Samsung Galaxy A14',
    priceMinor: 9_550,
    currency: 'USD',
    city: 'Muqdisho',
    district: 'Hodan',
    image: 'https://media.test/card.webp',
    blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
    publishedAt: new Date(Date.now() - 2 * 3_600_000 - 1_000).toISOString(),
  };
  const context = { locale: 'so', free: 'Bilaash', withCity: true } as const;

  it('has everything as text', () => {
    expect(toCard(listing, context)).toMatchObject({
      href: `/so${listingPath(listing.id, listing.title)}`,
      price: '$95.50',
      place: 'Hodan · Muqdisho',
      age: '2 saacadood kahor',
      image: listing.image,
    });
    expect(toCard({ ...listing, priceMinor: 0 }, context).price).toBe('Bilaash');
    expect(toCard(listing, { ...context, withCity: false }).place).toBe('Hodan');
    expect(toCard({ ...listing, district: null }, { ...context, withCity: false }).place).toBe(
      'Muqdisho',
    );
  });

  it('writes prices for each language, without needless cents', () => {
    expect(formatPrice(125_000, 'USD', 'en')).toBe('$1,250');
    expect(formatPrice(1_250, 'USD', 'so')).toBe('$12.50');
    expect(formatPrice(125_000, 'USD', 'ar')).toMatch(/1,250\sUS\$/);
    expect(formatPrice(5_000, 'JPY', 'en')).toBe('¥5,000');
  });

  it.each([
    [0, 'this minute'],
    [59 * 60_000, '59 minutes ago'],
    [25 * 3_600_000, 'yesterday'],
    [8 * 86_400_000, 'last week'],
    [-60_000, 'this minute'], // the clock of another server
  ])('%d ms is "%s"', (age, text) => {
    const now = Date.now();
    expect(formatAge(new Date(now - age), 'en', now)).toBe(text);
  });

  it('turns a BlurHash into a small PNG', () => {
    const url = placeholderOf(listing.blurhash) ?? '';
    expect(url.length).toBeLessThan(200);
    const png = Buffer.from(url.replace('data:image/png;base64,', ''), 'base64');
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    // Signature 8, IHDR 25, then the length and name of IDAT.
    const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
    expect(rows).toHaveLength(4 * (1 + 4 * 3));
    expect(placeholderOf('broken')).toBeNull();
    expect(placeholderOf(null)).toBeNull();
  });
});

describe('search engines', () => {
  it('get one address per language, and the one that chooses', () => {
    expect(alternates('en', '/mogadishu/books')).toEqual({
      canonical: 'https://celis.test/en/mogadishu/books',
      languages: {
        so: 'https://celis.test/so/mogadishu/books',
        en: 'https://celis.test/en/mogadishu/books',
        ar: 'https://celis.test/ar/mogadishu/books',
        'x-default': 'https://celis.test/mogadishu/books',
      },
    });
  });

  it('a title cannot end the script', () => {
    const text = jsonLd(itemList('x', [{ name: '</script><script>alert(1)', url: 'u' }]));
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toMatchObject({
      '@type': 'ItemList',
      itemListElement: [{ position: 1, name: '</script><script>alert(1)' }],
    });
  });

  it('get a sitemap with every language', () => {
    const xml = urlSet([{ path: '/a&b', lastModified: '2026-12-30T00:00:00.000Z' }]);
    expect(xml.match(/<url>/g)).toHaveLength(3);
    expect(xml).toContain('<loc>https://celis.test/ar/a&amp;b</loc><lastmod>2026-12-30T');
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(3);
    expect(sitemapIndex(['https://celis.test/sitemaps/places.xml'])).toContain(
      '<sitemap><loc>https://celis.test/sitemaps/places.xml</loc></sitemap>',
    );
  });
});
