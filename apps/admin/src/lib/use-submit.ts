'use client';

import { useState, useTransition } from 'react';

import { errorText, useMessages } from '@/components/messages';

/** Runs a form's request: one at a time, with the error as text. */
export function useSubmit() {
  const messages = useMessages();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const submit = (action: () => Promise<void>) => {
    if (isPending) return;
    setError(null);
    startTransition(async () => {
      try {
        await action();
      } catch (reason) {
        setError(errorText(messages, reason));
      }
    });
  };
  return { submit, error, isPending };
}
