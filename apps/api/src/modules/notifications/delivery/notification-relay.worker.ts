import { setTimeout as sleep } from 'node:timers/promises';

import { Injectable, Logger } from '@nestjs/common';

import { NotificationService } from '../core/notification.service.js';

import { NotificationRelay, RELAY_BATCH } from './notification-relay.service.js';

import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

const POLL_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;
const SWEEP_EVERY_MS = 30_000;

/** Reads the outbox once a second, and queues deferred messages when their time has come. */
@Injectable()
export class NotificationRelayWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('NotificationRelay');
  private readonly stop = new AbortController();
  private running: Promise<void> | undefined;
  private sweptAt = 0;
  private failures = 0;

  constructor(
    private readonly relay: NotificationRelay,
    private readonly notifications: NotificationService,
  ) {}

  onApplicationBootstrap(): void {
    this.running = this.loop();
  }

  async onModuleDestroy(): Promise<void> {
    this.stop.abort();
    await this.running;
  }

  private async loop(): Promise<void> {
    const { signal } = this.stop;
    while (!signal.aborted) {
      const pause = await this.tick();
      // Aborting ends the pause with an exception.
      await sleep(pause, undefined, { signal }).catch(() => undefined);
    }
  }

  /** One round. Returns the pause before the next. */
  private async tick(): Promise<number> {
    try {
      const taken = await this.relay.relay();
      if (Date.now() - this.sweptAt >= SWEEP_EVERY_MS) {
        await this.notifications.enqueueDue();
        this.sweptAt = Date.now();
      }
      this.failures = 0;
      return taken === RELAY_BATCH ? 0 : POLL_MS;
    } catch (error) {
      this.failures += 1;
      const delay = Math.min(POLL_MS * 2 ** this.failures, MAX_BACKOFF_MS);
      this.logger.error({ err: error, retryInMs: delay }, 'Reading notification events failed');
      return delay;
    }
  }
}
