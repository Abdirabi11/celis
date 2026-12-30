'use client';

import { useMessages } from '@/components/messages';
import { Kbd } from '@/components/moderation/bits';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const KEYS = [
  ['J', 'next'],
  ['K', 'previous'],
  ['Enter', 'open'],
  ['A', 'approve'],
  ['R', 'reject'],
  ['X', 'remove'],
  ['Z', 'zoom'],
  ['Ctrl + Enter', 'send'],
  ['Esc', 'back'],
  ['?', 'help'],
] as const;

export function ShortcutHelp({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { shortcuts, common } = useMessages();
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent closeLabel={common.close} aria-describedby={undefined} className="max-w-md">
        <DialogTitle className="text-lg font-semibold">{shortcuts.title}</DialogTitle>
        <dl className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
          {KEYS.map(([key, text]) => (
            <div key={key} className="contents">
              <dt>
                <Kbd>{key}</Kbd>
              </dt>
              <dd>{shortcuts[text]}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
