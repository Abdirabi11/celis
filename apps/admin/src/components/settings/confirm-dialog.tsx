'use client';

import { useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';

import type { ReactNode } from 'react';

export function ConfirmDialog({
  title,
  text,
  action,
  isDestructive = true,
  isPending,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  text: string;
  action: string;
  isDestructive?: boolean;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  const { forms } = useMessages();
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={forms.cancel}>
        <DialogTitle className="pe-8 text-lg font-semibold">{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
        {children}
        <DialogFooter className="mt-6">
          <DialogClose asChild>
            <Button variant="outline">{forms.cancel}</Button>
          </DialogClose>
          <Button
            variant={isDestructive ? 'destructive' : 'default'}
            disabled={isPending}
            onClick={onConfirm}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
