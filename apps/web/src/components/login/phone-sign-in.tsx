'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { formatPhone, parsePhone } from '@celis/contracts/phone';

import { Button, FormError, inputClass } from '@/components/ui';
import { isolate } from '@/lib/isolate';
import { operatorHint } from '@/lib/phone';
import { goTo, postJson, PostError } from '@/lib/post';
import { useSubmit } from '@/lib/use-submit';

import { ConsentForm } from './consent-form';
import { ResendButton } from './resend-button';
import { useSending } from './use-sending';

import type { Consent, Versions } from './consent-form';

type Step = 'phone' | 'code' | 'consent';

export function PhoneSignIn({
  next,
  versions,
  onStart,
}: {
  next: string;
  versions: Versions;
  onStart: (isStart: boolean) => void;
}) {
  const t = useTranslations('login');
  const locale = useLocale();
  const id = useId();
  const { submit, isPending, error, setError } = useSubmit();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const { sent, request } = useSending();

  const parsed = parsePhone(phone);
  const operator = operatorHint(phone);
  const go = (to: Step) => {
    setStep(to);
    setError(null);
    onStart(to === 'phone');
  };

  const send = () => {
    if (!parsed.ok) {
      setError('INVALID_PHONE');
      return;
    }
    submit(async () => {
      await request('/api/auth/otp/request', { phone: parsed.e164, locale });
      setCode('');
      go('code');
    });
  };
  const verify = (consent?: Consent) => {
    if (!parsed.ok) return;
    submit(async () => {
      try {
        await postJson('/api/auth/otp/verify', {
          phone: parsed.e164,
          code,
          ...(consent ? { consent } : {}),
        });
      } catch (reason) {
        // A new account. The code is still good.
        if (!consent && reason instanceof PostError && reason.code === 'CONSENT_REQUIRED') {
          go('consent');
          return;
        }
        // Wrong or too late: back to where a new code can be asked for.
        if (consent && reason instanceof PostError && reason.code.startsWith('OTP_')) go('code');
        throw reason;
      }
      goTo(next);
    });
  };

  if (step === 'consent') {
    return (
      <ConsentForm versions={versions} isPending={isPending} error={error} onAccept={verify} />
    );
  }
  if (step === 'code') {
    return (
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (/^\d{6}$/.test(code)) verify();
          else setError('INVALID_CODE');
        }}
      >
        <div>
          <h1 className="text-xl font-bold">{t('codeTitle')}</h1>
          <p className="mt-1 text-ink-muted">
            {t('codeSent', { phone: isolate(parsed.ok ? formatPhone(parsed.e164) : '', 'ltr') })}
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-code`} className="font-medium">
            {t('code')}
          </label>
          <input
            id={`${id}-code`}
            // Whoever gets here has just asked for the code.
            autoFocus
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className={`${inputClass} text-center text-xl tracking-[0.5em]`}
            aria-invalid={error !== null}
            aria-describedby={`${id}-error`}
            value={code}
            onChange={(event) => {
              setCode(toDigits(event.target.value));
            }}
          />
          <FormError id={`${id}-error`} text={error} />
        </div>
        <Button type="submit" className="w-full" disabled={isPending}>
          {t('continue')}
        </Button>
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="link"
            onClick={() => {
              go('phone');
            }}
          >
            {t('change')}
          </Button>
          <ResendButton
            key={sent?.at}
            label={t('resend')}
            waitSec={sent?.waitSec ?? 0}
            disabled={isPending}
            onClick={send}
          />
        </div>
      </form>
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
        <label htmlFor={`${id}-phone`} className="font-medium">
          {t('phone')}
        </label>
        {/* Numbers are written from left to right in Arabic too. */}
        <div dir="ltr" className="flex">
          <span className="flex h-12 items-center rounded-s-md border border-e-0 border-line-strong bg-background px-3 font-medium">
            +252
          </span>
          <input
            id={`${id}-phone`}
            type="tel"
            autoComplete="tel"
            maxLength={24}
            className="h-12 w-full min-w-0 rounded-e-md border border-line-strong bg-surface px-3 text-lg aria-invalid:border-danger"
            aria-invalid={error !== null}
            aria-describedby={`${id}-hint ${id}-error`}
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
            }}
          />
        </div>
        <p id={`${id}-hint`} className="min-h-10 text-sm text-ink-muted">
          {operator ? (
            <span className="font-medium text-success">{t('operator', { operator })}</span>
          ) : (
            t('phoneHint')
          )}
        </p>
        <FormError id={`${id}-error`} text={error} />
      </div>
      <Button type="submit" className="w-full" disabled={isPending}>
        {t('sendCode')}
      </Button>
    </form>
  );
}

/** Arabic keyboards type their own digits. */
const toDigits = (text: string) =>
  text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/\D/g, '');
