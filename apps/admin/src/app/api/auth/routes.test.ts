import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readSession, SESSION_COOKIE } from '@/server/session';
import type { Session } from '@/server/session';
import { cookiesOf, makeSession, reader } from '@/test/session';

import { POST as requestLink } from './email/request/route';
import { POST as logout } from './logout/route';
import { POST as verifyOtp } from './otp/verify/route';
import { POST as twoFactor } from './two-factor/route';

import type { NextResponse } from 'next/server';

const USER_ID = '019b0000-0000-7000-8000-000000000009';
const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

async function send(
  handler: (request: NextRequest) => Promise<NextResponse>,
  body: object,
  options: { session?: Session; headers?: Record<string, string> } = {},
) {
  const jar = options.session ? await cookiesOf(options.session) : new Map<string, string>();
  const request = new NextRequest('https://admin.test/api', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: {
      cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
      'sec-fetch-site': 'same-origin',
      ...options.headers,
    },
  });
  return handler(request);
}
const failure = (status: number, code: string) => Response.json({ error: { code } }, { status });
const calls = () => api.mock.calls.map(([url]) => url.replace('http://api.test/v1', ''));
const stored = (response: NextResponse) =>
  readSession(
    reader(new Map([[SESSION_COOKIE, response.cookies.get(SESSION_COOKIE)?.value ?? '']])),
  );

const signedIn = (role: string) =>
  Response.json({
    accessToken: 'secret-access',
    accessTokenExpiresIn: 900,
    refreshToken: 'secret-refresh',
    refreshTokenExpiresAt: '2036-01-01T00:00:00Z',
    user: { id: USER_ID, displayName: null, role },
    isNewUser: false,
  });
const CODE = { phone: '0612345678', code: '123456' };

describe('sign-in', () => {
  it('keeps the tokens out of the answer, and the second factor open', async () => {
    api
      .mockResolvedValueOnce(signedIn('moderator'))
      .mockResolvedValueOnce(Response.json({ secret: 'ABC', otpauthUrl: 'otpauth://totp/x' }));
    const response = await send(verifyOtp, CODE);
    expect(response.status).toBe(204);
    expect(JSON.stringify([...response.headers])).not.toContain('secret-');
    expect(await stored(response)).toMatchObject({
      accessToken: 'secret-access',
      twoFactorUntil: null,
      setupUrl: 'otpauth://totp/x',
      user: { role: 'moderator' },
    });
    // Without consent, so that no account is created.
    expect(api.mock.calls[0]?.[1].body).not.toContain('consent');
  });

  it('does not show a secret when the authenticator app is set up', async () => {
    api.mockResolvedValueOnce(signedIn('admin')).mockResolvedValueOnce(failure(409, 'CONFLICT'));
    expect(await stored(await send(verifyOtp, CODE))).not.toHaveProperty('setupUrl');
  });

  it('refuses people who are not staff and ends their session', async () => {
    api
      .mockResolvedValueOnce(signedIn('pro'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const response = await send(verifyOtp, CODE);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: 'NOT_STAFF' } });
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect(calls()).toEqual(['/auth/otp/verify', '/auth/logout']);

    api.mockResolvedValueOnce(failure(400, 'CONSENT_REQUIRED'));
    expect(await (await send(verifyOtp, CODE)).json()).toEqual({ error: { code: 'NOT_STAFF' } });
  });

  it('asks for a link to this app, in the language of the page', async () => {
    api.mockResolvedValueOnce(Response.json({}, { status: 202 }));
    const response = await send(requestLink, { email: 'a@example.com' });
    expect(response.status).toBe(204);
    expect(JSON.parse(api.mock.calls[0]?.[1].body as string)).toEqual({
      email: 'a@example.com',
      locale: 'en',
      app: 'admin',
    });
  });

  it('passes on errors of the API by code only', async () => {
    api.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'RATE_LIMITED', message: 'internal' } },
        { status: 429, headers: { 'retry-after': '60' } },
      ),
    );
    const response = await send(verifyOtp, CODE);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(await response.json()).toEqual({ error: { code: 'RATE_LIMITED' } });

    api.mockRejectedValueOnce(new TypeError('connect ECONNREFUSED 10.0.0.1'));
    const down = await send(verifyOtp, CODE);
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ error: { code: 'SERVICE_UNAVAILABLE' } });
  });
});

describe('two-factor', () => {
  it('stores the new token and forgets the setup secret', async () => {
    api.mockResolvedValueOnce(
      Response.json({
        accessToken: 'verified',
        accessTokenExpiresIn: 900,
        verifiedUntil: '2036-01-01T00:00:00Z',
      }),
    );
    const session = makeSession({ twoFactorUntil: null, setupUrl: 'otpauth://totp/x' });
    const after = await stored(await send(twoFactor, { code: '123456' }, { session }));
    expect(after).toMatchObject({ accessToken: 'verified', refreshToken: 'refresh-1' });
    expect(after?.twoFactorUntil).toBe(Date.parse('2036-01-01T00:00:00Z'));
    expect(after).not.toHaveProperty('setupUrl');
  });
});

describe('sign-out', () => {
  it('deletes the cookies even when the API is down', async () => {
    api.mockRejectedValueOnce(new TypeError('fetch failed'));
    const response = await send(logout, {}, { session: makeSession() });
    expect(response.status).toBe(204);
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
  });
});

describe('requests from elsewhere', () => {
  it.each<Record<string, string>>([
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': '', origin: 'https://evil.example', host: 'admin.test' },
    { 'sec-fetch-site': '' },
  ])('are refused: %j', async (headers) => {
    const response = await send(verifyOtp, CODE, { headers });
    expect(response.status).toBe(403);
    expect(api).not.toHaveBeenCalled();
  });

  it('refuses bodies with other fields', async () => {
    expect((await send(verifyOtp, { ...CODE, role: 'admin' })).status).toBe(400);
  });
});
