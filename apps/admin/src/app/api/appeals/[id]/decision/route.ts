import { AppealDecisionBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(AppealDecisionBodySchema, (api, id, body) =>
  api.request('POST /v1/admin/appeals/{id}/decision', { path: { id }, body }),
);
