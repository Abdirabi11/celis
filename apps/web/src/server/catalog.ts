import { cache } from 'react';

import type { Category, City } from '@celis/contracts';
import type { Locale } from '@celis/i18n';

import { createApi } from './api';

/** Seconds. Admins change categories and places rarely, but want to see it. */
const KEEP = 300;

export interface Catalog {
  categories: Category[];
  /** Launch cities first. */
  cities: City[];
}

/** Categories and places in one language. Asked for once per page, and kept between pages. */
export const getCatalog = cache(async (locale: Locale): Promise<Catalog> => {
  const api = createApi({ keepFor: KEEP });
  const [{ categories }, { regions }] = await Promise.all([
    api.request('GET /v1/categories', { query: { locale } }),
    api.request('GET /v1/locations', { query: { locale } }),
  ]);
  const cities = regions.flatMap((region) => region.cities);
  return {
    categories,
    cities: [...cities].sort((a, b) => Number(b.isLaunchCity) - Number(a.isLaunchCity)),
  };
});
