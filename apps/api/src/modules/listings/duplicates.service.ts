import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { hashProbes, isMeaningfulHash, SAME_PHOTO_MAX_DISTANCE } from '../media/index.js';

export interface DuplicateCandidate {
  id: string;
  sellerId: string;
  contentHash: string;
  imagePhashSet: string[];
}

export interface ForeignMatches {
  /** Live listings of other sellers with the same photo. */
  copiedFrom: string[];
  /** Other accounts used on this seller's devices that have a near-identical live listing. */
  linkedAccounts: string[];
}

/** Enough for a moderator to see the pattern. */
const MAX_MATCHES = 20;

/** Online, or waiting to be. Written out so that Postgres can use the partial index. */
const LIVE = Prisma.sql`(
  l.status = 'pending_review'
  OR (l.status = 'active' AND (l.expires_at IS NULL OR l.expires_at > now())))
  AND l.status IN ('active', 'pending_review')`;

/** Blueprint §4.3. */
@Injectable()
export class DuplicatesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Throws DUPLICATE_LISTING when the seller has the same thing online already. */
  async assertNotOwnDuplicate(
    tx: Prisma.TransactionClient,
    listing: DuplicateCandidate,
  ): Promise<void> {
    const sameContent = await tx.$queryRaw<{ id: string }[]>`
      SELECT l.id FROM listings l
      WHERE l.seller_id = ${listing.sellerId}::uuid AND l.content_hash = ${listing.contentHash}
        AND l.id <> ${listing.id}::uuid AND ${LIVE}
      LIMIT 1`;
    const existing = sameContent[0]?.id ?? (await this.ownSamePhoto(tx, listing));
    if (existing === undefined) return;
    throw new AppError(
      ERROR_CODES.DUPLICATE_LISTING,
      'You already have this listing — renew it instead',
      {
        details: {
          existingListingId: existing,
          match: sameContent.length > 0 ? 'content' : 'photo',
        },
      },
    );
  }

  async findForeignMatches(
    tx: Prisma.TransactionClient,
    listing: DuplicateCandidate,
  ): Promise<ForeignMatches> {
    const copies = await this.foreignSamePhoto(tx, listing);
    const linked = await tx.$queryRaw<{ userId: string }[]>`
      SELECT DISTINCT other.user_id AS "userId"
      FROM sessions mine
      JOIN sessions other ON other.device_id = mine.device_id AND other.user_id <> mine.user_id
      WHERE mine.user_id = ${listing.sellerId}::uuid AND (
        other.user_id = ANY(${copies.map((copy) => copy.sellerId)}::uuid[])
        OR EXISTS (
          SELECT 1 FROM listings l
          WHERE l.seller_id = other.user_id AND l.content_hash = ${listing.contentHash} AND ${LIVE}))
      LIMIT ${MAX_MATCHES}`;
    return {
      copiedFrom: copies.map((copy) => copy.id),
      linkedAccounts: linked.map((row) => row.userId),
    };
  }

  /**
   * For a moderator: live listings of anybody with the same photo, or the same title, category
   * and price. The checks before publishing tell only that there are some.
   */
  async findLookalikes(listing: DuplicateCandidate): Promise<string[]> {
    const hashes = listing.imagePhashSet.filter(isMeaningfulHash);
    const [foreign, own, sameContent] = await Promise.all([
      this.foreignSamePhoto(this.prisma, listing),
      hashes.length === 0
        ? []
        : this.prisma.$queryRaw<{ id: string }[]>`
            SELECT l.id FROM listings l
            WHERE l.seller_id = ${listing.sellerId}::uuid AND l.id <> ${listing.id}::uuid
              AND ${LIVE} AND ${sharesPhoto(hashes)}
            LIMIT ${MAX_MATCHES}`,
      // Accounts on the same device only: anybody may sell the same phone at the same price.
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT l.id FROM listings l
        WHERE l.content_hash = ${listing.contentHash} AND l.id <> ${listing.id}::uuid AND ${LIVE}
          AND (l.seller_id = ${listing.sellerId}::uuid OR l.seller_id IN (
            SELECT other.user_id FROM device_fingerprints mine
            JOIN device_fingerprints other USING (device_id)
            WHERE mine.user_id = ${listing.sellerId}::uuid))
        LIMIT ${MAX_MATCHES}`,
    ]);
    return [...new Set([...foreign, ...own, ...sameContent].map((row) => row.id))];
  }

  /** At least one photo must not be a known stock picture (§4.2). */
  async hasOnlyStockPhotos(tx: Prisma.TransactionClient, hashes: string[]): Promise<boolean> {
    const [row] = await tx.$queryRaw<{ real: number }[]>`
      SELECT count(*)::int AS real FROM unnest(${hashes}::text[]) AS photo(hash)
      WHERE NOT EXISTS (
        SELECT 1 FROM stock_images s WHERE ${distance('photo.hash', 's.phash')} <= ${SAME_PHOTO_MAX_DISTANCE})`;
    return hashes.length > 0 && row?.real === 0;
  }

  /** A seller has a few hundred live listings at most: compare them all. */
  private async ownSamePhoto(
    tx: Prisma.TransactionClient,
    listing: DuplicateCandidate,
  ): Promise<string | undefined> {
    const hashes = listing.imagePhashSet.filter(isMeaningfulHash);
    if (hashes.length === 0) return undefined;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT l.id FROM listings l
      WHERE l.seller_id = ${listing.sellerId}::uuid AND l.id <> ${listing.id}::uuid AND ${LIVE}
        AND ${sharesPhoto(hashes)}
      LIMIT 1`;
    return rows[0]?.id;
  }

  /**
   * Looks up each probe value on its own. A single `bands && all_probes` makes
   * Postgres read the whole table: 6 s instead of 0.4 s with 100,000 listings.
   */
  private async foreignSamePhoto(
    tx: Prisma.TransactionClient,
    listing: DuplicateCandidate,
  ): Promise<{ id: string; sellerId: string }[]> {
    const hashes = listing.imagePhashSet.filter(isMeaningfulHash);
    if (hashes.length === 0) return [];
    return tx.$queryRaw`
      SELECT DISTINCT l.id, l.seller_id AS "sellerId"
      FROM unnest(${[...new Set(hashes.flatMap(hashProbes))]}::int[]) AS probe(band)
      CROSS JOIN LATERAL (
        SELECT l.id, l.seller_id, l.image_phash_set FROM listings l
        WHERE l.image_phash_bands @> ARRAY[probe.band] AND ${LIVE}
        OFFSET 0) AS l
      WHERE l.seller_id <> ${listing.sellerId}::uuid AND ${sharesPhoto(hashes)}
      ORDER BY l.id
      LIMIT ${MAX_MATCHES}`;
  }
}

/** The listing `l` has a photo within the allowed distance of one of `hashes`. */
function sharesPhoto(hashes: string[]): Prisma.Sql {
  return Prisma.sql`EXISTS (
    SELECT 1 FROM unnest(l.image_phash_set) AS theirs(hash), unnest(${hashes}::text[]) AS mine(hash)
    WHERE ${distance('theirs.hash', 'mine.hash')} <= ${SAME_PHOTO_MAX_DISTANCE})`;
}

/** Differing bits of two hex hashes. The arguments are column names from this file, never input. */
function distance(a: string, b: string): Prisma.Sql {
  return Prisma.raw(`bit_count(('x' || ${a})::bit(64) # ('x' || ${b})::bit(64))`);
}
