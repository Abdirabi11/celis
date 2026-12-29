import { generateKeyPairSync } from 'node:crypto';

import { decodeJwt, jwtVerify } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { parseServiceAccount } from '../../config/service-account.js';

import { FcmPushProvider } from './fcm-push.provider.js';
import { PushSendError } from './push-provider.js';
import { createPushProvider } from './push.module.js';

import type { PushMessage } from './push-provider.js';
import type { Logger } from '@nestjs/common';
import type { KeyObject } from 'node:crypto';

let privatePem: string;
let publicKey: KeyObject;
const keyFile = (over: object = {}) =>
  JSON.stringify({
    type: 'service_account',
    project_id: 'celis-test',
    client_email: 'push@celis-test.iam.gserviceaccount.com',
    private_key: privatePem,
    token_uri: 'https://attacker.test/token',
    ...over,
  });

beforeAll(() => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  publicKey = pair.publicKey;
});

const MESSAGE: PushMessage = {
  token: 'device-token-SECRET',
  title: 'Your listing is online',
  body: 'PRIVATE TEXT',
  data: { type: 'listing_approved', url: 'celis://listing/1' },
  webUrl: 'https://celis.so/listings/1',
  tag: 'event-1',
  isUrgent: false,
  ttlSec: 86_400,
};

const json = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const signedIn = json(200, { access_token: 'access-1', expires_in: 3600 });
const sent = json(200, { name: 'projects/celis-test/messages/1' });
const fcmError = (status: number, errorCode: string | null, extra: object = {}) =>
  json(status, {
    error: {
      message: 'Something about device-token-SECRET',
      details: errorCode === null ? [] : [{ errorCode }],
      ...extra,
    },
  });

function provider(...answers: (() => Promise<Response>)[]) {
  const fetchImpl = vi.fn((_url: string, _init: RequestInit) => {
    const answer = answers.shift();
    if (!answer) throw new Error('unexpected request');
    return answer();
  });
  const options = { ...parseServiceAccount(keyFile()), timeoutMs: 1000 };
  return { push: new FcmPushProvider(options, fetchImpl), fetchImpl };
}
const failureOf = async (sending: Promise<void>): Promise<PushSendError> => {
  const error: unknown = await sending.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(PushSendError);
  expect((error as Error).message).not.toMatch(/SECRET|PRIVATE/);
  return error as PushSendError;
};

describe('FcmPushProvider', () => {
  it('signs in with the service account and sends the message', async () => {
    const { push, fetchImpl } = provider(signedIn, sent);
    await push.send(MESSAGE);
    const [[tokenUrl, login], [url, request]] = fetchImpl.mock.calls as [
      [string, RequestInit],
      [string, RequestInit],
    ];
    // The address in the key file is not used.
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    const assertion = new URLSearchParams(login.body as string).get('assertion') ?? '';
    await jwtVerify(assertion, publicKey, { audience: tokenUrl, algorithms: ['RS256'] });
    expect(decodeJwt(assertion)).toMatchObject({
      iss: 'push@celis-test.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    });
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/celis-test/messages:send');
    expect(request.headers).toMatchObject({ authorization: 'Bearer access-1' });
    expect(JSON.parse(request.body as string)).toMatchObject({
      message: {
        token: MESSAGE.token,
        notification: { title: MESSAGE.title, body: MESSAGE.body },
        data: MESSAGE.data,
        android: { priority: 'NORMAL', ttl: '86400s', notification: { tag: 'event-1' } },
        apns: { headers: { 'apns-priority': '5', 'apns-collapse-id': 'event-1' } },
        webpush: { fcm_options: { link: MESSAGE.webUrl } },
      },
    });
  });

  it('signs in once for many messages', async () => {
    const { push, fetchImpl } = provider(signedIn, sent, sent, sent);
    await Promise.all([push.send(MESSAGE), push.send(MESSAGE)]);
    await push.send(MESSAGE);
    const logins = fetchImpl.mock.calls.filter(([url]) => url.includes('oauth2'));
    expect(logins).toHaveLength(1);
  });

  it('signs in again when Google ends the access early', async () => {
    const { push } = provider(signedIn, fcmError(401, null), signedIn, sent);
    await expect(push.send(MESSAGE)).resolves.toBeUndefined();
  });

  it.each([
    ['uninstalled app', 404, 'UNREGISTERED', {}, 'invalid_token'],
    ['token of another project', 403, 'SENDER_ID_MISMATCH', {}, 'invalid_token'],
    [
      'malformed token',
      400,
      'INVALID_ARGUMENT',
      { message: 'The registration token is not a valid FCM registration token' },
      'invalid_token',
    ],
    // Our mistake must not delete everybody's tokens.
    ['bad message', 400, 'INVALID_ARGUMENT', {}, 'rejected'],
    ['missing permission', 403, null, {}, 'rejected'],
    ['too many', 429, 'QUOTA_EXCEEDED', {}, 'retry'],
    ['FCM is down', 503, 'UNAVAILABLE', {}, 'retry'],
  ])('%s: %s %s', async (_name, status, code, extra, kind) => {
    const { push } = provider(signedIn, fcmError(status, code, extra));
    expect((await failureOf(push.send(MESSAGE))).kind).toBe(kind);
  });

  it('tries again later without network or login, and recovers', async () => {
    const offline = () => Promise.reject(new TypeError('fetch failed device-token-SECRET'));
    const { push } = provider(offline, json(400, { error: 'invalid_grant' }), signedIn, sent);
    expect((await failureOf(push.send(MESSAGE))).kind).toBe('retry');
    expect((await failureOf(push.send(MESSAGE))).kind).toBe('retry');
    await expect(push.send(MESSAGE)).resolves.toBeUndefined();
  });
});

describe('FCM_SERVICE_ACCOUNT', () => {
  it('is read as JSON or base64', () => {
    const encoded = Buffer.from(keyFile()).toString('base64');
    for (const value of [keyFile(), encoded]) {
      expect(parseServiceAccount(value).projectId).toBe('celis-test');
    }
  });

  it('reports problems without quoting the key', () => {
    const problem = (value: string) => {
      try {
        parseServiceAccount(value);
      } catch (error) {
        return (error as Error).message;
      }
      return null;
    };
    expect(problem('not-a-key')).toContain('must be the JSON key file');
    expect(problem(keyFile({ project_id: undefined }))).toBe('missing or invalid: project_id');
    const broken = problem(keyFile({ private_key: 'BROKEN-SECRET' }));
    expect(broken).toBe('private_key is not a usable key');
  });

  it('switches push off when it is missing, with one warning', async () => {
    const logger = { warn: vi.fn() };
    const push = createPushProvider(
      { push: { fcm: null, timeoutMs: 1000 } },
      logger as unknown as Logger,
    );
    expect(logger.warn).toHaveBeenCalledOnce();
    expect((await failureOf(push.send(MESSAGE))).kind).toBe('rejected');
  });
});
