import { describe, expect, it, vi } from 'vitest';

import { catalog, row } from '../testing/fixtures.js';

import { ListingIndexer } from './listing-indexer.service.js';
import { MAX_ATTEMPTS, OutboxDrainer, retryDelayMs } from './outbox-drainer.service.js';

import type { AppConfig } from '../../../config/env.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import type { PrismaService } from '../../../infra/prisma/prisma.service.js';
import type { DocumentRow, ListingDocument } from '../listing-document.js';
import type { SearchCatalog } from '../search-catalog.js';
import type { Rejection } from './listing-indexer.service.js';
import type { Meilisearch } from 'meilisearch';

interface TaskResult {
  status: string;
  error?: { type: string; code: string; message: string };
}

/** A Meilisearch that keeps documents in a map and refuses the titles in `bad`. */
function setup(rows: DocumentRow[], failure?: TaskResult) {
  const documents = new Map<string, ListingDocument>();
  const add = vi.fn((batch: ListingDocument[]): TaskResult => {
    if (failure) return failure;
    if (batch.some((document) => document.title === 'bad')) {
      return {
        status: 'failed',
        error: { type: 'invalid_request', code: 'invalid_document', message: 'refused' },
      };
    }
    for (const document of batch) documents.set(document.id, document);
    return { status: 'succeeded' };
  });
  const task = (run: () => TaskResult) => ({ waitTask: () => Promise.resolve(run()) });
  const meili = {
    index: () => ({
      addDocuments: (batch: ListingDocument[]) => task(() => add(batch)),
      deleteDocuments: (ids: string[]) =>
        task(() => {
          for (const id of ids) documents.delete(id);
          return { status: 'succeeded' };
        }),
    }),
  };
  const db = {
    listing: {
      findMany: ({ where }: { where: { id: { in: string[] } } }) =>
        Promise.resolve(rows.filter((r) => where.id.in.includes(r.id))),
    },
  };
  const get = () => Promise.resolve(catalog);
  const indexer = new ListingIndexer(
    db as unknown as PrismaService,
    { get, refresh: get } as unknown as SearchCatalog,
    meili as unknown as Meilisearch,
    { meili: { listingsIndex: 'x' }, media: { publicBaseUrl: 'https://cdn' } } as AppConfig,
  );
  const sync = (ids: string[]) => indexer.sync(db as unknown as Prisma.TransactionClient, ids);
  return { sync, documents, add };
}

const online = { ...row, expiresAt: null };

describe('ListingIndexer.sync', () => {
  it('adds listings that are online and deletes them when the status changes', async () => {
    const rows = ['a', 'b', 'c'].map((id): DocumentRow => ({ ...online, id }));
    const { sync, documents } = setup(rows);
    expect(await sync(['a', 'b', 'c'])).toEqual([]);
    expect([...documents.keys()]).toEqual(['a', 'b', 'c']);

    rows[0] = { ...online, id: 'a', status: 'sold' };
    rows[1] = { ...online, id: 'b', title: 'New title' };
    rows.pop(); // c is gone from the database altogether
    await sync(['a', 'b', 'c']);
    expect([...documents.values()].map((d) => [d.id, d.title])).toEqual([['b', 'New title']]);
  });

  it('gives the same result when it runs again', async () => {
    const { sync, documents } = setup([{ ...online, id: 'a' }]);
    await sync(['a']);
    const before = structuredClone([...documents.values()]);
    await sync(['a']);
    expect([...documents.values()]).toEqual(before);
  });

  it('finds the refused listings in a batch and indexes the rest', async () => {
    const rows = Array.from({ length: 50 }, (_, i): DocumentRow => ({
      ...online,
      id: String(i),
      title: i === 7 || i === 33 ? 'bad' : 'ok',
    }));
    const { sync, documents, add } = setup(rows);
    const rejections = await sync(rows.map((r) => r.id));
    expect(rejections.map((r) => r.id)).toEqual(['7', '33']);
    expect(documents.size).toBe(48);
    expect(add.mock.calls.length).toBeLessThan(25);
  });

  it('does not blame the listings when the server has a problem', async () => {
    const full = { type: 'system', code: 'no_space_left_on_device', message: 'disk full' };
    const { sync } = setup([online], { status: 'failed', error: full });
    await expect(sync([online.id])).rejects.toThrow('disk full');
    const missing = { type: 'invalid_request', code: 'index_not_found', message: 'gone' };
    await expect(
      setup([online], { status: 'failed', error: missing }).sync([online.id]),
    ).rejects.toThrow('gone');
  });
});

describe('OutboxDrainer', () => {
  function drainer(attempts: number, sync: () => Promise<Rejection[]>, locked = true) {
    const rows = [
      { id: 'o1', listingId: 'good', attempts: 0 },
      { id: 'o2', listingId: 'bad', attempts },
      { id: 'o3', listingId: 'good', attempts: 0 },
    ];
    const updateMany = vi.fn(() => Promise.resolve());
    const update = vi.fn(() => Promise.resolve());
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ locked }]).mockResolvedValueOnce(rows),
      outbox: { updateMany, update },
    };
    const prisma = { $transaction: (run: (t: typeof tx) => unknown) => run(tx) };
    const indexer = { sync: vi.fn(sync) };
    return {
      drain: () =>
        new OutboxDrainer(
          prisma as unknown as PrismaService,
          indexer as unknown as ListingIndexer,
        ).drain(),
      indexer,
      updateMany,
      update,
    };
  }
  const refuse = () => Promise.resolve([{ id: 'bad', error: 'refused' }]);

  it('marks what worked and schedules another try for the rest', async () => {
    const { drain, indexer, updateMany, update } = drainer(0, refuse);
    expect(await drain()).toEqual({ taken: 3, failed: 1 });
    expect(indexer.sync).toHaveBeenCalledWith(expect.anything(), ['good', 'bad']);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['o1', 'o3'] } } }),
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'o2' },
      data: { attempts: 1, lastError: 'refused', nextAttemptAt: expect.any(Date) as Date },
    });
  });

  it('gives up after the last attempt', async () => {
    const { drain, update } = drainer(MAX_ATTEMPTS - 1, refuse);
    await drain();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          attempts: MAX_ATTEMPTS,
          deadAt: expect.any(Date) as Date,
        }) as object,
      }),
    );
  });

  it('counts nothing during an outage, and does nothing while another worker is busy', async () => {
    const down = drainer(0, () => Promise.reject(new Error('down')));
    await expect(down.drain()).rejects.toThrow('down');
    expect(down.update).not.toHaveBeenCalled();
    const busy = drainer(0, refuse, false);
    expect(await busy.drain()).toEqual({ taken: 0, failed: 0 });
    expect(busy.indexer.sync).not.toHaveBeenCalled();
  });

  it('waits longer each time, at most an hour', () => {
    expect([1, 2, 3, 20].map(retryDelayMs)).toEqual([5_000, 10_000, 20_000, 3_600_000]);
  });
});
