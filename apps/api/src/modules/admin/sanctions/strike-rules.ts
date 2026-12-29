import { STRIKE_RULES } from '@celis/contracts';

export type StrikeSanction =
  { status: 'active' } | { status: 'limited'; until: Date } | { status: 'banned' };

/**
 * Blueprint §4.6 step 6: the first strike is a warning, the second stops posting
 * for 7 days, the third is a permanent ban. Strikes do not expire.
 *
 * `strikes`: when each strike that counts was given, oldest first.
 */
export function sanctionFor(strikes: readonly Date[], now: Date): StrikeSanction {
  if (strikes.length >= STRIKE_RULES.banAt) return { status: 'banned' };
  const deciding = strikes[STRIKE_RULES.freezeAt - 1];
  if (!deciding) return { status: 'active' };
  const until = new Date(deciding.getTime() + STRIKE_RULES.freezeDays * 86_400_000);
  return until > now ? { status: 'limited', until } : { status: 'active' };
}
