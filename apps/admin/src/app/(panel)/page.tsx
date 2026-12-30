import Link from 'next/link';
import { Suspense } from 'react';

import { formatMessage } from '@celis/i18n/admin';

import { Figure, Metrics } from '@/components/dashboard/metrics';
import { Skeleton } from '@/components/ui/skeleton';
import { formatAge } from '@/lib/format';
import { first } from '@/lib/search-params';
import type { SearchParams } from '@/lib/search-params';
import { cn } from '@/lib/utils';
import { getLocale, getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

const PERIODS = [7, 14, 30] as const;

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  await openSection('/');
  const { nav, dashboard } = await getMessages();
  const params = first(await searchParams);
  const days = PERIODS.find((period) => String(period) === params.days) ?? 7;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{nav.dashboard}</h1>
        <nav aria-label={dashboard.period} className="flex rounded-md border bg-card text-sm">
          {PERIODS.map((period) => (
            <Link
              key={period}
              href={`/?days=${String(period)}`}
              aria-current={period === days ? 'page' : undefined}
              className={cn(
                'px-3 py-2 outline-none first:rounded-s-md last:rounded-e-md focus-visible:ring-2 focus-visible:ring-ring',
                period === days && 'bg-accent font-medium text-accent-foreground',
              )}
            >
              {formatMessage(dashboard.lastDays, { days: period })}
            </Link>
          ))}
        </nav>
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Suspense fallback={<Skeleton className="h-28" />}>
          <Waiting />
        </Suspense>
      </div>
      <Suspense key={days} fallback={<Skeleton className="h-96" />}>
        <Counted days={days} />
      </Suspense>
    </>
  );
}

/** Right now, not up to five minutes ago: somebody may have to act on it. */
async function Waiting() {
  const { dashboard } = await getMessages();
  const { waiting, targetSec } = await callApi('GET /v1/admin/metrics/sla', {
    query: { days: 1 },
  });
  return (
    <>
      <Figure
        label={dashboard.waiting}
        value={String(waiting.count)}
        detail={formatMessage(dashboard.overdue, {
          count: waiting.overdue,
          minutes: Math.round(targetSec / 60),
        })}
      />
      <Figure
        label={dashboard.oldest}
        value={
          waiting.oldestSince === null ? '–' : formatAge(waiting.oldestSince, new Date().getTime())
        }
      />
    </>
  );
}

async function Counted({ days }: { days: number }) {
  const [messages, locale, metrics] = await Promise.all([
    getMessages(),
    getLocale(),
    callApi('GET /v1/admin/metrics/dashboard', { query: { days } }),
  ]);
  return <Metrics metrics={metrics} messages={messages} locale={locale} />;
}
