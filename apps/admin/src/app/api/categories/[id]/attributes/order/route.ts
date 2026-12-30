import { OrderAttributesBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPost } from '@/server/route';

export const POST = staffPost(OrderAttributesBodySchema, async (api, id, body) => {
  await api.request('POST /v1/admin/categories/{id}/attributes/order', {
    path: { id },
    body,
  });
  forgetReference();
});
