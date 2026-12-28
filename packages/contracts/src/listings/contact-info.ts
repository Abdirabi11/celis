/** Contact details people type into listings. Contact must go through the app (blueprint §4.2). */
export type ContactInfoKind = 'email' | 'link' | 'phone';

/** Arabic-Indic, Persian and full-width digits → ASCII, one for one, so positions stay the same. */
function asciiDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (digit) =>
      String((digit.codePointAt(0) ?? 0) & 0xf),
    )
    .replace(/\uFF0B/g, '+');
}

/** Up to three separators between two digits: "061 234-5678", "0.6.1.2…", "(061) 2345678". */
const SEP = '[ \\t\\u00A0().\\-\\u2010-\\u2015_/*]{0,3}';

const PATTERNS: readonly [ContactInfoKind, RegExp][] = [
  ['email', /[\p{L}\p{N}._%+'-]{1,64}\s?@\s?[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,4}/gu],
  [
    'link',
    new RegExp(
      [
        '(?:https?:\\/\\/|www\\.)[^\\s]+',
        // Bare domains. Endings that are also everyday words need a path: "wa.me/2526…", not "for me.so".
        '(?<![\\p{L}\\p{N}.-])(?:[a-z0-9-]{1,63}\\.){1,4}(?:com|net|org|info|shop|store)(?![\\p{L}\\p{N}])(?:\\/[^\\s]*)?',
        '(?<![\\p{L}\\p{N}.-])(?:[a-z0-9-]{1,63}\\.){1,4}[a-z]{2,6}\\/[^\\s]+',
      ].join('|'),
      'giu',
    ),
  ],
  [
    'phone',
    new RegExp(
      `(?<![\\d+])(?:${[
        // International Somali, then any other number written with a plus.
        `(?:\\+|00)?252(?:${SEP}\\d){7,9}`,
        `\\+[1-9](?:${SEP}\\d){7,14}`,
        // Local with the leading zero, however it is spaced.
        `0${SEP}(?:[67]${SEP}\\d|9${SEP}0)(?:${SEP}\\d){7}`,
        // Without it only in the usual groupings, so "64 128 256 GB" is not a phone number.
        '(?:[67]\\d|90)[ -]?\\d{3}[ -]?\\d{4}',
        '[67]\\d{2}[ -]?\\d{3}[ -]?\\d{3}',
      ].join('|')})(?!\\d)`,
      'g',
    ),
  ],
];

export interface StrippedText {
  text: string;
  /** What was removed; empty when the text was clean. */
  found: ContactInfoKind[];
}

/** Removes emails, links (WhatsApp included) and phone numbers. */
export function stripContactInfo(input: string): StrippedText {
  let text = input;
  const found: ContactInfoKind[] = [];
  for (const [kind, pattern] of PATTERNS) {
    // Search the ASCII-digit version, cut from the original: both have the same length.
    const matches = [...asciiDigits(text).matchAll(pattern)];
    if (matches.length === 0) continue;
    found.push(kind);
    for (const { index, 0: match } of matches.reverse()) {
      text = `${text.slice(0, index)} ${text.slice(index + match.length)}`;
    }
  }
  if (found.length === 0) return { text: input, found };
  return {
    text: text
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/ ?\n ?/g, '\n')
      .trim(),
    found,
  };
}

export function containsContactInfo(text: string, kind?: ContactInfoKind): boolean {
  const { found } = stripContactInfo(text);
  return kind === undefined ? found.length > 0 : found.includes(kind);
}
