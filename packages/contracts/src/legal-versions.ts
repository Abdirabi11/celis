/**
 * Current versions of the legal documents (blueprint §1.6). Bump one when its
 * text changes: sign-ups must then accept the new version, and `/v1/me` shows
 * existing users' consent as not current until they accept again at sign-in.
 *
 * Apart from the schemas, so that the mobile app can have them without Zod.
 *
 * TODO(legal): both documents are still to be written and reviewed.
 */
export const LEGAL_VERSIONS = {
  termsVersion: '2026-12-28',
  privacyVersion: '2026-12-28',
} as const;
