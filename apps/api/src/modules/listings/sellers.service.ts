import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { PublicProfile } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { MediaService } from '../media/index.js';
import { badgesFor } from '../trust/index.js';

import type { Prisma } from '../../generated/prisma/client.js';

/** Listings that anybody may open and buy. */
export const onlineNow = (now: Date) =>
  ({
    status: 'active',
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  }) as const satisfies Prisma.ListingWhereInput;

/** What everybody may see of a seller (blueprint §4.5). */
@Injectable()
export class SellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /** Whoever may see a listing may see its seller: the caller checks the status of the account. */
  async profile(id: string): Promise<PublicProfile> {
    const [user, activeListings] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id },
        select: {
          displayName: true,
          role: true,
          createdAt: true,
          avatarMedia: { select: { variants: true } },
          identities: {
            where: { type: 'phone', verifiedAt: { not: null } },
            select: { id: true },
            take: 1,
          },
          verifications: { where: { status: 'approved' }, select: { type: true } },
        },
      }),
      this.prisma.listing.count({ where: { sellerId: id, ...onlineNow(new Date()) } }),
    ]);
    if (!user) throw userNotFound();
    return {
      id,
      displayName: user.displayName,
      avatarUrl: (user.avatarMedia && this.media.variantsOf(user.avatarMedia)?.card.url) ?? null,
      memberSince: user.createdAt.toISOString(),
      badges: badgesFor({
        role: user.role,
        hasVerifiedPhone: user.identities.length > 0,
        approved: user.verifications.map(({ type }) => type),
      }),
      activeListings,
    };
  }
}

export const userNotFound = () => new AppError(ERROR_CODES.NOT_FOUND, 'User not found');
