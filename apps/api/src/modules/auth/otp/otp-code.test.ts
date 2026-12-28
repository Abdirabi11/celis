import { describe, expect, it } from 'vitest';

import {
  attemptsRemaining,
  generateOtpCode,
  hashOtpCode,
  otpCodeMatches,
  otpState,
} from './otp-code.js';

const SECRET = 'a-test-secret-that-is-long-enough-32';
const PHONE = '+252612345678';

describe('generateOtpCode', () => {
  it('always returns exactly 6 digits, zero-padded', () => {
    expect(generateOtpCode(() => 0)).toBe('000000');
    expect(generateOtpCode(() => 42)).toBe('000042');
    expect(generateOtpCode(() => 999_999)).toBe('999999');
    for (let i = 0; i < 1000; i++) expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });

  it('draws from the full 10^6 range', () => {
    let max = 0;
    generateOtpCode((bound) => {
      max = bound;
      return 0;
    });
    expect(max).toBe(1_000_000);
  });

  it('is not predictable from one call to the next', () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateOtpCode()));
    expect(codes.size).toBeGreaterThan(190);
  });
});

describe('hashOtpCode / otpCodeMatches', () => {
  const hash = hashOtpCode(SECRET, PHONE, '123456');

  it('is a deterministic 64-char hex HMAC that never contains the code', () => {
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashOtpCode(SECRET, PHONE, '123456')).toBe(hash);
    expect(hash).not.toContain('123456');
  });

  it('matches only the same code, number and secret', () => {
    expect(otpCodeMatches(SECRET, PHONE, '123456', hash)).toBe(true);
    expect(otpCodeMatches(SECRET, PHONE, '123457', hash)).toBe(false);
    expect(otpCodeMatches(SECRET, '+252612345679', '123456', hash)).toBe(false);
    expect(otpCodeMatches(`${SECRET}x`, PHONE, '123456', hash)).toBe(false);
  });

  it('rejects malformed stored hashes without throwing', () => {
    expect(otpCodeMatches(SECRET, PHONE, '123456', 'abc')).toBe(false);
    expect(otpCodeMatches(SECRET, PHONE, '123456', '')).toBe(false);
  });
});

describe('otpState', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const later = new Date(now.getTime() + 300_000);
  const base = { attempts: 0, expiresAt: later, consumedAt: null };

  it('is usable within the TTL with attempts left', () => {
    expect(otpState(base, now)).toBe('usable');
    expect(otpState({ ...base, attempts: 4 }, now)).toBe('usable');
  });

  it('expires at the TTL boundary', () => {
    expect(otpState(base, new Date(later.getTime() - 1))).toBe('usable');
    expect(otpState(base, later)).toBe('expired');
  });

  it('is exhausted after 5 attempts', () => {
    expect(otpState({ ...base, attempts: 5 }, now)).toBe('attempts_exceeded');
  });

  it('can be used only once', () => {
    expect(otpState({ ...base, consumedAt: now }, now)).toBe('consumed');
    // Consumed wins over expired and exhausted.
    expect(otpState({ attempts: 5, expiresAt: now, consumedAt: now }, later)).toBe('consumed');
  });

  it('counts attempts remaining', () => {
    expect([0, 1, 4, 5, 9].map(attemptsRemaining)).toEqual([5, 4, 1, 0, 0]);
  });
});
