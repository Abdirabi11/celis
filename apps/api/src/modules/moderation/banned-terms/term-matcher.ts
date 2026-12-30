import { compileRestrictedRegex } from './restricted-regex.js';

import type { BannedTermAction, BannedTermKind } from '../../../generated/prisma/client.js';

export interface Term {
  kind: BannedTermKind;
  pattern: string;
  action: BannedTermAction;
}

export type TermMatcher = (text: string) => Term[];

export interface TermPosition {
  term: Term;
  start: number;
  end: number;
}
/** Where the terms are, for showing them to a moderator. */
export type TermLocator = (text: string) => TermPosition[];

export function normalizeText(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase('en').replace(/\s+/g, ' ');
}

/**
 * Finds terms as whole words, ignoring case, in any script. `\\b` only knows
 * ASCII, so word edges are "no letter, mark or digit next to it".
 */
export function createTermMatcher(terms: readonly Term[]): TermMatcher {
  const compiled = compile(terms, 'u');
  return (text) => {
    const normalized = normalizeText(text);
    return compiled.filter(({ regex }) => regex.test(normalized)).map(({ term }) => term);
  };
}

/** Finds the same as `createTermMatcher`, with positions in the text as it is stored. */
export function createTermLocator(terms: readonly Term[]): TermLocator {
  const compiled = compile(terms, 'gu');
  return (text) => {
    const { normalized, offsets } = normalizeWithOffsets(text);
    return compiled
      .flatMap(({ term, regex }) =>
        [...normalized.matchAll(regex)].map(({ index, 0: match }) => ({
          term,
          start: offsets[index] ?? 0,
          end: offsets[index + match.length] ?? text.length,
        })),
      )
      .sort((a, b) => a.start - b.start || b.end - a.end);
  };
}

function compile(terms: readonly Term[], flags: string): { term: Term; regex: RegExp }[] {
  return terms.flatMap((term) => {
    const source = sourceOf(term);
    if (source === null) return [];
    return {
      term,
      regex: new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${source})(?![\\p{L}\\p{M}\\p{N}])`, flags),
    };
  });
}

/** normalizeText, and for each position in the result the one in `text`. Listings are stored in NFC. */
function normalizeWithOffsets(text: string): { normalized: string; offsets: number[] } {
  let normalized = '';
  const offsets: number[] = [];
  for (const { index, 0: part } of text.matchAll(/\s+|\S/gu)) {
    const piece = /^\s/.test(part) ? ' ' : part.toLocaleLowerCase('en');
    // Lower case can be longer than upper case: "İ".
    for (let i = 0; i < piece.length; i++) offsets.push(index);
    normalized += piece;
  }
  offsets.push(text.length);
  return { normalized, offsets };
}

/** null: a pattern that the API would not accept. Checked again here because it could be edited by hand. */
function sourceOf(term: Term): string | null {
  if (term.kind === 'literal') {
    return normalizeText(term.pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  const result = compileRestrictedRegex(term.pattern);
  return result.ok ? result.source : null;
}
