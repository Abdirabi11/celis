import { DeleteAttributeQuerySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPost } from '@/server/route';

export const POST = staffPost(DeleteAttributeQuerySchema, async (api, id, query) => {
  await api.request('DELETE /v1/admin/attributes/{id}', { path: { id }, query });
  forgetReference();
});
