import { buildCatalog } from '../search-catalog.js';

import type { DocumentRow } from '../listing-document.js';

/** electronics → phones, and books. Two cities with a district of the same slug. */
export const catalog = buildCatalog({
  categories: [
    {
      id: 'c-el',
      slug: 'electronics',
      parentId: null,
      translations: [{ name: 'Elektaroonig' }, { name: 'Electronics' }],
      attributes: [],
    },
    {
      id: 'c-ph',
      slug: 'phones',
      parentId: 'c-el',
      translations: [{ name: 'Taleefanno' }, { name: 'Phones' }, { name: 'هواتف' }],
      attributes: [
        { key: 'brand', type: 'enum', options: [{ valueKey: 'samsung' }, { valueKey: 'tecno' }] },
        { key: 'dual_sim', type: 'bool', options: [] },
        { key: 'ram', type: 'int', options: [] },
        { key: 'colour', type: 'text', options: [] },
        { key: 'extras', type: 'multi_enum', options: [{ valueKey: 'box' }, { valueKey: 'case' }] },
      ],
    },
    {
      id: 'c-bo',
      slug: 'books',
      parentId: null,
      translations: [{ name: 'Buugaag' }],
      attributes: [],
    },
  ],
  cities: [
    { id: 'mog', slug: 'mogadishu', nameSo: 'Muqdisho', nameEn: 'Mogadishu', nameAr: 'مقديشو' },
    { id: 'har', slug: 'hargeisa', nameSo: 'Hargeysa', nameEn: 'Hargeisa', nameAr: 'هرجيسا' },
  ],
  districts: [
    {
      id: 'mog-c',
      slug: 'central',
      cityId: 'mog',
      nameSo: 'Bartamaha',
      nameEn: 'Central',
      nameAr: 'الوسط',
    },
    {
      id: 'har-c',
      slug: 'central',
      cityId: 'har',
      nameSo: 'Bartamaha',
      nameEn: 'Central',
      nameAr: 'الوسط',
    },
  ],
});

export const NOW = new Date('2026-06-15T12:00:00Z');
const DAY = 86_400_000;
export const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * DAY);

const variant = { key: 'media/m1/card.webp', w: 400, h: 300, bytes: 1000 };

export const row: DocumentRow = {
  id: 'l1',
  status: 'active',
  title: 'Samsung A15',
  description: 'x'.repeat(600),
  sellerId: 's1',
  categoryId: 'c-ph',
  priceMinor: 12_000n,
  currency: 'USD',
  condition: 'good',
  cityId: 'mog',
  districtId: 'mog-c',
  attributes: { brand: 'samsung', dual_sim: false, model: 'A15', extras: ['box'] },
  publishedAt: daysAgo(5),
  bumpedAt: null,
  expiresAt: daysAgo(-25),
  createdAt: daysAgo(6),
  seller: { status: 'active', role: 'user', trustScore: 50, createdAt: daysAgo(100) },
  media: [
    {
      media: {
        blurhash: 'LEHV6n',
        variants: { thumb: variant, card: variant, full: variant, fullAvif: variant },
      },
    },
  ],
};
