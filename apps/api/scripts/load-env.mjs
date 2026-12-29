#!/usr/bin/env node
// A place for the load tests in tools/load: starts the API with 20,000 listings.
// Uses the local services (pnpm infra:up) but never your data: a new database, a new
// search index and Redis database 3, which must be empty. Ctrl+C removes them all.
//   pnpm --filter @celis/api load:env [--listings=20000] [--port=3100] [--explain]
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { Redis } from 'ioredis';
import { Meilisearch } from 'meilisearch';
import pg from 'pg';

const { values } = parseArgs({
  options: {
    listings: { type: 'string', default: '20000' },
    port: { type: 'string', default: '3100' },
    // Writes the plan of every query to the Postgres log.
    explain: { type: 'boolean', default: false },
  },
});
const listings = Number(values.listings);
if (!Number.isInteger(listings) || listings < 1) throw new Error('--listings must be a number');

if (existsSync('.env')) process.loadEnvFile('.env');
const { DATABASE_URL, REDIS_URL, MEILI_HOST, MEILI_MASTER_KEY } = process.env;
for (const url of [DATABASE_URL, REDIS_URL, MEILI_HOST]) {
  if (!['localhost', '127.0.0.1'].includes(new URL(url ?? '').hostname)) {
    throw new Error('Load tests run against local services only');
  }
}

const name = `celis_load_${randomBytes(4).toString('hex')}`;
const at = (url, path) => Object.assign(new URL(url), { pathname: `/${path}` }).toString();
const env = {
  ...process.env,
  NODE_ENV: 'development',
  LOG_LEVEL: 'error',
  HOST: '127.0.0.1',
  PORT: values.port,
  // The scripts play many visitors, each with an address of their own.
  TRUST_PROXY: '127.0.0.1',
  DATABASE_URL: at(DATABASE_URL, name),
  REDIS_URL: at(REDIS_URL, '3'),
  MEILI_LISTINGS_INDEX: name,
  SMS_CONSOLE_ENABLED: 'true',
  PRISMA_HIDE_UPDATE_MESSAGE: '1',
};

const run = (command, args) => {
  const { status } = spawnSync(command, args, { env, stdio: ['ignore', 'ignore', 'inherit'] });
  if (status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
};
async function query(url, sql, parameters) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await client.query(sql, parameters);
  } finally {
    await client.end();
  }
}

/** Sellers with 1 to 20 listings each, 3 photos per listing, spread over 30 days. */
const FILL = [
  `INSERT INTO users (id, display_name, trust_score, updated_at)
   SELECT gen_random_uuid(), 'Seller ' || n, 60, now() FROM generate_series(1, $1::int / 10 + 1) n`,
  `INSERT INTO user_identities (id, user_id, type, value_normalized, verified_at, updated_at)
   SELECT gen_random_uuid(), id, 'phone',
          '+25277' || lpad((row_number() OVER ())::text, 7, '0'), now(), now()
   FROM users WHERE $1::int > 0`,
  `WITH place AS (
     SELECT c.id AS city, d.id AS district, row_number() OVER () - 1 AS n
     FROM cities c JOIN districts d ON d.city_id = c.id WHERE c.slug = 'mogadishu'
   ), leaf AS (
     SELECT id, row_number() OVER () - 1 AS n FROM categories c
     WHERE NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = c.id)
   ), seller AS (SELECT id, row_number() OVER () - 1 AS n FROM users)
   INSERT INTO listings (id, seller_id, category_id, city_id, district_id, title, description,
     price_minor, condition, status, published_at, bumped_at, expires_at, updated_at)
   SELECT gen_random_uuid(), seller.id, leaf.id, place.city, place.district,
     (ARRAY['Miis alwaax ah','Kursi raaxo leh','Samsung Galaxy A14','iPhone 12 128 GB','Toyota Vitz',
            'Laptop Dell','Sariir laba qof','Qaboojiye cusub','طاولة خشبية','Baabuur la iibinayo']
     )[1 + i % 10] || ' ' || i,
     'Xaalad fiican, wax yar baa la isticmaalay. Solid and clean, used for one year.',
     500 + (i * 7919) % 200000,
     (enum_range(NULL::"ListingCondition"))[1 + i % cardinality(enum_range(NULL::"ListingCondition"))],
     'active', t.at, t.at, t.at + interval '45 days', now()
   FROM generate_series(1, $1::int) i
   CROSS JOIN LATERAL (SELECT now() - (i * 7919 % 43200) * interval '1 minute' AS at) t
   JOIN seller ON seller.n = i % (SELECT count(*) FROM seller)
   JOIN leaf ON leaf.n = i % (SELECT count(*) FROM leaf)
   JOIN place ON place.n = i % (SELECT count(*) FROM place)`,
  `WITH photo AS (
     INSERT INTO media (id, owner_id, kind, status, storage_key_original, blurhash, variants, updated_at)
     SELECT gen_random_uuid(), l.seller_id, 'listing', 'ready', 'load/' || l.id || '/' || p,
       'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
       (SELECT jsonb_object_agg(v, jsonb_build_object(
          'key', 'load/' || l.id || '/' || p || '/' || v, 'w', 640, 'h', 480, 'bytes', 40000))
        FROM unnest(ARRAY['thumb', 'card', 'full', 'fullAvif']) v), now()
     FROM listings l, generate_series(0, 2) p WHERE $1::int > 0
     RETURNING id, storage_key_original
   )
   INSERT INTO listing_media (listing_id, media_id, position, updated_at)
   SELECT split_part(storage_key_original, '/', 2)::uuid, id,
          split_part(storage_key_original, '/', 3)::int, now() FROM photo`,
];

const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
const meili = new Meilisearch({ host: MEILI_HOST, apiKey: MEILI_MASTER_KEY });
let ownsRedis = false;
let hasDatabase = false;
let api;
const stop = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop.abort());

try {
  if ((await redis.dbsize()) > 0) throw new Error('Redis database 3 is in use');
  ownsRedis = true;
  await query(DATABASE_URL, `CREATE DATABASE "${name}"`);
  hasDatabase = true;
  run('pnpm', ['exec', 'tsc', '-p', 'tsconfig.build.json']);
  run('pnpm', ['exec', 'prisma', 'migrate', 'deploy']);
  run('pnpm', ['exec', 'prisma', 'db', 'seed']);
  for (const sql of FILL) await query(env.DATABASE_URL, sql, [listings]);
  await query(env.DATABASE_URL, 'VACUUM ANALYZE');
  if (values.explain) {
    for (const [key, value] of [
      ['session_preload_libraries', "'auto_explain'"],
      ['auto_explain.log_min_duration', '0'],
      ['auto_explain.log_analyze', 'on'],
      ['auto_explain.log_buffers', 'on'],
    ]) {
      await query(DATABASE_URL, `ALTER DATABASE "${name}" SET ${key} = ${value}`);
    }
  }
  run('node', ['dist/cli/search-reindex.js']);
  if (!stop.signal.aborted) {
    // A group of its own: Ctrl+C reaches this script only, which then stops the API.
    api = spawn('node', ['dist/main.js'], {
      env,
      // Errors of the API are part of the result.
      stdio: 'inherit',
      detached: true,
    });
    const url = `http://localhost:${values.port}`;
    while (!stop.signal.aborted) {
      if (api.exitCode !== null) throw new Error('The API did not start');
      if (
        await fetch(`${url}/health/ready`).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await sleep(300);
    }
    console.warn(`Ready: ${url} with ${String(listings)} listings (${name}). Ctrl+C to clean up.`);
    while (!stop.signal.aborted && api.exitCode === null) await sleep(500);
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (api && api.exitCode === null) {
    const ended = new Promise((resolve) => api.once('exit', resolve));
    api.kill('SIGTERM');
    await ended;
  }
  if (hasDatabase) await query(DATABASE_URL, `DROP DATABASE "${name}" WITH (FORCE)`);
  const { results } = await meili.getIndexes({ limit: 1000 });
  for (const { uid } of results) {
    if (uid.startsWith(name)) await meili.deleteIndex(uid).waitTask();
  }
  if (ownsRedis) await redis.flushdb();
  await redis.quit();
  console.warn('Cleaned up.');
}
