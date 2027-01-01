import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import { LANGUAGE_NAMES } from '@celis/i18n/app';

import { LanguageLinks } from './language-links';

export function Footer() {
  const t = useTranslations('nav');
  const locale = useLocale();
  return (
    // The space below is for the bar of small screens.
    <footer className="border-t bg-surface pb-20 md:pb-0">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 py-4 text-sm">
        <ul className="flex flex-wrap gap-x-5">
          {(['terms', 'privacy', 'safety'] as const).map((page) => (
            <li key={page}>
              <Link
                href={`/${locale}/${page}`}
                prefetch={false}
                className="inline-flex min-h-tap min-w-tap items-center justify-center underline-offset-4 hover:underline"
              >
                {t(page)}
              </Link>
            </li>
          ))}
        </ul>
        <nav aria-label={t('language')}>
          <LanguageLinks locale={locale} names={LANGUAGE_NAMES} />
        </nav>
      </div>
    </footer>
  );
}
