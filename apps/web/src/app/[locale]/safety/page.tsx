import { getLocale, getTranslations } from 'next-intl/server';

import { safetyTips } from '@celis/i18n';

import type { Metadata } from 'next';

/** A CDN asks again: after an update the scripts have other names. */
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('nav');
  return { title: t('safety') };
}

export default async function SafetyPage() {
  const locale = await getLocale();
  const t = await getTranslations('nav');
  return (
    <article className="mx-auto max-w-prose">
      <h1 className="text-2xl font-bold">{t('safety')}</h1>
      <ol className="mt-4 list-decimal space-y-3 ps-6 text-lg">
        {safetyTips(locale).map(({ id, text }) => (
          <li key={id}>{text}</li>
        ))}
      </ol>
    </article>
  );
}
