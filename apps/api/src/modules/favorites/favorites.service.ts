import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { FavoritesPage, FavoritesQuery } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CARD_SELECT, ListingQueriesService } from '../listings/index.js';

import { decodeFavoritesCursor, encodeFavoritesCursor } from './favorites-cursor.js';

/** Listings a user keeps (blueprint §3.2). */
@Injectable()
export class FavoritesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingQueriesService,
  ) {}

  /** Safe to repeat. */
  async add(userId: string, listingId: string): Promise<void> {
    const { status } = await this.listings.findForBuyer(listingId, userId);
    if (status !== 'active') {
      throw new AppError(ERROR_CODES.LISTING_STATE_INVALID, 'This listing is no longer available', {
        details: { status },
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.favorite.createMany({
        data: { userId, listingId },
        skipDuplicates: true,
      });
      // Not through Prisma: that would also change updated_at, the time of the seller's last edit.
      if (count > 0) {
        await tx.$executeRaw`
          UPDATE listings SET favorite_count = favorite_count + 1 WHERE id = ${listingId}::uuid`;
      }
    });
  }

  /** Safe to repeat, and possible for listings that are gone. */
  async remove(userId: string, listingId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.favorite.deleteMany({ where: { userId, listingId } });
      if (count > 0) {
        await tx.$executeRaw`
          UPDATE listings SET favorite_count = GREATEST(favorite_count - 1, 0)
          WHERE id = ${listingId}::uuid`;
      }
    });
  }

  /** Last added first. Leaves out listings that nobody may open any more. */
  async list(userId: string, query: FavoritesQuery): Promise<FavoritesPage> {
    const after = query.cursor === undefined ? null : decodeFavoritesCursor(query.cursor);
    if (after === undefined) {
      throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
        details: [{ path: 'cursor', message: 'is not a cursor of this list', code: 'custom' }],
      });
    }
    const rows = await this.prisma.favorite.findMany({
      where: {
        userId,
        listing: this.listings.visibleTo(userId, new Date()),
        ...(after === null
          ? {}
          : {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, listingId: { lt: after.listingId } },
              ],
            }),
      },
      orderBy: [{ createdAt: 'desc' }, { listingId: 'desc' }],
      take: query.limit + 1,
      select: {
        createdAt: true,
        listingId: true,
        listing: { select: { ...CARD_SELECT, status: true } },
      },
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      listings: page.map(({ listing, createdAt }) => ({
        ...this.listings.toCard(listing, query.locale),
        status: listing.status === 'sold' ? 'sold' : 'active',
        favoritedAt: createdAt.toISOString(),
      })),
      nextCursor: rows.length > query.limit && last ? encodeFavoritesCursor(last) : null,
    };
  }
}
