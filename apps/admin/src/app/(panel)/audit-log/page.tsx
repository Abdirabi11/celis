import Form from 'next/form';
import Link from 'next/link';

import { AUDIT_ACTIONS, AuditLogQuerySchema } from '@celis/contracts';

import { FilterField } from '@/components/moderation/queue-filters';
import { TextField } from '@/components/settings/fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatDateTime } from '@/lib/format';
import { labelOf } from '@/lib/labels';
import { first } from '@/lib/search-params';
import type { SearchParams } from '@/lib/search-params';
import { getMessages } from '@/server/messages';
import { callApi, openSection } from '@/server/staff';

export default async function AuditLogPage({ searchParams }: { searchParams: SearchParams }) {
  await openSection('/audit-log');
  const { nav, audit, auditActions, entities, forms, roles } = await getMessages();
  const { cursor, ...values } = first(await searchParams);
  const query = AuditLogQuerySchema.safeParse({ ...values, cursor });
  const page = query.success
    ? await callApi('GET /v1/admin/audit-log', { query: query.data })
    : { entries: [], nextCursor: null };
  const roleNames: Record<string, string> = roles;
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{nav.auditLog}</h1>
      <Form
        // Filled in again from the address, also after "reset".
        key={JSON.stringify(values)}
        action="/audit-log"
        aria-label={forms.filter}
        className="mb-6 grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <FilterField
          name="action"
          label={audit.action}
          any={forms.any}
          value={values.action ?? ''}
          options={Object.values(AUDIT_ACTIONS).map((action) => [action, auditActions[action]])}
        />
        <FilterField
          name="entity"
          label={audit.entity}
          any={forms.any}
          value={values.entity ?? ''}
          options={Object.entries(entities)}
        />
        <TextField label={audit.from} name="from" type="date" defaultValue={values.from} />
        <TextField label={audit.to} name="to" type="date" defaultValue={values.to} />
        <TextField label={audit.actorId} name="actorId" defaultValue={values.actorId} />
        <TextField label={audit.entityId} name="entityId" defaultValue={values.entityId} />
        <div className="flex gap-2">
          <Button type="submit" variant="outline">
            {forms.filter}
          </Button>
          {Object.keys(values).length > 0 && (
            <Button asChild variant="ghost">
              <Link href="/audit-log">{forms.reset}</Link>
            </Button>
          )}
        </div>
      </Form>
      {page.entries.length === 0 ? (
        <p role="status" className="text-sm">
          {query.success ? audit.empty : audit.invalid}
        </p>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-start text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>
                {[audit.time, audit.actor, audit.action, audit.entity, audit.details].map(
                  (heading) => (
                    <th key={heading} scope="col" className="px-4 py-2 text-start font-medium">
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {page.entries.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td className="px-4 py-2">
                    {entry.actor ? (
                      <>
                        <Link
                          className="text-primary underline-offset-4 hover:underline"
                          href={`/users/${entry.actor.id}`}
                        >
                          {entry.actor.displayName ??
                            (entry.actor.role === null
                              ? audit.deletedAccount
                              : entry.actor.id.slice(-8))}
                        </Link>
                        {entry.actor.role && roleNames[entry.actor.role] && (
                          <span className="block text-xs text-muted-foreground">
                            {roleNames[entry.actor.role]}
                          </span>
                        )}
                      </>
                    ) : (
                      audit.system
                    )}
                  </td>
                  <td className="px-4 py-2">{labelOf(auditActions, entry.action)}</td>
                  <td className="px-4 py-2">
                    {labelOf(entities, entry.entity)}
                    {entry.entityId && (
                      <Link
                        className="block font-mono text-xs text-primary underline-offset-4 hover:underline"
                        title={entry.entityId}
                        href={`/audit-log?${new URLSearchParams({ entity: entry.entity, entityId: entry.entityId }).toString()}`}
                      >
                        …{entry.entityId.slice(-8)}
                      </Link>
                    )}
                  </td>
                  <td className="max-w-md px-4 py-2">
                    {entry.diff !== null && entry.diff !== undefined && (
                      <details>
                        <summary className="cursor-pointer text-primary">{audit.show}</summary>
                        <pre
                          dir="ltr"
                          className="mt-1 max-h-80 overflow-auto rounded-md bg-muted p-2 text-xs"
                        >
                          {JSON.stringify(entry.diff, null, 2)}
                        </pre>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {page.nextCursor && (
        <Button asChild variant="outline" className="mt-4">
          <Link
            href={`/audit-log?${new URLSearchParams({ ...values, cursor: page.nextCursor }).toString()}`}
          >
            {forms.nextPage}
          </Link>
        </Button>
      )}
    </>
  );
}
