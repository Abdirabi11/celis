import { CreateCityBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(CreateCityBodySchema, async (api, body) => {
  const result = await api.request('POST /v1/admin/cities', { body });
  forgetReference();
  return result;
});
