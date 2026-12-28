import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { ValidationIssue } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import { ZodValidationPipe } from './zod-validation.pipe.js';

const Schema = z.object({
  title: z.string().min(3),
  price: z.object({ amountMinor: z.coerce.number().int().nonnegative() }),
});

const pipe = new ZodValidationPipe();

describe('ZodValidationPipe', () => {
  it('returns the parsed value (with coercion) when valid', async () => {
    await expect(
      pipe.transform(
        { title: 'Phone', price: { amountMinor: '1500' } },
        { type: 'body', schema: Schema },
      ),
    ).resolves.toEqual({ title: 'Phone', price: { amountMinor: 1500 } });
  });

  it('passes values through when no schema is declared', async () => {
    const value = { anything: true };
    await expect(pipe.transform(value, { type: 'body' })).resolves.toBe(value);
  });

  it('throws VALIDATION_FAILED with one detail per issue', async () => {
    const error = await pipe
      .transform({ title: 'a', price: { amountMinor: -1 } }, { type: 'body', schema: Schema })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.code).toBe('VALIDATION_FAILED');
    expect(appError.status).toBe(400);
    const details = appError.details as ValidationIssue[];
    expect(details.map(({ path, code }) => ({ path, code }))).toEqual([
      { path: 'title', code: 'too_small' },
      { path: 'price.amountMinor', code: 'too_small' },
    ]);
    expect(details.every((issue) => issue.message.length > 0)).toBe(true);
  });

  it('strips __proto__ keys before validating', async () => {
    const payload = JSON.parse(
      '{"title":"Phone","price":{"amountMinor":1},"__proto__":{"admin":true}}',
    ) as object;
    const result = (await pipe.transform(payload, {
      type: 'body',
      schema: Schema.loose(),
    })) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(result, '__proto__')).toBe(false);
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });
});
