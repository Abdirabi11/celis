import { BanUserBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(BanUserBodySchema, (api, id, body) =>
  api.request('POST /v1/admin/users/{id}/ban', { path: { id }, body }),
);
