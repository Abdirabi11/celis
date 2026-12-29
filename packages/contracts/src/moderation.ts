import { z } from 'zod';

/**
 * Why a listing was refused or an account restricted (blueprint §4.6). The
 * texts that sellers see are in @celis/i18n: MODERATION_REASONS. More may be added.
 */
export const MODERATION_REASON_CODES = [
  'prohibited_item',
  'counterfeit',
  'misleading_price',
  'wrong_category',
  'poor_photos',
  'contact_in_text',
  'duplicate',
  'scam_suspected',
  'offensive',
  'other',
] as const;
export type ModerationReasonCode = (typeof MODERATION_REASON_CODES)[number];

/** Blueprint §4.6 step 6. */
export const STRIKE_RULES = {
  /** This many strikes stop the seller from posting … */
  freezeAt: 2,
  /** … for this long. */
  freezeDays: 7,
  /** This many ban the account for good. */
  banAt: 3,
} as const;

// ── POST /v1/appeals ─────────────────────────────────────────────────────────

const message = z.string().trim().min(10).max(1000);

/** `listing`: a listing of yours that was refused or removed. `user`: a limit on your account. */
export const CreateAppealBodySchema = z
  .discriminatedUnion('targetType', [
    z.strictObject({ targetType: z.literal('listing'), targetId: z.uuid(), message }),
    z.strictObject({ targetType: z.literal('user'), message }),
  ])
  .meta({ id: 'CreateAppealBody' });
export type CreateAppealBody = z.infer<typeof CreateAppealBodySchema>;

export const APPEAL_STATUSES = ['open', 'accepted', 'rejected', 'withdrawn'] as const;

export const AppealSchema = z
  .object({
    id: z.uuid(),
    targetType: z.enum(['listing', 'user']),
    targetId: z.uuid(),
    message: z.string(),
    /** `withdrawn`: the listing was deleted in the meantime. */
    status: z.enum(APPEAL_STATUSES),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Appeal' });
export type Appeal = z.infer<typeof AppealSchema>;
