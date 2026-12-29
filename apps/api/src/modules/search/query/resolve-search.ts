import type {
  ApiLocale,
  ListingCondition,
  SearchListingsQuery,
  SearchSort,
  ValidationIssue,
} from '@celis/contracts';

import { decodeCursor, searchFingerprint } from './cursor.js';

import type { Catalog, CatalogAttribute, CatalogCategory } from '../search-catalog.js';
import type { CursorPosition } from './cursor.js';

export interface AttributeFilter {
  key: string;
  values: (string | number | boolean)[];
  /** The attribute holds a list, and any of its entries may match. */
  isList: boolean;
}

/** A checked search: names became IDs, text became typed values. Both search engines take this. */
export interface ResolvedSearch {
  q: string | null;
  category: CatalogCategory | null;
  cityId: string | null;
  districtId: string | null;
  priceMin: number | null;
  priceMax: number | null;
  conditions: ListingCondition[];
  attributes: AttributeFilter[];
  sort: SearchSort;
  limit: number;
  after: CursorPosition | null;
  fingerprint: string;
  facets: boolean;
  locale: ApiLocale;
}

/** A search by somebody who may not see everything. */
export interface VisitorSearch extends ResolvedSearch {
  /** Sellers who blocked the visitor. */
  hiddenSellerIds: string[];
}

const byIdOrSlug = <T extends { id: string; slug: string }>(
  rows: ReadonlyMap<string, T>,
  wanted: string,
): T | undefined => rows.get(wanted) ?? [...rows.values()].find((row) => row.slug === wanted);

export function resolveSearch(
  query: SearchListingsQuery,
  catalog: Catalog,
): { search: ResolvedSearch } | { issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const fail = (path: string, message: string) => {
    issues.push({ path, message, code: 'custom' });
  };

  const category = query.category ? byIdOrSlug(catalog.categories, query.category) : undefined;
  if (query.category && !category) fail('category', 'is not a category');
  const city = query.city ? byIdOrSlug(catalog.cities, query.city) : undefined;
  if (query.city && !city) fail('city', 'is not a city');

  let districtId: string | null = null;
  if (query.district) {
    const byId = catalog.districts.get(query.district);
    const district =
      byId ??
      [...catalog.districts.values()].find(
        (row) => city !== undefined && row.cityId === city.id && row.slug === query.district,
      );
    if (!district) {
      fail('district', city ? 'is not a district of this city' : 'needs an ID, or a city as well');
    } else if (city && district.cityId !== city.id) {
      fail('district', 'is not a district of this city');
    } else {
      districtId = district.id;
    }
  }

  const known = filterableAttributes(catalog, category);
  const attributes: AttributeFilter[] = [];
  for (const [key, raw] of Object.entries(query.attrs)) {
    const definitions = known.get(key);
    if (!definitions) {
      fail(`attrs.${key}`, 'is not a filter of this category');
      continue;
    }
    const values = raw.map((text) =>
      definitions.map((definition) => readValue(definition, text)).find((v) => v !== undefined),
    );
    if (values.some((value) => value === undefined)) fail(`attrs.${key}`, 'is not a known value');
    const usable = values.filter((value) => value !== undefined);
    if (usable.length > 0) {
      attributes.push({
        key,
        values: usable,
        isList: definitions.some((definition) => definition.type === 'multi_enum'),
      });
    }
  }
  attributes.sort((a, b) => a.key.localeCompare(b.key));

  const q = query.q ? query.q : null;
  // Without words there is nothing to be relevant to.
  const sort = q === null && query.sort === 'relevance' ? 'newest' : query.sort;
  const filters = {
    q,
    category: category?.id ?? null,
    cityId: city?.id ?? null,
    districtId,
    priceMin: query.price_min ?? null,
    priceMax: query.price_max ?? null,
    conditions: [...(query.condition ?? [])].sort(),
    attributes,
    sort: sort ?? (q === null ? 'newest' : 'relevance'),
  };
  const fingerprint = searchFingerprint(filters);
  const after = query.cursor === undefined ? null : decodeCursor(fingerprint, query.cursor);
  if (after === undefined || (after && 'o' in after !== (filters.sort === 'relevance'))) {
    fail('cursor', 'does not belong to this search');
  }
  if (issues.length > 0) return { issues };
  return {
    search: {
      ...filters,
      category: category ?? null,
      after: after ?? null,
      fingerprint,
      limit: query.limit,
      facets: query.facets,
      locale: query.locale,
    },
  };
}

/** Filterable attributes of a category and everything below it, by key. */
export function filterableAttributes(
  catalog: Catalog,
  category: CatalogCategory | undefined | null,
): Map<string, CatalogAttribute[]> {
  const ids = category ? category.subtree : catalog.categories.keys();
  const attributes = new Map<string, CatalogAttribute[]>();
  for (const id of ids) {
    for (const attribute of catalog.categories.get(id)?.attributes ?? []) {
      attributes.set(attribute.key, [...(attributes.get(attribute.key) ?? []), attribute]);
    }
  }
  return attributes;
}

function readValue(
  { type, options }: CatalogAttribute,
  text: string,
): string | number | boolean | undefined {
  switch (type) {
    case 'enum':
    case 'multi_enum':
      return options.has(text) ? text : undefined;
    case 'bool':
      return text === 'true' ? true : text === 'false' ? false : undefined;
    case 'int':
    case 'decimal': {
      const value = Number(text);
      return Number.isFinite(value) ? value : undefined;
    }
    case 'text':
      return text;
  }
}
