import { z } from 'zod';

import { idOf, userPost } from '@/server/route';
import type { WithId } from '@/server/route';

export const POST = userPost(
  z.strictObject({ isFavorite: z.boolean() }),
  async (api, { isFavorite }, context: WithId) => {
    const path = { listingId: await idOf(context) };
    if (isFavorite) await api.request('POST /v1/favorites/{listingId}', { path });
    else await api.request('DELETE /v1/favorites/{listingId}', { path });
  },
);
