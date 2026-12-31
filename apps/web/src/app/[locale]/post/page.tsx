import { getTranslations } from 'next-intl/server';

import { SellPage } from '@/server/sell-flow';

import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sell');
  return { title: t('title'), robots: { index: false } };
}

export default function PostPage() {
  return <SellPage />;
}
