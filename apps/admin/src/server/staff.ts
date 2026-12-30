import 'server-only';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { ApiError } from '@celis/api-client';
import type { CelisClient, OperationName, RequestArguments, ResponseOf } from '@celis/api-client';

import { hasRole, roleForPath } from '@/lib/access';
import type { SectionPath } from '@/lib/access';

import { createApi, describeError } from './api';
import { readSeen, readSession, stateOf } from './session';

import type { Session } from './session';

/** The signed-in staff member, for the frame around the pages. Redirects everybody else. */
export const requireStaff = cache(async (): Promise<Session> => {
  const jar = await cookies();
  const session = await readSession(jar);
  const state = stateOf(session, session && (await readSeen(jar, session)));
  if (!session || state === 'none' || state === 'idle') redirect('/login');
  if (state === 'two-factor') redirect('/login/two-factor');
  return session;
});

/**
 * First line of every page. The proxy has checked the same before; this holds even if a
 * request gets around it, or the frame of an earlier page is reused.
 */
export async function openSection(path: SectionPath): Promise<Session> {
  const session = await requireStaff();
  if (!hasRole(session.user.role, roleForPath(path))) redirect('/forbidden');
  return session;
}

const SESSION_OVER = new Set(['UNAUTHENTICATED', 'ACCOUNT_BANNED', 'ACCOUNT_SUSPENDED']);

/**
 * Calls the API as the signed-in staff member, from a page.
 * Other errors go to the error boundary (error.tsx), which offers to try again.
 */
export function callApi<N extends OperationName>(
  operation: N,
  ...args: RequestArguments<N>
): Promise<ResponseOf<N>> {
  return withApi(operation, (api) => api.request(operation, ...args));
}

/** The same for several calls that belong together. `name` is for the log. */
export async function withApi<T>(name: string, run: (api: CelisClient) => Promise<T>): Promise<T> {
  const { deviceId, accessToken } = await requireStaff();
  const forwardedFor = (await headers()).get('x-forwarded-for');
  try {
    return await run(createApi({ deviceId, forwardedFor, accessToken }));
  } catch (error) {
    if (error instanceof ApiError) {
      if (SESSION_OVER.has(error.code)) redirect('/login?reason=expired');
      if (error.code === 'TWO_FACTOR_REQUIRED') redirect('/login/two-factor');
    }
    console.error('API request failed', { operation: name, ...describeError(error) });
    throw error;
  }
}
