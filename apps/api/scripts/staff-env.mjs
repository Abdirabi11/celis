#!/usr/bin/env node
// An API for the e2e tests of the admin app and the website: Postgres, Redis, Meilisearch and MinIO in throwaway
// containers, one staff member per role, and no use of your .env or data. Needs only Docker.
//   node scripts/staff-env.mjs --port=3190 --messages=<file> [--listings=60] [--media=http://localhost:3199]
//     [--storage=3197]
// SMS and emails go to the file, the address of the database to <file>.db (for test data).
// Ctrl+C removes everything.
import { spawn, spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import pg from 'pg';
import { GenericContainer, Wait } from 'testcontainers';

import { addDemoListings } from './demo-listings.mjs';

const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '3190' },
    messages: { type: 'string' },
    // Demo listings that are online and in the search index.
    listings: { type: 'string', default: '0' },
    // Where photos come from. Nobody answers at the default address.
    media: { type: 'string', default: 'http://media.test' },
    // Port of the photo storage. With it, photos can be uploaded: there are buckets and a worker.
    storage: { type: 'string' },
  },
});
if (!values.messages) throw new Error('--messages=<file> is missing');
// Only numbers and addresses made for tests: see apps/admin/e2e/staff.ts.
const ADMIN = { phone: '+252610000001', email: 'admin@example.com' };
const OTHERS = [
  { phone: '+252610000002', role: 'moderator', name: 'Test Moderator' },
  { phone: '+252610000003', role: 'senior_moderator', name: 'Test Senior' },
  { phone: '+252610000004', role: 'user', name: 'Test User' },
  // For the moderation tests: accounts that have not set up a second factor either.
  { phone: '+252610000005', role: 'moderator', name: 'Queue Moderator' },
  { phone: '+252610000006', role: 'senior_moderator', name: 'Queue Senior' },
  // For the catalog and settings tests.
  { phone: '+252610000007', role: 'admin', name: 'Catalog Admin' },
];

const databaseFile = `${values.messages}.db`;

const root = join(import.meta.dirname, '..');
const compose = readFileSync(join(root, '..', '..', 'infra', 'docker-compose.yml'), 'utf8');
const image = (service) => {
  const name = new RegExp(`^  ${service}:\\n    image: (\\S+)$`, 'm').exec(compose)?.[1];
  if (!name) throw new Error(`No image for ${service} in docker-compose.yml`);
  return name;
};
const secret = () => randomBytes(24).toString('hex');
const [password, meiliKey, s3Key, s3Secret] = [secret(), secret(), secret(), secret()];

const containers = [];
let api;
let worker;
let stopping;
function stop(code) {
  stopping ??= (async () => {
    api?.kill('SIGTERM');
    worker?.kill('SIGTERM');
    rmSync(databaseFile, { force: true });
    await Promise.allSettled(containers.map((container) => container.stop()));
    process.exit(code);
  })();
  return stopping;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void stop(0));

const start = async (container) => {
  // Usually a few seconds, but a minute is not enough on a busy computer.
  const started = await container.withStartupTimeout(180_000).start();
  containers.push(started);
  return started;
};
const at = (container, port) => `${container.getHost()}:${String(container.getMappedPort(port))}`;

try {
  const [postgres, redis, meili, minio] = await Promise.all([
    start(
      new GenericContainer(image('postgres'))
        .withEnvironment({
          POSTGRES_DB: 'celis',
          POSTGRES_USER: 'celis',
          POSTGRES_PASSWORD: password,
        })
        .withTmpFs({ '/var/lib/postgresql/data': 'rw' })
        .withExposedPorts(5432)
        // The first start of the image restarts the server once.
        .withWaitStrategy(Wait.forLogMessage(/ready to accept connections/, 2)),
    ),
    start(
      new GenericContainer(image('redis'))
        .withExposedPorts(6379)
        .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/)),
    ),
    start(
      new GenericContainer(image('meilisearch'))
        .withEnvironment({ MEILI_MASTER_KEY: meiliKey, MEILI_NO_ANALYTICS: 'true' })
        .withExposedPorts(7700)
        .withWaitStrategy(Wait.forHttp('/health', 7700)),
    ),
    start(
      new GenericContainer(image('minio'))
        .withEnvironment({ MINIO_ROOT_USER: s3Key, MINIO_ROOT_PASSWORD: s3Secret })
        .withCommand(['server', '/data'])
        // Fixed: the website has to know before it starts where browsers may send photos to.
        .withExposedPorts(values.storage ? { container: 9000, host: Number(values.storage) } : 9000)
        .withWaitStrategy(Wait.forHttp('/minio/health/live', 9000)),
    ),
  ]);

  const databaseUrl = `postgresql://celis:${password}@${at(postgres, 5432)}/celis?schema=public`;
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'development',
    LOG_LEVEL: 'error',
    HOST: '127.0.0.1',
    PORT: values.port,
    // The servers of both apps pass on the address of the browser.
    TRUST_PROXY: '127.0.0.1,::1',
    DATABASE_URL: databaseUrl,
    REDIS_URL: `redis://${at(redis, 6379)}`,
    MEILI_HOST: `http://${at(meili, 7700)}`,
    MEILI_MASTER_KEY: meiliKey,
    S3_ENDPOINT: `http://${at(minio, 9000)}`,
    S3_ACCESS_KEY: s3Key,
    S3_SECRET_KEY: s3Secret,
    S3_BUCKET_ORIGINALS: 'e2e-originals',
    S3_BUCKET_PUBLIC: 'e2e-public',
    MEDIA_PUBLIC_BASE_URL: values.media,
    JWT_PRIVATE_KEY: generateKeyPairSync('ed25519')
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    JWT_KEY_ID: 'e2e',
    // The shortest allowed: both apps refresh early, so the tests run into it.
    ACCESS_TOKEN_TTL_SEC: '60',
    OTP_HMAC_SECRET: secret(),
    TOTP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    ADMIN_MAGIC_LINK_URL: 'http://localhost:3191/login/email',
    MAGIC_LINK_URL: 'http://localhost:3193/auth/email',
    SEED_ADMIN_PHONE: ADMIN.phone,
    SEED_ADMIN_EMAIL: ADMIN.email,
    PRISMA_HIDE_UPDATE_MESSAGE: '1',
  };
  if (values.storage) {
    const s3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: 'auto',
      forcePathStyle: true,
      credentials: { accessKeyId: s3Key, secretAccessKey: s3Secret },
    });
    for (const Bucket of [env.S3_BUCKET_ORIGINALS, env.S3_BUCKET_PUBLIC]) {
      await s3.send(new CreateBucketCommand({ Bucket }));
    }
    s3.destroy();
  }
  const run = (command, args) => {
    const { status } = spawnSync(command, args, {
      cwd: root,
      env,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    if (status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
  };
  // Not over an existing client: the API's own tests may be reading it.
  const hasClient = existsSync(join(root, 'src', 'generated', 'prisma'));
  for (const args of [
    ...(hasClient ? [] : [['exec', 'prisma', 'generate']]),
    // Turborepo has built it already. Two test suites may run at once: neither may write over it.
    ...(process.env.TURBO_HASH ? [] : [['exec', 'tsc', '-p', 'tsconfig.build.json']]),
    ['exec', 'prisma', 'migrate', 'deploy'],
    ['exec', 'prisma', 'db', 'seed'],
  ]) {
    run('pnpm', args);
  }

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  for (const { phone, role, name } of OTHERS) {
    await client.query(
      `WITH person AS (
         INSERT INTO users (id, display_name, role, status, updated_at)
         VALUES (gen_random_uuid(), $2, $3::"UserRole", 'active', now()) RETURNING id
       )
       INSERT INTO user_identities (id, user_id, type, value_normalized, verified_at, is_primary, updated_at)
       SELECT gen_random_uuid(), id, 'phone', $1, now(), true, now() FROM person`,
      [phone, name, role],
    );
  }
  const listings = Number(values.listings);
  if (listings > 0) await addDemoListings(client, listings);
  await client.end();
  // Meilisearch may need longer than its client waits, when the computer is busy with builds.
  for (let tries = 1; listings > 0; tries++) {
    try {
      run('node', ['dist/cli/search-reindex.js']);
      break;
    } catch (error) {
      if (tries === 3) throw error;
    }
  }
  writeFileSync(databaseFile, databaseUrl, { mode: 0o600 });

  // The console providers print messages to stderr. Not --env-file: nothing of yours is read.
  api = spawn('node', ['dist/main.js'], {
    cwd: root,
    env,
    stdio: ['ignore', 'inherit', openSync(values.messages, 'w')],
  });
  api.once('exit', (code) => void stop(code ?? 1));
  if (values.storage) {
    worker = spawn('node', ['dist/worker.js'], {
      cwd: root,
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    worker.once('exit', (code) => void stop(code ?? 1));
  }
} catch (error) {
  console.error(error);
  await stop(1);
}
