import { LimitUserBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

/** The API takes it without a note; this app does not. */
export const POST = staffPost(LimitUserBodySchema.required({ note: true }), (api, id, body) =>
  api.request('POST /v1/admin/users/{id}/limit', { path: { id }, body }),
);
