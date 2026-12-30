import { UpdateCategoryBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPost } from '@/server/route';

export const POST = staffPost(UpdateCategoryBodySchema, async (api, id, body) => {
  const result = await api.request('PATCH /v1/admin/categories/{id}', { path: { id }, body });
  forgetReference();
  return result;
});
