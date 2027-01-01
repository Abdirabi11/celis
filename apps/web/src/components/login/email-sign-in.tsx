'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { isolate } from '@celis/i18n/locales';

import { Button, FormError, inputClass } from '@/components/ui';
import { useSubmit } from '@/lib/use-submit';

import { ResendButton } from './resend-button';
import { useSending } from './use-sending';

export function EmailSignIn({ onStart }: { onStart: (isStart: boolean) => void }) {
  const t = useTranslations('login');
  const locale = useLocale();
  const id = useId();
  const { submit, isPending, error, setError } = useSubmit();
  const [email, setEmail] = useState('');
  const { sent, request, forget } = useSending();

  const send = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('INVALID_EMAIL');
      return;
    }
    submit(async () => {
      await request('/api/auth/email/request', { email, locale });
      onStart(false);
    });
  };

  if (sent) {
    return (
      <div className="space-y-5">
        <div role="status">
          <h1 className="text-xl font-bold">{t('linkSentTitle')}</h1>
          <p className="mt-1 text-ink-muted">
            {t('linkSentText', { email: isolate(email.trim(), 'ltr') })}
          </p>
        </div>
        <FormError text={error} />
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="link"
            onClick={() => {
              forget();
              setError(null);
              onStart(true);
            }}
          >
            {t('changeEmail')}
          </Button>
          <ResendButton
            key={sent.at}
            label={t('resendLink')}
            waitSec={sent.waitSec}
            disabled={isPending}
            onClick={send}
          />
        </div>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <h1 className="text-xl font-bold">{t('title')}</h1>
      <div className="space-y-1">
        <label htmlFor={`${id}-email`} className="font-medium">
          {t('email')}
        </label>
        <input
          id={`${id}-email`}
          type="email"
          dir="ltr"
          autoComplete="email"
          maxLength={254}
          className={inputClass}
          aria-invalid={error !== null}
          aria-describedby={`${id}-hint ${id}-error`}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <p id={`${id}-hint`} className="min-h-10 text-sm text-ink-muted">
          {t('emailHint')}
        </p>
        <FormError id={`${id}-error`} text={error} />
      </div>
      <Button type="submit" className="w-full" disabled={isPending}>
        {t('sendLink')}
      </Button>
    </form>
  );
}
