import { CloudOffIcon } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { buttonClass, EmptyState } from '@/components/ui';

import type { Metadata } from 'next';

export const revalidate = 3600;
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('pwa');
  return { title: t('offlineTitle'), robots: { index: false } };
}

/** Shown by the service worker in place of a page that cannot be loaded, at the address of that page. */
export default async function OfflinePage() {
  const locale = await getLocale();
  const t = await getTranslations();
  return (
    <EmptyState icon={<CloudOffIcon />} title={t('pwa.offlineTitle')} text={t('pwa.offlineText')}>
      <div className="flex flex-wrap justify-center gap-2">
        {/* An empty address is the page that was asked for. */}
        <a href="" className={buttonClass()}>
          {t('common.retry')}
        </a>
        <Link href={`/${locale}`} prefetch={false} className={buttonClass('outline')}>
          {t('common.home')}
        </Link>
        <Link href={`/${locale}/me/favorites`} prefetch={false} className={buttonClass('outline')}>
          {t('favorites.title')}
        </Link>
      </div>
    </EmptyState>
  );
}
