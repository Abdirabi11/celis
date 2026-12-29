import { z } from 'zod';

/**
 * Current versions of the legal documents (blueprint §1.6). Bump one when its
 * text changes: sign-ups must then accept the new version, and `/v1/me` shows
 * existing users' consent as not current until they accept again at sign-in.
 *
 * TODO(legal): both documents are still to be written and reviewed.
 */
export const LEGAL_VERSIONS = {
  termsVersion: '2026-12-28',
  privacyVersion: '2026-12-28',
} as const;

const VersionSchema = z.string().trim().min(1).max(32);

/** The document versions the user accepted on screen. */
export const ConsentSchema = z
  .strictObject({ termsVersion: VersionSchema, privacyVersion: VersionSchema })
  .meta({ id: 'Consent' });
export type Consent = z.infer<typeof ConsentSchema>;

export function isCurrentConsent(
  consent: { termsVersion: string | null; privacyVersion: string | null } | undefined,
): boolean {
  return (
    consent?.termsVersion === LEGAL_VERSIONS.termsVersion &&
    consent.privacyVersion === LEGAL_VERSIONS.privacyVersion
  );
}
