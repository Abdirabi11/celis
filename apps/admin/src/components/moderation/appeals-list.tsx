'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import type { ModerationCase } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { errorText, useMessages } from '@/components/messages';
import { Person, StatusBadge } from '@/components/moderation/bits';
import { AppealDialog, AppealText } from '@/components/moderation/case-panel';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { sendDecision } from '@/lib/send-decision';

/** Appeals that this moderator may decide. */
export function AppealsList({ cases }: { cases: ModerationCase[] }) {
  const messages = useMessages();
  const { appealsList, reportsInbox, done } = messages;
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<{
    item: ModerationCase;
    decision: 'accept' | 'reject';
  } | null>(null);
  const titleOf = (item: ModerationCase) => item.listing?.title ?? appealsList.account;

  const decide = (item: ModerationCase, body: { decision: 'accept' | 'reject'; note: string }) => {
    if (!item.appeal) return;
    setDialog(null);
    setAnswered((current) => new Set(current).add(item.id));
    sendDecision(messages, item.id, titleOf(item), {
      kind: 'appeal',
      appealId: item.appeal.id,
      body,
    }).then(
      ({ title, description }) => {
        toast.success(title, { description });
      },
      (error: unknown) => {
        setAnswered((current) => new Set([...current].filter((id) => id !== item.id)));
        toast.error(formatMessage(done.undone, { title: titleOf(item) }), {
          description: errorText(messages, error),
        });
      },
    );
  };

  // The API leaves own decisions out; this holds even if it did not.
  const open = cases.filter(
    (item) => item.appeal && !item.appeal.isOwnDecision && !answered.has(item.id),
  );
  if (open.length === 0) {
    return <p className="py-12 text-center text-muted-foreground">{appealsList.empty}</p>;
  }
  return (
    <>
      <ul className="space-y-6">
        {open.map((item) => (
          <li key={item.id}>
            <article aria-label={titleOf(item)} className="space-y-2">
              <h2 className="flex flex-wrap items-center gap-2 font-medium">
                <bdi>{titleOf(item)}</bdi>
                {item.listing && <StatusBadge status={item.listing.status} />}
                <span className="text-sm font-normal text-muted-foreground">
                  {formatMessage(reportsInbox.since, { date: formatDateTime(item.createdAt) })}
                </span>
              </h2>
              {item.owner && (
                <p className="text-sm">
                  <Person person={item.owner} />
                </p>
              )}
              {item.appeal && <AppealText appeal={item.appeal} />}
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => {
                    setDialog({ item, decision: 'accept' });
                  }}
                >
                  {appealsList.accept}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setDialog({ item, decision: 'reject' });
                  }}
                >
                  {appealsList.reject}
                </Button>
                {item.listing && (
                  <Button asChild variant="outline">
                    <Link href={`/listings/${item.listing.id}`}>{reportsInbox.reviewListing}</Link>
                  </Button>
                )}
              </div>
            </article>
          </li>
        ))}
      </ul>
      <AppealDialog
        decision={dialog?.decision ?? null}
        onClose={() => {
          setDialog(null);
        }}
        onDecide={(body) => {
          if (dialog) decide(dialog.item, body);
        }}
      />
    </>
  );
}
