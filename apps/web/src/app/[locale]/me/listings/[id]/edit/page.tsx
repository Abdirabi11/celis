import { LockIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { z } from 'zod';

import type { ListingDetail } from '@celis/contracts';

import { buttonClass, EmptyState } from '@/components/ui';
import type { ServerListing, StartWith } from '@/lib/selling/start';
import { SellPage } from '@/server/sell-flow';
import { getOwnListing } from '@/server/user';

import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sell');
  return { title: t('editTitle'), robots: { index: false } };
}

/** What the API lets a seller do with a listing in this status. */
const KIND = {
  draft: 'draft',
  active: 'edit',
  rejected: 'copy',
  expired: 'copy',
  pending_review: null,
  sold: null,
  removed: null,
} as const satisfies Record<
  ListingDetail['status'],
  Exclude<StartWith, { kind: 'new' }>['kind'] | null
>;

export default async function EditPage({ params }: PageProps<'/[locale]/me/listings/[id]/edit'>) {
  const id = z.uuid().safeParse((await params).id).data;
  const listing = id === undefined ? null : await getOwnListing(id);
  if (!listing) notFound();
  const kind = KIND[listing.status];
  if (kind === null) {
    const [locale, t] = await Promise.all([getLocale(), getTranslations('sell')]);
    return (
      <EmptyState icon={<LockIcon />} title={t('lockedTitle')} text={t('lockedText')}>
        <Link href={`/${locale}/me/listings`} className={buttonClass()}>
          {t('myListings')}
        </Link>
      </EmptyState>
    );
  }
  return <SellPage listing={{ kind, listing: toServerListing(listing) }} />;
}

const toServerListing = (listing: ListingDetail): ServerListing => ({
  id: listing.id,
  updatedAt: listing.updatedAt,
  title: listing.title,
  description: listing.description,
  priceMinor: listing.priceMinor,
  isFree: listing.isFree,
  isNegotiable: listing.isNegotiable,
  condition: listing.condition,
  categoryId: listing.category.id,
  cityId: listing.city.id,
  districtId: listing.district?.id ?? null,
  landmarkText: listing.landmarkText,
  attributes: listing.attributes,
  call: listing.contactPrefs.call,
  whatsapp: listing.contactPrefs.whatsapp,
  photos: listing.photos.map(({ mediaId, variants }) => ({ mediaId, url: variants.card.url })),
});
