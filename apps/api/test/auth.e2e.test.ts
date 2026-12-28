// End-to-end phone OTP sign-in against real Postgres (a throwaway database) and
// Redis (database index 14, flushed), with the console SMS provider.
import { randomInt, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';

import { Controller, Get } from '@nestjs/common';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { LEGAL_VERSIONS, OtpVerifyResponseSchema } from '@celis/contracts';
import type { ErrorResponse, OtpVerifyResponse } from '@celis/contracts';

import { CurrentUser, Public, Roles } from '../src/common/auth/auth.decorators.js';
import { createPrismaClient } from '../src/db/client.js';
import { ConsoleSmsProvider, SessionService, SmsRouter } from '../src/modules/auth/index.js';

import { createTestApp, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AuthenticatedUser } from '../src/common/request-context/request-context.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

@Controller('e2e-auth')
class AuthProbeController {
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Roles('moderator')
  @Get('moderation')
  moderation(): { ok: true } {
    return { ok: true };
  }

  @Public()
  @Get('public')
  open(@CurrentUser({ optional: true }) user: AuthenticatedUser | undefined): {
    userId: string | null;
  } {
    return { userId: user?.id ?? null };
  }
}

const WEBHOOK_SECRET = 'e2e-webhook-secret-of-at-least-24';

let app: NestFastifyApplication;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let outbox: ConsoleSmsProvider;
const logChunks: string[] = [];
/** Every phone number, code and token the tests used: none may appear in the logs. */
const secrets = new Set<string>();

interface Client {
  deviceId: string;
  ip: string;
}

function newClient(): Client {
  return {
    deviceId: randomUUID(),
    ip: `10.${String(randomInt(1, 255))}.${String(randomInt(1, 255))}.${String(randomInt(1, 255))}`,
  };
}

/** A fresh Hormuud number in national format, plus its E.164 form. */
function newPhone(): { input: string; e164: string } {
  const subscriber = String(randomInt(0, 10_000_000)).padStart(7, '0');
  const e164 = `+25261${subscriber}`;
  secrets.add(e164);
  secrets.add(`61${subscriber}`);
  return { input: `061${subscriber}`, e164 };
}

async function post(path: string, client: Client, payload?: object, token?: string) {
  const response = await app.inject({
    method: 'POST',
    url: `/v1${path}`,
    remoteAddress: client.ip,
    headers: {
      'x-device-id': client.deviceId,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(payload ? { payload } : {}),
  });
  return response;
}

async function get(path: string, client: Client, token?: string) {
  return app.inject({
    method: 'GET',
    url: `/v1${path}`,
    remoteAddress: client.ip,
    headers: {
      'x-device-id': client.deviceId,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function requestCode(phone: string, client: Client, locale = 'so'): Promise<string> {
  const response = await post('/auth/otp/request', client, { phone, locale });
  expect(response.statusCode, response.body).toBe(202);
  const e164 = `+252${phone.replace(/^0/, '')}`;
  const sms = outbox.lastTo(e164);
  const code = /\b(\d{6})\b/.exec(sms?.message ?? '')?.[1];
  if (!code) throw new Error('no code in the console outbox');
  secrets.add(code);
  return code;
}

async function signIn(
  client: Client,
  phone = newPhone(),
  locale = 'so',
): Promise<OtpVerifyResponse & { phone: { input: string; e164: string } }> {
  const code = await requestCode(phone.input, client, locale);
  const response = await post('/auth/otp/verify', client, {
    phone: phone.input,
    code,
    deviceId: client.deviceId,
    platform: 'android',
    appVersion: '1.0.0',
    consent: LEGAL_VERSIONS,
  });
  expect(response.statusCode, response.body).toBe(200);
  const body = OtpVerifyResponseSchema.parse(response.json());
  secrets.add(body.accessToken);
  secrets.add(body.refreshToken);
  return { ...body, phone };
}

async function refresh(refreshToken: string, client: Client) {
  const response = await post('/auth/refresh', client, { refreshToken, deviceId: client.deviceId });
  if (response.statusCode === 200) {
    const body = response.json<OtpVerifyResponse>();
    secrets.add(body.accessToken);
    secrets.add(body.refreshToken);
  }
  return response;
}

/** Resets the OTP request counters (number, device, IP) so a test can sign in again at once. */
async function clearOtpLimits(): Promise<void> {
  const keys = await redis.keys('rl:otp-request*');
  if (keys.length > 0) await redis.del(...keys);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function errorOf(response: { json: () => unknown }): ErrorResponse['error'] {
  return (response.json() as ErrorResponse).error;
}

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_auth' });
  const base = loadTestConfig();
  const redisUrl = new URL(base.redisUrl);
  redisUrl.pathname = '/14';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();

  const config = loadTestConfig({
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    LOG_LEVEL: 'debug',
    SMS_CONSOLE_ENABLED: 'true',
    SMS_WEBHOOK_SECRET: WEBHOOK_SECRET,
    // Configured so delivery reports can be parsed; never called while the console provider is on.
    HORMUUD_SMS_URL: 'https://hormuud.invalid/send',
    HORMUUD_SMS_USERNAME: 'celis',
    HORMUUD_SMS_PASSWORD: 'unused',
    HORMUUD_SMS_SENDER_ID: 'Celis',
    ALLOW_INTL_OTP: 'false',
  });
  const logDestination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      logChunks.push(chunk.toString('utf8'));
      callback();
    },
  });
  app = await createTestApp(config, { controllers: [AuthProbeController], logDestination });
  outbox = app.get(SmsRouter).provider('console') as ConsoleSmsProvider;
  prisma = createPrismaClient(db.url);
}, 120_000);

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
  await redis.flushdb();
  redis.disconnect();
  await db.drop();
});

describe('POST /v1/auth/otp/request', () => {
  it('sends a localised code by SMS and stores only its hash', async () => {
    const client = newClient();
    const phone = newPhone();
    const response = await post('/auth/otp/request', client, { phone: phone.input, locale: 'en' });
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ expiresInSec: 300, resendAfterSec: 60 });

    const sms = outbox.lastTo(phone.e164);
    expect(sms?.message).toMatch(/^Celis: your code is \d{6}\. .*Never share this code/);
    const code = /\d{6}/.exec(sms?.message ?? '')?.[0] ?? '';
    secrets.add(code);

    const row = await prisma.otpRequest.findFirstOrThrow({ where: { identityValue: phone.e164 } });
    expect(row).toMatchObject({
      provider: 'console',
      deliveryStatus: 'delivered',
      locale: 'en',
      attempts: 0,
      consumedAt: null,
      deviceId: client.deviceId,
    });
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toContain(code);
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeCloseTo(300_000, -3);
  });

  it('answers the same way whether or not the number has an account', async () => {
    const existing = await signIn(newClient());
    await clearOtpLimits();
    const forExisting = await post('/auth/otp/request', newClient(), {
      phone: existing.phone.input,
    });
    const forNew = await post('/auth/otp/request', newClient(), { phone: newPhone().input });
    expect(forExisting.statusCode).toBe(forNew.statusCode);
    expect(forExisting.json()).toEqual(forNew.json());
  });

  it('requires X-Device-Id', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/otp/request',
      payload: { phone: newPhone().input },
    });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response).code).toBe('DEVICE_ID_REQUIRED');
  });

  it.each([
    ['+447911123456', 'not_somali'],
    ['0151234567', 'not_mobile'],
    ['0612345abc', 'invalid_format'],
  ])('rejects %s (%s) with PHONE_NOT_SUPPORTED', async (phone, reason) => {
    const response = await post('/auth/otp/request', newClient(), { phone });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response)).toMatchObject({ code: 'PHONE_NOT_SUPPORTED', details: { reason } });
  });

  it('validates the body', async () => {
    const response = await post('/auth/otp/request', newClient(), {
      phone: '0612345678',
      channel: 'voice',
    });
    expect(response.statusCode).toBe(400);
    expect(errorOf(response).code).toBe('VALIDATION_FAILED');
  });
});

describe('OTP rate limits', () => {
  it('allows 1 request per 60 s per device (429 with Retry-After)', async () => {
    const client = newClient();
    await requestCode(newPhone().input, client);
    const second = await post('/auth/otp/request', client, { phone: newPhone().input });
    expect(second.statusCode).toBe(429);
    expect(errorOf(second).code).toBe('RATE_LIMITED');
    expect(Number(second.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('allows 1 request per 60 s per number, across devices', async () => {
    const phone = newPhone();
    await requestCode(phone.input, newClient());
    const second = await post('/auth/otp/request', newClient(), { phone: phone.e164 });
    expect(second.statusCode).toBe(429);
    expect(errorOf(second).code).toBe('RATE_LIMITED');
  });

  it.each([
    [3600, 5],
    [86_400, 10],
  ])(
    'enforces the per-number limit over %i s (%i requests, fresh devices)',
    async (window, max) => {
      const phone = newPhone();
      // Clear the other windows between requests so only this one counts.
      const clearOthers = async () => {
        const keys = await redis.keys('rl:otp-request*');
        const others = keys.filter(
          (key) => !new RegExp(`^rl:otp-request-phone:.+:${String(window)}:\\d+$`).test(key),
        );
        if (others.length > 0) await redis.del(...others);
      };
      for (let i = 0; i < max; i++) {
        await clearOthers();
        const response = await post('/auth/otp/request', newClient(), { phone: phone.input });
        expect(response.statusCode, `request ${String(i + 1)}`).toBe(202);
      }
      await clearOthers();
      const blocked = await post('/auth/otp/request', newClient(), { phone: phone.input });
      expect(blocked.statusCode).toBe(429);
    },
  );

  it('caps requests per IP (30 per hour)', async () => {
    const ip = '10.200.200.200';
    for (let i = 0; i < 30; i++) {
      const response = await post(
        '/auth/otp/request',
        { ip, deviceId: randomUUID() },
        { phone: newPhone().input },
      );
      expect(response.statusCode, `request ${String(i + 1)}`).toBe(202);
    }
    const blocked = await post(
      '/auth/otp/request',
      { ip, deviceId: randomUUID() },
      { phone: newPhone().input },
    );
    expect(blocked.statusCode).toBe(429);
  });

  it('enforces 5 per hour per device (sliding window, fresh numbers)', async () => {
    const client = newClient();
    const keyPrefix = `rl:otp-request:device:${client.deviceId}:60:`;
    for (let i = 0; i < 5; i++) {
      // Clear the 60 s window so only the hourly window counts.
      for (const key of await redis.keys(`${keyPrefix}*`)) await redis.del(key);
      const response = await post('/auth/otp/request', client, { phone: newPhone().input });
      expect(response.statusCode, `request ${String(i + 1)}`).toBe(202);
    }
    for (const key of await redis.keys(`${keyPrefix}*`)) await redis.del(key);
    const sixth = await post('/auth/otp/request', client, { phone: newPhone().input });
    expect(sixth.statusCode).toBe(429);
  });
});

describe('POST /v1/auth/otp/verify', () => {
  it('creates the account on first sign-in and signs in again later', async () => {
    const client = newClient();
    const first = await signIn(client, newPhone(), 'ar');
    expect(first.isNewUser).toBe(true);
    expect(first.accessTokenExpiresIn).toBe(900);
    expect(first.user).toMatchObject({
      role: 'user',
      status: 'active',
      locale: 'ar',
      trustTier: 'new',
      phone: first.phone.e164,
      displayName: null,
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: first.user.id },
      include: { identities: true },
    });
    expect(user).toMatchObject({ status: 'active', role: 'user', trustScore: 50, locale: 'ar' });
    expect(user.identities).toEqual([
      expect.objectContaining({
        type: 'phone',
        valueNormalized: first.phone.e164,
        isPrimary: true,
        verifiedAt: expect.any(Date) as Date,
      }),
    ]);

    await clearOtpLimits();
    const again = await signIn(newClient(), first.phone);
    expect(again.isNewUser).toBe(false);
    expect(again.user.id).toBe(first.user.id);

    const logins = await prisma.auditLog.findMany({
      where: { actorId: first.user.id, action: 'auth.login' },
      orderBy: { createdAt: 'asc' },
    });
    expect(logins).toHaveLength(2);
    expect(logins[0]?.diff).toMatchObject({
      method: 'phone_otp',
      isNewUser: true,
      platform: 'android',
    });
    expect(JSON.stringify(logins)).not.toContain(first.phone.e164);
  });

  it('counts wrong codes: 5 attempts, then the code is dead', async () => {
    const client = newClient();
    const phone = newPhone();
    const code = await requestCode(phone.input, client);
    const wrong = code === '000000' ? '111111' : '000000';
    const body = { phone: phone.input, deviceId: client.deviceId, platform: 'ios' };
    for (const remaining of [4, 3, 2, 1]) {
      const response = await post('/auth/otp/verify', client, { ...body, code: wrong });
      expect(response.statusCode).toBe(400);
      expect(errorOf(response)).toMatchObject({
        code: 'OTP_INVALID',
        details: { attemptsRemaining: remaining },
      });
    }
    const fifth = await post('/auth/otp/verify', client, { ...body, code: wrong });
    expect(errorOf(fifth).code).toBe('OTP_ATTEMPTS_EXCEEDED');
    const correctTooLate = await post('/auth/otp/verify', client, { ...body, code });
    expect(errorOf(correctTooLate).code).toBe('OTP_ATTEMPTS_EXCEEDED');
    const row = await prisma.otpRequest.findFirstOrThrow({ where: { identityValue: phone.e164 } });
    expect(row.attempts).toBe(5);
  });

  it('accepts a code only once', async () => {
    const client = newClient();
    const phone = newPhone();
    const code = await requestCode(phone.input, client);
    const body = {
      phone: phone.input,
      code,
      deviceId: client.deviceId,
      platform: 'web',
      consent: LEGAL_VERSIONS,
    };
    expect((await post('/auth/otp/verify', client, body)).statusCode).toBe(200);
    const replay = await post('/auth/otp/verify', client, body);
    expect(replay.statusCode).toBe(400);
    expect(errorOf(replay).code).toBe('OTP_EXPIRED');
  });

  it('rejects an expired code', async () => {
    const client = newClient();
    const phone = newPhone();
    const code = await requestCode(phone.input, client);
    await prisma.otpRequest.updateMany({
      where: { identityValue: phone.e164 },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const response = await post('/auth/otp/verify', client, {
      phone: phone.input,
      code,
      deviceId: client.deviceId,
      platform: 'android',
    });
    expect(errorOf(response).code).toBe('OTP_EXPIRED');
  });

  it('rejects a code that was never requested', async () => {
    const client = newClient();
    const response = await post('/auth/otp/verify', client, {
      phone: newPhone().input,
      code: '123456',
      deviceId: client.deviceId,
      platform: 'android',
    });
    expect(errorOf(response).code).toBe('OTP_EXPIRED');
  });
});

describe('tokens and sessions', () => {
  it('full flow: verify → use → refresh (rotated) → logout', async () => {
    const client = newClient();
    const session = await signIn(client);

    const me = await get('/e2e-auth/me', client, session.accessToken);
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ id: session.user.id, role: 'user', status: 'active' });

    const refreshed = await refresh(session.refreshToken, client);
    expect(refreshed.statusCode).toBe(200);
    const pair = refreshed.json<OtpVerifyResponse>();
    expect(pair.refreshToken).not.toBe(session.refreshToken);
    expect(pair.user.id).toBe(session.user.id);
    expect(pair.user.phone).toBe(session.phone.e164);
    expect((await get('/e2e-auth/me', client, pair.accessToken)).statusCode).toBe(200);

    const rows = await prisma.session.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ revokedReason: 'rotated', replacedById: rows[1]?.id });
    expect(rows[1]).toMatchObject({ revokedAt: null, familyId: rows[0]?.familyId });
    for (const row of rows) {
      expect(row.refreshTokenHash).not.toBe(session.refreshToken);
      expect(row.refreshTokenHash).not.toBe(pair.refreshToken);
    }

    const logout = await post('/auth/logout', client, undefined, pair.accessToken);
    expect(logout.statusCode).toBe(204);
    // The access token dies with its family, before its 15 minutes are up.
    const after = await get('/e2e-auth/me', client, pair.accessToken);
    expect(after.statusCode).toBe(401);
    const refreshAfter = await refresh(pair.refreshToken, client);
    expect(refreshAfter.statusCode).toBe(401);
    expect(errorOf(refreshAfter).code).toBe('REFRESH_TOKEN_INVALID');

    const audit = await prisma.auditLog.findMany({ where: { actorId: session.user.id } });
    expect(audit.map((row) => row.action).sort()).toEqual(['auth.login', 'auth.logout']);
  });

  it('detects refresh-token reuse and revokes the whole family', async () => {
    const client = newClient();
    const session = await signIn(client);
    const first = await refresh(session.refreshToken, client);
    const current = first.json<OtpVerifyResponse>();

    // An attacker (or a replay) presents the already-rotated token.
    const reuse = await refresh(session.refreshToken, client);
    expect(reuse.statusCode).toBe(401);
    expect(errorOf(reuse).code).toBe('REFRESH_TOKEN_INVALID');

    // The legitimate holder's newer tokens are dead too.
    expect((await refresh(current.refreshToken, client)).statusCode).toBe(401);
    expect((await get('/e2e-auth/me', client, current.accessToken)).statusCode).toBe(401);

    const rows = await prisma.session.findMany({ where: { userId: session.user.id } });
    expect(rows.every((row) => row.revokedAt !== null)).toBe(true);
    expect(rows.map((row) => row.revokedReason).sort()).toEqual(['reuse_detected', 'rotated']);

    const reuseAudit = await prisma.auditLog.findFirstOrThrow({
      where: { actorId: session.user.id, action: 'auth.token_reuse' },
    });
    expect(reuseAudit).toMatchObject({ entity: 'session_family', entityId: rows[0]?.familyId });
    expect(reuseAudit.diff).toMatchObject({ reason: 'reuse_detected' });
  });

  it('leaves no live session when a refresh races a logout or a token replay', async () => {
    const sessions = app.get(SessionService);
    const { id: userId } = await prisma.user.create({ data: {} });
    const survivors: string[] = [];
    // Vary the offset so the revocation lands before, during and after the rotation.
    for (let i = 0; i < 40; i++) {
      const deviceId = randomUUID();
      const first = await prisma.$transaction((tx) =>
        sessions.create(tx, userId, { deviceId, platform: 'android' }),
      );
      const current = await sessions.rotate(first.refreshToken, { deviceId });
      const delay = new Promise((resolve) => setTimeout(resolve, Math.floor(i / 2) % 12));
      await Promise.allSettled([
        sessions.rotate(current.refreshToken, { deviceId }),
        delay.then(async () => {
          if (i % 2 === 0) await sessions.revokeFamily(first.familyId, 'logout');
          else await sessions.rotate(first.refreshToken, { deviceId });
        }),
      ]);
      const live = await prisma.session.count({
        where: { familyId: first.familyId, revokedAt: null },
      });
      if (live > 0) survivors.push(i % 2 === 0 ? 'logout' : 'replay');
    }
    expect(survivors).toEqual([]);
  }, 30_000);

  it('lets only one of two concurrent refreshes win, then ends the family', async () => {
    const client = newClient();
    const session = await signIn(client);
    const results = await Promise.all([
      refresh(session.refreshToken, client),
      refresh(session.refreshToken, client),
    ]);
    expect(results.map((response) => response.statusCode).sort()).toEqual([200, 401]);
    expect(
      await prisma.session.count({ where: { userId: session.user.id, revokedAt: null } }),
    ).toBe(0);
  });

  it('treats a refresh token presented by another device as theft', async () => {
    const client = newClient();
    const session = await signIn(client);
    const thief = newClient();
    const stolen = await refresh(session.refreshToken, thief);
    expect(stolen.statusCode).toBe(401);
    expect((await refresh(session.refreshToken, client)).statusCode).toBe(401);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { actorId: session.user.id, action: 'auth.token_reuse' },
    });
    expect(audit.diff).toMatchObject({
      reason: 'device_mismatch',
      presentedByDeviceId: thief.deviceId,
    });
  });

  it('rejects unknown and malformed refresh tokens without side effects', async () => {
    const client = newClient();
    const unknown = await refresh('x'.repeat(43), client);
    expect(unknown.statusCode).toBe(401);
    expect(errorOf(unknown).code).toBe('REFRESH_TOKEN_INVALID');
    const malformed = await post('/auth/refresh', client, {
      refreshToken: 'short',
      deviceId: client.deviceId,
    });
    expect(malformed.statusCode).toBe(400);
  });

  it('a new sign-in on the same device ends the previous session there', async () => {
    const client = newClient();
    const phone = newPhone();
    const first = await signIn(client, phone);
    await clearOtpLimits();
    const second = await signIn(client, phone);
    expect((await refresh(first.refreshToken, client)).statusCode).toBe(401);
    expect((await get('/e2e-auth/me', client, first.accessToken)).statusCode).toBe(401);
    expect((await refresh(second.refreshToken, client)).statusCode).toBe(200);
  });

  it('logout-all ends every device', async () => {
    const phone = newPhone();
    const phoneClient = newClient();
    const tabletClient = newClient();
    const onPhone = await signIn(phoneClient, phone);
    await clearOtpLimits();
    const onTablet = await signIn(tabletClient, phone);

    const response = await post('/auth/logout-all', phoneClient, undefined, onPhone.accessToken);
    expect(response.statusCode).toBe(204);
    expect((await refresh(onPhone.refreshToken, phoneClient)).statusCode).toBe(401);
    expect((await refresh(onTablet.refreshToken, tabletClient)).statusCode).toBe(401);
    expect((await get('/e2e-auth/me', tabletClient, onTablet.accessToken)).statusCode).toBe(401);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { actorId: onPhone.user.id, action: 'auth.logout_all' },
    });
    expect(audit.diff).toEqual({ familiesRevoked: 2 });
  });
});

describe('guards', () => {
  it('requires a valid bearer token on protected routes', async () => {
    const client = newClient();
    expect((await get('/e2e-auth/me', client)).statusCode).toBe(401);
    const garbage = await get('/e2e-auth/me', client, 'not-a-jwt');
    expect(garbage.statusCode).toBe(401);
    expect(errorOf(garbage).code).toBe('UNAUTHENTICATED');
    expect((await post('/auth/logout', client)).statusCode).toBe(401);
  });

  it('reads the token on public routes when present', async () => {
    const client = newClient();
    const session = await signIn(client);
    expect((await get('/e2e-auth/public', client)).json()).toEqual({ userId: null });
    expect((await get('/e2e-auth/public', client, session.accessToken)).json()).toEqual({
      userId: session.user.id,
    });
    expect((await get('/e2e-auth/public', client, 'garbage')).json()).toEqual({ userId: null });
  });

  it('enforces roles from the database, with admins passing', async () => {
    const client = newClient();
    const session = await signIn(client);
    const forbidden = await get('/e2e-auth/moderation', client, session.accessToken);
    expect(forbidden.statusCode).toBe(403);
    expect(errorOf(forbidden).code).toBe('FORBIDDEN');

    await prisma.user.update({ where: { id: session.user.id }, data: { role: 'moderator' } });
    expect((await get('/e2e-auth/moderation', client, session.accessToken)).statusCode).toBe(200);
    await prisma.user.update({ where: { id: session.user.id }, data: { role: 'admin' } });
    expect((await get('/e2e-auth/moderation', client, session.accessToken)).statusCode).toBe(200);
  });

  it('blocks a banned user everywhere with ACCOUNT_BANNED', async () => {
    const client = newClient();
    const session = await signIn(client);
    await prisma.user.update({ where: { id: session.user.id }, data: { status: 'banned' } });

    const me = await get('/e2e-auth/me', client, session.accessToken);
    expect(me.statusCode).toBe(403);
    expect(errorOf(me).code).toBe('ACCOUNT_BANNED');

    const refreshed = await refresh(session.refreshToken, client);
    expect(refreshed.statusCode).toBe(403);
    expect(errorOf(refreshed).code).toBe('ACCOUNT_BANNED');

    const otherDevice = newClient();
    await clearOtpLimits();
    const code = await requestCode(session.phone.input, otherDevice);
    const verify = await post('/auth/otp/verify', otherDevice, {
      phone: session.phone.input,
      code,
      deviceId: otherDevice.deviceId,
      platform: 'android',
    });
    expect(verify.statusCode).toBe(403);
    expect(errorOf(verify).code).toBe('ACCOUNT_BANNED');
    expect(
      await prisma.session.count({ where: { userId: session.user.id, revokedAt: null } }),
    ).toBe(0);
  });

  it('blocks a suspended user with ACCOUNT_SUSPENDED', async () => {
    const client = newClient();
    const session = await signIn(client);
    await prisma.user.update({ where: { id: session.user.id }, data: { status: 'suspended' } });
    const me = await get('/e2e-auth/me', client, session.accessToken);
    expect(me.statusCode).toBe(403);
    expect(errorOf(me).code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('POST /v1/webhooks/sms/:provider', () => {
  it('records delivery reports for known messages, with the shared secret', async () => {
    const row = await prisma.otpRequest.create({
      data: {
        identityValue: '+252610000999',
        channel: 'sms',
        provider: 'hormuud',
        providerMessageId: 'h-e2e-1',
        deliveryStatus: 'accepted',
        codeHash: 'x'.repeat(64),
        expiresAt: new Date(Date.now() + 300_000),
      },
    });
    const report = { MessageID: 'h-e2e-1', Status: 'DELIVRD' };
    const denied = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/sms/hormuud',
      headers: { 'x-webhook-secret': 'wrong-secret-wrong-secret' },
      payload: report,
    });
    expect(denied.statusCode).toBe(401);

    const accepted = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/sms/hormuud',
      headers: { 'x-webhook-secret': WEBHOOK_SECRET },
      payload: report,
    });
    expect(accepted.statusCode).toBe(204);
    const updated = await prisma.otpRequest.findUniqueOrThrow({ where: { id: row.id } });
    expect(updated.deliveryStatus).toBe('delivered');

    const unconfigured = await app.inject({
      method: 'POST',
      url: '/v1/webhooks/sms/telesom',
      headers: { 'x-webhook-secret': WEBHOOK_SECRET },
      payload: report,
    });
    expect(unconfigured.statusCode).toBe(404);
  });
});

describe('logging', () => {
  it('never writes a phone number, OTP code or token to the logs', async () => {
    // Let pino flush.
    await new Promise((resolve) => setImmediate(resolve));
    const logs = logChunks.join('');
    expect(logs.length).toBeGreaterThan(1000);
    expect(logs).toContain('/v1/auth/otp/request');
    expect(secrets.size).toBeGreaterThan(50);
    // Digit-bounded match: a 6-digit code must not be "found" inside a timestamp or UUID.
    const leaked = [...secrets].filter((secret) =>
      new RegExp(`(?<![0-9A-Za-z])${escapeRegExp(secret)}(?![0-9A-Za-z])`).test(logs),
    );
    expect(leaked).toEqual([]);
  });
});
