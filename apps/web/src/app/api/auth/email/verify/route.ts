import { EmailVerifyBodySchema } from '@celis/contracts';

import { signInPost } from '@/server/route';

export const POST = signInPost(
  EmailVerifyBodySchema.pick({ token: true, consent: true }),
  ({ api, deviceId }, body) =>
    api.request('POST /v1/auth/email/verify', { body: { ...body, deviceId, platform: 'web' } }),
);
