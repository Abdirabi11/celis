import type { ListingCondition, SearchSort } from '@celis/contracts';

// Used in the browser too: no imports of values from @celis/contracts, which brings all schemas along.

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

/** What the visitor chose, as the address of the search page says it. */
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

/** The API's own limits: more would be refused. */
const MAX_WORDS = 100;
const MAX_PRICE = 10_000_000;
const MAX_VALUES = 20;
const MAX_VALUE_LENGTH = 200;

const SLUG = /^[A-Za-z0-9-]{1,100}$/;
const ATTRIBUTE = /^attrs\[([A-Za-z0-9_]{1,64})\]$/;
const DOLLARS = /^\d{1,6}(\.\d{1,2})?$/;

const slug = (value: string | undefined) => (value && SLUG.test(value) ? value : null);

function cents(value: string | undefined): number | null {
  if (!value || !DOLLARS.test(value)) return null;
  const amount = Math.round(Number(value) * 100);
  return amount <= MAX_PRICE ? amount : null;
}

/** `a,b` and repeated parameters → ['a', 'b'] */
const list = (values: string[]) => [
  ...new Set(
    values
      .flatMap((value) => value.split(','))
      .map((value) => value.trim())
      .filter((value) => value !== '' && value.length <= MAX_VALUE_LENGTH),
  ),
];

/** The `searchParams` of a page, as pairs like those of URLSearchParams and FormData. */
export const paramPairs = (
  params: Record<string, string | string[] | undefined>,
): [string, string][] =>
  Object.entries(params).flatMap(([name, value]) =>
    [value ?? []].flat().map((one): [string, string] => [name, one]),
  );

/** Leaves out whatever makes no sense: an old or mistyped address still shows results. */
export function parseFilters(pairs: Iterable<readonly [string, unknown]>): SearchFilters {
  const values = new Map<string, string[]>();
  for (const [name, value] of pairs) {
    if (typeof value === 'string') values.set(name, [...(values.get(name) ?? []), value.trim()]);
  }
  const first = (name: string) => values.get(name)?.[0];
  const chosen = list(values.get('condition') ?? []);
  const attrs = [...values].flatMap(([name, raw]): [string, string[]][] => {
    const key = ATTRIBUTE.exec(name)?.[1];
    const wanted = list(raw).slice(0, MAX_VALUES);
    return key && wanted.length > 0 ? [[key, wanted]] : [];
  });
  const priceMin = cents(first('price_min'));
  const priceMax = cents(first('price_max'));
  const isTurned = priceMin !== null && priceMax !== null && priceMin > priceMax;
  return {
    q: (first('q') ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, MAX_WORDS),
    category: slug(first('category')),
    city: slug(first('city')),
    district: slug(first('district')),
    priceMin: isTurned ? priceMax : priceMin,
    priceMax: isTurned ? priceMin : priceMax,
    conditions: CONDITIONS.filter((condition) => chosen.includes(condition)),
    attrs: Object.fromEntries(attrs),
    sort: SORTS.find((sort) => sort === first('sort')) ?? null,
  };
}

/** Always in the same order, and without what is not chosen: one address for one search. */
export function toSearchParams(filters: SearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  const add = (name: string, value: string | null) => {
    if (value) params.set(name, value);
  };
  const dollars = (amount: number | null) => (amount === null ? null : String(amount / 100));
  add('q', filters.q);
  add('category', filters.category);
  add('city', filters.city);
  add('district', filters.district);
  add('price_min', dollars(filters.priceMin));
  add('price_max', dollars(filters.priceMax));
  add('condition', filters.conditions.join(','));
  for (const key of Object.keys(filters.attrs).sort()) {
    add(`attrs[${key}]`, [...(filters.attrs[key] ?? [])].sort().join(','));
  }
  add('sort', filters.sort);
  return params;
}

export function searchHref(locale: string, filters: Partial<SearchFilters>): string {
  const query = toSearchParams({ ...NO_FILTERS, ...filters }).toString();
  return `/${locale}/search${query === '' ? '' : `?${query}`}`;
}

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
