import { describe, expect, it } from 'vitest';

import { sanctionFor } from './strike-rules.js';

const now = new Date('2027-01-31T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe('sanctionFor', () => {
  it.each([
    [[], { status: 'active' }],
    [[now], { status: 'active' }],
    [[daysAgo(300), now], { status: 'limited', until: daysAgo(-7) }],
    [[daysAgo(5), daysAgo(3)], { status: 'limited', until: daysAgo(-4) }],
    [[daysAgo(9), daysAgo(7)], { status: 'active' }],
    [[daysAgo(300), daysAgo(200), now], { status: 'banned' }],
    [[daysAgo(9), daysAgo(8), daysAgo(7), now], { status: 'banned' }],
  ])('case %#', (strikes, expected) => {
    expect(sanctionFor(strikes, now)).toEqual(expected);
  });
});
