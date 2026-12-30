import { CirclePlusIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { EmptyState } from '@/components/ui';

import type { Metadata } from 'next';

export const metadata: Metadata = { robots: { index: false } };

/** Holds the address until the real page is built. */
export default async function PostPage() {
  const t = await getTranslations('soon');
  return <EmptyState icon={<CirclePlusIcon />} title={t('postTitle')} text={t('postText')} />;
}
