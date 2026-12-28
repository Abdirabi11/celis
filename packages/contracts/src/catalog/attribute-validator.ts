import { DEFAULT_TEXT_MAX_LENGTH } from './attribute-schema.js';

import type { ValidationIssue } from '../errors.js';
import type { AttributeSchema } from './attribute-schema.js';

export type AttributeValue = string | string[] | number | boolean;
export type AttributeValues = Record<string, AttributeValue>;

export type AttributeIssueCode =
  | 'required'
  | 'unknown_attribute'
  | 'invalid_type'
  | 'invalid_option'
  | 'too_small'
  | 'too_big'
  | 'too_short'
  | 'too_long'
  | 'not_allowed';

/**
 * One problem. A ValidationIssue, so the API can return it as is; `path` is the
 * attribute key (empty when the whole input is wrong). Clients translate `code`
 * and fill in `limit`; `message` is for developers.
 */
export interface AttributeIssue extends ValidationIssue {
  code: AttributeIssueCode;
  /** The bound that was broken, for the too_* codes. */
  limit?: number;
}

export type AttributeValidationResult =
  { ok: true; value: AttributeValues } | { ok: false; issues: AttributeIssue[] };

type Checked = { value: AttributeValue } | { issue: Omit<AttributeIssue, 'path'> };

/**
 * Checks a listing's `attributes` against its category's schema. Pure, so web
 * and mobile run exactly the rules the API enforces.
 *
 * - Unknown keys are rejected. Every problem is reported, not only the first.
 * - null, blank text and an empty selection count as "not filled in".
 * - Nothing is converted ("5" is not a number), except that text is trimmed and
 *   multi_enum choices are de-duplicated and put in option order.
 */
export function validateAttributes(
  schema: readonly AttributeSchema[],
  input: unknown,
): AttributeValidationResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      ok: false,
      issues: [{ path: '', code: 'invalid_type', message: 'must be an object' }],
    };
  }
  // A Map holds own keys only, so "constructor" or "__proto__" get no special treatment.
  const given = new Map<string, unknown>(Object.entries(input));
  const issues: AttributeIssue[] = [];
  const values: [string, AttributeValue][] = [];

  for (const attribute of schema) {
    const raw = given.get(attribute.key);
    given.delete(attribute.key);
    if (isBlank(raw)) {
      if (attribute.required) {
        issues.push({ path: attribute.key, code: 'required', message: 'is required' });
      }
      continue;
    }
    const checked = checkValue(attribute, raw);
    if ('issue' in checked) issues.push({ path: attribute.key, ...checked.issue });
    else values.push([attribute.key, checked.value]);
  }
  for (const key of given.keys()) {
    issues.push({
      path: key,
      code: 'unknown_attribute',
      message: 'is not an attribute of this category',
    });
  }
  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, value: Object.fromEntries(values) };
}

function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

function checkValue(attribute: AttributeSchema, raw: unknown): Checked {
  switch (attribute.type) {
    case 'enum':
      if (typeof raw !== 'string') return wrongType('one option');
      if (!attribute.options.some((option) => option.value === raw)) return badOption();
      return { value: raw };

    case 'multi_enum': {
      if (!Array.isArray(raw)) return wrongType('a list of options');
      const chosen = new Set<unknown>(raw);
      const known = attribute.options.map((option) => option.value);
      const value = known.filter((option) => chosen.has(option));
      // Fewer matches than distinct choices: at least one choice is not an option.
      return value.length === chosen.size ? { value } : badOption();
    }

    case 'int':
      if (!Number.isSafeInteger(raw)) return wrongType('a whole number');
      return checkRange(raw as number, attribute.validation);

    case 'decimal':
      if (!Number.isFinite(raw)) return wrongType('a number');
      return checkRange(raw as number, attribute.validation);

    case 'bool': {
      if (typeof raw !== 'boolean') return wrongType('true or false');
      const { mustBe } = attribute.validation;
      if (mustBe !== undefined && raw !== mustBe) {
        return { issue: { code: 'not_allowed', message: `must be ${String(mustBe)}` } };
      }
      return { value: raw };
    }

    case 'text': {
      if (typeof raw !== 'string') return wrongType('text');
      const value = raw.normalize('NFC').trim();
      const { minLength = 0, maxLength = DEFAULT_TEXT_MAX_LENGTH } = attribute.validation;
      // Code points, not UTF-16 units: an emoji counts once.
      const length = Array.from(value).length;
      if (length < minLength) return outOfBounds('too_short', minLength, 'characters or more');
      if (length > maxLength) return outOfBounds('too_long', maxLength, 'characters or fewer');
      return { value };
    }
  }
}

function checkRange(
  value: number,
  { min = -Infinity, max = Infinity }: { min?: number | undefined; max?: number | undefined },
): Checked {
  if (value < min) return outOfBounds('too_small', min, 'or more');
  if (value > max) return outOfBounds('too_big', max, 'or less');
  return { value };
}

function wrongType(expected: string): Checked {
  return { issue: { code: 'invalid_type', message: `must be ${expected}` } };
}

function badOption(): Checked {
  return { issue: { code: 'invalid_option', message: 'is not one of the options' } };
}

function outOfBounds(code: AttributeIssueCode, limit: number, wording: string): Checked {
  return { issue: { code, limit, message: `must be ${String(limit)} ${wording}` } };
}
