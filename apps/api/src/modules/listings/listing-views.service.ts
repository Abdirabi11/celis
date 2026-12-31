import { Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { InjectRedis } from '../../infra/redis/redis.module.js';

const DAY_SEC = 24 * 3600;

/** Counts how many people looked at a listing: each once a day, the seller never. */
@Injectable()
export class ListingViewsService {
  private readonly logger = new Logger('ListingViews');

  constructor(
    private readonly prisma: PrismaService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  /** `visitor`: whatever tells people apart, the best first: account, device, address. */
  async record(listingId: string, visitor: string, userId: string | undefined): Promise<void> {
    try {
      const key = `view:${listingId}:${visitor}`;
      if ((await this.redis.set(key, '1', 'EX', DAY_SEC, 'NX')) === null) return;
    } catch (error) {
      // Rather no number than one that anybody can raise.
      this.logger.warn({ err: error }, 'View not counted');
      return;
    }
    // Not through Prisma: that would also change updated_at, the time of the seller's last edit.
    await this.prisma.$executeRaw`
      WITH seen AS (
        UPDATE listings SET view_count = view_count + 1
        WHERE id = ${listingId}::uuid AND status = 'active'
          AND (expires_at IS NULL OR expires_at > now())
          AND seller_id IS DISTINCT FROM ${userId ?? null}::uuid
        RETURNING id
      )
      INSERT INTO listing_views (listing_id, day, count, updated_at)
      SELECT id, (now() AT TIME ZONE 'Africa/Mogadishu')::date, 1, now() FROM seen
      ON CONFLICT (listing_id, day)
        DO UPDATE SET count = listing_views.count + 1, updated_at = now()`;
  }
}
