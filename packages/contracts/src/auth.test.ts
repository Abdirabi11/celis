import { describe, expect, it } from 'vitest';

import {
  OTP_CODE_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SEC,
  OtpRequestBodySchema,
  OtpVerifyBodySchema,
  RefreshBodySchema,
} from './auth.js';

const DEVICE = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';

describe('auth contracts', () => {
  it('pins the OTP rules from the blueprint (§2.5, §4.4)', () => {
    expect({ OTP_CODE_LENGTH, OTP_TTL_SEC, OTP_MAX_ATTEMPTS }).toEqual({
      OTP_CODE_LENGTH: 6,
      OTP_TTL_SEC: 300,
      OTP_MAX_ATTEMPTS: 5,
    });
  });

  it('defaults the OTP request to Somali over SMS', () => {
    expect(OtpRequestBodySchema.parse({ phone: '0612345678' })).toEqual({
      phone: '0612345678',
      locale: 'so',
      channel: 'sms',
    });
    expect(
      OtpRequestBodySchema.safeParse({ phone: '0612345678', channel: 'whatsapp' }).success,
    ).toBe(false);
    expect(OtpRequestBodySchema.safeParse({ phone: '0612345678', locale: 'fr' }).success).toBe(
      false,
    );
  });

  it('requires a 6-digit code, a device UUID and a platform to verify', () => {
    const valid = { phone: '0612345678', code: '012345', deviceId: DEVICE, platform: 'android' };
    expect(OtpVerifyBodySchema.parse(valid)).toEqual(valid);
    for (const code of ['12345', '1234567', 'abcdef', '12 345']) {
      expect(OtpVerifyBodySchema.safeParse({ ...valid, code }).success).toBe(false);
    }
    expect(OtpVerifyBodySchema.safeParse({ ...valid, deviceId: 'x' }).success).toBe(false);
    expect(OtpVerifyBodySchema.safeParse({ ...valid, platform: 'symbian' }).success).toBe(false);
  });

  it('bounds the refresh token', () => {
    expect(
      RefreshBodySchema.safeParse({ refreshToken: 'x'.repeat(43), deviceId: DEVICE }).success,
    ).toBe(true);
    expect(RefreshBodySchema.safeParse({ refreshToken: 'short', deviceId: DEVICE }).success).toBe(
      false,
    );
  });
});
