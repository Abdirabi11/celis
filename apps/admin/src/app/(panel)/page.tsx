import { Suspense } from 'react';

import { formatMessage } from '@celis/i18n/admin';

import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

const DAYS = 7;

export default async function DashboardPage() {
  await openSection('/');
  const { nav, dashboard } = await getMessages();
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav.dashboard}</h1>
      <h2 className="mt-6 mb-3 font-medium">
        {formatMessage(dashboard.reviewTimes, { days: DAYS })}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Suspense fallback={<LoadingFigures />}>
          <ReviewFigures />
        </Suspense>
      </div>
    </>
  );
}

async function ReviewFigures() {
  const { dashboard } = await getMessages();
  const { waiting, targetSec, decided, medianSec, withinTarget } = await callApi(
    'GET /v1/admin/metrics/sla',
    { query: { days: DAYS } },
  );
  const minutes = (seconds: number) => Math.round(seconds / 60);
  const figures = [
    {
      label: dashboard.waiting,
      value: String(waiting.count),
      detail: formatMessage(dashboard.overdue, {
        count: waiting.overdue,
        minutes: minutes(targetSec),
      }),
    },
    { label: dashboard.decided, value: String(decided) },
    {
      label: dashboard.median,
      value:
        medianSec === null
          ? dashboard.none
          : formatMessage(dashboard.minutes, { minutes: minutes(medianSec) }),
    },
    {
      label: dashboard.withinTarget,
      value: withinTarget === null ? dashboard.none : `${String(Math.round(withinTarget * 100))}%`,
    },
  ];
  return figures.map(({ label, value, detail }) => (
    <Card key={label}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}
    </Card>
  ));
}

function LoadingFigures() {
  return Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-28" />);
}
