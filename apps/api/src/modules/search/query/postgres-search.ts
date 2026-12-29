import { Injectable } from '@nestjs/common';

import { InjectConfig } from '../../../config/config.module.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { publicVariants } from '../../media/index.js';

import { cutPage, relevancePosition } from './search-page.js';

import type { AppConfig } from '../../../config/env.js';
import type { ResolvedSearch, VisitorSearch } from './resolve-search.js';
import type { SearchPage } from './search-page.js';

/** The database has other work to do: give up rather than slow everything down. */
const TIMEOUT_MS = 3_000;

/** How alike a word must be, 0 to 1. The default 0.6 is too strict for "samsng" (0.57). */
const WORD_SIMILARITY = 0.55;

/** Same as `rank_at` in the search index; there is a database index on exactly this expression. */
const RANK = Prisma.sql`COALESCE(l.bumped_at, l.published_at, l.created_at)`;

interface Row {
  id: string;
  title: string;
  priceMinor: bigint;
  currency: string;
  cityId: string;
  districtId: string | null;
  publishedAt: Date;
  rankAt: Date;
  cover: { variants: unknown; blurhash: string | null } | null;
}

/**
 * The fallback while Meilisearch is down: same filters, sorts and cursors, but
 * it looks at titles only, without synonyms, facets or totals.
 */
@Injectable()
export class PostgresListingSearch {
  constructor(
    private readonly prisma: PrismaService,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  async search(search: VisitorSearch): Promise<SearchPage> {
    const now = Date.now();
    const { order, offset, conditions } = this.page(search, now);
    const where = [...this.filters(search), ...conditions];
    if (search.hiddenSellerIds.length > 0) {
      where.push(Prisma.sql`l.seller_id <> ALL(${search.hiddenSellerIds}::uuid[])`);
    }
    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('statement_timeout', ${String(TIMEOUT_MS)}, true),
        set_config('pg_trgm.word_similarity_threshold', ${String(WORD_SIMILARITY)}, true)`;
      return tx.$queryRaw<Row[]>`
        SELECT l.id, l.title, l.price_minor AS "priceMinor", l.currency, l.city_id AS "cityId",
          l.district_id AS "districtId", COALESCE(l.published_at, l.created_at) AS "publishedAt",
          ${RANK} AS "rankAt",
          -- Not a join: this way Postgres looks up photos after LIMIT, for one page only.
          (SELECT jsonb_build_object('variants', m.variants, 'blurhash', m.blurhash)
            FROM listing_media lm JOIN media m ON m.id = lm.media_id
            WHERE lm.listing_id = l.id ORDER BY lm.position LIMIT 1) AS cover
        FROM listings l
        JOIN users seller ON seller.id = l.seller_id AND seller.status IN ('active', 'limited')
        WHERE ${Prisma.join(where, ' AND ')}
        ORDER BY ${order}
        LIMIT ${search.limit + 1} OFFSET ${offset}`;
    });
    const hits = rows.map(({ cover, priceMinor, publishedAt, rankAt, ...row }) => ({
      ...row,
      priceMinor: Number(priceMinor),
      publishedAt: publishedAt.getTime(),
      rankAt: rankAt.getTime(),
      image: publicVariants(this.config.media.publicBaseUrl, cover?.variants)?.card.url ?? null,
      blurhash: cover?.blurhash ?? null,
    }));
    return { ...cutPage(search, hits, now), total: null, facets: null };
  }

  private filters(search: ResolvedSearch): Prisma.Sql[] {
    const { q, category, cityId, districtId, priceMin, priceMax, conditions } = search;
    const where = [
      Prisma.sql`l.status = 'active'`,
      Prisma.sql`(l.expires_at IS NULL OR l.expires_at > now())`,
    ];
    if (q !== null) {
      // Part of the title, or close to a part of it. Both use the trigram index.
      const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      where.push(Prisma.sql`(l.title ILIKE ${pattern} OR ${q} <% l.title)`);
    }
    if (category) where.push(Prisma.sql`l.category_id = ANY(${category.subtree}::uuid[])`);
    if (cityId !== null) where.push(Prisma.sql`l.city_id = ${cityId}::uuid`);
    if (districtId !== null) where.push(Prisma.sql`l.district_id = ${districtId}::uuid`);
    if (priceMin !== null) where.push(Prisma.sql`l.price_minor >= ${priceMin}`);
    if (priceMax !== null) where.push(Prisma.sql`l.price_minor <= ${priceMax}`);
    if (conditions.length > 0) {
      where.push(Prisma.sql`l.condition = ANY(${conditions}::"ListingCondition"[])`);
    }
    for (const { key, values, isList } of search.attributes) {
      const any = values.map(
        (value) =>
          Prisma.sql`l.attributes @> ${JSON.stringify({ [key]: isList ? [value] : value })}::jsonb`,
      );
      where.push(Prisma.sql`(${Prisma.join(any, ' OR ')})`);
    }
    return where;
  }

  private page(
    search: ResolvedSearch,
    now: number,
  ): { order: Prisma.Sql; offset: number; conditions: Prisma.Sql[] } {
    const { after, sort, q } = search;
    const from = after && 'k' in after ? after : null;
    switch (sort) {
      case 'newest':
        return {
          order: Prisma.sql`${RANK} DESC, l.id DESC`,
          offset: 0,
          conditions: from
            ? [Prisma.sql`(${RANK}, l.id) < (${new Date(from.k)}::timestamptz, ${from.id}::uuid)`]
            : [],
        };
      case 'price_asc':
        return {
          order: Prisma.sql`l.price_minor, l.id`,
          offset: 0,
          conditions: from
            ? [Prisma.sql`(l.price_minor, l.id) > (${from.k}, ${from.id}::uuid)`]
            : [],
        };
      case 'price_desc':
        return {
          order: Prisma.sql`l.price_minor DESC, l.id DESC`,
          offset: 0,
          conditions: from
            ? [Prisma.sql`(l.price_minor, l.id) < (${from.k}, ${from.id}::uuid)`]
            : [],
        };
      case 'relevance': {
        const { offset, onlineAt } = relevancePosition(search, now);
        return {
          order: Prisma.sql`word_similarity(${q ?? ''}, l.title) DESC, ${RANK} DESC, l.id DESC`,
          offset,
          conditions: [Prisma.sql`${RANK} <= ${new Date(onlineAt)}::timestamptz`],
        };
      }
    }
  }
}
