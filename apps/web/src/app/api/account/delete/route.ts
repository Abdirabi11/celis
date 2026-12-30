import { z } from 'zod';

import { userPost } from '@/server/route';

/** `confirmed` is the box that people have to tick. */
export const POST = userPost(
  z.strictObject({ confirmed: z.literal(true) }),
  (api) => api.request('DELETE /v1/me'),
  { endsSession: true },
);
