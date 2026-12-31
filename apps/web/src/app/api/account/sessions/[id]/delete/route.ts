import { z } from 'zod';

import { idOf, userPost } from '@/server/route';
import type { WithId } from '@/server/route';

export const POST = userPost(z.strictObject({}), async (api, _body, context: WithId) => {
  await api.request('DELETE /v1/me/sessions/{id}', { path: { id: await idOf(context) } });
});
