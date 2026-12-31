import { CreateReportBodySchema } from '@celis/contracts';

import { idOf, userPost } from '@/server/route';
import type { WithId } from '@/server/route';

export const POST = userPost(
  CreateReportBodySchema.pick({ reason: true, details: true }),
  async (api, body, context: WithId) => {
    await api.request('POST /v1/reports', {
      body: { ...body, targetType: 'listing', targetId: await idOf(context) },
    });
  },
);
