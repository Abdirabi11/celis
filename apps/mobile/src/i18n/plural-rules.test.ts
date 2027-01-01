import { LOCALES } from '@celis/i18n/locales';

import { installPluralRules, pluralCategory } from './plural-rules';

const numbers = [...Array.from({ length: 1201 }, (_, index) => index), -1, -3, 0.5, 1.5, 2.5, 11.1];

test.each(LOCALES)('agrees with Node about %s', (locale) => {
  const rules = new Intl.PluralRules(locale);
  for (const number of numbers) {
    expect([number, pluralCategory(locale, number)]).toEqual([number, rules.select(number)]);
  }
});

test('fills in only what is missing', () => {
  const own = { PluralRules: Intl.PluralRules };
  const before = own.PluralRules;
  installPluralRules(own);
  expect(own.PluralRules).toBe(before);

  const missing: { PluralRules?: typeof Intl.PluralRules } = {};
  installPluralRules(missing);
  const Rules = missing.PluralRules;
  expect(Rules && new Rules('ar-SO').select(3)).toBe('few');
  expect(Rules && new Rules(['so']).select(1)).toBe('one');
});
