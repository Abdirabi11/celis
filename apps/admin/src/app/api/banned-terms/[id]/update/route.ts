import { UpdateBannedTermBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(UpdateBannedTermBodySchema, (api, id, body) =>
  api.request('PATCH /v1/admin/banned-terms/{id}', { path: { id }, body }),
);
