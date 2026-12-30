import { CreateCategoryBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(CreateCategoryBodySchema, async (api, body) => {
  const result = await api.request('POST /v1/admin/categories', { body });
  forgetReference();
  return result;
});
