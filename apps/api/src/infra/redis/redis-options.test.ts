import { describe, expect, it } from 'vitest';

import { redisOptionsFromUrl } from './redis-options.js';

describe('redisOptionsFromUrl', () => {
  it('parses a plain local URL', () => {
    expect(redisOptionsFromUrl('redis://localhost:6379')).toEqual({
      host: 'localhost',
      port: 6379,
      db: 0,
    });
  });

  it('parses credentials, database index and TLS', () => {
    expect(redisOptionsFromUrl('rediss://default:p%40ss@cache.example.com:6380/2')).toEqual({
      host: 'cache.example.com',
      port: 6380,
      db: 2,
      username: 'default',
      password: 'p@ss',
      tls: {},
    });
  });

  it('defaults the port and rejects a bad database index', () => {
    expect(redisOptionsFromUrl('redis://cache').port).toBe(6379);
    expect(() => redisOptionsFromUrl('redis://cache/abc')).toThrow(/database index/);
  });
});
