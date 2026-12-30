'use client';

import { useState } from 'react';

import { STRIKE_RULES } from '@celis/contracts';
import type { ListingDecisionBody, ModerationReasonCode } from '@celis/contracts';
import type { Locale } from '@celis/i18n';
import { formatMessage } from '@celis/i18n/admin';
import type { RenderableNotification } from '@celis/i18n/notifications';

import { useMessages } from '@/components/messages';
import {
  NoteField,
  noteOf,
  reasonForKey,
  ReasonPicker,
  submitOnCtrlEnter,
} from '@/components/moderation/reason-fields';
import { SellerMessage } from '@/components/moderation/seller-message';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';

export interface DecisionTarget {
  listingId: string;
  title: string;
  /** Before this decision. */
  strikes: number;
  /** Language of the seller's account. */
  locale: Locale;
}

/** The same choice as the API's: the third strike sends only the message about the ban. */
function messageFor(
  decision: 'reject' | 'remove',
  reasonCode: ModerationReasonCode,
  { listingId, title, strikes }: DecisionTarget,
): RenderableNotification {
  if (decision === 'reject') return { type: 'listing_rejected', listingId, title, reasonCode };
  if (strikes + 1 >= STRIKE_RULES.banAt) return { type: 'account_banned', reasonCode };
  return { type: 'account_strike', listingId, title, reasonCode, strikes: strikes + 1 };
}

/** Rejecting or removing a listing: needs a reason, and shows what the seller will read. */
export function DecisionDialog({
  decision,
  target,
  onClose,
  onDecide,
}: {
  /** null: closed. */
  decision: 'reject' | 'remove' | null;
  target: DecisionTarget;
  onClose: () => void;
  onDecide: (body: ListingDecisionBody) => void;
}) {
  return (
    <Dialog
      open={decision !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {decision && <DecisionForm decision={decision} target={target} onDecide={onDecide} />}
    </Dialog>
  );
}

function DecisionForm({
  decision,
  target,
  onDecide,
}: {
  decision: 'reject' | 'remove';
  target: DecisionTarget;
  onDecide: (body: ListingDecisionBody) => void;
}) {
  const { decision: texts, review } = useMessages();
  const [reasonCode, setReasonCode] = useState<ModerationReasonCode | null>(null);
  const [errors, setErrors] = useState<{ reason: string | null; note: string | null }>({
    reason: null,
    note: null,
  });
  const strike = target.strikes + 1;
  const consequence =
    strike >= STRIKE_RULES.banAt
      ? texts.removeBan
      : strike >= STRIKE_RULES.freezeAt
        ? texts.removeFreeze
        : formatMessage(texts.removeWarn, { count: strike });
  const choose = (reason: ModerationReasonCode) => {
    setReasonCode(reason);
    setErrors({ reason: null, note: null });
  };

  return (
    <DialogContent
      closeLabel={texts.cancel}
      onKeyDown={(event) => {
        const reason = reasonForKey(event);
        if (reason) choose(reason);
      }}
    >
      <DialogTitle className="pe-8 text-lg font-semibold">
        {decision === 'reject' ? texts.rejectTitle : texts.removeTitle}
      </DialogTitle>
      <DialogDescription>
        <bdi>“{target.title}”</bdi>
        <br />
        {decision === 'reject' ? texts.rejectText : consequence}
      </DialogDescription>
      <form
        noValidate
        className="mt-4 space-y-4"
        onKeyDown={submitOnCtrlEnter}
        onSubmit={(event) => {
          event.preventDefault();
          const note = noteOf(event.currentTarget);
          if (!reasonCode) {
            setErrors({ reason: texts.reasonMissing, note: null });
          } else if (reasonCode === 'other' && note === undefined) {
            setErrors({ reason: null, note: texts.noteMissing });
            event.currentTarget.querySelector('textarea')?.focus();
          } else {
            onDecide({ decision, reasonCode, ...(note === undefined ? {} : { note }) });
          }
        }}
      >
        <ReasonPicker value={reasonCode} onChange={choose} error={errors.reason} />
        <NoteField isRequired={reasonCode === 'other'} error={errors.note} />
        <SellerMessage
          content={reasonCode && messageFor(decision, reasonCode, target)}
          locale={target.locale}
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{texts.cancel}</Button>
          </DialogClose>
          <Button type="submit" variant="destructive">
            {decision === 'reject' ? review.reject : review.remove}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
