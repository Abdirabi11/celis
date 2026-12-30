import { useState } from 'react';

import { postJson, PostError } from '@/lib/post';

/** Longer waits (the limit for an hour or a day) are no countdown. */
const LONGEST_COUNTDOWN_SEC = 120;

/** Asks for a code or a link, and knows when the next one may be asked for. */
export function useSending() {
  const [sent, setSent] = useState<{ at: number; waitSec: number } | null>(null);
  const request = async (path: `/api/${string}`, body: object) => {
    try {
      const { resendAfterSec } = (await postJson(path, body)) as { resendAfterSec: number };
      setSent({ at: Date.now(), waitSec: resendAfterSec });
    } catch (reason) {
      // The API counts by the minutes of its clock, and may refuse a little longer than it said.
      const waitSec = reason instanceof PostError ? reason.retryAfterSec : undefined;
      if (waitSec !== undefined && waitSec <= LONGEST_COUNTDOWN_SEC) {
        setSent((before) => before && { at: Date.now(), waitSec });
      }
      throw reason;
    }
  };
  const forget = () => {
    setSent(null);
  };
  return { sent, request, forget };
}
