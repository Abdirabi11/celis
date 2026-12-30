import { expect, it, vi } from 'vitest';

import { SearchCatalog } from './search-catalog.js';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { ReferenceCache } from '../../infra/reference-cache/reference-cache.js';

function setup(version?: () => Promise<string | undefined>) {
  const read = vi.fn(() => Promise.resolve([]));
  const prisma = {
    category: { findMany: read },
    city: { findMany: () => Promise.resolve([]) },
    district: { findMany: () => Promise.resolve([]) },
  } as unknown as PrismaService;
  const changes = version && ({ version } as unknown as ReferenceCache);
  return { catalog: new SearchCatalog(prisma, changes), read };
}

it('is read again after a change, and only then', async () => {
  let version: string | undefined = '1.0';
  const { catalog, read } = setup(() => Promise.resolve(version));
  await catalog.get();
  await catalog.get();
  expect(read).toHaveBeenCalledTimes(1);
  version = '2.0';
  await catalog.get();
  await catalog.get();
  expect(read).toHaveBeenCalledTimes(2);
  // Redis is down: what is there will do.
  version = undefined;
  await catalog.get();
  expect(read).toHaveBeenCalledTimes(2);
});

it('is at most a minute old without Redis', async () => {
  vi.useFakeTimers();
  try {
    const { catalog, read } = setup();
    await catalog.get();
    vi.advanceTimersByTime(59_000);
    await catalog.get();
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    await catalog.get();
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
