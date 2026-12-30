import { describe, expect, it } from 'vitest';

import { DisplayNameSchema, UpdateMeBodySchema } from './account.js';
import { EmailVerifyBodySchema, MagicLinkRequestBodySchema } from './auth.js';
import { isCurrentConsent, LEGAL_VERSIONS } from './consent.js';
import { EmailInputSchema, maskEmail } from './email.js';

describe('DisplayNameSchema', () => {
  it.each([
    ['  Hodan   Cali ', 'Hodan Cali'],
    ['محمد علي', 'محمد علي'],
    ['Jo', 'Jo'],
    ['x'.repeat(40), 'x'.repeat(40)],
    ['Line\nBreak', 'Line Break'],
  ])('accepts %j as %j', (input, expected) => {
    expect(DisplayNameSchema.parse(input)).toBe(expected);
  });

  it.each(['', ' a ', 'x'.repeat(41), '12345', '••', 'Ali\u202Ecba', 'Ali\u0000x', 'Al\u200Bi'])(
    'rejects %j',
    (input) => {
      expect(DisplayNameSchema.safeParse(input).success).toBe(false);
    },
  );
});

describe('UpdateMeBodySchema', () => {
  it('needs at least one known field; null clears nullable fields only', () => {
    expect(UpdateMeBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateMeBodySchema.safeParse({ role: 'admin' }).success).toBe(false);
    expect(UpdateMeBodySchema.parse({ defaultCityId: null })).toEqual({ defaultCityId: null });
    expect(UpdateMeBodySchema.safeParse({ displayName: null }).success).toBe(false);
  });
});

describe('email', () => {
  it('normalises case and spaces but keeps dots and tags', () => {
    expect(EmailInputSchema.parse('  Ayaan.X+celis@Example.COM ')).toBe(
      'ayaan.x+celis@example.com',
    );
    expect(EmailInputSchema.safeParse('not-an-email').success).toBe(false);
    expect(EmailInputSchema.safeParse(`${'a'.repeat(250)}@example.com`).success).toBe(false);
    expect(MagicLinkRequestBodySchema.parse({ email: 'A@b.so' })).toEqual({
      email: 'a@b.so',
      locale: 'so',
      app: 'web',
    });
  });

  it('masks everything but the first character and the domain', () => {
    expect(maskEmail('ayaan@example.com')).toBe('a•••@example.com');
    expect(maskEmail('nonsense')).toBe('•••');
  });

  it('only accepts well-formed link tokens', () => {
    const body = { deviceId: '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d', platform: 'web' };
    expect(EmailVerifyBodySchema.safeParse({ ...body, token: 'a'.repeat(64) }).success).toBe(true);
    expect(EmailVerifyBodySchema.safeParse({ ...body, token: 'a'.repeat(63) }).success).toBe(false);
  });
});

describe('consent', () => {
  it('is current only when both versions match', () => {
    expect(isCurrentConsent(LEGAL_VERSIONS)).toBe(true);
    expect(isCurrentConsent({ ...LEGAL_VERSIONS, privacyVersion: 'old' })).toBe(false);
    expect(isCurrentConsent({ termsVersion: null, privacyVersion: null })).toBe(false);
    expect(isCurrentConsent(undefined)).toBe(false);
  });
});
