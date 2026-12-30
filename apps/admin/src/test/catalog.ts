import type { AdminAttribute, AdminCategory } from '@celis/contracts';

import { uuid } from './moderation';

export const names = (so: string, en: string | null = null, ar: string | null = null) => ({
  so,
  en,
  ar,
});

export const makeAttribute = (changes: Partial<AdminAttribute> = {}): AdminAttribute => ({
  id: uuid(50),
  categoryId: uuid(10),
  key: 'color',
  type: 'enum',
  labels: names('Midab', 'Color'),
  required: false,
  filterable: true,
  unit: null,
  validation: {},
  options: [
    { value: 'red', labels: names('Casaan', 'Red') },
    { value: 'blue', labels: names('Buluug', 'Blue') },
  ],
  ...changes,
});

export const makeCategory = (changes: Partial<AdminCategory> = {}): AdminCategory => ({
  id: uuid(10),
  parentId: null,
  slug: 'computers',
  names: names('Kombiyuutarro', 'Computers', 'حواسيب'),
  icon: 'monitor',
  isActive: true,
  requiresReview: false,
  reviewAbovePriceMinor: null,
  maxPriceMinor: null,
  listingTtlDays: 30,
  listings: { total: 0, active: 0 },
  attributes: [],
  ...changes,
});
