import { OrderCategoriesBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(OrderCategoriesBodySchema, async (api, body) => {
  await api.request('POST /v1/admin/categories/order', { body });
  forgetReference();
});
