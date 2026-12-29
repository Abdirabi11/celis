import { describe, expect, it } from 'vitest';

import { countPeople, reportPriority } from './report-rules.js';

const people = (...accounts: string[]) =>
  countPeople(accounts.map((devices) => ({ devices: Array.from(devices) })));

describe('countPeople', () => {
  it('counts accounts with their own devices', () => {
    expect(people()).toBe(0);
    expect(people('a', 'b', 'cd')).toBe(3);
    expect(people('', '', 'a')).toBe(3);
  });

  it('counts accounts on a shared device once', () => {
    expect(people('a', 'a', 'a')).toBe(1);
    expect(people('a', 'ab', 'c')).toBe(2);
  });

  it('follows a chain, whatever the order', () => {
    expect(people('a', 'b', 'ab')).toBe(1);
    expect(people('ab', 'cd', 'x', 'bc')).toBe(2);
  });
});

describe('reportPriority', () => {
  it('takes the most serious reason, and hidden listings first', () => {
    expect(reportPriority(['sold', 'scam'], false)).toBe(80);
    expect(reportPriority(['sold'], false)).toBe(20);
    expect(reportPriority(['sold'], true)).toBe(90);
  });
});
