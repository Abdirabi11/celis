'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';

import { errorText, useMessages } from '@/components/messages';
import { PostError } from '@/lib/post';

/**
 * Sends a change of the settings, then loads the page's data again. `isPending` lasts until
 * the new data is there. After a conflict it is loaded too: the page was out of date.
 */
export function useChange() {
  const router = useRouter();
  const messages = useMessages();
  const [isPending, startTransition] = useTransition();
  const change = (
    send: () => Promise<unknown>,
    {
      done,
      onDone,
      onError,
    }: {
      done?: string;
      onDone?: (answer: unknown) => void;
      /** true: it was dealt with, no message. */
      onError?: (error: PostError) => boolean;
    } = {},
  ) => {
    if (isPending) return;
    startTransition(async () => {
      try {
        const answer = await send();
        if (done !== undefined) toast.success(done, { description: messages.done.audit });
        onDone?.(answer);
        router.refresh();
      } catch (error) {
        if (error instanceof PostError && onError?.(error)) return;
        toast.error(errorText(messages, error));
        if (error instanceof PostError && error.code === 'CONFLICT') router.refresh();
      }
    });
  };
  return { change, isPending };
}
