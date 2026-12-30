// Email login, identity linking, /v1/me, sessions, export and deletion, against
// real Postgres (a throwaway database) and Redis (database index 13, flushed).
import { randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Writable } from 'node:stream';

import { getQueueToken } from '@nestjs/bullmq';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  AccountExportSchema,
  IdentityListSchema,
  LEGAL_VERSIONS,
  MeSchema,
  OtpVerifyResponseSchema,
  SessionListSchema,
} from '@celis/contracts';
import type { ErrorResponse, OtpVerifyResponse } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { EmailProvider, EmailSendError } from '../src/infra/email/email-provider.js';
import { QUEUES } from '../src/infra/queue/queue.module.js';
import { SmsRouter } from '../src/modules/auth/index.js';

import { API_ROOT, createTestApp, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { ConsoleEmailProvider } from '../src/infra/email/console-email.provider.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Queue } from 'bullmq';

let app: NestFastifyApplication;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let sms: ConsoleSmsProvider;
let mail: ConsoleEmailProvider;
const logChunks: string[] = [];
const secrets = new Set<string>();

interface Client {
  deviceId: string;
  ip: string;
}
type Session = OtpVerifyResponse & { client: Client };

const newClient = (): Client => ({
  deviceId: randomUUID(),
  ip: `10.${String(randomInt(1, 255))}.${String(randomInt(1, 255))}.${String(randomInt(1, 255))}`,
});

function newPhone(): string {
  const phone = `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  secrets.add(phone);
  return phone;
}

function newEmail(): string {
  const email = `user.${randomUUID().slice(0, 8)}@example.com`;
  secrets.add(email);
  return email;
}

async function call(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options: { client?: Client; token?: string; payload?: object } = {},
) {
  const client = options.client ?? newClient();
  return app.inject({
    method,
    url: `/v1${path}`,
    remoteAddress: client.ip,
    headers: {
      'x-device-id': client.deviceId,
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.payload ? { payload: options.payload } : {}),
  });
}

/** Same, as a signed-in user. */
const as = (
  session: Session,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: object,
) =>
  call(method, path, {
    client: session.client,
    token: session.accessToken,
    ...(payload ? { payload } : {}),
  });

async function clearRateLimits(): Promise<void> {
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
}

const errorOf = (response: { json: () => unknown }): ErrorResponse['error'] =>
  (response.json() as ErrorResponse).error;

function codeSentTo(phone: string): string {
  const code = /\b(\d{6})\b/.exec(sms.lastTo(phone)?.message ?? '')?.[1];
  if (!code) throw new Error('no code in the console outbox');
  secrets.add(code);
  return code;
}

function linkSentTo(email: string): { token: string; purpose: string | null } {
  const url = /https?:\S+/.exec(mail.lastTo(email)?.text ?? '')?.[0];
  if (!url) throw new Error('no link in the console outbox');
  const params = new URLSearchParams(new URL(url).hash.slice(1));
  const token = params.get('token') ?? '';
  secrets.add(token);
  return { token, purpose: params.get('purpose') };
}

function signedIn(
  response: { statusCode: number; body: string; json: () => unknown },
  client: Client,
) {
  expect(response.statusCode, response.body).toBe(200);
  const body = OtpVerifyResponseSchema.parse(response.json());
  secrets.add(body.accessToken).add(body.refreshToken);
  return { ...body, client };
}

const deviceFields = (client: Client) => ({ deviceId: client.deviceId, platform: 'web' as const });

async function phoneSignIn(phone = newPhone(), client = newClient()): Promise<Session> {
  const requested = await call('POST', '/auth/otp/request', { client, payload: { phone } });
  expect(requested.statusCode, requested.body).toBe(202);
  const response = await call('POST', '/auth/otp/verify', {
    client,
    payload: { phone, code: codeSentTo(phone), ...deviceFields(client), consent: LEGAL_VERSIONS },
  });
  return signedIn(response, client);
}

async function requestLink(email: string, client = newClient(), locale = 'en') {
  const response = await call('POST', '/auth/email/magic-link', {
    client,
    payload: { email, locale },
  });
  expect(response.statusCode, response.body).toBe(202);
  return linkSentTo(email.trim().toLowerCase());
}

const verifyLink = (token: string, client = newClient(), consent: object | null = LEGAL_VERSIONS) =>
  call('POST', '/auth/email/verify', {
    client,
    payload: { token, ...deviceFields(client), ...(consent ? { consent } : {}) },
  });

async function emailSignIn(email = newEmail(), client = newClient()): Promise<Session> {
  const { token } = await requestLink(email, client);
  return signedIn(await verifyLink(token, client), client);
}

async function linkEmail(session: Session, email: string) {
  const requested = await as(session, 'POST', '/me/identities/email/request', { email });
  expect(requested.statusCode, requested.body).toBe(202);
  const { token, purpose } = linkSentTo(email);
  expect(purpose).toBe('link');
  return as(session, 'POST', '/me/identities/email/verify', { token });
}

async function linkPhone(session: Session, phone: string) {
  const requested = await as(session, 'POST', '/me/identities/phone/request', { phone });
  expect(requested.statusCode, requested.body).toBe(202);
  return as(session, 'POST', '/me/identities/phone/verify', { phone, code: codeSentTo(phone) });
}

async function getMe(session: Session) {
  const response = await as(session, 'GET', '/me');
  expect(response.statusCode, response.body).toBe(200);
  return MeSchema.parse(response.json());
}

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_account' });
  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/13';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});

  const logDestination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      logChunks.push(chunk.toString('utf8'));
      callback();
    },
  });
  app = await createTestApp(
    loadTestConfig({
      DATABASE_URL: db.url,
      REDIS_URL: redisUrl.toString(),
      LOG_LEVEL: 'debug',
      SMS_CONSOLE_ENABLED: 'true',
      EMAIL_CONSOLE_ENABLED: 'true',
      MAGIC_LINK_URL: 'https://web.celis.test/auth/email',
      ADMIN_MAGIC_LINK_URL: 'https://admin.celis.test/login/email',
    }),
    { logDestination },
  );
  sms = app.get(SmsRouter).provider('console') as ConsoleSmsProvider;
  mail = app.get<ConsoleEmailProvider>(EmailProvider);
}, 120_000);

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
  await redis.flushdb();
  redis.disconnect();
  await db.drop();
});

// Rate limits have their own tests; elsewhere they would only get in the way.
beforeEach(async () => {
  await clearRateLimits();
});

describe('email magic link', () => {
  it('signs up, then signs in again, with the same response shape as OTP', async () => {
    const email = newEmail();
    const first = await emailSignIn(`  ${email.toUpperCase()} `);
    secrets.add(email.toUpperCase());
    expect(first.isNewUser).toBe(true);
    expect(first.user).toMatchObject({ email, phone: null, locale: 'en', status: 'active' });
    expect((await getMe(first)).badges).toEqual([]);

    await clearRateLimits();
    const again = await emailSignIn(email);
    expect(again.isNewUser).toBe(false);
    expect(again.user.id).toBe(first.user.id);

    const logins = await prisma.auditLog.findMany({
      where: { actorId: first.user.id, action: 'auth.login' },
    });
    expect(logins.map((row) => row.diff)).toEqual([
      expect.objectContaining({ method: 'email_link', isNewUser: true }),
      expect.objectContaining({ method: 'email_link', isNewUser: false }),
    ]);
  });

  it('sends a localised email whose token is stored only as a hash', async () => {
    const email = newEmail();
    const { token, purpose } = await requestLink(email, newClient(), 'ar');
    expect(purpose).toBe('login');
    expect(mail.lastTo(email)?.html).toContain('dir="rtl"');
    const row = await prisma.otpRequest.findFirstOrThrow({ where: { identityValue: email } });
    expect(row).toMatchObject({ channel: 'email', purpose: 'login', userId: null, locale: 'ar' });
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeCloseTo(900_000, -3);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it('opens the website, or the admin app when asked for it, and nothing else', async () => {
    const link = async (payload: object) => {
      const email = newEmail();
      const response = await call('POST', '/auth/email/magic-link', {
        payload: { email, ...payload },
      });
      linkSentTo(email); // Registers the token with the check for secrets in the logs.
      return { status: response.statusCode, text: mail.lastTo(email)?.text };
    };
    expect((await link({})).text).toContain('https://web.celis.test/auth/email#token=');
    expect((await link({ app: 'admin' })).text).toContain(
      'https://admin.celis.test/login/email#token=',
    );
    const other = await call('POST', '/auth/email/magic-link', {
      payload: { email: newEmail(), app: 'https://evil.example' },
    });
    expect(errorOf(other).code).toBe('VALIDATION_FAILED');
  });

  it('works once', async () => {
    const { token } = await requestLink(newEmail());
    expect((await verifyLink(token)).statusCode).toBe(200);
    const replay = await verifyLink(token);
    expect(replay.statusCode).toBe(400);
    expect(errorOf(replay).code).toBe('MAGIC_LINK_INVALID');
  });

  it('lets one of two simultaneous uses win', async () => {
    const { token } = await requestLink(newEmail());
    const results = await Promise.all([verifyLink(token), verifyLink(token)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
  });

  it('creates one account when two links for a new address are used at once', async () => {
    const email = newEmail();
    const a = await requestLink(email);
    await clearRateLimits();
    const b = await requestLink(email);
    const results = await Promise.all([verifyLink(a.token), verifyLink(b.token)]);
    expect(results.every((r) => r.statusCode < 500)).toBe(true);
    expect(results.some((r) => r.statusCode === 200)).toBe(true);
    expect(await prisma.userIdentity.count({ where: { valueNormalized: email } })).toBe(1);
  });

  it('rejects expired, tampered and unknown tokens', async () => {
    const email = newEmail();
    const { token } = await requestLink(email);
    const tampered = token.slice(0, -4) + (token.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    for (const bad of [tampered, 'A'.repeat(64)]) {
      expect(errorOf(await verifyLink(bad)).code).toBe('MAGIC_LINK_INVALID');
    }
    await prisma.otpRequest.updateMany({
      where: { identityValue: email },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(errorOf(await verifyLink(token)).code).toBe('MAGIC_LINK_INVALID');
    expect(errorOf(await verifyLink('nope')).code).toBe('VALIDATION_FAILED');
  });

  it('does not let a banned account in with a link', async () => {
    const email = newEmail();
    const { user } = await emailSignIn(email);
    await redis.flushdb(); // One link per minute.
    const { token } = await requestLink(email);
    await prisma.user.update({ where: { id: user.id }, data: { status: 'banned' } });
    const response = await verifyLink(token);
    expect(response.statusCode).toBe(403);
    expect(errorOf(response).code).toBe('ACCOUNT_BANNED');
  });

  it('answers the same way whether or not the address has an account', async () => {
    const email = newEmail();
    await emailSignIn(email);
    await clearRateLimits();
    const payloads = [{ email }, { email: newEmail() }];
    const [known, unknown] = await Promise.all(
      payloads.map((payload) => call('POST', '/auth/email/magic-link', { payload })),
    );
    expect(known?.statusCode).toBe(202);
    expect(known?.json()).toEqual(unknown?.json());
    expect(known?.json()).toEqual({ expiresInSec: 900, resendAfterSec: 60 });
  });

  it('limits requests per address and per device, and needs X-Device-Id', async () => {
    const email = newEmail();
    const client = newClient();
    await requestLink(email, client);
    const sameAddress = await call('POST', '/auth/email/magic-link', { payload: { email } });
    expect(sameAddress.statusCode).toBe(429);
    const sameDevice = await call('POST', '/auth/email/magic-link', {
      client,
      payload: { email: newEmail() },
    });
    expect(sameDevice.statusCode).toBe(429);
    expect(Number(sameDevice.headers['retry-after'])).toBeGreaterThan(0);
    const noDevice = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/magic-link',
      payload: { email: newEmail() },
    });
    expect(errorOf(noDevice).code).toBe('DEVICE_ID_REQUIRED');
  });

  it('reports a delivery failure as EMAIL_DELIVERY_FAILED', async () => {
    const original = mail.send.bind(mail);
    mail.send = () => Promise.reject(new EmailSendError('console', 'HTTP 500'));
    try {
      const response = await call('POST', '/auth/email/magic-link', {
        payload: { email: newEmail() },
      });
      expect(response.statusCode).toBe(503);
      expect(errorOf(response).code).toBe('EMAIL_DELIVERY_FAILED');
    } finally {
      mail.send = original;
    }
  });
});

describe('consent', () => {
  it('blocks sign-up without current consent, and the link and code stay valid', async () => {
    const { token } = await requestLink(newEmail());
    const old = { ...LEGAL_VERSIONS, termsVersion: '2020-01-01' };
    for (const consent of [null, old]) {
      const refused = await verifyLink(token, newClient(), consent);
      expect(refused.statusCode).toBe(400);
      expect(errorOf(refused)).toMatchObject({ code: 'CONSENT_REQUIRED', details: LEGAL_VERSIONS });
    }
    const accepted = await verifyLink(token);
    expect(accepted.statusCode).toBe(200);

    const phone = newPhone();
    const client = newClient();
    await call('POST', '/auth/otp/request', { client, payload: { phone } });
    const payload = { phone, code: codeSentTo(phone), ...deviceFields(client) };
    // More refusals than the 5 allowed wrong codes: a right code does not use up attempts.
    for (let i = 0; i < 6; i++) {
      const refused = await call('POST', '/auth/otp/verify', { client, payload });
      expect(errorOf(refused).code).toBe('CONSENT_REQUIRED');
    }
    expect(await prisma.userIdentity.count({ where: { valueNormalized: phone } })).toBe(0);
    const retry = await call('POST', '/auth/otp/verify', {
      client,
      payload: { ...payload, consent: LEGAL_VERSIONS },
    });
    expect(retry.statusCode, retry.body).toBe(200);
  });

  it('stores versions and time, and lets an existing user sign in and accept later', async () => {
    const phone = newPhone();
    const first = await phoneSignIn(phone);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: first.user.id } });
    expect(stored).toMatchObject(LEGAL_VERSIONS);
    expect(stored.consentAcceptedAt).toBeInstanceOf(Date);

    // As if the documents had changed since.
    await prisma.user.update({ where: { id: first.user.id }, data: { termsVersion: 'old' } });
    expect((await getMe(first)).consent).toMatchObject({ termsVersion: 'old', isCurrent: false });
    await clearRateLimits();
    const again = await phoneSignIn(phone);
    expect((await getMe(again)).consent).toMatchObject({ ...LEGAL_VERSIONS, isCurrent: true });
  });
});

describe('identity linking', () => {
  it('phone and email both sign in to the same user after linking', async () => {
    const phone = newPhone();
    const email = newEmail();
    const byPhone = await phoneSignIn(phone);
    const linked = await linkEmail(byPhone, email);
    expect(linked.statusCode, linked.body).toBe(200);
    expect(
      IdentityListSchema.parse(linked.json()).identities.map((i) => [i.type, i.isPrimary]),
    ).toEqual([
      ['phone', true],
      ['email', false],
    ]);

    await clearRateLimits();
    const byEmail = await emailSignIn(email);
    expect(byEmail.isNewUser).toBe(false);
    expect(byEmail.user).toMatchObject({ id: byPhone.user.id, phone, email });
    await clearRateLimits();
    expect((await phoneSignIn(phone)).user.id).toBe(byPhone.user.id);
  });

  it('adds a phone to an email account, which then gets the phone badge', async () => {
    const session = await emailSignIn();
    const phone = newPhone();
    expect((await linkPhone(session, phone)).statusCode).toBe(200);
    expect((await getMe(session)).badges).toEqual(['phone_verified']);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { actorId: session.user.id, action: 'auth.identity_linked' },
    });
    expect(audit.diff).toEqual({ type: 'phone' });
  });

  it('refuses a value that belongs to another account, without merging', async () => {
    const phone = newPhone();
    const email = newEmail();
    const phoneOwner = await phoneSignIn(phone);
    const emailOwner = await emailSignIn(email);
    await clearRateLimits();

    const takeEmail = await linkEmail(phoneOwner, email);
    const takePhone = await linkPhone(emailOwner, phone);
    for (const response of [takeEmail, takePhone]) {
      expect(response.statusCode).toBe(409);
      expect(errorOf(response).code).toBe('IDENTITY_IN_USE');
    }
    expect((await getMe(phoneOwner)).identities).toHaveLength(1);
    expect((await getMe(emailOwner)).identities).toHaveLength(1);
  });

  it('allows one phone and one email per account', async () => {
    const session = await emailSignIn();
    await clearRateLimits();
    const second = await linkEmail(session, newEmail());
    expect(second.statusCode).toBe(409);
    expect(errorOf(second).code).toBe('IDENTITY_ALREADY_LINKED');
  });

  it('gives a new value to only one of two accounts that claim it at once', async () => {
    const [a, b] = [await phoneSignIn(), await phoneSignIn()];
    const email = newEmail();
    const tokens: string[] = [];
    for (const session of [a, b]) {
      await clearRateLimits();
      await as(session, 'POST', '/me/identities/email/request', { email });
      tokens.push(linkSentTo(email).token);
    }
    const results = await Promise.all([
      as(a, 'POST', '/me/identities/email/verify', { token: tokens[0] }),
      as(b, 'POST', '/me/identities/email/verify', { token: tokens[1] }),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });

  it('keeps login and link requests apart, and ties a link to the user who asked', async () => {
    const attacker = await phoneSignIn();
    const victimEmail = newEmail();
    await as(attacker, 'POST', '/me/identities/email/request', { email: victimEmail });
    const { token } = linkSentTo(victimEmail);
    // The victim opens the attacker's link: it neither signs them in nor links anything.
    expect(errorOf(await verifyLink(token)).code).toBe('MAGIC_LINK_INVALID');
    const victim = await phoneSignIn();
    const wrongUser = await as(victim, 'POST', '/me/identities/email/verify', { token });
    expect(errorOf(wrongUser).code).toBe('MAGIC_LINK_INVALID');

    // A login code cannot be used to link.
    const phone = newPhone();
    await call('POST', '/auth/otp/request', { payload: { phone } });
    const emailUser = await emailSignIn();
    const misuse = await as(emailUser, 'POST', '/me/identities/phone/verify', {
      phone,
      code: codeSentTo(phone),
    });
    expect(errorOf(misuse).code).toBe('OTP_EXPIRED');
  });

  it('needs a signed-in user', async () => {
    const response = await call('POST', '/me/identities/email/request', {
      payload: { email: newEmail() },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('/v1/me', () => {
  it('returns the profile with masked identities', async () => {
    const phone = newPhone();
    const session = await phoneSignIn(phone);
    const response = await as(session, 'GET', '/me');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).not.toContain(phone.slice(4));
    expect(MeSchema.parse(response.json())).toMatchObject({
      id: session.user.id,
      displayName: null,
      badges: ['phone_verified'],
      identities: [{ type: 'phone', maskedValue: `+252 61 ••• ••${phone.slice(-2)}` }],
      defaultCity: null,
      avatarMediaId: null,
    });
    expect((await call('GET', '/me')).statusCode).toBe(401);
  });

  it('updates name, language and city, and clears the city with null', async () => {
    const session = await phoneSignIn();
    const city = await prisma.city.findUniqueOrThrow({ where: { slug: 'mogadishu' } });
    const changes = { displayName: '  Hodan   Cali ', locale: 'ar', defaultCityId: city.id };
    const sneaky = await as(session, 'PATCH', '/me', { ...changes, role: 'admin' });
    expect(sneaky.statusCode).toBe(400);
    expect(await getMe(session)).toMatchObject({ displayName: null, role: 'user' });
    const response = await as(session, 'PATCH', '/me', changes);
    expect(response.statusCode, response.body).toBe(200);
    expect(MeSchema.parse(response.json())).toMatchObject({
      displayName: 'Hodan Cali',
      locale: 'ar',
      role: 'user',
      defaultCity: { slug: 'mogadishu', name: { en: city.nameEn } },
    });
    await as(session, 'PATCH', '/me', { defaultCityId: null });
    expect(await getMe(session)).toMatchObject({ defaultCity: null, displayName: 'Hodan Cali' });
  });

  it.each([
    [{ displayName: 'x' }, 'VALIDATION_FAILED'],
    [{ displayName: 'x'.repeat(41) }, 'VALIDATION_FAILED'],
    [{ displayName: 'Vodka Shop' }, 'DISPLAY_NAME_NOT_ALLOWED'],
    [{ locale: 'fr' }, 'VALIDATION_FAILED'],
    [{ defaultCityId: randomUUID() }, 'VALIDATION_FAILED'],
    [{ avatarMediaId: randomUUID() }, 'VALIDATION_FAILED'],
    [{}, 'VALIDATION_FAILED'],
  ])('rejects %j with %s', async (payload, code) => {
    const session = await phoneSignIn();
    const response = await as(session, 'PATCH', '/me', payload);
    expect(response.statusCode).toBe(400);
    expect(errorOf(response).code).toBe(code);
  });

  it("accepts only the user's own processed avatar", async () => {
    const [owner, other] = [await phoneSignIn(), await phoneSignIn()];
    const media = await prisma.media.create({
      data: {
        ownerId: owner.user.id,
        kind: 'avatar',
        status: 'ready',
        storageKeyOriginal: `t/${randomUUID()}`,
      },
    });
    const payload = { avatarMediaId: media.id };
    expect((await as(other, 'PATCH', '/me', payload)).statusCode).toBe(400);
    expect((await as(owner, 'PATCH', '/me', payload)).statusCode).toBe(200);
  });
});

describe('/v1/me/sessions', () => {
  it('lists live sessions and ends one of them', async () => {
    const phone = newPhone();
    const laptop = await phoneSignIn(phone);
    await clearRateLimits();
    const mobile = await phoneSignIn(phone);
    // Rotation must not add an entry.
    const rotated = await call('POST', '/auth/refresh', {
      client: laptop.client,
      payload: { refreshToken: laptop.refreshToken, deviceId: laptop.client.deviceId },
    });
    const laptopNow = signedInAgain(rotated, laptop);

    const { sessions } = SessionListSchema.parse((await as(mobile, 'GET', '/me/sessions')).json());
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.isCurrent)).toHaveLength(1);
    const target = sessions.find((s) => !s.isCurrent);
    expect(target?.ip).toBe(laptop.client.ip);
    expect(Date.parse(target?.lastActiveAt ?? '')).toBeGreaterThan(
      Date.parse(target?.signedInAt ?? ''),
    );

    const ended = await as(mobile, 'DELETE', `/me/sessions/${target?.id ?? ''}`);
    expect(ended.statusCode).toBe(204);
    expect((await as(laptopNow, 'GET', '/me')).statusCode).toBe(401);
    expect((await as(mobile, 'GET', '/me')).statusCode).toBe(200);
    const again = await as(mobile, 'DELETE', `/me/sessions/${target?.id ?? ''}`);
    expect(again.statusCode).toBe(404);
  });

  it("cannot end another user's session", async () => {
    const [mine, theirs] = [await phoneSignIn(), await phoneSignIn()];
    const { sessions } = SessionListSchema.parse((await as(theirs, 'GET', '/me/sessions')).json());
    const response = await as(mine, 'DELETE', `/me/sessions/${sessions[0]?.id ?? ''}`);
    expect(response.statusCode).toBe(404);
    expect((await as(theirs, 'GET', '/me')).statusCode).toBe(200);
    expect((await as(mine, 'DELETE', '/me/sessions/not-a-uuid')).statusCode).toBe(400);
  });
});

function signedInAgain(
  response: { statusCode: number; body: string; json: () => unknown },
  previous: Session,
): Session {
  expect(response.statusCode, response.body).toBe(200);
  const pair = response.json() as Omit<OtpVerifyResponse, 'isNewUser'>;
  secrets.add(pair.accessToken).add(pair.refreshToken);
  return { ...previous, ...pair };
}

/** A user with data in every table that deletion and export touch. */
async function populatedUser() {
  const phone = newPhone();
  const email = newEmail();
  const session = await phoneSignIn(phone);
  expect((await linkEmail(session, email)).statusCode).toBe(200);
  const userId = session.user.id;
  // Unique, so the raw search after deletion cannot match another test's user.
  const displayName = `Ayaan ${randomUUID().slice(0, 8)}`;
  const [category, city, stranger] = await Promise.all([
    prisma.category.findUniqueOrThrow({ where: { slug: 'books' } }),
    prisma.city.findUniqueOrThrow({ where: { slug: 'mogadishu' } }),
    prisma.user.create({ data: { displayName: 'Stranger Danger' } }),
  ]);
  const avatar = await prisma.media.create({
    data: {
      ownerId: userId,
      kind: 'avatar',
      status: 'ready',
      storageKeyOriginal: `t/${randomUUID()}`,
    },
  });
  await as(session, 'PATCH', '/me', {
    displayName,
    defaultCityId: city.id,
    avatarMediaId: avatar.id,
  });
  const listing = (sellerId: string, status: 'active' | 'draft' | 'sold') =>
    prisma.listing.create({
      data: {
        sellerId,
        categoryId: category.id,
        cityId: city.id,
        title: `Book ${status}`,
        description: 'A good book, barely used at all.',
        priceMinor: 1_250n,
        condition: 'good',
        landmarkText: 'near KM4',
        status,
      },
    });
  const own = [
    await listing(userId, 'active'),
    await listing(userId, 'draft'),
    await listing(userId, 'sold'),
  ];
  const liked = await listing(stranger.id, 'active');
  await prisma.listing.update({ where: { id: liked.id }, data: { favoriteCount: 3 } });
  await prisma.favorite.create({ data: { userId, listingId: liked.id } });
  await prisma.savedSearch.create({ data: { userId, query: { q: 'laptop' } } });
  await prisma.pushToken.create({
    data: { userId, deviceId: 'd', token: `push-${randomUUID()}`, platform: 'android' },
  });
  await prisma.notification.create({
    data: { userId, eventId: randomUUID(), type: 'test', payload: { a: 1 }, channel: 'in_app' },
  });
  await prisma.notificationPreference.create({
    data: { userId, type: 'listing_expired', channel: 'push', enabled: false },
  });
  await prisma.block.create({ data: { blockerId: userId, blockedId: stranger.id } });
  await prisma.userVerification.create({ data: { userId, type: 'id_document' } });
  // The device was recorded when signing in.
  await prisma.report.create({
    data: { reporterId: userId, targetType: 'listing', targetId: liked.id, reason: 'scam' },
  });
  return { session, userId, displayName, phone, email, own, liked, avatar, stranger };
}

describe('GET /v1/me/export', () => {
  it("returns all of the user's data and none of anyone else's, or our secrets", async () => {
    const user = await populatedUser();
    const response = await as(user.session, 'GET', '/me/export');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['content-disposition']).toContain('attachment');
    expect(response.headers['cache-control']).toBe('no-store');
    const data = AccountExportSchema.parse(response.json());

    expect(data.profile).toMatchObject({
      id: user.userId,
      displayName: user.displayName,
      ...LEGAL_VERSIONS,
      defaultCity: { slug: 'mogadishu' },
    });
    expect(data.identities.map((i) => i.valueNormalized)).toEqual([user.phone, user.email]);
    expect(data.listings.map((l) => [l.title, l.priceMinor, l.landmarkText])).toEqual([
      ['Book active', '1250', 'near KM4'],
      ['Book draft', '1250', 'near KM4'],
      ['Book sold', '1250', 'near KM4'],
    ]);
    expect(data.favorites).toEqual([expect.objectContaining({ listingId: user.liked.id })]);
    expect(data.savedSearches).toEqual([expect.objectContaining({ query: { q: 'laptop' } })]);
    for (const section of [
      'verifications',
      'sessions',
      'media',
      'reportsFiled',
      'blocks',
      'notifications',
      'notificationPreferences',
      'pushDevices',
    ] as const) {
      expect(data[section], section).toHaveLength(1);
    }
    expect(data.securityLog.map((entry) => entry.action)).toEqual([
      'auth.login',
      'auth.identity_linked',
    ]);
    expect([data.appeals, data.strikes]).toEqual([[], []]);
    expect(response.body).not.toMatch(/Stranger|[Hh]ash|push-|trustScore|riskFlags/);
  });

  it('is limited to 5 per day', async () => {
    const session = await phoneSignIn();
    for (let i = 0; i < 5; i++) {
      expect((await as(session, 'GET', '/me/export')).statusCode).toBe(200);
    }
    expect((await as(session, 'GET', '/me/export')).statusCode).toBe(429);
  });
});

describe('DELETE /v1/me', () => {
  it('leaves no personal data behind and ends access at once', async () => {
    const user = await populatedUser();
    const { userId, session, phone, email } = user;
    const response = await as(session, 'DELETE', '/me');
    expect(response.statusCode, response.body).toBe(204);

    // users / user_identities
    const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(row).toMatchObject({
      displayName: 'Deleted user',
      status: 'deleted',
      avatarMediaId: null,
      defaultCityId: null,
      lastActiveAt: null,
    });
    expect(row.deletedAt).toBeInstanceOf(Date);
    expect(await prisma.userIdentity.count({ where: { userId } })).toBe(0);

    // No phone, email or name in any row of any table, by raw search.
    const needles = [phone, email, user.displayName];
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
    expect(tables.length).toBeGreaterThan(30);
    for (const { table_name: table } of tables) {
      for (const needle of needles) {
        const [hit] = await prisma.$queryRawUnsafe<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM "${table}" t WHERE strpos(t::text, $1) > 0`,
          needle,
        );
        expect(hit?.n, `${table} still contains ${needle}`).toBe(0);
      }
    }

    // sessions
    const sessions = await prisma.session.findMany({ where: { userId } });
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) {
      expect(s).toMatchObject({ ip: null, deviceId: 'deleted', appVersion: null });
      expect(s.revokedAt).toBeInstanceOf(Date);
    }
    expect((await as(session, 'GET', '/me')).statusCode).toBe(401);
    const refresh = await call('POST', '/auth/refresh', {
      client: session.client,
      payload: { refreshToken: session.refreshToken, deviceId: session.client.deviceId },
    });
    expect(refresh.statusCode).toBe(401);

    // listings
    const listings = await prisma.listing.findMany({
      where: { sellerId: userId },
      include: { statusHistory: true },
    });
    expect(listings).toHaveLength(3);
    for (const listing of listings) {
      expect(listing).toMatchObject({ status: 'removed', landmarkText: null });
      expect(listing.deletedAt).toBeInstanceOf(Date);
      expect(listing.statusHistory).toEqual([
        expect.objectContaining({ toStatus: 'removed', reason: 'account_deleted' }),
      ]);
    }
    expect(listings.map((l) => l.statusHistory[0]?.fromStatus).sort()).toEqual([
      'active',
      'draft',
      'sold',
    ]);
    expect(
      await prisma.outbox.count({
        where: { event: 'listing.removed', aggregateId: { in: user.own.map((l) => l.id) } },
      }),
    ).toBe(3);

    // activity
    const where = { where: { userId } };
    expect(await prisma.favorite.count(where)).toBe(0);
    expect(await prisma.savedSearch.count(where)).toBe(0);
    expect(await prisma.pushToken.count(where)).toBe(0);
    expect(await prisma.notification.count(where)).toBe(0);
    expect(await prisma.notificationPreference.count(where)).toBe(0);
    expect(await prisma.userVerification.count(where)).toBe(0);
    expect(await prisma.deviceFingerprint.count(where)).toBe(0);
    expect(await prisma.block.count({ where: { blockerId: userId } })).toBe(0);
    const liked = await prisma.listing.findUniqueOrThrow({ where: { id: user.liked.id } });
    expect(liked).toMatchObject({ favoriteCount: 2, status: 'active' });

    // media
    const avatar = await prisma.media.findUniqueOrThrow({ where: { id: user.avatar.id } });
    expect(avatar.deletedAt).toBeInstanceOf(Date);
    const job = await app.get<Queue>(getQueueToken(QUEUES.media)).getJob(`purge-${userId}`);
    expect(job).toMatchObject({ name: 'media.purge', data: { ownerId: userId } });

    expect(
      await prisma.auditLog.findFirst({ where: { actorId: userId, action: 'account.deleted' } }),
    ).toMatchObject({ diff: { listingsRemoved: 3, mediaMarked: 1 } });
  });

  it('frees the phone number for a new, separate account', async () => {
    const phone = newPhone();
    const first = await phoneSignIn(phone);
    expect((await as(first, 'DELETE', '/me')).statusCode).toBe(204);
    await clearRateLimits();
    const second = await phoneSignIn(phone);
    expect(second.isNewUser).toBe(true);
    expect(second.user.id).not.toBe(first.user.id);
  });

  it('stays clean when deletion races a sign-in, a refresh, a link and a profile change', async () => {
    for (let i = 0; i < 8; i++) {
      const phone = newPhone();
      const session = await phoneSignIn(phone);
      const email = newEmail();
      await clearRateLimits();
      const other = newClient();
      await call('POST', '/auth/otp/request', { client: other, payload: { phone } });
      const code = codeSentTo(phone);
      await as(session, 'POST', '/me/identities/email/request', { email });
      const { token } = linkSentTo(email);
      await clearRateLimits();

      const wait = new Promise((resolve) => setTimeout(resolve, i * 2));
      const results = await Promise.all([
        wait.then(() => as(session, 'DELETE', '/me')),
        as(session, 'PATCH', '/me', { displayName: 'Racing Name' }),
        as(session, 'POST', '/me/identities/email/verify', { token }),
        call('POST', '/auth/refresh', {
          client: session.client,
          payload: { refreshToken: session.refreshToken, deviceId: session.client.deviceId },
        }),
        call('POST', '/auth/otp/verify', {
          client: other,
          payload: { phone, code, ...deviceFields(other), consent: LEGAL_VERSIONS },
        }),
      ]);
      expect(results.map((r) => r.statusCode).filter((status) => status >= 500)).toEqual([]);
      expect(results[0].statusCode).toBe(204);
      const userId = session.user.id;
      expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
        status: 'deleted',
        displayName: 'Deleted user',
      });
      expect(await prisma.userIdentity.count({ where: { userId } })).toBe(0);
      expect(await prisma.session.count({ where: { userId, revokedAt: null } })).toBe(0);
    }
  }, 30_000);
});

describe('logging', () => {
  it('never writes a phone number, email, code or token to the logs', async () => {
    await new Promise((resolve) => setImmediate(resolve));
    const logs = logChunks.join('');
    expect(logs).toContain('/v1/auth/email/magic-link');
    expect(secrets.size).toBeGreaterThan(50);
    const leaked = [...secrets].filter((secret) =>
      new RegExp(
        `(?<![0-9A-Za-z])${secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9A-Za-z])`,
      ).test(logs),
    );
    expect(leaked).toEqual([]);
  });
});
