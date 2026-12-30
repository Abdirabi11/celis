// Admins change categories, attributes and places, and the change is there at once: in the
// public lists, the posting checks and the search filters, in every process. Also the
// dashboard and the audit log. Throwaway Postgres database, an own search index, Redis
// database index 15 (flushed).
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AdminAttributeSchema,
  AdminCategoriesSchema,
  AdminCategorySchema,
  AdminCitySchema,
  AdminDistrictSchema,
  AdminLocationsSchema,
  AdminRegionSchema,
  AuditLogPageSchema,
  BannedTermsTestSchema,
  CategoriesResponseSchema,
  DashboardMetricsSchema,
  ListingSchema,
  LocationsResponseSchema,
  SearchListingsResponseSchema,
} from '@celis/contracts';
import type { AdminCategory, Category, ErrorResponse } from '@celis/contracts';

import { createPrismaClient } from '../src/db/client.js';
import { loadSeedData } from '../src/db/seed/data.js';
import { runSeed } from '../src/db/seed/run.js';
import { ReferenceCache } from '../src/infra/reference-cache/reference-cache.js';
import { ListingIndexer, OutboxDrainer, SearchIndexerModule } from '../src/modules/search/index.js';
import { WorkerModule } from '../src/worker.module.js';

import { addListing, findPlace, signUp } from './support/actors.js';
import { makeStaff } from './support/staff.js';
import { API_ROOT, createTestApp, dropSearchIndex, loadTestConfig } from './support/test-app.js';
import { createThrowawayDatabase } from './support/throwaway-db.js';

import type { AppConfig } from '../src/config/env.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import type { Actor, Place } from './support/actors.js';
import type { ThrowawayDatabase } from './support/throwaway-db.js';
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

let app: NestFastifyApplication;
/** Another API process with the same database, Redis and search index. */
let second: NestFastifyApplication;
let indexing: INestApplicationContext;
let config: AppConfig;
let db: ThrowawayDatabase;
let prisma: PrismaClient;
let redis: Redis;
let place: Place;
let admin: Actor;
let moderator: Actor;
let seller: Actor;

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = (actor: Actor | null, method: Method, path: string, body?: object, target = app) =>
  target.inject({
    method,
    url: `/v1${path}`,
    headers: {
      'idempotency-key': randomUUID(),
      ...(actor ? { authorization: `Bearer ${actor.token}`, 'x-device-id': actor.deviceId } : {}),
    },
    ...(body ? { payload: body } : {}),
  });
type Response = Awaited<ReturnType<typeof call>>;
const ok = async (response: Promise<Response>, status = 200) => {
  const result = await response;
  expect(result.statusCode, result.body).toBe(status);
  return result;
};
const failure = async (response: Promise<Response>) => {
  const { statusCode, ...result } = await response;
  const { code, details } = (JSON.parse(result.body) as ErrorResponse).error;
  return { status: statusCode, code, details };
};
const conflict = (reason: string) => ({
  status: 409,
  code: 'CONFLICT',
  details: expect.objectContaining({ reason }) as unknown,
});

const names = (so: string, en: string | null = null, ar: string | null = null) => ({ so, en, ar });
const placeNames = (name: string) => ({ so: name, en: `${name} (en)`, ar: `${name} (ar)` });
const slug = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}`;

const adminCategories = async () =>
  AdminCategoriesSchema.parse((await ok(call(admin, 'GET', '/admin/categories'))).json())
    .categories;
const adminCategory = async (id: string) => {
  const found = (await adminCategories()).find((category) => category.id === id);
  if (!found) throw new Error('No such category');
  return found;
};
const createCategory = async (body: object = {}): Promise<AdminCategory> =>
  AdminCategorySchema.parse(
    (
      await ok(
        call(admin, 'POST', '/admin/categories', {
          slug: slug('c'),
          names: names('Qayb'),
          ...body,
        }),
        201,
      )
    ).json(),
  );
const createAttribute = async (categoryId: string, body: object) =>
  AdminAttributeSchema.parse(
    (
      await ok(
        call(admin, 'POST', `/admin/categories/${categoryId}/attributes`, {
          labels: names('Goob', 'Field'),
          ...body,
        }),
        201,
      )
    ).json(),
  );
function* flatten(tree: Category[]): Generator<Category> {
  for (const category of tree) {
    yield category;
    yield* flatten(category.children);
  }
}
const publicCategory = async (id: string, locale = 'en') => {
  const response = await ok(call(null, 'GET', `/categories?locale=${locale}`));
  const { categories } = CategoriesResponseSchema.parse(response.json());
  return [...flatten(categories)].find((category) => category.id === id);
};
const search = async (query: string, target = app) =>
  SearchListingsResponseSchema.parse(
    (await ok(call(null, 'GET', `/listings?${query}`, undefined, target))).json(),
  );
const idsOf = async (query: string, target = app) =>
  (await search(query, target)).listings.map((listing) => listing.id);
const drain = async () => {
  const drainer = indexing.get(OutboxDrainer);
  while ((await drainer.drain()).taken > 0);
};
/** An online listing in a category, in the index. */
const online = async (categoryId: string, attributes: object = {}) => {
  const id = await addListing(prisma, seller.id, { ...place, categoryId }, 'active');
  await prisma.listing.update({ where: { id }, data: { attributes } });
  await prisma.outbox.create({
    data: { aggregate: 'listing', aggregateId: id, event: 'listing.active', payload: {} },
  });
  return id;
};
const lastAudit = async (entityId: string) =>
  prisma.auditLog.findFirst({ where: { entityId }, orderBy: { id: 'desc' } });

beforeAll(async () => {
  db = await createThrowawayDatabase({ prefix: 'celis_catalog' });
  prisma = createPrismaClient(db.url);
  await runSeed(prisma, loadSeedData(join(API_ROOT, 'prisma', 'seed-data')), {});
  place = await findPlace(prisma);
  const redisUrl = new URL(loadTestConfig().redisUrl);
  redisUrl.pathname = '/15';
  redis = new Redis(redisUrl.toString(), { maxRetriesPerRequest: 1 });
  await redis.flushdb();
  config = loadTestConfig({
    DATABASE_URL: db.url,
    REDIS_URL: redisUrl.toString(),
    MEILI_LISTINGS_INDEX: `test_catalog_${randomUUID()}`,
  });
  app = await createTestApp(config);
  second = await createTestApp(config);
  // The worker's parts without its loop, so tests decide when it runs.
  const worker = WorkerModule.forRoot(config);
  indexing = await NestFactory.createApplicationContext(
    {
      ...worker,
      imports: [
        ...(worker.imports ?? []).filter((m) => !/Worker|Expiry/.test('name' in m ? m.name : '')),
        SearchIndexerModule,
      ],
    },
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options bag as a class; a literal is the documented usage
    { logger: false },
  );
  await indexing.get(ListingIndexer).ensure();
  [admin, moderator, seller] = [await signUp(app), await signUp(app), await signUp(app)];
  admin.token = (await makeStaff(app, prisma, admin, 'admin')).token;
  moderator.token = (await makeStaff(app, prisma, moderator, 'moderator')).token;
}, 90_000);

afterAll(async () => {
  await app.close();
  await second.close();
  await indexing.close();
  await dropSearchIndex(config);
  await redis.flushdb();
  await redis.quit();
  await prisma.$disconnect();
  await db.drop();
});

beforeEach(async () => {
  const keys = await redis.keys('rl:*');
  if (keys.length > 0) await redis.del(...keys);
});

describe('attributes', () => {
  it('a new one is in the public list, the posting checks and the filters at once', async () => {
    const laptops = await prisma.category.findUniqueOrThrow({ where: { slug: 'laptops' } });
    const listing = {
      ...place,
      categoryId: laptops.id,
      title: 'ThinkPad with a new battery',
      description: 'Works well, a few scratches on the lid.',
      priceMinor: 20_000,
      condition: 'good',
    };
    const post = (attributes: object, target = app) =>
      call(seller, 'POST', '/listings', { ...listing, attributes }, target);
    // Every copy in memory is warm.
    await publicCategory(laptops.id);
    for (const target of [app, second]) await search('category=laptops', target);
    expect(await failure(post({ brand: 'lenovo', touch_screen: 'yes' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: [{ path: 'attributes.touch_screen', code: 'unknown_attribute' }],
    });
    expect((await call(null, 'GET', '/listings?attrs[touch_screen]=yes')).statusCode).toBe(400);

    const created = await createAttribute(laptops.id, {
      key: 'touch_screen',
      type: 'enum',
      labels: names('Shaashad taabasho', 'Touch screen', 'شاشة لمس'),
      required: true,
      filterable: true,
      options: [
        { value: 'yes', labels: names('Haa', 'Yes', 'نعم') },
        { value: 'no', labels: names('Maya', 'No') },
      ],
    });

    expect((await publicCategory(laptops.id))?.attributes.at(-1)).toMatchObject({
      key: 'touch_screen',
      label: 'Touch screen',
      required: true,
      options: [
        { value: 'yes', label: 'Yes' },
        { value: 'no', label: 'No' },
      ],
    });
    expect((await publicCategory(laptops.id, 'ar'))?.attributes.at(-1)).toMatchObject({
      options: [{ label: 'نعم' }, { label: 'Maya' }],
    });
    expect(await failure(post({ brand: 'lenovo' }, second))).toMatchObject({
      details: [{ path: 'attributes.touch_screen', code: 'required' }],
    });
    const draft = ListingSchema.parse(
      (await ok(post({ brand: 'lenovo', touch_screen: 'yes' }, second), 201)).json(),
    );
    const wanted = await online(laptops.id, draft.attributes);
    // Must not be found.
    await online(laptops.id, { brand: 'lenovo', touch_screen: 'no' });
    await drain();
    for (const target of [app, second]) {
      const result = await search('category=laptops&attrs[touch_screen]=yes&facets=true', target);
      expect(result.degraded).toBe(false);
      expect(result.listings.map((found) => found.id)).toEqual([wanted]);
    }
    expect(await lastAudit(created.id)).toMatchObject({
      action: 'catalog.attribute_created',
      actorId: admin.id,
      entity: 'category_attribute',
    });
  });

  it('never get in the way of listings that exist', async () => {
    const category = await createCategory();
    const color = await createAttribute(category.id, {
      key: 'color',
      type: 'enum',
      options: ['red', 'blue'].map((value) => ({ value, labels: names(value) })),
    });
    const id = await online(category.id, { color: 'red' });
    await prisma.listing.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() + 86_400_000) },
    });
    await createAttribute(category.id, { key: 'size', type: 'text', required: true });
    await ok(call(admin, 'DELETE', `/admin/attributes/${color.id}?acknowledged=true`), 204);
    await ok(call(admin, 'PATCH', `/admin/categories/${category.id}`, { maxPriceMinor: 100 }));

    const patch = (body: object) => call(seller, 'PATCH', `/listings/${id}`, body);
    const edited = ListingSchema.parse((await ok(patch({ isNegotiable: true }))).json());
    expect(edited).toMatchObject({ status: 'active', attributes: { color: 'red' } });
    await ok(call(seller, 'POST', `/listings/${id}/renew`));

    // What the seller does change has to be right today.
    expect(await failure(patch({ attributes: { color: 'red' } }))).toMatchObject({
      details: [
        { path: 'attributes.size', code: 'required' },
        { path: 'attributes.color', code: 'unknown_attribute' },
      ],
    });
    expect(await failure(patch({ priceMinor: 300 }))).toMatchObject({
      details: [{ path: 'priceMinor' }],
    });
    await ok(patch({ priceMinor: 90 }));
    await ok(patch({ attributes: { size: 'L' } }));
    // New sellers wait for a moderator after that.
    await prisma.listing.update({ where: { id }, data: { status: 'active' } });

    // A closed category takes no new period, but lets the seller correct things.
    await ok(call(admin, 'PATCH', `/admin/categories/${category.id}`, { isActive: false }));
    await ok(patch({ priceMinor: 80 }));
    await prisma.listing.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() + 86_400_000) },
    });
    expect(await failure(call(seller, 'POST', `/listings/${id}/renew`))).toMatchObject({
      details: [{ path: 'categoryId' }],
    });
  });

  it('a draft from before asks only for what the form shows now', async () => {
    const category = await createCategory();
    const id = await addListing(prisma, seller.id, { ...place, categoryId: category.id }, 'draft');
    await prisma.listing.update({ where: { id }, data: { attributes: { gone: 'x' } } });
    expect((await call(seller, 'POST', `/listings/${id}/publish`)).body).not.toContain('gone');
    await createAttribute(category.id, { key: 'size', type: 'text', required: true });
    const second = await addListing(
      prisma,
      seller.id,
      { ...place, categoryId: category.id },
      'draft',
    );
    await prisma.listing.update({ where: { id: second }, data: { attributes: { gone: 'x' } } });
    const { details } = await failure(call(seller, 'POST', `/listings/${second}/publish`));
    const attributes = (details as { path: string }[]).filter(({ path }) =>
      path.startsWith('attributes'),
    );
    expect(attributes).toMatchObject([{ path: 'attributes.size', code: 'required' }]);
  });

  it('warns before a required or used one is removed', async () => {
    const category = await createCategory();
    const attribute = await createAttribute(category.id, {
      key: 'flavour',
      type: 'multi_enum',
      filterable: true,
      options: ['sweet', 'sour', 'salty'].map((value) => ({ value, labels: names(value) })),
    });
    const used = await online(category.id, { flavour: ['sweet', 'sour'] });
    await addListing(prisma, seller.id, { ...place, categoryId: category.id }, 'sold');
    await prisma.savedSearch.createMany({
      data: [
        { category: category.slug, attrs: { flavour: ['sweet'] } },
        { attrs: { flavour: ['salty'] } },
        { category: 'books', attrs: { flavour: ['sweet'] } },
      ].map((query) => ({ userId: seller.id, query })),
    });
    const path = `/admin/attributes/${attribute.id}`;
    expect(await failure(call(admin, 'DELETE', path))).toEqual({
      status: 409,
      code: 'ATTRIBUTE_IN_USE',
      details: { isRequired: false, listings: 1, activeListings: 1, savedSearches: 2 },
    });

    // Options one by one.
    const without = (gone: string, acknowledged?: true) =>
      call(admin, 'PATCH', path, {
        options: attribute.options.filter((option) => option.value !== gone),
        ...(acknowledged ? { acknowledged } : {}),
      });
    expect(await failure(without('sour'))).toMatchObject({
      code: 'ATTRIBUTE_IN_USE',
      details: { listings: 1, savedSearches: 0 },
    });
    expect(AdminAttributeSchema.parse((await ok(without('sour', true))).json()).options).toEqual([
      { value: 'sweet', labels: names('sweet') },
      { value: 'salty', labels: names('salty') },
    ]);

    // Filters disappear from the index, values stay in the listing, and a new one finds them.
    await drain();
    const filter = `category=${category.slug}&attrs[flavour]=sweet`;
    expect(await idsOf(filter)).toEqual([used]);
    await ok(call(admin, 'DELETE', `${path}?acknowledged=true`), 204);
    expect((await call(null, 'GET', `/listings?${filter}`)).statusCode).toBe(400);
    expect(await prisma.attributeTranslation.count({ where: { entityId: attribute.id } })).toBe(0);
    await drain();
    await createAttribute(category.id, {
      key: 'flavour',
      type: 'multi_enum',
      filterable: true,
      options: [{ value: 'sweet', labels: names('sweet') }],
    });
    await drain();
    expect(await idsOf(filter)).toEqual([used]);

    const required = await createAttribute(category.id, {
      key: 'size',
      type: 'int',
      required: true,
    });
    expect(await failure(call(admin, 'DELETE', `/admin/attributes/${required.id}`))).toMatchObject({
      code: 'ATTRIBUTE_IN_USE',
      details: { isRequired: true, listings: 0 },
    });
    const optional = await createAttribute(category.id, { key: 'note', type: 'text' });
    await ok(call(admin, 'DELETE', `/admin/attributes/${optional.id}`), 204);
  });

  it('switching the filter on finds the listings that are online already', async () => {
    const category = await createCategory();
    const attribute = await createAttribute(category.id, { key: 'gb', type: 'int' });
    const id = await online(category.id, { gb: 64 });
    const filter = `category=${category.slug}&attrs[gb]=64`;
    expect((await call(null, 'GET', `/listings?${filter}`)).statusCode).toBe(400);
    await ok(call(admin, 'PATCH', `/admin/attributes/${attribute.id}`, { filterable: true }));
    await drain();
    expect(await idsOf(filter)).toEqual([id]);
  });

  it('checks rules and options for the type', async () => {
    const category = await createCategory();
    const create = (body: object) =>
      failure(
        call(admin, 'POST', `/admin/categories/${category.id}/attributes`, {
          key: 'x',
          labels: names('X'),
          ...body,
        }),
      );
    const issue = (path: string) => ({ status: 400, details: [{ path }] });
    expect(await create({ type: 'enum' })).toMatchObject(issue('options'));
    expect(await create({ type: 'int', validation: { min: 5, max: 1 } })).toMatchObject(
      issue('validation.max'),
    );
    expect(await create({ type: 'text', validation: { min: 5 } })).toMatchObject(
      issue('validation'),
    );
    expect(await create({ type: 'text', key: 'constructor' })).toMatchObject(issue('key'));

    const attribute = await createAttribute(category.id, { key: 'year', type: 'int' });
    const patch = (body: object) => call(admin, 'PATCH', `/admin/attributes/${attribute.id}`, body);
    expect(await failure(patch({ validation: { maxLength: 5 } }))).toMatchObject(
      issue('validation'),
    );
    expect(await failure(patch({ type: 'text' }))).toMatchObject({ status: 400 });
    expect((await ok(patch({ validation: { min: 1900 }, unit: 'y' }))).json()).toMatchObject({
      validation: { min: 1900 },
      unit: 'y',
      key: 'year',
    });
    expect(
      await failure(
        call(admin, 'POST', `/admin/categories/${category.id}/attributes`, {
          key: 'year',
          type: 'int',
          labels: names('X'),
        }),
      ),
    ).toEqual(conflict('taken'));
  });

  it('keeps the order it is given', async () => {
    const category = await createCategory();
    const [a, b] = [
      await createAttribute(category.id, { key: 'a', type: 'text' }),
      await createAttribute(category.id, { key: 'b', type: 'text' }),
    ];
    const order = (ids: string[]) =>
      call(admin, 'POST', `/admin/categories/${category.id}/attributes/order`, { ids });
    await ok(order([b.id, a.id]), 204);
    expect((await publicCategory(category.id))?.attributes.map((found) => found.key)).toEqual([
      'b',
      'a',
    ]);
    expect(await failure(order([b.id]))).toEqual(conflict('outdated'));
  });
});

describe('categories', () => {
  it('can be added, changed, switched off and deleted, and the public list follows', async () => {
    const before = await ok(call(null, 'GET', '/categories?locale=en'));
    const created = await createCategory({
      names: names('Baabuur', 'Vehicles', 'مركبات'),
      icon: 'car',
      listingTtlDays: 60,
      maxPriceMinor: 5_000_000,
    });
    const etag = String(before.headers.etag);
    const after = await app.inject({
      url: '/v1/categories?locale=en',
      headers: { 'if-none-match': etag },
    });
    expect(after.statusCode).toBe(200);
    expect(await publicCategory(created.id)).toMatchObject({
      name: 'Vehicles',
      icon: 'car',
      listingTtlDays: 60,
      maxPriceMinor: 5_000_000,
    });

    const path = `/admin/categories/${created.id}`;
    const changed = AdminCategorySchema.parse(
      (
        await ok(
          call(admin, 'PATCH', path, {
            names: names('Gaadiid'),
            requiresReview: true,
            reviewAbovePriceMinor: 100_000,
            maxPriceMinor: null,
          }),
        )
      ).json(),
    );
    expect(changed).toMatchObject({
      names: names('Gaadiid'),
      requiresReview: true,
      reviewAbovePriceMinor: 100_000,
      maxPriceMinor: null,
      icon: 'car',
    });
    expect((await publicCategory(created.id))?.name).toBe('Gaadiid');
    expect((await lastAudit(created.id))?.diff).toEqual({
      before: {
        names: names('Baabuur', 'Vehicles', 'مركبات'),
        requiresReview: false,
        reviewAbovePriceMinor: null,
        maxPriceMinor: 5_000_000,
      },
      after: {
        names: names('Gaadiid'),
        requiresReview: true,
        reviewAbovePriceMinor: 100_000,
        maxPriceMinor: null,
      },
    });

    // Saving the same again is not an event.
    const entries = await prisma.auditLog.count();
    await ok(call(admin, 'PATCH', path, { icon: 'car' }));
    expect(await prisma.auditLog.count()).toBe(entries);

    await ok(call(admin, 'PATCH', path, { isActive: false }));
    expect(await publicCategory(created.id)).toBeUndefined();
    expect((await adminCategory(created.id)).isActive).toBe(false);
    await ok(call(admin, 'DELETE', path), 204);
    expect(await lastAudit(created.id)).toMatchObject({ action: 'catalog.category_deleted' });
    expect((await call(admin, 'DELETE', path)).statusCode).toBe(404);
  });

  it('can be moved and renamed, and searches follow', async () => {
    const [from, to] = [await createCategory(), await createCategory()];
    const leaf = await createCategory({ parentId: from.id, names: names('Xarigga', 'Zebracable') });
    const id = await online(leaf.id);
    await ok(call(admin, 'PATCH', `/admin/categories/${leaf.id}`, { parentId: to.id }));
    await drain();
    expect(await idsOf(`category=${to.slug}`)).toEqual([id]);
    expect(await idsOf(`category=${from.slug}`)).toEqual([]);
    expect(await idsOf('q=zebracable')).toEqual([id]);
    await ok(
      call(admin, 'PATCH', `/admin/categories/${to.id}`, {
        names: names('Koronto', 'Quokkapower'),
      }),
    );
    await drain();
    expect(await idsOf('q=quokkapower')).toEqual([id]);
  });

  it('keep their order, and a page that is out of date cannot change it', async () => {
    const parent = await createCategory();
    const children = [];
    for (let i = 0; i < 3; i++) children.push(await createCategory({ parentId: parent.id }));
    const ids = children.map((child) => child.id);
    const order = (list: string[]) =>
      call(admin, 'POST', '/admin/categories/order', { parentId: parent.id, ids: list });
    const reversed = [...ids].reverse();
    await ok(order(reversed), 204);
    expect((await publicCategory(parent.id))?.children.map((child) => child.id)).toEqual(reversed);
    expect(await failure(order(ids.slice(1)))).toEqual(conflict('outdated'));
    expect(await failure(order([...ids.slice(1), parent.id]))).toEqual(conflict('outdated'));
  });

  it('refuses what would break the tree or the listings', async () => {
    const top = await createCategory();
    const middle = await createCategory({ parentId: top.id });
    const leaf = await createCategory({ parentId: middle.id });
    const patch = (id: string, parentId: string) =>
      failure(call(admin, 'PATCH', `/admin/categories/${id}`, { parentId }));
    const create = (body: object) =>
      failure(call(admin, 'POST', '/admin/categories', { names: names('X'), ...body }));
    expect(await patch(top.id, leaf.id)).toEqual(conflict('cycle'));
    expect(await patch(top.id, (await createCategory()).id)).toEqual(conflict('too_deep'));
    expect(await create({ slug: slug('x'), parentId: leaf.id })).toEqual(conflict('too_deep'));
    expect(await create({ slug: top.slug })).toEqual(conflict('taken'));
    expect(await create({ slug: slug('x'), parentId: randomUUID() })).toMatchObject({
      status: 400,
      details: [{ path: 'parentId' }],
    });
    const used = await createCategory();
    await online(used.id);
    expect(await create({ slug: slug('x'), parentId: used.id })).toEqual(conflict('has_listings'));
    const remove = (id: string) => failure(call(admin, 'DELETE', `/admin/categories/${id}`));
    expect(await remove(used.id)).toEqual(conflict('has_listings'));
    expect(await remove(top.id)).toEqual(conflict('has_children'));
    expect((await adminCategory(used.id)).listings).toEqual({ total: 1, active: 1 });
  });

  it('two moves at once never make a loop', async () => {
    const [a, b] = [await createCategory(), await createCategory()];
    const statuses = (
      await Promise.all([
        call(admin, 'PATCH', `/admin/categories/${a.id}`, { parentId: b.id }),
        call(admin, 'PATCH', `/admin/categories/${b.id}`, { parentId: a.id }, second),
      ])
    ).map((response) => response.statusCode);
    expect(statuses.sort()).toEqual([200, 409]);
  });

  it('saves the change also when the cache cannot be reached', async () => {
    const spy = vi
      .spyOn(app.get(ReferenceCache), 'invalidate')
      .mockRejectedValueOnce(new Error('down'));
    const { id } = await createCategory();
    expect(spy).toHaveBeenCalled();
    expect((await adminCategory(id)).id).toBe(id);
  });
});

describe('places', () => {
  const locations = async () =>
    LocationsResponseSchema.parse(
      (await ok(call(null, 'GET', '/locations?locale=en'))).json(),
    ).regions.flatMap((region) => region.cities);

  it('opens a city for listings, and closes it again', async () => {
    const region = AdminRegionSchema.parse(
      (
        await ok(
          call(admin, 'POST', '/admin/regions', { slug: slug('r'), names: placeNames('Gobol') }),
          201,
        )
      ).json(),
    );
    const city = AdminCitySchema.parse(
      (
        await ok(
          call(admin, 'POST', '/admin/cities', {
            regionId: region.id,
            slug: slug('c'),
            names: placeNames('Magaalo'),
            center: { lat: 2, lng: 45 },
          }),
          201,
        )
      ).json(),
    );
    const district = AdminDistrictSchema.parse(
      (
        await ok(
          call(admin, 'POST', '/admin/districts', {
            cityId: city.id,
            slug: slug('d'),
            names: placeNames('Degmo'),
          }),
          201,
        )
      ).json(),
    );
    const post = () =>
      call(seller, 'POST', '/listings', {
        categoryId: place.categoryId,
        cityId: city.id,
        districtId: district.id,
        title: 'Table with four chairs',
        description: 'Solid wood, a few scratches.',
        priceMinor: 5_000,
        condition: 'good',
      });
    expect(await failure(post())).toMatchObject({ details: [{ path: 'cityId' }] });
    expect((await locations()).find((c) => c.id === city.id)).toMatchObject({
      name: 'Magaalo (en)',
      isLaunchCity: false,
      center: { lat: 2, lng: 45 },
      districts: [{ name: 'Degmo (en)', center: null }],
    });
    await ok(call(admin, 'PATCH', `/admin/cities/${city.id}`, { isLaunchCity: true }));
    expect((await locations()).find((c) => c.id === city.id)?.isLaunchCity).toBe(true);
    const listing = ListingSchema.parse((await ok(post(), 201)).json());
    await ok(
      call(admin, 'PATCH', `/admin/cities/${city.id}`, { isLaunchCity: false, center: null }),
    );
    expect((await post()).statusCode).toBe(400);
    expect(await lastAudit(city.id)).toMatchObject({
      action: 'catalog.place_updated',
      entity: 'city',
      diff: { before: { isLaunchCity: true }, after: { isLaunchCity: false } },
    });

    // Used places stay.
    const remove = (kind: string, id: string) => call(admin, 'DELETE', `/admin/${kind}/${id}`);
    expect(await failure(remove('regions', region.id))).toEqual(conflict('has_children'));
    expect(await failure(remove('cities', city.id))).toEqual(conflict('has_children'));
    expect(await failure(remove('districts', district.id))).toEqual(conflict('in_use'));
    await prisma.listing.update({ where: { id: listing.id }, data: { districtId: null } });
    await ok(remove('districts', district.id), 204);
    expect(await failure(remove('cities', city.id))).toEqual(conflict('in_use'));
    await prisma.listing.delete({ where: { id: listing.id } });
    await ok(remove('cities', city.id), 204);
    await ok(remove('regions', region.id), 204);
    expect((await locations()).some((c) => c.id === city.id)).toBe(false);
  });

  it('can be renamed, in every language', async () => {
    const { regions } = AdminLocationsSchema.parse(
      (await ok(call(admin, 'GET', '/admin/locations'))).json(),
    );
    const region = regions.find((found) => found.cities.some((c) => c.id === place.cityId));
    const city = region?.cities.find((found) => found.id === place.cityId);
    const district = city?.districts[0];
    if (!region || !city || !district) throw new Error('Mogadishu is missing');
    await search('category=furniture');
    await ok(call(admin, 'PATCH', `/admin/regions/${region.id}`, { names: placeNames('R') }));
    await ok(call(admin, 'PATCH', `/admin/cities/${city.id}`, { names: placeNames('Xamar') }));
    await ok(
      call(admin, 'PATCH', `/admin/districts/${district.id}`, {
        names: placeNames('D'),
        center: { lat: 2.04, lng: 45.3 },
      }),
    );
    const found = (await locations()).find((c) => c.id === city.id);
    expect(found?.name).toBe('Xamar (en)');
    expect(found?.districts).toContainEqual({
      id: district.id,
      slug: district.slug,
      name: 'D (en)',
      center: { lat: 2.04, lng: 45.3 },
    });
    // Cards name the city too.
    const id = await online(place.categoryId);
    await drain();
    const cards = (await search('category=furniture&locale=en', second)).listings;
    expect(cards.find((card) => card.id === id)?.city).toBe('Xamar (en)');
  });

  it('refuses unknown parents and used slugs', async () => {
    const body = { slug: 'mogadishu', names: placeNames('X') };
    const create = (kind: string, extra: object) =>
      failure(call(admin, 'POST', `/admin/${kind}`, { ...body, ...extra }));
    const { regionId } = await prisma.city.findFirstOrThrow();
    expect(await create('cities', { regionId })).toEqual(conflict('taken'));
    expect(await create('cities', { regionId: randomUUID() })).toMatchObject({
      details: [{ path: 'regionId' }],
    });
    expect(await create('districts', { cityId: randomUUID() })).toMatchObject({
      details: [{ path: 'cityId' }],
    });
    expect(await create('regions', { slug: 'banadir' })).toEqual(conflict('taken'));
  });
});

describe('POST /v1/admin/banned-terms/test', () => {
  it('shows where the saved terms, or a new one, are in a text', async () => {
    await prisma.bannedTerm.create({
      data: { locale: 'en', pattern: 'snake oil', action: 'block' },
    });
    const test = async (body: object) =>
      BannedTermsTestSchema.parse(
        (await ok(call(moderator, 'POST', '/admin/banned-terms/test', body))).json(),
      );
    const text = 'Real SNAKE  oil, not a blorb';
    expect(await test({ text })).toEqual({
      text,
      matches: [{ start: 5, end: 15, kind: 'literal', pattern: 'snake oil', action: 'block' }],
    });
    expect((await test({ text, term: { kind: 'regex', pattern: 'blorbs?' } })).matches).toEqual([
      { start: 23, end: 28, kind: 'regex', pattern: 'blorbs?', action: null },
    ]);
    expect(
      await failure(
        call(moderator, 'POST', '/admin/banned-terms/test', {
          text,
          term: { kind: 'regex', pattern: '(a+)+$' },
        }),
      ),
    ).toMatchObject({ status: 400, details: [{ path: 'pattern' }] });
  });
});

describe('GET /v1/admin/metrics/dashboard', () => {
  it('counts what happened, and remembers it for 5 minutes', async () => {
    const from = await prisma.listing.count();
    expect(from).toBeGreaterThan(0);
    await prisma.listing.deleteMany();
    await prisma.otpRequest.deleteMany();
    await prisma.moderationCase.deleteMany();
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const [ok1, bad, waiting] = [
      await addListing(prisma, seller.id, place, 'active'),
      await addListing(prisma, seller.id, place, 'rejected'),
      await addListing(prisma, seller.id, place, 'pending_review'),
    ];
    const step = (listingId: string, fromStatus: string, toStatus: string, minutes: number) => ({
      listingId,
      fromStatus: fromStatus as 'draft',
      toStatus: toStatus as 'active',
      actorId: fromStatus === 'draft' ? seller.id : moderator.id,
      createdAt: minutesAgo(minutes),
    });
    await prisma.listingStatusHistory.createMany({
      data: [
        step(ok1, 'draft', 'pending_review', 3),
        step(ok1, 'pending_review', 'active', 2),
        step(bad, 'draft', 'pending_review', 3),
        step(bad, 'pending_review', 'rejected', 1),
        step(waiting, 'draft', 'pending_review', 3),
        // Long ago.
        step(bad, 'draft', 'active', 60 * 24 * 40),
      ],
    });
    await prisma.moderationCase.create({
      data: { targetType: 'listing', targetId: waiting, source: 'auto' },
    });
    await prisma.report.createMany({
      data: (['scam', 'scam', 'sold'] as const).map((reason) => ({
        reporterId: admin.id,
        targetType: 'listing',
        targetId: ok1,
        reason,
        status: 'dismissed',
      })),
    });
    const otp = { identityValue: 'x', codeHash: 'x', expiresAt: new Date(), channel: 'sms' };
    await prisma.otpRequest.createMany({
      data: [
        { ...otp, provider: 'hormuud', deliveryStatus: 'delivered' },
        { ...otp, provider: 'hormuud', deliveryStatus: 'accepted', consumedAt: new Date() },
        { ...otp, provider: 'hormuud', deliveryStatus: 'accepted' },
        { ...otp, provider: 'hormuud', deliveryStatus: 'failed' },
        { ...otp, provider: 'pending' },
        { ...otp, provider: 'resend', channel: 'email' },
      ],
    });

    const read = async (days = 7) =>
      DashboardMetricsSchema.parse(
        (await ok(call(moderator, 'GET', `/admin/metrics/dashboard?days=${String(days)}`))).json(),
      );
    const metrics = await read();
    expect(metrics).toMatchObject({
      days: 7,
      newListings: { total: 3 },
      approval: { reviewed: 2, approved: 1, rate: 0.5 },
      review: { targetSec: 1800, decided: 2, withinTarget: 1 },
      openCases: 1,
      reportReasons: [
        { reason: 'scam', count: 2 },
        { reason: 'sold', count: 1 },
      ],
      activeListings: { total: 1, byCity: [{ id: place.cityId, count: 1 }] },
      otp: [
        { provider: 'hormuud', sent: 4, arrived: 2, failed: 1, rate: 0.5 },
        { provider: 'pending', sent: 1, arrived: 0, failed: 1, rate: 0 },
      ],
    });
    expect(metrics.activeListings.byCategory).toMatchObject([{ id: place.categoryId, count: 1 }]);
    expect(metrics.newListings.byDay).toHaveLength(7);

    await prisma.listing.update({ where: { id: ok1 }, data: { status: 'sold' } });
    expect(await read()).toEqual(metrics);
    expect(await redis.ttl('metrics:dashboard:v1:7')).toBeGreaterThan(290);
    // Another period is another question.
    expect((await read(8)).activeListings.total).toBe(0);
    const { generatedAt } = await read(8);
    expect(Date.parse(generatedAt)).toBeGreaterThan(Date.parse(metrics.generatedAt));
  });
});

describe('GET /v1/admin/audit-log', () => {
  const log = async (query: string) =>
    AuditLogPageSchema.parse((await ok(call(admin, 'GET', `/admin/audit-log?${query}`))).json());

  it('filters, and pages from new to old', async () => {
    const category = await createCategory();
    for (const icon of ['car', 'bus', 'bike']) {
      await ok(call(admin, 'PATCH', `/admin/categories/${category.id}`, { icon }));
    }
    const mine = `entity=category&entityId=${category.id}`;
    const all = await log(mine);
    expect(all.entries.map((entry) => entry.action)).toEqual([
      ...Array<string>(3).fill('catalog.category_updated'),
      'catalog.category_created',
    ]);
    expect(all.entries[0]).toMatchObject({
      actor: { id: admin.id, role: 'admin' },
      diff: { before: { icon: 'bus' }, after: { icon: 'bike' } },
    });
    const first = await log(`${mine}&limit=3`);
    const rest = await log(`${mine}&limit=3&cursor=${first.nextCursor ?? ''}`);
    expect([...first.entries, ...rest.entries]).toEqual(all.entries);
    expect(rest.nextCursor).toBeNull();

    expect((await log(`${mine}&action=catalog.category_created`)).entries).toHaveLength(1);
    expect((await log(`${mine}&actorId=${seller.id}`)).entries).toEqual([]);
    // Days start at midnight in Mogadishu.
    await prisma.auditLog.update({
      where: { id: all.entries[3]?.id ?? '' },
      data: { createdAt: new Date('2026-01-31T21:30:00Z') },
    });
    expect((await log(`${mine}&from=2026-02-01&to=2026-02-01`)).entries).toHaveLength(1);
    expect((await log(`${mine}&to=2026-01-31`)).entries).toEqual([]);
  });

  it('refuses a period that ends before it starts', async () => {
    const path = '/admin/audit-log?from=2026-02-02&to=2026-02-01';
    expect(await failure(call(admin, 'GET', path))).toMatchObject({ status: 400 });
  });
});
