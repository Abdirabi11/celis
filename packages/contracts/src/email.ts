import { z } from 'zod';

/**
 * An email address as typed, normalised to trimmed lower case. Dots and "+tags"
 * are kept: their meaning differs per provider, so they are different identities.
 */
export const EmailInputSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Masked for UIs and support tools: a•••@example.com. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '•••';
  // One whole character, even if it is a surrogate pair.
  return `${String.fromCodePoint(email.codePointAt(0) ?? 0)}•••${email.slice(at)}`;
}
