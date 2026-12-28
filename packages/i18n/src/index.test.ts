import { describe, expect, it } from 'vitest';

import { DEFAULT_LOCALE, isLocale, LOCALES, textDirection } from './index.js';

describe('@celis/i18n', () => {
  it('supports so, en and ar with Somali as default', () => {
    expect(LOCALES).toEqual(['so', 'en', 'ar']);
    expect(DEFAULT_LOCALE).toBe('so');
  });

  it('marks only Arabic as right-to-left', () => {
    expect(textDirection('ar')).toBe('rtl');
    expect(textDirection('so')).toBe('ltr');
    expect(textDirection('en')).toBe('ltr');
  });

  it('narrows unknown strings to locales', () => {
    expect(isLocale('so')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });
});
