'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, buttonClass, FormError } from '@/components/ui';
import { goTo, postJson, PostError } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

import { ConsentForm } from './consent-form';

import type { Consent, Versions } from './consent-form';

/**
 * Signs in with the token behind the `#` of the address, which no server log ever sees. Waits for a
 * tap: programs that check links in emails open them, and must not use them up.
 */
export function EmailLinkForm({ versions }: { versions: Versions }) {
  const t = useTranslations('login');
  const locale = useLocale();
  const { submit, isPending, error, setError } = useSubmit();
  const [needsConsent, setNeedsConsent] = useState(false);

  const verify = (consent?: Consent) => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    if (!/^[\w-]{64}$/.test(token)) {
      setError('MAGIC_LINK_INVALID');
      return;
    }
    submit(async () => {
      try {
        await postJson('/api/auth/email/verify', { token, ...(consent ? { consent } : {}) });
      } catch (reason) {
        // A new account. The link is still good.
        if (!consent && reason instanceof PostError && reason.code === 'CONSENT_REQUIRED') {
          setNeedsConsent(true);
          return;
        }
        throw reason;
      }
      goTo(`/${locale}/account`);
    });
  };

  if (needsConsent) {
    return (
      <ConsentForm versions={versions} isPending={isPending} error={error} onAccept={verify} />
    );
  }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">{t('linkTitle')}</h1>
        <p className="mt-1 text-ink-muted">{t('linkText')}</p>
      </div>
      <FormError text={error} />
      <Button
        className="w-full"
        disabled={isPending}
        onClick={() => {
          verify();
        }}
      >
        {t('continue')}
      </Button>
      {error && (
        <a href={`/${locale}/login`} className={buttonClass('outline', 'w-full')}>
          {t('newLink')}
        </a>
      )}
    </div>
  );
}
