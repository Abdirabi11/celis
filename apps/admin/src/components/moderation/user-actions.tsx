'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { toast } from 'sonner';

import type {
  AdminUser,
  ModerationReasonCode,
  StaffRole,
  UserRestriction,
  UserStatus,
} from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';
import type { RenderableNotification } from '@celis/i18n/notifications';

import { errorText, useMessages } from '@/components/messages';
import { AccountStatusBadge } from '@/components/moderation/bits';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDateTime } from '@/lib/format';
import { postJson } from '@/lib/post';
import { userActions } from '@/lib/user-actions';
import type { UserAction } from '@/lib/user-actions';

const AFTER: Record<UserAction, UserStatus> = {
  limit: 'limited',
  suspend: 'suspended',
  ban: 'banned',
  unban: 'active',
};
const DAY_MS = 86_400_000;

type Target = Pick<
  AdminUser,
  'id' | 'displayName' | 'role' | 'status' | 'statusUntil' | 'locale' | 'reportsFiledCount'
>;

/** The account's status, and what this staff member may change about it. */
export function UserActions({ user, me }: { user: Target; me: { id: string; role: StaffRole } }) {
  const messages = useMessages();
  const { user: texts, review, done } = messages;
  const router = useRouter();
  const [dialog, setDialog] = useState<UserAction | null>(null);
  /** The change on its way, for this version of the page. */
  const [sent, setSent] = useState<{ user: Target; status: UserStatus } | null>(null);
  const pending = sent?.user === user ? sent.status : null;
  const name = user.displayName ?? review.noName;
  const { actions, hint } = userActions(me, user);

  const act = (action: UserAction, body: object) => {
    setDialog(null);
    setSent({ user, status: AFTER[action] });
    postJson(`/api/users/${user.id}/${action}`, body).then(
      (answer) => {
        const { status } = answer as UserRestriction;
        const text: Record<string, string> = {
          limited: done.limited,
          suspended: done.suspended,
          banned: done.banned,
          active: done.unbanned,
        };
        toast.success(formatMessage(text[status] ?? done.audit, { name }), {
          description: done.audit,
        });
        router.refresh();
      },
      (error: unknown) => {
        setSent(null);
        toast.error(errorText(messages, error));
      },
    );
  };

  return (
    <div className="space-y-3">
      <p data-testid="user-status" className="flex items-center gap-2 text-sm">
        <AccountStatusBadge status={pending ?? user.status} />
        {!pending &&
          user.statusUntil &&
          formatMessage(texts.until, { date: formatDateTime(user.statusUntil) })}
      </p>
      {actions.length > 0 && (
        <div role="group" aria-label={texts.actions} className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action}
              variant={action === 'ban' ? 'destructive' : 'outline'}
              disabled={pending !== null}
              onClick={() => {
                setDialog(action);
              }}
            >
              {texts[action]}
            </Button>
          ))}
        </div>
      )}
      {hint && <p className="text-sm text-muted-foreground">{texts[hint]}</p>}
      <Dialog
        open={dialog !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDialog(null);
        }}
      >
        {dialog && <ActionForm action={dialog} user={user} name={name} onConfirm={act} />}
      </Dialog>
    </div>
  );
}

interface Errors {
  reason?: string;
  days?: string;
  note?: string;
  confirm?: string;
}

function ActionForm({
  action,
  user,
  name,
  onConfirm,
}: {
  action: UserAction;
  user: Target;
  name: string;
  onConfirm: (action: UserAction, body: object) => void;
}) {
  const { user: texts, decision } = useMessages();
  const daysId = useId();
  const [openedAt] = useState(() => Date.now());
  const [reasonCode, setReasonCode] = useState<ModerationReasonCode | null>(null);
  const [days, setDays] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const needsReason = action !== 'unban';
  const hasDays = action === 'limit' || action === 'suspend';
  const count = /^\d{1,3}$/.test(days.trim()) ? Number(days) : NaN;
  const areDaysValid =
    !hasDays || (days.trim() === '' ? action === 'limit' : count >= 1 && count <= 365);
  const until = count >= 1 ? new Date(openedAt + count * DAY_MS).toISOString() : null;

  const message: RenderableNotification | null =
    action === 'unban'
      ? { type: 'account_restored' }
      : reasonCode === null
        ? null
        : action === 'ban'
          ? { type: 'account_banned', reasonCode }
          : {
              type: 'account_restricted',
              kind: action === 'limit' ? 'limited' : 'suspended',
              reasonCode,
              until,
            };

  return (
    <DialogContent
      closeLabel={decision.cancel}
      onKeyDown={(event) => {
        const reason = needsReason ? reasonForKey(event) : undefined;
        if (reason) setReasonCode(reason);
      }}
    >
      <DialogTitle className="pe-8 text-lg font-semibold">
        {formatMessage(texts[`${action}Title`], { name })}
      </DialogTitle>
      <DialogDescription>{texts[`${action}Text`]}</DialogDescription>
      <form
        noValidate
        className="mt-4 space-y-4"
        onKeyDown={submitOnCtrlEnter}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const note = noteOf(form);
          const isConfirmed = action !== 'ban' || new FormData(form).get('confirm') === 'on';
          const found: Errors = {
            ...(needsReason && !reasonCode ? { reason: decision.reasonMissing } : {}),
            ...(areDaysValid ? {} : { days: decision.daysMissing }),
            ...(note === undefined ? { note: decision.noteMissing } : {}),
            ...(isConfirmed ? {} : { confirm: texts.confirmMissing }),
          };
          setErrors(found);
          if (Object.keys(found).length > 0) return;
          onConfirm(action, {
            note,
            ...(needsReason ? { reasonCode } : {}),
            ...(hasDays && days.trim() !== '' ? { days: count } : {}),
          });
        }}
      >
        {needsReason && (
          <ReasonPicker value={reasonCode} onChange={setReasonCode} error={errors.reason ?? null} />
        )}
        {hasDays && (
          <div className="space-y-2">
            <Label htmlFor={daysId}>
              {texts.days}
              {action === 'limit' && (
                <span className="font-normal text-muted-foreground"> ({decision.optional})</span>
              )}
            </Label>
            <Input
              id={daysId}
              inputMode="numeric"
              value={days}
              aria-invalid={errors.days !== undefined}
              onChange={(event) => {
                setDays(event.target.value);
              }}
              className="max-w-28"
            />
            {errors.days && (
              <p role="alert" className="text-sm text-destructive">
                {errors.days}
              </p>
            )}
          </div>
        )}
        <NoteField isRequired error={errors.note ?? null} autoFocus={!needsReason} />
        <SellerMessage content={message} locale={user.locale} />
        {action === 'ban' && (
          <div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" className="size-4" />
              {texts.confirm}
            </label>
            {errors.confirm && (
              <p role="alert" className="mt-1 text-sm text-destructive">
                {errors.confirm}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{decision.cancel}</Button>
          </DialogClose>
          <Button type="submit" variant={action === 'unban' ? 'default' : 'destructive'}>
            {texts[action]}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
