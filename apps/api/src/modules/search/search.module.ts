import { Module } from '@nestjs/common';

import { BlocksModule } from '../blocks/index.js';

import { MeiliListingSearch } from './query/meili-search.js';
import { PostgresListingSearch } from './query/postgres-search.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchController } from './search.controller.js';
import { SearchMetrics } from './search.metrics.js';
import { SearchService } from './search.service.js';
import { SitemapController } from './sitemap/sitemap.controller.js';
import { SitemapService } from './sitemap/sitemap.service.js';

/** Reading: GET /v1/listings (blueprint §3.2). Writing to the index is in indexer/, in the worker. */
@Module({
  imports: [BlocksModule],
  controllers: [SearchController, SitemapController],
  providers: [
    SearchCatalog,
    MeiliListingSearch,
    PostgresListingSearch,
    SearchMetrics,
    SearchService,
    SitemapService,
  ],
  exports: [SearchService],
})
export class SearchModule {}
