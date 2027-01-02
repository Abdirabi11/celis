/**
 * For measuring on a phone (README, "Speed"): writes how many frames per second JavaScript kept up
 * with to the phone's log. Only in builds with EXPO_PUBLIC_MEASURE=1; others leave it out.
 */
export function watchFrames(
  log: (line: string) => void = (line) => {
    // eslint-disable-next-line no-console -- the log is what scripts/measure-feed.mjs reads
    console.log(line);
  },
): () => void {
  let frames = 0;
  let since = Date.now();
  let request = requestAnimationFrame(tick);
  function tick() {
    frames++;
    const passed = Date.now() - since;
    if (passed >= 1000) {
      log(`[measure] js ${String(Math.round((frames * 1000) / passed))} fps`);
      frames = 0;
      since = Date.now();
    }
    request = requestAnimationFrame(tick);
  }
  return () => {
    cancelAnimationFrame(request);
  };
}
