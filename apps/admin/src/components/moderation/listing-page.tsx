'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import type { ListingDecision, ListingDecisionBody } from '@celis/contracts';

import { errorText, useMessages } from '@/components/messages';
import { Kbd, StatusBadge } from '@/components/moderation/bits';
import { DecisionDialog } from '@/components/moderation/decision-dialog';
import { Findings } from '@/components/moderation/findings';
import { ListingReviewDetails, ReviewTitle } from '@/components/moderation/listing-review';
import { ShortcutHelp } from '@/components/moderation/shortcut-help';
import { Button } from '@/components/ui/button';
import { allowedDecisions } from '@/lib/review';
import type { ReviewView } from '@/lib/review';
import { sendDecision } from '@/lib/send-decision';
import { useShortcuts } from '@/lib/use-shortcuts';

/** What a decision will make of the listing, shown until the API has answered. */
const AFTER = { approve: 'active', reject: 'rejected', remove: 'removed' } as const;

/** One listing outside of the queue, e.g. from a report or a profile. */
export function ListingPage({ view }: { view: ReviewView }) {
  const messages = useMessages();
  const { review } = messages;
  const router = useRouter();
  const [dialog, setDialog] = useState<'reject' | 'remove' | null>(null);
  const [zoomed, setZoomed] = useState<number | null>(null);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  /** The decision on its way, for this version of the page. */
  const [sent, setSent] = useState<{ view: ReviewView; decision: ListingDecision } | null>(null);
  const { listing, seller } = view;
  const pending = sent?.view === view ? sent.decision : null;
  const hasAppeal = Boolean(view.case?.appeal);
  const can = pending || hasAppeal ? [] : allowedDecisions(listing.status, view.case !== null);
  const status =
    pending === 'approve' && listing.status !== 'pending_review'
      ? listing.status
      : pending
        ? AFTER[pending]
        : listing.status;

  const decide = (body: ListingDecisionBody) => {
    setDialog(null);
    setSent({ view, decision: body.decision });
    sendDecision(messages, '', listing.title, {
      kind: 'listing',
      listingId: listing.id,
      body,
    }).then(
      ({ title, description }) => {
        toast.success(title, { description });
        router.refresh();
      },
      (error: unknown) => {
        setSent(null);
        toast.error(errorText(messages, error));
      },
    );
  };
  const start = (decision: ListingDecision) => {
    if (!can.includes(decision)) return;
    if (decision === 'approve') decide({ decision });
    else setDialog(decision);
  };
  useShortcuts({
    a: () => {
      start('approve');
    },
    r: () => {
      start('reject');
    },
    x: () => {
      start('remove');
    },
    z: () => {
      if (listing.photos.length > 0) setZoomed(0);
    },
    '?': () => {
      setIsHelpOpen(true);
    },
  });

  return (
    <article>
      <header className="mb-4 space-y-2">
        <h1 className="text-2xl font-semibold">
          <ReviewTitle view={view} />
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={status} />
          {view.case && <Findings item={view.case} />}
        </div>
        {hasAppeal ? (
          <p className="text-sm">
            {review.appealOpen}{' '}
            <Link href="/appeals" className="text-primary underline underline-offset-4">
              {review.toAppeals}
            </Link>
          </p>
        ) : can.length > 0 ? (
          <div className="flex gap-2">
            {can.map((decision) => (
              <Button
                key={decision}
                variant={
                  decision === 'approve'
                    ? 'default'
                    : decision === 'remove'
                      ? 'destructive'
                      : 'outline'
                }
                onClick={() => {
                  start(decision);
                }}
              >
                {review[decision]}{' '}
                <Kbd>{decision === 'remove' ? 'X' : decision === 'reject' ? 'R' : 'A'}</Kbd>
              </Button>
            ))}
          </div>
        ) : (
          !pending && <p className="text-sm text-muted-foreground">{review.nothingToDecide}</p>
        )}
      </header>
      <ListingReviewDetails view={view} zoomed={zoomed} onZoom={setZoomed} />
      <DecisionDialog
        decision={dialog}
        target={{
          listingId: listing.id,
          title: listing.title,
          strikes: seller.strikes,
          locale: seller.locale,
        }}
        onClose={() => {
          setDialog(null);
        }}
        onDecide={decide}
      />
      <ShortcutHelp
        isOpen={isHelpOpen}
        onClose={() => {
          setIsHelpOpen(false);
        }}
      />
    </article>
  );
}
