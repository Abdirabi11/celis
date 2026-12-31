import { z } from 'zod';

import { idOf, visitorPost } from '@/server/route';
import type { WithId } from '@/server/route';

/** The API counts each device once a day. */
export const POST = visitorPost(z.strictObject({}), async ({ api }, _body, context: WithId) => {
  await api.request('POST /v1/listings/{id}/view', { path: { id: await idOf(context) } });
});
