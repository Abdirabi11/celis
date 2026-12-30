import { UpdateMeBodySchema } from '@celis/contracts';

import { userPost } from '@/server/route';

export const POST = userPost(UpdateMeBodySchema, async (api, body) => {
  await api.request('PATCH /v1/me', { body });
});
