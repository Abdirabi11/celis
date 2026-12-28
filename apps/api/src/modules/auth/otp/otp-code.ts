import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

import { OTP_CODE_LENGTH, OTP_MAX_ATTEMPTS } from '@celis/contracts';

/** A cryptographically random, zero-padded 6-digit code (000000–999999, uniform). */
export function generateOtpCode(random: (max: number) => number = randomInt): string {
  return String(random(10 ** OTP_CODE_LENGTH)).padStart(OTP_CODE_LENGTH, '0');
}

/**
 * HMAC-SHA256(secret, "<e164>:<code>") as hex. Binding the phone number means a
 * hash leaked for one number is useless for any other, and the server secret
 * stops offline brute force of the 10^6 code space from a database dump.
 */
export function hashOtpCode(secret: string, phoneE164: string, code: string): string {
  return createHmac('sha256', secret).update(`${phoneE164}:${code}`).digest('hex');
}

/** Constant-time comparison of a submitted code with the stored hash. */
export function otpCodeMatches(
  secret: string,
  phoneE164: string,
  code: string,
  storedHash: string,
): boolean {
  const expected = Buffer.from(storedHash, 'hex');
  const actual = Buffer.from(hashOtpCode(secret, phoneE164, code), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface OtpRecordState {
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

export type OtpState = 'usable' | 'expired' | 'consumed' | 'attempts_exceeded';

/** Whether a stored OTP request can still be tried. Order matters: consumed, then exhausted, then expired. */
export function otpState(record: OtpRecordState, now: Date): OtpState {
  if (record.consumedAt) return 'consumed';
  if (record.attempts >= OTP_MAX_ATTEMPTS) return 'attempts_exceeded';
  if (record.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'usable';
}

/** Tries left after `attemptsUsed` wrong codes. */
export function attemptsRemaining(attemptsUsed: number): number {
  return Math.max(0, OTP_MAX_ATTEMPTS - attemptsUsed);
}
