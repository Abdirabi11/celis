const MINUTE = 60_000;
const UNITS = [
  ['year', 365 * 24 * 60 * MINUTE],
  ['month', 30 * 24 * 60 * MINUTE],
  ['week', 7 * 24 * 60 * MINUTE],
  ['day', 24 * 60 * MINUTE],
  ['hour', 60 * MINUTE],
  ['minute', MINUTE],
] as const;

export interface Age {
  unit: (typeof UNITS)[number][0] | 'now';
  count: number;
}

/** For the texts in `age`. Hermes has no Intl.RelativeTimeFormat, and few phones know Somali. */
export function ageOf(since: string, now = Date.now()): Age {
  const passed = now - Date.parse(since);
  for (const [unit, length] of UNITS) {
    if (passed >= length) return { unit, count: Math.floor(passed / length) };
  }
  return { unit: 'now', count: 0 };
}
