import { CreateAttributeBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPost } from '@/server/route';

export const POST = staffPost(CreateAttributeBodySchema, async (api, id, body) => {
  const result = await api.request('POST /v1/admin/categories/{id}/attributes', {
    path: { id },
    body,
  });
  forgetReference();
  return result;
});
