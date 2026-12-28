import { describe, expect, it } from 'vitest';

import { decideRefresh } from './refresh-decision.js';

const NOW = new Date('2026-12-15T12:00:00Z');
const DEVICE = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
const active = {
  deviceId: DEVICE,
  expiresAt: new Date(NOW.getTime() + 86_400_000),
  revokedAt: null,
  revokedReason: null,
};

describe('decideRefresh', () => {
  it('rotates a live token presented by its own device', () => {
    expect(decideRefresh(active, DEVICE, NOW)).toBe('rotate');
  });

  it('detects reuse of an already-rotated token', () => {
    expect(
      decideRefresh({ ...active, revokedAt: NOW, revokedReason: 'rotated' }, DEVICE, NOW),
    ).toBe('reuse');
  });

  it('treats a live token from another device as theft', () => {
    expect(decideRefresh(active, '0193b3c4-0000-7000-8000-000000000000', NOW)).toBe(
      'device_mismatch',
    );
  });

  it('rejects unknown, expired and otherwise revoked tokens without escalating', () => {
    expect(decideRefresh(null, DEVICE, NOW)).toBe('reject');
    expect(decideRefresh({ ...active, expiresAt: NOW }, DEVICE, NOW)).toBe('reject');
    for (const reason of ['logout', 'logout_all', 'new_login', 'reuse_detected']) {
      expect(decideRefresh({ ...active, revokedAt: NOW, revokedReason: reason }, DEVICE, NOW)).toBe(
        'reject',
      );
    }
  });

  it('still flags reuse when the rotated token has also expired', () => {
    expect(
      decideRefresh(
        { ...active, expiresAt: new Date(0), revokedAt: NOW, revokedReason: 'rotated' },
        DEVICE,
        NOW,
      ),
    ).toBe('reuse');
  });
});
