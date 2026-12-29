import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Module } from '@nestjs/common';

import { AuditModule } from '../../../common/audit/audit.service.js';
import { QUEUES, QueueModule } from '../../../infra/queue/queue.module.js';
import { ListingEventsService } from '../../listings/index.js';
import { TrustModule } from '../../trust/index.js';

import { UserStatusService } from './user-status.service.js';

import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

const LIFT_EXPIRED = 'sanctions.lift-expired';
const EVERY_MS = 5 * 60 * 1000;

/** Consumes the `sanctions` queue: ends limits and suspensions. */
@Processor(QUEUES.sanctions)
export class SanctionsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('Sanctions');

  constructor(
    private readonly statuses: UserStatusService,
    @InjectQueue(QUEUES.sanctions) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    this.worker.on('failed', (job, error) => {
      this.logger.error({ err: error, job: job?.name }, 'Sanctions job failed');
    });
    this.worker.on('error', (error) => {
      this.logger.warn({ err: error }, 'Sanctions worker connection error');
    });
    await this.queue.upsertJobScheduler(
      LIFT_EXPIRED,
      { every: EVERY_MS },
      { name: LIFT_EXPIRED, opts: { removeOnComplete: true, removeOnFail: true } },
    );
  }

  async process(job: Job): Promise<number> {
    if (job.name !== LIFT_EXPIRED) throw new Error(`Unknown sanctions job: ${job.name}`);
    const lifted = await this.statuses.liftExpired();
    if (lifted > 0) this.logger.log({ lifted }, 'Limits and suspensions ended');
    return lifted;
  }
}

/** Runs in the worker process only (src/worker.module.ts), not in the API. */
@Module({
  imports: [AuditModule, QueueModule, TrustModule],
  providers: [ListingEventsService, UserStatusService, SanctionsProcessor],
})
export class SanctionsWorkerModule {}
