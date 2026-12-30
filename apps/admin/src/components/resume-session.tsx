'use client';

import { useEffect } from 'react';

import { loadPage } from '@/lib/navigate';

/**
 * Whoever follows a link from another site (a chat, a ticket) lands on the sign-in page even
 * when signed in: browsers leave out SameSite=strict cookies there. Requests from this page
 * have them, so it can go on to the page that was asked for.
 */
export function ResumeSession({ next }: { next: string }) {
  useEffect(() => {
    fetch('/api/auth/session')
      .then((response) => response.json() as Promise<{ signedIn: boolean }>)
      .then(({ signedIn }) => {
        if (signedIn) loadPage(next);
      })
      .catch(() => undefined);
  }, [next]);
  return null;
}
