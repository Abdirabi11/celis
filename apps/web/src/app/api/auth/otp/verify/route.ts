import { OtpVerifyBodySchema } from '@celis/contracts';

import { signInPost } from '@/server/route';

export const POST = signInPost(
  OtpVerifyBodySchema.pick({ phone: true, code: true, consent: true }),
  ({ api, deviceId }, body) =>
    api.request('POST /v1/auth/otp/verify', { body: { ...body, deviceId, platform: 'web' } }),
);
