'use client';

import { useEffect } from 'react';

import { postJson } from '@/lib/post';

/** Counts the view. From the browser, so that link previews and search engines do not count. */
export function ViewBeacon({ listingId }: { listingId: string }) {
  useEffect(() => {
    postJson(`/api/listings/${listingId}/view`).catch(() => {
      // Nobody waits for it.
    });
  }, [listingId]);
  return null;
}
