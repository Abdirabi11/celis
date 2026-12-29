import { Module } from '@nestjs/common';

import { QueueModule } from '../../../infra/queue/queue.module.js';
import { TrustModule } from '../../trust/index.js';
import { ListingEventsService } from '../listing-events.service.js';

import { ListingExpiryProcessor } from './listing-expiry.processor.js';
import { ListingExpiryService } from './listing-expiry.service.js';

/** Runs in the worker process only (src/worker.module.ts), not in the API. */
@Module({
  imports: [QueueModule, TrustModule],
  providers: [ListingEventsService, ListingExpiryService, ListingExpiryProcessor],
})
export class ListingExpiryModule {}
