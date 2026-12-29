import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';

import { QUEUES } from '../../../infra/queue/queue.module.js';
import { DELIVER_JOB } from '../core/notification.service.js';

import {
  NotificationDeliveryService,
  PermanentDeliveryError,
} from './notification-delivery.service.js';

import type { DeliverJob } from '../core/notification.service.js';
import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Job } from 'bullmq';

/** Consumes the `notifications` queue: one job per notification and channel. */
@Processor(QUEUES.notifications, { concurrency: 10 })
export class NotificationProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('NotificationDelivery');

  constructor(private readonly delivery: NotificationDeliveryService) {
    super();
  }

  onApplicationBootstrap(): void {
    this.worker.on('error', (error) => {
      this.logger.warn({ err: error }, 'Notification worker connection error');
    });
  }

  async process(job: Job<DeliverJob>): Promise<void> {
    if (job.name !== DELIVER_JOB) throw new Error(`Unknown notification job: ${job.name}`);
    const { notificationId, delivered = [] } = job.data;
    try {
      await this.delivery.deliver(notificationId, {
        delivered,
        save: (done) => job.updateData({ notificationId, delivered: done }),
      });
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error';
      const isLast = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (error instanceof PermanentDeliveryError || isLast) {
        await this.delivery.giveUp(notificationId, reason);
        return;
      }
      this.logger.warn({ notificationId, reason, tries: job.attemptsMade + 1 }, 'Will try again');
      throw error;
    }
  }
}
