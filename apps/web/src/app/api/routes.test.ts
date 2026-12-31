import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEVICE_COOKIE, readSession, SESSION_COOKIE } from '@/server/session';
import { cookieOf, makeSession, tokens } from '@/test/session';

import { POST as deleteAccount } from './account/delete/route';
import { GET as exportData } from './account/export/route';
import { POST as saveProfile } from './account/profile/route';
import { POST as endSession } from './account/sessions/[id]/delete/route';
import { POST as logout } from './auth/logout/route';
import { POST as requestCode } from './auth/otp/request/route';
import { POST as verifyCode } from './auth/otp/verify/route';

const api = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', api);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
});

const from = (body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest('https://celis.test/api', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'sec-fetch-site': 'same-origin', ...headers },
  });
const signedIn = async () => ({ cookie: await cookieOf(makeSession()) });
const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'internal words' } }, { status });
const call = (n = 0) => {
  const [url = '', init] = api.mock.calls[n] ?? [];
  return {
    path: `${init?.method ?? ''} ${url.replace('http://api.test/v1', '')}`,
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    headers: new Headers(init?.headers),
  };
};

describe('signing in', () => {
  const body = { phone: '+252612345678', code: '123456' };

  it('asks for a code with the device ID of this browser and the address of the person', async () => {
    api.mockResolvedValue(Response.json({ expiresInSec: 300, resendAfterSec: 60 }));
    const response = await requestCode(
      from({ phone: body.phone, locale: 'ar' }, { 'x-forwarded-for': '203.0.113.7' }),
      undefined,
    );
    expect(await response.json()).toEqual({ expiresInSec: 300, resendAfterSec: 60 });
    const device = response.cookies.get(DEVICE_COOKIE);
    expect(device).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
    expect(call()).toMatchObject({
      path: 'POST /auth/otp/request',
      body: { phone: body.phone, locale: 'ar' },
    });
    expect(call().headers.get('x-device-id')).toBe(device?.value);
    expect(call().headers.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('keeps the tokens in a cookie that scripts cannot read', async () => {
    api.mockResolvedValue(Response.json(tokens(1)));
    const consent = { termsVersion: '1', privacyVersion: '2' };
    const response = await verifyCode(from({ ...body, consent }));
    expect(await response.json()).toEqual({ isNewUser: true });
    const cookie = response.cookies.get(SESSION_COOKIE);
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    expect(cookie?.maxAge).toBeGreaterThan(29 * 24 * 3600);
    expect(cookie?.value).not.toContain('refresh-1');
    expect(await readSession(response.cookies)).toMatchObject({ refreshToken: 'refresh-1' });
    expect(call().body).toMatchObject({ ...body, consent, platform: 'web' });
  });

  it('passes on what is wrong, but not the words of the API', async () => {
    api.mockResolvedValue(refusal('CONSENT_REQUIRED', 403));
    const response = await verifyCode(from(body));
    expect([response.status, await response.json()]).toEqual([
      403,
      { error: { code: 'CONSENT_REQUIRED' } },
    ]);
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it('refuses other sites and nonsense', async () => {
    const headers = { 'sec-fetch-site': 'cross-site' };
    expect((await verifyCode(from(body, headers))).status).toBe(403);
    expect((await verifyCode(from({ ...body, deviceId: 'mine' }))).status).toBe(400);
    expect((await requestCode(from('x'), undefined)).status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });
});

describe('the account', () => {
  it('signs out here even when the API is down', async () => {
    api.mockRejectedValue(new TypeError('fetch failed'));
    const response = await logout(from({}, await signedIn()));
    expect(response.status).toBe(204);
    expect(response.cookies.get(SESSION_COOKIE)).toMatchObject({ value: '', maxAge: 0 });
  });

  it('saves the profile as the signed-in user', async () => {
    api.mockResolvedValue(Response.json({}));
    const response = await saveProfile(from({ displayName: ' Cali ' }, await signedIn()), {});
    expect(response.status).toBe(204);
    expect(call()).toMatchObject({ path: 'PATCH /me', body: { displayName: 'Cali' } });
    expect(call().headers.get('authorization')).toBe('Bearer access-1');
    expect((await saveProfile(from({ role: 'admin' }, await signedIn()), {})).status).toBe(400);
  });

  it('ends only sessions with a proper ID', async () => {
    const context = { params: Promise.resolve({ id: '../../me' }) };
    expect((await endSession(from({}, await signedIn()), context)).status).toBe(404);
    expect(api).not.toHaveBeenCalled();
  });

  it('is deleted only when confirmed, and then signed out', async () => {
    api.mockResolvedValue(new Response(null, { status: 204 }));
    const refused = await deleteAccount(from({}, await signedIn()), {});
    expect([refused.status, refused.cookies.get(SESSION_COOKIE)]).toEqual([400, undefined]);
    // Another site cannot even sign somebody out.
    const headers = { ...(await signedIn()), 'sec-fetch-site': 'cross-site' };
    const foreign = await deleteAccount(from({ confirmed: true }, headers), {});
    expect([foreign.status, foreign.cookies.get(SESSION_COOKIE)]).toEqual([403, undefined]);
    expect(api).not.toHaveBeenCalled();
    const response = await deleteAccount(from({ confirmed: true }, await signedIn()), {});
    expect(response.status).toBe(204);
    expect(call().path).toBe('DELETE /me');
    expect(response.cookies.get(SESSION_COOKIE)?.value).toBe('');
  });

  it('forgets a session that the API does not know any more', async () => {
    api.mockResolvedValue(refusal('ACCOUNT_BANNED', 403));
    const response = await saveProfile(from({ locale: 'en' }, await signedIn()), {});
    expect(response.cookies.get(SESSION_COOKIE)?.value).toBe('');
  });

  it('downloads the data, or explains on the page', async () => {
    const open = async (query: string, headers = {}) =>
      exportData(
        new NextRequest(`https://celis.test/api/account/export${query}`, {
          headers: { ...(await signedIn()), ...headers },
        }),
      );
    api.mockResolvedValueOnce(Response.json({ formatVersion: 1 }));
    const file = await open('?locale=en');
    expect(file.headers.get('content-disposition')).toContain('celis-export.json');
    expect(await file.json()).toEqual({ formatVersion: 1 });
    api.mockResolvedValueOnce(refusal('RATE_LIMITED', 429));
    expect((await open('?locale=en')).headers.get('location')).toBe(
      'https://celis.test/en/account/delete?export=failed',
    );
    await open('?locale=//evil.example', { 'sec-fetch-site': 'cross-site' });
    expect(api).toHaveBeenCalledTimes(2);
  });
});
