// Runs before every page and route handler (Next.js 16 calls middleware "proxy"): keeps out
// whoever is not signed in or lacks the role, renews tokens, and sets the security policy.
// Pages check again with openSection(), and the API has the last word.
import { NextResponse } from 'next/server';

import { hasRole, roleForPath } from '@/lib/access';
import { safeNextPath } from '@/lib/next-path';
import { describeError, freshSession, revokeSession } from '@/server/api';
import { getConfig } from '@/server/config';
import { contentSecurityPolicy } from '@/server/csp';
import {
  clearSession,
  readSeen,
  readSession,
  stateOf,
  writeSeen,
  writeSession,
} from '@/server/session';

import type { NextFetchEvent, NextRequest } from 'next/server';

/** Open without a session. Exact paths, so that a new route is closed until it is listed. */
const PUBLIC_PATHS = new Set([
  '/login',
  '/login/email',
  '/api/auth/otp/request',
  '/api/auth/otp/verify',
  '/api/auth/email/request',
  '/api/auth/email/verify',
  '/api/auth/session',
  '/api/locale',
]);
/** Open between the first and the second factor. */
const TWO_FACTOR_PATHS = new Set([
  '/login/two-factor',
  '/api/auth/two-factor',
  '/api/auth/logout',
  '/api/auth/keep-alive',
]);

/** Asked for by a timer, not by a person: does not count as activity. */
const BACKGROUND_PATHS = new Set(['/api/queue/count']);

export async function proxy(request: NextRequest, event: NextFetchEvent): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith('/api/');
  const forwardedFor = request.headers.get('x-forwarded-for');
  const policy = contentSecurityPolicy(getConfig().mediaOrigin);

  const finish = (response: NextResponse) => {
    response.headers.set('content-security-policy', policy);
    return response;
  };
  /** Next.js reads the nonce for its scripts from the policy in the request. */
  const forwarded = () => {
    const headers = new Headers(request.headers);
    headers.set('content-security-policy', policy);
    return { request: { headers } };
  };
  const refuse = (status: 401 | 403, code: string, page: string, reason?: string) => {
    if (isApi) return finish(NextResponse.json({ error: { code } }, { status }));
    const url = new URL(page, request.url);
    const next = safeNextPath(pathname + search);
    if (next !== '/') url.searchParams.set('next', next);
    if (reason) url.searchParams.set('reason', reason);
    return finish(NextResponse.redirect(url));
  };
  const signInAgain = (reason?: string) => {
    const response = refuse(401, 'UNAUTHENTICATED', '/login', reason);
    if (reason) clearSession(response.cookies);
    return response;
  };

  if (PUBLIC_PATHS.has(pathname)) return finish(NextResponse.next(forwarded()));

  let session = await readSession(request.cookies);
  if (!session) return signInAgain();
  const state = stateOf(session, await readSeen(request.cookies, session));
  if (state === 'idle') {
    event.waitUntil(revokeSession(session, forwardedFor));
    return signInAgain('idle');
  }

  const refreshToken = session.refreshToken;
  try {
    session = await freshSession(session, forwardedFor);
  } catch (error) {
    // The API is down, not the session over: the page will show an error with "try again".
    console.error('Tokens could not be refreshed', describeError(error));
  }
  if (!session) return signInAgain('expired');
  const isRefreshed = session.refreshToken !== refreshToken;
  if (isRefreshed) {
    // For the page that is rendered now; the browser gets the cookie below.
    await writeSession({ set: (name, value) => request.cookies.set(name, value) }, session);
  }

  let response: NextResponse;
  if (state === 'two-factor' && !TWO_FACTOR_PATHS.has(pathname)) {
    response = refuse(403, 'TWO_FACTOR_REQUIRED', '/login/two-factor');
  } else if (!hasRole(session.user.role, roleForPath(pathname))) {
    response = isApi
      ? refuse(403, 'FORBIDDEN', '/')
      : finish(
          NextResponse.rewrite(new URL('/forbidden', request.url), {
            ...forwarded(),
            status: 403,
          }),
        );
  } else {
    response = finish(NextResponse.next(forwarded()));
  }
  if (isRefreshed) await writeSession(response.cookies, session);
  if (!BACKGROUND_PATHS.has(pathname)) await writeSeen(response.cookies, session);
  return response;
}

export const config = {
  // Everything but build output and the icon.
  matcher: ['/((?!_next/static/|icon.svg$).*)'],
};
