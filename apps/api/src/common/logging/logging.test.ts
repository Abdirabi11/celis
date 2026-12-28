import { Writable } from 'node:stream';

import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import { basePinoOptions } from './logger.config.js';
import {
  MASKED_EMAIL,
  MASKED_PHONE,
  maskPhoneNumbers,
  maskSensitiveText,
  REDACTED,
  sanitizeUrl,
} from './redact.js';
import { resolveRequestId } from './request-id.js';

function captureLogger() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      callback();
    },
  });
  const logger = pino(basePinoOptions({ logLevel: 'info' }), stream);
  return { logger, lines };
}

describe('maskPhoneNumbers', () => {
  it.each([
    '+252612345678',
    '00252612345678',
    '252612345678',
    '+252 61 234 5678',
    '+252-63-4123456',
    '0612345678',
    '612345678',
    '0771234567',
    '0907123456',
    '907123456',
    '+447911123456',
  ])('masks %s', (phone) => {
    expect(maskPhoneNumbers(`call ${phone} now`)).toBe(`call ${MASKED_PHONE} now`);
  });

  it.each([
    'listing 0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d',
    'price 150000 USD',
    'took 123ms',
    'year 2026',
  ])('leaves non-phone text alone: %s', (text) => {
    expect(maskPhoneNumbers(text)).toBe(text);
  });
});

describe('maskSensitiveText', () => {
  it('masks email addresses', () => {
    expect(maskSensitiveText('mail to Ayaan.x+celis@mail.example.com, failed')).toBe(
      `mail to ${MASKED_EMAIL}, failed`,
    );
  });

  it('leaves package paths in stack traces alone', () => {
    const line = 'at node_modules/.pnpm/pino@10.4.0/node_modules/@nestjs/core/router.js:12:3';
    expect(maskSensitiveText(line)).toBe(line);
  });
});

describe('sanitizeUrl', () => {
  it('blanks sensitive query params and masks phones in paths', () => {
    expect(sanitizeUrl('/v1/auth/otp?phone=%2B252612345678&otp=123456&lang=so')).toBe(
      `/v1/auth/otp?phone=${REDACTED}&otp=${REDACTED}&lang=so`,
    );
    expect(sanitizeUrl('/v1/users/by-phone/252612345678')).toBe(
      `/v1/users/by-phone/${MASKED_PHONE}`,
    );
    expect(sanitizeUrl('/v1/listings?city=mogadishu')).toBe('/v1/listings?city=mogadishu');
  });
});

describe('logger redaction', () => {
  it('redacts authorization headers, phone numbers and OTP codes in log objects', () => {
    const { logger, lines } = captureLogger();
    logger.info(
      {
        req: {
          headers: { authorization: 'Bearer secret.jwt', cookie: 'sid=abc', 'user-agent': 'ua' },
        },
        phone: '+252612345678',
        otp: '123456',
        user: { phoneE164: '+252612345678', name: 'Amina' },
        body: { request: { otpCode: '9999' } },
      },
      'otp requested',
    );
    const line = lines[0] ?? {};
    expect(line).toMatchObject({
      req: { headers: { authorization: REDACTED, cookie: REDACTED, 'user-agent': 'ua' } },
      phone: REDACTED,
      otp: REDACTED,
      user: { phoneE164: REDACTED, name: 'Amina' },
      body: { request: { otpCode: REDACTED } },
    });
    expect(JSON.stringify(line)).not.toMatch(/secret\.jwt|612345678|123456|9999/);
  });

  it('masks phone numbers that appear inside message strings', () => {
    const { logger, lines } = captureLogger();
    logger.warn('SMS to +252612345678 failed');
    expect(lines[0]?.msg).toBe(`SMS to ${MASKED_PHONE} failed`);
  });
});

describe('error serialisation', () => {
  it('masks phone numbers in the message, stack, cause and properties of logged errors', () => {
    const { logger, lines } = captureLogger();
    const error = Object.assign(
      new Error('Key (value_normalized)=(+252612345678) already exists', {
        cause: new Error('insert failed for 0634123456'),
      }),
      { meta: { target: ['+252907123456'] }, code: 'P2002' },
    );
    logger.error({ err: error }, 'query failed');
    const line = JSON.stringify(lines[0]);
    expect(line).not.toMatch(/612345678|634123456|907123456/);
    expect(lines[0]?.err).toMatchObject({
      type: 'Error',
      code: 'P2002',
      meta: { target: [MASKED_PHONE] },
    });
    expect(line).toContain('logging.test.ts');
  });
});

describe('resolveRequestId', () => {
  it('reuses a safe incoming ID', () => {
    expect(resolveRequestId('0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d')).toBe(
      '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d',
    );
    expect(resolveRequestId(['abcdefgh-1', 'other'])).toBe('abcdefgh-1');
  });

  it.each([
    undefined,
    '',
    'short',
    'has spaces in it',
    'x'.repeat(129),
    '<script>alert(1)</script>',
  ])('generates a UUID instead of %j', (header) => {
    expect(resolveRequestId(header)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
