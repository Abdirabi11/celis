import { Registry } from '@prometheus-io/client';
import { describe, expect, it, vi } from 'vitest';

import { SearchListingsQuerySchema } from '@celis/contracts';

import { SearchMetrics } from './search.metrics.js';
import { SearchService } from './search.service.js';
import { catalog } from './testing/fixtures.js';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { BlocksService } from '../blocks/index.js';
import type { MeiliListingSearch } from './query/meili-search.js';
import type { PostgresListingSearch } from './query/postgres-search.js';
import type { SearchPage } from './query/search-page.js';
import type { SearchCatalog } from './search-catalog.js';

const empty: SearchPage = { hits: [], nextCursor: null, total: null, facets: null };
const query = SearchListingsQuerySchema.parse({});

function setup(meili: () => Promise<SearchPage>, postgres: () => Promise<SearchPage>) {
  const main = { search: vi.fn(meili) };
  const fallback = { search: vi.fn(postgres) };
  const service = new SearchService(
    { get: () => Promise.resolve(catalog) } as unknown as SearchCatalog,
    main as unknown as MeiliListingSearch,
    fallback as unknown as PostgresListingSearch,
    new SearchMetrics(new Registry(), {} as unknown as PrismaService),
    { blockersOf: () => Promise.resolve([]) } as unknown as BlocksService,
  );
  return { service, main, fallback };
}
const works = () => Promise.resolve(empty);
const fails = () => Promise.reject(new Error('down'));

describe('SearchService', () => {
  it('does not touch Postgres while Meilisearch works', async () => {
    const { service, fallback } = setup(works, works);
    expect((await service.search(query)).degraded).toBe(false);
    expect(fallback.search).not.toHaveBeenCalled();
  });

  it('falls back, and leaves a broken Meilisearch alone for a while', async () => {
    const { service, main, fallback } = setup(fails, works);
    expect((await service.search(query)).degraded).toBe(true);
    expect((await service.search(query)).degraded).toBe(true);
    expect(main.search).toHaveBeenCalledTimes(1);
    expect(fallback.search).toHaveBeenCalledTimes(2);
  });

  it('answers 503 with Retry-After when both are down', async () => {
    const { service } = setup(fails, fails);
    await expect(service.search(query)).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      status: 503,
      headers: { 'Retry-After': '5' },
    });
  });
});
