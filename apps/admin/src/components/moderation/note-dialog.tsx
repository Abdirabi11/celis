'use client';

import { useState } from 'react';

import { useMessages } from '@/components/messages';
import { NoteField, noteOf, submitOnCtrlEnter } from '@/components/moderation/reason-fields';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';

/** Confirms a step that needs nothing but a note: closing a case, answering an appeal. */
export function NoteDialog({
  isOpen,
  title,
  text,
  action,
  isDestructive = false,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  title: string;
  text: string;
  /** The text of the button. */
  action: string;
  isDestructive?: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}) {
  const { decision } = useMessages();
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (next) return;
        setError(null);
        onClose();
      }}
    >
      <DialogContent closeLabel={decision.cancel}>
        <DialogTitle className="pe-8 text-lg font-semibold">{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
        <form
          noValidate
          className="mt-4 space-y-4"
          onKeyDown={submitOnCtrlEnter}
          onSubmit={(event) => {
            event.preventDefault();
            const note = noteOf(event.currentTarget);
            if (note === undefined) setError(decision.noteMissing);
            else {
              setError(null);
              onConfirm(note);
            }
          }}
        >
          <NoteField isRequired error={error} autoFocus />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{decision.cancel}</Button>
            </DialogClose>
            <Button type="submit" variant={isDestructive ? 'destructive' : 'default'}>
              {action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
