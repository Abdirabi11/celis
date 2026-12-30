import { z } from 'zod';

import { staffPost } from '@/server/route';

export const POST = staffPost(z.strictObject({}), (api, id) =>
  api.request('POST /v1/admin/cases/{id}/release', { path: { id } }),
);
