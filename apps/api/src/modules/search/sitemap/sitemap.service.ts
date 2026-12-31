import { Injectable } from '@nestjs/common';

import { SITEMAP_PAGE_SIZE } from '@celis/contracts';
import type { SitemapListingsResponse, SitemapResponse } from '@celis/contracts';

import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';

/** What everybody may open: the same rule as for the search index (isSearchable). */
const ONLINE = Prisma.sql`listings l
  JOIN users seller ON seller.id = l.seller_id AND seller.status IN ('active', 'limited')
  WHERE l.status = 'active' AND (l.expires_at IS NULL OR l.expires_at > now())`;

/** Lists for search engines, from Postgres: Meilisearch cannot page through everything. */
@Injectable()
export class SitemapService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(): Promise<SitemapResponse> {
    const rows = await this.prisma.$queryRaw<
      { city: string; category: string; count: number; lastListedAt: Date }[]
    >`
      SELECT city.slug AS city, category.slug AS category, online.count,
        online.last AS "lastListedAt"
      FROM (
        SELECT l.city_id, l.category_id, count(*)::int AS count,
          max(COALESCE(l.bumped_at, l.published_at, l.created_at)) AS last
        FROM ${ONLINE}
        GROUP BY l.city_id, l.category_id
      ) online
      JOIN cities city ON city.id = online.city_id
      JOIN categories category ON category.id = online.category_id
      ORDER BY city.slug, category.slug`;
    const total = rows.reduce((sum, { count }) => sum + count, 0);
    return {
      listingPages: Math.ceil(total / SITEMAP_PAGE_SIZE),
      places: rows.map(({ city, category, lastListedAt }) => ({
        city,
        category,
        lastListedAt: lastListedAt.toISOString(),
      })),
    };
  }

  /** By ID, which is by age (UUIDv7): new listings go to the end and move no others. */
  async listings(page: number): Promise<SitemapListingsResponse> {
    const rows = await this.prisma.$queryRaw<{ id: string; title: string; updatedAt: Date }[]>`
      SELECT l.id, l.title, l.updated_at AS "updatedAt"
      FROM ${ONLINE}
      ORDER BY l.id
      LIMIT ${SITEMAP_PAGE_SIZE} OFFSET ${page * SITEMAP_PAGE_SIZE}`;
    return {
      listings: rows.map(({ updatedAt, ...row }) => ({
        ...row,
        updatedAt: updatedAt.toISOString(),
      })),
    };
  }
}
