import { OtpRequestBodySchema } from '@celis/contracts';

import { visitorPost } from '@/server/route';

export const POST = visitorPost(
  OtpRequestBodySchema.pick({ phone: true, locale: true }),
  ({ api }, body) => api.request('POST /v1/auth/otp/request', { body }),
);
