import { useState } from 'react';

import { ApiError } from '@celis/api-client';
import { LEGAL_VERSIONS } from '@celis/contracts/legal-versions';
import { parsePhone } from '@celis/contracts/phone';

import { useLocaleSwitch } from '../i18n/provider';
import { signIn } from '../lib/account';
import { api } from '../lib/api';
import { useSubmit } from '../lib/use-submit';

import { CODE_LENGTH, listenForSms, useSmsCode } from './sms-code';

import type { Proof } from '../lib/account';

const DEFAULT_WAIT_SEC = 60;

/** When another message may be asked for. */
function useSending() {
  const [nextAt, setNextAt] = useState(0);
  const waitFor = (seconds: number) => {
    setNextAt(Date.now() + seconds * 1000);
  };
  /** Sends, and learns from the answer how long to wait. */
  const send = async (request: () => Promise<{ resendAfterSec: number }>) => {
    try {
      waitFor((await request()).resendAfterSec);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'RATE_LIMITED') {
        waitFor(error.retryAfterSec ?? DEFAULT_WAIT_SEC);
      }
      throw error;
    }
  };
  return { nextAt, send };
}

/** Signing in with a proof. A new account first has to accept the terms; the proof stays good. */
export function useProof(onDone: (isNameless: boolean) => void) {
  const { submit, isPending, error, setError } = useSubmit();
  const [waiting, setWaiting] = useState<Proof | null>(null);
  const [isOutdated, setIsOutdated] = useState(false);

  const verify = (proof: Proof, hasAccepted = false) => {
    setIsOutdated(false);
    submit(async () => {
      try {
        onDone(await signIn(proof, hasAccepted ? LEGAL_VERSIONS : undefined));
      } catch (reason) {
        if (reason instanceof ApiError && reason.code === 'CONSENT_REQUIRED') {
          // Still, after accepting: this app shows an older text than the API wants.
          setIsOutdated(hasAccepted);
          setWaiting(proof);
          return;
        }
        // Reading took too long, or it was wrong after all: back to where a new one can be had.
        setWaiting(null);
        throw reason;
      }
    });
  };
  return {
    verify,
    accept: () => {
      if (waiting) verify(waiting, true);
    },
    needsConsent: waiting !== null,
    isOutdated,
    isPending,
    error,
    setError,
  };
}

export function usePhoneSignIn(onDone: (isNameless: boolean) => void) {
  const { locale } = useLocaleSwitch();
  const proof = useProof(onDone);
  const sending = useSubmit();
  const { nextAt, send } = useSending();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  /** The number that the code went to. */
  const [sentTo, setSentTo] = useState<string | null>(null);

  const enterCode = (next: string) => {
    setCode(next);
    proof.setError(null);
    if (sentTo && next.length === CODE_LENGTH) proof.verify({ phone: sentTo, code: next });
  };
  useSmsCode(enterCode);

  return {
    step: proof.needsConsent ? 'consent' : sentTo ? 'code' : 'phone',
    phone,
    setPhone: (next: string) => {
      setPhone(next);
      sending.setError(null);
    },
    code,
    enterCode,
    sentTo,
    nextAt,
    sendCode: () => {
      const parsed = parsePhone(phone);
      if (!parsed.ok) {
        sending.setError('INVALID_PHONE');
        return;
      }
      sending.submit(async () => {
        setCode('');
        await listenForSms();
        await send(() =>
          api.request('POST /v1/auth/otp/request', {
            auth: false,
            body: { phone: parsed.e164, locale },
          }),
        );
        proof.setError(null);
        setSentTo(parsed.e164);
      });
    },
    changePhone: () => {
      setSentTo(null);
      setCode('');
      proof.setError(null);
      sending.setError(null);
    },
    accept: proof.accept,
    isOutdated: proof.isOutdated,
    isSending: sending.isPending,
    isVerifying: proof.isPending,
    error: proof.error ?? sending.error,
  } as const;
}

export function useEmailSignIn() {
  const { locale } = useLocaleSwitch();
  const { submit, isPending, error, setError } = useSubmit();
  const { nextAt, send } = useSending();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  return {
    email,
    setEmail: (next: string) => {
      setEmail(next);
      setError(null);
    },
    sentTo,
    nextAt,
    sendLink: () => {
      const address = email.trim();
      if (!/^\S+@\S+\.\S+$/.test(address)) {
        setError('INVALID_EMAIL');
        return;
      }
      submit(async () => {
        await send(() =>
          api.request('POST /v1/auth/email/magic-link', {
            auth: false,
            body: { email: address, locale },
          }),
        );
        setSentTo(address);
      });
    },
    changeEmail: () => {
      setSentTo(null);
      setError(null);
    },
    isPending,
    error,
  };
}
