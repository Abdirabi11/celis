// The moderation backend end to end: throwaway Postgres database, an own search
// index, Redis database index 9 (flushed), and the real worker for the search index.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  AccountExportSchema,
  AdminReportPageSchema,
  AdminReportSchema,
  AdminUserSchema,
  AppealSchema,
  BannedTermPageSchema,
  BannedTermSchema,
  LEGAL_VERSIONS,
  ListingDecisionResultSchema,
  ListingReviewSchema,
  ListingSchema,
  MODERATION_REASON_CODES,
  ModerationQueueSchema,
  OtpVerifyResponseSchema,
  ReportGroupPageSchema,
  ReportSchema,
  SlaMetricsSchema,
  VARIANT_NAMES,
} from '@celis/contracts';
import type {
  ErrorResponse,
  OtpVerifyResponse,
  SearchListingsResponse,
  StaffRole,
  TwoFactorSession,
} from '@celis/contracts';
import { MODERATION_REASONS } from '@celis/i18n';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { UserStatusService } from '../src/modules/admin/index.js';
import { SmsRouter } from '../src/modules/auth/index.js';
import { ListingEventsService } from '../src/modules/listings/index.js';
import { hashBands } from '../src/modules/media/index.js';
import { buildOpenApiDocument } from '../src/openapi/document.js';
import { WorkerModule } from '../src/worker.module.js';

import { authenticatorCode, makeStaff } from './support/staff.js';
import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import type { ConsoleSmsProvider } from '../src/modules/auth/index.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

let app: NestFastifyApplication;
let worker: INestApplicationContext;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let place: { cityId: string; districtId: string };
const categories = new Map<string, string>();

interface User {
  id: string;
  phone: string;
  token: string;
  refreshToken: string;
  deviceId: string;
}
/** One of each role, and a second moderator. */
let moderator: User;
let colleague: User;
let senior: User;
let admin: User;

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = (user: User | null, method: Method, path: string, payload?: object) =>
  app.inject({
    method,
    url: `/v1${path}`,
    headers: user ? { authorization: `Bearer ${user.token}`, 'x-device-id': user.deviceId } : {},
    ...(payload ? { payload } : {}),
  });
type Response = Awaited<ReturnType<typeof call>>;
const failure = (response: Response) => [
  response.statusCode,
  response.json<ErrorResponse>().error.code,
];
const ok = async (response: Promise<Response>, status = 200) => {
  const result = await response;
  expect(result.statusCode, result.body).toBe(status);
  return result;
};

const clearLimits = async () => {
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
};
const newPhone = () => `+25261${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
const requestCode = async (phone: string, deviceId: string) => {
  await clearLimits();
  return app.inject({
    method: 'POST',
    url: '/v1/auth/otp/request',
    headers: { 'x-device-id': deviceId },
    payload: { phone },
  });
};
const codeFor = (phone: string) => {
  const sms = app.get(SmsRouter).provider('console') as ConsoleSmsProvider;
  return /\b(\d{6})\b/.exec(sms.lastTo(phone)?.message ?? '')?.[1];
};
const verifyCode = (phone: string, deviceId: string) =>
  app.inject({
    method: 'POST',
    url: '/v1/auth/otp/verify',
    headers: { 'x-device-id': deviceId },
    payload: {
      phone,
      code: codeFor(phone),
      deviceId,
      platform: 'web',
      consent: LEGAL_VERSIONS,
    },
  });

async function signUp(options: { deviceId?: string; phone?: string } = {}): Promise<User> {
  const { deviceId = randomUUID(), phone = newPhone() } = options;
  await requestCode(phone, deviceId);
  const body = OtpVerifyResponseSchema.parse((await ok(verifyCode(phone, deviceId))).json());
  const { id } = body.user;
  await prisma.user.update({ where: { id }, data: { createdAt: ago(20) } });
  return { id, phone, deviceId, token: body.accessToken, refreshToken: body.refreshToken };
}
async function staff(role: StaffRole): Promise<User> {
  const user = await signUp();
  return { ...user, ...(await makeStaff(app, prisma, user, role)) };
}

async function list(
  seller: User,
  over: Partial<Prisma.ListingUncheckedCreateInput> = {},
): Promise<string> {
  const media = await prisma.media.create({
    data: {
      ownerId: seller.id,
      kind: 'listing',
      status: 'ready',
      storageKeyOriginal: `t/${randomUUID()}`,
      phash: randomBytes(8).toString('hex'),
      variants: Object.fromEntries(
        VARIANT_NAMES.map((name) => [name, { key: `m/${name}.webp`, w: 4, h: 3, bytes: 9 }]),
      ),
    },
  });
  return prisma.$transaction(async (tx) => {
    const { id, status } = await tx.listing.create({
      data: {
        sellerId: seller.id,
        categoryId: categories.get('furniture') ?? '',
        ...place,
        title: `Table ${randomBytes(4).toString('hex')}`,
        description: 'Solid wood, a few scratches.',
        priceMinor: 4_000n,
        condition: 'good',
        status: 'active',
        publishedAt: new Date(),
        expiresAt: ago(-20),
        media: { create: { mediaId: media.id, position: 0 } },
        ...over,
      },
    });
    await app
      .get(ListingEventsService)
      .statusChanged(tx, [{ listingId: id, from: null, to: status, actorId: seller.id }]);
    return id;
  });
}
/** A listing in review with its case. */
async function pending(seller: User, over: Partial<Prisma.ListingUncheckedCreateInput> = {}) {
  const listingId = await list(seller, {
    status: 'pending_review',
    publishedAt: null,
    expiresAt: null,
    ...over,
  });
  const { id: caseId } = await prisma.moderationCase.create({
    data: { targetType: 'listing', targetId: listingId, source: 'new_user', priority: 10 },
  });
  return { listingId, caseId };
}

const decide = (by: User, listingId: string, body: object) =>
  call(by, 'POST', `/admin/listings/${listingId}/decision`, body);
const decided = async (by: User, listingId: string, body: object) =>
  ListingDecisionResultSchema.parse((await ok(decide(by, listingId, body))).json());
const remove = (by: User, listingId: string, reasonCode = 'counterfeit') =>
  decided(by, listingId, { decision: 'remove', reasonCode });
const report = async (user: User, targetId: string, targetType = 'listing') =>
  ReportSchema.parse(
    (
      await ok(call(user, 'POST', '/reports', { targetType, targetId, reason: 'scam' }), 201)
    ).json(),
  );
const appeal = (user: User, listingId: string) =>
  call(user, 'POST', '/appeals', {
    targetType: 'listing',
    targetId: listingId,
    message: 'This is my own table, please look again.',
  });
const appealed = async (user: User, listingId: string) =>
  AppealSchema.parse((await ok(appeal(user, listingId), 201)).json());

const row = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id } });
const userRow = (user: User) => prisma.user.findUniqueOrThrow({ where: { id: user.id } });
const caseRow = (id: string) => prisma.moderationCase.findUniqueOrThrow({ where: { id } });
const actionsOf = async (caseId: string) =>
  (await prisma.moderationAction.findMany({ where: { caseId }, orderBy: { id: 'asc' } })).map(
    (a) => a.action,
  );
const messagesTo = async (user: User) =>
  (
    await prisma.outbox.findMany({
      where: {
        aggregate: 'notification',
        aggregateId: user.id,
        event: { not: 'account.welcome' },
      },
      orderBy: { id: 'asc' },
    })
  ).map((m) => ({ event: m.event, ...(m.payload as Record<string, unknown>) }));
const auditOf = (actor: User, action: string) =>
  prisma.auditLog.findMany({ where: { actorId: actor.id, action }, orderBy: { id: 'desc' } });

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_moderation' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  for (const { id, slug } of await prisma.category.findMany()) categories.set(slug, id);
  const city = await prisma.city.findUniqueOrThrow({
    where: { slug: 'mogadishu' },
    include: { districts: { take: 1 } },
  });
  place = { cityId: city.id, districtId: city.districts[0]?.id ?? '' };

  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/9';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  config = loadTestConfig({
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    SMS_CONSOLE_ENABLED: 'true',
    EMAIL_CONSOLE_ENABLED: 'true',
    MEDIA_PUBLIC_BASE_URL: 'https://cdn.celis.test/public',
    MEILI_LISTINGS_INDEX: `test_moderation_${randomUUID()}`,
  });
  app = await createTestApp(config);
  worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(config),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: false },
  );
  moderator = await staff('moderator');
  colleague = await staff('moderator');
  senior = await staff('senior_moderator');
  admin = await staff('admin');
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

describe('who may do what', () => {
  const ID = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
  type Need = StaffRole | 'staff without 2FA';
  /** Every admin route, with the lowest role that may use it. */
  const MATRIX: [Method, string, Need][] = [
    ['POST', '/admin/2fa/setup', 'staff without 2FA'],
    ['POST', '/admin/2fa/verify', 'staff without 2FA'],
    ['POST', '/admin/2fa/disable', 'moderator'],
    ['GET', '/admin/queue', 'moderator'],
    ['POST', '/admin/cases/{id}/claim', 'moderator'],
    ['POST', '/admin/cases/{id}/release', 'moderator'],
    ['POST', '/admin/cases/{id}/close', 'moderator'],
    ['GET', '/admin/listings/{id}', 'moderator'],
    ['POST', '/admin/listings/{id}/decision', 'moderator'],
    ['GET', '/admin/reports', 'moderator'],
    ['GET', '/admin/reports/groups', 'moderator'],
    ['POST', '/admin/reports/{id}/resolve', 'moderator'],
    ['POST', '/admin/appeals/{id}/decision', 'moderator'],
    ['GET', '/admin/metrics/sla', 'moderator'],
    ['GET', '/admin/users/{id}', 'moderator'],
    ['POST', '/admin/users/{id}/limit', 'moderator'],
    ['POST', '/admin/users/{id}/suspend', 'senior_moderator'],
    ['POST', '/admin/users/{id}/ban', 'senior_moderator'],
    ['POST', '/admin/users/{id}/unban', 'senior_moderator'],
    ['POST', '/admin/users/{id}/badges', 'senior_moderator'],
    ['GET', '/admin/banned-terms', 'moderator'],
    ['POST', '/admin/banned-terms', 'senior_moderator'],
    ['PATCH', '/admin/banned-terms/{id}', 'senior_moderator'],
    ['DELETE', '/admin/banned-terms/{id}', 'senior_moderator'],
    ['GET', '/admin/metrics/dashboard', 'moderator'],
    ['POST', '/admin/banned-terms/test', 'moderator'],
    ['GET', '/admin/audit-log', 'admin'],
    ['GET', '/admin/categories', 'admin'],
    ['POST', '/admin/categories', 'admin'],
    ['POST', '/admin/categories/order', 'admin'],
    ['PATCH', '/admin/categories/{id}', 'admin'],
    ['DELETE', '/admin/categories/{id}', 'admin'],
    ['POST', '/admin/categories/{id}/attributes', 'admin'],
    ['POST', '/admin/categories/{id}/attributes/order', 'admin'],
    ['PATCH', '/admin/attributes/{id}', 'admin'],
    ['DELETE', '/admin/attributes/{id}', 'admin'],
    ['GET', '/admin/locations', 'admin'],
    ['POST', '/admin/regions', 'admin'],
    ['PATCH', '/admin/regions/{id}', 'admin'],
    ['DELETE', '/admin/regions/{id}', 'admin'],
    ['POST', '/admin/cities', 'admin'],
    ['PATCH', '/admin/cities/{id}', 'admin'],
    ['DELETE', '/admin/cities/{id}', 'admin'],
    ['POST', '/admin/districts', 'admin'],
    ['PATCH', '/admin/districts/{id}', 'admin'],
    ['DELETE', '/admin/districts/{id}', 'admin'],
  ];

  it('knows every admin route', () => {
    const { paths } = buildOpenApiDocument(app);
    const routes = Object.entries(paths)
      .filter(([path]) => path.startsWith('/v1/admin'))
      .flatMap(([path, item]) =>
        Object.keys(item).map((method) => `${method.toUpperCase()} ${path.slice(3)}`),
      );
    expect(MATRIX.map(([method, path]) => `${method} ${path}`).sort()).toEqual(routes.sort());
  });

  // Allowed requests get past the guards and fail later: empty body or unknown ID.
  it.each(MATRIX)('%s %s: %s', async (method, path, need) => {
    const [buyer, pro, withoutCode] = [await signUp(), await signUp(), await signUp()];
    await prisma.user.update({ where: { id: pro.id }, data: { role: 'pro' } });
    await prisma.user.update({ where: { id: withoutCode.id }, data: { role: 'admin' } });
    const answer = async (user: User | null) => {
      const response = await call(
        user,
        method,
        path.replace('{id}', ID),
        method === 'POST' || method === 'PATCH' ? {} : undefined,
      );
      const { statusCode } = response;
      if (statusCode === 401 || statusCode === 403) return failure(response)[1];
      expect(statusCode, response.body).toBeLessThan(500);
      return 'allowed';
    };
    const ranks = ['staff without 2FA', 'moderator', 'senior_moderator', 'admin'];
    const allowed = (role: StaffRole) =>
      ranks.indexOf(role) >= ranks.indexOf(need) ? 'allowed' : 'FORBIDDEN';
    expect({
      anonymous: await answer(null),
      user: await answer(buyer),
      pro: await answer(pro),
      adminWithout2fa: await answer(withoutCode),
      moderator: await answer(moderator),
      senior: await answer(senior),
      admin: await answer(admin),
    }).toEqual({
      anonymous: 'UNAUTHENTICATED',
      user: 'FORBIDDEN',
      pro: 'FORBIDDEN',
      adminWithout2fa: need === 'staff without 2FA' ? 'allowed' : 'TWO_FACTOR_REQUIRED',
      moderator: allowed('moderator'),
      senior: allowed('senior_moderator'),
      admin: allowed('admin'),
    });
  });

  it('protects staff from colleagues of the same or a lower role', async () => {
    const limit = async (by: User, whom: User) =>
      failure(await call(by, 'POST', `/admin/users/${whom.id}/limit`, { reasonCode: 'offensive' }));
    expect(await limit(moderator, colleague)).toEqual([403, 'FORBIDDEN']);
    expect(await limit(moderator, admin)).toEqual([403, 'FORBIDDEN']);
    expect(await limit(senior, admin)).toEqual([403, 'FORBIDDEN']);
    expect(await limit(moderator, moderator)).toEqual([403, 'SELF_ACTION_NOT_ALLOWED']);
    // Nor by way of strikes.
    const listing = await list(senior);
    expect(
      failure(await decide(moderator, listing, { decision: 'remove', reasonCode: 'offensive' })),
    ).toEqual([403, 'FORBIDDEN']);
    const own = await list(moderator, { status: 'pending_review' });
    expect(failure(await decide(moderator, own, { decision: 'approve' }))).toEqual([
      403,
      'SELF_ACTION_NOT_ALLOWED',
    ]);
    const other = await staff('admin');
    await ok(call(admin, 'POST', `/admin/users/${other.id}/limit`, { reasonCode: 'offensive' }));
  });

  it('takes the role away at once', async () => {
    const former = await staff('moderator');
    await ok(call(former, 'GET', '/admin/queue'));
    await prisma.user.update({ where: { id: former.id }, data: { role: 'user' } });
    expect(failure(await call(former, 'GET', '/admin/queue'))).toEqual([403, 'FORBIDDEN']);
  });
});

describe('second factor', () => {
  const twoFactor = (user: User, action: string, code?: string) =>
    call(user, 'POST', `/admin/2fa/${action}`, code === undefined ? undefined : { code });

  it('is set up, asked for again on other devices, and kept by refreshes', async () => {
    const user = await signUp();
    await prisma.user.update({ where: { id: user.id }, data: { role: 'moderator' } });
    expect(failure(await twoFactor(user, 'verify', '123456'))).toEqual([409, 'CONFLICT']);
    const setup = await ok(twoFactor(user, 'setup'));
    const { secret, otpauthUrl } = setup.json<{ secret: string; otpauthUrl: string }>();
    expect(new URL(otpauthUrl).searchParams.get('secret')).toBe(secret);
    const stored = await prisma.staffTotp.findUniqueOrThrow({ where: { userId: user.id } });
    expect(stored.enabledAt).toBeNull();
    expect(stored.secretEncrypted).toMatch(/^v1\./);
    expect(stored.secretEncrypted).not.toContain(secret);

    expect(failure(await twoFactor(user, 'verify', '000000'))).toEqual([400, 'TWO_FACTOR_INVALID']);
    const code = authenticatorCode(secret);
    // Two requests with one code: it works once.
    const both = await Promise.all([1, 2].map(() => twoFactor(user, 'verify', code)));
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    const session = both.find((r) => r.statusCode === 200)?.json<TwoFactorSession>();
    // The old token did not pass; the new one did.
    expect(failure(await call(user, 'GET', '/admin/queue'))).toEqual([403, 'TWO_FACTOR_REQUIRED']);
    await ok(call({ ...user, token: session?.accessToken ?? '' }, 'GET', '/admin/queue'));
    expect(failure(await twoFactor(user, 'setup'))).toEqual([409, 'CONFLICT']);

    const refreshed = await ok(
      call(null, 'POST', '/auth/refresh', {
        refreshToken: user.refreshToken,
        deviceId: user.deviceId,
      }),
    );
    const token = refreshed.json<OtpVerifyResponse>().accessToken;
    await ok(call({ ...user, token }, 'GET', '/admin/queue'));

    const elsewhere = await signUp({ phone: user.phone });
    expect(failure(await call(elsewhere, 'GET', '/admin/queue'))).toEqual([
      403,
      'TWO_FACTOR_REQUIRED',
    ]);
    expect((await auditOf(user, 'staff.two_factor_enabled')).length).toBe(1);

    // Hours later.
    const old = new Date(Date.now() - 13 * 3_600_000);
    await prisma.session.updateMany({ where: { userId: user.id }, data: { twoFactorAt: old } });
    const later = await ok(
      call(null, 'POST', '/auth/refresh', {
        refreshToken: refreshed.json<OtpVerifyResponse>().refreshToken,
        deviceId: user.deviceId,
      }),
    );
    expect(
      failure(
        await call(
          { ...user, token: later.json<OtpVerifyResponse>().accessToken },
          'GET',
          '/admin/queue',
        ),
      ),
    ).toEqual([403, 'TWO_FACTOR_REQUIRED']);
  });

  it('is disabled with a code only, and then ends every session', async () => {
    const user = await signUp();
    const { token, secret } = await makeStaff(app, prisma, user, 'moderator');
    const verified = { ...user, token };
    expect(failure(await twoFactor(verified, 'disable', '000000'))).toEqual([
      400,
      'TWO_FACTOR_INVALID',
    ]);
    await ok(twoFactor(verified, 'disable', authenticatorCode(secret)), 204);
    expect(failure(await call(verified, 'GET', '/admin/queue'))).toEqual([401, 'UNAUTHENTICATED']);
    expect(await prisma.staffTotp.count({ where: { userId: user.id } })).toBe(0);
  });

  it('cannot be guessed', async () => {
    const user = await signUp();
    await prisma.user.update({ where: { id: user.id }, data: { role: 'moderator' } });
    await ok(twoFactor(user, 'setup'));
    for (let i = 0; i < 10; i++) await twoFactor(user, 'verify', '000000');
    expect(failure(await twoFactor(user, 'verify', '000000'))).toEqual([429, 'RATE_LIMITED']);
  });

  it('is needed to see hidden listings with a staff account', async () => {
    const { listingId } = await pending(await signUp());
    const plain = await signUp();
    await prisma.user.update({ where: { id: plain.id }, data: { role: 'admin' } });
    expect((await call(plain, 'GET', `/listings/${listingId}`)).statusCode).toBe(404);
    await ok(call(moderator, 'GET', `/listings/${listingId}`));
  });
});

describe('queue', () => {
  const queue = async (query: string, by = moderator) =>
    ModerationQueueSchema.parse((await ok(call(by, 'GET', `/admin/queue?${query}`))).json());

  it('shows the oldest case first, page by page, with filters', async () => {
    const seller = await signUp();
    await prisma.moderationCase.updateMany({
      where: { decidedAt: null },
      data: { decidedAt: new Date(), decision: 'dismissed' },
    });
    const first = await pending(seller);
    const second = await pending(seller, { categoryId: categories.get('smartphones') ?? '' });
    const third = await pending(seller);
    const hargeisa = await prisma.city.findUniqueOrThrow({ where: { slug: 'hargeisa' } });
    await prisma.listing.update({
      where: { id: third.listingId },
      data: { cityId: hargeisa.id, districtId: null },
    });
    await prisma.moderationCase.update({
      where: { id: first.caseId },
      data: { createdAt: ago(0.1), priority: 60, source: 'keyword' },
    });
    const ids = async (query: string) => (await queue(query)).cases.map((c) => c.id);
    const [a, b, c] = [first.caseId, second.caseId, third.caseId];

    const page = await queue('limit=2');
    expect(page.cases.map((item) => item.id)).toEqual([a, b]);
    expect(page.total).toBe(3);
    const rest = await queue(`limit=2&cursor=${page.nextCursor ?? ''}`);
    expect(rest).toMatchObject({ cases: [{ id: c }], nextCursor: null, total: 3 });
    expect((await queue('city=hargeisa')).total).toBe(1);
    expect(await ids('city=mogadishu')).toEqual([a, b]);
    expect(await ids(`city=${hargeisa.id.toUpperCase()}`)).toEqual([c]);
    const phones = await prisma.category.findUniqueOrThrow({ where: { slug: 'smartphones' } });
    expect(await ids(`category=${phones.parentId ?? ''}`)).toEqual([b]);
    expect(await ids('source=keyword')).toEqual([a]);
    expect(await ids('minPriority=50')).toEqual([a]);
    expect(await ids('minAgeMinutes=60')).toEqual([a]);
    expect(await ids('source=appeal')).toEqual([]);
    expect((await call(moderator, 'GET', '/admin/queue?source=x')).statusCode).toBe(400);
    expect(page.cases[0]).toMatchObject({
      targetType: 'listing',
      claim: null,
      appeal: null,
      owner: { id: seller.id, status: 'active', trustScore: 55, strikes: 0 },
      listing: { status: 'pending_review', image: 'https://cdn.celis.test/public/m/card.webp' },
    });
  });

  it('reserves a case for 10 minutes', async () => {
    const { listingId, caseId } = await pending(await signUp());
    const claim = (by: User) => call(by, 'POST', `/admin/cases/${caseId}/claim`);
    const results = await Promise.all([claim(moderator), claim(colleague)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const [winner, loser] =
      results[0].statusCode === 200 ? [moderator, colleague] : [colleague, moderator];
    const refused = await claim(loser);
    expect(failure(refused)).toEqual([409, 'CASE_CLAIMED']);
    const { details } = refused.json<ErrorResponse>().error;
    const { until, moderatorId } = details as { until: string; moderatorId: string };
    expect(moderatorId).toBe(winner.id);
    expect((Date.parse(until) - Date.now()) / 60_000).toBeCloseTo(10, 0);
    await ok(claim(winner));
    expect(failure(await decide(loser, listingId, { decision: 'approve' }))).toEqual([
      409,
      'CASE_CLAIMED',
    ]);
    // Ten minutes later.
    await prisma.moderationCase.update({
      where: { id: caseId },
      data: { assignedUntil: new Date() },
    });
    await ok(claim(loser));
    await decided(loser, listingId, { decision: 'approve' });
    expect(failure(await claim(loser))).toEqual([409, 'CONFLICT']);
    expect(failure(await call(moderator, 'POST', `/admin/cases/${randomUUID()}/claim`))).toEqual([
      404,
      'NOT_FOUND',
    ]);
    expect((await auditOf(winner, 'moderation.case_claimed')).length).toBeGreaterThan(0);
  });

  it('gives a skipped case back', async () => {
    const { caseId } = await pending(await signUp());
    const path = `/admin/cases/${caseId}`;
    await ok(call(moderator, 'POST', `${path}/claim`));
    const [claimed] = (await queue('limit=100')).cases.filter((c) => c.id === caseId);
    expect(claimed?.claim?.moderatorId).toBe(moderator.id);
    // Somebody else cannot take it away like this.
    await ok(call(colleague, 'POST', `${path}/release`), 204);
    expect(failure(await call(colleague, 'POST', `${path}/claim`))).toEqual([409, 'CASE_CLAIMED']);
    await ok(call(moderator, 'POST', `${path}/release`), 204);
    await ok(call(moderator, 'POST', `${path}/release`), 204);
    expect(await caseRow(caseId)).toMatchObject({ assignedTo: null, assignedUntil: null });
    await ok(call(colleague, 'POST', `${path}/claim`));
    expect(await actionsOf(caseId)).toEqual(['claim', 'release', 'claim']);
    expect((await auditOf(moderator, 'moderation.case_released'))[0]?.entityId).toBe(caseId);
  });

  it('leaves out appeals that another moderator has to decide', async () => {
    const seller = await signUp();
    const listingId = await list(seller);
    await remove(moderator, listingId);
    const { id } = await appealed(seller, listingId);
    const appeals = async (by: User, query = '') =>
      (await queue(`source=appeal&limit=100${query}`, by)).cases.filter((c) => c.appeal?.id === id);
    expect((await appeals(moderator))[0]?.appeal).toMatchObject({
      isOwnDecision: true,
      decision: { action: 'remove', reasonCode: 'counterfeit' },
    });
    expect(await appeals(moderator, '&decidableByMe=true')).toEqual([]);
    expect(await appeals(colleague, '&decidableByMe=true')).toHaveLength(1);
  });

  it('closes cases about photos and people, but not about listings', async () => {
    const owner = await signUp();
    const close = (id: string) =>
      call(moderator, 'POST', `/admin/cases/${id}/close`, { note: 'Harmless' });
    const { caseId } = await pending(owner);
    expect(failure(await close(caseId))).toEqual([409, 'CONFLICT']);
    const { caseId: aboutUser } = await report(await signUp(), owner.id, 'user').then((r) =>
      prisma.report.findUniqueOrThrow({ where: { id: r.id } }),
    );
    await ok(close(aboutUser ?? ''), 204);
    expect(await prisma.report.count({ where: { targetId: owner.id, status: 'dismissed' } })).toBe(
      1,
    );
    const photo = await prisma.moderationCase.create({
      data: { targetType: 'media', targetId: randomUUID(), source: 'auto' },
    });
    await ok(close(photo.id), 204);
    expect(await caseRow(photo.id)).toMatchObject({
      decision: 'dismissed',
      decidedBy: moderator.id,
    });
    expect(await actionsOf(photo.id)).toEqual(['dismiss']);
    expect((await auditOf(moderator, 'moderation.case_closed'))[0]?.entityId).toBe(photo.id);
  });
});

describe('review', () => {
  const review = async (listingId: string, by = moderator) =>
    ListingReviewSchema.parse((await ok(call(by, 'GET', `/admin/listings/${listingId}`))).json());

  it('shows the case, banned terms, the seller and the history', async () => {
    const pattern = `zz${randomBytes(4).toString('hex')}`;
    await prisma.bannedTerm.create({ data: { locale: 'en', pattern, action: 'review' } });
    const seller = await signUp();
    const other = await list(seller);
    const linked = await signUp({ deviceId: seller.deviceId });
    const description = `Solid wood.\n\nWith a ${pattern.toUpperCase()} inside.`;
    const { listingId, caseId } = await pending(seller, { description });
    await decided(moderator, listingId, { decision: 'approve', note: 'Looks fine' });
    await report(await signUp(), listingId);

    const result = await review(listingId);
    expect(result.listing).toMatchObject({ id: listingId, owner: { contactInfoRemoved: false } });
    expect(result.case).toMatchObject({ source: 'report', details: { reports: { scam: 1 } } });
    expect(result.case?.id).not.toBe(caseId);
    const [term] = result.terms;
    expect(term).toMatchObject({ field: 'description', pattern, action: 'review' });
    expect(description.slice(term?.start, term?.end)).toBe(pattern.toUpperCase());
    expect(result.seller).toMatchObject({
      id: seller.id,
      strikes: 0,
      locale: 'so',
      trustTier: 'established',
      listingCounts: { active: 2 },
      otherListings: [{ id: other }],
      linkedAccounts: [{ id: linked.id, sharedDevices: 1 }],
    });
    expect(result.history.map(({ kind, event }) => `${kind} ${event}`)).toEqual([
      'report reported',
      'action approve',
      'status active',
      'status pending_review',
    ]);
    expect(result.history[1]).toMatchObject({
      note: 'Looks fine',
      actor: { id: moderator.id, isSeller: false },
    });
    expect(result.history[3]?.actor).toMatchObject({ id: seller.id, isSeller: true });
  });

  it('compares prices with the category, once there are enough', async () => {
    const seller = await signUp();
    const category = await prisma.category.create({
      data: { slug: `c-${randomBytes(4).toString('hex')}` },
    });
    const own = { categoryId: category.id };
    const { listingId } = await pending(seller, { ...own, priceMinor: 100n });
    for (const price of [1, 2, 3, 4]) {
      await list(seller, { ...own, priceMinor: BigInt(price * 1_000) });
    }
    expect((await review(listingId)).priceRange).toBeNull();
    await list(seller, { ...own, priceMinor: 5_000n });
    await list(seller, { ...own, priceMinor: 900_000n, status: 'expired' });
    expect((await review(listingId)).priceRange).toEqual({
      count: 5,
      lowMinor: 1_000,
      medianMinor: 3_000,
      highMinor: 5_000,
    });
  });

  it('puts look-alikes side by side', async () => {
    const [seller, thief, stranger] = [await signUp(), await signUp(), await signUp()];
    const photoOf = async (listingId: string) =>
      (
        await prisma.listingMedia.findFirstOrThrow({
          where: { listingId },
          include: { media: true },
        })
      ).media;
    /** Gives the listing's photo this hash. */
    const setHash = async (listingId: string, phash: string) => {
      await prisma.media.update({ where: { id: (await photoOf(listingId)).id }, data: { phash } });
      await prisma.listing.update({
        where: { id: listingId },
        data: { imagePhashSet: [phash], imagePhashBands: hashBands(phash) },
      });
    };
    const original = await list(seller);
    await setHash(original, '0f0f0f0f0f0f0f0f');
    const { listingId } = await pending(thief, { contentHash: 'same' });
    await setHash(listingId, '0f0f0f0f0f0f0f0c');
    // The same words at another seller mean nothing; on the same account they do.
    await list(stranger, { contentHash: 'same' });
    const repeated = await list(thief, { contentHash: 'same' });

    const { matches } = await review(listingId);
    expect(matches.map((match) => match.listing.id)).toEqual([original, repeated]);
    expect(matches[0]).toMatchObject({
      seller: { id: seller.id },
      isSameText: false,
      photos: [{ mediaId: (await photoOf(listingId)).id, distance: 2 }],
    });
    expect(matches[1]).toMatchObject({ isSameText: true, photos: [] });
  });

  it('shows the open appeal first', async () => {
    const seller = await signUp();
    const listingId = await list(seller);
    await remove(moderator, listingId);
    const { id } = await appealed(seller, listingId);
    expect((await review(listingId, colleague)).case).toMatchObject({
      source: 'appeal',
      appeal: { id, isOwnDecision: false },
    });
  });
});

describe('decisions', () => {
  it('has a text for every reason', () => {
    expect(Object.keys(MODERATION_REASONS)).toEqual([...MODERATION_REASON_CODES]);
  });

  it('approves: online, case closed, seller told', async () => {
    const seller = await signUp();
    const { listingId, caseId } = await pending(seller, { contactInfoRemoved: true });
    const result = await decided(moderator, listingId, { decision: 'approve', note: 'Fine' });
    expect(result).toEqual({
      caseId,
      listingStatus: 'active',
      seller: { id: seller.id, status: 'active', strikes: 0 },
    });
    const listing = await row(listingId);
    expect(listing).toMatchObject({ statusReason: null, contactInfoRemoved: false });
    expect(((listing.expiresAt?.getTime() ?? 0) - Date.now()) / DAY).toBeCloseTo(30, 1);
    expect(await caseRow(caseId)).toMatchObject({ decision: 'approve', decidedBy: moderator.id });
    expect(await messagesTo(seller)).toMatchObject([{ event: 'listing.approved', listingId }]);
    expect((await call(null, 'GET', `/listings/${listingId}`)).statusCode).toBe(200);
    const [entry] = await auditOf(moderator, 'moderation.listing_decided');
    expect(entry).toMatchObject({
      entity: 'listing',
      entityId: listingId,
      ip: '127.0.0.1',
      diff: { decision: 'approve', from: 'pending_review', to: 'active', caseId },
    });
  });

  it('rejects with a reason, without a strike', async () => {
    const seller = await signUp();
    await prisma.user.update({ where: { id: seller.id }, data: { locale: 'ar' } });
    const { listingId } = await pending(seller);
    const body = { decision: 'reject', reasonCode: 'poor_photos', note: 'SECRET NOTE' };
    const result = await decided(moderator, listingId, body);
    expect(result).toMatchObject({ listingStatus: 'rejected', seller: { strikes: 0 } });
    const [message] = await messagesTo(seller);
    expect(message).toMatchObject({
      event: 'listing.rejected',
      reasonCode: 'poor_photos',
    });
    expect(JSON.stringify(message)).not.toContain('SECRET');
    const own = await ok(call(seller, 'GET', `/listings/${listingId}`));
    expect(ListingSchema.parse(own.json()).owner?.rejectionReason).toBe('poor_photos');
    expect(own.body).not.toContain('SECRET');
    expect((await userRow(seller)).trustScore).toBe(50);
  });

  it('answers the reports, and refuses decisions that make no sense', async () => {
    const [seller, a, b] = [await signUp(), await signUp(), await signUp()];
    const listingId = await list(seller);
    for (const user of [a, b]) await report(user, listingId);
    await decided(moderator, listingId, { decision: 'approve' });
    expect((await row(listingId)).status).toBe('active');
    const statuses = () =>
      prisma.report.groupBy({ by: ['status'], where: { targetId: listingId }, _count: true });
    expect(await statuses()).toEqual([{ status: 'dismissed', _count: 2 }]);
    expect((await userRow(seller)).trustScore).toBe(55);
    expect(await messagesTo(seller)).toEqual([]);

    for (const user of [a, b]) await report(user, listingId);
    await decided(moderator, listingId, { decision: 'reject', reasonCode: 'scam_suspected' });
    // −5 for the listing, −15 once for the two reports.
    expect((await userRow(seller)).trustScore).toBe(35);
    expect(failure(await decide(moderator, listingId, { decision: 'approve' }))).toEqual([
      409,
      'LISTING_STATE_INVALID',
    ]);
    const draft = await list(seller, { status: 'draft' });
    expect((await decide(moderator, draft, { decision: 'approve' })).statusCode).toBe(409);
    expect((await decide(moderator, randomUUID(), { decision: 'approve' })).statusCode).toBe(404);
    expect((await decide(moderator, draft, { decision: 'reject' })).statusCode).toBe(400);
  });

  it('still punishes a seller who deleted the reported listing', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    const listingId = await list(seller);
    await report(buyer, listingId);
    await ok(call(seller, 'DELETE', `/listings/${listingId}`), 204);
    expect(await remove(moderator, listingId, 'scam_suspected')).toMatchObject({
      listingStatus: 'removed',
      seller: { strikes: 1 },
    });
  });

  it('decides once when two moderators are equally fast', async () => {
    const seller = await signUp();
    const { listingId } = await pending(seller);
    const body = { decision: 'remove', reasonCode: 'counterfeit' };
    const results = await Promise.all([
      decide(moderator, listingId, body),
      decide(colleague, listingId, body),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await prisma.userStrike.count({ where: { userId: seller.id } })).toBe(1);
  });

  it('writes actions that nobody can change', async () => {
    const { listingId, caseId } = await pending(await signUp());
    await decided(moderator, listingId, { decision: 'approve', note: 'original' });
    const refused = /append-only/;
    await expect(
      prisma.moderationAction.updateMany({ where: { caseId }, data: { note: 'changed' } }),
    ).rejects.toThrow(refused);
    await expect(prisma.moderationAction.deleteMany({ where: { caseId } })).rejects.toThrow(
      refused,
    );
    await expect(prisma.$executeRaw`TRUNCATE moderation_actions`).rejects.toThrow(refused);
    expect(await actionsOf(caseId)).toEqual(['approve']);
  });
});

describe('strikes', () => {
  it('warns, then stops posting for 7 days, then bans phone and device', async () => {
    const seller = await signUp();
    const word = `gnu${randomBytes(4).toString('hex')}`;
    const online = await list(seller, { title: `Lamp ${word}` });
    const found = async () =>
      (await call(null, 'GET', `/listings?q=${word}`))
        .json<SearchListingsResponse>()
        .listings.map((l) => l.id);
    await expect.poll(found, { timeout: 15_000 }).toEqual([online]);

    const first = await remove(moderator, await list(seller));
    expect(first.seller).toEqual({ id: seller.id, status: 'active', strikes: 1 });

    const second = await remove(moderator, await list(seller));
    expect(second.seller).toEqual({ id: seller.id, status: 'limited', strikes: 2 });
    const profile = await ok(call(moderator, 'GET', `/admin/users/${seller.id}`));
    expect(AdminUserSchema.parse(profile.json()).strikeHistory).toMatchObject([
      { caseId: second.caseId, reasonCode: 'counterfeit', revokedAt: null },
      { caseId: first.caseId },
    ]);
    const frozen = await userRow(seller);
    expect(((frozen.statusUntil?.getTime() ?? 0) - Date.now()) / DAY).toBeCloseTo(7, 2);
    const draft = await list(seller, { status: 'draft' });
    expect(failure(await call(seller, 'POST', `/listings/${draft}/publish`))).toEqual([
      403,
      'POSTING_RESTRICTED',
    ]);
    expect(await found()).toEqual([online]);

    const third = await remove(moderator, await list(seller));
    expect(third.seller).toEqual({ id: seller.id, status: 'banned', strikes: 3 });
    expect(await actionsOf(third.caseId)).toEqual(['remove', 'strike', 'ban']);
    expect((await messagesTo(seller)).map((m) => m.event)).toEqual([
      'listing.removed',
      'listing.removed',
      'account.limited',
      'listing.removed',
      'account.banned',
    ]);
    expect(await prisma.session.count({ where: { userId: seller.id, revokedAt: null } })).toBe(0);
    expect((await call(seller, 'GET', '/me')).statusCode).toBe(401);
    expect((await call(null, 'GET', `/listings/${online}`)).statusCode).toBe(404);
    await expect.poll(found, { timeout: 15_000 }).toEqual([]);

    // The same phone on a new device, and a new phone on the same device.
    const banned = [403, 'ACCOUNT_BANNED'];
    expect(failure(await requestCode(seller.phone, randomUUID()))).toEqual(banned);
    expect(failure(await requestCode(newPhone(), seller.deviceId))).toEqual(banned);
    const link = await app.inject({
      method: 'POST',
      url: '/v1/auth/email/magic-link',
      headers: { 'x-device-id': seller.deviceId },
      payload: { email: `${randomUUID()}@celis.test` },
    });
    expect(failure(link)).toEqual(banned);
  });

  it('does not accept a code that was sent before the ban', async () => {
    const seller = await signUp();
    const [phone, fresh] = [newPhone(), randomUUID()];
    await ok(requestCode(phone, seller.deviceId), 202);
    await ok(requestCode(seller.phone, fresh), 202);
    await ok(
      call(senior, 'POST', `/admin/users/${seller.id}/ban`, {
        reasonCode: 'scam_suspected',
        note: 'Three victims',
      }),
    );
    expect(failure(await verifyCode(phone, seller.deviceId))).toEqual([403, 'ACCOUNT_BANNED']);
    expect(failure(await verifyCode(seller.phone, fresh))).toEqual([403, 'ACCOUNT_BANNED']);
    // A made-up device in the header does not help.
    expect(await prisma.userIdentity.count({ where: { valueNormalized: phone } })).toBe(0);
  });

  it('does not ban a device that staff use too', async () => {
    const shared = await signUp({ deviceId: moderator.deviceId });
    await ok(
      call(senior, 'POST', `/admin/users/${shared.id}/ban`, { reasonCode: 'other', note: 'Test' }),
    );
    expect((await requestCode(newPhone(), moderator.deviceId)).statusCode).toBe(202);
    expect((await requestCode(shared.phone, randomUUID())).statusCode).toBe(403);
  });
});

describe('user administration', () => {
  const act = (by: User, user: User, action: string, body: object) =>
    call(by, 'POST', `/admin/users/${user.id}/${action}`, body);

  it('limits, suspends, bans and lifts, with history and audit', async () => {
    const user = await signUp();
    const reasonCode = 'offensive';
    await report(await signUp(), user.id, 'user');
    await ok(act(moderator, user, 'limit', { reasonCode, days: 3, note: 'Insults' }));
    expect(await prisma.report.count({ where: { targetId: user.id, status: 'actioned' } })).toBe(1);
    await ok(call(user, 'GET', '/me'));
    await ok(act(senior, user, 'suspend', { reasonCode, days: 2 }));
    expect(failure(await act(moderator, user, 'limit', { reasonCode }))).toEqual([409, 'CONFLICT']);
    await ok(requestCode(user.phone, user.deviceId), 202);
    const refused = await verifyCode(user.phone, user.deviceId);
    expect(failure(refused)).toEqual([403, 'ACCOUNT_SUSPENDED']);
    const { until } = refused.json<ErrorResponse>().error.details as { until: string };
    expect((Date.parse(until) - Date.now()) / DAY).toBeCloseTo(2, 2);
    await ok(act(senior, user, 'ban', { reasonCode, note: 'Again' }));
    expect(failure(await act(senior, user, 'ban', { reasonCode, note: 'x' }))).toEqual([
      409,
      'CONFLICT',
    ]);
    expect((await requestCode(user.phone, randomUUID())).statusCode).toBe(403);
    await ok(act(senior, user, 'unban', { note: 'Wrong person' }));
    expect(failure(await act(senior, user, 'unban', { note: 'x' }))).toEqual([409, 'CONFLICT']);
    expect(await prisma.deniedIdentifier.count({ where: { userId: user.id } })).toBe(0);
    await signUp({ phone: user.phone, deviceId: user.deviceId });

    const twin = await signUp({ deviceId: user.deviceId });
    const listing = await list(user);
    const view = AdminUserSchema.parse(
      (await ok(call(moderator, 'GET', `/admin/users/${user.id}`))).json(),
    );
    expect(view).toMatchObject({
      status: 'active',
      statusUntil: null,
      badges: ['phone_verified'],
      listingCounts: { active: 1 },
      listings: [{ id: listing }],
      reportsReceived: [{ targetType: 'user', status: 'actioned' }],
      linkedAccounts: [{ id: twin.id, sharedDevices: 1 }],
    });
    expect(view.history.map((h) => h.action)).toEqual(['unban', 'ban', 'suspend', 'limit']);
    expect(view.history.at(-1)).toMatchObject({ note: 'Insults', actorId: moderator.id });
    expect(view).toMatchObject({ locale: 'so', reportsFiled: [], strikeHistory: [] });
    expect(view.sessions).toMatchObject([{ platform: 'web' }]);
    // No numbers and no addresses.
    expect(JSON.stringify(view)).not.toContain(user.phone);
    expect(JSON.stringify(view)).not.toContain('127.0.0.1');
    const log = await prisma.auditLog.findMany({
      where: { action: 'moderation.user_status_changed', entityId: user.id },
      orderBy: { id: 'asc' },
    });
    expect(log.map((entry) => (entry.diff as { to: string }).to)).toEqual([
      'limited',
      'suspended',
      'banned',
      'active',
    ]);
    expect(log[0]).toMatchObject({ actorId: moderator.id, ip: '127.0.0.1' });
  });

  it('ends limits and suspensions on time', async () => {
    const [user, other] = [await signUp(), await signUp()];
    const listing = await list(user);
    await ok(act(senior, user, 'suspend', { reasonCode: 'offensive', days: 1 }));
    await ok(act(moderator, other, 'limit', { reasonCode: 'offensive' }));
    const statuses = worker.get(UserStatusService);
    await statuses.liftExpired();
    expect((await userRow(user)).status).toBe('suspended');
    await prisma.user.update({ where: { id: user.id }, data: { statusUntil: new Date() } });
    // Signing in works before the job has run.
    await ok(requestCode(user.phone, user.deviceId), 202);
    await ok(verifyCode(user.phone, user.deviceId));
    expect(await statuses.liftExpired()).toBe(1);
    expect(await userRow(user)).toMatchObject({ status: 'active', statusUntil: null });
    expect((await call(null, 'GET', `/listings/${listing}`)).statusCode).toBe(200);
    expect((await messagesTo(user)).at(-1)?.event).toBe('account.restored');
    // Without an end it stays.
    expect((await userRow(other)).status).toBe('limited');
  });

  it('grants and revokes the pro badge', async () => {
    const user = await signUp();
    const badges = async () =>
      AdminUserSchema.parse((await call(moderator, 'GET', `/admin/users/${user.id}`)).json())
        .badges;
    const set = (granted: boolean) =>
      act(senior, user, 'badges', { badge: 'pro_business', granted });
    for (let i = 0; i < 2; i++) await ok(set(true), 204);
    expect(await badges()).toEqual(['phone_verified', 'pro_seller']);
    expect((await auditOf(senior, 'moderation.badge_changed')).length).toBe(1);
    await ok(set(false), 204);
    expect(await badges()).toEqual(['phone_verified']);
    const idBadge = await act(senior, user, 'badges', { badge: 'id_document', granted: true });
    expect(idBadge.statusCode).toBe(400);
  });
});

describe('reports inbox', () => {
  const resolve = (by: User, id: string, resolution: string) =>
    call(by, 'POST', `/admin/reports/${id}/resolve`, { resolution });

  it('groups open reports by target, with the record of each reporter', async () => {
    await prisma.report.updateMany({ where: { status: 'open' }, data: { status: 'dismissed' } });
    const [seller, regular, novice] = [await signUp(), await signUp(), await signUp()];
    const [one, two] = [await list(seller), await list(seller)];
    const earlier = await report(regular, one);
    await ok(resolve(colleague, earlier.id, 'actioned'));
    await report(regular, two);
    await report(novice, seller.id, 'user');
    await report(novice, two);

    const groups = async (query: string) =>
      ReportGroupPageSchema.parse(
        (await ok(call(moderator, 'GET', `/admin/reports/groups?${query}`))).json(),
      );
    const page = await groups('limit=1');
    expect(page.groups).toMatchObject([
      {
        targetType: 'listing',
        targetId: two,
        openCount: 2,
        reasons: { scam: 2 },
        listing: { id: two, status: 'active' },
        owner: { id: seller.id },
        reports: [
          { reporter: { id: regular.id, reportsActioned: 1, reportsDismissed: 0 } },
          { reporter: { id: novice.id, reportsActioned: 0, reportsDismissed: 0 } },
        ],
      },
    ]);
    const next = await groups(`limit=1&cursor=${page.nextCursor ?? ''}`);
    expect(next).toMatchObject({
      groups: [{ targetType: 'user', targetId: seller.id, listing: null, openCount: 1 }],
      nextCursor: null,
    });
    expect((await groups('targetType=user')).groups).toHaveLength(1);
    expect((await groups('reason=sold')).groups).toEqual([]);

    const filed = AdminUserSchema.parse(
      (await ok(call(moderator, 'GET', `/admin/users/${regular.id}`))).json(),
    );
    expect(filed.reportsFiled.map((r) => r.status)).toEqual(['open', 'actioned']);
  });

  it('lists open reports and answers them one by one', async () => {
    const [target, a, b] = [await signUp(), await signUp(), await signUp()];
    const [first, second] = [
      await report(a, target.id, 'user'),
      await report(b, target.id, 'user'),
    ];
    const page = AdminReportPageSchema.parse(
      (await ok(call(moderator, 'GET', '/admin/reports?targetType=user&limit=100'))).json(),
    );
    const mine = page.reports.filter((r) => r.targetId === target.id);
    expect(mine.map((r) => [r.id, r.reporterId])).toEqual([
      [first.id, a.id],
      [second.id, b.id],
    ]);
    const caseId = mine[0]?.caseId ?? '';
    expect(mine[1]?.caseId).toBe(caseId);

    const answer = AdminReportSchema.parse(
      (await ok(resolve(moderator, first.id, 'dismissed'))).json(),
    );
    expect(answer.status).toBe('dismissed');
    expect((await caseRow(caseId)).decidedAt).toBeNull();
    expect(failure(await resolve(moderator, first.id, 'actioned'))).toEqual([409, 'CONFLICT']);
    await ok(resolve(moderator, second.id, 'actioned'));
    expect(await caseRow(caseId)).toMatchObject({ decision: 'actioned', decidedBy: moderator.id });
    expect((await userRow(target)).trustScore).toBe(40);
    const seen = await call(b, 'GET', '/me/reports');
    expect(seen.json<{ reports: object[] }>().reports).toMatchObject([{ status: 'actioned' }]);
    expect((await auditOf(moderator, 'moderation.report_resolved')).length).toBe(2);
    expect((await resolve(moderator, randomUUID(), 'actioned')).statusCode).toBe(404);
  });

  it('keeps the case of a hidden listing open, and lets nobody judge themselves', async () => {
    const reporters = [await signUp(), await signUp(), await signUp()];
    const listingId = await list(await signUp());
    const reports = [];
    for (const user of reporters) reports.push(await report(user, listingId));
    expect((await row(listingId)).status).toBe('pending_review');
    for (const { id } of reports) await ok(resolve(moderator, id, 'dismissed'));
    const open = await prisma.moderationCase.count({
      where: { targetId: listingId, decidedAt: null },
    });
    expect(open).toBe(1);
    await decided(moderator, listingId, { decision: 'approve' });

    const self = [403, 'SELF_ACTION_NOT_ALLOWED'];
    const own = await report(moderator, listingId);
    expect(failure(await resolve(moderator, own.id, 'actioned'))).toEqual(self);
    const about = await report(reporters[0] ?? moderator, moderator.id, 'user');
    expect(failure(await resolve(moderator, about.id, 'dismissed'))).toEqual(self);
  });
});

describe('appeals', () => {
  const review = (by: User, id: string, decision: string) =>
    call(by, 'POST', `/admin/appeals/${id}/decision`, { decision, note: 'Looked again' });

  it('are decided by somebody else, and undo everything', async () => {
    const [seller, buyer] = [await signUp(), await signUp()];
    await remove(moderator, await list(seller));
    const listingId = await list(seller);
    await report(buyer, listingId);
    const removal = await remove(moderator, listingId);
    expect(await userRow(seller)).toMatchObject({ status: 'limited', trustScore: 30 });

    const { id } = await appealed(seller, listingId);
    expect(failure(await appeal(seller, listingId))).toEqual([409, 'APPEAL_NOT_POSSIBLE']);
    const { caseId } = await prisma.appeal.findUniqueOrThrow({ where: { id } });

    // Every way for the first moderator is closed.
    const other = [403, 'APPEAL_NEEDS_OTHER_REVIEWER'];
    expect(failure(await call(moderator, 'POST', `/admin/cases/${caseId}/claim`))).toEqual(other);
    expect(failure(await review(moderator, id, 'reject'))).toEqual(other);
    const direct = await decide(moderator, listingId, { decision: 'approve' });
    expect(failure(direct)).toEqual([409, 'CONFLICT']);
    expect(
      (await call(moderator, 'POST', `/admin/cases/${caseId}/close`, { note: 'x' })).statusCode,
    ).toBe(409);
    const inQueue = async (by: User) =>
      ModerationQueueSchema.parse(
        (await ok(call(by, 'GET', '/admin/queue?source=appeal&limit=100'))).json(),
      ).cases.find((c) => c.id === caseId)?.appeal?.isOwnDecision;
    expect([await inQueue(moderator), await inQueue(colleague)]).toEqual([true, false]);

    // Reports that arrive meanwhile get a case of their own.
    await report(await signUp(), listingId);
    expect((await caseRow(caseId)).source).toBe('appeal');

    await ok(call(colleague, 'POST', `/admin/cases/${caseId}/claim`));
    const outcome = AppealSchema.parse((await ok(review(colleague, id, 'accept'))).json());
    expect(outcome.status).toBe('accepted');
    expect(await row(listingId)).toMatchObject({ status: 'active', statusReason: null });
    const strikes = await prisma.userStrike.findMany({ where: { userId: seller.id } });
    expect(strikes.map((s) => s.revokedAt !== null)).toEqual([false, true]);
    // The first removal still counts, the second one and its report no longer do.
    expect(await userRow(seller)).toMatchObject({ status: 'active', trustScore: 50 });
    const answered = await prisma.report.findMany({ where: { caseId: removal.caseId } });
    expect(answered.map((r) => r.status)).toEqual(['dismissed']);
    expect((await auditOf(colleague, 'moderation.appeal_decided'))[0]?.entityId).toBe(id);
    // Both are the user's own data. What a moderator did to others is not the moderator's.
    const exported = async (who: User) =>
      AccountExportSchema.parse((await ok(call(who, 'GET', '/me/export'))).json());
    const own = await exported(seller);
    expect([own.appeals.length, own.strikes.length]).toEqual([1, 2]);
    expect((await exported(colleague)).securityLog.map((entry) => entry.action)).toEqual(
      expect.not.arrayContaining([expect.stringMatching(/^moderation\./)]),
    );
    expect(failure(await review(senior, id, 'reject'))).toEqual([409, 'CONFLICT']);
  });

  it('can be rejected, once and for all', async () => {
    const seller = await signUp();
    const { listingId } = await pending(seller);
    await decided(moderator, listingId, { decision: 'reject', reasonCode: 'duplicate' });
    const { id } = await appealed(seller, listingId);
    await ok(review(senior, id, 'reject'));
    expect((await row(listingId)).status).toBe('rejected');
    expect(failure(await appeal(seller, listingId))).toEqual([409, 'APPEAL_NOT_POSSIBLE']);
    expect((await messagesTo(seller)).at(-1)?.event).toBe('appeal.rejected');
  });

  it('are possible against the automatic checks, and every moderator may decide', async () => {
    const seller = await signUp();
    const listingId = await list(seller, {
      status: 'draft',
      title: 'Toy ak-47 for children',
      expiresAt: null,
    });
    const published = await ok(call(seller, 'POST', `/listings/${listingId}/publish`));
    expect(ListingSchema.parse(published.json())).toMatchObject({
      status: 'rejected',
      owner: { rejectionReason: 'prohibited_item' },
    });
    const { id } = await appealed(seller, listingId);
    await ok(review(moderator, id, 'accept'));
    const listing = await row(listingId);
    expect(listing.status).toBe('active');
    expect(listing.expiresAt?.getTime()).toBeGreaterThan(Date.now());
    expect((await userRow(seller)).trustScore).toBe(55);
  });

  it('are possible against a limit, but only for the person concerned', async () => {
    const [user, stranger] = [await signUp(), await signUp()];
    const mine = (who: User) =>
      call(who, 'POST', '/appeals', { targetType: 'user', message: 'I did nothing wrong.' });
    expect(failure(await mine(user))).toEqual([409, 'APPEAL_NOT_POSSIBLE']);
    await ok(call(moderator, 'POST', `/admin/users/${user.id}/limit`, { reasonCode: 'offensive' }));
    const { id } = AppealSchema.parse((await ok(mine(user), 201)).json());
    expect(failure(await review(moderator, id, 'accept'))).toEqual([
      403,
      'APPEAL_NEEDS_OTHER_REVIEWER',
    ]);
    await ok(review(colleague, id, 'accept'));
    expect((await userRow(user)).status).toBe('active');

    const listingId = await list(user);
    expect(failure(await appeal(user, listingId))).toEqual([409, 'APPEAL_NOT_POSSIBLE']);
    await remove(moderator, listingId);
    expect(failure(await appeal(stranger, listingId))).toEqual([404, 'NOT_FOUND']);
    expect((await call(null, 'POST', '/appeals', {})).statusCode).toBe(401);
  });

  it('are withdrawn when the seller deletes the listing', async () => {
    const seller = await signUp();
    const { listingId } = await pending(seller);
    await decided(moderator, listingId, { decision: 'reject', reasonCode: 'duplicate' });
    const { id } = await appealed(seller, listingId);
    await ok(call(seller, 'DELETE', `/listings/${listingId}`), 204);
    expect(failure(await review(colleague, id, 'accept'))).toEqual([409, 'CONFLICT']);
    expect((await row(listingId)).status).toBe('removed');
  });
});

describe('banned terms', () => {
  const terms = '/admin/banned-terms';

  it('apply to the next listing, in every process', async () => {
    const second = await createTestApp(config);
    try {
      const seller = await signUp();
      const word = `blorb${randomBytes(3).toString('hex').replace(/\d/g, 'x')}`;
      const publish = async (target: NestFastifyApplication) => {
        const id = await list(seller, {
          status: 'draft',
          title: `Nice ${word}s ${randomBytes(4).toString('hex')}`,
        });
        const response = await target.inject({
          method: 'POST',
          url: `/v1/listings/${id}/publish`,
          headers: { authorization: `Bearer ${seller.token}` },
        });
        return ListingSchema.parse(response.json()).status;
      };
      expect([await publish(app), await publish(second)]).toEqual(['active', 'active']);
      const created = await ok(
        call(senior, 'POST', terms, {
          locale: 'en',
          kind: 'regex',
          pattern: `${word}s?`,
          action: 'review',
        }),
        201,
      );
      const { id } = BannedTermSchema.parse(created.json());
      expect([await publish(app), await publish(second)]).toEqual([
        'pending_review',
        'pending_review',
      ]);
      await ok(call(senior, 'PATCH', `${terms}/${id}`, { action: 'block' }));
      expect(await publish(second)).toBe('rejected');
      await clearLimits();
      const found = BannedTermPageSchema.parse(
        (await ok(call(moderator, 'GET', `${terms}?locale=en&q=${word}`))).json(),
      );
      expect(found.terms).toMatchObject([{ id, kind: 'regex', action: 'block' }]);
      await ok(call(senior, 'DELETE', `${terms}/${id}`), 204);
      expect([await publish(app), await publish(second)]).not.toContain('rejected');
      expect((await call(senior, 'DELETE', `${terms}/${id}`)).statusCode).toBe(404);

      const log = await prisma.auditLog.findMany({
        where: { entity: 'banned_term', entityId: id },
        orderBy: { id: 'asc' },
      });
      expect(log.map((entry) => entry.action)).toEqual([
        'moderation.term_created',
        'moderation.term_updated',
        'moderation.term_deleted',
      ]);
      expect(log[1]?.diff).toMatchObject({
        before: { action: 'review' },
        after: { action: 'block' },
      });
    } finally {
      await second.close();
    }
  });

  it('refuses patterns that could block the server, and duplicates', async () => {
    const create = (pattern: string, kind = 'regex') =>
      call(senior, 'POST', terms, { locale: 'so', kind, pattern, action: 'block' });
    for (const pattern of ['(a+)+$', '(a|aa){1,20}b', 'ab.*', '(?=x)xy', '.{5}']) {
      const response = await create(pattern);
      expect(failure(response), pattern).toEqual([400, 'VALIDATION_FAILED']);
      const { details } = response.json<ErrorResponse>().error;
      expect(details).toMatchObject([{ path: 'pattern' }]);
    }
    // As plain text, the same characters are harmless.
    const literal = BannedTermSchema.parse((await ok(create('(A+)+$', 'literal'), 201)).json());
    expect(literal.pattern).toBe('(a+)+$');
    expect(failure(await create('(a+)+$', 'literal'))).toEqual([409, 'CONFLICT']);
    // A safe text cannot be turned into an unsafe pattern later.
    const change = await call(senior, 'PATCH', `${terms}/${literal.id}`, { kind: 'regex' });
    expect(failure(change)).toEqual([400, 'VALIDATION_FAILED']);
  });
});

describe('review time', () => {
  it('counts from entering review to the decision, not deletions by sellers', async () => {
    const metrics = async () =>
      SlaMetricsSchema.parse(
        (await ok(call(moderator, 'GET', '/admin/metrics/sla?days=1'))).json(),
      );
    const before = await metrics();
    const seller = await signUp();
    const [quick, deleted] = [await pending(seller), await pending(seller)];
    // Long enough for a wait in the middle of any night.
    await prisma.listingStatusHistory.updateMany({
      where: { listingId: { in: [quick.listingId, deleted.listingId] } },
      data: { createdAt: ago(2) },
    });
    const during = await metrics();
    expect(during.waiting.count).toBe(before.waiting.count + 2);
    expect(during.waiting.overdue).toBe(before.waiting.overdue + 2);
    expect(Date.parse(during.waiting.oldestSince ?? '')).toBeLessThan(ago(1.9).getTime());
    await decided(moderator, quick.listingId, { decision: 'approve' });
    await ok(call(seller, 'DELETE', `/listings/${deleted.listingId}`), 204);
    const after = await metrics();
    expect(after.waiting.count).toBe(before.waiting.count);
    expect(after.decided).toBe(before.decided + 1);
    expect(after.days.reduce((sum, day) => sum + day.decided, 0)).toBe(after.decided);
    expect(after.withinTarget).toBeLessThan(1);
  });
});
