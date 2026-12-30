import { Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

import { DASHBOARD_CACHE_SEC, DashboardMetricsSchema } from '@celis/contracts';
import type { DashboardMetrics } from '@celis/contracts';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { InjectRedis } from '../../../infra/redis/redis.module.js';
import { dayStart, lastDays } from '../sla/review-time.js';
import { SlaService } from '../sla/sla.service.js';

interface NamedCount {
  id: string;
  so: string | null;
  en: string | null;
  ar: string | null;
  slug: string;
  count: number;
}

/** The figures of the admin start page (blueprint §4.6), computed at most every 5 minutes. */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger('Dashboard');

  constructor(
    private readonly prisma: PrismaService,
    private readonly sla: SlaService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async metrics(days: number): Promise<DashboardMetrics> {
    const key = `metrics:dashboard:v1:${String(days)}`;
    try {
      const cached = await this.redis.get(key);
      const parsed = DashboardMetricsSchema.safeParse(JSON.parse(cached ?? 'null'));
      if (parsed.success) return parsed.data;
    } catch (error) {
      this.logger.warn({ err: error }, 'Could not read the cached dashboard');
    }
    const metrics = await this.compute(days);
    try {
      await this.redis.set(key, JSON.stringify(metrics), 'EX', DASHBOARD_CACHE_SEC);
    } catch (error) {
      this.logger.warn({ err: error }, 'Could not cache the dashboard');
    }
    return metrics;
  }

  async compute(days: number, now = new Date()): Promise<DashboardMetrics> {
    const dates = lastDays(days, now);
    const since = dayStart(dates[0] ?? '');
    const [submitted, approval, review, openCases, reports, byCity, byCategory, otp] =
      await Promise.all([
        // Every listing starts as a draft and leaves it once.
        this.prisma.$queryRaw<{ date: string; count: number }[]>`
          SELECT to_char(created_at AT TIME ZONE 'Africa/Mogadishu', 'YYYY-MM-DD') AS date,
                 count(*)::int AS count
          FROM listing_status_history
          WHERE from_status = 'draft' AND to_status IN ('active', 'pending_review', 'rejected')
            AND created_at >= ${since}
          GROUP BY 1`,
        // A seller who deletes the listing decides nothing.
        this.prisma.$queryRaw<{ reviewed: number; approved: number }[]>`
          SELECT count(*)::int AS reviewed,
                 (count(*) FILTER (WHERE h.to_status = 'active'))::int AS approved
          FROM listing_status_history h
          JOIN listings l ON l.id = h.listing_id AND h.actor_id IS DISTINCT FROM l.seller_id
          WHERE h.from_status = 'pending_review' AND h.created_at >= ${since}`,
        this.sla.reviewsSince(since),
        this.prisma.moderationCase.count({ where: { decidedAt: null } }),
        this.prisma.report.groupBy({
          by: ['reason'],
          where: { createdAt: { gte: since } },
          _count: true,
        }),
        this.prisma.$queryRaw<NamedCount[]>`
          SELECT c.id, c.slug, c.name_so AS so, c.name_en AS en, c.name_ar AS ar,
                 count(*)::int AS count
          FROM listings l JOIN cities c ON c.id = l.city_id
          WHERE l.status = 'active' AND (l.expires_at IS NULL OR l.expires_at > ${now})
          GROUP BY c.id ORDER BY count DESC, c.slug`,
        this.prisma.$queryRaw<NamedCount[]>`
          SELECT c.id, c.slug, n.so, n.en, n.ar, l.count
          FROM (SELECT category_id, count(*)::int AS count FROM listings
                WHERE status = 'active' AND (expires_at IS NULL OR expires_at > ${now})
                GROUP BY category_id) l
          JOIN categories c ON c.id = l.category_id
          CROSS JOIN LATERAL (
            SELECT max(name) FILTER (WHERE locale = 'so') AS so,
                   max(name) FILTER (WHERE locale = 'en') AS en,
                   max(name) FILTER (WHERE locale = 'ar') AS ar
            FROM category_translations WHERE category_id = c.id) n
          ORDER BY l.count DESC, c.slug`,
        // Not every provider reports deliveries, but a code that was used did arrive.
        this.prisma.$queryRaw<
          { provider: string; channel: string; sent: number; arrived: number; failed: number }[]
        >`
          SELECT provider, channel, count(*)::int AS sent,
                 (count(*) FILTER (WHERE delivery_status = 'delivered'
                                      OR consumed_at IS NOT NULL))::int AS arrived,
                 (count(*) FILTER (WHERE consumed_at IS NULL
                                     AND (delivery_status = 'failed' OR provider = 'pending')))::int
                   AS failed
          FROM otp_requests
          WHERE channel <> 'email' AND created_at >= ${since}
          GROUP BY provider, channel ORDER BY sent DESC, provider, channel`,
      ]);

    const perDay = new Map(submitted.map(({ date, count }) => [date, count]));
    const byDay = dates.map((date) => ({ date, count: perDay.get(date) ?? 0 }));
    const { reviewed = 0, approved = 0 } = approval[0] ?? {};
    return {
      generatedAt: now.toISOString(),
      days,
      newListings: { total: byDay.reduce((sum, day) => sum + day.count, 0), byDay },
      approval: { reviewed, approved, rate: share(approved, reviewed) },
      review,
      openCases,
      reportReasons: reports
        .map(({ reason, _count }) => ({ reason, count: _count }))
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
      activeListings: {
        total: byCity.reduce((sum, city) => sum + city.count, 0),
        byCity: byCity.map(toNamed),
        byCategory: byCategory.map(toNamed),
      },
      otp: otp.map((row) => ({ ...row, rate: share(row.arrived, row.sent) })),
    };
  }
}

const share = (part: number, total: number) => (total === 0 ? null : part / total);

const toNamed = ({ id, slug, so, en, ar, count }: NamedCount) => ({
  id,
  names: { so: so ?? slug, en, ar },
  count,
});
