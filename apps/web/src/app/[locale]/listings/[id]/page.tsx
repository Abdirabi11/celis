import { ImageIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { EmptyState } from '@/components/ui';

import type { Metadata } from 'next';

export const metadata: Metadata = { robots: { index: false } };

/** Holds the address, which messages and the sitemap use, until the real page is built. */
export default async function ListingPage() {
  const t = await getTranslations('soon');
  return <EmptyState icon={<ImageIcon />} title={t('listingTitle')} text={t('listingText')} />;
}
