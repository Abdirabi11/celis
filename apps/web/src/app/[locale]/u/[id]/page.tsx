import { PackageOpenIcon } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { z } from 'zod';

import { ApiError } from '@celis/api-client';

import { ListingCard } from '@/components/browse/listing-card';
import { SellerSummary } from '@/components/listing/seller-summary';
import { buttonClass, Card, EmptyState } from '@/components/ui';
import { createApi } from '@/server/api';
import { toCard } from '@/server/listings';
import { currentViewer } from '@/server/viewer';

import type { Metadata } from 'next';

type Props = PageProps<'/[locale]/u/[id]'>;

const Id = z.uuid();
const PAGE_SIZE = 20;

/** Once for the head and the page. null: nobody, or not for this person. */
const load = cache(async (id: string, cursor: string | undefined) => {
  if (!Id.safeParse(id).success) return null;
  const locale = await getLocale();
  const { session, forwardedFor } = await currentViewer();
  const read = async (withSession: boolean) => {
    const api = createApi({ forwardedFor, ...(withSession && session ? session : {}) });
    const [seller, page] = await Promise.all([
      api.request('GET /v1/users/{id}', { path: { id } }),
      api.request('GET /v1/users/{id}/listings', {
        path: { id },
        query: { locale, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      }),
    ]);
    return { seller, page };
  };
  try {
    return await read(true).catch((error: unknown) => {
      // The session is over: like everybody else.
      if (session && error instanceof ApiError && [401, 403].includes(error.status)) {
        return read(false);
      }
      throw error;
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
});

const cursorOf = async (searchParams: Props['searchParams']) =>
  Id.safeParse((await searchParams).cursor).data;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const found = await load((await params).id, await cursorOf(searchParams));
  if (!found) return {};
  const t = await getTranslations('seller');
  // People did not ask to be found by name.
  return { title: found.seller.displayName ?? t('nameless'), robots: { index: false } };
}

export default async function SellerPage({ params, searchParams }: Props) {
  const { id } = await params;
  const found = await load(id, await cursorOf(searchParams));
  if (!found) notFound();
  const { seller, page } = found;
  const locale = await getLocale();
  const t = await getTranslations();
  const cards = page.listings.map((listing) =>
    toCard(listing, { locale, free: t('browse.free'), withCity: true }),
  );
  return (
    <div className="space-y-6">
      <Card>
        <SellerSummary seller={seller} as="h1" />
      </Card>
      {cards.length === 0 ? (
        <EmptyState
          icon={<PackageOpenIcon />}
          title={t('seller.emptyTitle')}
          text={t('seller.online', { count: 0 })}
        />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {cards.map((card) => (
            <li key={card.id}>
              <ListingCard card={card} showPhoto={t('browse.showPhoto')} titleAs="h2" />
            </li>
          ))}
        </ul>
      )}
      {page.nextCursor !== null && (
        <p className="text-center">
          <a
            href={`/${locale}/u/${id}?cursor=${page.nextCursor}`}
            className={buttonClass('outline')}
          >
            {t('browse.more')}
          </a>
        </p>
      )}
    </div>
  );
}
