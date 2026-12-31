import { PackageOpenIcon } from 'lucide-react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { connection } from 'next/server';
import { getLocale, getTranslations } from 'next-intl/server';

import { CategoryIcon } from '@/components/browse/category-icon';
import { CitySelect } from '@/components/browse/city-select';
import { LinkPending } from '@/components/browse/link-pending';
import { ListingFeed } from '@/components/browse/listing-feed';
import { LowDataSwitch } from '@/components/browse/low-data-switch';
import { EmptyState } from '@/components/ui';
import { CITY_COOKIE } from '@/lib/preferences';
import { NO_FILTERS, searchHref } from '@/lib/search-url';
import { getCatalog } from '@/server/catalog';
import { findListings } from '@/server/listings';
import { alternates } from '@/server/seo';

import type { Metadata } from 'next';

/** Seconds that everybody in a city sees the same first page. */
const KEEP = 60;

export async function generateMetadata(): Promise<Metadata> {
  // Never while building: a build knows neither the API nor the address of the website.
  await connection();
  return { alternates: alternates(await getLocale(), '') };
}

export default async function HomePage({ searchParams }: PageProps<'/[locale]'>) {
  await connection();
  const locale = await getLocale();
  const { categories, cities } = await getCatalog(locale);
  const wanted = [(await searchParams).city, (await cookies()).get(CITY_COOKIE)?.value];
  const city =
    wanted.map((slug) => cities.find((known) => known.slug === slug)).find(Boolean) ??
    // Launch cities are first: Mogadishu.
    cities[0];
  if (!city) throw new Error('The API has no cities');
  const filters = { ...NO_FILTERS, city: city.slug };
  const [t, browse, results] = await Promise.all([
    getTranslations('home'),
    getTranslations('browse'),
    findListings(locale, filters, { keepFor: KEEP }),
  ]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-balance">{t('title')}</h1>
        <div className="w-full sm:w-60">
          <CitySelect
            path={`/${locale}`}
            city={city.slug}
            cities={cities.map(({ slug, name }) => ({ slug, name }))}
            label={t('city')}
            submit={t('chooseCity')}
          />
        </div>
      </div>

      <nav aria-label={t('categories')}>
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {categories.map(({ slug, name, icon }) => (
            <li key={slug}>
              <Link
                href={`/${locale}/${city.slug}/${slug}`}
                prefetch={false}
                className="relative flex h-full flex-col items-center gap-1 rounded-md bg-primary-soft px-1 py-2 text-center text-xs font-medium text-primary-soft-text"
              >
                <CategoryIcon name={icon} className="size-6" />
                {name}
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="recent" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="recent" className="text-lg font-semibold">
            {t('recent', { city: city.name })}
          </h2>
          <Link
            href={searchHref(locale, filters)}
            prefetch={false}
            className="inline-flex min-h-tap items-center text-primary underline underline-offset-4"
          >
            {browse('seeAll')}
          </Link>
          <LowDataSwitch label={browse('lowData')} hint={browse('lowDataHint')} />
        </div>
        {results.cards.length === 0 ? (
          <EmptyState icon={<PackageOpenIcon />} title={t('emptyTitle')} text={t('emptyText')} />
        ) : (
          <ListingFeed first={results} filters={filters} />
        )}
      </section>
    </div>
  );
}
