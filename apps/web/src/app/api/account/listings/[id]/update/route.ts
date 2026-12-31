import { UpdateListingBodySchema } from '@celis/contracts';

import { idOf, userPost } from '@/server/route';
import type { WithId } from '@/server/route';
import { listingState } from '@/server/selling';

export const POST = userPost(
  UpdateListingBodySchema,
  async (api, body, context: WithId) =>
    listingState(
      await api.request('PATCH /v1/listings/{id}', { path: { id: await idOf(context) }, body }),
    ),
  { withDetails: true },
);
