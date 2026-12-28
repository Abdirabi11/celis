import type { BannedTermAction } from '../../../generated/prisma/client.js';

export interface Term {
  pattern: string;
  action: BannedTermAction;
}

export type TermMatcher = (text: string) => Term[];

function normalize(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase('en').replace(/\s+/g, ' ');
}

/**
 * Finds terms as whole words, ignoring case, in any script. `\\b` only knows
 * ASCII, so word edges are "no letter, mark or digit next to it".
 */
export function createTermMatcher(terms: readonly Term[]): TermMatcher {
  const compiled = terms.map((term) => {
    const escaped = normalize(term.pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return {
      term,
      regex: new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escaped}(?![\\p{L}\\p{M}\\p{N}])`, 'u'),
    };
  });
  return (text) => {
    const normalized = normalize(text);
    return compiled.filter(({ regex }) => regex.test(normalized)).map(({ term }) => term);
  };
}
