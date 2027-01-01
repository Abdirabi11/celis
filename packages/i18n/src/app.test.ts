import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';

import { APP_MESSAGES } from './app.js';
import { LEGAL_DOCUMENTS } from './legal.js';

import { LOCALES } from './index.js';

type Tree = { [key: string]: string | Tree };
const flat = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]): [string, string][] =>
    typeof value === 'string' ? [[prefix + key, value]] : flat(value, `${prefix}${key}.`),
  );
/** Names of values and tags: `{phone}`, `{date, date, medium}`, `<link>`. */
const inputs = (text: string) => [...new Set(text.match(/\{\w+(?=[,}])|<\w+>/g) ?? [])].sort();

describe('app messages', () => {
  const somali = new Map(flat(APP_MESSAGES.so));

  it.each(LOCALES)('%s has every text, valid and with the same values', (locale) => {
    const texts = flat(APP_MESSAGES[locale]);
    expect(texts.map(([key]) => key)).toEqual([...somali.keys()]);
    for (const [key, text] of texts) {
      expect(text.trim(), key).not.toBe('');
      expect(() => new IntlMessageFormat(text, locale), key).not.toThrow();
      expect(inputs(text), key).toEqual(inputs(somali.get(key) ?? ''));
    }
  });

  it.each(LOCALES)('%s: texts that apps show without a formatter need none', (locale) => {
    // PLAIN_SECTIONS in apps/web/src/components/texts.tsx.
    const { actions, codes } = APP_MESSAGES[locale];
    for (const [key, text] of flat({ actions, codes })) {
      expect(new IntlMessageFormat(text, locale).format(), key).toBe(text);
    }
  });

  it('counts in Arabic', () => {
    const resend = new IntlMessageFormat(APP_MESSAGES.ar.login.resendIn, 'ar-u-nu-latn');
    expect([1, 2, 5, 30].map((seconds) => resend.format({ seconds }))).toEqual([
      'إرسال جديد بعد ثانية',
      'إرسال جديد بعد ثانيتين',
      'إرسال جديد بعد 5 ثوانٍ',
      'إرسال جديد بعد 30 ثانية',
    ]);
  });

  it('legal documents have the same sections in every language', () => {
    for (const document of Object.values(LEGAL_DOCUMENTS)) {
      for (const locale of LOCALES) {
        expect(document[locale].sections).toHaveLength(document.so.sections.length);
      }
    }
  });
});
