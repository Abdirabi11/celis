/** Waits between tries: longer each time, and shorter when the connection comes back. */
export class Pauses {
  private readonly sleeping = new Set<() => void>();

  constructor(
    private readonly firstMs = 1_000,
    private readonly longestMs = 30_000,
  ) {}

  /** `tries`: how many have failed, from 1. */
  after(tries: number): Promise<void> {
    const ms = Math.min(this.firstMs * 2 ** (tries - 1), this.longestMs);
    // Up to a quarter more, so that not all phones come back at the same moment.
    return this.of(ms * (1 + Math.random() / 4));
  }

  of(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const wake = () => {
        clearTimeout(timer);
        this.sleeping.delete(wake);
        resolve();
      };
      const timer = setTimeout(wake, ms);
      this.sleeping.add(wake);
    });
  }

  /** Everybody tries again now. */
  wake(): void {
    for (const wake of [...this.sleeping]) wake();
  }
}
