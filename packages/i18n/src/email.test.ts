import { describe, expect, it } from 'vitest';

import { magicLinkEmail } from './email.js';

import { LOCALES } from './index.js';

const url = 'https://celis.so/auth/email?a=1&b="x"#token=abc';

describe('magicLinkEmail', () => {
  it.each(LOCALES.flatMap((locale) => [[locale, 'login'] as const, [locale, 'link'] as const]))(
    '%s %s email has the link, the expiry and no leftover placeholders',
    (locale, purpose) => {
      const email = magicLinkEmail(locale, purpose, { url, ttlMinutes: 15 });
      expect(email.subject).toContain('Celis');
      expect(email.text).toContain(url);
      for (const body of [email.html, email.text]) {
        expect(body).toContain('15');
        expect(body).not.toMatch(/\{\w+\}/);
      }
    },
  );

  it('escapes the URL in HTML', () => {
    const { html } = magicLinkEmail('en', 'login', { url, ttlMinutes: 15 });
    expect(html).toContain('href="https://celis.so/auth/email?a=1&amp;b=&quot;x&quot;#token=abc"');
  });

  it('lays Arabic out right to left on every text block, and keeps the URL left to right', () => {
    const { html } = magicLinkEmail('ar', 'login', { url, ttlMinutes: 15 });
    expect(html).toContain('<html lang="ar" dir="rtl">');
    expect(html).not.toContain('text-align:left');
    expect(html.match(/dir="ltr"/g)).toHaveLength(1);
    expect(magicLinkEmail('so', 'login', { url, ttlMinutes: 15 }).html).not.toContain('rtl');
  });

  it('stays small for slow connections', () => {
    for (const locale of LOCALES) {
      const { html } = magicLinkEmail(locale, 'login', { url, ttlMinutes: 15 });
      expect(Buffer.byteLength(html)).toBeLessThan(5_000);
    }
  });
});
