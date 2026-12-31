// Applies every migration to a throwaway database, seeds it twice, and checks
// counts, idempotency and the constraints Prisma cannot express.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createPrismaClient } from '../../src/db/client.js';
import { loadSeedData, walkCategories } from '../../src/db/seed/data.js';
import { runSeed } from '../../src/db/seed/run.js';
import {
  adminQuery as runAdminQuery,
  serverDatabaseUrl,
  withDatabase,
} from '../support/throwaway-db.js';

import type { SeedData } from '../../src/db/seed/data.js';
import type { SeedSummary } from '../../src/db/seed/run.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

const API_ROOT = join(import.meta.dirname, '..', '..');
const PRISMA_BIN = join(API_ROOT, 'node_modules', '.bin', 'prisma');
const MIGRATIONS_DIR = join(API_ROOT, 'prisma', 'migrations');
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ADMIN = { phone: '+252610000001', email: 'seed-admin@example.test' };

function prisma(args: string[], databaseUrl: string): ReturnType<typeof spawnSync> {
  return spawnSync(PRISMA_BIN, args, {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    encoding: 'utf8',
  });
}

const adminUrl = serverDatabaseUrl();
const dbName = `celis_test_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
const testUrl = withDatabase(adminUrl, dbName);

let db: PrismaClient;
let seedData: SeedData;
let firstRun: SeedSummary;
let secondRun: SeedSummary;

const adminQuery = (sql: string): Promise<void> => runAdminQuery(adminUrl, sql);

beforeAll(async () => {
  await adminQuery(`CREATE DATABASE "${dbName}"`);
  execFileSync(PRISMA_BIN, ['migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: testUrl, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'pipe',
  });
  db = createPrismaClient(testUrl);
  seedData = loadSeedData(join(API_ROOT, 'prisma', 'seed-data'));
  firstRun = await runSeed(db, seedData, ADMIN);
  secondRun = await runSeed(db, seedData, ADMIN);
});

afterAll(async () => {
  await db.$disconnect();
  await adminQuery(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
});

describe('migrations', () => {
  it('applies every migration folder, in order, from an empty database', async () => {
    const folders = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    const applied = await db.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
      SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY migration_name`;
    expect(applied.map((m) => m.migration_name)).toEqual(folders);
    expect(applied.every((m) => m.finished_at !== null)).toBe(true);
  });

  it('leaves no drift between the migrations and schema.prisma', () => {
    const result = prisma(
      [
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      testUrl,
    );
    expect(result.status, String(result.stdout) + String(result.stderr)).toBe(0);
  });

  it('creates pg_trgm, the GIN attributes index and the title trigram index', async () => {
    const ext = await db.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;
    expect(ext).toHaveLength(1);

    const indexes = await db.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'listings'`;
    const def = (name: string) => indexes.find((i) => i.indexname === name)?.indexdef ?? '';
    expect(def('listings_attributes_idx')).toMatch(/USING gin \(attributes jsonb_path_ops\)/);
    expect(def('listings_title_trgm_idx')).toMatch(/USING gin \(title gin_trgm_ops\)/);
    expect(def('listings_status_category_id_city_id_published_at_idx')).toMatch(
      /\(status, category_id, city_id, published_at DESC\)/,
    );
  });

  it('installs the CHECK constraints', async () => {
    const rows = await db.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE contype = 'c'`;
    const names = new Set(rows.map((r) => r.conname));
    for (const expected of [
      'listings_price_minor_nonneg_check',
      'listings_currency_format_check',
      'reviews_rating_range_check',
      'users_trust_score_range_check',
      'orders_amount_minor_nonneg_check',
      'products_price_minor_nonneg_check',
      'messages_offer_amount_nonneg_check',
      'listing_media_position_range_check',
      'media_purged_after_deleted_check',
      'listings_free_price_check',
      'listings_renewal_count_check',
      'media_rejection_reason_check',
      'blocks_not_self_check',
      'otp_requests_purpose_user_check',
      'users_consent_complete_check',
    ]) {
      expect(names, expected).toContain(expected);
    }
  });
});

describe('seed', () => {
  it('is idempotent: a second run changes no counts', () => {
    expect(secondRun.counts).toEqual(firstRun.counts);
    expect(firstRun.admin).toBe('created');
    expect(secondRun.admin).toBe('updated');
  });

  it('leaves alone what admins have changed', async () => {
    const [category, city] = await Promise.all([
      db.category.findUniqueOrThrow({
        where: { slug: 'smartphones' },
        include: { translations: true, attributes: { include: { options: true } } },
      }),
      db.city.findUniqueOrThrow({ where: { slug: 'hargeisa' } }),
    ]);
    const [attribute] = category.attributes;
    if (!attribute) throw new Error('smartphones should have attributes');
    const read = () =>
      Promise.all([
        db.category.findUniqueOrThrow({
          where: { id: category.id },
          include: {
            translations: { orderBy: { locale: 'asc' } },
            attributes: { orderBy: { id: 'asc' } },
          },
        }),
        db.city.findUniqueOrThrow({ where: { id: city.id } }),
      ]);
    try {
      await db.category.update({
        where: { id: category.id },
        data: {
          isActive: false,
          listingTtlDays: 45,
          sortOrder: 990,
          translations: { updateMany: { where: { locale: 'so' }, data: { name: 'Cusub' } } },
          attributes: { delete: { id: attribute.id } },
        },
      });
      await db.city.update({ where: { id: city.id }, data: { isLaunchCity: true, nameSo: 'H' } });
      const edited = await read();
      await runSeed(db, seedData, ADMIN);
      expect(await read()).toEqual(edited);
    } finally {
      const { options, validation, ...fields } = attribute;
      await db.category.update({
        where: { id: category.id },
        data: {
          isActive: true,
          listingTtlDays: category.listingTtlDays,
          sortOrder: category.sortOrder,
          translations: {
            updateMany: {
              where: { locale: 'so' },
              data: { name: category.translations.find((t) => t.locale === 'so')?.name ?? '' },
            },
          },
        },
      });
      await db.categoryAttribute.create({
        data: { ...fields, validation: validation ?? undefined },
      });
      await db.categoryAttributeOption.createMany({
        data: options,
      });
      await db.city.update({
        where: { id: city.id },
        data: { isLaunchCity: false, nameSo: city.nameSo },
      });
    }
  });

  it('seeds every location, with Mogadishu as the only launch city', async () => {
    const cities = seedData.locations.regions.flatMap((r) => r.cities);
    const districtTotal = cities.reduce((n, c) => n + c.districts.length, 0);
    expect(firstRun.counts).toMatchObject({
      regions: seedData.locations.regions.length,
      cities: cities.length,
      districts: districtTotal,
    });
    const launch = await db.city.findMany({
      where: { isLaunchCity: true },
      select: { slug: true },
    });
    expect(launch).toEqual([{ slug: 'mogadishu' }]);
    const mogadishuDistricts = await db.district.count({ where: { city: { slug: 'mogadishu' } } });
    expect(mogadishuDistricts).toBeGreaterThanOrEqual(17);
  });

  it('seeds the category tree with translations in so/en/ar and attribute labels', () => {
    const nodes = [...walkCategories(seedData.categories.categories)].map((c) => c.node);
    const attributes = nodes.flatMap((n) => n.attributes ?? []);
    const options = attributes.flatMap((a) => a.options ?? []);
    expect(firstRun.counts).toMatchObject({
      categories: nodes.length,
      categoryTranslations: nodes.length * 3,
      categoryAttributes: attributes.length,
      categoryAttributeOptions: options.length,
      attributeTranslations: (attributes.length + options.length) * 3,
      bannedTerms: seedData.bannedTerms.terms.length,
      adminUsers: 1,
    });
  });

  it('stores review rules, TTLs and the category hierarchy', async () => {
    const smartphones = await db.category.findUniqueOrThrow({
      where: { slug: 'smartphones' },
      include: { parent: true },
    });
    expect(smartphones).toMatchObject({
      requiresReview: true,
      reviewAbovePriceMinor: 30000n,
      listingTtlDays: 30,
    });
    expect(smartphones.parent?.slug).toBe('mobile-phones');
    const laptops = await db.category.findUniqueOrThrow({ where: { slug: 'laptops' } });
    expect(laptops).toMatchObject({ requiresReview: true, reviewAbovePriceMinor: null });
    const ttl = await db.category.groupBy({ by: ['listingTtlDays'], _count: true });
    expect(ttl.map((t) => t.listingTtlDays)).toEqual([30]);
  });

  it('creates the admin from the given phone and email only', async () => {
    const admin = await db.user.findFirstOrThrow({
      where: { role: 'admin' },
      include: { identities: { orderBy: { type: 'asc' } } },
    });
    expect(admin.identities.map((i) => [i.type, i.valueNormalized, i.isPrimary])).toEqual([
      ['phone', ADMIN.phone, true],
      ['email', ADMIN.email, false],
    ]);
  });

  it('generates UUIDv7 ids in application code', async () => {
    const [region, category, term] = await Promise.all([
      db.region.findFirstOrThrow(),
      db.category.findFirstOrThrow(),
      db.bannedTerm.findFirstOrThrow(),
    ]);
    for (const id of [region.id, category.id, term.id]) expect(id).toMatch(UUID_V7);
  });
});

describe('constraints', () => {
  async function listingFixture() {
    const [seller, category, city] = await Promise.all([
      db.user.findFirstOrThrow({ where: { role: 'admin' } }),
      db.category.findUniqueOrThrow({ where: { slug: 'books' } }),
      db.city.findUniqueOrThrow({ where: { slug: 'mogadishu' } }),
    ]);
    return {
      sellerId: seller.id,
      categoryId: category.id,
      cityId: city.id,
      title: 'Somali grammar textbook',
      description: 'Used textbook in good condition, a few notes in pencil.',
      condition: 'good' as const,
    };
  }

  it('rejects a negative price', async () => {
    const base = await listingFixture();
    await expect(db.listing.create({ data: { ...base, priceMinor: -1n } })).rejects.toThrow(
      /listings_price_minor_nonneg_check/,
    );
  });

  it('rejects a malformed currency code', async () => {
    const base = await listingFixture();
    await expect(
      db.listing.create({ data: { ...base, priceMinor: 500n, currency: 'usd' } }),
    ).rejects.toThrow(/listings_currency_format_check/);
  });

  it('accepts a valid listing and defaults it to a USD draft', async () => {
    const base = await listingFixture();
    // Price 0 only for giveaways (§4.2).
    await expect(db.listing.create({ data: { ...base, priceMinor: 0n } })).rejects.toThrow(
      /listings_free_price_check/,
    );
    const listing = await db.listing.create({ data: { ...base, priceMinor: 0n, isFree: true } });
    expect(listing).toMatchObject({ status: 'draft', currency: 'USD', priceMinor: 0n });
    expect(listing.id).toMatch(UUID_V7);
    await db.listing.delete({ where: { id: listing.id } });
  });

  it('rejects a review rating outside 1–5', async () => {
    await expect(
      db.$executeRaw`
        INSERT INTO reviews (id, conversation_id, reviewer_id, reviewee_id, role, rating, updated_at)
        VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'buyer', 6, now())`,
    ).rejects.toThrow(/reviews_rating_range_check/);
  });

  it('enforces unique category slugs', async () => {
    await expect(db.category.create({ data: { slug: 'books' } })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('enforces one identity per normalised value', async () => {
    const admin = await db.user.findFirstOrThrow({ where: { role: 'admin' } });
    await expect(
      db.userIdentity.create({
        data: { userId: admin.id, type: 'phone', valueNormalized: ADMIN.phone },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});
