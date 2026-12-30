import { CreateRegionBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(CreateRegionBodySchema, async (api, body) => {
  const result = await api.request('POST /v1/admin/regions', { body });
  forgetReference();
  return result;
});
