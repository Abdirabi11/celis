import { z } from 'zod';

import { LEGAL_VERSIONS } from './legal-versions.js';

export { LEGAL_VERSIONS };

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
