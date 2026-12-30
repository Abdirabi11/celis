import Link from 'next/link';

import { AppealsList } from '@/components/moderation/appeals-list';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/server/messages';
import { queueQuery } from '@/server/queue';
import { callApi, openSection } from '@/server/staff';

export default async function AppealsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await openSection('/appeals');
  const { cursor } = await searchParams;
  const { nav, appealsList, reportsInbox } = await getMessages();
  const { cases, nextCursor } = await callApi('GET /v1/admin/queue', {
    query: { ...queueQuery({ cursor }), source: 'appeal' },
  });
  return (
    <>
      <h1 className="text-2xl font-semibold">{nav.appeals}</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">{appealsList.hint}</p>
      <AppealsList key={String(cursor)} cases={cases} />
      {nextCursor && (
        <Button asChild variant="outline" className="mt-6">
          <Link href={{ pathname: '/appeals', query: { cursor: nextCursor } }}>
            {reportsInbox.nextPage}
          </Link>
        </Button>
      )}
    </>
  );
}
