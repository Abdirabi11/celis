import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';

import { InjectConfig } from '../../config/config.module.js';
import { QUEUES } from '../../infra/queue/queue.module.js';
import { MEDIA_JOBS } from '../media/index.js';

import { MediaCleanupService } from './media-cleanup.service.js';
import { MediaProcessingService } from './media-processing.service.js';

import type { AppConfig } from '../../config/env.js';
import type { MediaProcessJob, MediaPurgeJob } from '../media/index.js';
import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

const CLEANUP_EVERY_MS = 60 * 60 * 1000;

/** Consumes the `media` queue. */
@Processor(QUEUES.media)
export class MediaProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('MediaWorker');

  constructor(
    private readonly processing: MediaProcessingService,
    private readonly cleanup: MediaCleanupService,
    @InjectQueue(QUEUES.media) private readonly queue: Queue,
    @InjectConfig() private readonly config: AppConfig,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    this.worker.concurrency = this.config.media.workerConcurrency;
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        { err: error, job: job?.name, jobId: job?.id, attempt: job?.attemptsMade },
        'Media job failed',
      );
    });
    this.worker.on('error', (error) => {
      this.logger.warn({ err: error }, 'Media worker connection error');
    });
    // Stored in Redis under one ID: any number of workers still run it once an hour.
    await this.queue.upsertJobScheduler(
      MEDIA_JOBS.cleanup,
      { every: CLEANUP_EVERY_MS },
      { name: MEDIA_JOBS.cleanup, opts: { removeOnComplete: true, removeOnFail: true } },
    );
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case MEDIA_JOBS.process:
        return this.processing.process((job.data as MediaProcessJob).mediaId);
      case MEDIA_JOBS.purge: {
        const { failed } = await this.cleanup.purgeDeleted(job.data as MediaPurgeJob);
        if (failed > 0) throw new Error(`${String(failed)} media files could not be deleted`);
        return;
      }
      case MEDIA_JOBS.cleanup:
        return this.cleanup.run();
      default:
        throw new Error(`Unknown media job: ${job.name}`);
    }
  }
}
