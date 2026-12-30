'use client';

import { ChevronLeftIcon, ChevronRightIcon, CircleHelpIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type { ListingDecisionBody, ListingDecisionResult, ModerationCase } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { errorText, useMessages } from '@/components/messages';
import { Kbd, Person, StatusBadge } from '@/components/moderation/bits';
import { DecisionDialog } from '@/components/moderation/decision-dialog';
import { Findings } from '@/components/moderation/findings';
import { ListingReviewDetails, ReviewTitle } from '@/components/moderation/listing-review';
import { NoteDialog } from '@/components/moderation/note-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { claimCase, releaseCase } from '@/lib/claims';
import { formatTime } from '@/lib/format';
import { PostError } from '@/lib/post';
import { allowedDecisions } from '@/lib/review';
import type { ReviewView } from '@/lib/review';
import type { ReviewCache } from '@/lib/review-cache';
import { useShortcuts } from '@/lib/use-shortcuts';

/** A decision on its way to the API. */
export type CaseDecision =
  | { kind: 'listing'; listingId: string; body: ListingDecisionBody }
  | { kind: 'close'; note: string }
  | { kind: 'appeal'; appealId: string; body: { decision: 'accept' | 'reject'; note: string } };

type Claim =
  { state: 'claiming' } | { state: 'mine'; until: string } | { state: 'refused'; code: string };
type DialogName = 'approve' | 'reject' | 'remove';

/** One open case: reserves it, shows what it is about and takes the decision. */
export function CasePanel({
  item,
  position,
  count,
  reviews,
  seller,
  onDecide,
  onGone,
  onMove,
  onBack,
  onHelp,
}: {
  item: ModerationCase;
  /** From 1. */
  position: number;
  count: number;
  reviews: ReviewCache;
  /** The seller after the latest decision here: `reviews` may be from before it. */
  seller: ListingDecisionResult['seller'] | undefined;
  onDecide: (item: ModerationCase, decision: CaseDecision) => void;
  /** Somebody else has decided it. */
  onGone: (item: ModerationCase) => void;
  onMove: (step: 1 | -1) => void;
  onBack: () => void;
  onHelp: () => void;
}) {
  const messages = useMessages();
  const { queue, review, sources, appealsList } = messages;
  const [claim, setClaim] = useState<Claim>({ state: 'claiming' });
  const [loaded, setLoaded] = useState<ReviewView | null>(null);
  const view =
    loaded && seller
      ? {
          ...loaded,
          seller: { ...loaded.seller, strikes: seller.strikes, status: seller.status },
        }
      : loaded;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [zoomed, setZoomed] = useState<number | null>(null);
  const isDecided = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { id, listing, appeal, owner } = item;
  const listingId = item.targetType === 'listing' ? item.targetId : null;

  const claimEnded = useEffectEvent((result: Claim) => {
    if (result.state === 'refused' && ['CONFLICT', 'NOT_FOUND'].includes(result.code)) onGone(item);
    else setClaim(result);
  });
  useEffect(() => {
    let isOpen = true;
    let isMine = false;
    claimCase(id, () => isOpen).then(
      (until) => {
        if (until === null) return;
        isMine = true;
        if (isOpen) claimEnded({ state: 'mine', until });
        else if (!isDecided.current) releaseCase(id);
      },
      (error: unknown) => {
        if (!isOpen) return;
        claimEnded({ state: 'refused', code: error instanceof PostError ? error.code : '' });
      },
    );
    return () => {
      isOpen = false;
      // Skipped: a colleague can take it at once.

      if (isMine && !isDecided.current) releaseCase(id);
    };
  }, [id]);

  const loadFailed = useEffectEvent((error: unknown) => {
    setLoadError(errorText(messages, error));
  });
  useEffect(() => {
    if (!listingId) return undefined;
    let isOpen = true;
    reviews.load(listingId).then(
      (review) => {
        if (isOpen) setLoaded(review);
      },
      (error: unknown) => {
        if (isOpen) loadFailed(error);
      },
    );
    return () => {
      isOpen = false;
    };
  }, [listingId, reviews]);

  // For screen readers, and so that the next case starts at its top.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  const isReady = claim.state === 'mine' && (listingId === null || view !== null);
  const can: DialogName[] = !isReady
    ? []
    : appeal
      ? ['approve', 'reject']
      : view
        ? allowedDecisions(view.listing.status, true)
        : ['approve'];
  const decide = (decision: CaseDecision) => {
    if (!isReady || isDecided.current) return;
    isDecided.current = true;
    setDialog(null);
    onDecide(item, decision);
  };
  const start = (name: DialogName) => {
    if (!can.includes(name)) return;
    if (name === 'approve' && listingId && !appeal) {
      decide({ kind: 'listing', listingId, body: { decision: 'approve' } });
    } else setDialog(name);
  };
  useShortcuts({
    j: () => {
      onMove(1);
    },
    k: () => {
      onMove(-1);
    },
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
      if (view && view.listing.photos.length > 0) setZoomed(0);
    },
    '?': onHelp,
    Escape: onBack,
  });

  const buttons: { name: DialogName; label: string; key: string }[] = appeal
    ? [
        { name: 'approve', label: appealsList.accept, key: 'A' },
        { name: 'reject', label: appealsList.reject, key: 'R' },
      ]
    : listingId
      ? [
          { name: 'approve', label: review.approve, key: 'A' },
          { name: 'reject', label: review.reject, key: 'R' },
          { name: 'remove', label: review.remove, key: 'X' },
        ]
      : [{ name: 'approve', label: queue.close, key: 'A' }];
  const name = owner?.displayName ?? review.noName;

  return (
    <article aria-labelledby="case-title">
      <div className="sticky top-14 z-[5] -mx-4 border-b bg-background px-4 py-3 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onBack}>
            {queue.backToList}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={queue.previous}
            onClick={() => {
              onMove(-1);
            }}
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {formatMessage(queue.position, { index: position, count })}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={queue.next}
            onClick={() => {
              onMove(1);
            }}
          >
            <ChevronRightIcon aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" aria-label={queue.help} onClick={onHelp}>
            <CircleHelpIcon aria-hidden />
          </Button>
          <div className="ms-auto flex gap-2">
            {buttons.map((button) => (
              <Button
                key={button.name}
                variant={
                  button.name === 'approve'
                    ? 'default'
                    : button.name === 'remove'
                      ? 'destructive'
                      : 'outline'
                }
                disabled={!can.includes(button.name)}
                onClick={() => {
                  start(button.name);
                }}
              >
                {button.label} <Kbd>{button.key}</Kbd>
              </Button>
            ))}
          </div>
        </div>
        <ClaimState claim={claim} item={item} />
      </div>

      <header className="my-4 space-y-2">
        <h2
          id="case-title"
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {view ? (
            <ReviewTitle view={view} />
          ) : listing ? (
            <bdi>{listing.title}</bdi>
          ) : (
            formatMessage(item.targetType === 'media' ? queue.aboutPhoto : queue.aboutUser, {
              name,
            })
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {sources[item.source]}
          {listing && <StatusBadge status={view?.listing.status ?? listing.status} />}
          <Findings item={item} />
        </div>
      </header>

      {appeal && (
        <div className="mb-4">
          <AppealText appeal={appeal} />
        </div>
      )}
      {listingId ? (
        view ? (
          <ListingReviewDetails view={view} zoomed={zoomed} onZoom={setZoomed} />
        ) : loadError ? (
          <Card>
            <p role="alert">
              {review.loadFailed} {loadError}
            </p>
          </Card>
        ) : (
          <div role="status" className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <span className="sr-only">{messages.common.loading}</span>
            <Skeleton className="h-96" />
            <Skeleton className="h-96" />
          </div>
        )
      ) : (
        <Card className="max-w-2xl space-y-3">
          {owner && <Person person={owner} />}
          {!appeal && (
            <p className="text-sm text-muted-foreground">
              {item.targetType === 'media' ? queue.photoText : queue.userText}
            </p>
          )}
          {owner && (
            <Button asChild variant="outline">
              <Link href={`/users/${owner.id}`}>{queue.openUser}</Link>
            </Button>
          )}
        </Card>
      )}

      {listingId && listing && view && !appeal && (
        <DecisionDialog
          decision={dialog === 'approve' ? null : dialog}
          target={{
            listingId,
            title: view.listing.title,
            strikes: view.seller.strikes,
            locale: view.seller.locale,
          }}
          onClose={() => {
            setDialog(null);
          }}
          onDecide={(body) => {
            decide({ kind: 'listing', listingId, body });
          }}
        />
      )}
      {!listingId && !appeal && (
        <NoteDialog
          isOpen={dialog === 'approve'}
          title={queue.closeTitle}
          text={queue.closeText}
          action={queue.close}
          onClose={() => {
            setDialog(null);
          }}
          onConfirm={(note) => {
            decide({ kind: 'close', note });
          }}
        />
      )}
      {appeal && (
        <AppealDialog
          decision={dialog === 'approve' ? 'accept' : dialog === 'reject' ? 'reject' : null}
          onClose={() => {
            setDialog(null);
          }}
          onDecide={(body) => {
            decide({ kind: 'appeal', appealId: appeal.id, body });
          }}
        />
      )}
    </article>
  );
}

function ClaimState({ claim, item }: { claim: Claim; item: ModerationCase }) {
  const messages = useMessages();
  const { queue } = messages;
  let text = queue.claiming;
  if (claim.state === 'mine') {
    text = formatMessage(queue.claimed, { time: formatTime(claim.until) });
  } else if (claim.state === 'refused') {
    text =
      claim.code === 'CASE_CLAIMED' && item.claim
        ? claimedBy(queue, item.claim)
        : errorText(messages, new PostError(claim.code));
  }
  return (
    <p
      role="status"
      className={
        claim.state === 'refused'
          ? 'mt-2 text-sm font-medium text-destructive'
          : 'mt-2 text-sm text-muted-foreground'
      }
    >
      {text}
    </p>
  );
}

export const claimedBy = (
  queue: { claimedBy: string; aColleague: string },
  claim: NonNullable<ModerationCase['claim']>,
): string =>
  formatMessage(queue.claimedBy, {
    name: claim.moderatorName ?? queue.aColleague,
    time: formatTime(claim.until),
  });

/** What was decided, and what the person says about it. */
export function AppealText({ appeal }: { appeal: NonNullable<ModerationCase['appeal']> }) {
  const { appealsList, actions, reasons } = useMessages();
  const { decision } = appeal;
  return (
    <Card className="max-w-2xl space-y-3 text-sm">
      <p>
        <span className="text-muted-foreground">{appealsList.decision}: </span>
        {decision
          ? [actions, reasons]
              .flatMap((texts: Record<string, string>, index) => {
                const code = index === 0 ? decision.action : decision.reasonCode;
                return code ? [texts[code] ?? code] : [];
              })
              .join(' · ')
          : appealsList.automatic}
      </p>
      <div>
        <p className="text-muted-foreground">{appealsList.message}:</p>
        <p className="mt-1 text-base whitespace-pre-line">
          <bdi>{appeal.message}</bdi>
        </p>
      </div>
    </Card>
  );
}

export function AppealDialog({
  decision,
  onClose,
  onDecide,
}: {
  decision: 'accept' | 'reject' | null;
  onClose: () => void;
  onDecide: (body: { decision: 'accept' | 'reject'; note: string }) => void;
}) {
  const { appealsList } = useMessages();
  const isAccept = decision === 'accept';
  return (
    <NoteDialog
      isOpen={decision !== null}
      title={isAccept ? appealsList.acceptTitle : appealsList.rejectTitle}
      text={isAccept ? appealsList.acceptText : appealsList.rejectText}
      action={isAccept ? appealsList.accept : appealsList.reject}
      isDestructive={!isAccept}
      onClose={onClose}
      onConfirm={(note) => {
        if (decision) onDecide({ decision, note });
      }}
    />
  );
}
