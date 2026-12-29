import { describe, expect, it } from 'vitest';

import {
  base32,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  matchTotp,
  otpauthUrl,
  totpCode,
  totpStep,
} from './totp.js';

const SECRET = Buffer.from('12345678901234567890');
const at = (seconds: number) => new Date(seconds * 1000);

describe('totpCode', () => {
  // RFC 6238, appendix B (SHA-1), last 6 digits.
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_111_111_111, '050471'],
    [1_234_567_890, '005924'],
    [2_000_000_000, '279037'],
    [20_000_000_000, '353130'],
  ])('at second %d is %s', (seconds, code) => {
    expect(totpCode(SECRET, totpStep(at(seconds)))).toBe(code);
  });
});

describe('matchTotp', () => {
  const now = at(1_234_567_890);
  const step = totpStep(now);

  it('accepts one step of clock difference', () => {
    const found = [-2, -1, 0, 1, 2].map((d) =>
      matchTotp(SECRET, totpCode(SECRET, step + d), now, 0),
    );
    expect(found).toEqual([null, step - 1, step, step + 1, null]);
  });

  it('accepts no code twice, and none from before the last one', () => {
    expect(matchTotp(SECRET, totpCode(SECRET, step), now, step)).toBeNull();
    expect(matchTotp(SECRET, totpCode(SECRET, step - 1), now, step)).toBeNull();
    expect(matchTotp(SECRET, totpCode(SECRET, step + 1), now, step)).toBe(step + 1);
  });

  it.each(['', '12345', '1234567', 'abcdef'])('refuses %j', (code) => {
    expect(matchTotp(SECRET, code, now, 0)).toBeNull();
  });
});

it('encodes base32 like RFC 4648', () => {
  expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  expect(base32(SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  expect(otpauthUrl(SECRET, 'a b')).toBe(
    'otpauth://totp/Celis%3Aa%20b?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Celis',
  );
});

describe('encryption', () => {
  const key = Buffer.alloc(32, 1);

  it('gives the secret back, and looks different every time', () => {
    const secret = generateTotpSecret();
    const stored = encryptSecret(secret, key, 'u1');
    expect(decryptSecret(stored, key, 'u1')).toEqual(secret);
    expect(encryptSecret(secret, key, 'u1')).not.toBe(stored);
  });

  it('fails for another user, another key or changed data', () => {
    const stored = encryptSecret(SECRET, key, 'u1');
    expect(() => decryptSecret(stored, key, 'u2')).toThrow();
    expect(() => decryptSecret(stored, Buffer.alloc(32, 2), 'u1')).toThrow();
    expect(() => decryptSecret(`${stored.slice(0, -2)}AA`, key, 'u1')).toThrow();
    expect(() => decryptSecret('plain', key, 'u1')).toThrow();
  });
});
