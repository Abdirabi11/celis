import { CreateDistrictBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(CreateDistrictBodySchema, async (api, body) => {
  const result = await api.request('POST /v1/admin/districts', { body });
  forgetReference();
  return result;
});
