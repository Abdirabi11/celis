import { Injectable } from '@nestjs/common';
import { Meilisearch } from 'meilisearch';

import { LISTING_CONDITIONS } from '@celis/contracts';
import type { ListingCondition, SearchFacets } from '@celis/contracts';

import { InjectConfig } from '../../../config/config.module.js';
import { InjectMeili } from '../../../infra/search/search.module.js';
import { MAX_RELEVANCE_RESULTS } from '../index-settings/index-settings.js';

import { filterableAttributes } from './resolve-search.js';
import { cutPage, relevancePosition } from './search-page.js';

import type { AppConfig } from '../../../config/env.js';
import type { ListingDocument } from '../listing-document.js';
import type { Catalog } from '../search-catalog.js';
import type { ResolvedSearch, VisitorSearch } from './resolve-search.js';
import type { SearchHit, SearchPage } from './search-page.js';
import type { MultiSearchQuery } from 'meilisearch';

/** Then the fallback answers. Normal searches take a few milliseconds. */
const TIMEOUT_MS = 1_500;

const CARD_FIELDS = [
  'id',
  'title',
  'price_minor',
  'currency',
  'city_id',
  'district_id',
  'image',
  'blurhash',
  'published_at',
  'rank_at',
] as const satisfies (keyof ListingDocument)[];
type CardDocument = Pick<ListingDocument, (typeof CARD_FIELDS)[number]>;

/** Filters by the facet they belong to. */
export type FilterGroups = Map<string, string>;

function literal(value: string | number | boolean): string {
  return typeof value === 'string'
    ? `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    : String(value);
}

const oneOf = (field: string, values: readonly (string | number | boolean)[]) =>
  `${field} IN [${values.map(literal).join(', ')}]`;

/** What the visitor chose. */
export function filterGroups(search: ResolvedSearch): FilterGroups {
  const groups: FilterGroups = new Map();
  if (search.category) groups.set('category', `category_ids = ${literal(search.category.id)}`);
  if (search.cityId !== null) groups.set('city', `city_id = ${literal(search.cityId)}`);
  if (search.districtId !== null) {
    groups.set('district', `district_id = ${literal(search.districtId)}`);
  }
  const price = [
    ...(search.priceMin === null ? [] : [`price_minor >= ${String(search.priceMin)}`]),
    ...(search.priceMax === null ? [] : [`price_minor <= ${String(search.priceMax)}`]),
  ];
  if (price.length > 0) groups.set('price', price.join(' AND '));
  if (search.conditions.length > 0) groups.set('condition', oneOf('condition', search.conditions));
  for (const { key, values } of search.attributes) {
    groups.set(`attr_${key}`, oneOf(`attr_${key}`, values));
  }
  return groups;
}

const ORDER = {
  newest: { field: 'rank_at', direction: 'desc' },
  price_asc: { field: 'price_minor', direction: 'asc' },
  price_desc: { field: 'price_minor', direction: 'desc' },
} as const;

/** Sorting and the start of the page. The ID decides between equal values. */
export function pageParameters(
  search: ResolvedSearch,
  now: number,
): { sort: string[]; offset: number; filter: string[] } {
  if (search.sort === 'relevance') {
    const { offset, onlineAt } = relevancePosition(search, now);
    return { sort: [], offset, filter: [`rank_at <= ${String(onlineAt)}`] };
  }
  const { field, direction } = ORDER[search.sort];
  const beyond = direction === 'desc' ? '<' : '>';
  const { after } = search;
  return {
    sort: [`${field}:${direction}`, `id:${direction}`],
    offset: 0,
    filter:
      after && 'k' in after
        ? [
            `(${field} ${beyond} ${String(after.k)} OR (${field} = ${String(after.k)} AND id ${beyond} ${literal(after.id)}))`,
          ]
        : [],
  };
}

/** The main search engine. */
@Injectable()
export class MeiliListingSearch {
  private readonly index: string;

  constructor(
    @InjectMeili() private readonly meili: Meilisearch,
    @InjectConfig() config: AppConfig,
  ) {
    this.index = config.meili.listingsIndex;
  }

  async search(search: VisitorSearch, catalog: Catalog): Promise<SearchPage> {
    const now = Date.now();
    const groups = filterGroups(search);
    const online = ['status = "active"', `expires_at > ${String(now)}`];
    if (search.hiddenSellerIds.length > 0) {
      online.push(`NOT ${oneOf('seller_id', search.hiddenSellerIds)}`);
    }
    const page = pageParameters(search, now);
    const words = {
      indexUid: this.index,
      q: search.q ?? '',
      // With another sort, a listing matching only one of the words could come first.
      matchingStrategy: search.sort === 'relevance' ? ('last' as const) : ('all' as const),
    };
    const limit = Math.min(search.limit + 1, MAX_RELEVANCE_RESULTS - page.offset);
    const queries: MultiSearchQuery[] = [
      {
        ...words,
        filter: [...online, ...groups.values(), ...page.filter],
        sort: page.sort,
        offset: page.offset,
        limit,
        attributesToRetrieve: [...CARD_FIELDS],
      },
    ];
    const facets = search.facets ? this.facetQueries(search, catalog, groups) : [];
    for (const { fields, without } of facets) {
      const others = [...groups]
        .filter(([group]) => !without.includes(group))
        .map(([, filter]) => filter);
      queries.push({ ...words, filter: [...online, ...others], facets: fields, limit: 0 });
    }

    const { results } = await this.meili.multiSearch<{ queries: MultiSearchQuery[] }, CardDocument>(
      { queries },
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    const [first, ...facetResults] = results;
    if (!first) throw new Error('Meilisearch returned no result');
    return {
      ...cutPage(search, first.hits.map(toHit), now),
      total: search.after === null ? (first.estimatedTotalHits ?? null) : null,
      facets: search.facets ? readFacets(facetResults, facets, search, catalog) : null,
    };
  }

  /**
   * One query counts everything that has no filter. Each filtered facet gets its
   * own, without that filter, so its other choices keep their numbers. The
   * category is the exception: there the levels below are counted.
   */
  private facetQueries(
    search: ResolvedSearch,
    catalog: Catalog,
    groups: FilterGroups,
  ): FacetQuery[] {
    const fields = new Map([
      ['city', 'city_id'],
      ['condition', 'condition'],
      ['price', 'price_minor'],
      ...(search.cityId === null ? [] : ([['district', 'district_id']] as const)),
      ...(search.category
        ? [...filterableAttributes(catalog, search.category).keys()].map(
            (key) => [`attr_${key}`, `attr_${key}`] as const,
          )
        : []),
    ]);
    const free = [...fields].filter(([group]) => !groups.has(group)).map(([, field]) => field);
    return [
      { fields: ['category_ids', ...free], without: [] },
      ...[...fields]
        .filter(([group]) => groups.has(group))
        .map(([group, field]) => ({
          fields: [field],
          // A district lies in one city, so it would hide all the other cities.
          without: group === 'city' ? ['city', 'district'] : [group],
        })),
    ];
  }
}

interface FacetQuery {
  fields: string[];
  /** The filters to leave out. */
  without: string[];
}

function toHit(document: CardDocument): SearchHit {
  return {
    id: document.id,
    title: document.title,
    priceMinor: document.price_minor,
    currency: document.currency,
    cityId: document.city_id,
    districtId: document.district_id,
    image: document.image,
    blurhash: document.blurhash,
    publishedAt: document.published_at,
    rankAt: document.rank_at,
  };
}

interface FacetResult {
  facetDistribution?: Record<string, Record<string, number>>;
  facetStats?: Record<string, { min: number; max: number }>;
}

export function readFacets(
  results: FacetResult[],
  queries: Pick<FacetQuery, 'fields'>[],
  search: Pick<ResolvedSearch, 'category'>,
  catalog: Catalog,
): SearchFacets {
  const counts = new Map<string, Record<string, number>>();
  let price: SearchFacets['price'] = null;
  for (const [i, { fields }] of queries.entries()) {
    const result = results[i];
    for (const field of fields) counts.set(field, result?.facetDistribution?.[field] ?? {});
    const stats = result?.facetStats?.price_minor;
    if (stats && fields.includes('price_minor')) price = { min: stats.min, max: stats.max };
  }
  /** Most results first. */
  const list = (field: string, keep: (value: string) => boolean = () => true) =>
    Object.entries(counts.get(field) ?? {})
      .filter(([value]) => keep(value))
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

  const level = new Set(
    search.category
      ? search.category.children
      : [...catalog.categories.values()].filter((c) => c.parentId === null).map((c) => c.id),
  );
  return {
    categories: list('category_ids', (id) => level.has(id)),
    cities: list('city_id'),
    districts: list('district_id'),
    conditions: list('condition', (value) =>
      (LISTING_CONDITIONS as readonly string[]).includes(value),
    ) as { value: ListingCondition; count: number }[],
    price,
    attributes: Object.fromEntries(
      [...counts.keys()]
        .filter((field) => field.startsWith('attr_'))
        .map((field) => [field.slice('attr_'.length), list(field)] as const)
        .filter(([, values]) => values.length > 0),
    ),
  };
}
