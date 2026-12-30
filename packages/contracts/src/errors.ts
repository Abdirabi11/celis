import { z } from 'zod';

/**
 * Stable machine-readable error codes returned by the API in `error.code`.
 *
 * Clients branch on these codes, never on `message` (which is human-readable and
 * may change or be translated). Codes are part of the public contract:
 * add new ones freely, but never rename or remove an existing code.
 */
export const ERROR_CODES = {
  /** Request body, query or params failed schema validation. `details` lists the issues. */
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  /** Malformed request that is not a schema issue (e.g. invalid JSON). */
  BAD_REQUEST: 'BAD_REQUEST',
  /** The X-Device-Id header is present but is not a UUID. */
  INVALID_DEVICE_ID: 'INVALID_DEVICE_ID',
  /** Missing or invalid credentials. */
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  /** Authenticated, but not allowed to perform this action. */
  FORBIDDEN: 'FORBIDDEN',
  /** Route or resource does not exist. */
  NOT_FOUND: 'NOT_FOUND',
  /** HTTP method not supported on this route. */
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  /** State conflict (duplicate, version mismatch, invalid transition). */
  CONFLICT: 'CONFLICT',
  /** Request body is larger than the allowed limit. */
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  /** Content-Type is not supported by this route. */
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  /** Rate limit exceeded. See the Retry-After header. */
  RATE_LIMITED: 'RATE_LIMITED',
  /** The route needs an X-Device-Id header (e.g. OTP requests). */
  DEVICE_ID_REQUIRED: 'DEVICE_ID_REQUIRED',
  /** The phone number is not a supported mobile number (non-Somali or not a mobile range). */
  PHONE_NOT_SUPPORTED: 'PHONE_NOT_SUPPORTED',
  /** Wrong OTP code. `details.attemptsRemaining` says how many tries are left. */
  OTP_INVALID: 'OTP_INVALID',
  /** No usable code: expired, already used, or never requested. Request a new one. */
  OTP_EXPIRED: 'OTP_EXPIRED',
  /** Too many wrong codes for this request. Request a new one. */
  OTP_ATTEMPTS_EXCEEDED: 'OTP_ATTEMPTS_EXCEEDED',
  /** No SMS provider could send the code. Retry later. */
  OTP_DELIVERY_FAILED: 'OTP_DELIVERY_FAILED',
  /** The sign-in link is unknown, expired, already used, or meant for another purpose. */
  MAGIC_LINK_INVALID: 'MAGIC_LINK_INVALID',
  /** The email could not be sent. Retry later. */
  EMAIL_DELIVERY_FAILED: 'EMAIL_DELIVERY_FAILED',
  /**
   * Sign-up needs acceptance of the current terms and privacy policy. `details` has the
   * current versions. The code or link is still valid: retry with `consent`.
   */
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  /** The verified phone or email belongs to another account. Accounts are never merged. */
  IDENTITY_IN_USE: 'IDENTITY_IN_USE',
  /** This account already has a different phone (or email). */
  IDENTITY_ALREADY_LINKED: 'IDENTITY_ALREADY_LINKED',
  /** The display name contains a prohibited term. */
  DISPLAY_NAME_NOT_ALLOWED: 'DISPLAY_NAME_NOT_ALLOWED',
  /** Complete was called, but the file is not in storage. PUT it first. */
  MEDIA_NOT_UPLOADED: 'MEDIA_NOT_UPLOADED',
  /** The stored file has a different size than announced. Ask for a new upload URL. */
  MEDIA_SIZE_MISMATCH: 'MEDIA_SIZE_MISMATCH',
  /** POST needs an Idempotency-Key header (8–128 letters, digits, - or _). */
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
  /** This Idempotency-Key was already used for a different request. */
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  /** The first request with this Idempotency-Key is still running. Retry after a second. */
  IDEMPOTENCY_IN_PROGRESS: 'IDEMPOTENCY_IN_PROGRESS',
  /** The listing's status does not allow this action. `details.status` has the status. */
  LISTING_STATE_INVALID: 'LISTING_STATE_INVALID',
  /** The seller already has this listing (or these photos) online: `details.existingListingId`. */
  DUPLICATE_LISTING: 'DUPLICATE_LISTING',
  /** Too many listings online at the same time: `details.limit`. */
  LISTING_LIMIT_REACHED: 'LISTING_LIMIT_REACHED',
  /** Renewed 3 times already (or expired too long ago): create a new listing. */
  RENEWAL_LIMIT_REACHED: 'RENEWAL_LIMIT_REACHED',
  /** One free bump per 7 days: `details.nextBumpAt`. */
  BUMP_TOO_SOON: 'BUMP_TOO_SOON',
  /** Buyers call or WhatsApp the seller, so publishing needs a verified phone number. */
  PHONE_REQUIRED: 'PHONE_REQUIRED',
  /** The account may not put listings online at the moment. */
  POSTING_RESTRICTED: 'POSTING_RESTRICTED',
  /** Not possible with your own listing or account (contact, report, block). */
  SELF_ACTION_NOT_ALLOWED: 'SELF_ACTION_NOT_ALLOWED',
  /** You blocked this user. Unblock them first. */
  USER_BLOCKED: 'USER_BLOCKED',
  /** The seller cannot be reached this way: `details.available` lists the ways that work. */
  CONTACT_UNAVAILABLE: 'CONTACT_UNAVAILABLE',
  /** Too many saved searches: `details.limit`. */
  SAVED_SEARCH_LIMIT_REACHED: 'SAVED_SEARCH_LIMIT_REACHED',
  /** Staff: enter a code of the authenticator app first (POST /v1/admin/2fa/verify). */
  TWO_FACTOR_REQUIRED: 'TWO_FACTOR_REQUIRED',
  /** Wrong or already used code. */
  TWO_FACTOR_INVALID: 'TWO_FACTOR_INVALID',
  /** Another moderator is working on this case: `details.until`. */
  CASE_CLAIMED: 'CASE_CLAIMED',
  /** Appeals are reviewed by somebody else than the first decision. */
  APPEAL_NEEDS_OTHER_REVIEWER: 'APPEAL_NEEDS_OTHER_REVIEWER',
  /** There is no decision to appeal, or it was appealed before. */
  APPEAL_NOT_POSSIBLE: 'APPEAL_NOT_POSSIBLE',
  /**
   * Admins: the attribute (or an option to be removed) is required or in use. `details` has the
   * numbers (AttributeUsageSchema). Send `acknowledged` to do it anyway.
   */
  ATTRIBUTE_IN_USE: 'ATTRIBUTE_IN_USE',
  /** Access token expired: call POST /v1/auth/refresh, then retry. */
  ACCESS_TOKEN_EXPIRED: 'ACCESS_TOKEN_EXPIRED',
  /** Refresh token unknown, expired, revoked or reused. Sign in again. */
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',
  /** The account is suspended until `details.until`. */
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  /** The account, phone number or device is banned. */
  ACCOUNT_BANNED: 'ACCOUNT_BANNED',
  /** Unexpected server error. The requestId identifies it in the logs. */
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  /** A dependency is unavailable; retry later. */
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const ErrorCodeSchema = z.enum(Object.values(ERROR_CODES) as [ErrorCode, ...ErrorCode[]]);

/** One validation issue in `error.details` when `code` is VALIDATION_FAILED. */
export const ValidationIssueSchema = z.object({
  /** Dotted path to the offending field, e.g. `price.amountMinor`. Empty for the root. */
  path: z.string(),
  message: z.string(),
  /** Zod issue code, e.g. `invalid_type`, `too_small`. */
  code: z.string(),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;

/** Body of every non-2xx API response. */
export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: ErrorCodeSchema,
      message: z.string(),
      details: z.unknown().optional(),
      requestId: z.string(),
    }),
  })
  .meta({ id: 'ErrorResponse' });
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
