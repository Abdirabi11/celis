import { describe, expect, it } from 'vitest';

import { checkAll, runCheck } from './health.service.js';

import type { Probe } from './health.service.js';

const fast = { timeoutMs: 50, exposeErrors: true };
const up: Probe = () => Promise.resolve('PONG');
const down: Probe = () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:6379'));
const hangs: Probe = () => new Promise(() => undefined);

describe('runCheck', () => {
  it('reports up with a latency', async () => {
    const check = await runCheck(up, fast);
    expect(check.status).toBe('up');
    expect(check.latencyMs).toBeGreaterThanOrEqual(0);
    expect(check).not.toHaveProperty('error');
  });

  it('reports down with the reason outside production', async () => {
    await expect(runCheck(down, fast)).resolves.toMatchObject({
      status: 'down',
      error: 'connect ECONNREFUSED 127.0.0.1:6379',
    });
  });

  it('hides the reason in production', async () => {
    const check = await runCheck(down, { ...fast, exposeErrors: false });
    expect(check.status).toBe('down');
    expect(check).not.toHaveProperty('error');
  });

  it('times out a dependency that never answers', async () => {
    await expect(runCheck(hangs, fast)).resolves.toMatchObject({
      status: 'down',
      error: 'timed out after 50 ms',
    });
  });
});

describe('checkAll', () => {
  it('is ok only when every dependency is up', async () => {
    const allUp = await checkAll({ database: up, redis: up, search: up, storage: up }, fast);
    expect(allUp.status).toBe('ok');
    expect(Object.keys(allUp.checks)).toEqual(['database', 'redis', 'search', 'storage']);

    const oneDown = await checkAll({ database: up, redis: down, search: up, storage: up }, fast);
    expect(oneDown.status).toBe('error');
    expect(oneDown.checks.redis.status).toBe('down');
    expect(oneDown.checks.database.status).toBe('up');
  });
});
