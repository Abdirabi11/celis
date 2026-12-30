import { Injectable } from '@nestjs/common';

import type { ListingReview } from '@celis/contracts';

import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { DuplicatesService, ListingQueriesService, listingNotFound } from '../../listings/index.js';
import {
  hammingDistance,
  isMeaningfulHash,
  MediaService,
  SAME_PHOTO_MAX_DISTANCE,
} from '../../media/index.js';
import { BannedTermsService } from '../../moderation/index.js';
import { getTier } from '../../trust/index.js';
import { CasesService, toUserRef, USER_REF_SELECT } from '../cases/cases.service.js';
import { AdminUsersService } from '../users/admin-users.service.js';

import type { Listing } from '../../../generated/prisma/client.js';

const OTHERS_SHOWN = 10;
const HISTORY_SHOWN = 100;
/** With fewer listings there is no "usual" price. */
const PRICES_NEEDED = 5;

const PHOTOS = {
  orderBy: { position: 'asc' },
  select: { media: { select: { id: true, phash: true, variants: true } } },
} as const satisfies Prisma.Listing$mediaArgs;
const SUMMARY = {
  id: true,
  title: true,
  status: true,
  priceMinor: true,
  currency: true,
  createdAt: true,
  media: PHOTOS,
} as const satisfies Prisma.ListingSelect;
type SummaryRow = Prisma.ListingGetPayload<{ select: typeof SUMMARY }>;

/** What a moderator looks at before deciding about a listing (blueprint §4.6). */
@Injectable()
export class ListingReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queries: ListingQueriesService,
    private readonly duplicates: DuplicatesService,
    private readonly media: MediaService,
    private readonly terms: BannedTermsService,
    private readonly cases: CasesService,
    private readonly users: AdminUsersService,
  ) {}

  async get(id: string, viewerId: string): Promise<ListingReview> {
    const row = await this.prisma.listing.findUnique({ where: { id }, include: { media: PHOTOS } });
    if (!row) throw listingNotFound();
    const openCase = await this.cases.openFor(id, viewerId);
    const [listing, terms, priceRange, seller, matches, history] = await Promise.all([
      this.queries.getForStaff(id),
      this.findTerms(row),
      this.priceRange(row),
      this.seller(row),
      this.matches(row, openCase?.details ?? {}),
      this.history(row),
    ]);
    return { listing, case: openCase, terms, priceRange, seller, matches, history };
  }

  private async findTerms(
    row: Pick<Listing, 'title' | 'description' | 'landmarkText' | 'attributes'>,
  ): Promise<ListingReview['terms']> {
    const attributes = Object.entries((row.attributes ?? {}) as Prisma.JsonObject).flatMap(
      ([key, value]) =>
        typeof value === 'string' ? [{ field: `attributes.${key}`, text: value }] : [],
    );
    const found = await this.terms.locate([
      { field: 'title', text: row.title },
      { field: 'description', text: row.description },
      { field: 'landmarkText', text: row.landmarkText ?? '' },
      ...attributes,
    ]);
    return found.map(({ field, start, end, term }) => ({
      field,
      start,
      end,
      pattern: term.pattern,
      action: term.action,
    }));
  }

  private async priceRange(
    row: Pick<Listing, 'id' | 'categoryId' | 'currency'>,
  ): Promise<ListingReview['priceRange']> {
    const [range] = await this.prisma.$queryRaw<
      { count: number; low: bigint; median: bigint; high: bigint }[]
    >`
      SELECT count(*)::int AS count,
        percentile_disc(0.1) WITHIN GROUP (ORDER BY price_minor) AS low,
        percentile_disc(0.5) WITHIN GROUP (ORDER BY price_minor) AS median,
        percentile_disc(0.9) WITHIN GROUP (ORDER BY price_minor) AS high
      FROM listings
      WHERE status = 'active' AND category_id = ${row.categoryId}::uuid
        AND currency = ${row.currency} AND NOT is_free AND id <> ${row.id}::uuid`;
    if (!range || range.count < PRICES_NEEDED) return null;
    return {
      count: range.count,
      lowMinor: Number(range.low),
      medianMinor: Number(range.median),
      highMinor: Number(range.high),
    };
  }

  private async seller(row: Pick<Listing, 'id' | 'sellerId'>): Promise<ListingReview['seller']> {
    const { sellerId } = row;
    const [user, counts, others, linkedAccounts] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: sellerId },
        select: { ...USER_REF_SELECT, role: true, locale: true, createdAt: true },
      }),
      this.prisma.listing.groupBy({ by: ['status'], where: { sellerId }, _count: true }),
      this.prisma.listing.findMany({
        where: { sellerId, id: { not: row.id } },
        select: SUMMARY,
        orderBy: { id: 'desc' },
        take: OTHERS_SHOWN,
      }),
      this.users.linkedAccounts(sellerId),
    ]);
    return {
      ...toUserRef(user),
      role: user.role,
      locale: user.locale,
      trustTier: getTier(user),
      createdAt: user.createdAt.toISOString(),
      listingCounts: Object.fromEntries(counts.map((count) => [count.status, count._count])),
      otherListings: others.map((other) => ({
        ...this.summary(other),
        createdAt: other.createdAt.toISOString(),
      })),
      linkedAccounts,
    };
  }

  /** Found now, and what the checks found when the listing was published. */
  private async matches(
    row: Listing & { media: SummaryRow['media'] },
    details: Record<string, unknown>,
  ): Promise<ListingReview['matches']> {
    const known = Array.isArray(details.copiedFrom)
      ? details.copiedFrom.filter((id) => typeof id === 'string')
      : [];
    const live = await this.duplicates.findLookalikes({
      ...row,
      contentHash: row.contentHash ?? '',
    });
    const found = await this.prisma.listing.findMany({
      where: { id: { in: [...new Set([...live, ...known])], not: row.id } },
      select: { ...SUMMARY, contentHash: true, seller: { select: USER_REF_SELECT } },
      orderBy: { id: 'asc' },
    });
    return found.map((match) => ({
      listing: this.summary(match),
      seller: toUserRef(match.seller),
      isSameText: match.contentHash !== null && match.contentHash === row.contentHash,
      photos: row.media.flatMap(({ media: mine }) =>
        match.media.flatMap(({ media: theirs }) => {
          if (!isComparable(mine.phash) || !isComparable(theirs.phash)) return [];
          const distance = hammingDistance(mine.phash, theirs.phash);
          const image = this.media.variantsOf(mine)?.card.url;
          const matchImage = this.media.variantsOf(theirs)?.card.url;
          if (distance > SAME_PHOTO_MAX_DISTANCE || !image || !matchImage) return [];
          return [{ mediaId: mine.id, image, matchImage, distance }];
        }),
      ),
    }));
  }

  private async history(row: Pick<Listing, 'id' | 'sellerId'>): Promise<ListingReview['history']> {
    const target = { targetType: 'listing' as const, targetId: row.id };
    const newest = { orderBy: { id: 'desc' }, take: HISTORY_SHOWN } as const;
    const actor = { select: { id: true, displayName: true } } as const;
    const [changes, actions, reports] = await Promise.all([
      this.prisma.listingStatusHistory.findMany({
        where: { listingId: row.id },
        include: { actor },
        ...newest,
      }),
      this.prisma.moderationAction.findMany({
        where: { case: target },
        include: { actor },
        ...newest,
      }),
      this.prisma.report.findMany({ where: target, ...newest }),
    ]);
    const toActor = (person: { id: string; displayName: string | null } | null) =>
      person && { ...person, isSeller: person.id === row.sellerId };
    return [
      ...changes.map((change) => ({
        id: change.id,
        kind: 'status' as const,
        at: change.createdAt.toISOString(),
        actor: toActor(change.actor),
        event: change.toStatus,
        from: change.fromStatus,
        reason: change.reason,
        note: null,
      })),
      ...actions.map((action) => ({
        id: action.id,
        kind: 'action' as const,
        at: action.createdAt.toISOString(),
        actor: toActor(action.actor),
        event: action.action,
        from: null,
        reason: action.reasonCode,
        note: action.note,
      })),
      ...reports.map((report) => ({
        id: report.id,
        kind: 'report' as const,
        at: report.createdAt.toISOString(),
        actor: null,
        event: 'reported',
        from: null,
        reason: report.reason,
        note: report.details,
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id))
      .slice(0, HISTORY_SHOWN);
  }

  private summary(row: SummaryRow) {
    const cover = row.media[0]?.media;
    return {
      id: row.id,
      title: row.title,
      status: row.status,
      priceMinor: Number(row.priceMinor),
      currency: row.currency,
      image: (cover && this.media.variantsOf(cover)?.card.url) ?? null,
    };
  }
}

const isComparable = (hash: string | null): hash is string =>
  hash !== null && isMeaningfulHash(hash);
