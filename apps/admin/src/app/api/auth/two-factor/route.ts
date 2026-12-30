import { NextResponse } from 'next/server';
import { z } from 'zod';

import { ApiError } from '@celis/api-client';

import { createApi } from '@/server/api';
import { post, RouteError } from '@/server/route';
import { readSession, writeSeen, writeSession } from '@/server/session';

export const POST = post(z.strictObject({ code: z.string().max(12) }), async (body, request) => {
  const session = await readSession(request.cookies);
  if (!session) throw new RouteError(401, 'UNAUTHENTICATED');
  const { deviceId, accessToken } = session;
  const forwardedFor = request.headers.get('x-forwarded-for');
  const verified = await createApi({ deviceId, forwardedFor, accessToken })
    .request('POST /v1/admin/2fa/verify', { body: { code: body.code } })
    .catch((error: unknown) => {
      // The second factor was removed in the meantime: signing in again sets it up.
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        throw new RouteError(401, 'UNAUTHENTICATED');
      }
      throw error;
    });
  const response = new NextResponse(null, { status: 204 });
  const next = {
    ...session,
    accessToken: verified.accessToken,
    accessExpiresAt: Date.now() + verified.accessTokenExpiresIn * 1000,
    twoFactorUntil: Date.parse(verified.verifiedUntil),
    setupUrl: undefined,
  };
  await writeSession(response.cookies, next);
  await writeSeen(response.cookies, next);
  return response;
});
