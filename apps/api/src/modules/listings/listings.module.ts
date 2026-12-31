import { Module } from '@nestjs/common';

import { BlocksModule } from '../blocks/index.js';
import { CategoriesModule } from '../categories/index.js';
import { MediaModule } from '../media/index.js';
import { ModerationModule } from '../moderation/index.js';
import { TrustModule } from '../trust/index.js';

import { DuplicatesService } from './duplicates.service.js';
import { ListingEventsService } from './listing-events.service.js';
import { ListingModerationService } from './listing-moderation.service.js';
import { ListingQueriesService } from './listing-queries.service.js';
import { ListingViewsService } from './listing-views.service.js';
import { ListingsController, MyListingsController } from './listings.controller.js';
import { ListingsService } from './listings.service.js';
import { SellersController } from './sellers.controller.js';
import { SellersService } from './sellers.service.js';

/** Listings (blueprint §3.2, §4.2, §4.3, §4.4, §4.6). The hourly job is in expiry/. */
@Module({
  imports: [BlocksModule, CategoriesModule, MediaModule, ModerationModule, TrustModule],
  controllers: [ListingsController, MyListingsController, SellersController],
  providers: [
    ListingModerationService,
    ListingsService,
    ListingQueriesService,
    ListingEventsService,
    ListingViewsService,
    SellersService,
    DuplicatesService,
  ],
  exports: [
    DuplicatesService,
    ListingsService,
    ListingQueriesService,
    ListingEventsService,
    ListingModerationService,
  ],
})
export class ListingsModule {}
