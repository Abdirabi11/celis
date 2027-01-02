import type { ListingCondition } from './listings.js';
import type { SearchSort } from './search.js';

// For browsers and the mobile app: only types from the schemas, which would bring Zod along.

export const CONDITIONS = [
  'new',
  'like_new',
  'good',
  'fair',
  'for_parts',
] as const satisfies readonly ListingCondition[];
export const SORTS = [
  'relevance',
  'newest',
  'price_asc',
  'price_desc',
] as const satisfies readonly SearchSort[];

/** What the visitor chose, in the words of the app. */
export interface SearchFilters {
  q: string;
  /** Slugs. */
  category: string | null;
  city: string | null;
  district: string | null;
  /** US cents. The address has dollars, because the form also works without scripts. */
  priceMin: number | null;
  priceMax: number | null;
  conditions: ListingCondition[];
  attrs: Record<string, string[]>;
  /** null: by relevance with words, otherwise the newest first. */
  sort: SearchSort | null;
}

export const NO_FILTERS: SearchFilters = {
  q: '',
  category: null,
  city: null,
  district: null,
  priceMin: null,
  priceMax: null,
  conditions: [],
  attrs: {},
  sort: null,
};

/** The query of GET /v1/listings. */
export function toApiQuery(filters: SearchFilters) {
  const { q, category, city, district, priceMin, priceMax, conditions, attrs, sort } = filters;
  return {
    ...(q === '' ? {} : { q }),
    ...(category === null ? {} : { category }),
    ...(city === null ? {} : { city }),
    ...(district === null ? {} : { district }),
    ...(priceMin === null ? {} : { price_min: priceMin }),
    ...(priceMax === null ? {} : { price_max: priceMax }),
    ...(conditions.length === 0 ? {} : { condition: conditions.join(',') }),
    ...(sort === null ? {} : { sort }),
    attrs: Object.fromEntries(
      Object.entries(attrs).map(([key, values]) => [key, values.join(',')]),
    ),
  };
}
