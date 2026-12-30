import { REVIEW_SLA } from '@celis/contracts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Somalia is UTC+3 all year. */
const OFFSET = 3 * HOUR;

/** Seconds between two moments, counting only 08:00–23:00 in Mogadishu (blueprint §4.6). */
export function openSeconds(from: Date, to: Date): number {
  const [start, end] = [from.getTime() + OFFSET, to.getTime() + OFFSET];
  let total = 0;
  for (let day = Math.floor(start / DAY) * DAY; day < end; day += DAY) {
    const opens = Math.max(start, day + REVIEW_SLA.opensAtHour * HOUR);
    const closes = Math.min(end, day + REVIEW_SLA.closesAtHour * HOUR);
    total += Math.max(0, closes - opens);
  }
  return Math.round(total / 1000);
}

/** e.g. 2027-01-31, in Mogadishu. */
export const localDate = (moment: Date): string =>
  new Date(moment.getTime() + OFFSET).toISOString().slice(0, 10);

/** Midnight in Mogadishu at the start of a date, or some days later. */
export const dayStart = (date: string, plusDays = 0): Date =>
  new Date(Date.parse(`${date}T00:00:00Z`) - OFFSET + plusDays * DAY);

/** The last dates in Mogadishu, today included, oldest first. */
export const lastDays = (count: number, now: Date): string[] =>
  Array.from({ length: count }, (_, i) =>
    localDate(new Date(now.getTime() - (count - 1 - i) * DAY)),
  );

export interface ReviewFigures {
  decided: number;
  medianSec: number | null;
  p90Sec: number | null;
  withinTarget: number | null;
}

export function summarize(waits: readonly number[]): ReviewFigures {
  const sorted = [...waits].sort((a, b) => a - b);
  // Nearest rank: always a time that really occurred.
  const percentile = (share: number) => sorted[Math.ceil(sorted.length * share) - 1] ?? null;
  const inTime = sorted.filter((seconds) => seconds <= REVIEW_SLA.targetSec).length;
  return {
    decided: sorted.length,
    medianSec: percentile(0.5),
    p90Sec: percentile(0.9),
    withinTarget: sorted.length === 0 ? null : inTime / sorted.length,
  };
}
