import type { AttributeSchema, Category, City } from '@celis/contracts';

/** What the forms need to know about a category. */
export interface SellCategory {
  id: string;
  name: string;
  icon: string | null;
  maxPriceMinor: number | null;
  attributes: AttributeSchema[];
  children: SellCategory[];
}
export interface SellCity {
  id: string;
  name: string;
  districts: { id: string; name: string }[];
}

export interface SellCatalog {
  categories: SellCategory[];
  cities: SellCity[];
  /** One that takes listings: without others below it. */
  category: (id: string) => SellCategory | undefined;
  /** From the top one down to this one. */
  pathTo: (id: string) => SellCategory[];
}

const toCategory = (category: Category): SellCategory => ({
  id: category.id,
  name: category.name,
  icon: category.icon,
  maxPriceMinor: category.maxPriceMinor,
  attributes: category.attributes,
  children: category.children.map(toCategory),
});

/** The part of the catalog that is sent to the browser. Listings are accepted in launch cities only. */
export const toSellData = (categories: Category[], cities: City[]) => ({
  categories: categories.map(toCategory),
  cities: cities
    .filter(({ isLaunchCity }) => isLaunchCity)
    .map(({ id, name, districts }) => ({
      id,
      name,
      districts: districts.map((district) => ({ id: district.id, name: district.name })),
    })),
});

export function makeCatalog(categories: SellCategory[], cities: SellCity[]): SellCatalog {
  const paths = new Map<string, SellCategory[]>();
  const walk = (list: SellCategory[], above: SellCategory[]) => {
    for (const category of list) {
      paths.set(category.id, [...above, category]);
      walk(category.children, [...above, category]);
    }
  };
  walk(categories, []);
  const pathTo = (id: string) => paths.get(id) ?? [];
  return {
    categories,
    cities,
    pathTo,
    category: (id) =>
      pathTo(id)
        .filter(({ children }) => children.length === 0)
        .at(-1),
  };
}
