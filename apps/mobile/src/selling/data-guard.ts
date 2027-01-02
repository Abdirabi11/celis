import type { SellPhoto } from '@celis/selling/machine';

/** KB are 1,000 bytes, as everywhere. */
export const ASK_ABOVE_BYTES = 3_000_000;

interface Options {
  /** Low-data mode is on, and the phone uses mobile data. */
  isSaving: () => boolean;
  photos: () => readonly SellPhoto[];
  isAllowed: () => boolean;
  allow: () => void;
}

/** nothing: photos may be sent. asking: shows the question. wifi: the seller wants to wait. */
export type GuardState = { status: 'nothing' } | { status: 'asking' | 'wifi'; bytes: number };
const NOTHING: GuardState = { status: 'nothing' };

/**
 * In low-data mode, photos of more than 3 MB together do not leave on mobile data before the seller
 * says so. Wi-Fi opens the way by itself.
 */
export class DataGuard {
  private state: GuardState = NOTHING;
  private wantsWifi = false;
  private readonly listeners = new Set<() => void>();
  private readonly waiting = new Set<() => void>();

  constructor(private readonly options: Options) {}

  readonly getState = (): GuardState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Resolves when photos may be sent, or nobody waits any more. */
  readonly pass = async (signal: AbortSignal): Promise<void> => {
    while (!signal.aborted && !this.check()) {
      await new Promise<void>((resolve) => {
        const go = () => {
          this.waiting.delete(go);
          // E.g. the photos were removed: no question is left.
          if (this.waiting.size === 0) this.show(NOTHING, true);
          signal.removeEventListener('abort', go);
          resolve();
        };
        this.waiting.add(go);
        signal.addEventListener('abort', go);
      });
    }
  };

  /** Something has changed: the photos, the network or the setting. */
  readonly look = (): void => {
    if (this.waiting.size === 0) return;
    if (this.check()) for (const go of [...this.waiting]) go();
  };

  allow(): void {
    this.options.allow();
    this.look();
  }

  waitForWifi(): void {
    this.wantsWifi = true;
    this.look();
  }

  private check(): boolean {
    const { isSaving, photos, isAllowed } = this.options;
    if (!isSaving() || isAllowed()) return this.show(NOTHING, true);
    const all = photos();
    // How much it is, is only known when all of them are small.
    if (all.some(({ status }) => status === 'preparing')) return this.show(NOTHING, false);
    // With those that are there already: five photos twice are as much as ten.
    const bytes = all.reduce((sum, { blob }) => sum + (blob?.size ?? 0), 0);
    if (bytes <= ASK_ABOVE_BYTES) return this.show(NOTHING, true);
    return this.show({ status: this.wantsWifi ? 'wifi' : 'asking', bytes }, false);
  }

  private show(next: GuardState, mayPass: boolean): boolean {
    const isSame =
      next.status === this.state.status &&
      (next.status === 'nothing' ||
        (this.state.status !== 'nothing' && next.bytes === this.state.bytes));
    if (!isSame) {
      this.state = next;
      for (const listener of this.listeners) listener();
    }
    return mayPass;
  }
}
