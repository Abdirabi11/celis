import type { Locale } from '@celis/i18n/locales';

type Category = Intl.LDMLPluralRule;

/** The CLDR rules of our three languages, for whole numbers and fractions. */
export function pluralCategory(locale: Locale, count: number): Category {
  const n = Math.abs(count);
  if (locale !== 'ar') return n === 1 ? 'one' : 'other';
  if (!Number.isInteger(n)) return 'other';
  if (n === 0) return 'zero';
  if (n === 1) return 'one';
  if (n === 2) return 'two';
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return 'few';
  return rest >= 11 ? 'many' : 'other';
}

/**
 * Hermes does not have `Intl.PluralRules` in every version and on every platform, and texts like
 * "3 photos" need it. The usual polyfill is large and brings all languages; this is ours only.
 */
export function installPluralRules(intl: { PluralRules?: unknown } = Intl) {
  if (intl.PluralRules) return;
  intl.PluralRules = class {
    private readonly locale: Locale;

    constructor(locales?: string | string[]) {
      const [language] = ([locales].flat()[0] ?? 'so').split('-');
      this.locale = language === 'ar' || language === 'en' ? language : 'so';
    }

    select(count: number): Category {
      return pluralCategory(this.locale, count);
    }
  };
}
