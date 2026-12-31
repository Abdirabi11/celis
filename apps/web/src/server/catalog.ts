import { cache } from 'react';

import type { AttributeSchema, Category, City } from '@celis/contracts';
import type { Locale } from '@celis/i18n';

import type { SearchFilters } from '@/lib/search-url';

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

/** The category and those above it, the top one first. Empty when there is none. */
export function categoryPath(categories: readonly Category[], slug: string | null): Category[] {
  for (const category of categories) {
    if (category.slug === slug) return [category];
    const below = categoryPath(category.children, slug);
    if (below.length > 0) return [category, ...below];
  }
  return [];
}

/** What a category can be filtered by, including everything below it, like the API does it. */
export function filterableAttributes(category: Category | undefined): AttributeSchema[] {
  const byKey = new Map<string, AttributeSchema>();
  const collect = ({ attributes, children }: Category) => {
    for (const attribute of attributes) {
      if (!attribute.filterable) continue;
      const known = byKey.get(attribute.key);
      if (known && 'options' in known && 'options' in attribute) {
        const values = new Set(known.options.map(({ value }) => value));
        const more = attribute.options.filter(({ value }) => !values.has(value));
        byKey.set(attribute.key, { ...known, options: [...known.options, ...more] });
      } else if (!known) {
        byKey.set(attribute.key, attribute);
      }
    }
    children.forEach(collect);
  };
  if (category) collect(category);
  return [...byKey.values()];
}

/** Without what does not exist (any more): the API refuses unknown names. */
export function fitToCatalog(filters: SearchFilters, catalog: Catalog): SearchFilters {
  const category = categoryPath(catalog.categories, filters.category).at(-1);
  const city = catalog.cities.find(({ slug }) => slug === filters.city);
  const district = city?.districts.find(({ slug }) => slug === filters.district);
  const attrs = filterableAttributes(category).flatMap((attribute): [string, string[]][] => {
    const values = (filters.attrs[attribute.key] ?? []).filter((value) =>
      isKnownValue(attribute, value),
    );
    return values.length > 0 ? [[attribute.key, values]] : [];
  });
  return {
    ...filters,
    category: category?.slug ?? null,
    city: city?.slug ?? null,
    district: district?.slug ?? null,
    attrs: Object.fromEntries(attrs),
    sort: filters.q === '' && filters.sort === 'relevance' ? null : filters.sort,
  };
}

function isKnownValue(attribute: AttributeSchema, value: string): boolean {
  switch (attribute.type) {
    case 'enum':
    case 'multi_enum':
      return attribute.options.some((option) => option.value === value);
    case 'bool':
      return value === 'true' || value === 'false';
    case 'int':
    case 'decimal':
      return Number.isFinite(Number(value));
    case 'text':
      return true;
  }
}
