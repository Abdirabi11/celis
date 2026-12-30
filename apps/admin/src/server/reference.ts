import type { CelisClient } from '@celis/api-client';
import type { Category } from '@celis/contracts';
import type { AdminLocale } from '@celis/i18n/admin';

export interface Option {
  id: string;
  /** With the names above it: "Electronics › Phones". */
  name: string;
}
export interface Reference {
  cities: Option[];
  categories: Option[];
  districts: Option[];
  attributes: Record<string, Category['attributes']>;
}

const KEPT_MS = 5 * 60 * 1000;
const kept = new Map<AdminLocale, { loaded: Promise<Reference>; until: number }>();

/** Names of categories and places. Public data that hardly changes, so it is kept for a while. */
export function getReference(api: CelisClient, locale: AdminLocale): Promise<Reference> {
  const known = kept.get(locale);
  if (known && known.until > Date.now()) return known.loaded;
  const loaded = load(api, locale);
  kept.set(locale, { loaded, until: Date.now() + KEPT_MS });
  loaded.catch(() => kept.delete(locale));
  return loaded;
}

/** After a change by this app. Other instances follow within the time above. */
export const forgetReference = (): void => {
  kept.clear();
};

async function load(api: CelisClient, locale: AdminLocale): Promise<Reference> {
  const query = { locale };
  const [{ regions }, { categories }] = await Promise.all([
    api.request('GET /v1/locations', { query }),
    api.request('GET /v1/categories', { query }),
  ]);
  const cities = regions.flatMap((region) => region.cities);
  const reference: Reference = {
    cities: cities.map(({ id, name }) => ({ id, name })),
    districts: cities.flatMap((city) => city.districts.map(({ id, name }) => ({ id, name }))),
    categories: [],
    attributes: {},
  };
  const add = (branch: Category[], above: string) => {
    for (const category of branch) {
      const name = above + category.name;
      reference.categories.push({ id: category.id, name });
      reference.attributes[category.id] = category.attributes;
      add(category.children, `${name} › `);
    }
  };
  add(categories, '');
  return reference;
}

export const namesOf = (options: Option[]): Record<string, string> =>
  Object.fromEntries(options.map(({ id, name }) => [id, name]));
