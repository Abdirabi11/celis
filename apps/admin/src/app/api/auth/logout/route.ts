import { NextResponse } from 'next/server';
import { z } from 'zod';

import { revokeSession } from '@/server/api';
import { post } from '@/server/route';
import { clearSession, readSession } from '@/server/session';

export const POST = post(z.strictObject({}), async (_body, request) => {
  const session = await readSession(request.cookies);
  if (session) await revokeSession(session, request.headers.get('x-forwarded-for'));
  const response = new NextResponse(null, { status: 204 });
  clearSession(response.cookies);
  return response;
});
