import { NextResponse } from 'next/server';

import { isLocale } from '@celis/i18n';

import { routing } from '@/i18n/routing';
import { describeError } from '@/server/api';
import { userApi } from '@/server/route';

import type { NextRequest } from 'next/server';

/** A plain download link, so that it works like every other one. Problems lead back to the page. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const wanted = request.nextUrl.searchParams.get('locale') ?? '';
  const locale = isLocale(wanted) ? wanted : routing.defaultLocale;
  // Other sites cannot use up the five downloads a day.
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.redirect(new URL(`/${locale}/account/delete`, request.url), 303);
  }
  try {
    const data = await (await userApi(request)).request('GET /v1/me/export');
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': 'attachment; filename="celis-export.json"',
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    console.error('The export failed', describeError(error));
    return NextResponse.redirect(
      new URL(`/${locale}/account/delete?export=failed`, request.url),
      303,
    );
  }
}
