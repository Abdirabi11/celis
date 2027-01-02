import { SearchXIcon, SlidersHorizontalIcon } from 'lucide-react';
import { headers } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';

import { categoryPath, fitToCatalog } from '@celis/contracts/catalog';

import { ChipLink } from '@/components/browse/chip-link';
import { chosenFilters, ChosenFilters } from '@/components/browse/chosen-filters';
import { FilterFields } from '@/components/browse/filter-fields';
import { FilterForm } from '@/components/browse/filter-form';
import { ListingFeed } from '@/components/browse/listing-feed';
import { LowDataSwitch } from '@/components/browse/low-data-switch';
import { buttonClass, EmptyState } from '@/components/ui';
import { paramPairs, parseFilters, searchHref } from '@/lib/search-url';
import { getCatalog } from '@/server/catalog';
import { findListings } from '@/server/listings';

import type { Metadata } from 'next';

const FORM_ID = 'filters';

type Props = PageProps<'/[locale]/search'>;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getTranslations('search');
  const { q } = parseFilters(paramPairs(await searchParams));
  return {
    title: q === '' ? t('title') : t('titleWords', { words: q }),
    // Endless combinations: search engines get the pages of cities and categories instead.
    robots: { index: false },
  };
}

export default async function SearchPage({ searchParams }: Props) {
  const locale = await getLocale();
  const pairs = paramPairs(await searchParams);
  const catalog = await getCatalog(locale);
  const filters = fitToCatalog(parseFilters(pairs), catalog);
  // Only links for browsers without scripts have one.
  const cursor = pairs.find(([name]) => name === 'cursor')?.[1];
  const [t, browse, results, chosen] = await Promise.all([
    getTranslations('search'),
    getTranslations('browse'),
    findListings(locale, filters, {
      facets: true,
      forwardedFor: (await headers()).get('x-forwarded-for'),
      ...(cursor ? { cursor } : {}),
    }),
    chosenFilters(filters, catalog),
  ]);

  const path = categoryPath(catalog.categories, filters.category);
  const category = path.at(-1);
  const counts = new Map(results.facets?.categories.map(({ value, count }) => [value, count]));
  const below = (category?.children ?? catalog.categories).filter(
    ({ id }) => !results.facets || counts.has(id),
  );
  // Other categories have other attributes.
  const inCategory = (slug: string | null) =>
    searchHref(locale, { ...filters, category: slug, attrs: {} });
  const numbers = new Intl.NumberFormat(locale, { numberingSystem: 'latn' });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h1 className="text-xl font-bold">
          {filters.q === ''
            ? (category?.name ?? t('title'))
            : t('titleWords', { words: filters.q })}
        </h1>
        {results.total !== null && (
          <p role="status" data-testid="total" className="text-sm text-ink-muted">
            {t('count', { count: results.total })}
          </p>
        )}
      </div>

      <nav aria-label={t('category')} className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-2">
          {category && (
            <li>
              <ChipLink href={inCategory(null)}>{t('allCategories')}</ChipLink>
            </li>
          )}
          {path.slice(0, -1).map(({ slug, name }) => (
            <li key={slug}>
              <ChipLink href={inCategory(slug)}>{name}</ChipLink>
            </li>
          ))}
          {below.map(({ id, slug, name }) => (
            <li key={slug}>
              <ChipLink href={inCategory(slug)}>
                {name}
                {counts.has(id) && (
                  <span className="text-ink-muted">{numbers.format(counts.get(id) ?? 0)}</span>
                )}
              </ChipLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          popoverTarget={FORM_ID}
          className={buttonClass('outline', 'md:!hidden')}
        >
          <SlidersHorizontalIcon aria-hidden className="size-5" />
          {chosen.length === 0 ? t('filters') : t('filtersCount', { count: chosen.length })}
        </button>
        <LowDataSwitch label={browse('lowData')} hint={browse('lowDataHint')} />
      </div>
      <ChosenFilters chosen={chosen} filters={filters} />

      <div className="gap-6 md:grid md:grid-cols-[16rem_1fr] md:items-start">
        <FilterForm
          id={FORM_ID}
          locale={locale}
          current={searchHref(locale, filters)}
          apply={t('apply')}
        >
          <FilterFields
            formId={FORM_ID}
            filters={filters}
            catalog={catalog}
            facets={results.facets}
          />
        </FilterForm>
        {results.cards.length === 0 ? (
          <EmptyState icon={<SearchXIcon />} title={t('emptyTitle')} text={t('emptyText')} />
        ) : (
          <ListingFeed first={results} filters={filters} titleAs="h2" />
        )}
      </div>
    </div>
  );
}
