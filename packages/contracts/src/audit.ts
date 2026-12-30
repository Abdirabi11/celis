import { z } from 'zod';

import { USER_ROLES } from './auth.js';

/** Stable names in `audit_log.action`. Add new ones; never rename (they are queried by admins). */
export const AUDIT_ACTIONS = {
  login: 'auth.login',
  logout: 'auth.logout',
  logoutAll: 'auth.logout_all',
  tokenReuse: 'auth.token_reuse',
  sessionRevoked: 'auth.session_revoked',
  identityLinked: 'auth.identity_linked',
  accountDeleted: 'account.deleted',
  accountExported: 'account.exported',
  trustChanged: 'trust.changed',
  twoFactorSetup: 'staff.two_factor_setup',
  twoFactorEnabled: 'staff.two_factor_enabled',
  twoFactorVerified: 'staff.two_factor_verified',
  twoFactorDisabled: 'staff.two_factor_disabled',
  caseClaimed: 'moderation.case_claimed',
  caseReleased: 'moderation.case_released',
  caseClosed: 'moderation.case_closed',
  listingDecided: 'moderation.listing_decided',
  userStatusChanged: 'moderation.user_status_changed',
  badgeChanged: 'moderation.badge_changed',
  reportResolved: 'moderation.report_resolved',
  appealDecided: 'moderation.appeal_decided',
  termCreated: 'moderation.term_created',
  termUpdated: 'moderation.term_updated',
  termDeleted: 'moderation.term_deleted',
  categoryCreated: 'catalog.category_created',
  categoryUpdated: 'catalog.category_updated',
  categoryDeleted: 'catalog.category_deleted',
  categoriesReordered: 'catalog.categories_reordered',
  attributeCreated: 'catalog.attribute_created',
  attributeUpdated: 'catalog.attribute_updated',
  attributeDeleted: 'catalog.attribute_deleted',
  attributesReordered: 'catalog.attributes_reordered',
  placeCreated: 'catalog.place_created',
  placeUpdated: 'catalog.place_updated',
  placeDeleted: 'catalog.place_deleted',
} as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

// ── GET /v1/admin/audit-log ──────────────────────────────────────────────────

export const AuditLogQuerySchema = z
  .object({
    actorId: z.uuid().optional(),
    action: z.enum(Object.values(AUDIT_ACTIONS) as [AuditAction, ...AuditAction[]]).optional(),
    /** Kind of thing, e.g. `listing` or `category`. */
    entity: z
      .string()
      .regex(/^[a-z_]{1,40}$/)
      .optional(),
    entityId: z.string().trim().min(1).max(100).optional(),
    /** First and last day, in Mogadishu. */
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    path: ['to'],
    error: 'must not be before `from`',
  });
export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogEntrySchema = z
  .object({
    id: z.uuid(),
    /** null: a background job, or somebody who was not signed in. */
    actor: z
      .object({
        id: z.uuid(),
        displayName: z.string().nullable(),
        /** null: the account no longer exists. */
        role: z.enum(USER_ROLES).nullable(),
      })
      .nullable(),
    /** One of AUDIT_ACTIONS; a newer API may know more. */
    action: z.string(),
    entity: z.string(),
    entityId: z.string().nullable(),
    /** What changed. Its shape depends on the action. */
    diff: z.unknown(),
    ip: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'AuditLogEntry' });
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const AuditLogPageSchema = z
  .object({ entries: z.array(AuditLogEntrySchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'AuditLogPage' });
export type AuditLogPage = z.infer<typeof AuditLogPageSchema>;
