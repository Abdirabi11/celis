import { ERROR_CODES } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

/** Far more than any request of ours needs. Deeper values overflow the stack of recursive code. */
export const MAX_INPUT_DEPTH = 20;

export interface InputProblem {
  path: string;
  message: string;
}

/** A NUL character, or half of a surrogate pair. */
const UNSTORABLE = /\0|\p{Surrogate}/u;
const isStorable = (text: string) => !UNSTORABLE.test(text);

/**
 * Finds what valid JSON may contain but Postgres cannot store (NUL characters,
 * half surrogate pairs) and values that are nested too deeply. Not recursive.
 */
export function findInputProblem(input: unknown): InputProblem | null {
  const open: { value: unknown; path: string; depth: number }[] = [
    { value: input, path: '', depth: 0 },
  ];
  for (let next = open.pop(); next; next = open.pop()) {
    const { value, path, depth } = next;
    if (typeof value === 'string') {
      if (!isStorable(value)) return { path, message: 'contains characters that are not allowed' };
    } else if (typeof value === 'object' && value !== null) {
      if (depth >= MAX_INPUT_DEPTH) return { path: '', message: 'is nested too deeply' };
      for (const [key, child] of Object.entries(value)) {
        // The key itself is not repeated in the answer.
        if (!isStorable(key)) return { path, message: 'has a name that is not allowed' };
        open.push({ value: child, path: path === '' ? key : `${path}.${key}`, depth: depth + 1 });
      }
    }
  }
  return null;
}

export function assertSafeInput(input: unknown): void {
  const problem = findInputProblem(input);
  if (!problem) return;
  throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
    details: [{ ...problem, code: 'unsafe_input' }],
  });
}
