import { HeartIcon } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { ListingCard } from '@/components/browse/listing-card';
import { buttonClass, EmptyState } from '@/components/ui';
import { toCard } from '@/server/listings';
import { callApi } from '@/server/user';

import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('favorites');
  return { title: t('title'), robots: { index: false } };
}

/** The service worker keeps the first page for times without a connection. */
export default async function FavoritesPage({ searchParams }: PageProps<'/[locale]/me/favorites'>) {
  const locale = await getLocale();
  const { cursor } = await searchParams;
  const [t, browse, common, { listings, nextCursor }] = await Promise.all([
    getTranslations('favorites'),
    getTranslations('browse'),
    getTranslations('common'),
    callApi('GET /v1/me/favorites', {
      query: { locale, ...(typeof cursor === 'string' ? { cursor } : {}) },
    }),
  ]);
  const context = { locale, free: browse('free'), withCity: true };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      {listings.length === 0 ? (
        <EmptyState icon={<HeartIcon />} title={t('emptyTitle')} text={t('emptyText')}>
          <Link href={`/${locale}`} prefetch={false} className={buttonClass()}>
            {common('home')}
          </Link>
        </EmptyState>
      ) : (
        <ul
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
          data-testid="favorites"
        >
          {listings.map((listing) => (
            <li key={listing.id} className="relative">
              <ListingCard
                card={toCard(listing, context)}
                showPhoto={browse('showPhoto')}
                titleAs="h2"
              />
              {listing.status === 'sold' && (
                <p className="absolute start-2 top-2 rounded-full bg-warning-soft px-3 py-1 text-sm font-medium text-warning-soft-text">
                  {t('sold')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {nextCursor && (
        <Link
          href={`/${locale}/me/favorites?cursor=${encodeURIComponent(nextCursor)}`}
          prefetch={false}
          className={buttonClass('outline', 'w-full')}
        >
          {t('more')}
        </Link>
      )}
    </div>
  );
}
