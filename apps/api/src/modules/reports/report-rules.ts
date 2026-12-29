import type { ReportReason } from '@celis/contracts';

/** Reports by this many different people take a listing offline until a moderator has looked. */
export const AUTO_HIDE_REPORTERS = 3;
/** Only people with at least this trust score count for it. */
export const AUTO_HIDE_MIN_TRUST = 50;

/** 0–100, next to the priorities of the automatic checks (listings/rules/route-listing.ts). */
const PRIORITY: Record<ReportReason, number> = {
  scam: 80,
  prohibited: 75,
  offensive: 60,
  duplicate: 35,
  other: 35,
  wrong_category: 25,
  sold: 20,
};
/** Offline without a decision: the seller is waiting. */
const HIDDEN_PRIORITY = 90;

export function reportPriority(reasons: ReportReason[], hidden: boolean): number {
  return Math.max(hidden ? HIDDEN_PRIORITY : 0, ...reasons.map((reason) => PRIORITY[reason]));
}

/**
 * How many different people these accounts are. Accounts that were used on the
 * same device count as one, directly or through a third account.
 */
export function countPeople(accounts: { devices: string[] }[]): number {
  let people: Set<string>[] = [];
  let withoutDevice = 0;
  for (const { devices } of accounts) {
    if (devices.length === 0) {
      withoutDevice += 1;
      continue;
    }
    const isSame = (person: Set<string>) => devices.some((device) => person.has(device));
    const merged = new Set([...devices, ...people.filter(isSame).flatMap((person) => [...person])]);
    people = [...people.filter((person) => !isSame(person)), merged];
  }
  return people.length + withoutDevice;
}
