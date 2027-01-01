import { getTranslations } from 'next-intl/server';

import type { Locale } from '@celis/i18n';
import { LEGAL_DOCUMENTS } from '@celis/i18n/legal';
import { isolate } from '@celis/i18n/locales';

/** A legal document with the version that people accept when they sign up. */
export async function LegalPage({
  document,
  locale,
  version,
}: {
  document: keyof typeof LEGAL_DOCUMENTS;
  locale: Locale;
  version: string;
}) {
  const t = await getTranslations('legal');
  const { title, sections } = LEGAL_DOCUMENTS[document][locale];
  return (
    <article className="mx-auto max-w-prose space-y-6">
      <p className="rounded-md bg-warning-soft p-3 font-semibold text-warning-soft-text">
        {t('draftNotice')}
      </p>
      <header>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-ink-muted">
          {t('version', { version: isolate(version, 'ltr') })}
        </p>
      </header>
      {sections.map(({ heading, text }) => (
        <section key={heading}>
          <h2 className="text-lg font-semibold">{heading}</h2>
          <p className="mt-1">{text}</p>
        </section>
      ))}
    </article>
  );
}
