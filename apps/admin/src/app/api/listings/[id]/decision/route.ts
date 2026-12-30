import { ListingDecisionBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(ListingDecisionBodySchema, (api, id, body) =>
  api.request('POST /v1/admin/listings/{id}/decision', { path: { id }, body }),
);
