import { XIcon } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';

import { categoryPath, filterableAttributes } from '@celis/contracts/catalog';

import { searchHref } from '@/lib/search-url';
import type { SearchFilters } from '@/lib/search-url';
import type { Catalog } from '@/server/catalog';
import { formatPrice } from '@/server/format';

import { ChipLink } from './chip-link';

export interface ChosenFilter {
  name: string;
  /** The search without it. */
  without: SearchFilters;
}

/** What narrows the results, apart from words and category, which are above them anyway. */
export async function chosenFilters(
  filters: SearchFilters,
  catalog: Catalog,
): Promise<ChosenFilter[]> {
  const locale = await getLocale();
  const t = await getTranslations();
  const chosen: ChosenFilter[] = [];
  const add = (name: string, change: Partial<SearchFilters>) => {
    chosen.push({ name, without: { ...filters, ...change } });
  };
  const city = catalog.cities.find(({ slug }) => slug === filters.city);
  const district = city?.districts.find(({ slug }) => slug === filters.district);
  if (city) add(city.name, { city: null, district: null });
  if (district) add(district.name, { district: null });
  const price = (amount: number) => formatPrice(amount, 'USD', locale);
  if (filters.priceMin !== null) {
    add(t('search.priceFrom', { price: price(filters.priceMin) }), { priceMin: null });
  }
  if (filters.priceMax !== null) {
    add(t('search.priceTo', { price: price(filters.priceMax) }), { priceMax: null });
  }
  for (const condition of filters.conditions) {
    add(t(`conditions.${condition}`), {
      conditions: filters.conditions.filter((other) => other !== condition),
    });
  }
  const category = categoryPath(catalog.categories, filters.category).at(-1);
  for (const attribute of filterableAttributes(category)) {
    const values = filters.attrs[attribute.key] ?? [];
    for (const value of values) {
      const option =
        'options' in attribute ? attribute.options.find((o) => o.value === value) : undefined;
      const text =
        attribute.type === 'bool'
          ? `${attribute.label}: ${t(value === 'true' ? 'search.yes' : 'search.no')}`
          : (option?.label ?? `${value}${attribute.unit ? ` ${attribute.unit}` : ''}`);
      add(text, {
        attrs: { ...filters.attrs, [attribute.key]: values.filter((other) => other !== value) },
      });
    }
  }
  return chosen;
}

export async function ChosenFilters({
  chosen,
  filters,
}: {
  chosen: ChosenFilter[];
  filters: SearchFilters;
}) {
  const locale = await getLocale();
  const t = await getTranslations('search');
  if (chosen.length === 0) return null;
  const { q, category, sort } = filters;
  return (
    <ul aria-label={t('chosen')} className="flex flex-wrap gap-2">
      {chosen.map(({ name, without }) => (
        <li key={name}>
          <ChipLink href={searchHref(locale, without)} label={t('remove', { name })}>
            {name}
            <XIcon aria-hidden className="size-4" />
          </ChipLink>
        </li>
      ))}
      <li>
        <ChipLink href={searchHref(locale, { q, category, sort })}>{t('clear')}</ChipLink>
      </li>
    </ul>
  );
}
