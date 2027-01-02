import type { Schemas } from '@celis/api-client';
import type { ListingCondition, SavedSearchQuery } from '@celis/contracts';
import { categoryPath, filterableAttributes } from '@celis/contracts/catalog';
import { NO_FILTERS } from '@celis/contracts/search-filters';
import type { SearchFilters } from '@celis/contracts/search-filters';

import { formatPrice } from '../lib/price';

import type { useTranslations } from 'use-intl';

export interface Catalog {
  categories: Schemas['Category'][];
  /** Launch cities first. */
  cities: Schemas['City'][];
}

// ── Changing one thing ───────────────────────────────────────────────────────

/** Other categories have other attributes. */
export const withCategory = (filters: SearchFilters, category: string | null): SearchFilters => ({
  ...filters,
  category,
  attrs: {},
});

/** Districts belong to a city. */
export const withCity = (filters: SearchFilters, city: string | null): SearchFilters => ({
  ...filters,
  city,
  district: null,
});

const toggled = <T>(values: readonly T[], value: T): T[] =>
  values.includes(value) ? values.filter((other) => other !== value) : [...values, value];

export const toggleCondition = (
  filters: SearchFilters,
  condition: ListingCondition,
): SearchFilters => ({ ...filters, conditions: toggled(filters.conditions, condition) });

export function toggleAttribute(filters: SearchFilters, key: string, value: string): SearchFilters {
  const { [key]: before = [], ...others } = filters.attrs;
  const values = toggled(before, value);
  return { ...filters, attrs: values.length > 0 ? { ...others, [key]: values } : others };
}

// ── Prices ───────────────────────────────────────────────────────────────────

/** What the API accepts at most, in cents. */
const MAX_PRICE = 10_000_000;

/** "12.5" → 1250. null for nothing, and for what is no price. */
export function toCents(typed: string): number | null {
  const text = typed.trim().replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents <= MAX_PRICE ? cents : null;
}

export const toDollars = (cents: number | null) => (cents === null ? '' : String(cents / 100));

/** The API refuses a lowest price above the highest. */
export function inOrder(filters: SearchFilters): SearchFilters {
  const { priceMin, priceMax } = filters;
  if (priceMin === null || priceMax === null || priceMin <= priceMax) return filters;
  return { ...filters, priceMin: priceMax, priceMax: priceMin };
}

// ── What is chosen ───────────────────────────────────────────────────────────

export interface ChosenFilter {
  name: string;
  /** The search without it. */
  without: SearchFilters;
}

type Translate = ReturnType<typeof useTranslations<never>>;

/** Everything that narrows the results, apart from the words: those stand in the search field. */
export function chosenFilters(
  filters: SearchFilters,
  { categories, cities }: Catalog,
  t: Translate,
): ChosenFilter[] {
  const category = categoryPath(categories, filters.category).at(-1);
  const city = cities.find(({ slug }) => slug === filters.city);
  const district = city?.districts.find(({ slug }) => slug === filters.district);
  const { priceMin, priceMax } = filters;
  return [
    ...(category ? [{ name: category.name, without: withCategory(filters, null) }] : []),
    ...(city ? [{ name: city.name, without: withCity(filters, null) }] : []),
    ...(district ? [{ name: district.name, without: { ...filters, district: null } }] : []),
    ...(priceMin === null
      ? []
      : [
          {
            name: t('search.priceFrom', { price: formatPrice(priceMin) }),
            without: { ...filters, priceMin: null },
          },
        ]),
    ...(priceMax === null
      ? []
      : [
          {
            name: t('search.priceTo', { price: formatPrice(priceMax) }),
            without: { ...filters, priceMax: null },
          },
        ]),
    ...filters.conditions.map((condition) => ({
      name: t(`conditions.${condition}`),
      without: toggleCondition(filters, condition),
    })),
    ...filterableAttributes(category).flatMap((attribute) =>
      (filters.attrs[attribute.key] ?? []).map((value) => ({
        name:
          attribute.type === 'bool'
            ? `${attribute.label}: ${valueLabel(attribute, value, t)}`
            : valueLabel(attribute, value, t),
        without: toggleAttribute(filters, attribute.key, value),
      })),
    ),
  ];
}

export function valueLabel(
  attribute: Schemas['Category']['attributes'][number],
  value: string,
  t: Translate,
): string {
  switch (attribute.type) {
    case 'bool':
      return t(value === 'true' ? 'search.yes' : 'search.no');
    case 'enum':
    case 'multi_enum':
      return attribute.options.find((option) => option.value === value)?.label ?? value;
    default:
      return attribute.unit ? `${value} ${attribute.unit}` : value;
  }
}

// ── Saved searches ───────────────────────────────────────────────────────────

/** null: nothing to save, because the API wants at least one filter. */
export function toSavedQuery(filters: SearchFilters): SavedSearchQuery | null {
  const { q, category, city, district, priceMin, priceMax, conditions, attrs, sort } = filters;
  const query: SavedSearchQuery = {
    ...(q === '' ? {} : { q }),
    ...(category === null ? {} : { category }),
    ...(city === null ? {} : { city }),
    ...(district === null ? {} : { district }),
    ...(priceMin === null ? {} : { price_min: priceMin }),
    ...(priceMax === null ? {} : { price_max: priceMax }),
    ...(conditions.length === 0 ? {} : { condition: conditions }),
    ...(Object.keys(attrs).length === 0 ? {} : { attrs }),
  };
  if (Object.keys(query).length === 0) return null;
  return sort === null ? query : { ...query, sort };
}

export const fromSavedQuery = (query: SavedSearchQuery): SearchFilters => ({
  ...NO_FILTERS,
  q: query.q ?? '',
  category: query.category ?? null,
  city: query.city ?? null,
  district: query.district ?? null,
  priceMin: query.price_min ?? null,
  priceMax: query.price_max ?? null,
  conditions: query.condition ?? [],
  attrs: query.attrs ?? {},
  sort: query.sort ?? null,
});
