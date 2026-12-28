import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  DeviceIdSchema,
  ERROR_CODES,
  ErrorResponseSchema,
  ReadinessResponseSchema,
} from './index.js';

describe('@celis/contracts', () => {
  it('targets API v1', () => {
    expect(API_VERSION).toBe('v1');
  });

  it('keeps every error code equal to its key (codes are a stable contract)', () => {
    for (const [key, value] of Object.entries(ERROR_CODES)) {
      expect(value).toBe(key);
    }
  });

  it('accepts a well-formed error response and rejects unknown codes', () => {
    const body = { error: { code: 'RATE_LIMITED', message: 'Slow down', requestId: 'r-1' } };
    expect(ErrorResponseSchema.parse(body)).toEqual(body);
    expect(() => ErrorResponseSchema.parse({ error: { ...body.error, code: 'NOPE' } })).toThrow();
  });

  it('validates device IDs as UUIDs', () => {
    expect(DeviceIdSchema.safeParse('0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d').success).toBe(true);
    expect(DeviceIdSchema.safeParse('not-a-uuid').success).toBe(false);
  });

  it('describes readiness with one check per dependency', () => {
    const up = { status: 'up', latencyMs: 3 } as const;
    expect(
      ReadinessResponseSchema.parse({
        status: 'ok',
        checks: { database: up, redis: up, search: up, storage: up },
      }).status,
    ).toBe('ok');
  });
});
