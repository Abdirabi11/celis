import { describe, expect, it } from 'vitest';

import {
  archiveDate,
  currentStatus,
  isPubliclyVisible,
  nextBumpAt,
  renewableFrom,
} from './lifecycle.js';

const now = new Date('2026-06-15T12:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const listing = { expiresAt: ago(-5), soldAt: null };

describe('isPubliclyVisible', () => {
  it('shows active listings until the moment they expire', () => {
    expect(isPubliclyVisible({ ...listing, status: 'active' }, now)).toBe(true);
    expect(isPubliclyVisible({ ...listing, status: 'active', expiresAt: now }, now)).toBe(false);
  });

  it('shows sold listings for 7 days', () => {
    const sold = { ...listing, status: 'sold' as const };
    expect(isPubliclyVisible({ ...sold, soldAt: ago(6.9) }, now)).toBe(true);
    expect(isPubliclyVisible({ ...sold, soldAt: ago(7) }, now)).toBe(false);
  });

  it.each(['draft', 'pending_review', 'rejected', 'expired', 'removed'] as const)(
    'hides %s',
    (status) => {
      expect(isPubliclyVisible({ ...listing, status }, now)).toBe(false);
    },
  );
});

describe('dates', () => {
  it('calls a listing expired from the moment on, before the hourly job runs', () => {
    expect(currentStatus({ ...listing, status: 'active', expiresAt: now }, now)).toBe('expired');
    expect(currentStatus({ ...listing, status: 'active' }, now)).toBe('active');
    expect(currentStatus({ ...listing, status: 'removed', expiresAt: now }, now)).toBe('removed');
  });

  it('allows renewal from day 27 of 30', () => {
    expect(renewableFrom(ago(-30))).toEqual(ago(-27));
  });

  it('archives expired listings after 60 days', () => {
    expect(archiveDate({ status: 'expired', expiresAt: ago(60), soldAt: null }, now)).toEqual(now);
    expect(archiveDate({ ...listing, status: 'active' }, now)).toBeNull();
  });

  it('allows a bump every 7 days', () => {
    expect(nextBumpAt(null, now)).toBeNull();
    expect(nextBumpAt(ago(7), now)).toBeNull();
    expect(nextBumpAt(ago(6), now)).toEqual(ago(-1));
  });
});
