import { describe, expect, it } from 'vitest';

import { SAFETY_TIPS, safetyTips, whatsappUrl } from './contact.js';

import { LOCALES } from './index.js';

describe('safety tips', () => {
  it.each(LOCALES)('has all four in %s, in the same order', (locale) => {
    const tips = safetyTips(locale);
    expect(tips.map((tip) => tip.id)).toEqual(Object.keys(SAFETY_TIPS));
    expect(tips.every((tip) => tip.text.length > 10)).toBe(true);
  });
});

describe('whatsappUrl', () => {
  it.each(LOCALES)('contains number, title and link in %s', (locale) => {
    const listing = { title: 'TV 50% & "new" {url} #1', url: 'https://celis.test/listings/1' };
    const url = new URL(whatsappUrl('+252611234567', locale, listing));
    expect(url.origin + url.pathname).toBe('https://wa.me/252611234567');
    const text = url.searchParams.get('text') ?? '';
    expect(text).toContain(listing.title);
    expect(text.split('\n')[1]).toBe(listing.url);
  });
});
