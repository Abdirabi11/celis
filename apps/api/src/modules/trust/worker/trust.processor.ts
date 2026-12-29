import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';

import { QUEUES } from '../../../infra/queue/queue.module.js';
import { TrustService } from '../trust.service.js';

import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

const ACCOUNT_AGE = 'trust.account-age';
const EVERY_MS = 24 * 60 * 60 * 1000;

/** Consumes the `fraud-scoring` queue: once a day, points for account age. */
@Processor(QUEUES.fraudScoring)
export class TrustProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('Trust');

  constructor(
    private readonly trust: TrustService,
    @InjectQueue(QUEUES.fraudScoring) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    this.worker.on('failed', (job, error) => {
      this.logger.error({ err: error, job: job?.name }, 'Trust job failed');
    });
    this.worker.on('error', (error) => {
      this.logger.warn({ err: error }, 'Trust worker connection error');
    });
    // Stored in Redis under one ID: any number of workers still run it once a day.
    await this.queue.upsertJobScheduler(
      ACCOUNT_AGE,
      { every: EVERY_MS },
      { name: ACCOUNT_AGE, opts: { removeOnComplete: true, removeOnFail: true } },
    );
  }

  async process(job: Job): Promise<number> {
    if (job.name !== ACCOUNT_AGE) throw new Error(`Unknown trust job: ${job.name}`);
    const users = await this.trust.recalculateByAge();
    this.logger.log({ users }, 'Trust scores checked for account age');
    return users;
  }
}
