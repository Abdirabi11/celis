import { NextResponse } from 'next/server';
import { z } from 'zod';

import { post } from '@/server/route';
import { startSession } from '@/server/sign-in';

const Body = z.strictObject({ phone: z.string().max(32), code: z.string().max(12) });

export const POST = post(Body, async ({ phone, code }, request) => {
  const response = new NextResponse(null, { status: 204 });
  await startSession(request, response, ({ api, deviceId }) =>
    api.request('POST /v1/auth/otp/verify', { body: { phone, code, deviceId, platform: 'web' } }),
  );
  return response;
});
