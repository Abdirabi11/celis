import type { Listing } from '../listings/listings.js';
import type { SearchFilters } from '../listings/search-filters.js';
import type { AttributeSchema } from './attribute-schema.js';
import type { Category } from './categories.js';
import type { City } from './locations.js';

// What apps do with the answers of GET /v1/categories and /v1/locations. Without Zod: see
// search-filters.ts.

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
export function fitToCatalog(
  filters: SearchFilters,
  catalog: { categories: readonly Category[]; cities: readonly City[] },
): SearchFilters {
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

/** The attributes that have a value, as label and text, in the order of the category. */
export function attributeRows(
  schemas: readonly AttributeSchema[],
  values: Listing['attributes'],
  words: { yes: string; no: string; list: { format: (items: string[]) => string } },
): { key: string; label: string; text: string }[] {
  const textOf = (schema: AttributeSchema, value: unknown): string => {
    switch (schema.type) {
      case 'enum':
      case 'multi_enum':
        return words.list.format(
          [value].flat().flatMap((one) => {
            // Options that an admin removed since.
            const label = schema.options.find((option) => option.value === one)?.label;
            return label === undefined ? [] : [label];
          }),
        );
      case 'bool':
        return typeof value === 'boolean' ? words[value ? 'yes' : 'no'] : '';
      default:
        return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    }
  };
  return schemas.flatMap((schema) => {
    const text = textOf(schema, values[schema.key]);
    if (text === '') return [];
    // Options have it in their label: "128 GB", "1 TB".
    const hasOwnUnit = schema.type === 'int' || schema.type === 'decimal' || schema.type === 'text';
    const unit = schema.unit && hasOwnUnit ? ` ${schema.unit}` : '';
    return [{ key: schema.key, label: schema.label, text: text + unit }];
  });
}
