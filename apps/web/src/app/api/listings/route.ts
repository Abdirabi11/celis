import { NextResponse } from 'next/server';
import { hasLocale } from 'next-intl';

import { routing } from '@/i18n/routing';
import type { CardPage } from '@/lib/card';
import { parseFilters } from '@/lib/search-url';
import { findListings } from '@/server/listings';
import { answer } from '@/server/route';

import type { NextRequest } from 'next/server';

/** The next page of a feed. The parameters are those of the search page, and `locale`. */
export function GET(request: NextRequest): Promise<NextResponse> {
  return answer(request, async () => {
    const { searchParams } = request.nextUrl;
    const asked = searchParams.get('locale');
    const locale = hasLocale(routing.locales, asked) ? asked : routing.defaultLocale;
    const cursor = searchParams.get('cursor');
    const { cards, nextCursor } = await findListings(locale, parseFilters(searchParams), {
      ...(cursor ? { cursor } : {}),
      forwardedFor: request.headers.get('x-forwarded-for'),
    });
    return NextResponse.json({ cards, nextCursor } satisfies CardPage);
  });
}
