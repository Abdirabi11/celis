import { UnbanUserBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(UnbanUserBodySchema, (api, id, body) =>
  api.request('POST /v1/admin/users/{id}/unban', { path: { id }, body }),
);
