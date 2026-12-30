import { NextResponse } from 'next/server';
import { z } from 'zod';

import { post, RouteError } from '@/server/route';
import { startSession } from '@/server/sign-in';

export const POST = post(z.strictObject({ token: z.string().max(200) }), async (body, request) => {
  if (!/^[\w-]{64}$/.test(body.token)) throw new RouteError(400, 'MAGIC_LINK_INVALID');
  const response = new NextResponse(null, { status: 204 });
  await startSession(request, response, ({ api, deviceId }) =>
    api.request('POST /v1/auth/email/verify', {
      body: { token: body.token, deviceId, platform: 'web' },
    }),
  );
  return response;
});
