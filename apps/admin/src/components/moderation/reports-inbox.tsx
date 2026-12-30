'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import type { ReportGroup, ResolveReportBody } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { errorText, useMessages } from '@/components/messages';
import { Person, StatusBadge, Thumb } from '@/components/moderation/bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { labelOf } from '@/lib/labels';
import { postJson } from '@/lib/post';

type Report = ReportGroup['reports'][number];
type Resolution = ResolveReportBody['resolution'];

/** Open reports, one card per listing or person. Answered ones leave at once, and return on failure. */
export function ReportsInbox({ groups }: { groups: ReportGroup[] }) {
  const messages = useMessages();
  const { reportsInbox, done } = messages;
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());

  const mark = (ids: string[], isAnswered: boolean) => {
    setAnswered((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (isAnswered) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };
  const resolve = async (reports: Report[], resolution: Resolution) => {
    const ids = reports.map((report) => report.id);
    mark(ids, true);
    // One after the other: they share one case.
    for (const [index, id] of ids.entries()) {
      try {
        await postJson(`/api/reports/${id}/resolve`, { resolution });
      } catch (error) {
        mark(ids.slice(index), false);
        toast.error(errorText(messages, error));
        return;
      }
    }
    toast.success(resolution === 'actioned' ? done.reportActioned : done.reportDismissed, {
      description: done.audit,
    });
  };

  const open = groups.flatMap((group) => {
    const reports = group.reports.filter((report) => !answered.has(report.id));
    const more = group.openCount - group.reports.length;
    return reports.length + more > 0 ? [{ group, reports, more }] : [];
  });
  if (open.length === 0) {
    return <p className="py-12 text-center text-muted-foreground">{reportsInbox.empty}</p>;
  }
  return (
    <ul className="space-y-4">
      {open.map(({ group, reports, more }) => (
        <li key={`${group.targetType} ${group.targetId}`}>
          <GroupCard group={group} reports={reports} more={more} onResolve={resolve} />
        </li>
      ))}
    </ul>
  );
}

function GroupCard({
  group,
  reports,
  more,
  onResolve,
}: {
  group: ReportGroup;
  /** Those not answered yet. */
  reports: Report[];
  /** Open ones that are not loaded. */
  more: number;
  onResolve: (reports: Report[], resolution: Resolution) => Promise<void>;
}) {
  const { reportsInbox, reportReasons, review } = useMessages();
  const { listing, owner } = group;
  const isListing = group.targetType === 'listing';
  const title = listing?.title ?? owner?.displayName ?? reportsInbox.gone;
  return (
    <Card>
      <article aria-label={title}>
        <header className="flex flex-wrap items-start gap-3">
          {isListing && <Thumb src={listing?.image ?? null} />}
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="flex flex-wrap items-center gap-2 font-medium">
              <bdi>{title}</bdi>
              {listing && <StatusBadge status={listing.status} />}
              <Badge tone="warning">
                {formatMessage(reportsInbox.count, { count: reports.length + more })}
              </Badge>
            </h2>
            {owner && (
              <p className="text-sm">
                {isListing && `${review.seller}: `}
                <Person person={owner} />
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              {Object.entries(group.reasons)
                .map(([reason, count]) => `${labelOf(reportReasons, reason)} ${String(count)}×`)
                .join(' · ')}{' '}
              · {formatMessage(reportsInbox.since, { date: formatDateTime(group.since) })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={`/${isListing ? 'listings' : 'users'}/${group.targetId}`}>
                {isListing ? reportsInbox.reviewListing : reportsInbox.openUser}
              </Link>
            </Button>
            {reports.length > 1 && (
              <Button variant="outline" onClick={() => void onResolve(reports, 'dismissed')}>
                {reportsInbox.dismissAll}
              </Button>
            )}
          </div>
        </header>
        <ul className="mt-4 divide-y border-t text-sm">
          {reports.map((report) => (
            <ReportRow key={report.id} report={report} onResolve={onResolve} />
          ))}
        </ul>
        {more > 0 && (
          <p className="mt-2 text-sm text-muted-foreground">
            {formatMessage(reportsInbox.more, { count: more })}
          </p>
        )}
      </article>
    </Card>
  );
}

function ReportRow({
  report,
  onResolve,
}: {
  report: Report;
  onResolve: (reports: Report[], resolution: Resolution) => Promise<void>;
}) {
  const { reportsInbox, reportReasons } = useMessages();
  const { reporter } = report;
  const known = reporter.reportsActioned + reporter.reportsDismissed;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p>
          <span className="font-medium">{reportReasons[report.reason]}</span>
          {report.details && (
            <>
              {': '}
              <bdi>“{report.details}”</bdi>
            </>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-2">
          <span className="text-muted-foreground">{reportsInbox.reporter}:</span>
          <Person person={reporter} />
          <Badge
            data-testid="reliability"
            tone={
              known === 0 ? 'neutral' : reporter.reportsActioned * 2 >= known ? 'good' : 'warning'
            }
          >
            {known === 0
              ? reportsInbox.noRecord
              : formatMessage(reportsInbox.reliability, {
                  actioned: reporter.reportsActioned,
                  total: known,
                })}
          </Badge>
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => void onResolve([report], 'actioned')}>
        {reportsInbox.uphold}
      </Button>
      <Button variant="outline" size="sm" onClick={() => void onResolve([report], 'dismissed')}>
        {reportsInbox.dismiss}
      </Button>
    </li>
  );
}
