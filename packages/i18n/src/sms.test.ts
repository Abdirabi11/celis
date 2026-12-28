import { describe, expect, it } from 'vitest';

import { formatMessage, otpSmsText, SMS_MESSAGES } from './sms.js';

import { LOCALES } from './index.js';

describe('SMS copy', () => {
  it.each(LOCALES)('%s OTP text has the app name, the code and the TTL', (locale) => {
    const text = otpSmsText(locale, '042917', 5);
    expect(text.startsWith('Celis')).toBe(true);
    expect(text).toContain('042917');
    expect(text).toContain('5');
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it('tells people never to share the code', () => {
    expect(otpSmsText('en', '000000', 5)).toContain('Never share this code');
    expect(otpSmsText('so', '000000', 5)).toContain('cidna ha la wadaagin');
    expect(otpSmsText('ar', '000000', 5)).toContain('لا تشارك هذا الرمز');
  });

  it('fits one SMS segment (160 GSM-7 / 70 UCS-2 characters, with a 6-digit code)', () => {
    expect(otpSmsText('en', '000000', 5).length).toBeLessThanOrEqual(160);
    expect(otpSmsText('so', '000000', 5).length).toBeLessThanOrEqual(160);
    // Arabic needs two UCS-2 segments at most.
    expect(otpSmsText('ar', '000000', 5).length).toBeLessThanOrEqual(134);
  });

  it('has every message in every locale', () => {
    for (const messages of Object.values(SMS_MESSAGES)) {
      expect(Object.keys(messages).sort()).toEqual([...LOCALES].sort());
    }
  });

  it('fails loudly on a missing placeholder value', () => {
    expect(formatMessage('Hi {name}', { name: 'Hodan' })).toBe('Hi Hodan');
    expect(() => formatMessage('Hi {name}', {})).toThrow('{name}');
  });
});
