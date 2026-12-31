'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, buttonClass, FormError } from '@/components/ui';
import { postJson } from '@/lib/post';
import { forgetAllDrafts } from '@/lib/selling/store';
import { useSubmit } from '@/lib/use-submit';

export function DeleteForm() {
  const t = useTranslations('deletion');
  const common = useTranslations('common');
  const locale = useLocale();
  const { submit, isPending, error } = useSubmit();
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isMissing, setIsMissing] = useState(false);
  const [isDone, setIsDone] = useState(false);
  if (isDone) {
    return (
      <div role="status" className="space-y-3">
        <h2 className="text-lg font-semibold">{t('doneTitle')}</h2>
        <p>{t('doneText')}</p>
        {/* A new page load: nothing of the account stays in memory. */}
        <a href={`/${locale}`} className={buttonClass()}>
          {common('home')}
        </a>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setIsMissing(!isConfirmed);
        if (!isConfirmed) return;
        submit(async () => {
          await postJson('/api/account/delete', { confirmed: true });
          await forgetAllDrafts();
          setIsDone(true);
        });
      }}
    >
      <p className="font-medium">{t('text')}</p>
      <p className="text-ink-muted">{t('lost')}</p>
      <label className="flex min-h-tap items-center gap-3">
        <input
          type="checkbox"
          className="size-6 shrink-0 accent-danger"
          checked={isConfirmed}
          onChange={(event) => {
            setIsConfirmed(event.target.checked);
          }}
        />
        {t('confirm')}
      </label>
      <FormError text={isMissing && !isConfirmed ? t('confirmNeeded') : error} />
      <Button type="submit" variant="danger" disabled={isPending}>
        {t('action')}
      </Button>
    </form>
  );
}
