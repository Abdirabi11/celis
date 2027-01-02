/** What scripts/measure-feed.mjs reads from the phone. Here, so that it is tested. */

const number = (text: string, pattern: RegExp): number | null => {
  const found = pattern.exec(text)?.[1];
  return found === undefined ? null : Number(found.replaceAll(',', ''));
};

/** `dumpsys gfxinfo <app>`: the frames that the phone has drawn since the last reset. */
export const readFrames = (text: string) => ({
  total: number(text, /^Total frames rendered: (\d+)/m),
  /** Late by Android's own measure; the older one counts differently and is in the same text. */
  janky: number(text, /^Janky frames: (\d+)/m),
  p50: number(text, /^50th percentile: (\d+)ms/m),
  p90: number(text, /^90th percentile: (\d+)ms/m),
  p99: number(text, /^99th percentile: (\d+)ms/m),
});

/** `dumpsys meminfo <app>`, in MB. Android 10 and older write no "PSS:". */
export const readMemory = (text: string): number | null => {
  const kb = number(text, /^\s*TOTAL(?: PSS:)?\s+([\d,]+)/m);
  return kb === null ? null : Math.round(kb / 1024);
};

/** The app's own lines (src/lib/frame-meter.ts), lowest first. */
export const readJsFps = (log: string): number[] =>
  [...log.matchAll(/\[measure\] js (\d+) fps/g)]
    .map(([, fps]) => Number(fps))
    .sort((a, b) => a - b);

export const median = (sorted: readonly number[]): number | null =>
  sorted[Math.floor(sorted.length / 2)] ?? null;
