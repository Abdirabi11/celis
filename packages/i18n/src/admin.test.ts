import { describe, expect, it } from 'vitest';

import { ADMIN_LOCALES, ADMIN_MESSAGES, isAdminLocale } from './admin.js';

type Tree = { [key: string]: string | Tree };
const flat = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]): [string, string][] =>
    typeof value === 'string' ? [[prefix + key, value]] : flat(value, `${prefix}${key}.`),
  );
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('admin messages', () => {
  const english = new Map(flat(ADMIN_MESSAGES.en));

  it.each(ADMIN_LOCALES)('%s has every text, with the same placeholders', (locale) => {
    const texts = flat(ADMIN_MESSAGES[locale]);
    expect(texts.map(([key]) => key)).toEqual([...english.keys()]);
    for (const [key, text] of texts) {
      expect(text.trim(), key).not.toBe('');
      expect(placeholders(text), key).toEqual(placeholders(english.get(key) ?? ''));
    }
  });

  it('knows its languages', () => {
    expect(isAdminLocale('so')).toBe(true);
    expect(isAdminLocale('ar')).toBe(false);
    expect(isAdminLocale(undefined)).toBe(false);
  });
});
