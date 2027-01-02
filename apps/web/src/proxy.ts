// Runs before every page and route handler (Next.js 16 calls middleware "proxy"): finds the language,
// keeps visitors out of the account pages, and renews tokens.
import { NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';

import { listingIdInPath } from '@celis/contracts/listing-url';

import { routing } from '@/i18n/routing';
import { isMadePerVisit, isPrivatePath, readsSession, splitLocale } from '@/lib/paths';
import { describeError, freshSession } from '@/server/api';
import { getConfig } from '@/server/config';
import { contentSecurityPolicy } from '@/server/csp';
import { findListing } from '@/server/listing';
import { clearSession, readSession, SESSION_COOKIE, writeSession } from '@/server/session';
import type { Session } from '@/server/session';

import type { NextRequest } from 'next/server';

const handleLocale = createMiddleware(routing);
function withLocale(request: NextRequest): NextResponse {
  const { headers } = request;
  // A page that people open through the service worker looks like a request of a script, and next-intl
  // does not remember the language of those.
  if (headers.get('sec-fetch-mode') === 'navigate') headers.set('sec-fetch-dest', 'document');
  return handleLocale(request);
}

/** Route handlers that act for the signed-in user. */
const isPrivateApi = (pathname: string) =>
  pathname.startsWith('/api/account/') || pathname === '/api/auth/logout';

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const response = await answer(request);
  response.headers.set('content-security-policy', contentSecurityPolicy(getConfig()));
  return response;
}

async function answer(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith('/api/');
  const page = splitLocale(pathname);
  const isPrivate = isApi ? isPrivateApi(pathname) : page !== null && isPrivatePath(page.path);
  const isMixed = page !== null && readsSession(page.path);
  // The other public pages never look at the session: they are the same for everybody.
  if (!isPrivate && !isMixed) {
    if (isApi) return NextResponse.next();
    const response = withLocale(request);
    // In place of Next.js' `no-store`: "back" from a listing then shows the list at once, without the
    // network. There is nothing personal in these two.
    if (page && isMadePerVisit(page.path)) {
      response.headers.set('cache-control', 'private, no-cache');
    }
    return response;
  }

  const session = await readSession(request.cookies);
  let current: Session | null = session;
  try {
    current = session && (await freshSession(session, request.headers.get('x-forwarded-for')));
  } catch (error) {
    // The API is down, not the session over: the page will show an error with "try again".
    console.error('Tokens could not be refreshed', describeError(error));
  }

  if (!current && isMixed) {
    if (session) request.cookies.delete(SESSION_COOKIE);
    const response = await withStatus(request, page.path, null);
    if (session) clearSession(response.cookies);
    return response;
  }
  if (!current) {
    const response = isApi
      ? NextResponse.json({ error: { code: 'UNAUTHENTICATED' } }, { status: 401 })
      : toLogin(
          request,
          page?.locale ?? routing.defaultLocale,
          pathname + search,
          session !== null,
        );
    if (session) clearSession(response.cookies);
    return response;
  }
  const isRefreshed = current !== session;
  if (isRefreshed) {
    // For the page that is rendered now; the browser gets the cookie below.
    await writeSession({ set: (name, value) => request.cookies.set(name, value) }, current);
  }
  const response = isApi
    ? NextResponse.next({ request: { headers: new Headers(request.headers) } })
    : isMixed
      ? await withStatus(request, page.path, current)
      : withLocale(request);
  if (isRefreshed) await writeSession(response.cookies, current);
  return response;
}

/**
 * 410 for listings that are gone for good, so that search engines forget them at once. Pages can
 * answer with 404 but not with 410, so the proxy looks first. The page finds the same and says so.
 */
async function withStatus(
  request: NextRequest,
  path: string,
  session: Session | null,
): Promise<NextResponse> {
  const response = withLocale(request);
  const id = listingIdInPath(path);
  if (id === null) return response;
  try {
    const found = await findListing(id, session, request.headers.get('x-forwarded-for'));
    if (found?.gone) return new NextResponse(null, { status: 410, headers: response.headers });
  } catch (error) {
    // The page will show an error with "try again".
    console.error('Listing could not be looked up', describeError(error));
  }
  return response;
}

function toLogin(request: NextRequest, locale: string, next: string, isExpired: boolean) {
  const url = new URL(`/${locale}/login`, request.url);
  url.searchParams.set('next', next);
  if (isExpired) url.searchParams.set('reason', 'expired');
  return NextResponse.redirect(url);
}

export const config = {
  // Everything but build output and files such as the icon.
  matcher: ['/((?!_next/|.*\\..*).*)'],
};
