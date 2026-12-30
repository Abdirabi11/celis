import { MagicLinkRequestBodySchema } from '@celis/contracts';

import { visitorPost } from '@/server/route';

export const POST = visitorPost(
  MagicLinkRequestBodySchema.pick({ email: true, locale: true }),
  ({ api }, body) => api.request('POST /v1/auth/email/magic-link', { body }),
);
