import { Module } from '@nestjs/common';

import { CategoriesModule } from '../categories/index.js';
import { MediaModule } from '../media/index.js';
import { ModerationModule } from '../moderation/index.js';

import { DuplicatesService } from './duplicates.service.js';
import { ListingEventsService } from './listing-events.service.js';
import { ListingQueriesService } from './listing-queries.service.js';
import { ListingsController, MyListingsController } from './listings.controller.js';
import { ListingsService } from './listings.service.js';

/** Listings (blueprint §3.2, §4.2, §4.3, §4.4, §4.6). The hourly job is in expiry/. */
@Module({
  imports: [CategoriesModule, MediaModule, ModerationModule],
  controllers: [ListingsController, MyListingsController],
  providers: [ListingsService, ListingQueriesService, ListingEventsService, DuplicatesService],
  exports: [ListingsService],
})
export class ListingsModule {}
