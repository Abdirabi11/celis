import Form from 'next/form';
import Link from 'next/link';

import { REPORT_REASONS, ReportGroupsQuerySchema } from '@celis/contracts';

import { FilterField } from '@/components/moderation/queue-filters';
import { ReportsInbox } from '@/components/moderation/reports-inbox';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await openSection('/reports');
  const given = Object.entries(await searchParams).filter(([, value]) => value !== '');
  // Addresses that make no sense show everything.
  const query =
    ReportGroupsQuerySchema.safeParse(Object.fromEntries(given)).data ??
    ReportGroupsQuerySchema.parse({});
  const { targetType, reason, cursor } = query;
  const { nav, reportsInbox, reportReasons, queue } = await getMessages();
  const { groups, nextCursor } = await callApi('GET /v1/admin/reports/groups', { query });
  const filters = { ...(targetType && { targetType }), ...(reason && { reason }) };
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav.reports}</h1>
      <p className="mt-1 mb-4 max-w-3xl text-sm text-muted-foreground">{reportsInbox.hint}</p>
      <Form
        key={JSON.stringify(filters)}
        action="/reports"
        aria-label={queue.filters}
        className="mb-4 flex flex-wrap items-end gap-3"
      >
        <FilterField
          name="targetType"
          label={reportsInbox.type}
          any={queue.any}
          value={targetType ?? ''}
          options={[
            ['listing', reportsInbox.listings],
            ['user', reportsInbox.users],
          ]}
        />
        <FilterField
          name="reason"
          label={reportsInbox.reason}
          any={queue.any}
          value={reason ?? ''}
          options={REPORT_REASONS.map((code) => [code, reportReasons[code]])}
        />
        <Button type="submit" variant="outline">
          {queue.apply}
        </Button>
      </Form>
      <ReportsInbox key={`${JSON.stringify(filters)} ${cursor ?? ''}`} groups={groups} />
      {nextCursor && (
        <Button asChild variant="outline" className="mt-4">
          <Link href={{ pathname: '/reports', query: { ...filters, cursor: nextCursor } }}>
            {reportsInbox.nextPage}
          </Link>
        </Button>
      )}
    </>
  );
}
