import { z } from 'zod';

import { idOf, userPost } from '@/server/route';
import type { WithId } from '@/server/route';

export const POST = userPost(
  z.strictObject({ isBlocked: z.boolean() }),
  async (api, { isBlocked }, context: WithId) => {
    const path = { userId: await idOf(context) };
    if (isBlocked) await api.request('POST /v1/blocks/{userId}', { path });
    else await api.request('DELETE /v1/blocks/{userId}', { path });
  },
);
