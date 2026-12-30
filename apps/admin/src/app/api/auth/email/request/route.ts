import { NextResponse } from 'next/server';
import { z } from 'zod';

import { currentLocale } from '@/server/locale';
import { post } from '@/server/route';
import { visitorApi } from '@/server/sign-in';

export const POST = post(z.strictObject({ email: z.string().max(320) }), async (body, request) => {
  const response = new NextResponse(null, { status: 204 });
  const { api } = visitorApi(request, response);
  await api.request('POST /v1/auth/email/magic-link', {
    body: { email: body.email, locale: currentLocale(request.cookies), app: 'admin' },
  });
  return response;
});
