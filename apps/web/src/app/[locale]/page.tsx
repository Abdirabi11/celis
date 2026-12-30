import { PackageOpenIcon } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { safetyTips } from '@celis/i18n';

import { buttonClass, EmptyState } from '@/components/ui';

export default async function HomePage() {
  const locale = await getLocale();
  const t = await getTranslations('home');
  return (
    <div className="space-y-8">
      <section className="rounded-lg bg-primary-soft px-5 py-8 text-primary-soft-text">
        <h1 className="text-2xl font-bold text-balance">{t('title')}</h1>
        <p className="mt-2 max-w-prose">{t('text')}</p>
        <Link href={`/${locale}/post`} className={buttonClass('primary', 'mt-5')}>
          {t('post')}
        </Link>
      </section>
      <EmptyState icon={<PackageOpenIcon />} title={t('emptyTitle')} text={t('emptyText')} />
      <section>
        <h2 className="text-lg font-semibold">{t('safety')}</h2>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          {safetyTips(locale).map(({ id, text }) => (
            <li key={id}>{text}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
