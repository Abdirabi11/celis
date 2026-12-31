import 'server-only';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';

import { ApiError } from '@celis/api-client';
import type { OperationName, RequestArguments, ResponseOf } from '@celis/api-client';
import type { ListingDetail } from '@celis/contracts';

import { createApi, describeError } from './api';
import { SESSION_OVER } from './route';
import { readSession } from './session';

/** Calls the API as the signed-in user, from a page. Sends visitors to the sign-in page. */
export async function callApi<N extends OperationName>(
  operation: N,
  ...args: RequestArguments<N>
): Promise<ResponseOf<N>> {
  const session = await readSession(await cookies());
  const login = `/${await getLocale()}/login`;
  if (!session) redirect(login);
  const { deviceId, accessToken } = session;
  const forwardedFor = (await headers()).get('x-forwarded-for');
  try {
    return await createApi({ deviceId, forwardedFor, accessToken }).request(operation, ...args);
  } catch (error) {
    if (error instanceof ApiError && SESSION_OVER.has(error.code)) {
      redirect(`${login}?reason=expired`);
    }
    // Nothing is broken; the page decides what to show.
    if (error instanceof ApiError && error.status === 404) throw error;
    // The error page offers to try again.
    console.error('API request failed', { operation, ...describeError(error) });
    throw error;
  }
}

/** Once per page, however many parts ask. */
export const getMe = cache(() => callApi('GET /v1/me'));

/** One of the user's own listings, whatever its status. null: there is none. */
export async function getOwnListing(id: string): Promise<ListingDetail | null> {
  try {
    const listing = await callApi('GET /v1/listings/{id}', { path: { id } });
    return listing.owner ? listing : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
