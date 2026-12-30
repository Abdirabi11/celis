import { UpdateCityBodySchema } from '@celis/contracts';

import { forgetReference } from '@/server/reference';
import { staffPost } from '@/server/route';

export const POST = staffPost(UpdateCityBodySchema, async (api, id, body) => {
  const result = await api.request('PATCH /v1/admin/cities/{id}', { path: { id }, body });
  forgetReference();
  return result;
});
