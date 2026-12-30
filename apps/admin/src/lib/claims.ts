import { postJson } from '@/lib/post';

/**
 * Claiming and giving back one case happen in order, one after the other: somebody who skips
 * back and forth must not have their new claim undone by an old release.
 */
const pending = new Map<string, Promise<unknown>>();

function inOrder<T>(caseId: string, run: () => Promise<T>): Promise<T> {
  const previous = pending.get(caseId) ?? Promise.resolve();
  const next = previous.then(run, run);
  pending.set(caseId, next);
  const forget = () => {
    if (pending.get(caseId) === next) pending.delete(caseId);
  };
  next.then(forget, forget);
  return next;
}

/** Until when the case is reserved; null when it was left before its turn came. */
export const claimCase = (caseId: string, isWanted: () => boolean): Promise<string | null> =>
  inOrder(caseId, async () => {
    if (!isWanted()) return null;
    const { until } = (await postJson(`/api/cases/${caseId}/claim`)) as { until: string };
    return until;
  });

/** Never fails: the claim ends by itself after 10 minutes. */
export function releaseCase(caseId: string): void {
  inOrder(caseId, () => postJson(`/api/cases/${caseId}/release`)).catch(() => undefined);
}
