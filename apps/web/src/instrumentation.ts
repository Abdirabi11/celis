import { captureError } from './lib/monitoring';

import type { Instrumentation } from 'next';

/** Runs once when the server starts: a wrong setting stops it here, not at the first sign-in. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { getConfig } = await import('./server/config');
  getConfig();
}

/** Errors of pages, route handlers and the proxy. Next.js writes them to the log itself. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  captureError(error, {
    source: 'server',
    // Without the search: people type names and numbers there.
    path: request.path.split('?')[0],
    route: context.routePath,
  });
};
