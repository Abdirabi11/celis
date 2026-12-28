import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { Meilisearch } from 'meilisearch';

import type { DependencyCheck, DependencyName, ReadinessResponse } from '@celis/contracts';

import { InjectConfig } from '../config/config.module.js';
import { PrismaService } from '../infra/prisma/prisma.service.js';
import { InjectRedis } from '../infra/redis/redis.module.js';
import { InjectMeili } from '../infra/search/search.module.js';
import { InjectS3 } from '../infra/storage/storage.module.js';

import type { AppConfig } from '../config/env.js';

/** Each dependency must answer within this time to count as up. */
export const CHECK_TIMEOUT_MS = 2_000;

export type Probe = () => Promise<unknown>;

export async function runCheck(
  probe: Probe,
  options: { timeoutMs: number; exposeErrors: boolean },
): Promise<DependencyCheck> {
  const started = performance.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`timed out after ${String(options.timeoutMs)} ms`));
        }, options.timeoutMs);
      }),
    ]);
    return { status: 'up', latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    const check: DependencyCheck = {
      status: 'down',
      latencyMs: Math.round(performance.now() - started),
    };
    if (options.exposeErrors) {
      check.error = error instanceof Error ? error.message || error.name : String(error);
    }
    return check;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkAll(
  probes: Record<DependencyName, Probe>,
  options: { timeoutMs: number; exposeErrors: boolean },
): Promise<ReadinessResponse> {
  const [database, redis, search, storage] = await Promise.all([
    runCheck(probes.database, options),
    runCheck(probes.redis, options),
    runCheck(probes.search, options),
    runCheck(probes.storage, options),
  ]);
  const checks = { database, redis, search, storage };
  const ok = Object.values(checks).every((check) => check.status === 'up');
  return { status: ok ? 'ok' : 'error', checks };
}

@Injectable()
export class HealthService {
  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    @InjectRedis() private readonly redis: Redis,
    @InjectMeili() private readonly meili: Meilisearch,
    @InjectS3() private readonly s3: S3Client,
  ) {}

  /** Probes PostgreSQL, Redis, Meilisearch and both object-storage buckets in parallel. */
  readiness(): Promise<ReadinessResponse> {
    const { buckets } = this.config.s3;
    return checkAll(
      {
        database: () => this.prisma.$queryRaw`SELECT 1`,
        redis: () => this.redis.ping(),
        search: () => this.meili.health(),
        storage: () =>
          Promise.all(
            [buckets.originals, buckets.public].map((bucket) =>
              this.s3.send(new HeadBucketCommand({ Bucket: bucket })),
            ),
          ),
      },
      // Error text can name hosts and buckets: only shown outside production.
      { timeoutMs: CHECK_TIMEOUT_MS, exposeErrors: !this.config.isProduction },
    );
  }
}
