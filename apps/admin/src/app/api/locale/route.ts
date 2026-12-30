import { NextResponse } from 'next/server';
import { z } from 'zod';

import { ADMIN_LOCALES } from '@celis/i18n/admin';

import { LOCALE_COOKIE } from '@/server/locale';
import { post } from '@/server/route';

export const POST = post(z.strictObject({ locale: z.enum(ADMIN_LOCALES) }), ({ locale }) => {
  const response = new NextResponse(null, { status: 204 });
  response.cookies.set(LOCALE_COOKIE, locale, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 365 * 24 * 3600,
  });
  return Promise.resolve(response);
});
