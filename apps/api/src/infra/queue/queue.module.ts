import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { APP_CONFIG } from '../../config/config.module.js';

import type { AppConfig } from '../../config/env.js';

/**
 * BullMQ queues (blueprint §3.1 "Async"). Registered now so producers and
 * workers added in later prompts share one naming scheme. No processors yet.
 */
export const QUEUES = {
  /** Image variants, EXIF strip, NSFW check (Prompt 7). */
  media: 'media',
  /** Outbox → Meilisearch indexing (Prompt 9). */
  searchIndex: 'search-index',
  /** Push / SMS / email notifications. */
  notifications: 'notifications',
  /** Listing expiry and renewal reminders. */
  listingExpiry: 'listing-expiry',
  /** Fraud and trust scoring. */
  fraudScoring: 'fraud-scoring',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const QUEUE_PREFIX = 'celis';

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        prefix: QUEUE_PREFIX,
        connection: { url: config.redisUrl, connectionName: 'celis-bullmq' },
      }),
    }),
    BullModule.registerQueue(...Object.values(QUEUES).map((name) => ({ name }))),
  ],
  exports: [BullModule],
})
export class QueueModule {}
