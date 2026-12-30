import { CloseCaseBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(CloseCaseBodySchema, (api, id, body) =>
  api.request('POST /v1/admin/cases/{id}/close', { path: { id }, body }),
);
