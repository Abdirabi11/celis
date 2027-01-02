/** At most `size()` tasks at a time, in the order of arrival. The number may change meanwhile. */
export function limiter(size: () => number) {
  const waiting: (() => void)[] = [];
  let running = 0;
  const startNext = () => {
    while (running < size()) {
      const start = waiting.shift();
      if (!start) return;
      running++;
      start();
    }
  };
  return async <T>(task: () => Promise<T>): Promise<T> => {
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
      startNext();
    });
    try {
      return await task();
    } finally {
      running--;
      startNext();
    }
  };
}
