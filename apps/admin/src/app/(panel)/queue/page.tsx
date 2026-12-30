import { QueueFilters } from '@/components/moderation/queue-filters';
import { QueueWorkspace } from '@/components/moderation/queue-workspace';
import type { Names } from '@/components/moderation/queue-workspace';
import { getLocale, getMessages } from '@/server/messages';
import { queueQuery } from '@/server/queue';
import { getReference, namesOf } from '@/server/reference';
import { callApi, openSection, withApi } from '@/server/staff';

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await openSection('/queue');
  const { case: caseId, cursor: _cursor, ...params } = await searchParams;
  const query = queueQuery(params);
  const { decidableByMe: _always, limit: _limit, ...filters } = query;
  const locale = await getLocale();
  const [{ nav }, reference, queue] = await Promise.all([
    getMessages(),
    withApi('reference', (api) => getReference(api, locale)),
    callApi('GET /v1/admin/queue', { query }),
  ]);
  const names: Names = {
    cities: namesOf(reference.cities),
    categories: namesOf(reference.categories),
  };
  const values = Object.fromEntries(
    Object.entries(filters).map(([name, value]) => [name, String(value)]),
  );
  const address = new URLSearchParams(values).toString();
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{nav.queue}</h1>
      <QueueFilters
        key={`filters ${address}`}
        values={values}
        cities={reference.cities}
        categories={reference.categories}
      />
      <QueueWorkspace
        key={address}
        initial={queue}
        filters={address}
        names={names}
        initialCaseId={typeof caseId === 'string' ? caseId : null}
        // eslint-disable-next-line react-hooks/purity -- rendered once per request
        now={Date.now()}
      />
    </>
  );
}
