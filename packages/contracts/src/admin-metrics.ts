import { z } from 'zod';

import { REPORT_REASONS } from './safety.js';

// GET /v1/admin/metrics/dashboard

export const DASHBOARD_CACHE_SEC = 5 * 60;

export const DashboardQuerySchema = z.object({
  /** Whole days in Mogadishu, today included. */
  days: z.coerce.number().int().min(1).max(31).default(14),
});
export type DashboardQuery = z.infer<typeof DashboardQuerySchema>;

const count = z.number().int().nonnegative();
const share = z.number().min(0).max(1).nullable();
const Named = {
  id: z.uuid(),
  names: z.object({ so: z.string(), en: z.string().nullable(), ar: z.string().nullable() }),
  count,
};

export const DashboardMetricsSchema = z
  .object({
    generatedAt: z.iso.datetime(),
    days: z.number().int(),
    /** Listings that sellers put up for the first time, whatever the checks decided. */
    newListings: z.object({
      total: count,
      /** Oldest first, without gaps. */
      byDay: z.array(z.object({ date: z.iso.date(), count })),
    }),
    /** Decisions of moderators. Listings that needed no review do not count. */
    approval: z.object({ reviewed: count, approved: count, rate: share }),
    /** Waiting time within opening hours, as in /metrics/sla. */
    review: z.object({
      targetSec: z.number().int(),
      decided: count,
      medianSec: z.number().int().nullable(),
      p90Sec: z.number().int().nullable(),
      withinTarget: share,
    }),
    /** Undecided cases right now. */
    openCases: count,
    /** Most frequent first. */
    reportReasons: z.array(z.object({ reason: z.enum(REPORT_REASONS), count })),
    /** Online right now. Most first. */
    activeListings: z.object({
      total: count,
      byCity: z.array(z.object(Named)),
      byCategory: z.array(z.object(Named)),
    }),
    /** Sign-in codes by SMS or WhatsApp. */
    otp: z.array(
      z.object({
        /** `pending`: no provider accepted it. */
        provider: z.string(),
        channel: z.string(),
        sent: count,
        /** Reported as delivered, or the code was used. */
        arrived: count,
        failed: count,
        rate: share,
      }),
    ),
  })
  .meta({ id: 'DashboardMetrics' });
export type DashboardMetrics = z.infer<typeof DashboardMetricsSchema>;
