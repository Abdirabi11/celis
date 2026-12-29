import { compileRestrictedRegex } from './restricted-regex.js';

import type { BannedTermAction, BannedTermKind } from '../../../generated/prisma/client.js';

export interface Term {
  kind: BannedTermKind;
  pattern: string;
  action: BannedTermAction;
}

export type TermMatcher = (text: string) => Term[];

export function normalizeText(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase('en').replace(/\s+/g, ' ');
}

/**
 * Finds terms as whole words, ignoring case, in any script. `\\b` only knows
 * ASCII, so word edges are "no letter, mark or digit next to it".
 */
export function createTermMatcher(terms: readonly Term[]): TermMatcher {
  const compiled = terms.flatMap((term) => {
    const source = sourceOf(term);
    if (source === null) return [];
    return {
      term,
      regex: new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${source})(?![\\p{L}\\p{M}\\p{N}])`, 'u'),
    };
  });
  return (text) => {
    const normalized = normalizeText(text);
    return compiled.filter(({ regex }) => regex.test(normalized)).map(({ term }) => term);
  };
}

/** null: a pattern that the API would not accept. Checked again here because it could be edited by hand. */
function sourceOf(term: Term): string | null {
  if (term.kind === 'literal') {
    return normalizeText(term.pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  const result = compileRestrictedRegex(term.pattern);
  return result.ok ? result.source : null;
}
