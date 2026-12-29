// Notifications end to end: throwaway Postgres database, Redis database index 11
// (flushed), and the real worker with a fake FCM. Quiet hours depend on the clock,
// so tests about normal push and SMS pass a time instead of using the queue.
import { generateKeyPairSync, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  LEGAL_VERSIONS,
  NotificationPageSchema,
  NotificationPreferencesSchema,
  OtpVerifyResponseSchema,
} from '@celis/contracts';
import type { ErrorResponse, NotificationType } from '@celis/contracts';
import type { Locale } from '@celis/i18n';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { EmailProvider } from '../src/infra/email/email-provider.js';
import { PushProvider, PushSendError } from '../src/infra/push/push-provider.js';
import { QUEUES } from '../src/infra/queue/queue.module.js';
import { SmsRouter } from '../src/modules/auth/index.js';
import { ListingExpiryService } from '../src/modules/listings/index.js';
import {
  NotificationDeliveryService,
  NotificationService,
} from '../src/modules/notifications/index.js';
import { WorkerModule } from '../src/worker.module.js';

import { makeStaff } from './support/staff.js';
import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { ListingStatus, PrismaClient } from '../src/generated/prisma/client.js';
import type { ConsoleEmailProvider } from '../src/infra/email/console-email.provider.js';
import type { PushFailure, PushMessage } from '../src/infra/push/push-provider.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { TestingModule } from '@nestjs/testing';
import type { Queue } from 'bullmq';

const DAY = 86_400_000;
/** Tomorrow in Mogadishu: later than anything the running worker looks at. */
const tomorrow = new Date(Date.now() + DAY + 3 * 3_600_000).toISOString().slice(0, 10);
const NIGHT = new Date(`${tomorrow}T02:00:00+03:00`);
const MORNING = new Date(`${tomorrow}T07:00:00+03:00`);
const NOON = new Date(`${tomorrow}T12:00:00+03:00`);

class FakePush extends PushProvider {
  readonly sent: PushMessage[] = [];
  /** Failures by token, used up one by one. */
  readonly failures = new Map<string, PushFailure[]>();

  send(message: PushMessage): Promise<void> {
    const kind = this.failures.get(message.token)?.shift();
    if (kind) return Promise.reject(new PushSendError(kind, 'FCM: test'));
    this.sent.push(message);
    return Promise.resolve();
  }

  to(token: string): PushMessage[] {
    return this.sent.filter((message) => message.token === token);
  }
}

let app: NestFastifyApplication;
let worker: TestingModule;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let place: { cityId: string; districtId: string; categoryId: string };
let notifications: NotificationService;
let delivery: NotificationDeliveryService;
const push = new FakePush();

interface User {
  id: string;
  phone: string;
  deviceId: string;
  token: string;
}
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = (user: User | null, method: Method, path: string, payload?: object) =>
  app.inject({
    method,
    url: `/v1${path}`,
    headers: user ? { authorization: `Bearer ${user.token}` } : {},
    ...(payload ? { payload } : {}),
  });
const ok = async (response: ReturnType<typeof call>, status = 200) => {
  const result = await response;
  expect(result.statusCode, result.body).toBe(status);
  return result;
};
const smsOf = (from: { get: (token: typeof SmsRouter) => SmsRouter }) =>
  from.get(SmsRouter).provider('console') as ConsoleSmsProvider;

const clearLimits = async () => {
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
};

async function signIn(
  over: { phone?: string; deviceId?: string; locale?: Locale } = {},
): Promise<User> {
  const {
    phone = `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`,
    deviceId = randomUUID(),
    locale = 'en',
  } = over;
  await clearLimits();
  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, headers: { 'x-device-id': deviceId }, payload });
  await post('/v1/auth/otp/request', { phone, locale });
  const code = /\b(\d{6})\b/.exec(smsOf(app).lastTo(phone)?.message ?? '')?.[1];
  const response = await ok(
    post('/v1/auth/otp/verify', {
      phone,
      code,
      deviceId,
      platform: 'android',
      consent: LEGAL_VERSIONS,
    }),
  );
  const body = OtpVerifyResponseSchema.parse(response.json());
  await prisma.user.update({ where: { id: body.user.id }, data: { locale } });
  return { id: body.user.id, phone, deviceId, token: body.accessToken };
}
const newToken = () => `fcm:${randomUUID()}`;
async function withPush(user: User): Promise<string> {
  const token = newToken();
  await ok(call(user, 'POST', '/me/push-tokens', { token }), 204);
  return token;
}
async function withEmail(user: User): Promise<string> {
  const address = `${randomUUID()}@celis.test`;
  await prisma.userIdentity.create({
    data: { userId: user.id, type: 'email', valueNormalized: address, verifiedAt: new Date() },
  });
  return address;
}

const list = async (seller: User, status: ListingStatus = 'active', expiresAt = NOON) =>
  (
    await prisma.listing.create({
      data: {
        sellerId: seller.id,
        ...place,
        title: 'Wooden table',
        description: 'Solid wood, a few scratches.',
        priceMinor: 4_000n,
        condition: 'good',
        status,
        publishedAt: status === 'pending_review' ? null : new Date(),
        expiresAt: status === 'pending_review' ? null : expiresAt,
      },
    })
  ).id;

const inbox = async (user: User, query = '') =>
  NotificationPageSchema.parse((await ok(call(user, 'GET', `/me/notifications${query}`))).json());
/** Waits until the worker has made a notification of this type. */
const received = async (user: User, type: NotificationType) => {
  const find = async () => (await inbox(user)).notifications.find((n) => n.type === type);
  await expect.poll(find, { timeout: 10_000 }).toBeDefined();
  const found = await find();
  if (!found) throw new Error('gone');
  return found;
};
const rows = (user: User, type: NotificationType) =>
  prisma.notification.findMany({ where: { userId: user.id, type }, orderBy: { id: 'asc' } });
const rowOf = async (user: User, type: NotificationType, channel: string) => {
  const found = (await rows(user, type)).find((row) => row.channel === channel);
  if (!found) throw new Error(`no ${channel} row`);
  return found;
};
const deliver = (id: string, now: Date, saved: string[][] = []) =>
  delivery.deliver(
    id,
    {
      delivered: saved.at(-1) ?? [],
      save: (done) => {
        saved.push(done);
        return Promise.resolve();
      },
    },
    now,
  );
const remind = (user: User, listingId: string, now: Date, expiresAt = NOON) =>
  notifications.send(
    user.id,
    'listing_expiring',
    {
      listingId,
      title: 'Wooden table',
      expiresAt: expiresAt.toISOString(),
      canRenew: true,
    },
    { now },
  );

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_notifications' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  const city = await prisma.city.findUniqueOrThrow({
    where: { slug: 'mogadishu' },
    include: { districts: { take: 1 } },
  });
  const { id: categoryId } = await prisma.category.findUniqueOrThrow({
    where: { slug: 'furniture' },
  });
  place = { cityId: city.id, districtId: city.districts[0]?.id ?? '', categoryId };

  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/11';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  config = loadTestConfig({
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    WEB_BASE_URL: 'https://celis.test',
    FCM_SERVICE_ACCOUNT: JSON.stringify({
      project_id: 'celis-test',
      client_email: 'push@celis.test',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    }),
  });
  app = await createTestApp(config);
  worker = await Test.createTestingModule({ imports: [WorkerModule.forRoot(config)] })
    .overrideProvider(PushProvider)
    .useValue(push)
    .compile();
  await worker.init();
  notifications = worker.get(NotificationService, { strict: false });
  delivery = worker.get(NotificationDeliveryService, { strict: false });
}, 60_000);

afterAll(async () => {
  await worker.close();
  await dropSearchIndex(config);
  await app.close();
  await redis.flushdb();
  await redis.quit();
  await prisma.$disconnect();
  await db.drop();
});

beforeEach(clearLimits);

describe('from event to message', () => {
  it('welcomes new users once, in the app, without SMS', async () => {
    const user = await signIn();
    const welcome = await received(user, 'welcome');
    expect(welcome).toMatchObject({ title: 'Welcome to Celis', link: null, readAt: null });
    await signIn({ phone: user.phone });
    await notifications.enqueueDue();
    expect(await rows(user, 'welcome')).toHaveLength(1);
    expect(smsOf(worker).lastTo(user.phone)).toBeUndefined();
  });

  it('tells a seller about a rejected listing, in the app and by email, in their language', async () => {
    const [seller, colleague] = [await signIn({ locale: 'so' }), await signIn()];
    const moderator = { ...colleague, ...(await makeStaff(app, prisma, colleague, 'moderator')) };
    const address = await withEmail(seller);
    const listingId = await list(seller, 'pending_review');
    await ok(
      call(moderator, 'POST', `/admin/listings/${listingId}/decision`, {
        decision: 'reject',
        reasonCode: 'poor_photos',
        note: 'SECRET NOTE',
      }),
    );
    const somali = await received(seller, 'listing_rejected');
    expect(somali.title).toBe('Xayeysiiskaaga lama aqbalin');
    expect(somali.body).toContain('Sawirradu si fiican uma muujinayaan alaabta.');
    expect(somali.link).toEqual({
      app: `celis://listing/${listingId}`,
      web: `https://celis.test/listings/${listingId}`,
    });
    // The same notification after changing the language.
    await ok(call(seller, 'PATCH', '/me', { locale: 'ar' }));
    expect((await received(seller, 'listing_rejected')).title).toBe('لم يُقبل إعلانك');

    const mailbox = worker.get<ConsoleEmailProvider>(EmailProvider, { strict: false });
    await expect.poll(() => mailbox.lastTo(address), { timeout: 10_000 }).toBeDefined();
    const mail = mailbox.lastTo(address);
    expect(mail?.text).toContain(`https://celis.test/listings/${listingId}`);
    expect(JSON.stringify([somali, mail])).not.toContain('SECRET');
    await expect
      .poll(async () => (await rowOf(seller, 'listing_rejected', 'email')).status)
      .toBe('sent');
  });

  it('records automatic rejections, and tells reporters the result', async () => {
    const [seller, buyer, colleague] = [await signIn(), await signIn(), await signIn()];
    const listingId = await list(seller);
    const { id } = (
      await ok(
        call(buyer, 'POST', '/reports', {
          targetType: 'listing',
          targetId: listingId,
          reason: 'scam',
        }),
        201,
      )
    ).json<{ id: string }>();
    const moderator = { ...colleague, ...(await makeStaff(app, prisma, colleague, 'moderator')) };
    await ok(
      call(moderator, 'POST', `/admin/listings/${listingId}/decision`, {
        decision: 'remove',
        reasonCode: 'counterfeit',
      }),
    );
    expect((await received(buyer, 'report_resolved')).body).toBe('Thank you. We took action.');
    expect((await rowOf(buyer, 'report_resolved', 'in_app')).payload).toEqual({
      reportId: id,
      outcome: 'actioned',
    });
    const strike = await received(seller, 'account_strike');
    expect(strike.body).toContain('This is your first warning.');
  });

  it('sends the third strike as one ban message, by SMS at any time', async () => {
    const [seller, colleague] = [await signIn(), await signIn()];
    const moderator = { ...colleague, ...(await makeStaff(app, prisma, colleague, 'moderator')) };
    for (let i = 0; i < 3; i++) {
      await ok(
        call(moderator, 'POST', `/admin/listings/${await list(seller)}/decision`, {
          decision: 'remove',
          reasonCode: 'counterfeit',
        }),
      );
    }
    const sms = () => smsOf(worker).lastTo(seller.phone);
    await expect.poll(sms, { timeout: 10_000 }).toBeDefined();
    expect(sms()).toMatchObject({
      message: 'Celis: your account is banned. The item appears to be a counterfeit or a copy.',
      meta: { purpose: 'transactional', operator: 'hormuud' },
    });
    // The freeze after the second strike is part of the strike's own message.
    expect(await rows(seller, 'account_strike')).toHaveLength(2);
    expect(await rows(seller, 'account_restricted')).toHaveLength(0);
  });

  it('turns expiry reminders into messages once, however often it runs', async () => {
    const seller = await signIn();
    const listingId = await list(seller, 'active', new Date(Date.now() + 2 * DAY));
    const expiry = worker.get(ListingExpiryService, { strict: false });
    await expiry.run();
    await expiry.run();
    const reminder = await received(seller, 'listing_expiring');
    expect(reminder.link?.app).toBe(`celis://listing/${listingId}`);
    // The outbox row is read again, as after a crash.
    const events = { aggregateId: seller.id, event: 'listing.expires_soon' };
    await prisma.outbox.updateMany({ where: events, data: { processedAt: null } });
    await expect
      .poll(() => prisma.outbox.count({ where: { ...events, processedAt: null } }), {
        timeout: 10_000,
      })
      .toBe(0);
    expect((await rows(seller, 'listing_expiring')).map((row) => row.channel).sort()).toEqual([
      'in_app',
      'sms',
    ]);
  });

  it('puts old news in the app only, and gives up on broken events alone', async () => {
    const user = await signIn();
    await withEmail(user);
    const event = (name: string, daysAgo: number) =>
      prisma.outbox.create({
        data: {
          aggregate: 'notification',
          aggregateId: user.id,
          event: name,
          payload: { userId: user.id },
          createdAt: new Date(Date.now() - daysAgo * DAY),
        },
      });
    const broken = await event('listing.nonsense', 0);
    await event('account.restored', 4);
    await received(user, 'account_restored');
    expect((await rows(user, 'account_restored')).map((row) => row.channel)).toEqual(['in_app']);
    expect(await prisma.outbox.findUniqueOrThrow({ where: { id: broken.id } })).toMatchObject({
      attempts: 1,
      processedAt: null,
      lastError: 'Unknown notification event: listing.nonsense',
    });
  });
});

describe('push', () => {
  const urgent = (user: User) =>
    notifications.send(user.id, 'account_restored', {}, { priority: 'high' });

  it('goes through the queue to every device where the user is signed in', async () => {
    const phone = await signIn();
    const tablet = await signIn({ phone: phone.phone });
    const [a, b] = [await withPush(phone), await withPush(tablet)];
    expect(await urgent(phone)).toEqual(['in_app', 'push']);
    await expect.poll(() => [push.to(a).length, push.to(b).length]).toEqual([1, 1]);
    expect(push.to(a)[0]).toMatchObject({
      title: 'Your account works again',
      isUrgent: true,
      data: { type: 'account_restored' },
    });

    // Signing out stops push there, without another request by the app.
    await ok(call(tablet, 'POST', '/auth/logout'), 204);
    await urgent(phone);
    await expect.poll(() => push.to(a).length).toBe(2);
    expect(push.to(b)).toHaveLength(1);
  });

  it('keeps one token per device, which moves with the person', async () => {
    const first = await signIn();
    await withPush(first);
    const token = await withPush(first);
    expect(await prisma.pushToken.findMany({ where: { userId: first.id } })).toMatchObject([
      { token, deviceId: first.deviceId, platform: 'android' },
    ]);
    const second = await signIn({ deviceId: first.deviceId });
    await ok(call(second, 'POST', '/me/push-tokens', { token }), 204);
    expect(await prisma.pushToken.findMany({ where: { token } })).toMatchObject([
      { userId: second.id },
    ]);
    await ok(call(second, 'DELETE', '/me/push-tokens'), 204);
    expect(await prisma.pushToken.count({ where: { token } })).toBe(0);
    expect((await call(first, 'POST', '/me/push-tokens', { token: 'x' })).statusCode).toBe(400);
    expect((await call(null, 'POST', '/me/push-tokens', { token })).statusCode).toBe(401);
  });

  it('tries again only where it failed', async () => {
    const user = await signIn();
    const other = await signIn({ phone: user.phone });
    const [good, flaky] = [await withPush(user), await withPush(other)];
    push.failures.set(flaky, ['retry']);
    const listingId = await list(user);
    await remind(user, listingId, NIGHT);
    const { id } = await rowOf(user, 'listing_expiring', 'push');
    const saved: string[][] = [];
    const morning = new Date(MORNING.getTime() + 60_000);
    await expect(deliver(id, morning, saved)).rejects.toThrow('FCM: test');
    expect((await rowOf(user, 'listing_expiring', 'push')).status).toBe('pending');
    await deliver(id, morning, saved);
    expect([push.to(good).length, push.to(flaky).length]).toEqual([1, 1]);
    expect(await rowOf(user, 'listing_expiring', 'push')).toMatchObject({
      status: 'sent',
      attempts: 2,
    });
  });

  it('removes dead tokens, and then sends the reminder by SMS', async () => {
    const user = await signIn();
    const token = await withPush(user);
    push.failures.set(token, ['invalid_token']);
    // Deferred, so that the running worker leaves it to this test.
    await remind(user, await list(user), NIGHT);
    expect((await rows(user, 'listing_expiring')).map((r) => r.channel).sort()).toEqual([
      'in_app',
      'push',
    ]);
    const morning = new Date(MORNING.getTime() + 1000);
    await deliver((await rowOf(user, 'listing_expiring', 'push')).id, morning);
    expect(await prisma.pushToken.count({ where: { token } })).toBe(0);
    expect((await rowOf(user, 'listing_expiring', 'push')).status).toBe('skipped');
    await deliver((await rowOf(user, 'listing_expiring', 'sms')).id, morning);
    expect(smsOf(worker).lastTo(user.phone)?.message).toMatch(
      /^Celis: your listing expires on .* https:\/\/celis\.test\/listings\//,
    );
  });
});

describe('quiet hours and SMS', () => {
  it('waits for the morning, and checks then whether it is still true', async () => {
    const [user, renewed] = [await signIn(), await signIn()];
    for (const each of [user, renewed]) await remind(each, await list(each), NIGHT);
    const waiting = await rowOf(user, 'listing_expiring', 'sms');
    expect(waiting).toMatchObject({ status: 'pending', sendAfter: MORNING });
    // Already in the app.
    expect((await rowOf(user, 'listing_expiring', 'in_app')).status).toBe('sent');

    const queue = worker.get<Queue>(getQueueToken(QUEUES.notifications), { strict: false });
    expect(await queue.getJob(waiting.id)).toBeUndefined();
    // Started too early by mistake: nothing happens.
    await deliver(waiting.id, NIGHT);
    expect(smsOf(worker).lastTo(user.phone)).toBeUndefined();

    await prisma.listing.updateMany({
      where: { sellerId: renewed.id },
      data: { expiresAt: new Date(NOON.getTime() + 30 * DAY) },
    });
    const morning = new Date(MORNING.getTime() + 1000);
    await deliver(waiting.id, morning);
    expect(smsOf(worker).lastTo(user.phone)).toBeDefined();
    await deliver((await rowOf(renewed, 'listing_expiring', 'sms')).id, morning);
    expect(smsOf(worker).lastTo(renewed.phone)).toBeUndefined();
    expect(await rowOf(renewed, 'listing_expiring', 'sms')).toMatchObject({
      status: 'skipped',
      lastError: 'no longer true',
    });
  });

  it('queues messages when their time has come', async () => {
    const user = await signIn();
    const eventId = randomUUID();
    await withEmail(user);
    await notifications.send(user.id, 'account_restored', {}, { eventId, channels: ['email'] });
    await expect
      .poll(async () => (await rowOf(user, 'account_restored', 'email')).status)
      .toBe('sent');
    // As if Redis had lost the job.
    await prisma.notification.updateMany({ where: { eventId }, data: { status: 'pending' } });
    expect(await notifications.enqueueDue()).toBeGreaterThan(0);
    await expect
      .poll(async () => (await rowOf(user, 'account_restored', 'email')).status)
      .toBe('sent');
  });

  it('pays for one reminder SMS a day', async () => {
    const user = await signIn();
    for (let i = 0; i < 3; i++) await remind(user, await list(user), NIGHT);
    const channels = (await rows(user, 'listing_expiring')).map((row) => row.channel);
    expect(channels.filter((channel) => channel === 'sms')).toHaveLength(1);
    expect(channels.filter((channel) => channel === 'in_app')).toHaveLength(3);
  });
});

describe('inbox', () => {
  it('pages, counts and marks as read, for the owner only', async () => {
    const [user, stranger] = [await signIn(), await signIn()];
    await received(user, 'welcome');
    for (let i = 0; i < 3; i++) await notifications.send(user.id, 'account_restored', {});
    const first = await inbox(user, '?limit=3');
    expect(first.unreadCount).toBe(4);
    const second = await inbox(user, `?limit=3&cursor=${first.nextCursor ?? ''}`);
    expect(second).toMatchObject({ notifications: [{ type: 'welcome' }], nextCursor: null });

    const read = async (who: User, body: object) =>
      (await ok(call(who, 'POST', '/me/notifications/read', body))).json<object>();
    const [newest, middle] = first.notifications;
    await read(stranger, { ids: [newest?.id] });
    expect(await read(user, { ids: [newest?.id] })).toEqual({ unreadCount: 3 });
    expect(await read(user, { upTo: middle?.id })).toEqual({ unreadCount: 0 });
    const readAt = (await inbox(user)).notifications[0]?.readAt;
    await read(user, { upTo: newest?.id });
    expect((await inbox(user)).notifications[0]?.readAt).toBe(readAt);
    expect((await call(user, 'POST', '/me/notifications/read', {})).statusCode).toBe(400);
    expect((await call(null, 'GET', '/me/notifications')).statusCode).toBe(401);
  });

  it('follows the preferences, but not for safety notices', async () => {
    const user = await signIn();
    const change = (type: NotificationType, channel: string, enabled: boolean) =>
      call(user, 'PATCH', '/me/notification-preferences', {
        preferences: [{ type, channel, enabled }],
      });
    const setting = async (type: NotificationType, channel: string) =>
      NotificationPreferencesSchema.parse(
        (await ok(call(user, 'GET', '/me/notification-preferences'))).json(),
      ).preferences.find((p) => p.type === type && p.channel === channel);
    expect(await setting('listing_expiring', 'sms')).toMatchObject({
      enabled: true,
      locked: false,
    });
    expect(await setting('account_banned', 'sms')).toMatchObject({ enabled: true, locked: true });

    await ok(change('listing_expiring', 'sms', false));
    expect(await setting('listing_expiring', 'sms')).toMatchObject({ enabled: false });
    expect(await remind(user, await list(user), NIGHT)).toEqual(['in_app']);
    await ok(change('listing_expiring', 'sms', true));
    expect(await remind(user, await list(user), NIGHT)).toEqual(['in_app', 'sms']);

    const refused = await change('account_banned', 'sms', false);
    expect(refused.statusCode).toBe(400);
    expect(refused.json<ErrorResponse>().error).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: [{ path: 'preferences.0.enabled' }],
    });
  });
});

it('works without FCM: push is off, reminders go by SMS', async () => {
  const plain = await createTestApp({ ...config, push: { fcm: null, timeoutMs: 1000 } });
  try {
    const user = await signIn();
    await withPush(user);
    const channels = await plain.get(NotificationService, { strict: false }).send(
      user.id,
      'listing_expiring',
      {
        listingId: await list(user),
        title: 'Table',
        expiresAt: NOON.toISOString(),
        canRenew: true,
      },
      { now: NIGHT },
    );
    expect(channels).toEqual(['in_app', 'sms']);
  } finally {
    await plain.close();
  }
});
