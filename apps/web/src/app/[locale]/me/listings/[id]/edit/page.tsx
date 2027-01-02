import { LockIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { z } from 'zod';

import { START_KINDS, toServerListing } from '@celis/selling/start';

import { buttonClass, EmptyState } from '@/components/ui';
import { SellPage } from '@/server/sell-flow';
import { getOwnListing } from '@/server/user';

import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sell');
  return { title: t('editTitle'), robots: { index: false } };
}

export default async function EditPage({ params }: PageProps<'/[locale]/me/listings/[id]/edit'>) {
  const id = z.uuid().safeParse((await params).id).data;
  const listing = id === undefined ? null : await getOwnListing(id);
  if (!listing) notFound();
  const kind = START_KINDS[listing.status];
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
