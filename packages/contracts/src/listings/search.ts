import { z } from 'zod';

import { LocaleSchema } from '../auth.js';

import { LISTING_CONDITIONS, LISTING_RULES } from './listings.js';

export const SEARCH_SORTS = ['newest', 'price_asc', 'price_desc', 'relevance'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export const SEARCH_PAGE_SIZE = 20;

const ATTRIBUTE_PARAM = /^attrs\[([A-Za-z0-9_]{1,64})\]$/;

/** `a,b` or a repeated parameter → ['a', 'b'] */
const list = z.union([z.string(), z.array(z.string())]).transform((value) => [
  ...new Set(
    [value]
      .flat()
      .flatMap((part) => part.split(','))
      .map((part) => part.trim())
      .filter((part) => part !== ''),
  ),
]);

/** An ID, or the slug that web addresses use. */
export const idOrSlug = z.string().regex(/^[A-Za-z0-9-]{1,100}$/, 'must be an ID or a slug');
const price = z.coerce.number().int().nonnegative().max(LISTING_RULES.maxPriceMinor);

/**
 * Collects `attrs[brand]=samsung` parameters into `attrs`, and drops empty
 * parameters: `?q=&category=` means "no filter".
 */
function readParameters(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const query: Record<string, unknown> = {};
  const attrs: [string, unknown][] = [];
  for (const [name, value] of Object.entries(raw)) {
    if (value === '' || name === 'attrs') continue;
    const key = ATTRIBUTE_PARAM.exec(name)?.[1];
    if (key === undefined) query[name] = value;
    else attrs.push([key, value]);
  }
  return { ...query, attrs: Object.fromEntries(attrs) };
}

/** Query of GET /v1/listings, as it arrives in the address. */
export const SearchListingsQuerySchema = z.preprocess(
  readParameters,
  z
    .object({
      q: z
        .string()
        .transform((q) => q.normalize('NFC').replace(/\s+/g, ' ').trim())
        .pipe(z.string().max(100))
        .optional(),
      /** Includes everything below it. */
      category: idOrSlug.optional(),
      city: idOrSlug.optional(),
      /** A slug needs `city` too: district slugs repeat between cities. */
      district: idOrSlug.optional(),
      /** US cents, like every price in the API. */
      price_min: price.optional(),
      price_max: price.optional(),
      condition: list.pipe(z.array(z.enum(LISTING_CONDITIONS))).optional(),
      /** `attrs[key]=value`; several values separated by commas mean "one of these". */
      attrs: z.record(z.string(), list.pipe(z.array(z.string().max(200)).max(20))).default({}),
      /** Default: `relevance` with `q`, otherwise `newest`. */
      sort: z.enum(SEARCH_SORTS).optional(),
      cursor: z.string().max(500).optional(),
      limit: z.coerce.number().int().min(1).max(50).default(SEARCH_PAGE_SIZE),
      /** The only shape so far. */
      fields: z.literal('card').default('card'),
      facets: z
        .enum(['0', '1', 'true', 'false'])
        .default('0')
        .transform((value) => value === '1' || value === 'true'),
      /** Language of place names in the cards. */
      locale: LocaleSchema.default('so').catch('so'),
    })
    .refine(
      ({ price_min: min, price_max: max }) => min === undefined || max === undefined || min <= max,
      { path: ['price_max'], error: 'must not be lower than price_min' },
    ),
);
export type SearchListingsQuery = z.infer<typeof SearchListingsQuerySchema>;

/** What a feed needs to draw one listing, and nothing else (blueprint §1.4). */
export const ListingCardSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    priceMinor: z.number().int().nonnegative(),
    currency: z.string().length(3),
    /** Names in the requested language. */
    city: z.string(),
    district: z.string().nullable(),
    /** 400 px wide, WebP, at most 25 KB. */
    image: z.url().nullable(),
    blurhash: z.string().nullable(),
    publishedAt: z.iso.datetime(),
  })
  .meta({ id: 'ListingCard' });
export type ListingCard = z.infer<typeof ListingCardSchema>;

const counts = <T extends z.ZodType>(value: T) =>
  z.array(z.object({ value, count: z.number().int().positive() }));

/**
 * How many results each filter value would give. A filter does not narrow its
 * own counts: with brand=samsung, the other brands are still counted.
 */
export const SearchFacetsSchema = z
  .object({
    /** IDs of the level below the chosen category (top level without one). */
    categories: counts(z.uuid()),
    cities: counts(z.uuid()),
    /** Only when a city is chosen. */
    districts: counts(z.uuid()),
    conditions: counts(z.enum(LISTING_CONDITIONS)),
    /** null when nothing was found. */
    price: z.object({ min: z.number(), max: z.number() }).nullable(),
    /** Filterable attributes of the chosen category; empty without one. */
    attributes: z.record(z.string(), counts(z.string())),
  })
  .meta({ id: 'SearchFacets' });
export type SearchFacets = z.infer<typeof SearchFacetsSchema>;

export const SearchListingsResponseSchema = z
  .object({
    listings: z.array(ListingCardSchema),
    nextCursor: z.string().nullable(),
    /** Approximate number of results. Only on the first page. */
    total: z.number().int().nonnegative().nullable(),
    /** null unless asked for with `facets=1`, and while `degraded`. */
    facets: SearchFacetsSchema.nullable(),
    /** The search engine is down: simple title search, no facets, no total. */
    degraded: z.boolean(),
  })
  .meta({ id: 'SearchListingsResponse' });
export type SearchListingsResponse = z.infer<typeof SearchListingsResponseSchema>;

// ── GET /v1/users/:id/listings ───────────────────────────────────────────────

export const SellerListingsQuerySchema = z.object({
  /** `nextCursor` of the previous page. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(SEARCH_PAGE_SIZE),
  /** Language of place names in the cards. */
  locale: LocaleSchema.default('so').catch('so'),
});
export type SellerListingsQuery = z.infer<typeof SellerListingsQuerySchema>;

export const SellerListingsSchema = z
  .object({ listings: z.array(ListingCardSchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'SellerListings' });
export type SellerListings = z.infer<typeof SellerListingsSchema>;
