import { isDeepStrictEqual } from 'node:util';

import { Injectable } from '@nestjs/common';

import { ERROR_CODES, MAX_SAVED_SEARCHES } from '@celis/contracts';
import type {
  CreateSavedSearchBody,
  SavedSearch,
  SavedSearchList,
  SavedSearchQuery,
} from '@celis/contracts';

import { AppError } from '../../../common/errors/app-error.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { SearchService } from '../../search/index.js';

import type { SavedSearch as Row } from '../../../generated/prisma/client.js';

@Injectable()
export class SavedSearchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly search: SearchService,
  ) {}

  /** Saving the same search again only updates `notify`. */
  async create(userId: string, { query, notify }: CreateSavedSearchBody): Promise<SavedSearch> {
    // The same checks as running it: category, places and attributes must exist.
    await this.search.assertValid(query);
    return this.prisma.$transaction(async (tx) => {
      // One at a time per user, for the limit and for double taps.
      await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
      const existing = await tx.savedSearch.findMany({ where: { userId, deletedAt: null } });
      const same = existing.find((row) => isDeepStrictEqual(row.query, query));
      if (same) {
        return toResponse(
          await tx.savedSearch.update({ where: { id: same.id }, data: { notify } }),
        );
      }
      if (existing.length >= MAX_SAVED_SEARCHES) {
        throw new AppError(
          ERROR_CODES.SAVED_SEARCH_LIMIT_REACHED,
          `You can save ${String(MAX_SAVED_SEARCHES)} searches`,
          { details: { limit: MAX_SAVED_SEARCHES } },
        );
      }
      return toResponse(await tx.savedSearch.create({ data: { userId, query, notify } }));
    });
  }

  /** Newest first. */
  async list(userId: string): Promise<SavedSearchList> {
    const rows = await this.prisma.savedSearch.findMany({
      where: { userId, deletedAt: null },
      orderBy: { id: 'desc' },
    });
    return { savedSearches: rows.map(toResponse) };
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.savedSearch.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError(ERROR_CODES.NOT_FOUND, 'Saved search not found');
  }
}

function toResponse({ id, query, notify, createdAt }: Row): SavedSearch {
  // Checked when it was saved.
  return { id, query: query as SavedSearchQuery, notify, createdAt: createdAt.toISOString() };
}
