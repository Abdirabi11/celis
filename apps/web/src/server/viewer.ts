import 'server-only';

import { cookies, headers } from 'next/headers';

import { readSession } from './session';

/** Who asks for a public page that looks different for somebody signed in. The proxy has renewed
 * the tokens (`readsSession` in lib/paths.ts). */
export async function currentViewer() {
  return {
    session: await readSession(await cookies()),
    forwardedFor: (await headers()).get('x-forwarded-for'),
  };
}
