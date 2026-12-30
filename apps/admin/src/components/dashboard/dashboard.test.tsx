// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DashboardMetrics } from '@celis/contracts';
import { ADMIN_MESSAGES } from '@celis/i18n/admin';

import { uuid } from '@/test/moderation';

import { scale } from './charts';
import { Metrics } from './metrics';

const named = (n: number, name: string, count: number) => ({
  id: uuid(n),
  names: { so: name, en: null, ar: null },
  count,
});
const metrics: DashboardMetrics = {
  generatedAt: '2027-01-31T10:00:00.000Z',
  days: 7,
  newListings: {
    total: 7,
    byDay: [
      { date: '2027-01-30', count: 5 },
      { date: '2027-01-31', count: 2 },
    ],
  },
  approval: { reviewed: 8, approved: 6, rate: 0.75 },
  review: { targetSec: 1800, decided: 8, medianSec: 600, p90Sec: 2700, withinTarget: 0.8 },
  openCases: 4,
  reportReasons: [{ reason: 'scam', count: 3 }],
  activeListings: {
    total: 1234,
    byCity: [named(1, 'Muqdisho', 1234)],
    byCategory: Array.from({ length: 12 }, (_, i) => named(20 + i, `Qayb ${String(i)}`, 50 - i)),
  },
  otp: [
    { provider: 'hormuud', channel: 'sms', sent: 200, arrived: 190, failed: 4, rate: 0.95 },
    { provider: 'pending', channel: 'sms', sent: 3, arrived: 0, failed: 3, rate: 0 },
  ],
};
const show = (changes: Partial<DashboardMetrics> = {}) =>
  render(<Metrics metrics={{ ...metrics, ...changes }} messages={ADMIN_MESSAGES.en} locale="en" />);

describe('Metrics', () => {
  it('compares waiting times with the target', () => {
    show();
    expect(screen.getByText('10 min')).toBeInTheDocument();
    expect(screen.getByText('Target: 30 min')).toBeInTheDocument();
    expect(screen.getByText('45 min')).toBeInTheDocument();
    expect(screen.getByText('Over the target of 30 min')).toBeInTheDocument();
    expect(screen.getByText('6 of 8 reviewed')).toBeInTheDocument();
  });

  it('has every number in words too, not only as a bar', () => {
    show();
    const chart = screen.getByRole('figure', { name: 'New listings per day' });
    expect(within(chart).getByRole('img', { name: '30/01: 5' })).toBeInTheDocument();
    expect(within(chart).getByRole('row', { name: '31/01 2', hidden: true })).toBeInTheDocument();
    const cities = screen.getByRole('list', { name: 'Online listings by city' });
    expect(cities).toHaveTextContent('Muqdisho1,234');
    expect(screen.getByRole('row', { name: 'hormuud (sms) 200 190 4 95%' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /^Not sent by any provider/ })).toBeInTheDocument();
    expect(screen.getByText('2 more')).toBeInTheDocument();
  });

  it('says "no data" on a new marketplace', () => {
    show({
      newListings: { total: 0, byDay: [{ date: '2027-01-31', count: 0 }] },
      approval: { reviewed: 0, approved: 0, rate: null },
      review: { targetSec: 1800, decided: 0, medianSec: null, p90Sec: null, withinTarget: null },
      reportReasons: [],
      activeListings: { total: 0, byCity: [], byCategory: [] },
      otp: [],
    });
    // Approval, both waiting times, three lists and the codes.
    expect(screen.getAllByText('No data')).toHaveLength(7);
  });
});

it.each([
  [0, [0, 1]],
  [2, [0, 1, 2]],
  [7, [0, 5, 10]],
  [250, [0, 100, 200, 300]],
])('an axis up to %d: %j', (max, ticks) => {
  expect(scale(max).ticks).toEqual(ticks);
});
