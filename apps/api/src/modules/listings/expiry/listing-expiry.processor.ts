import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';

import { QUEUES } from '../../../infra/queue/queue.module.js';

import { ListingExpiryService } from './listing-expiry.service.js';

import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

const SWEEP = 'listing.sweep';
const EVERY_MS = 60 * 60 * 1000;

/** Consumes the `listing-expiry` queue: one sweep per hour. */
@Processor(QUEUES.listingExpiry)
export class ListingExpiryProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('ListingExpiry');

  constructor(
    private readonly expiry: ListingExpiryService,
    @InjectQueue(QUEUES.listingExpiry) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    this.worker.on('failed', (job, error) => {
      this.logger.error({ err: error, job: job?.name }, 'Listing expiry failed');
    });
    this.worker.on('error', (error) => {
      this.logger.warn({ err: error }, 'Listing expiry worker connection error');
    });
    // Stored in Redis under one ID: any number of workers still run it once an hour.
    await this.queue.upsertJobScheduler(
      SWEEP,
      { every: EVERY_MS },
      { name: SWEEP, opts: { removeOnComplete: true, removeOnFail: true } },
    );
  }

  async process(job: Job): Promise<unknown> {
    if (job.name !== SWEEP) throw new Error(`Unknown listing job: ${job.name}`);
    return this.expiry.run();
  }
}
