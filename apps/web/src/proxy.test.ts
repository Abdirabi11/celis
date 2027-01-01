import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { proxy } from './proxy';
import { readSession, SESSION_COOKIE } from './server/session';
import { cookieOf, makeSession, tokens } from './test/session';

const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

const open = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`https://celis.test${path}`, { headers }));
const location = (response: Response) =>
  response.headers.get('location')?.replace('https://celis.test', '');

describe('language', () => {
  it.each([
    [{}, '/so'],
    [{ 'accept-language': 'fr-FR,fr;q=0.9' }, '/so'],
    [{ 'accept-language': 'ar-SA,ar;q=0.9,en;q=0.5' }, '/ar'],
    [{ 'accept-language': 'en-US', cookie: 'celis_locale=so' }, '/so'],
    [{ 'accept-language': 'so', cookie: 'celis_locale=xx' }, '/so'],
  ])('%j opens %s', async (headers, path) => {
    expect(location(await open('/', headers))).toBe(path);
  });

  it('gives addresses without a language one, such as the link in emails', async () => {
    expect(location(await open('/auth/email', { cookie: 'celis_locale=ar' }))).toBe(
      '/ar/auth/email',
    );
  });

  it('is remembered when people open a page, also through the service worker', async () => {
    const remembered = async (mode: string, dest: string) =>
      (
        await open('/en', {
          cookie: 'celis_locale=so',
          'sec-fetch-mode': mode,
          'sec-fetch-dest': dest,
        })
      ).headers.get('set-cookie');
    expect(await remembered('navigate', 'document')).toContain('celis_locale=en');
    expect(await remembered('navigate', 'empty')).toContain('celis_locale=en');
    // The worker loads a page for later: nobody has chosen its language.
    expect(await remembered('cors', 'empty')).toBeNull();
  });

  it('tells search engines about the other languages', async () => {
    const link = (await open('/en/terms')).headers.get('link');
    for (const language of ['so', 'en', 'ar', 'x-default']) {
      expect(link).toContain(`hreflang="${language}"`);
    }
  });
});

it('every page allows photos from the CDN, and scripts from here only', async () => {
  for (const path of ['/so', '/account', '/api/auth/otp/request']) {
    const policy = (await open(path)).headers.get('content-security-policy');
    expect(policy).toContain("img-src 'self' data: blob: https://media.test;");
    expect(policy).toContain("connect-src 'self' https://uploads.test;");
    expect(policy).toContain("script-src 'self' 'unsafe-inline';");
  }
});

describe('sign-in', () => {
  it('visitors see public pages, and are sent to the sign-in page by others', async () => {
    expect((await open('/so')).status).toBe(200);
    expect(location(await open('/en/account/profile'))).toBe(
      '/en/login?next=%2Fen%2Faccount%2Fprofile',
    );
    expect(location(await open('/so/post'))).toBe('/so/login?next=%2Fso%2Fpost');
    expect(location(await open('/so/me/listings?tab=sold'))).toBe(
      '/so/login?next=%2Fso%2Fme%2Flistings%3Ftab%3Dsold',
    );
    const answer = await open('/api/account/profile');
    expect([answer.status, await answer.json()]).toEqual([
      401,
      { error: { code: 'UNAUTHENTICATED' } },
    ]);
    expect(api).not.toHaveBeenCalled();
  });

  it('a changed cookie is no session', async () => {
    const cookie = `${await cookieOf(makeSession())}x`;
    expect(location(await open('/so/account', { cookie }))).toMatch(/^\/so\/login/);
  });

  it('renews tokens once for requests at the same time, for the page and the browser', async () => {
    api.mockImplementation(() => Promise.resolve(Response.json(tokens(2))));
    const session = makeSession({ accessExpiresAt: Date.now() + 30_000, refreshToken: 'old-1' });
    const cookie = await cookieOf(session);
    const responses = await Promise.all([
      open('/so/account', { cookie }),
      open('/api/account/profile', { cookie }),
    ]);
    expect(api).toHaveBeenCalledOnce();
    expect(api.mock.calls[0]?.[0]).toBe('http://api.test/v1/auth/refresh');
    for (const response of responses) {
      expect(response.status).toBe(200);
      const stored = await readSession({ get: (name) => response.cookies.get(name) });
      expect(stored).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' });
      expect(response.headers.get('x-middleware-request-cookie')).toContain(SESSION_COOKIE);
      expect(response.headers.get('x-middleware-request-cookie')).not.toBe(cookie);
    }
  });

  it('forgets a session that the API has ended', async () => {
    api.mockResolvedValue(
      Response.json({ error: { code: 'REFRESH_TOKEN_INVALID', message: '' } }, { status: 401 }),
    );
    const session = makeSession({ accessExpiresAt: 0, refreshToken: 'old-2' });
    const response = await open('/so/account', { cookie: await cookieOf(session) });
    expect(location(response)).toBe('/so/login?next=%2Fso%2Faccount&reason=expired');
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
  });

  it('keeps the session while the API is down', async () => {
    api.mockRejectedValue(new TypeError('fetch failed'));
    const session = makeSession({ accessExpiresAt: 0, refreshToken: 'old-3' });
    const response = await open('/so/account', { cookie: await cookieOf(session) });
    expect(response.status).toBe(200);
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
});

describe('listings', () => {
  const ID = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
  const notFound = (details?: object) =>
    Response.json({ error: { code: 'NOT_FOUND', message: '', details } }, { status: 404 });
  const status = async (path: string) => (await open(path)).status;

  it('are 410 when they are gone for good; the page knows about the others', async () => {
    api.mockImplementation(() =>
      Promise.resolve(notFound({ gone: { category: 'books', city: 'mogadishu' } })),
    );
    const response = await open(`/en/listing/${ID}-old`);
    expect(response.status).toBe(410);
    // Still the page, not an empty answer.
    expect(
      response.headers.get('x-middleware-rewrite') ?? response.headers.get('x-middleware-next'),
    ).toBeTruthy();
    api.mockImplementation(() => Promise.resolve(notFound()));
    expect(await status(`/en/listing/${ID}`)).toBe(200);
    api.mockRejectedValue(new Error('down'));
    expect(await status(`/en/listing/${ID}`)).toBe(200);
    api.mockClear();
    expect(await status('/en/listing/nonsense')).toBe(200);
    expect(api).not.toHaveBeenCalled();
  });

  it('are for everybody: a session that is over is forgotten, without the sign-in page', async () => {
    api.mockImplementation((url) =>
      Promise.resolve(
        url.includes('/auth/refresh')
          ? Response.json({ error: { code: 'TOKEN_INVALID', message: '' } }, { status: 401 })
          : Response.json({}),
      ),
    );
    const cookie = await cookieOf(
      makeSession({ accessExpiresAt: Date.now() - 1, refreshToken: 'over-listing' }),
    );
    const response = await open(`/so/listing/${ID}`, { cookie });
    expect(response.status).toBe(200);
    expect(location(response)).toBeUndefined();
    expect(response.headers.get('set-cookie')).toContain(`${SESSION_COOKIE}=;`);
  });
});

it('home and search may be shown again with "back", without a shared copy', async () => {
  for (const path of ['/so', '/so/search?q=tv']) {
    expect((await open(path)).headers.get('cache-control')).toBe('private, no-cache');
  }
  for (const path of ['/so/safety', '/so/mogadishu/cars', '/so/listing/1']) {
    expect((await open(path)).headers.get('cache-control')).toBeNull();
  }
});
