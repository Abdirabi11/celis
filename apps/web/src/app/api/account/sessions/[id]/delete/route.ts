import { z } from 'zod';

import { RouteError, userPost } from '@/server/route';

export const POST = userPost(
  z.strictObject({}),
  async (api, _body, { params }: { params: Promise<{ id: string }> }) => {
    const id = z.uuid().safeParse((await params).id);
    if (!id.success) throw new RouteError(404, 'NOT_FOUND');
    await api.request('DELETE /v1/me/sessions/{id}', { path: { id: id.data } });
  },
);
