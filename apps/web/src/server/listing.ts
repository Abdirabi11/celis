import { ApiError } from '@celis/api-client';
import { ListingGoneSchema } from '@celis/contracts';
import type { ListingDetail, ListingGone } from '@celis/contracts';

import { createApi } from './api';

import type { Session } from './session';

/** `gone`: was online once and will not come back. null: never heard of, or not for this person. */
export type FoundListing =
  | { listing: ListingDetail; gone?: undefined }
  | { listing?: undefined; gone: ListingGone['gone'] }
  | null;

/** The listing as this person may see it. Asked for by the proxy (status 410) and by the page. */
export async function findListing(
  id: string,
  session: Session | null,
  forwardedFor: string | null,
): Promise<FoundListing> {
  try {
    const { deviceId, accessToken } = session ?? {};
    const api = createApi({
      forwardedFor,
      ...(deviceId && accessToken ? { deviceId, accessToken } : {}),
    });
    return { listing: await api.request('GET /v1/listings/{id}', { path: { id } }) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // The session is over: like everybody else.
    if (session && [401, 403].includes(error.status)) return findListing(id, null, forwardedFor);
    if (error.status !== 404) throw error;
    const { data } = ListingGoneSchema.safeParse(error.details);
    return data ? { gone: data.gone } : null;
  }
}
