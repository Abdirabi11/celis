import { isDeepStrictEqual } from 'node:util';

import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES, LISTING_RULES } from '@celis/contracts';
import type {
  CreateListingBody,
  Listing as ListingResponse,
  UpdateListingBody,
  ValidationIssue,
} from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { queueNotifications } from '../../common/events/notification-events.js';
import { claimIdempotencyKey } from '../../common/idempotency/idempotency.js';
import { uuidv7 } from '../../common/ids/uuidv7.js';
import {
  ACTIVE_LISTING_CAPS,
  consumeRateLimits,
  RATE_LIMIT_POLICIES,
  RateLimitStore,
} from '../../common/rate-limit/index.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CategoriesService, listingExpiresAt, needsCategoryReview } from '../categories/index.js';
import { hashBands, isMeaningfulHash, MediaService } from '../media/index.js';
import { BannedTermsService, ModerationCasesService } from '../moderation/index.js';

import { DuplicatesService } from './duplicates.service.js';
import { ListingEventsService } from './listing-events.service.js';
import { ListingQueriesService, listingNotFound } from './listing-queries.service.js';
import { contentHash } from './rules/content-hash.js';
import {
  checkAgainstCategory,
  checkChanges,
  currentValues,
  sanitizeText,
  searchableText,
} from './rules/content-rules.js';
import { currentStatus, nextBumpAt, renewableFrom } from './rules/lifecycle.js';
import { routeListing } from './rules/route-listing.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { Listing, Prisma } from '../../generated/prisma/client.js';
import type { CategoryRules } from '../categories/index.js';
import type { TermMatcher } from '../moderation/index.js';
import type { RoutingDecision } from './rules/route-listing.js';

type Tx = Prisma.TransactionClient;

interface CheckOptions {
  matchTerms: TermMatcher;
  rules: CategoryRules;
  contactInfoRemoved: boolean;
  categoryChanged: boolean;
}

/**
 * What sellers do with their listings (blueprint §4.2–§4.4, §4.6).
 *
 * Every action is one transaction that locks the seller's row first, then the
 * listing, then photos. So one seller's actions run one after the other, and
 * limits and duplicate checks cannot be outrun by parallel requests.
 */
@Injectable()
export class ListingsService {
  private readonly logger = new Logger('Listings');

  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService,
    private readonly media: MediaService,
    private readonly bannedTerms: BannedTermsService,
    private readonly cases: ModerationCasesService,
    private readonly duplicates: DuplicatesService,
    private readonly events: ListingEventsService,
    private readonly queries: ListingQueriesService,
    private readonly rateLimits: RateLimitStore,
  ) {}

  /** Creates a draft. The same idempotency key returns the draft made the first time. */
  async create(
    user: AuthenticatedUser,
    body: CreateListingBody,
    idempotencyKey: string,
  ): Promise<ListingResponse> {
    const newId = uuidv7();
    const id = await this.prisma.$transaction(async (tx) => {
      await this.lockSeller(tx, user.id);
      const earlierId = await claimIdempotencyKey(
        tx,
        { userId: user.id, key: idempotencyKey, scope: 'listing.create', body },
        newId,
      );
      if (earlierId !== null) return earlierId;

      const { text, removed, issues } = sanitizeText({
        title: body.title,
        description: body.description,
        landmarkText: body.landmarkText,
      });
      const priceMinor = BigInt(body.priceMinor);
      const category = await this.categories.findForListing(tx, body.categoryId);
      const checked = checkAgainstCategory(category, { ...body, priceMinor });
      issues.push(...checked.issues);
      issues.push(...(await this.checkPlace(tx, body.cityId, body.districtId)));
      const photos = await this.checkPhotos(tx, user.id, body.mediaIds);
      issues.push(...photos.issues);
      failOn(issues);

      await tx.listing.create({
        data: {
          id: newId,
          sellerId: user.id,
          categoryId: body.categoryId,
          ...text,
          priceMinor,
          currency: body.currency,
          isFree: body.isFree,
          isNegotiable: body.isNegotiable,
          condition: body.condition,
          cityId: body.cityId,
          districtId: body.districtId,
          attributes: checked.attributes,
          contactPrefs: body.contactPrefs,
          contactInfoRemoved: removed,
          contentHash: contentHash({ title: text.title, categoryId: body.categoryId, priceMinor }),
          ...photoColumns(photos.hashes),
        },
      });
      await this.savePhotos(tx, newId, body.mediaIds);
      await this.events.statusChanged(tx, [
        { listingId: newId, from: null, to: 'draft', actorId: user.id },
      ]);
      return newId;
    });
    return this.queries.get(id, user);
  }

  /**
   * Changes a draft or an active listing. New texts, photos or a new category
   * of an active listing go through the automatic checks again.
   */
  async update(
    user: AuthenticatedUser,
    id: string,
    body: UpdateListingBody,
  ): Promise<ListingResponse> {
    const matchTerms = await this.bannedTerms.matcher();
    await this.prisma.$transaction(async (tx) => {
      const listing = await this.lockOwn(tx, user.id, id);
      const now = new Date();
      const status = currentStatus(listing, now);
      if (status !== 'draft' && status !== 'active') throw stateInvalid(status);

      const { text, removed, issues } = sanitizeText({
        ...(body.title === undefined ? {} : { title: body.title }),
        ...(body.description === undefined ? {} : { description: body.description }),
        ...(body.landmarkText === undefined ? {} : { landmarkText: body.landmarkText }),
      });
      const before = await this.photoIds(tx, id);
      const mediaIds = body.mediaIds ?? before;
      const next = {
        ...listing,
        ...text,
        categoryId: body.categoryId ?? listing.categoryId,
        priceMinor: body.priceMinor === undefined ? listing.priceMinor : BigInt(body.priceMinor),
        isFree: body.isFree ?? listing.isFree,
        isNegotiable: body.isNegotiable ?? listing.isNegotiable,
        condition: body.condition ?? listing.condition,
        cityId: body.cityId ?? listing.cityId,
        districtId: body.districtId === undefined ? listing.districtId : body.districtId,
      };
      const category = await this.categories.findForListing(tx, next.categoryId);
      const checked = checkChanges(
        category,
        { ...next, attributes: body.attributes ?? listing.attributes },
        {
          category: next.categoryId !== listing.categoryId,
          attributes: body.attributes !== undefined,
          price: body.priceMinor !== undefined || body.isFree !== undefined,
        },
      );
      issues.push(...checked.issues);
      if (body.cityId !== undefined || body.districtId !== undefined) {
        issues.push(...(await this.checkPlace(tx, next.cityId, next.districtId)));
      }
      const photosChanged = !isDeepStrictEqual(before, mediaIds);
      if (photosChanged) {
        const photos = await this.checkPhotos(tx, user.id, mediaIds);
        issues.push(...photos.issues);
        Object.assign(next, photoColumns(photos.hashes));
        if (status === 'active') issues.push(...(await this.checkPhotoSet(tx, photos.hashes)));
      }
      failOn(issues);
      if (!category) return; // failOn has thrown: checkChanges reports a missing category.

      const contactPrefs = body.contactPrefs ?? listing.contactPrefs;
      const data = {
        categoryId: next.categoryId,
        title: next.title,
        description: next.description,
        landmarkText: next.landmarkText,
        priceMinor: next.priceMinor,
        isFree: next.isFree,
        isNegotiable: next.isNegotiable,
        condition: next.condition,
        cityId: next.cityId,
        districtId: next.districtId,
        attributes: checked.attributes,
        contactPrefs: contactPrefs as Prisma.InputJsonObject,
        contactInfoRemoved: listing.contactInfoRemoved || removed,
        contentHash: contentHash(next),
        imagePhashSet: next.imagePhashSet,
        imagePhashBands: next.imagePhashBands,
      };
      const changed = (Object.keys(data) as (keyof typeof data)[]).filter(
        (key) => !isDeepStrictEqual(data[key], listing[key]),
      );
      if (changed.length === 0 && !photosChanged) return;

      await tx.listing.update({ where: { id }, data });
      if (photosChanged) await this.savePhotos(tx, id, mediaIds);
      await this.events.changed(tx, 'updated', [{ id, status: listing.status }]);
      if (status === 'draft') return;

      const categoryChanged = changed.includes('categoryId');
      const contentChanged =
        photosChanged ||
        removed ||
        changed.some((key) =>
          [
            'categoryId',
            'title',
            'description',
            'landmarkText',
            'attributes',
            'condition',
          ].includes(key),
        );
      if (contentChanged) {
        const decision = await this.check(
          tx,
          user,
          { ...next, attributes: checked.attributes },
          { matchTerms, rules: category.rules, contactInfoRemoved: removed, categoryChanged },
        );
        // The checked version stays online: nothing else to change.
        if (decision.status !== 'active') await this.apply(tx, user.id, listing, decision);
        return;
      }
      // Price changes are free, but do not get around the review of expensive items (§4.1).
      const reviewNow = needsCategoryReview(category.rules, next.priceMinor);
      if (reviewNow && !needsCategoryReview(category.rules, listing.priceMinor)) {
        await this.apply(tx, user.id, listing, {
          status: 'pending_review',
          reasons: ['restricted_category'],
          source: 'auto',
          priority: 40,
        });
      }
    });
    return this.queries.get(id, user);
  }

  /** Runs the checks of §4.6 and puts the draft online, into review, or rejects it. Safe to repeat. */
  async publish(user: AuthenticatedUser, id: string): Promise<ListingResponse> {
    const matchTerms = await this.bannedTerms.matcher();
    await this.prisma.$transaction(async (tx) => {
      const listing = await this.lockOwn(tx, user.id, id);
      const now = new Date();
      const status = currentStatus(listing, now);
      if (status === 'active' || status === 'pending_review') return;
      if (status !== 'draft') throw stateInvalid(status);
      await this.assertMayPost(tx, user);

      // Again: categories, places and photos may have changed since the draft was saved.
      const category = await this.categories.findForListing(tx, listing.categoryId);
      const { issues } = checkAgainstCategory(category, {
        ...listing,
        attributes: currentValues(category?.attributes ?? [], listing.attributes),
      });
      issues.push(...(await this.checkPlace(tx, listing.cityId, listing.districtId)));
      const photos = await this.checkPhotos(tx, user.id, await this.photoIds(tx, id));
      issues.push(...photos.issues, ...(await this.checkPhotoSet(tx, photos.hashes)));
      failOn(issues);
      if (!category) return;

      const decision = await this.check(tx, user, listing, {
        matchTerms,
        rules: category.rules,
        contactInfoRemoved: listing.contactInfoRemoved,
        categoryChanged: false,
      });
      if (decision.status !== 'rejected') await this.assertBelowCap(tx, user, id);
      await this.countPublish(user);
      await this.apply(tx, user.id, listing, decision, {
        publishedAt: now,
        expiresAt: listingExpiresAt(category.rules, now),
      });
    });
    return this.queries.get(id, user);
  }

  /** Safe to repeat. */
  async markSold(user: AuthenticatedUser, id: string): Promise<ListingResponse> {
    await this.prisma.$transaction(async (tx) => {
      const listing = await this.lockOwn(tx, user.id, id);
      const now = new Date();
      const status = currentStatus(listing, now);
      if (status === 'sold') return;
      if (status !== 'active' && status !== 'expired') throw stateInvalid(status);
      await tx.listing.update({
        where: { id },
        data: { status: 'sold', soldAt: now, statusReason: null },
      });
      await this.events.statusChanged(tx, [
        { listingId: id, from: listing.status, to: 'sold', actorId: user.id },
      ]);
    });
    return this.queries.get(id, user);
  }

  /** Another full period, from the day-27 reminder until 60 days after expiry, three times. */
  async renew(user: AuthenticatedUser, id: string): Promise<ListingResponse> {
    const matchTerms = await this.bannedTerms.matcher();
    await this.prisma.$transaction(async (tx) => {
      const listing = await this.lockOwn(tx, user.id, id);
      const now = new Date();
      const status = currentStatus(listing, now);
      const { expiresAt } = listing;
      if ((status !== 'active' && status !== 'expired') || expiresAt === null) {
        throw stateInvalid(status);
      }
      const from = renewableFrom(expiresAt);
      if (from > now) throw stateInvalid(status, { renewableFrom: from.toISOString() });
      const keptUntil = expiresAt.getTime() + LISTING_RULES.expiredKeptDays * 86_400_000;
      if (listing.renewalCount >= LISTING_RULES.maxRenewals || keptUntil <= now.getTime()) {
        throw new AppError(
          ERROR_CODES.RENEWAL_LIMIT_REACHED,
          'This listing cannot be renewed any more. Post it again as a new listing',
          { details: { action: 'repost' } },
        );
      }
      await this.assertMayPost(tx, user);

      const category = await this.categories.findForListing(tx, listing.categoryId);
      // Closing a category ends its listings; new fields and price limits do not.
      if (!category?.rules.acceptsListings) {
        failOn(checkAgainstCategory(category, listing).issues);
        return;
      }
      // It was reviewed before if needed. Only rules that may have changed since count here.
      if (matchTerms(searchableText(listing)).some((term) => term.action === 'block')) {
        await this.apply(tx, user.id, listing, { status: 'rejected', reason: 'prohibited_item' });
        return;
      }
      if (status === 'expired') {
        await this.assertBelowCap(tx, user, id);
        await this.duplicates.assertNotOwnDuplicate(tx, candidate(listing));
      }
      await tx.listing.update({
        where: { id },
        data: {
          status: 'active',
          statusReason: null,
          expiresAt: listingExpiresAt(category.rules, expiresAt > now ? expiresAt : now),
          renewalCount: { increment: 1 },
          expiryRemindedAt: null,
          archivedAt: null,
        },
      });
      if (listing.status === 'active') {
        await this.events.changed(tx, 'renewed', [{ id, status: 'active' }]);
      } else {
        await this.events.statusChanged(tx, [
          {
            listingId: id,
            from: listing.status,
            to: 'active',
            actorId: user.id,
            reason: 'renewed',
          },
        ]);
      }
    });
    return this.queries.get(id, user);
  }

  /** Moves the listing up again, free once per 7 days. */
  async bump(user: AuthenticatedUser, id: string): Promise<ListingResponse> {
    await this.prisma.$transaction(async (tx) => {
      const listing = await this.lockOwn(tx, user.id, id);
      const now = new Date();
      const status = currentStatus(listing, now);
      if (status !== 'active') throw stateInvalid(status);
      const next = nextBumpAt(listing.bumpedAt, now);
      if (next) {
        throw new AppError(
          ERROR_CODES.BUMP_TOO_SOON,
          `One free bump every ${String(LISTING_RULES.bumpEveryDays)} days`,
          { details: { nextBumpAt: next.toISOString() } },
        );
      }
      await this.assertMayPost(tx, user);
      await tx.listing.update({ where: { id }, data: { bumpedAt: now } });
      await this.events.changed(tx, 'bumped', [{ id, status: 'active' }]);
    });
    return this.queries.get(id, user);
  }

  /** Soft delete. Safe to repeat. */
  async remove(user: AuthenticatedUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const listing = await this.lockOwn(tx, user.id, id);
      if (listing.status === 'removed') return;
      const now = new Date();
      await tx.listing.update({
        where: { id },
        data: { status: 'removed', statusReason: 'deleted_by_seller', deletedAt: now },
      });
      await this.cases.withdraw(tx, 'listing', [id], now);
      await this.events.statusChanged(tx, [
        {
          listingId: id,
          from: listing.status,
          to: 'removed',
          actorId: user.id,
          reason: 'deleted_by_seller',
        },
      ]);
    });
  }

  /**
   * Takes a listing offline until a moderator has looked at it. The caller has
   * locked the seller, then the listing, and opens the moderation case.
   */
  async holdForReview(tx: Tx, id: string, reason: 'reported'): Promise<boolean> {
    const listing = await tx.listing.findUniqueOrThrow({ where: { id } });
    if (currentStatus(listing, new Date()) !== 'active') return false;
    await tx.listing.update({
      where: { id },
      data: { status: 'pending_review', statusReason: reason },
    });
    await this.events.statusChanged(tx, [
      { listingId: id, from: 'active', to: 'pending_review', actorId: null, reason },
    ]);
    return true;
  }

  /**
   * Account deletion, inside its transaction and after it locked the user row.
   * Drafts and sold listings hold the seller's text and photos too, so all go.
   */
  async removeAllOf(tx: Tx, sellerId: string, now: Date): Promise<number> {
    const listings = await tx.listing.findMany({
      where: { sellerId, status: { not: 'removed' } },
      select: { id: true, status: true },
    });
    // Also listings removed earlier: no location hints or contact options stay behind.
    await tx.listing.updateMany({
      where: { sellerId },
      data: {
        status: 'removed',
        landmarkText: null,
        contactPrefs: { call: false, whatsapp: false, chat: false },
      },
    });
    await tx.listing.updateMany({
      where: { sellerId, deletedAt: null },
      data: { deletedAt: now, statusReason: 'account_deleted' },
    });
    const ids = listings.map((listing) => listing.id);
    await this.cases.withdraw(tx, 'listing', ids, now);
    await this.events.statusChanged(
      tx,
      listings.map(({ id, status }) => ({
        listingId: id,
        from: status,
        to: 'removed',
        actorId: sellerId,
        reason: 'account_deleted',
      })),
    );
    return listings.length;
  }

  // ── Checks ─────────────────────────────────────────────────────────────────

  /** Terms, duplicates and trust → where the listing goes. Throws for own duplicates. */
  private async check(
    tx: Tx,
    user: AuthenticatedUser,
    listing: Omit<Listing, 'attributes'> & { attributes: unknown },
    options: CheckOptions,
  ): Promise<RoutingDecision & { details?: Prisma.InputJsonObject }> {
    const terms = options.matchTerms(searchableText(listing));
    const hasBlockedTerm = terms.some((term) => term.action === 'block');
    let foreign = { copiedFrom: [] as string[], linkedAccounts: [] as string[] };
    if (!hasBlockedTerm) {
      const wanted = candidate(listing);
      await this.duplicates.assertNotOwnDuplicate(tx, wanted);
      foreign = await this.duplicates.findForeignMatches(tx, wanted);
    }
    const decision = routeListing({
      trustTier: user.trustTier,
      hasBlockedTerm,
      hasSuspiciousTerm: terms.length > 0,
      contactInfoRemoved: options.contactInfoRemoved,
      categoryNeedsReview: needsCategoryReview(options.rules, listing.priceMinor),
      categoryChanged: options.categoryChanged,
      hasCopiedPhoto: foreign.copiedFrom.length > 0,
      hasLinkedDuplicate: foreign.linkedAccounts.length > 0,
    });
    return {
      ...decision,
      details: { terms: [...new Set(terms.map((term) => term.pattern))], ...foreign },
    };
  }

  /** Writes a routing decision: status, dates, history, outbox and the moderation case. */
  private async apply(
    tx: Tx,
    actorId: string,
    listing: Pick<Listing, 'id' | 'status'>,
    decision: RoutingDecision & { details?: Prisma.InputJsonObject },
    publication?: { publishedAt: Date; expiresAt: Date },
  ): Promise<void> {
    const reason =
      decision.status === 'rejected'
        ? decision.reason
        : decision.status === 'pending_review'
          ? decision.reasons[0]
          : undefined;
    await tx.listing.update({
      where: { id: listing.id },
      data: {
        status: decision.status,
        statusReason: reason ?? null,
        ...(decision.status === 'active' ? publication : {}),
      },
    });
    if (decision.status === 'pending_review') {
      await this.cases.open(tx, {
        targetType: 'listing',
        targetId: listing.id,
        source: decision.source,
        priority: decision.priority,
        details: { reasons: decision.reasons, ...decision.details },
      });
    }
    await this.events.statusChanged(tx, [
      {
        listingId: listing.id,
        from: listing.status,
        to: decision.status,
        actorId,
        ...(reason === undefined ? {} : { reason }),
      },
    ]);
    if (decision.status === 'rejected') {
      await queueNotifications(tx, 'listing.rejected', [
        {
          userId: actorId,
          listingId: listing.id,
          reasonCode: decision.reason,
          automatic: true,
        },
      ]);
    }
  }

  /** Accounts under restriction cannot post; buyers need a number to call (Phase 1 has no chat). */
  private async assertMayPost(tx: Tx, user: AuthenticatedUser): Promise<void> {
    if (user.status !== 'active') {
      throw new AppError(ERROR_CODES.POSTING_RESTRICTED, 'Your account cannot post at the moment');
    }
    const phone = await tx.userIdentity.findFirst({
      where: { userId: user.id, type: 'phone', verifiedAt: { not: null } },
      select: { id: true },
    });
    if (!phone) {
      throw new AppError(ERROR_CODES.PHONE_REQUIRED, 'Verify a phone number before you post');
    }
  }

  /** §4.4 "active total". Listings in review count: they are about to be online. */
  private async assertBelowCap(tx: Tx, user: AuthenticatedUser, exceptId: string): Promise<void> {
    const limit = ACTIVE_LISTING_CAPS[user.trustTier];
    const live = await tx.listing.count({
      where: {
        sellerId: user.id,
        id: { not: exceptId },
        OR: [
          { status: 'pending_review' },
          { status: 'active', expiresAt: null },
          { status: 'active', expiresAt: { gt: new Date() } },
        ],
      },
    });
    if (live >= limit) {
      throw new AppError(
        ERROR_CODES.LISTING_LIMIT_REACHED,
        `You can have ${String(limit)} listings online at the same time`,
        { details: { limit } },
      );
    }
  }

  /** §4.4 publishes per day. Counted last, so attempts that fail a check cost nothing. */
  private async countPublish(user: AuthenticatedUser): Promise<void> {
    const { bucket, windowSec, limit } = RATE_LIMIT_POLICIES.publishListing;
    await consumeRateLimits(
      this.rateLimits,
      [
        {
          key: `rl:${bucket}:user:${user.id}:${String(windowSec)}`,
          limit: limit[user.trustTier],
          windowMs: windowSec * 1000,
        },
      ],
      { failClosed: false, buckets: [bucket], logger: this.logger },
    );
  }

  private async checkPlace(
    tx: Tx,
    cityId: string,
    districtId: string | null,
  ): Promise<ValidationIssue[]> {
    const city = await tx.city.findUnique({
      where: { id: cityId },
      select: {
        isLaunchCity: true,
        districts: { where: { id: districtId ?? cityId }, select: { id: true } },
      },
    });
    if (!city?.isLaunchCity) return [issue('cityId', 'is not a city where Celis is available')];
    if (districtId !== null && city.districts.length === 0) {
      return [issue('districtId', 'is not a district of this city')];
    }
    return [];
  }

  /** Own, processed listing photos; returns their hashes in display order. */
  private async checkPhotos(
    tx: Tx,
    sellerId: string,
    mediaIds: string[],
  ): Promise<{ hashes: string[]; issues: ValidationIssue[] }> {
    const usable = await this.media.lockAttachable(tx, sellerId, 'listing', mediaIds);
    const issues = mediaIds.flatMap((id, index) =>
      usable.has(id)
        ? []
        : [issue(`mediaIds.${String(index)}`, 'is not a processed photo upload of yours')],
    );
    const rows = await tx.media.findMany({
      where: { id: { in: [...usable] } },
      select: { id: true, phash: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row.phash]));
    return { hashes: mediaIds.flatMap((id) => byId.get(id) ?? []), issues };
  }

  /** What an online listing needs: a photo, and not only stock pictures. */
  private async checkPhotoSet(tx: Tx, hashes: string[]): Promise<ValidationIssue[]> {
    if (hashes.length === 0) return [issue('mediaIds', 'add at least one photo')];
    if (await this.duplicates.hasOnlyStockPhotos(tx, hashes)) {
      return [issue('mediaIds', 'add at least one photo you took yourself', 'stock_photo')];
    }
    return [];
  }

  // ── Rows ───────────────────────────────────────────────────────────────────

  private async lockSeller(tx: Tx, userId: string): Promise<void> {
    const rows = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM users WHERE id = ${userId}::uuid AND deleted_at IS NULL
      FOR NO KEY UPDATE`;
    if (rows.length === 0) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'This account no longer exists');
    }
  }

  /** Other people's listings are "not found", whether they exist or not. */
  private async lockOwn(tx: Tx, userId: string, id: string): Promise<Listing> {
    await this.lockSeller(tx, userId);
    await tx.$queryRaw`
      SELECT 1 FROM listings WHERE id = ${id}::uuid AND seller_id = ${userId}::uuid
      FOR NO KEY UPDATE`;
    const listing = await tx.listing.findFirst({ where: { id, sellerId: userId } });
    if (!listing) throw listingNotFound();
    return listing;
  }

  private async photoIds(tx: Tx, listingId: string): Promise<string[]> {
    const rows = await tx.listingMedia.findMany({
      where: { listingId },
      orderBy: { position: 'asc' },
      select: { mediaId: true },
    });
    return rows.map((row) => row.mediaId);
  }

  private async savePhotos(tx: Tx, listingId: string, mediaIds: string[]): Promise<void> {
    await tx.listingMedia.deleteMany({ where: { listingId } });
    await tx.listingMedia.createMany({
      data: mediaIds.map((mediaId, position) => ({ listingId, mediaId, position })),
    });
  }
}

function photoColumns(hashes: string[]): Pick<Listing, 'imagePhashSet' | 'imagePhashBands'> {
  return {
    imagePhashSet: hashes,
    imagePhashBands: [...new Set(hashes.filter(isMeaningfulHash).flatMap(hashBands))],
  };
}

/** The hash is computed here, not read: it must match the row as it will be saved. */
function candidate(
  listing: Pick<
    Listing,
    'id' | 'sellerId' | 'title' | 'categoryId' | 'priceMinor' | 'imagePhashSet'
  >,
) {
  const { id, sellerId, imagePhashSet } = listing;
  return { id, sellerId, imagePhashSet, contentHash: contentHash(listing) };
}

const issue = (path: string, message: string, code = 'custom'): ValidationIssue => ({
  path,
  message,
  code,
});

function failOn(issues: ValidationIssue[]): void {
  if (issues.length === 0) return;
  throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
    details: issues,
  });
}

function stateInvalid(status: string, details: object = {}): AppError {
  return new AppError(
    ERROR_CODES.LISTING_STATE_INVALID,
    `This is not possible while the listing is "${status}"`,
    { details: { status, ...details } },
  );
}
