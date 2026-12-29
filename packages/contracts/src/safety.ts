import { z } from 'zod';

export const REPORT_REASONS = [
  'prohibited',
  'scam',
  'wrong_category',
  'duplicate',
  'offensive',
  'sold',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Messages follow with the chat in Phase 2. */
export const REPORT_TARGETS = ['listing', 'user'] as const;

/** `open`: being looked at. `actioned`: we did something about it. `dismissed`: no rule was broken. */
export const REPORT_STATUSES = ['open', 'actioned', 'dismissed'] as const;

export const CreateReportBodySchema = z
  .strictObject({
    targetType: z.enum(REPORT_TARGETS),
    targetId: z.uuid(),
    reason: z.enum(REPORT_REASONS),
    details: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .transform((text) => (text === '' ? undefined : text)),
  })
  .meta({ id: 'CreateReportBody' });
export type CreateReportBody = z.infer<typeof CreateReportBodySchema>;

export const ReportSchema = z
  .object({
    id: z.uuid(),
    targetType: z.enum(REPORT_TARGETS),
    targetId: z.uuid(),
    reason: z.enum(REPORT_REASONS),
    details: z.string().nullable(),
    status: z.enum(REPORT_STATUSES),
    createdAt: z.iso.datetime(),
    handledAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Report' });
export type Report = z.infer<typeof ReportSchema>;

export const MyReportsQuerySchema = z.object({
  /** `nextCursor` of the previous page. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type MyReportsQuery = z.infer<typeof MyReportsQuerySchema>;

export const ReportPageSchema = z
  .object({ reports: z.array(ReportSchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'ReportPage' });
export type ReportPage = z.infer<typeof ReportPageSchema>;
