import { Injectable, Logger } from '@nestjs/common';

import { ListingIndexer } from './listing-indexer.service.js';
import { OUTBOX_BATCH, OutboxDrainer } from './outbox-drainer.service.js';

import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

const POLL_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;
const CHECK_INDEX_EVERY_MS = 60_000;
const CLEAN_EVERY_MS = 60 * 60_000;

/**
 * Runs the outbox drainer once a second. A plain loop and not a BullMQ job: the
 * work list is in Postgres, so search keeps up even while Redis is down.
 * Several worker processes are fine; one at a time does the work.
 */
@Injectable()
export class OutboxWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('OutboxWorker');
  private readonly stop = new AbortController();
  private running: Promise<void> | undefined;
  private indexCheckedAt = 0;
  private cleanedAt = 0;
  private failures = 0;

  constructor(
    private readonly drainer: OutboxDrainer,
    private readonly indexer: ListingIndexer,
  ) {}

  onApplicationBootstrap(): void {
    this.running = this.loop();
  }

  async onModuleDestroy(): Promise<void> {
    this.stop.abort();
    await this.running;
  }

  private async loop(): Promise<void> {
    while (!this.stop.signal.aborted) {
      await this.sleep(await this.tick());
    }
  }

  /** One round. Returns the pause before the next. */
  private async tick(): Promise<number> {
    try {
      if (Date.now() - this.indexCheckedAt >= CHECK_INDEX_EVERY_MS) {
        await this.indexer.ensure();
        this.indexCheckedAt = Date.now();
      }
      const { taken } = await this.drainer.drain();
      if (Date.now() - this.cleanedAt >= CLEAN_EVERY_MS) {
        await this.drainer.deleteOld();
        this.cleanedAt = Date.now();
      }
      if (this.failures > 0) this.logger.log('Search indexing works again');
      this.failures = 0;
      return taken === OUTBOX_BATCH ? 0 : POLL_MS;
    } catch (error) {
      if (this.stop.signal.aborted) return 0;
      this.failures += 1;
      // The index may be gone: look before writing again.
      this.indexCheckedAt = 0;
      const delay = Math.min(POLL_MS * 2 ** this.failures, MAX_BACKOFF_MS);
      this.logger.error({ err: error, retryInMs: delay }, 'Search indexing failed');
      return delay;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.stop.signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.stop.signal.addEventListener('abort', done);
      if (this.stop.signal.aborted) done();
    });
  }
}
