'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { isolate } from '@celis/i18n/locales';

import { Button, FormError } from '@/components/ui';

/** The versions of the documents that this page links to. */
export interface Versions {
  termsVersion: string;
  privacyVersion: string;
}
export type Consent = Versions;

const DOCUMENTS = [
  { name: 'terms', version: 'termsVersion' },
  { name: 'privacy', version: 'privacyVersion' },
] as const;

/** Before an account is created (Data Protection Act 2023): both boxes, neither ticked ahead. */
export function ConsentForm({
  versions,
  isPending,
  error,
  onAccept,
}: {
  versions: Versions;
  isPending: boolean;
  error: string | null;
  onAccept: (consent: Consent) => void;
}) {
  const t = useTranslations('consent');
  const locale = useLocale();
  const [accepted, setAccepted] = useState({ terms: false, privacy: false });
  const [isMissing, setIsMissing] = useState(false);
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const isComplete = accepted.terms && accepted.privacy;
        setIsMissing(!isComplete);
        if (isComplete) onAccept(versions);
      }}
    >
      <div>
        <h1 className="text-xl font-bold">{t('title')}</h1>
        <p className="mt-1 text-ink-muted">{t('text')}</p>
      </div>
      {DOCUMENTS.map(({ name, version }) => (
        <label key={name} className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-6 shrink-0 accent-primary"
            checked={accepted[name]}
            onChange={(event) => {
              setAccepted({ ...accepted, [name]: event.target.checked });
            }}
          />
          <span>
            {t.rich(name, {
              version: isolate(versions[version], 'ltr'),
              // In a new tab: the code would be lost here.
              link: (text) => (
                <a
                  href={`/${locale}/${name}`}
                  target="_blank"
                  rel="noopener"
                  className="font-medium text-primary underline underline-offset-4"
                >
                  {text}
                </a>
              ),
            })}
          </span>
        </label>
      ))}
      <FormError text={isMissing ? t('needed') : error} />
      <Button type="submit" className="w-full" disabled={isPending}>
        {t('accept')}
      </Button>
    </form>
  );
}
