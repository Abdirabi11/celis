/**
 * The regular expressions that admins may use for banned terms. JavaScript's
 * engine tries every way a pattern can match, so a careless one can block the
 * whole API for minutes (ReDoS). This parser therefore knows a small syntax, counts
 * the ways a pattern can match at one position, and refuses more than MAX_WAYS.
 *
 * Allowed: letters and digits, [abc] [a-z] [^a-z], \s \d \w \p{L}, a dot, groups
 * (a|b), and ? {n} {n,m}. Not allowed: * + {n,}, look-around, back-references, anchors.
 * Word edges are added by the matcher.
 */
export const MAX_WAYS = 200;
export const MAX_REPEAT = 20;
/** Characters that must be exactly known. Without them `.{5}` would reject every listing. */
export const MIN_KNOWN_CHARACTERS = 2;
/** A class with more members than this ([a-z]) does not count as a known character. */
const MAX_KNOWN_CLASS = 6;

export type RegexResult = { ok: true; source: string } | { ok: false; error: string };

/** What a part of the pattern can do, worst case. */
interface Part {
  source: string;
  ways: number;
  known: number;
}

class PatternError extends Error {}

const fold = (character: string): string => {
  const lower = character.toLocaleLowerCase('en');
  // "İ" becomes two characters, which a class cannot hold.
  return Array.from(lower).length === 1 ? lower : character;
};
const escape = (character: string): string => character.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

/** Checks the pattern and returns an equal one for lower-case text. */
export function compileRestrictedRegex(pattern: string): RegexResult {
  try {
    const part = new Parser(pattern).parse();
    if (part.known < MIN_KNOWN_CHARACTERS) {
      throw new PatternError(
        `every alternative needs at least ${String(MIN_KNOWN_CHARACTERS)} fixed characters`,
      );
    }
    // Compiled the way the matcher does it, so nothing invalid is ever stored.
    new RegExp(part.source, 'u');
    return { ok: true, source: part.source };
  } catch (error) {
    if (error instanceof PatternError || error instanceof SyntaxError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

class Parser {
  private readonly characters: string[];
  private position = 0;
  private depth = 0;

  constructor(pattern: string) {
    this.characters = Array.from(pattern.normalize('NFC'));
  }

  parse(): Part {
    const part = this.alternatives();
    if (this.peek() !== undefined) throw new PatternError('unexpected ")"');
    return part;
  }

  private peek(): string | undefined {
    return this.characters[this.position];
  }

  private next(): string {
    const character = this.characters[this.position++];
    if (character === undefined) throw new PatternError('the pattern ends too early');
    return character;
  }

  private alternatives(): Part {
    const branches = [this.sequence()];
    while (this.peek() === '|') {
      this.next();
      branches.push(this.sequence());
    }
    return {
      source: branches.map((branch) => branch.source).join('|'),
      ways: check(branches.reduce((sum, branch) => sum + branch.ways, 0)),
      known: Math.min(...branches.map((branch) => branch.known)),
    };
  }

  private sequence(): Part {
    const whole: Part = { source: '', ways: 1, known: 0 };
    for (;;) {
      const character = this.peek();
      if (character === undefined || character === '|' || character === ')') break;
      const part = this.repeated(this.atom());
      whole.source += part.source;
      whole.ways = check(whole.ways * part.ways);
      whole.known += part.known;
    }
    if (whole.source === '') throw new PatternError('an alternative is empty');
    return whole;
  }

  private atom(): Part {
    const character = this.next();
    switch (character) {
      case '(':
        return this.group();
      case '[':
        return this.characterClass();
      case '.':
        return { source: '.', ways: 1, known: 0 };
      case '\\':
        return this.escaped();
      case '*':
      case '+':
        throw new PatternError(`"${character}" has no upper limit; use {1,5} for example`);
      case '^':
      case '$':
        throw new PatternError(`"${character}" is not allowed; terms match whole words anyway`);
      case '?':
      case '{':
        throw new PatternError(`"${character}" has nothing to repeat`);
      case ']':
      case '}':
        throw new PatternError(`write "\\${character}" for the character itself`);
      default:
        return { source: escape(fold(character)), ways: 1, known: 1 };
    }
  }

  private group(): Part {
    if (this.peek() === '?') {
      this.next();
      if (this.next() !== ':') {
        throw new PatternError('look-around and named groups are not allowed');
      }
    }
    // Deep nesting has no use here and would only exhaust the stack.
    if (++this.depth > 5) throw new PatternError('groups are nested too deeply');
    const inner = this.alternatives();
    if (this.peek() !== ')') throw new PatternError('a ")" is missing');
    this.next();
    this.depth--;
    return { ...inner, source: `(?:${inner.source})` };
  }

  private escaped(): Part {
    const source = this.escapeSequence();
    return { source, ways: 1, known: /^\\[sdwp]/.test(source) ? 0 : 1 };
  }

  /** After a backslash: a class like \d, or a punctuation mark itself. */
  private escapeSequence(): string {
    const character = this.next();
    if (/[sdw]/.test(character)) return `\\${character}`;
    if (character === 'p') {
      if ([this.next(), this.next(), this.next()].join('') !== '{L}') {
        throw new PatternError('only \\p{L} is allowed');
      }
      return '\\p{L}';
    }
    if (/[\p{L}\p{N}]/u.test(character)) {
      throw new PatternError(`"\\${character}" is not allowed`);
    }
    return escape(character);
  }

  private characterClass(): Part {
    let source = '[';
    let members = 0;
    if (this.peek() === '^') {
      this.next();
      source += '^';
      members = Infinity;
    }
    while (this.peek() !== ']') {
      const first = this.classMember();
      if (first.length > 1) {
        source += first;
        members += /\\[sdwp]/.test(first) ? Infinity : 1;
        continue;
      }
      if (this.peek() !== '-' || this.characters[this.position + 1] === ']') {
        source += escape(first);
        members++;
        continue;
      }
      this.next();
      const last = this.classMember();
      const size = (last.codePointAt(0) ?? 0) - (first.codePointAt(0) ?? 0) + 1;
      if (last.length > 1 || size < 1) throw new PatternError('a range in [ ] is not valid');
      source += `${escape(first)}-${escape(last)}`;
      members += size;
    }
    this.next();
    if (members === 0) throw new PatternError('[ ] is empty');
    return { source: `${source}]`, ways: 1, known: members <= MAX_KNOWN_CLASS ? 1 : 0 };
  }

  private classMember(): string {
    const character = this.next();
    if (character === '\\') return this.escapeSequence();
    if (character === '[') throw new PatternError('write "\\[" for the character itself');
    return fold(character);
  }

  private repeated(part: Part): Part {
    const range = this.quantifier();
    if (!range) return part;
    const [min, max] = range;
    const next = this.peek();
    if (next === '?' || next === '*' || next === '+' || next === '{') {
      throw new PatternError('a repetition cannot be repeated');
    }
    // Each number of repetitions, times the ways inside each of them.
    let ways = 0;
    for (let count = min; count <= max; count++) ways = check(ways + part.ways ** count);
    const suffix = min === 0 && max === 1 ? '?' : `{${String(min)},${String(max)}}`;
    return { source: part.source + suffix, ways, known: part.known * min };
  }

  private quantifier(): [number, number] | null {
    if (this.peek() === '?') {
      this.next();
      return [0, 1];
    }
    if (this.peek() !== '{') return null;
    this.next();
    let text = '';
    for (let character = this.next(); character !== '}'; character = this.next()) text += character;
    const match = /^(\d{1,3})(?:,(\d{1,3}))?$/.exec(text);
    if (!match) throw new PatternError('write repetitions as {n} or {n,m}');
    const min = Number(match[1]);
    const max = Number(match[2] ?? match[1]);
    if (max < min || max < 1 || max > MAX_REPEAT) {
      throw new PatternError(`repetitions go up to ${String(MAX_REPEAT)}`);
    }
    return [min, max];
  }
}

function check(ways: number): number {
  if (ways > MAX_WAYS) {
    throw new PatternError('the pattern has too many variants; split it or use fewer repetitions');
  }
  return ways;
}
