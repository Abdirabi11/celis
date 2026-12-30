'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { PostError } from './post';

/** The text for an error code. Unknown codes get a general one. */
function useErrorText() {
  const t = useTranslations('codes');
  return (code: string) => {
    const known = code as Parameters<typeof t>[0];
    return t.has(known) ? t(known) : t('fallback');
  };
}

/** Runs a form's request: one at a time, with the error as text. */
export function useSubmit() {
  const errorText = useErrorText();
  const [code, setCode] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const submit = (action: () => Promise<void>) => {
    if (isPending) return;
    setCode(null);
    startTransition(async () => {
      try {
        await action();
      } catch (reason) {
        setCode(reason instanceof PostError ? reason.code : 'fallback');
      }
    });
  };
  return {
    submit,
    isPending,
    error: code === null ? null : errorText(code),
    /** An error that needs no request, or null to take it away. */
    setError: setCode,
  };
}
