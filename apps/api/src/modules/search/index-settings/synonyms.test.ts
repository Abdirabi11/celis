import { describe, expect, it } from 'vitest';

import { buildSynonyms, SYNONYM_GROUPS } from './synonyms.js';

describe('synonyms', () => {
  it('connects Somali, English and Arabic both ways', () => {
    const synonyms = buildSynonyms();
    expect(synonyms.taleefan).toEqual(expect.arrayContaining(['phone', 'هاتف']));
    expect(synonyms.phone).toEqual(expect.arrayContaining(['taleefan', 'هاتف']));
    expect(synonyms['هاتف']).toEqual(expect.arrayContaining(['taleefan', 'phone']));
    expect(synonyms.phone).not.toContain('phone');
  });

  it('joins groups that share a word', () => {
    expect(
      buildSynonyms([
        ['a', 'b'],
        ['a', 'c'],
      ]).a,
    ).toEqual(['b', 'c']);
  });

  it('has clean groups: lower case, no repeats, at least one word per script', () => {
    for (const group of SYNONYM_GROUPS) {
      expect(new Set(group).size, group.join()).toBe(group.length);
      expect(
        group.every((word) => word === word.trim().toLowerCase()),
        group.join(),
      ).toBe(true);
      expect(
        group.some((word) => /\p{Script=Arabic}/u.test(word)),
        group.join(),
      ).toBe(true);
      expect(
        group.some((word) => /[a-z]/.test(word)),
        group.join(),
      ).toBe(true);
    }
  });
});
