import * as SecureStore from 'expo-secure-store';

import { api } from './api';
import { clearTokens, getSessionStatus, getTokens, saveTokens } from './session';

const OLD = { accessToken: 'access-1', refreshToken: 'refresh-1' };
const NEW = { accessToken: 'access-2', refreshToken: 'refresh-2' };

const answer = (status: number, body: unknown) =>
  ({
    ok: status < 400,
    status,
    headers: { get: () => null },
    text: () => Promise.resolve(JSON.stringify(body)),
  }) as unknown as Response;
const refusal = (status: number, code: string) => answer(status, { error: { code, message: '' } });

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
const headersOf = (call: number) =>
  fetchMock.mock.calls[call]?.[1].headers as Record<string, string>;

beforeEach(async () => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  await clearTokens();
});

test('says which phone, app version and user it is', async () => {
  await saveTokens(OLD);
  fetchMock.mockResolvedValue(answer(200, {}));
  await api.request('GET /v1/me');
  await api.request('GET /v1/me');

  const headers = headersOf(0);
  expect(headers.authorization).toBe('Bearer access-1');
  expect(headers['x-app-version']).toMatch(/^(ios|android)\/\d+\.\d+\.\d+$/);
  expect(headers['x-device-id']).toMatch(/^[0-9a-f-]{36}$/);
  expect(headersOf(1)['x-device-id']).toBe(headers['x-device-id']);
});

test('gets new tokens once, stores them, and repeats the requests', async () => {
  await saveTokens(OLD);
  fetchMock.mockImplementation((url, init) => {
    if (url.endsWith('/auth/refresh')) return Promise.resolve(answer(200, NEW));
    const { authorization } = init.headers as Record<string, string>;
    return Promise.resolve(
      authorization === 'Bearer access-2' ? answer(200, {}) : refusal(401, 'ACCESS_TOKEN_EXPIRED'),
    );
  });

  await Promise.all([api.request('GET /v1/me'), api.request('GET /v1/me/favorites')]);

  const refreshes = fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
  expect(refreshes).toHaveLength(1);
  expect(refreshes[0]?.[1].body).toContain('refresh-1');
  expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith('celis.session', JSON.stringify(NEW));
});

test('signs out when the session has ended', async () => {
  await saveTokens(OLD);
  fetchMock.mockImplementation((url) =>
    Promise.resolve(
      refusal(401, url.endsWith('/refresh') ? 'REFRESH_TOKEN_INVALID' : 'ACCESS_TOKEN_EXPIRED'),
    ),
  );
  await expect(api.request('GET /v1/me')).rejects.toMatchObject({ status: 401 });
  expect(getSessionStatus()).toBe('expired');
});

test.each([
  ['ACCOUNT_SUSPENDED', 'suspended'],
  ['ACCOUNT_BANNED', 'banned'],
])('%s from any request blocks the app and keeps the tokens', async (code, status) => {
  await saveTokens(OLD);
  fetchMock.mockResolvedValue(refusal(403, code));
  await expect(api.request('GET /v1/me/favorites')).rejects.toMatchObject({ code });
  expect(getSessionStatus()).toBe(status);
  await expect(getTokens()).resolves.toEqual(OLD);
});

test('stays signed in when there is no internet while refreshing', async () => {
  await saveTokens(OLD);
  fetchMock.mockImplementation((url) =>
    url.endsWith('/refresh')
      ? Promise.reject(new TypeError('Network request failed'))
      : Promise.resolve(refusal(401, 'ACCESS_TOKEN_EXPIRED')),
  );
  await expect(api.request('GET /v1/me')).rejects.toMatchObject({ reason: 'offline' });
  await expect(getTokens()).resolves.toEqual(OLD);
});

test('signing out during a refresh is not undone by its answer', async () => {
  await saveTokens(OLD);
  fetchMock.mockImplementation(async (url) => {
    if (!url.endsWith('/refresh')) return refusal(401, 'ACCESS_TOKEN_EXPIRED');
    await clearTokens();
    return answer(200, NEW);
  });
  await expect(api.request('GET /v1/me')).rejects.toMatchObject({ status: 401 });
  await expect(getTokens()).resolves.toBeNull();
});
