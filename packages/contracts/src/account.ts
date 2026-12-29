import { z } from 'zod';

import { LocaleSchema, PLATFORMS, USER_ROLES, USER_STATUSES } from './auth.js';
import { TRUST_TIERS } from './http.js';

/** Name shown for deleted accounts. Clients may translate it when `status` is "deleted". */
export const DELETED_USER_NAME = 'Deleted user';

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;

/**
 * 2–40 characters, at least one letter, no control characters and no invisible
 * direction overrides (they let a name disguise the text around it).
 */
export const DisplayNameSchema = z
  .string()
  .normalize('NFC')
  .overwrite((value) => value.replace(/\s+/g, ' ').trim())
  .min(DISPLAY_NAME_MIN)
  .max(DISPLAY_NAME_MAX)
  .regex(/\p{L}/u, 'must contain a letter')
  .regex(/^[^\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]*$/u, {
    error: 'contains characters that are not allowed',
  });

// ── GET / PATCH /v1/me ───────────────────────────────────────────────────────

export const BADGES = ['phone_verified', 'id_verified', 'pro_seller'] as const;
export type Badge = (typeof BADGES)[number];

export const MaskedIdentitySchema = z
  .object({
    id: z.uuid(),
    type: z.enum(['phone', 'email', 'google', 'apple']),
    /** e.g. "+252 61 ••• ••78" or "a•••@example.com". */
    maskedValue: z.string(),
    isPrimary: z.boolean(),
    verifiedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'MaskedIdentity' });
export type MaskedIdentity = z.infer<typeof MaskedIdentitySchema>;

export const IdentityListSchema = z
  .object({ identities: z.array(MaskedIdentitySchema) })
  .meta({ id: 'IdentityList' });
export type IdentityList = z.infer<typeof IdentityListSchema>;

export const MeSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string().nullable(),
    locale: LocaleSchema,
    role: z.enum(USER_ROLES),
    status: z.enum(USER_STATUSES),
    trustTier: z.enum(TRUST_TIERS),
    badges: z.array(z.enum(BADGES)),
    identities: z.array(MaskedIdentitySchema),
    defaultCity: z
      .object({
        id: z.uuid(),
        slug: z.string(),
        name: z.object({ so: z.string(), en: z.string(), ar: z.string() }),
      })
      .nullable(),
    avatarMediaId: z.uuid().nullable(),
    /** The avatar as a WebP up to 400 px wide. */
    avatarUrl: z.url().nullable(),
    consent: z.object({
      termsVersion: z.string().nullable(),
      privacyVersion: z.string().nullable(),
      acceptedAt: z.iso.datetime().nullable(),
      /** False when the user still has to accept the current documents. */
      isCurrent: z.boolean(),
    }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Me' });
export type Me = z.infer<typeof MeSchema>;

export const UpdateMeBodySchema = z
  .strictObject({
    displayName: DisplayNameSchema.optional(),
    locale: LocaleSchema.optional(),
    /** null clears it. */
    defaultCityId: z.uuid().nullable().optional(),
    /** A processed avatar upload of this user (POST /v1/media/upload-url); null clears it. */
    avatarMediaId: z.uuid().nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    error: 'provide at least one field to change',
  })
  .meta({ id: 'UpdateMeBody' });
export type UpdateMeBody = z.infer<typeof UpdateMeBodySchema>;

// ── /v1/me/sessions ──────────────────────────────────────────────────────────

export const SessionInfoSchema = z
  .object({
    /** One sign-in on one device; stays the same while tokens rotate. */
    id: z.uuid(),
    platform: z.enum(PLATFORMS),
    appVersion: z.string().nullable(),
    ip: z.string().nullable(),
    signedInAt: z.iso.datetime(),
    lastActiveAt: z.iso.datetime(),
    /** True for the session making this request. */
    isCurrent: z.boolean(),
  })
  .meta({ id: 'SessionInfo' });
export type SessionInfo = z.infer<typeof SessionInfoSchema>;

export const SessionListSchema = z
  .object({ sessions: z.array(SessionInfoSchema) })
  .meta({ id: 'SessionList' });
export type SessionList = z.infer<typeof SessionListSchema>;

// ── GET /v1/me/export ────────────────────────────────────────────────────────

const ExportRowsSchema = z.array(z.record(z.string(), z.unknown()));

/** The user's own data (Data Protection Act access right). Money is a string of minor units. */
export const AccountExportSchema = z
  .object({
    formatVersion: z.literal(1),
    exportedAt: z.iso.datetime(),
    profile: z.record(z.string(), z.unknown()),
    identities: ExportRowsSchema,
    verifications: ExportRowsSchema,
    sessions: ExportRowsSchema,
    listings: ExportRowsSchema,
    media: ExportRowsSchema,
    favorites: ExportRowsSchema,
    savedSearches: ExportRowsSchema,
    contactEvents: ExportRowsSchema,
    reportsFiled: ExportRowsSchema,
    appeals: ExportRowsSchema,
    strikes: ExportRowsSchema,
    blocks: ExportRowsSchema,
    notifications: ExportRowsSchema,
    notificationPreferences: ExportRowsSchema,
    pushDevices: ExportRowsSchema,
    securityLog: ExportRowsSchema,
  })
  .meta({ id: 'AccountExport' });
export type AccountExport = z.infer<typeof AccountExportSchema>;
