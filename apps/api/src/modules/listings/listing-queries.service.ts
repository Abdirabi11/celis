import { Injectable } from '@nestjs/common';

import { ERROR_CODES, LISTING_RULES, MODERATION_REASON_CODES } from '@celis/contracts';
import type {
  ApiLocale,
  ContactPrefs,
  Listing as ListingResponse,
  ListingCard,
  ListingDetail,
  ListingGone,
  ListingPage,
  ListingStatus,
  MyListingsQuery,
  PublicProfile,
  SellerListings,
  SellerListingsQuery,
} from '@celis/contracts';

import { isVerifiedStaff } from '../../common/auth/staff.js';
import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { BlocksService } from '../blocks/index.js';
import { MediaService } from '../media/index.js';

import { archiveDate, currentStatus, isPubliclyVisible, nextBumpAt } from './rules/lifecycle.js';
import { onlineNow, SellersService, userNotFound } from './sellers.service.js';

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

const PLACE_NAMES = { select: { nameSo: true, nameEn: true, nameAr: true } } as const;
const NAME = { so: 'nameSo', en: 'nameEn', ar: 'nameAr' } as const;

/** What toCard needs. */
export const CARD_SELECT = {
  id: true,
  title: true,
  priceMinor: true,
  currency: true,
  publishedAt: true,
  createdAt: true,
  city: PLACE_NAMES,
  district: PLACE_NAMES,
  media: {
    orderBy: { position: 'asc' },
    take: 1,
    select: { media: { select: { blurhash: true, variants: true } } },
  },
} as const satisfies Prisma.ListingSelect;

type CardRow = Prisma.ListingGetPayload<{ select: typeof CARD_SELECT }>;

/** The parts of a listing that other modules act on. */
export interface ListingForBuyer {
  id: string;
  sellerId: string;
  title: string;
  status: ListingStatus;
  contactPrefs: ContactPrefs;
}

export function listingNotFound(details?: ListingGone): AppError {
  return new AppError(ERROR_CODES.NOT_FOUND, 'Listing not found', { details });
}

@Injectable()
export class ListingQueriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly blocks: BlocksService,
    private readonly sellers: SellersService,
  ) {}

  /** `get` with everything that the page of a listing shows. */
  async detail(id: string, viewer: AuthenticatedUser | undefined): Promise<ListingDetail> {
    const listing = await this.get(id, viewer);
    const [seller, favorite, hasBlockedSeller] = await Promise.all([
      this.sellers.profile(listing.seller.id),
      viewer &&
        this.prisma.favorite.findUnique({
          where: { userId_listingId: { userId: viewer.id, listingId: id } },
          select: { listingId: true },
        }),
      viewer && this.blocks.hasBlocked(viewer.id, listing.seller.id),
    ]);
    return {
      ...listing,
      seller,
      viewer: viewer
        ? { isFavorite: Boolean(favorite), hasBlockedSeller: hasBlockedSeller === true }
        : null,
    };
  }

  /** What a visitor, the seller or staff may see of a listing. */
  async get(id: string, viewer: AuthenticatedUser | undefined): Promise<ListingResponse> {
    const row = await this.prisma.listing.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw listingNotFound();
    const now = new Date();
    const isStaff = isVerifiedStaff(viewer);
    const isOwner = viewer?.id === row.sellerId;
    const visible =
      isStaff ||
      (isOwner && !isArchivedForOwner(row, now)) ||
      (isPubliclyVisible(row, now) &&
        (row.seller.status === 'active' || row.seller.status === 'limited'));
    if (!visible) throw listingNotFound(goneForGood(row, now));
    if (viewer && !isStaff && !isOwner && (await this.blocks.hasBlocked(row.sellerId, viewer.id))) {
      throw listingNotFound();
    }
    return this.toResponse(row, isStaff || isOwner, now);
  }

  /** For the review page: any listing, also deleted ones. The caller checks that it is staff. */
  async getForStaff(id: string): Promise<ListingResponse> {
    const row = await this.prisma.listing.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw listingNotFound();
    return this.toResponse(row, true, new Date());
  }

  /** For buyers' actions: "not found" for everything `get` would not show to a buyer. */
  async findForBuyer(id: string, buyerId: string): Promise<ListingForBuyer> {
    const row = await this.prisma.listing.findUnique({
      where: { id },
      select: {
        id: true,
        sellerId: true,
        title: true,
        status: true,
        expiresAt: true,
        soldAt: true,
        contactPrefs: true,
        seller: { select: { status: true } },
      },
    });
    const now = new Date();
    if (!row) throw listingNotFound();
    if (row.sellerId !== buyerId) {
      const visible =
        isPubliclyVisible(row, now) &&
        (row.seller.status === 'active' || row.seller.status === 'limited') &&
        !(await this.blocks.hasBlocked(row.sellerId, buyerId));
      if (!visible) throw listingNotFound();
    }
    return {
      id: row.id,
      sellerId: row.sellerId,
      title: row.title,
      status: currentStatus(row, now),
      contactPrefs: row.contactPrefs as ContactPrefs,
    };
  }

  /** Database filter with the rules of `findForBuyer`. */
  visibleTo(buyerId: string, now: Date): Prisma.ListingWhereInput {
    const soldAfter = new Date(now.getTime() - LISTING_RULES.soldVisibleDays * 86_400_000);
    return {
      seller: {
        status: { in: ['active', 'limited'] },
        blocksMade: { none: { blockedId: buyerId } },
      },
      OR: [
        { status: 'active', OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        { status: 'sold', soldAt: { gt: soldAfter } },
      ],
    };
  }

  toCard(row: CardRow, locale: ApiLocale): ListingCard {
    const cover = row.media[0]?.media;
    return {
      id: row.id,
      title: row.title,
      priceMinor: Number(row.priceMinor),
      currency: row.currency,
      city: row.city[NAME[locale]],
      district: row.district?.[NAME[locale]] ?? null,
      image: (cover && this.media.variantsOf(cover)?.card.url) ?? null,
      blurhash: cover?.blurhash ?? null,
      publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
    };
  }

  /** The public page of a seller. "Not found" also for people whom the seller blocked. */
  async publicProfile(sellerId: string, viewerId: string | undefined): Promise<PublicProfile> {
    await this.assertSellerVisible(sellerId, viewerId);
    return this.sellers.profile(sellerId);
  }

  /** What a seller has online, newest first. */
  async listOfSeller(
    sellerId: string,
    { cursor, limit, locale }: SellerListingsQuery,
    viewerId: string | undefined,
  ): Promise<SellerListings> {
    await this.assertSellerVisible(sellerId, viewerId);
    const rows = await this.prisma.listing.findMany({
      where: {
        sellerId,
        ...onlineNow(new Date()),
        ...(cursor === undefined ? {} : { id: { lt: cursor } }),
      },
      select: CARD_SELECT,
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      listings: page.map((row) => this.toCard(row, locale)),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  private async assertSellerVisible(sellerId: string, viewerId: string | undefined): Promise<void> {
    const seller = await this.prisma.user.findFirst({
      where: { id: sellerId, status: { in: ['active', 'limited'] } },
      select: { id: true },
    });
    const isBlocked = viewerId !== undefined && (await this.blocks.hasBlocked(sellerId, viewerId));
    if (!seller || isBlocked) throw userNotFound();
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
            rejectionReason: isModerationReason(row.statusReason) ? row.statusReason : null,
            contactInfoRemoved: row.contactInfoRemoved,
            expiresAt: row.expiresAt?.toISOString() ?? null,
            renewalsLeft: LISTING_RULES.maxRenewals - row.renewalCount,
            nextBumpAt: nextBumpAt(row.bumpedAt, now)?.toISOString() ?? null,
          }
        : null,
    };
  }
}

/** Set only while the listing is refused or removed by us. */
const isModerationReason = (reason: string | null): boolean =>
  (MODERATION_REASON_CODES as readonly (string | null)[]).includes(reason);

/** Set when everybody could see it once. Not while we review it: it may come back, and nobody should be told. */
function goneForGood(row: ListingRow, now: Date): ListingGone | undefined {
  const status = currentStatus(row, now);
  const isOver = status === 'sold' || status === 'expired' || status === 'removed';
  if (!isOver || row.publishedAt === null) return undefined;
  return { gone: { category: row.category.slug, city: row.city.slug } };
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
