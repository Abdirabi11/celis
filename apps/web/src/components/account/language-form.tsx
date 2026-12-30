'use client';

import { CheckIcon } from 'lucide-react';

import { LOCALES } from '@celis/i18n/locales';
import type { Locale } from '@celis/i18n/locales';

import { Button, FormError } from '@/components/ui';
import { goTo, postJson } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

/** Changes the language of the account and of the website together. */
export function LanguageForm({
  label,
  names,
  chosen,
}: {
  label: string;
  names: Record<Locale, string>;
  /** null: the account has another language than this page. */
  chosen: Locale | null;
}) {
  const { submit, isPending, error } = useSubmit();
  return (
    <div role="group" aria-label={label} className="space-y-3">
      {LOCALES.map((locale) => (
        <Button
          key={locale}
          variant="outline"
          lang={locale}
          className="w-full"
          aria-pressed={locale === chosen}
          disabled={isPending}
          onClick={() => {
            submit(async () => {
              await postJson('/api/account/profile', { locale });
              goTo(`/${locale}/account/language`);
            });
          }}
        >
          {names[locale]}
          {locale === chosen && <CheckIcon aria-hidden className="size-5 text-success" />}
        </Button>
      ))}
      <FormError text={error} />
    </div>
  );
}
