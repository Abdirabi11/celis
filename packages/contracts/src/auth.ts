import { z } from 'zod';

import { ConsentSchema } from './consent.js';
import { EmailInputSchema } from './email.js';
import { DeviceIdSchema, TRUST_TIERS } from './http.js';
import { PhoneInputSchema } from './phone/phone-input.js';

/** Supported UI/SMS locales (mirrors @celis/i18n LOCALES; a test keeps them equal). */
export const LocaleSchema = z.enum(['so', 'en', 'ar']);
export type ApiLocale = z.infer<typeof LocaleSchema>;

export const USER_ROLES = ['user', 'pro', 'moderator', 'senior_moderator', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'limited', 'suspended', 'banned', 'deleted'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const PLATFORMS = ['android', 'ios', 'web'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** OTP rules (blueprint §2.5, §4.4). */
export const OTP_CODE_LENGTH = 6;
export const OTP_TTL_SEC = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;
/** Minimum wait between two codes for one number or device. */
export const OTP_RESEND_AFTER_SEC = 60;

// ── POST /v1/auth/otp/request ────────────────────────────────────────────────

export const OtpRequestBodySchema = z
  .strictObject({
    phone: PhoneInputSchema,
    /** Language of the SMS (and of the account, if this login creates one). */
    locale: LocaleSchema.default('so'),
    channel: z.literal('sms').default('sms'),
  })
  .meta({ id: 'OtpRequestBody' });
export type OtpRequestBody = z.infer<typeof OtpRequestBodySchema>;

/** 202 body. The same whether or not an account exists for the number. */
export const OtpRequestAcceptedSchema = z
  .object({
    expiresInSec: z.number().int().positive(),
    resendAfterSec: z.number().int().positive(),
  })
  .meta({ id: 'OtpRequestAccepted' });
export type OtpRequestAccepted = z.infer<typeof OtpRequestAcceptedSchema>;

// ── POST /v1/auth/otp/verify ─────────────────────────────────────────────────

/** What every sign-in sends about the device, plus consent. */
const SignInFields = {
  deviceId: DeviceIdSchema,
  platform: z.enum(PLATFORMS),
  appVersion: z.string().trim().min(1).max(32).optional(),
  /** Required when this sign-in creates the account (CONSENT_REQUIRED otherwise). */
  consent: ConsentSchema.optional(),
};

const OtpCodeSchema = z.string().regex(/^\d{6}$/, 'must be 6 digits');

export const OtpVerifyBodySchema = z
  .strictObject({ phone: PhoneInputSchema, code: OtpCodeSchema, ...SignInFields })
  .meta({ id: 'OtpVerifyBody' });
export type OtpVerifyBody = z.infer<typeof OtpVerifyBodySchema>;

export const AuthUserSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string().nullable(),
    locale: LocaleSchema,
    role: z.enum(USER_ROLES),
    status: z.enum(USER_STATUSES),
    trustTier: z.enum(TRUST_TIERS),
    /** The user's own verified phone, E.164. */
    phone: z.string().nullable(),
    /** The user's own verified email. */
    email: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'AuthUser' });
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthTokensSchema = z
  .object({
    /** JWT, send as `Authorization: Bearer <token>`. */
    accessToken: z.string(),
    accessTokenExpiresIn: z.number().int().positive(),
    /** Opaque; single use. Store securely; exchange at POST /v1/auth/refresh. */
    refreshToken: z.string(),
    refreshTokenExpiresAt: z.iso.datetime(),
  })
  .meta({ id: 'AuthTokens' });
export type AuthTokens = z.infer<typeof AuthTokensSchema>;

export const OtpVerifyResponseSchema = AuthTokensSchema.extend({
  user: AuthUserSchema,
  isNewUser: z.boolean(),
}).meta({ id: 'OtpVerifyResponse' });
export type OtpVerifyResponse = z.infer<typeof OtpVerifyResponseSchema>;

// ── POST /v1/auth/email/magic-link, /v1/auth/email/verify ────────────────────

/** Magic links work once, for 15 minutes. */
export const MAGIC_LINK_TTL_SEC = 15 * 60;

/** Which site a sign-in link opens. The addresses come from the API's settings, never from a request. */
export const MAGIC_LINK_APPS = ['web', 'admin'] as const;
export type MagicLinkApp = (typeof MAGIC_LINK_APPS)[number];

export const MagicLinkRequestBodySchema = z
  .strictObject({
    email: EmailInputSchema,
    locale: LocaleSchema.default('so'),
    /** `admin`: the staff app. Grants nothing: the role and the second factor decide. */
    app: z.enum(MAGIC_LINK_APPS).default('web'),
  })
  .meta({ id: 'MagicLinkRequestBody' });
export type MagicLinkRequestBody = z.infer<typeof MagicLinkRequestBodySchema>;

const MagicLinkTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{64}$/, 'is not a valid link token');

export const EmailVerifyBodySchema = z
  .strictObject({ token: MagicLinkTokenSchema, ...SignInFields })
  .meta({ id: 'EmailVerifyBody' });
export type EmailVerifyBody = z.infer<typeof EmailVerifyBodySchema>;

// ── /v1/me/identities (linking a phone or email to the signed-in account) ────

export const LinkPhoneRequestBodySchema = z
  .strictObject({ phone: PhoneInputSchema })
  .meta({ id: 'LinkPhoneRequestBody' });
export type LinkPhoneRequestBody = z.infer<typeof LinkPhoneRequestBodySchema>;

export const LinkPhoneVerifyBodySchema = z
  .strictObject({ phone: PhoneInputSchema, code: OtpCodeSchema })
  .meta({ id: 'LinkPhoneVerifyBody' });
export type LinkPhoneVerifyBody = z.infer<typeof LinkPhoneVerifyBodySchema>;

export const LinkEmailRequestBodySchema = z
  .strictObject({ email: EmailInputSchema })
  .meta({ id: 'LinkEmailRequestBody' });
export type LinkEmailRequestBody = z.infer<typeof LinkEmailRequestBodySchema>;

export const LinkEmailVerifyBodySchema = z
  .strictObject({ token: MagicLinkTokenSchema })
  .meta({ id: 'LinkEmailVerifyBody' });
export type LinkEmailVerifyBody = z.infer<typeof LinkEmailVerifyBodySchema>;

// ── POST /v1/auth/refresh ────────────────────────────────────────────────────

export const RefreshBodySchema = z
  .strictObject({
    refreshToken: z.string().min(20).max(256),
    deviceId: DeviceIdSchema,
  })
  .meta({ id: 'RefreshBody' });
export type RefreshBody = z.infer<typeof RefreshBodySchema>;
