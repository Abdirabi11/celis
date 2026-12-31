'use client';

import { useLinkStatus } from 'next/link';

/** Inside a link: a line that pulses while its page loads, so that a tap on a slow network is seen. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-1 rounded-full bg-primary motion-safe:animate-pulse"
    />
  ) : null;
}
