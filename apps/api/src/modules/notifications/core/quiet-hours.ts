const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** East Africa Time is UTC+3 all year. */
const OFFSET = 3 * HOUR;

export const QUIET_HOURS = { from: 23, to: 7 } as const;

/** null: now is fine. Otherwise the next 07:00 in Mogadishu. */
export function quietUntil(now: Date): Date | null {
  const local = now.getTime() + OFFSET;
  const midnight = Math.floor(local / DAY) * DAY;
  const time = local - midnight;
  if (time >= QUIET_HOURS.to * HOUR && time < QUIET_HOURS.from * HOUR) return null;
  const day = time < QUIET_HOURS.to * HOUR ? midnight : midnight + DAY;
  return new Date(day + QUIET_HOURS.to * HOUR - OFFSET);
}
