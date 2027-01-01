import {
  SOMALI_COUNTRY_CODE,
  SOMALI_MOBILE_NSN_LENGTH,
  SOMALI_MOBILE_PREFIXES,
} from './somali-prefixes.data.js';

import type { Operator } from './somali-prefixes.data.js';

export type PhoneParseFailure =
  /** Not a phone number at all (letters, wrong length, empty). */
  | 'invalid_format'
  /** A +252 number, but not in a mobile range (landline, unassigned). */
  | 'not_mobile'
  /** A valid international number, but international numbers are not allowed. */
  | 'not_somali';

export type ParsedPhone =
  | {
      ok: true;
      /** E.164, e.g. +252612345678. */
      e164: string;
      country: 'SO' | 'INTL';
      /** Mobile operator for Somali numbers; "international" otherwise. */
      operator: Operator | 'international';
      /** National significant number (without country code), e.g. 612345678. */
      nationalNumber: string;
    }
  | { ok: false; reason: PhoneParseFailure };

export interface ParsePhoneOptions {
  /** Accept non-Somali E.164 numbers (diaspora, ALLOW_INTL_OTP). Default false. */
  allowInternational?: boolean;
}

const PREFIX_TO_OPERATOR = new Map(SOMALI_MOBILE_PREFIXES.map((row) => [row.prefix, row.operator]));

/** E.164: "+", a non-zero digit, 7–14 more digits (ITU-T E.164 max 15 digits). */
const E164_GENERIC = /^\+[1-9]\d{7,14}$/;

/** Characters people type between digits: spaces, dashes, dots, parentheses, no-break space. */
const SEPARATORS = /[\s\u00a0\-().]/g;

/** Converts Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits to ASCII. */
function asciiDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Only the digits of what was typed, e.g. of a code. Arabic keyboards type their own. */
export const digitsOnly = (input: string) => asciiDigits(input).replace(/\D/g, '');

function parseSomaliNsn(nsn: string): ParsedPhone {
  if (nsn.length !== SOMALI_MOBILE_NSN_LENGTH) {
    // Landlines and short codes have other lengths.
    return {
      ok: false,
      reason: nsn.length >= 6 && nsn.length <= 10 ? 'not_mobile' : 'invalid_format',
    };
  }
  const operator = PREFIX_TO_OPERATOR.get(nsn.slice(0, 2));
  if (!operator) return { ok: false, reason: 'not_mobile' };
  return {
    ok: true,
    e164: `+${SOMALI_COUNTRY_CODE}${nsn}`,
    country: 'SO',
    operator,
    nationalNumber: nsn,
  };
}

/**
 * Parses what a user typed into an E.164 phone number and detects the Somali
 * operator. Accepted Somali forms: +252 61 234 5678, 00252612345678,
 * 252612345678, 0612345678, 612345678 (with spaces, dashes, dots, parentheses,
 * Arabic-Indic digits). Only mobile ranges are accepted.
 */
export function parsePhone(input: string, options: ParsePhoneOptions = {}): ParsedPhone {
  const cleaned = asciiDigits(input.trim()).replace(SEPARATORS, '');
  if (!/^\+?\d+$/.test(cleaned)) return { ok: false, reason: 'invalid_format' };

  let international: string | undefined;
  if (cleaned.startsWith('+')) international = cleaned;
  else if (cleaned.startsWith('00')) international = `+${cleaned.slice(2)}`;
  else if (
    cleaned.startsWith(SOMALI_COUNTRY_CODE) &&
    cleaned.length === 3 + SOMALI_MOBILE_NSN_LENGTH
  ) {
    international = `+${cleaned}`;
  }

  if (international === undefined) {
    // National format: optional trunk prefix 0.
    const nsn = cleaned.startsWith('0') ? cleaned.slice(1) : cleaned;
    return parseSomaliNsn(nsn);
  }

  if (international.startsWith(`+${SOMALI_COUNTRY_CODE}`)) {
    let nsn = international.slice(1 + SOMALI_COUNTRY_CODE.length);
    // "+252 0612345678": people often keep the trunk 0 after the country code.
    if (nsn.length === SOMALI_MOBILE_NSN_LENGTH + 1 && nsn.startsWith('0')) nsn = nsn.slice(1);
    return parseSomaliNsn(nsn);
  }

  if (!E164_GENERIC.test(international)) return { ok: false, reason: 'invalid_format' };
  if (!options.allowInternational) return { ok: false, reason: 'not_somali' };
  return {
    ok: true,
    e164: international,
    country: 'INTL',
    operator: 'international',
    nationalNumber: international.slice(1),
  };
}

/** Somali operator for an E.164 number, or undefined. */
export function detectOperator(e164: string): Operator | undefined {
  const parsed = parsePhone(e164);
  return parsed.ok && parsed.country === 'SO' ? (parsed.operator as Operator) : undefined;
}

const OPERATOR_NAMES: Partial<Record<Operator | 'international', string>> = {
  hormuud: 'Hormuud',
  telesom: 'Telesom',
  somtel: 'Somtel',
  golis: 'Golis',
  somnet: 'Somnet',
  nationlink: 'NationLink',
};

/** The network of a number, from its first two digits on. null: unknown, or too early to say. */
export function operatorHint(typed: string): string | null {
  const whole = parsePhone(typed);
  if (whole.ok) return OPERATOR_NAMES[whole.operator] ?? null;
  // Filled up with zeros: only the first digits decide.
  for (let zeros = 1; zeros <= 7; zeros++) {
    const parsed = parsePhone(typed + '0'.repeat(zeros));
    if (parsed.ok) return OPERATOR_NAMES[parsed.operator] ?? null;
  }
  return null;
}

/** Display format: +252 61 234 5678 (international numbers unchanged). */
export function formatPhone(e164: string): string {
  const parsed = parsePhone(e164);
  if (!parsed.ok || parsed.country !== 'SO') return e164;
  const n = parsed.nationalNumber;
  return `+252 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;
}

/** Masked for UIs and support tools: +252 61 ••• ••78. Never log the full number. */
export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, '');
  if (digits.length < 6) return '••••';
  if (digits.startsWith(SOMALI_COUNTRY_CODE)) {
    const nsn = digits.slice(3);
    return `+252 ${nsn.slice(0, 2)} ••• ••${nsn.slice(-2)}`;
  }
  return `+${digits.slice(0, 3)} ••• ••${digits.slice(-2)}`;
}
