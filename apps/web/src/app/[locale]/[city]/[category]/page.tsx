import { PackageOpenIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { categoryPath } from '@celis/contracts/catalog';
import type { Locale } from '@celis/i18n';

import { Breadcrumbs } from '@/components/browse/breadcrumbs';
import { ChipLink } from '@/components/browse/chip-link';
import { ListingFeed } from '@/components/browse/listing-feed';
import { LowDataSwitch } from '@/components/browse/low-data-switch';
import { EmptyState } from '@/components/ui';
import { NO_FILTERS, searchHref } from '@/lib/search-url';
import { getCatalog } from '@/server/catalog';
import { findListings } from '@/server/listings';
import { absoluteUrl, alternates, breadcrumbList, itemList, jsonLd } from '@/server/seo';

import type { Metadata } from 'next';

/** Made when first asked for (a build knows no API), then again at most every 5 minutes. */
export const revalidate = 300;
export const generateStaticParams = () => [];

type Props = PageProps<'/[locale]/[city]/[category]'>;

/** Once for the head and the page. */
const load = cache(async (locale: Locale, citySlug: string, categorySlug: string) => {
  const { categories, cities } = await getCatalog(locale);
  const city = cities.find(({ slug }) => slug === citySlug);
  const path = categoryPath(categories, categorySlug);
  const category = path.at(-1);
  if (!city || !category) return null;
  const filters = { ...NO_FILTERS, city: city.slug, category: category.slug };
  const results = await findListings(locale, filters, { keepFor: revalidate });
  return { city, path, category, filters, results };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city: citySlug, category: categorySlug } = await params;
  const locale = await getLocale();
  const found = await load(locale, citySlug, categorySlug);
  if (!found) return {};
  const t = await getTranslations('landing');
  const names = { city: found.city.name, category: found.category.name };
  return {
    title: t('title', names),
    description: t('description', names),
    alternates: alternates(locale, `/${citySlug}/${categorySlug}`),
    // An empty page is no use in search results. It is not in the sitemap either.
    ...(found.results.cards.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function LandingPage({ params }: Props) {
  const { city: citySlug, category: categorySlug } = await params;
  const locale = await getLocale();
  const found = await load(locale, citySlug, categorySlug);
  if (!found) notFound();
  const { city, path, category, filters, results } = found;
  const [t, browse, common] = await Promise.all([
    getTranslations('landing'),
    getTranslations('browse'),
    getTranslations('common'),
  ]);
  const names = { city: city.name, category: category.name };
  const title = t('title', names);
  const crumbs = [
    { name: common('home'), href: `/${locale}` },
    ...path.map(({ slug, name }) => ({ name, href: `/${locale}/${city.slug}/${slug}` })),
  ];
  const structured = jsonLd({
    '@graph': [
      breadcrumbList(crumbs.map(({ name, href }) => ({ name, url: absoluteUrl(href) }))),
      itemList(
        title,
        results.cards.map((card) => ({ name: card.title, url: absoluteUrl(card.href) })),
      ),
    ],
  });
  return (
    <div className="space-y-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structured }} />
      <Breadcrumbs label={browse('path')} items={crumbs} />
      <div>
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="mt-1 text-ink-muted">{t('intro', names)}</p>
      </div>
      {category.children.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {category.children.map(({ slug, name }) => (
            <li key={slug}>
              <ChipLink href={`/${locale}/${city.slug}/${slug}`}>{name}</ChipLink>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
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
        <ListingFeed first={results} filters={filters} titleAs="h2" />
      )}
    </div>
  );
}
