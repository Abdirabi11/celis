import { ERROR_CODES } from '@celis/contracts';
import type { ErrorCode } from '@celis/contracts';

/** Default HTTP status for each error code. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  BAD_REQUEST: 400,
  INVALID_DEVICE_ID: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  DEVICE_ID_REQUIRED: 400,
  PHONE_NOT_SUPPORTED: 400,
  OTP_INVALID: 400,
  OTP_EXPIRED: 400,
  OTP_ATTEMPTS_EXCEEDED: 400,
  OTP_DELIVERY_FAILED: 503,
  MAGIC_LINK_INVALID: 400,
  EMAIL_DELIVERY_FAILED: 503,
  CONSENT_REQUIRED: 400,
  IDENTITY_IN_USE: 409,
  IDENTITY_ALREADY_LINKED: 409,
  DISPLAY_NAME_NOT_ALLOWED: 400,
  MEDIA_NOT_UPLOADED: 409,
  MEDIA_SIZE_MISMATCH: 409,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_KEY_REUSED: 409,
  IDEMPOTENCY_IN_PROGRESS: 409,
  LISTING_STATE_INVALID: 409,
  DUPLICATE_LISTING: 409,
  LISTING_LIMIT_REACHED: 409,
  RENEWAL_LIMIT_REACHED: 409,
  BUMP_TOO_SOON: 409,
  PHONE_REQUIRED: 403,
  POSTING_RESTRICTED: 403,
  SELF_ACTION_NOT_ALLOWED: 403,
  USER_BLOCKED: 403,
  CONTACT_UNAVAILABLE: 409,
  SAVED_SEARCH_LIMIT_REACHED: 409,
  TWO_FACTOR_REQUIRED: 403,
  TWO_FACTOR_INVALID: 400,
  CASE_CLAIMED: 409,
  APPEAL_NEEDS_OTHER_REVIEWER: 403,
  APPEAL_NOT_POSSIBLE: 409,
  ATTRIBUTE_IN_USE: 409,
  ACCESS_TOKEN_EXPIRED: 401,
  REFRESH_TOKEN_INVALID: 401,
  ACCOUNT_SUSPENDED: 403,
  ACCOUNT_BANNED: 403,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
};

export interface AppErrorOptions {
  details?: unknown;
  /** Extra response headers, e.g. Retry-After. */
  headers?: Record<string, string>;
  cause?: unknown;
}

/**
 * The one error type application code throws. The global exception filter
 * turns it into `{ error: { code, message, details?, requestId } }`.
 *
 * `message` is shown to API clients: keep it short and free of personal data.
 */
export class AppError extends Error {
  readonly status: number;
  readonly details: unknown;
  readonly headers: Record<string, string>;

  constructor(
    readonly code: ErrorCode,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.status = ERROR_STATUS[code];
    this.details = options.details;
    this.headers = options.headers ?? {};
  }
}

/** Maps an HTTP status (from Nest/Fastify errors) to the closest stable code. */
export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ERROR_CODES.BAD_REQUEST;
    case 401:
      return ERROR_CODES.UNAUTHENTICATED;
    case 403:
      return ERROR_CODES.FORBIDDEN;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 405:
      return ERROR_CODES.METHOD_NOT_ALLOWED;
    case 409:
      return ERROR_CODES.CONFLICT;
    case 413:
      return ERROR_CODES.PAYLOAD_TOO_LARGE;
    case 415:
      return ERROR_CODES.UNSUPPORTED_MEDIA_TYPE;
    case 429:
      return ERROR_CODES.RATE_LIMITED;
    case 503:
      return ERROR_CODES.SERVICE_UNAVAILABLE;
    default:
      return status >= 400 && status < 500 ? ERROR_CODES.BAD_REQUEST : ERROR_CODES.INTERNAL_ERROR;
  }
}
