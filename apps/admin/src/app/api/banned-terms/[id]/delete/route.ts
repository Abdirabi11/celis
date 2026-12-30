import { z } from 'zod';

import { staffPost } from '@/server/route';

export const POST = staffPost(z.strictObject({}), (api, id) =>
  api.request('DELETE /v1/admin/banned-terms/{id}', { path: { id } }),
);
