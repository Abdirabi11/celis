import { z } from 'zod';

import { MODERATION_REASON_CODES } from './moderation.js';

export const NOTIFICATION_CHANNELS = ['in_app', 'push', 'sms', 'email'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_TYPES = [
  'listing_approved',
  'listing_rejected',
  'listing_expiring',
  'listing_expired',
  'listing_auto_hidden',
  'report_resolved',
  'account_strike',
  'account_restricted',
  'account_banned',
  'account_restored',
  'appeal_decided',
  'welcome',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Where each type can go. SMS costs money: only for bans, and for expiry
 * reminders to people without push. Bans end every session, so push cannot reach them.
 */
export const NOTIFICATION_CHANNELS_BY_TYPE: Record<
  NotificationType,
  readonly NotificationChannel[]
> = {
  listing_approved: ['in_app', 'push'],
  listing_rejected: ['in_app', 'push', 'email'],
  listing_expiring: ['in_app', 'push', 'sms'],
  listing_expired: ['in_app', 'push'],
  listing_auto_hidden: ['in_app', 'push'],
  report_resolved: ['in_app', 'push'],
  account_strike: ['in_app', 'push', 'email'],
  account_restricted: ['in_app', 'push', 'email'],
  account_banned: ['in_app', 'sms', 'email'],
  account_restored: ['in_app', 'push', 'email'],
  appeal_decided: ['in_app', 'push', 'email'],
  welcome: ['in_app', 'email'],
};

/** Notices about the account's safety. Users cannot turn them off. */
export const LOCKED_NOTIFICATION_TYPES = [
  'account_strike',
  'account_restricted',
  'account_banned',
] as const satisfies readonly NotificationType[];

export const isLockedNotification = (type: NotificationType): boolean =>
  (LOCKED_NOTIFICATION_TYPES as readonly NotificationType[]).includes(type);

// ── What a notification says (stored in notifications.payload) ───────────────

const listing = { listingId: z.uuid(), title: z.string() };
const reasonCode = z.enum(MODERATION_REASON_CODES);

/** One schema per type. The text is made from it when it is shown, in the user's language. */
export const NotificationContentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('listing_approved'), ...listing }),
  z.object({ type: z.literal('listing_rejected'), ...listing, reasonCode }),
  z.object({
    type: z.literal('listing_expiring'),
    ...listing,
    expiresAt: z.iso.datetime(),
    /** false: all free renewals are used. */
    canRenew: z.boolean(),
  }),
  z.object({ type: z.literal('listing_expired'), ...listing, canRenew: z.boolean() }),
  z.object({ type: z.literal('listing_auto_hidden'), ...listing }),
  z.object({
    type: z.literal('report_resolved'),
    reportId: z.uuid(),
    outcome: z.enum(['actioned', 'dismissed']),
  }),
  z.object({
    type: z.literal('account_strike'),
    ...listing,
    reasonCode,
    strikes: z.number().int().min(1),
  }),
  z.object({
    type: z.literal('account_restricted'),
    kind: z.enum(['limited', 'suspended']),
    reasonCode,
    /** null: until somebody lifts it. */
    until: z.iso.datetime().nullable(),
  }),
  z.object({ type: z.literal('account_banned'), reasonCode }),
  z.object({ type: z.literal('account_restored') }),
  z.object({
    type: z.literal('appeal_decided'),
    outcome: z.enum(['accepted', 'rejected']),
    /** null: the appeal was about the account. */
    listingId: z.uuid().nullable(),
  }),
  z.object({ type: z.literal('welcome') }),
]);
export type NotificationContent = z.infer<typeof NotificationContentSchema>;
export type NotificationPayload<T extends NotificationType> = Omit<
  Extract<NotificationContent, { type: T }>,
  'type'
>;

// ── GET /v1/me/notifications ─────────────────────────────────────────────────

export const NotificationsQuerySchema = z.object({
  /** `nextCursor` of the previous page. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type NotificationsQuery = z.infer<typeof NotificationsQuerySchema>;

export const NotificationSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(NOTIFICATION_TYPES),
    /** In the language of the account. May contain invisible marks around names (U+2068, U+2069). */
    title: z.string(),
    body: z.string(),
    /** What to open. null: nothing in particular. */
    link: z.object({ app: z.string(), web: z.url() }).nullable(),
    readAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Notification' });
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationPageSchema = z
  .object({
    notifications: z.array(NotificationSchema),
    unreadCount: z.number().int().nonnegative(),
    nextCursor: z.uuid().nullable(),
  })
  .meta({ id: 'NotificationPage' });
export type NotificationPage = z.infer<typeof NotificationPageSchema>;

// ── POST /v1/me/notifications/read ───────────────────────────────────────────

export const ReadNotificationsBodySchema = z
  .union([
    z.strictObject({ ids: z.array(z.uuid()).min(1).max(100) }),
    /** Everything up to and including this one, e.g. the newest on the screen. */
    z.strictObject({ upTo: z.uuid() }),
  ])
  .meta({ id: 'ReadNotificationsBody' });
export type ReadNotificationsBody = z.infer<typeof ReadNotificationsBodySchema>;

export const UnreadCountSchema = z
  .object({ unreadCount: z.number().int().nonnegative() })
  .meta({ id: 'UnreadCount' });
export type UnreadCount = z.infer<typeof UnreadCountSchema>;

// ── /v1/me/push-tokens ───────────────────────────────────────────────────────

export const RegisterPushTokenBodySchema = z
  .strictObject({
    /** The FCM registration token of this installation. */
    token: z
      .string()
      .min(20)
      .max(4096)
      .regex(/^[\w:.-]+$/),
  })
  .meta({ id: 'RegisterPushTokenBody' });
export type RegisterPushTokenBody = z.infer<typeof RegisterPushTokenBodySchema>;

// ── /v1/me/notification-preferences ──────────────────────────────────────────

const preference = {
  type: z.enum(NOTIFICATION_TYPES),
  channel: z.enum(NOTIFICATION_CHANNELS),
  enabled: z.boolean(),
};

export const NotificationPreferencesSchema = z
  .object({
    /** Every type with every channel it can use. */
    preferences: z.array(
      z.object({
        ...preference,
        /** true: a safety notice, always on. */
        locked: z.boolean(),
      }),
    ),
  })
  .meta({ id: 'NotificationPreferences' });
export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>;

export const UpdateNotificationPreferencesBodySchema = z
  .strictObject({
    /** Only what changes. */
    preferences: z
      .array(
        z
          .strictObject(preference)
          .refine(({ type, channel }) => NOTIFICATION_CHANNELS_BY_TYPE[type].includes(channel), {
            path: ['channel'],
            error: 'this type is never sent there',
          })
          .refine(({ type, enabled }) => enabled || !isLockedNotification(type), {
            path: ['enabled'],
            error: 'this notice cannot be turned off',
          }),
      )
      .min(1)
      .max(100),
  })
  .meta({ id: 'UpdateNotificationPreferencesBody' });
export type UpdateNotificationPreferencesBody = z.infer<
  typeof UpdateNotificationPreferencesBodySchema
>;
