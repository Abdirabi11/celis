import { useEffect, useState } from 'react';

const secondsUntil = (time: number) => Math.max(0, Math.ceil((time - Date.now()) / 1000));

/** Seconds until `time`. Looks at the clock, so time in the background counts as well. */
export function useCountdown(time: number): number {
  const [, tick] = useState(0);
  const left = secondsUntil(time);
  const isRunning = left > 0;
  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => {
      tick((count) => count + 1);
    }, 500);
    return () => {
      clearInterval(timer);
    };
  }, [isRunning, time]);
  return left;
}
