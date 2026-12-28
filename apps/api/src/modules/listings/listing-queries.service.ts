import { Injectable } from '@nestjs/common';

import { ERROR_CODES, LISTING_RULES } from '@celis/contracts';
import type {
  Listing as ListingResponse,
  ListingPage,
  ListingStatus,
  MyListingsQuery,
} from '@celis/contracts';

import { hasRole } from '../../common/auth/auth.decorators.js';
import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { MediaService } from '../media/index.js';

import { archiveDate, currentStatus, isPubliclyVisible, nextBumpAt } from './rules/lifecycle.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { Prisma } from '../../generated/prisma/client.js';

const PLACE = { select: { id: true, slug: true } } as const;

const INCLUDE = {
  category: PLACE,
  city: PLACE,
  district: PLACE,
  media: {
    orderBy: { position: 'asc' },
    select: { media: { select: { id: true, blurhash: true, variants: true } } },
  },
  seller: {
    select: {
      id: true,
      displayName: true,
      status: true,
      createdAt: true,
      avatarMedia: { select: { variants: true } },
    },
  },
} as const satisfies Prisma.ListingInclude;

type ListingRow = Prisma.ListingGetPayload<{ include: typeof INCLUDE }>;

export function listingNotFound(): AppError {
  return new AppError(ERROR_CODES.NOT_FOUND, 'Listing not found');
}

@Injectable()
export class ListingQueriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  /** What a visitor, the seller or staff may see of a listing. */
  async get(id: string, viewer: AuthenticatedUser | undefined): Promise<ListingResponse> {
    const row = await this.prisma.listing.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw listingNotFound();
    const now = new Date();
    const isStaff = viewer !== undefined && hasRole(viewer, ['moderator']);
    const isOwner = viewer?.id === row.sellerId;
    const visible =
      isStaff ||
      (isOwner && !isArchivedForOwner(row, now)) ||
      (isPubliclyVisible(row, now) &&
        (row.seller.status === 'active' || row.seller.status === 'limited'));
    if (!visible) throw listingNotFound();
    return this.toResponse(row, isStaff || isOwner, now);
  }

  /** Newest first. */
  async listMine(userId: string, query: MyListingsQuery): Promise<ListingPage> {
    const now = new Date();
    const rows = await this.prisma.listing.findMany({
      where: {
        sellerId: userId,
        ...(query.cursor === undefined ? {} : { id: { lt: query.cursor } }),
        AND: [statusFilter(query.status, now)],
      },
      include: INCLUDE,
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    return {
      listings: page.map((row) => this.toResponse(row, true, now)),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  private toResponse(row: ListingRow, withOwnerFields: boolean, now: Date): ListingResponse {
    const { seller } = row;
    return {
      id: row.id,
      status: currentStatus(row, now),
      title: row.title,
      description: row.description,
      priceMinor: Number(row.priceMinor),
      currency: row.currency,
      isFree: row.isFree,
      isNegotiable: row.isNegotiable,
      condition: row.condition,
      category: row.category,
      city: row.city,
      district: row.district,
      landmarkText: row.landmarkText,
      attributes: row.attributes as ListingResponse['attributes'],
      contactPrefs: row.contactPrefs as ListingResponse['contactPrefs'],
      photos: row.media.flatMap(({ media }) => {
        const variants = this.media.variantsOf(media);
        return variants ? [{ mediaId: media.id, blurhash: media.blurhash, variants }] : [];
      }),
      seller: {
        id: seller.id,
        displayName: seller.displayName,
        avatarUrl:
          (seller.avatarMedia && this.media.variantsOf(seller.avatarMedia)?.card.url) ?? null,
        memberSince: seller.createdAt.toISOString(),
      },
      viewCount: row.viewCount,
      favoriteCount: row.favoriteCount,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      bumpedAt: row.bumpedAt?.toISOString() ?? null,
      soldAt: row.soldAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      owner: withOwnerFields
        ? {
            rejectionReason: row.status === 'rejected' ? row.statusReason : null,
            contactInfoRemoved: row.contactInfoRemoved,
            expiresAt: row.expiresAt?.toISOString() ?? null,
            renewalsLeft: LISTING_RULES.maxRenewals - row.renewalCount,
            nextBumpAt: nextBumpAt(row.bumpedAt, now)?.toISOString() ?? null,
          }
        : null,
    };
  }
}

/** Expired listings leave the seller's list after 60 days (blueprint §4.2). */
function isArchivedForOwner(row: ListingRow, now: Date): boolean {
  const until = currentStatus(row, now) === 'expired' ? archiveDate(row, now) : null;
  return until !== null && until <= now;
}

/** Same rules as currentStatus and isArchivedForOwner, as a database filter. */
function statusFilter(status: ListingStatus | undefined, now: Date): Prisma.ListingWhereInput {
  const archivedBefore = new Date(now.getTime() - LISTING_RULES.expiredKeptDays * 86_400_000);
  const active: Prisma.ListingWhereInput = {
    status: 'active',
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
  const expired: Prisma.ListingWhereInput = {
    status: { in: ['active', 'expired'] },
    expiresAt: { lte: now, gt: archivedBefore },
  };
  switch (status) {
    case undefined:
      return {
        OR: [active, expired, { status: { in: ['draft', 'pending_review', 'rejected', 'sold'] } }],
      };
    case 'active':
      return active;
    case 'expired':
      return expired;
    default:
      return { status };
  }
}
