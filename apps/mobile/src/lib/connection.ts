import { useSyncExternalStore } from 'react';

/** An answer with one page of listings takes less than a second on a good 3G connection. */
const SLOW_MS = 4000;
/** So many slow ones in a row, not just one bad moment. */
const IN_A_ROW = 3;

let slowAnswers = 0;
const listeners = new Set<() => void>();

/**
 * Called after every reading request. Measured and not asked: phones only tell "mobile data", which
 * can be fast 4G or a crowded 2G cell.
 */
export function noteAnswer(durationMs: number): void {
  const wasSlow = isSlow();
  slowAnswers = durationMs >= SLOW_MS ? slowAnswers + 1 : 0;
  if (isSlow() !== wasSlow) for (const listener of listeners) listener();
}

const isSlow = () => slowAnswers >= IN_A_ROW;

export const useIsSlow = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, isSlow);
