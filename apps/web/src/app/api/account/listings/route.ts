import { z } from 'zod';

import { CreateListingBodySchema } from '@celis/contracts';

import { userPost } from '@/server/route';
import { listingState } from '@/server/selling';

/** The key comes from the browser: it repeats the request after a lost answer, even days later. */
export const POST = userPost(
  z.strictObject({ idempotencyKey: z.uuid(), listing: CreateListingBodySchema }),
  async (api, { idempotencyKey, listing }) =>
    listingState(await api.request('POST /v1/listings', { body: listing, idempotencyKey })),
  { withDetails: true },
);
