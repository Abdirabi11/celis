import { CircleAlertIcon, CircleCheckIcon } from 'lucide-react';

import type { DashboardMetrics } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';
import type { AdminLocale, AdminMessages } from '@celis/i18n/admin';

import { BarList, ColumnChart, DataTable } from '@/components/dashboard/charts';
import { Card } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { nameIn } from '@/lib/settings';

import type { ReactNode } from 'react';

/** The longest bars; the rest is one line of text. */
const TOP = 10;
/** 2027-01-31 → 31/01 */
const dayMonth = (date: string) => date.split('-').slice(1).reverse().join('/');
const percent = (share: number) => Math.round(share * 100);

/** Everything that is counted at most every five minutes. */
export function Metrics({
  metrics,
  messages,
  locale,
}: {
  metrics: DashboardMetrics;
  messages: AdminMessages;
  locale: AdminLocale;
}) {
  const { dashboard, reportReasons } = messages;
  const { newListings, approval, review, activeListings, otp } = metrics;
  const minutes = (seconds: number | null) =>
    seconds === null
      ? dashboard.none
      : formatMessage(dashboard.minutes, { minutes: Math.round(seconds / 60) });
  const target = Math.round(review.targetSec / 60);
  const against = (seconds: number | null) =>
    seconds !== null && (
      <SlaNote
        isLate={seconds > review.targetSec}
        text={formatMessage(seconds > review.targetSec ? dashboard.overTarget : dashboard.target, {
          minutes: target,
        })}
      />
    );
  const named = (rows: DashboardMetrics['activeListings']['byCity']) =>
    rows.map(({ id, names, count }) => ({ key: id, label: nameIn(names, locale), value: count }));
  const lists = [
    { title: dashboard.byCity, bars: named(activeListings.byCity) },
    { title: dashboard.byCategory, bars: named(activeListings.byCategory) },
    {
      title: dashboard.reportReasons,
      bars: metrics.reportReasons.map(({ reason, count }) => ({
        key: reason,
        label: reportReasons[reason],
        value: count,
      })),
    },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Figure label={dashboard.newTotal} value={newListings.total.toLocaleString('en')} />
        <Figure
          label={dashboard.activeListings}
          value={activeListings.total.toLocaleString('en')}
        />
        <Figure label={dashboard.openCases} value={metrics.openCases.toLocaleString('en')} />
        <Figure
          label={dashboard.approval}
          value={approval.rate === null ? dashboard.none : `${String(percent(approval.rate))}%`}
          detail={formatMessage(dashboard.approvalDetail, {
            approved: approval.approved,
            reviewed: approval.reviewed,
          })}
        />
        <Figure
          label={dashboard.median}
          value={minutes(review.medianSec)}
          detail={against(review.medianSec)}
        />
        <Figure
          label={dashboard.p90}
          value={minutes(review.p90Sec)}
          detail={against(review.p90Sec)}
        />
      </div>
      <Card>
        <h2 className="mb-4 font-medium">{dashboard.newListings}</h2>
        <ColumnChart
          label={dashboard.newListings}
          tableLabel={dashboard.asTable}
          headings={[dashboard.day, dashboard.count]}
          bars={newListings.byDay.map(({ date, count }) => ({
            key: date,
            label: dayMonth(date),
            value: count,
          }))}
        />
      </Card>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {lists.map(({ title, bars }) => (
          <Card key={title}>
            <h2 className="mb-4 font-medium">{title}</h2>
            {bars.length === 0 ? (
              <p className="text-sm text-muted-foreground">{dashboard.none}</p>
            ) : (
              <BarList label={title} bars={bars.slice(0, TOP)} />
            )}
            {bars.length > TOP && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-primary">
                  {formatMessage(dashboard.others, { count: bars.length - TOP })}
                </summary>
                <ul className="mt-2 space-y-1">
                  {bars.slice(TOP).map((bar) => (
                    <li key={bar.key}>{`${bar.label}: ${bar.value.toLocaleString('en')}`}</li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
        ))}
        <Card>
          <h2 className="font-medium">{dashboard.otp}</h2>
          <p className="mt-1 mb-3 text-xs text-muted-foreground">{dashboard.otpHint}</p>
          {otp.length === 0 ? (
            <p className="text-sm text-muted-foreground">{dashboard.none}</p>
          ) : (
            <DataTable
              headings={[
                dashboard.provider,
                dashboard.sent,
                dashboard.arrived,
                dashboard.failed,
                dashboard.rate,
              ]}
              rows={otp.map((row) => [
                row.provider === 'pending' ? dashboard.notSent : `${row.provider} (${row.channel})`,
                row.sent,
                row.arrived,
                row.failed,
                row.rate === null ? '–' : `${String(percent(row.rate))}%`,
              ])}
            />
          )}
        </Card>
      </div>
      <p className="text-xs text-muted-foreground">
        {formatMessage(dashboard.updated, { time: formatDateTime(metrics.generatedAt) })}
      </p>
    </div>
  );
}

function SlaNote({ isLate, text }: { isLate: boolean; text: string }) {
  const Icon = isLate ? CircleAlertIcon : CircleCheckIcon;
  return (
    <span className="flex items-center gap-1.5">
      <Icon
        aria-hidden
        className={isLate ? 'size-4 shrink-0 text-destructive' : 'size-4 shrink-0 text-emerald-700'}
      />
      {text}
    </span>
  );
}

export function Figure({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: ReactNode;
}) {
  return (
    <Card>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {detail && <div className="mt-1 text-sm text-muted-foreground">{detail}</div>}
    </Card>
  );
}
