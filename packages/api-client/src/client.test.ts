// The client against a real HTTP server with scripted answers.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import {
  APP_VERSION_HEADER,
  DEVICE_ID_HEADER,
  ERROR_CODES,
  IDEMPOTENCY_KEY_HEADER,
  IdempotencyKeySchema,
} from '@celis/contracts';
import type { Listing, SearchListingsResponse } from '@celis/contracts';

import { ApiError, createClient, NetworkError } from './index.js';

import type { ClientOptions, ResponseOf } from './index.js';
import type { IncomingHttpHeaders, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Received {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: string;
}
type Answer = (response: ServerResponse, request: Received) => void;

let server: Server;
let baseUrl: string;
let answers: Answer[];
let received: Received[];

const json =
  (status: number, body?: unknown, headers: Record<string, string> = {}): Answer =>
  (response) => {
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(body === undefined ? undefined : JSON.stringify(body));
  };
const failure = (status: number, code: string, headers = {}, details?: unknown) =>
  json(status, { error: { code, message: 'No', requestId: 'req-1', details } }, headers);
const hangUp: Answer = (response) => {
  response.destroy();
};
const silence: Answer = () => undefined;

beforeEach(async () => {
  answers = [];
  received = [];
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      const { method, url, headers } = request;
      const seen = { method, url, headers, body };
      received.push(seen);
      (answers.shift() ?? failure(500, 'NO_ANSWER_LEFT'))(response, seen);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const client = (options: Partial<ClientOptions> = {}) =>
  createClient({ baseUrl, retryDelayMs: 1, ...options });
const errorOf = async (request: Promise<unknown>): Promise<unknown> =>
  request.then(
    () => null,
    (error: unknown) => error,
  );
const REPORT = {
  targetType: 'listing',
  targetId: '019b0000-0000-7000-8000-000000000001',
  reason: 'scam',
} as const;

describe('requests', () => {
  it('fills in the path, query and body', async () => {
    answers = [json(200, { listings: [] }), json(200, {})];
    await client({ baseUrl: `${baseUrl}/` }).request('GET /v1/listings', {
      query: {
        q: 'miis & kursi',
        condition: ['new', 'good'],
        attrs: { brand: 'tecno' },
        city: undefined,
        limit: 10,
      },
    });
    await client().request('PATCH /v1/listings/{id}', {
      path: { id: 'a/../b' },
      body: { priceMinor: 100 },
    });
    expect(received).toMatchObject([
      {
        method: 'GET',
        url: '/v1/listings?q=miis%20%26%20kursi&condition=new&condition=good&attrs%5Bbrand%5D=tecno&limit=10',
        body: '',
      },
      { method: 'PATCH', url: '/v1/listings/a%2F..%2Fb', body: '{"priceMinor":100}' },
    ]);
    expect(received[0]?.headers).not.toHaveProperty('content-type');
    expect(received[1]?.headers['content-type']).toBe('application/json');
  });

  it('names the app and its version only when it is given', async () => {
    answers = [json(200, {}), json(200, {})];
    await client({ appVersion: 'android/1.4.0' }).request('GET /health/live');
    await client().request('GET /health/live');
    expect(received[0]?.headers[APP_VERSION_HEADER]).toBe('android/1.4.0');
    expect(received[1]?.headers).not.toHaveProperty(APP_VERSION_HEADER);
  });

  it('sends the device ID and returns nothing for 204', async () => {
    answers = [json(204)];
    await expect(
      client({ deviceId: () => 'device-1' }).request('POST /v1/auth/logout'),
    ).resolves.toBeUndefined();
    expect(received[0]?.headers[DEVICE_ID_HEADER]).toBe('device-1');
  });

  it('has the types of the API', () => {
    const api = client();
    expectTypeOf<ResponseOf<'GET /v1/listings'>['listings'][number]['id']>().toBeString();
    expectTypeOf<ResponseOf<'POST /v1/listings'>['status']>().toEqualTypeOf<Listing['status']>();
    expectTypeOf<ResponseOf<'GET /v1/listings'>['total']>().toEqualTypeOf<
      SearchListingsResponse['total']
    >();
    expectTypeOf<ResponseOf<'POST /v1/auth/logout'>>().toBeUndefined();
    const wrong = () => [
      // @ts-expect-error -- no such operation
      api.request('GET /v1/nothing'),
      // @ts-expect-error -- the ID is missing
      api.request('GET /v1/listings/{id}'),
      // @ts-expect-error -- not a reason
      api.request('POST /v1/reports', { body: { ...REPORT, reason: 'because' } }),
      // @ts-expect-error -- not a parameter
      api.request('GET /v1/listings', { query: { colour: 'red' } }),
    ];
    expect(wrong).toBeTypeOf('function');
  });
});

describe('errors', () => {
  it('have the code, details and request ID of the API', async () => {
    answers = [failure(400, 'VALIDATION_FAILED', {}, [{ path: 'title' }])];
    const error = await errorOf(client().request('GET /v1/me'));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: ERROR_CODES.VALIDATION_FAILED,
      details: [{ path: 'title' }],
      requestId: 'req-1',
    });
  });

  it('survive answers that are not from the API', async () => {
    const page: Answer = (response) => response.end('<html>Sign in to Wi-Fi</html>');
    answers = [
      page,
      (response) => {
        response.writeHead(403);
        response.end('<html>');
      },
    ];
    expect(await errorOf(client().request('GET /v1/me'))).toMatchObject({ code: 'UNKNOWN' });
    expect(await errorOf(client().request('GET /v1/me'))).toMatchObject({
      status: 403,
      code: 'UNKNOWN',
    });
  });

  it('tell a slow connection from none, and from a cancelled request', async () => {
    answers = [silence];
    // Long enough to reach the server on a busy computer: requests are counted below.
    const slow = client({ timeoutMs: 1_000, maxAttempts: 1 });
    expect(await errorOf(slow.request('GET /v1/me'))).toMatchObject({ reason: 'timeout' });
    answers = [hangUp];
    const once = client({ maxAttempts: 1 });
    const offline = await errorOf(once.request('GET /v1/me'));
    expect(offline).toBeInstanceOf(NetworkError);
    expect(offline).toMatchObject({ reason: 'offline' });

    const controller = new AbortController();
    answers = [silence];
    const cancelled = errorOf(client().request('GET /v1/me', { signal: controller.signal }));
    await vi.waitFor(() => {
      expect(received).toHaveLength(3);
    });
    controller.abort();
    expect(await cancelled).toMatchObject({ name: 'AbortError' });
    expect(received).toHaveLength(3);
  });
});

describe('retries', () => {
  it('repeat reads after network errors and outages', async () => {
    answers = [hangUp, failure(503, 'SERVICE_UNAVAILABLE'), json(200, { id: 'me' })];
    expect(await client().request('GET /v1/me')).toEqual({ id: 'me' });
    expect(received).toHaveLength(3);
  });

  it('stop after three tries', async () => {
    answers = [hangUp, hangUp, hangUp, json(200)];
    expect(await errorOf(client().request('GET /v1/me'))).toBeInstanceOf(NetworkError);
    expect(received).toHaveLength(3);
  });

  it('repeat creations with the same Idempotency-Key', async () => {
    answers = [
      hangUp,
      failure(409, 'IDEMPOTENCY_IN_PROGRESS', { 'retry-after': '0' }),
      json(201, {}),
    ];
    await client().request('POST /v1/reports', { body: REPORT });
    const keys = received.map(({ headers }) => headers[IDEMPOTENCY_KEY_HEADER]);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
    expect(IdempotencyKeySchema.safeParse(keys[0]).success).toBe(true);

    answers = [json(201, {}), json(201, {})];
    await client().request('POST /v1/reports', { body: REPORT });
    await client().request('POST /v1/reports', { body: REPORT, idempotencyKey: 'my-own-key' });
    expect(received[3]?.headers[IDEMPOTENCY_KEY_HEADER]).not.toBe(keys[0]);
    expect(received[4]?.headers[IDEMPOTENCY_KEY_HEADER]).toBe('my-own-key');
  });

  it('make keys without crypto.randomUUID too', async () => {
    vi.stubGlobal('crypto', undefined);
    answers = [json(201, {})];
    await client().request('POST /v1/reports', { body: REPORT });
    vi.unstubAllGlobals();
    const key = received[0]?.headers[IDEMPOTENCY_KEY_HEADER];
    expect(IdempotencyKeySchema.safeParse(key).success).toBe(true);
  });

  it('never repeat anything else', async () => {
    const api = client();
    const unsafe = [
      () => api.request('PATCH /v1/me', { body: { displayName: 'Axmed' } }),
      () => api.request('POST /v1/auth/otp/request', { body: { phone: '0612345678' } }),
      () =>
        api.request('POST /v1/auth/refresh', {
          body: { refreshToken: 'x'.repeat(20), deviceId: REPORT.targetId },
        }),
    ];
    for (const request of unsafe) {
      received = [];
      answers = [hangUp, json(200)];
      expect(await errorOf(request())).toBeInstanceOf(NetworkError);
      expect(received).toHaveLength(1);
    }
    received = [];
    answers = [failure(404, 'NOT_FOUND'), json(200)];
    expect(await errorOf(api.request('GET /v1/me'))).toMatchObject({ code: 'NOT_FOUND' });
    expect(received).toHaveLength(1);
  });

  it('wait as long as the API asks, unless that is too long', async () => {
    answers = [failure(429, 'RATE_LIMITED', { 'retry-after': '1' }), json(200, {})];
    const started = performance.now();
    await client().request('GET /v1/me');
    expect(performance.now() - started).toBeGreaterThanOrEqual(990);
    answers = [failure(429, 'RATE_LIMITED', { 'retry-after': '3600' }), json(200, {})];
    expect(await errorOf(client().request('GET /v1/me'))).toMatchObject({ retryAfterSec: 3600 });
    expect(received).toHaveLength(3);
  });
});

describe('access tokens', () => {
  /** Accepts only `valid`. */
  const guarded =
    (valid: string): Answer =>
    (response, request) => {
      const isValid = request.headers.authorization === `Bearer ${valid}`;
      (isValid ? json(200, {}) : failure(401, 'ACCESS_TOKEN_EXPIRED'))(response, request);
    };
  const session = (refresh: () => Promise<string | null>) => {
    let token = 'old';
    return {
      getAccessToken: () => token,
      refresh: vi.fn(async () => {
        const next = await refresh();
        if (next !== null) token = next;
        return next;
      }),
    };
  };

  it('are refreshed once for many requests, which are then repeated', async () => {
    const auth = session(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return 'new';
    });
    answers = Array.from({ length: 20 }, () => guarded('new'));
    const api = client({ auth });
    await Promise.all([
      api.request('GET /v1/me'),
      api.request('PATCH /v1/me', { body: { displayName: 'Axmed' } }),
      api.request('POST /v1/reports', { body: REPORT }),
      api.request('GET /v1/me/listings'),
    ]);
    expect(auth.refresh).toHaveBeenCalledOnce();
    expect(received).toHaveLength(8);
    await api.request('GET /v1/me');
    expect(received).toHaveLength(9);
  });

  it('are not refreshed again for an answer that comes late', async () => {
    const auth = session(() => Promise.resolve('new'));
    let answerLate: () => void = () => undefined;
    answers = [
      (response, request) => {
        answerLate = () => {
          guarded('new')(response, request);
        };
      },
      guarded('new'),
      guarded('new'),
      guarded('new'),
    ];
    const api = client({ auth });
    const late = api.request('GET /v1/me');
    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
    await api.request('GET /v1/me');
    answerLate();
    await late;
    expect(auth.refresh).toHaveBeenCalledOnce();
  });

  it('give up when the session has ended, or the new token does not work', async () => {
    const ended = session(() => Promise.resolve(null));
    answers = [guarded('new')];
    expect(await errorOf(client({ auth: ended }).request('GET /v1/me'))).toMatchObject({
      status: 401,
    });
    const useless = session(() => Promise.resolve('other'));
    answers = [guarded('new'), guarded('new'), guarded('new')];
    expect(await errorOf(client({ auth: useless }).request('GET /v1/me'))).toMatchObject({
      status: 401,
    });
    expect(useless.refresh).toHaveBeenCalledOnce();
    expect(received).toHaveLength(3);
  });

  it('are left out when asked, e.g. for the refresh itself', async () => {
    const auth = session(() => Promise.resolve('new'));
    answers = [json(200, {})];
    await client({ auth }).request('GET /v1/categories', { auth: false });
    expect(received[0]?.headers.authorization).toBeUndefined();
  });
});

it('is generated from the current openapi.json', () => {
  const script = join(import.meta.dirname, '..', 'scripts', 'generate.mjs');
  expect(() => execFileSync('node', [script, '--check'], { stdio: 'pipe' })).not.toThrow();
}, 30_000);
