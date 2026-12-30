'use client';

import { useId } from 'react';

import { MODERATION_REASON_CODES } from '@celis/contracts';
import type { ModerationReasonCode } from '@celis/contracts';

import { useMessages } from '@/components/messages';
import { Kbd } from '@/components/moderation/bits';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import type { KeyboardEvent } from 'react';

const isField = (target: EventTarget) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement && !['radio', 'checkbox'].includes(target.type));

/** 1–9 and 0 choose a reason, anywhere in the dialog but in a text field. */
export function reasonForKey(event: KeyboardEvent): ModerationReasonCode | undefined {
  if (isField(event.target) || !/^\d$/.test(event.key)) return undefined;
  return MODERATION_REASON_CODES[(Number(event.key) + 9) % 10];
}

/** Ctrl+Enter (or Cmd) sends the form from the note, where Enter starts a new line. */
export function submitOnCtrlEnter(event: KeyboardEvent<HTMLFormElement>): void {
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  event.currentTarget.requestSubmit();
}

export function ReasonPicker({
  value,
  onChange,
  error,
}: {
  value: ModerationReasonCode | null;
  onChange: (reason: ModerationReasonCode) => void;
  error: string | null;
}) {
  const { decision, reasons } = useMessages();
  const id = useId();
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 text-sm font-medium">{decision.reason}</legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {MODERATION_REASON_CODES.map((code, index) => (
          <label
            key={code}
            className="flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-2 has-focus-visible:ring-ring"
          >
            <input
              type="radio"
              name="reasonCode"
              value={code}
              checked={value === code}
              // The dialog opens with the keyboard on the reasons.
              autoFocus={index === 0}
              onChange={() => {
                onChange(code);
              }}
              className="outline-none"
            />
            <span className="me-auto">{reasons[code]}</span>
            <Kbd>{String((index + 1) % 10)}</Kbd>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function NoteField({
  isRequired,
  error,
  autoFocus,
}: {
  isRequired: boolean;
  error: string | null;
  autoFocus?: boolean;
}) {
  const { decision } = useMessages();
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {decision.note}
        {!isRequired && (
          <span className="font-normal text-muted-foreground"> ({decision.optional})</span>
        )}
      </Label>
      <Textarea
        id={id}
        name="note"
        maxLength={1000}
        rows={2}
        autoFocus={autoFocus}
        aria-required={isRequired}
        aria-invalid={error !== null}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="text-sm">
        {error ? (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        ) : (
          <span className="text-muted-foreground">{decision.noteHint}</span>
        )}
      </p>
    </div>
  );
}

/** The trimmed note of a form; empty counts as none. */
export function noteOf(form: HTMLFormElement): string | undefined {
  const value = new FormData(form).get('note');
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
