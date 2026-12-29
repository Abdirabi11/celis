import { Injectable, Logger } from '@nestjs/common';
import { Meilisearch, MeilisearchApiError } from 'meilisearch';

import { InjectConfig } from '../../../config/config.module.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { InjectMeili } from '../../../infra/search/search.module.js';
import { lacksFields, listingIndexSettings } from '../index-settings/index-settings.js';
import { DOCUMENT_SELECT, isSearchable, toListingDocument } from '../listing-document.js';
import { SearchCatalog } from '../search-catalog.js';

import { lockIndexWrites } from './index-lock.js';

import type { AppConfig } from '../../../config/env.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import type { ListingDocument } from '../listing-document.js';
import type { EnqueuedTaskPromise } from 'meilisearch';

const BATCH = 500;
const MINUTE = 60_000;
/** Transactions may commit a while after their rows got a creation time. */
const COMMIT_MARGIN_MS = 5 * MINUTE;
const STALE_BUILD_MS = 24 * 60 * MINUTE;

/** A listing the index does not accept. Trying again will not help. */
export interface Rejection {
  id: string;
  error: string;
}

export interface RebuildResult {
  indexed: number;
  rejected: Rejection[];
}

/** Meilisearch refused the data, as opposed to being down, busy or full. */
class IndexRejectedError extends Error {}

/** Keeps the "listings" index equal to what Postgres says is online. */
@Injectable()
export class ListingIndexer {
  private readonly logger = new Logger('ListingIndexer');
  private readonly index: string;
  private settingsApplied = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: SearchCatalog,
    @InjectMeili() private readonly meili: Meilisearch,
    @InjectConfig() private readonly config: AppConfig,
  ) {
    this.index = config.meili.listingsIndex;
  }

  /**
   * Makes sure the index exists with the current settings. A missing index (new
   * server, lost disk) is rebuilt completely: an empty one would hide every listing.
   * So is one whose documents lack a field that searches filter by.
   */
  async ensure(): Promise<void> {
    if (!(await this.exists(this.index))) {
      this.logger.warn({ index: this.index }, 'Search index is missing, rebuilding it');
      await this.rebuild();
      this.settingsApplied = true;
    } else if (!this.settingsApplied) {
      if (lacksFields(await this.meili.index(this.index).getSettings())) {
        this.logger.warn({ index: this.index }, 'Search index has old documents, rebuilding it');
        await this.rebuild();
        this.settingsApplied = true;
        return;
      }
      await this.finish(
        this.meili.index(this.index).updateSettings(listingIndexSettings()),
        MINUTE,
      );
      this.settingsApplied = true;
    }
  }

  /**
   * Brings these listings up to date: adds or replaces the ones that are online
   * and deletes the others. Reads the current state, so repeating it, or running
   * it for an old event, is always right.
   *
   * Returns the listings the index refused. Throws when Meilisearch or Postgres
   * is unavailable.
   */
  async sync(
    db: Prisma.TransactionClient,
    ids: readonly string[],
    index = this.index,
  ): Promise<Rejection[]> {
    if (ids.length === 0) return [];
    const now = new Date();
    const rows = await db.listing.findMany({
      where: { id: { in: [...ids] } },
      select: DOCUMENT_SELECT,
    });
    let catalog = await this.catalog.get();
    // A category newer than the cache.
    if (rows.some((row) => !catalog.categories.has(row.categoryId))) {
      catalog = await this.catalog.refresh();
    }
    const documents: ListingDocument[] = [];
    const rejections: Rejection[] = [];
    for (const row of rows) {
      if (!isSearchable(row, now)) continue;
      try {
        documents.push(toListingDocument(row, catalog, this.config.media.publicBaseUrl, now));
      } catch (error) {
        rejections.push({ id: row.id, error: String(error) });
      }
    }
    const online = new Set(documents.map((document) => document.id));
    const gone = ids.filter((id) => !online.has(id));
    if (gone.length > 0) await this.finish(this.meili.index(index).deleteDocuments(gone));
    return [...rejections, ...(await this.add(index, documents))];
  }

  /**
   * Builds a new index from Postgres and swaps it in; the old one answers
   * searches until then. Changes made meanwhile are copied before the swap,
   * while the outbox worker waits.
   */
  async rebuild(): Promise<RebuildResult> {
    const startedAt = new Date();
    await this.removeStaleBuilds(startedAt);
    const build = `${this.index}_build_${String(startedAt.getTime())}`;
    const rejected = new Map<string, Rejection>();
    const syncAll = async (db: Prisma.TransactionClient, ids: string[]) => {
      for (let i = 0; i < ids.length; i += BATCH) {
        const batch = ids.slice(i, i + BATCH);
        for (const id of batch) rejected.delete(id);
        for (const rejection of await this.sync(db, batch, build)) {
          rejected.set(rejection.id, rejection);
        }
      }
    };
    try {
      await this.finish(this.meili.createIndex(build, { primaryKey: 'id' }), MINUTE);
      await this.finish(this.meili.index(build).updateSettings(listingIndexSettings()), MINUTE);
      for (let after: string | undefined; ;) {
        const rows = await this.prisma.listing.findMany({
          where: { status: 'active', ...(after === undefined ? {} : { id: { gt: after } }) },
          orderBy: { id: 'asc' },
          take: BATCH,
          select: { id: true },
        });
        await syncAll(
          this.prisma,
          rows.map((row) => row.id),
        );
        after = rows.at(-1)?.id;
        if (rows.length < BATCH) break;
      }

      await this.prisma.$transaction(
        async (tx) => {
          await lockIndexWrites(tx);
          const changed = await tx.outbox.findMany({
            where: {
              aggregate: 'listing',
              createdAt: { gte: new Date(startedAt.getTime() - COMMIT_MARGIN_MS) },
            },
            distinct: ['aggregateId'],
            select: { aggregateId: true },
          });
          await syncAll(
            tx,
            changed.map((row) => row.aggregateId),
          );
          const exists = await this.exists(this.index);
          await this.finish(
            this.meili.swapIndexes([{ indexes: [build, this.index], rename: !exists }]),
            MINUTE,
          );
          // The new index has their current state, so nothing is left to repair.
          await tx.outbox.updateMany({
            where: {
              aggregate: 'listing',
              deadAt: { not: null },
              processedAt: null,
              aggregateId: { notIn: [...rejected.keys()] },
            },
            data: { processedAt: new Date() },
          });
        },
        { maxWait: 10_000, timeout: 10 * MINUTE },
      );
      const { numberOfDocuments } = await this.meili.index(this.index).getStats();
      return { indexed: numberOfDocuments, rejected: [...rejected.values()] };
    } finally {
      // After the swap this is the old index.
      await this.removeIfExists(build);
    }
  }

  /** Halves a refused batch until the refused documents are found. */
  private async add(index: string, documents: ListingDocument[]): Promise<Rejection[]> {
    if (documents.length === 0) return [];
    try {
      await this.finish(this.meili.index(index).addDocuments(documents, { primaryKey: 'id' }));
      return [];
    } catch (error) {
      if (!(error instanceof IndexRejectedError)) throw error;
      const [first] = documents;
      if (first && documents.length === 1) return [{ id: first.id, error: error.message }];
      const half = Math.ceil(documents.length / 2);
      return [
        ...(await this.add(index, documents.slice(0, half))),
        ...(await this.add(index, documents.slice(half))),
      ];
    }
  }

  /** Meilisearch answers before the work is done, so wait for the real result. */
  private async finish(task: EnqueuedTaskPromise, timeout = 15_000): Promise<void> {
    let result;
    try {
      result = await task.waitTask({ timeout, interval: 25 });
    } catch (error) {
      if (error instanceof MeilisearchApiError && error.response.status === 400) {
        throw new IndexRejectedError(error.message, { cause: error });
      }
      throw error;
    }
    if (result.status === 'succeeded') return;
    const message = `Meilisearch task ${result.status}: ${result.error?.message ?? 'no reason given'}`;
    // A missing index is repaired by ensure(); "internal" and "system" are the server's problems.
    if (result.error?.type === 'invalid_request' && result.error.code !== 'index_not_found') {
      throw new IndexRejectedError(message);
    }
    throw new Error(message);
  }

  private async exists(index: string): Promise<boolean> {
    try {
      await this.meili.getRawIndex(index);
      return true;
    } catch (error) {
      if (error instanceof MeilisearchApiError && error.cause?.code === 'index_not_found') {
        return false;
      }
      throw error;
    }
  }

  private async removeIfExists(index: string): Promise<void> {
    try {
      if (await this.exists(index)) await this.finish(this.meili.deleteIndex(index), MINUTE);
    } catch (error) {
      this.logger.warn({ err: error, index }, 'Could not delete a finished index build');
    }
  }

  /** Left behind by a rebuild that was killed. */
  private async removeStaleBuilds(now: Date): Promise<void> {
    const { results } = await this.meili.getRawIndexes({ limit: 1000 });
    for (const { uid } of results) {
      if (!uid.startsWith(`${this.index}_build_`)) continue;
      const createdAt = Number(uid.slice(`${this.index}_build_`.length));
      if (now.getTime() - createdAt > STALE_BUILD_MS) await this.removeIfExists(uid);
    }
  }
}
