import { describe, expect, it } from 'vitest';

import { dayStart, lastDays, localDate, openSeconds, summarize } from './review-time.js';

/** Mogadishu time. */
const at = (time: string) => new Date(`${time}:00+03:00`);

describe('openSeconds', () => {
  it.each([
    ['2027-01-31T10:00', '2027-01-31T10:20', 20],
    ['2027-01-31T07:50', '2027-01-31T08:10', 10],
    ['2027-01-31T22:50', '2027-02-01T08:15', 25],
    ['2027-01-31T23:30', '2027-02-01T07:00', 0],
    ['2027-01-31T01:00', '2027-01-31T08:05', 5],
    ['2027-01-30T22:00', '2027-02-01T09:00', 60 + 15 * 60 + 60],
    ['2027-01-31T10:00', '2027-01-31T10:00', 0],
  ])('from %s to %s: %d minutes', (from, to, minutes) => {
    expect(openSeconds(at(from), at(to))).toBe(minutes * 60);
  });
});

it('uses the local day', () => {
  expect(localDate(at('2027-02-01T01:00'))).toBe('2027-02-01');
  expect(localDate(at('2027-01-31T23:59'))).toBe('2027-01-31');
});

it('summarizes', () => {
  expect(summarize([])).toEqual({ decided: 0, medianSec: null, p90Sec: null, withinTarget: null });
  expect(summarize([3000, 60, 120, 1800])).toEqual({
    decided: 4,
    medianSec: 120,
    p90Sec: 3000,
    withinTarget: 0.75,
  });
});

it('knows when the days begin', () => {
  expect(dayStart('2027-02-01')).toEqual(at('2027-02-01T00:00'));
  expect(dayStart('2027-01-31', 1)).toEqual(at('2027-02-01T00:00'));
  expect(lastDays(3, at('2027-02-01T00:30'))).toEqual(['2027-01-30', '2027-01-31', '2027-02-01']);
});
