import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IDLE_LIMIT_MS } from '@/lib/idle';
import { readSession, SEEN_COOKIE, SESSION_COOKIE } from '@/server/session';
import type { Session } from '@/server/session';
import { cookiesOf, makeSession, reader } from '@/test/session';

import { proxy } from './proxy';

import type { NextFetchEvent, NextResponse } from 'next/server';

const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

let background: Promise<unknown>[] = [];
const event = {
  waitUntil: (task: Promise<unknown>) => background.push(task),
} as unknown as NextFetchEvent;

async function open(path: string, session?: Session, seenAt?: number): Promise<NextResponse> {
  background = [];
  const jar = session ? await cookiesOf(session, seenAt) : new Map<string, string>();
  const request = new NextRequest(`https://admin.test${path}`, {
    headers: {
      cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
      'x-forwarded-for': '192.0.2.7',
    },
  });
  return proxy(request, event);
}
const target = (response: NextResponse) =>
  response.headers.get('location')?.replace('https://admin.test', '');
const passes = (response: NextResponse) => response.headers.get('x-middleware-next') === '1';
const calls = () => api.mock.calls.map(([url]) => url.replace('http://api.test/v1', ''));

const tokens = (role = 'admin') =>
  Response.json({
    accessToken: 'access-2',
    accessTokenExpiresIn: 900,
    refreshToken: 'refresh-2',
    refreshTokenExpiresAt: '2036-01-01T00:00:00Z',
    user: { role, displayName: 'Amina' },
  });
let run = 0;
/** Its own refresh token each time: results are remembered by token. */
const expiring = (changes: Partial<Session> = {}) =>
  makeSession({
    accessExpiresAt: Date.now() + 5_000,
    refreshToken: `r-${String(run++)}`,
    ...changes,
  });

describe('without a session', () => {
  it('leads to the sign-in page and remembers the address', async () => {
    expect(target(await open('/'))).toBe('/login');
    expect(target(await open('/users?q=a'))).toBe('/login?next=%2Fusers%3Fq%3Da');
  });

  it('answers 401 to requests of scripts', async () => {
    const response = await open('/api/anything');
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: 'UNAUTHENTICATED' } });
  });

  it('opens only the listed pages', async () => {
    expect(passes(await open('/login'))).toBe(true);
    expect(passes(await open('/api/auth/otp/verify'))).toBe(true);
    for (const path of ['/login/two-factor', '/login/other', '/api/auth/two-factor', '/loginx']) {
      expect(passes(await open(path)), path).toBe(false);
    }
  });

  it('sets the security policy on every answer', async () => {
    for (const path of ['/', '/login', '/api/anything']) {
      expect((await open(path)).headers.get('content-security-policy')).toContain("'nonce-");
    }
  });
});

describe('roles', () => {
  const as = (role: Session['user']['role']) => {
    const session = makeSession();
    return { ...session, user: { ...session.user, role } };
  };
  const ADMIN_PAGES = ['/catalog', '/catalog/phones', '/locations', '/audit-log'];

  it.each(['moderator', 'senior_moderator'] as const)('%s gets no admin pages', async (role) => {
    for (const path of ADMIN_PAGES) {
      const response = await open(path, as(role));
      expect(response.status, path).toBe(403);
      expect(response.headers.get('x-middleware-rewrite')).toBe('https://admin.test/forbidden');
    }
    expect(passes(await open('/queue', as(role)))).toBe(true);
  });

  it('admins get all pages', async () => {
    for (const path of [...ADMIN_PAGES, '/', '/queue']) {
      expect(passes(await open(path, as('admin'))), path).toBe(true);
    }
  });
});

describe('the second factor', () => {
  it.each([null, Date.now() - 1])('is asked for (until: %s)', async (twoFactorUntil) => {
    const session = makeSession({ twoFactorUntil });
    expect(target(await open('/queue', session))).toBe('/login/two-factor?next=%2Fqueue');
    expect((await open('/api/anything', session)).status).toBe(403);
    expect(passes(await open('/login/two-factor', session))).toBe(true);
  });
});

describe('30 minutes without activity', () => {
  it('end the session, here and in the API', async () => {
    api.mockResolvedValue(new Response(null, { status: 204 }));
    const response = await open('/users', makeSession(), Date.now() - IDLE_LIMIT_MS);
    await Promise.all(background);
    expect(target(response)).toBe('/login?next=%2Fusers&reason=idle');
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
    expect(calls()).toEqual(['/auth/logout']);
  });

  it('count from the last request', async () => {
    const response = await open('/users', makeSession(), Date.now() - IDLE_LIMIT_MS + 5_000);
    expect(passes(response)).toBe(true);
    expect(response.cookies.get(SEEN_COOKIE)?.value).toBeTruthy();
  });

  it('do not count the page asking for news by itself', async () => {
    const response = await open('/api/queue/count', makeSession(), Date.now() - 60_000);
    expect(passes(response)).toBe(true);
    expect(response.cookies.get(SEEN_COOKIE)).toBeUndefined();
  });
});

describe('renewing tokens', () => {
  it('leaves good tokens alone', async () => {
    const response = await open('/', makeSession());
    expect(api).not.toHaveBeenCalled();
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it('uses each refresh token once, however many requests come at once', async () => {
    api.mockImplementation(() => Promise.resolve(tokens()));
    const session = expiring();
    const responses = await Promise.all([open('/', session), open('/queue', session)]);
    responses.push(await open('/users', session)); // Sent before the new cookie arrived.
    expect(calls()).toEqual(['/auth/refresh']);
    for (const { cookies } of responses) {
      const jar = new Map([[SESSION_COOKIE, cookies.get(SESSION_COOKIE)?.value ?? '']]);
      expect(await readSession(reader(jar))).toMatchObject({
        accessToken: 'access-2',
        refreshToken: 'refresh-2',
      });
    }
    const headers = new Headers(api.mock.calls[0]?.[1].headers);
    expect(headers.get('x-forwarded-for')).toBe('192.0.2.7');
  });

  it('applies a new role at once', async () => {
    api.mockResolvedValue(tokens('moderator'));
    expect((await open('/catalog', expiring())).status).toBe(403);
  });

  it('signs out people who are no longer staff, and ended sessions', async () => {
    api.mockResolvedValueOnce(tokens('user'));
    expect(target(await open('/', expiring()))).toBe('/login?reason=expired');
    api.mockResolvedValueOnce(
      Response.json({ error: { code: 'REFRESH_TOKEN_INVALID' } }, { status: 401 }),
    );
    expect(target(await open('/', expiring()))).toBe('/login?reason=expired');
  });

  it('keeps the session while the API is down, and tries again', async () => {
    const session = expiring();
    api.mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(passes(await open('/', session))).toBe(true);
    api.mockResolvedValueOnce(tokens());
    expect((await open('/', session)).cookies.get(SESSION_COOKIE)?.value).toBeTruthy();
  });
});
