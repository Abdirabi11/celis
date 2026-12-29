import { Module } from '@nestjs/common';

import { SearchCatalog } from '../search-catalog.js';

import { ListingIndexer } from './listing-indexer.service.js';
import { OutboxDrainer } from './outbox-drainer.service.js';
import { OutboxWorker } from './outbox.worker.js';

/** Writing to the index, without the loop: for the reindex command. */
@Module({
  providers: [SearchCatalog, ListingIndexer, OutboxDrainer],
  exports: [ListingIndexer, OutboxDrainer],
})
export class SearchIndexerModule {}

/** Runs in the worker process only (src/worker.module.ts), not in the API. */
@Module({ imports: [SearchIndexerModule], providers: [OutboxWorker] })
export class SearchWorkerModule {}
