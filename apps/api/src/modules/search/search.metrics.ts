import { Injectable } from '@nestjs/common';
import { Counter, Gauge, Registry } from '@prometheus-io/client';

import { PrismaService } from '../../infra/prisma/prisma.service.js';

export type FallbackReason = 'unreachable' | 'refused' | 'paused';

/**
 * Search metrics, served by the API's GET /metrics. The outbox numbers are read
 * from the database on each request, so they are right even when no worker runs:
 * exactly the situation they must show.
 */
@Injectable()
export class SearchMetrics {
  private readonly fallbacks: Counter<'reason'>;
  private readonly searches: Counter<'engine'>;

  constructor(registry: Registry, prisma: PrismaService) {
    this.searches = new Counter({
      name: 'celis_search_requests_total',
      help: 'Listing searches answered, by engine',
      labelNames: ['engine'],
      registers: [registry],
    });
    this.fallbacks = new Counter({
      name: 'celis_search_fallback_total',
      help: 'Searches answered by Postgres because Meilisearch could not',
      labelNames: ['reason'],
      registers: [registry],
    });
    // All three are collected at the same time: one query answers them all.
    let reading: Promise<OutboxState> | undefined;
    const read = () =>
      (reading ??= readOutbox(prisma).finally(() => {
        reading = undefined;
      }));
    const gauge = (name: string, help: string, key: keyof OutboxState) =>
      new Gauge({
        name,
        help,
        registers: [registry],
        async collect() {
          this.set((await read())[key]);
        },
      });
    gauge('celis_search_outbox_pending', 'Listing changes not yet in the search index', 'pending');
    gauge(
      'celis_search_outbox_dead',
      'Listing changes given up on. Fix the cause, then run search:reindex',
      'dead',
    );
    gauge(
      'celis_search_outbox_lag_seconds',
      'Age of the oldest listing change not yet in the search index. Alert above 60',
      'lag',
    );
  }

  answered(engine: 'meilisearch' | 'postgres'): void {
    this.searches.inc({ engine });
  }

  fellBack(reason: FallbackReason): void {
    this.fallbacks.inc({ reason });
  }
}

interface OutboxState {
  lag: number;
  pending: number;
  dead: number;
}

async function readOutbox(prisma: PrismaService): Promise<OutboxState> {
  const [row] = await prisma.$queryRaw<OutboxState[]>`
    SELECT
      GREATEST(COALESCE(EXTRACT(EPOCH FROM
        now() - min(created_at) FILTER (WHERE dead_at IS NULL)), 0), 0)::float8 AS lag,
      (count(*) FILTER (WHERE dead_at IS NULL))::int AS pending,
      (count(*) FILTER (WHERE dead_at IS NOT NULL))::int AS dead
    FROM outbox WHERE aggregate = 'listing' AND processed_at IS NULL`;
  return row ?? { lag: 0, pending: 0, dead: 0 };
}
