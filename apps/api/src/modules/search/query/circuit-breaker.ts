/**
 * After a failure, says "do not even try" for a while. Otherwise every visitor
 * would first wait for the timeout of a search engine that is known to be down.
 */
export class CircuitBreaker {
  private openUntil = 0;

  constructor(private readonly pauseMs: number) {}

  isOpen(now = Date.now()): boolean {
    return now < this.openUntil;
  }

  failed(now = Date.now()): void {
    this.openUntil = now + this.pauseMs;
  }

  worked(): void {
    this.openUntil = 0;
  }
}
