import { WORKER_SCRIPT } from '@/lib/pwa/worker';

export const dynamic = 'force-static';

/** At the root, because a service worker only sees the pages below its own address. */
export const GET = () =>
  new Response(WORKER_SCRIPT, {
    // Browsers look for a new one at every visit; without a change it costs one small answer.
    headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' },
  });
