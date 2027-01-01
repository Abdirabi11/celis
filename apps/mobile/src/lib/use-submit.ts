import { useRef, useState } from 'react';
import { useTranslations } from 'use-intl';

import { ApiError, NetworkError } from '@celis/api-client';
import { APP_MESSAGES } from '@celis/i18n/app';

/** A code of the API, or one of ours with a text in `codes`. */
export function errorCode(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  return error instanceof NetworkError ? 'SERVICE_UNAVAILABLE' : 'fallback';
}

type KnownCode = keyof (typeof APP_MESSAGES)['so']['codes'];
const isKnown = (code: string): code is KnownCode => Object.hasOwn(APP_MESSAGES.so.codes, code);

/** One task at a time, with the text of its error. */
export function useSubmit() {
  const t = useTranslations('codes');
  const [isPending, setIsPending] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const isRunning = useRef(false);

  const submit = (task: () => Promise<void>) => {
    // State comes too late for a double tap.
    if (isRunning.current) return;
    isRunning.current = true;
    setIsPending(true);
    setCode(null);
    task()
      .catch((error: unknown) => {
        setCode(errorCode(error));
      })
      .finally(() => {
        isRunning.current = false;
        setIsPending(false);
      });
  };
  return {
    submit,
    isPending,
    error: code === null ? undefined : t(isKnown(code) ? code : 'fallback'),
    setError: setCode,
  };
}
