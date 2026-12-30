import { NextResponse } from 'next/server';
import { z } from 'zod';

import { currentLocale } from '@/server/locale';
import { post } from '@/server/route';
import { visitorApi } from '@/server/sign-in';

export const POST = post(z.strictObject({ phone: z.string().max(32) }), async (body, request) => {
  const response = new NextResponse(null, { status: 204 });
  const { api } = visitorApi(request, response);
  await api.request('POST /v1/auth/otp/request', {
    body: { phone: body.phone, locale: currentLocale(request.cookies) },
  });
  return response;
});
