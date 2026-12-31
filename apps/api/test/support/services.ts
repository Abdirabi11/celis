// Vitest global setup: starts Postgres, Redis, Meilisearch and MinIO in throwaway
// containers, so `pnpm test:e2e` needs nothing but Docker. The images are the ones
// of infra/docker-compose.yml. Testcontainers removes them, also after a crash.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { GenericContainer, Wait } from 'testcontainers';

import { checkCoverage } from './coverage.js';

import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  interface ProvidedContext {
    /** Environment of the API under test: see use-services.ts. */
    serviceEnv: Record<string, string>;
  }
}

const COMPOSE = join(import.meta.dirname, '..', '..', '..', '..', 'infra', 'docker-compose.yml');
const secret = () => randomBytes(24).toString('hex');

function imageOf(service: string): string {
  const image = new RegExp(`^  ${service}:\\n    image: (\\S+)$`, 'm').exec(
    readFileSync(COMPOSE, 'utf8'),
  )?.[1];
  if (image === undefined) throw new Error(`No image for ${service} in ${COMPOSE}`);
  return image;
}

/** Usually a few seconds, but a minute is not enough on a computer that is busy with other things. */
const STARTUP_MS = 180_000;

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [password, meiliKey, s3Key, s3Secret] = [secret(), secret(), secret(), secret()];
  const [postgres, redis, meili, minio] = await Promise.all([
    new GenericContainer(imageOf('postgres'))
      .withEnvironment({
        POSTGRES_DB: 'celis',
        POSTGRES_USER: 'celis',
        POSTGRES_PASSWORD: password,
      })
      .withTmpFs({ '/var/lib/postgresql/data': 'rw' })
      // Nothing here has to survive a power cut.
      .withCommand(['postgres', '-c', 'fsync=off', '-c', 'max_connections=200'])
      .withExposedPorts(5432)
      // The first start of the image restarts the server once.
      .withWaitStrategy(Wait.forLogMessage(/ready to accept connections/, 2))
      .withStartupTimeout(STARTUP_MS)
      .start(),
    new GenericContainer(imageOf('redis'))
      .withExposedPorts(6379)
      .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
      .withStartupTimeout(STARTUP_MS)
      .start(),
    new GenericContainer(imageOf('meilisearch'))
      .withEnvironment({
        MEILI_MASTER_KEY: meiliKey,
        MEILI_ENV: 'development',
        MEILI_NO_ANALYTICS: 'true',
      })
      .withExposedPorts(7700)
      .withWaitStrategy(Wait.forHttp('/health', 7700))
      .withStartupTimeout(STARTUP_MS)
      .start(),
    new GenericContainer(imageOf('minio'))
      .withEnvironment({ MINIO_ROOT_USER: s3Key, MINIO_ROOT_PASSWORD: s3Secret })
      .withCommand(['server', '/data'])
      .withExposedPorts(9000)
      .withWaitStrategy(Wait.forHttp('/minio/health/live', 9000))
      .withStartupTimeout(STARTUP_MS)
      .start(),
  ]);
  const containers = [postgres, redis, meili, minio];
  const address = (container: (typeof containers)[number], port: number) =>
    `${container.getHost()}:${String(container.getMappedPort(port))}`;

  const buckets = { originals: 'e2e-originals', public: 'e2e-public' };
  const endpoint = `http://${address(minio, 9000)}`;
  const s3 = new S3Client({
    endpoint,
    region: 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: s3Key, secretAccessKey: s3Secret },
  });
  for (const Bucket of Object.values(buckets)) await s3.send(new CreateBucketCommand({ Bucket }));
  s3.destroy();

  const coverageDir = mkdtempSync(join(tmpdir(), 'celis-e2e-'));
  const coverageFile = join(coverageDir, 'requests.log');
  project.provide('serviceEnv', {
    DATABASE_URL: `postgresql://celis:${password}@${address(postgres, 5432)}/celis?schema=public`,
    REDIS_URL: `redis://${address(redis, 6379)}`,
    MEILI_HOST: `http://${address(meili, 7700)}`,
    MEILI_MASTER_KEY: meiliKey,
    S3_ENDPOINT: endpoint,
    S3_ACCESS_KEY: s3Key,
    S3_SECRET_KEY: s3Secret,
    S3_BUCKET_ORIGINALS: buckets.originals,
    S3_BUCKET_PUBLIC: buckets.public,
    JWT_PRIVATE_KEY: generateKeyPairSync('ed25519')
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    JWT_KEY_ID: 'e2e',
    OTP_HMAC_SECRET: secret(),
    E2E_COVERAGE_FILE: coverageFile,
  });

  return async () => {
    await Promise.all(containers.map((container) => container.stop()));
    try {
      const { vitest } = project;
      const files = await project.globTestFiles();
      const everything =
        vitest.state.getFiles().length === files.testFiles.length &&
        vitest.config.testNamePattern === undefined;
      const passed = vitest.state.getCountOfFailedTests() === 0;
      if (everything && passed) checkCoverage(coverageFile);
    } finally {
      rmSync(coverageDir, { recursive: true, force: true });
    }
  };
}
