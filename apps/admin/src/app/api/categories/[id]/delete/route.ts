import { z } from 'zod';

import { forgetReference } from '@/server/reference';
import { staffPost } from '@/server/route';

export const POST = staffPost(z.strictObject({}), async (api, id) => {
  await api.request('DELETE /v1/admin/categories/{id}', { path: { id } });
  forgetReference();
});
