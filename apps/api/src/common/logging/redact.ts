/**
 * Log redaction. Two layers:
 * 1. Structured paths ({@link REDACT_PATHS}): pino replaces these values with
 *    "[REDACTED]" wherever they appear in a log object (top level, one or two levels deep).
 * 2. Free text ({@link maskSensitiveText}): phone numbers in messages and URLs are
 *    and email addresses are masked, and sensitive query parameters are blanked.
 */

export const REDACTED = '[REDACTED]';
export const MASKED_PHONE = '[PHONE]';
export const MASKED_EMAIL = '[EMAIL]';

/** Field names whose values must never reach the logs. */
const SENSITIVE_FIELDS = [
  'authorization',
  'cookie',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'otp',
  'otpCode',
  'phone',
  'phoneNumber',
  'phoneE164',
  'msisdn',
  'email',
] as const;

export const REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-otp"]',
  'res.headers["set-cookie"]',
  ...SENSITIVE_FIELDS.flatMap((field) => [field, `*.${field}`, `*.*.${field}`]),
];

/** Query-string parameters blanked in logged URLs. */
const SENSITIVE_QUERY_PARAMS = new Set([
  'token',
  'otp',
  'code',
  'phone',
  'msisdn',
  'email',
  'access_token',
  'refresh_token',
]);

/**
 * Somali phone numbers: international (+252 / 00252 / 252 followed by 7–9 digits,
 * optional spaces or dashes) and local mobile formats (06x / 07x / 090 and 7 more digits,
 * with or without the leading 0). Also any other "+" international number (ALLOW_INTL_OTP).
 */
const PHONE_PATTERN =
  /(?<![\d+])(?:(?:\+|00)?252[\s-]?\d(?:[\s-]?\d){6,8}|0?(?:[67]\d|90)(?:[\s-]?\d){7}|\+[1-9](?:[\s-]?\d){7,14})(?!\d)/g;

export function maskPhoneNumbers(text: string): string {
  return text.replace(PHONE_PATTERN, MASKED_PHONE);
}

const EMAIL_PATTERN =
  /[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,8}\.[A-Za-z]{2,24}/g;

/** Masks phone numbers and blanks sensitive query parameters in a URL path + query. */
export function sanitizeUrl(url: string): string {
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return maskSensitiveText(url);
  const path = url.slice(0, queryStart);
  const params = new URLSearchParams(url.slice(queryStart + 1));
  for (const key of [...params.keys()]) {
    if (SENSITIVE_QUERY_PARAMS.has(key.toLowerCase())) params.set(key, REDACTED);
  }
  const query = params.toString().replaceAll(encodeURIComponent(REDACTED), REDACTED);
  return `${maskSensitiveText(path)}?${maskSensitiveText(query)}`;
}

/** Applied to every log message string. */
export function maskSensitiveText(text: string): string {
  return maskPhoneNumbers(text.replace(EMAIL_PATTERN, MASKED_EMAIL));
}

/** Error properties nested deeper than this are dropped rather than logged unmasked. */
const MAX_MASK_DEPTH = 5;

/**
 * Masks every string inside a serialised error. Database and provider errors
 * can quote the offending value (a phone number) in the message, stack or
 * extra properties, which path-based redaction cannot see.
 */
export function maskDeep(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return maskSensitiveText(value);
  if (typeof value !== 'object' || value === null || value instanceof Date) return value;
  if (depth >= MAX_MASK_DEPTH) return '[Truncated]';
  if (Array.isArray(value)) return value.map((item: unknown) => maskDeep(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, maskDeep(item, depth + 1)]),
  );
}
