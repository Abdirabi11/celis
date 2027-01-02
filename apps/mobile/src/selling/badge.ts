import { useSyncExternalStore } from 'react';

import { useHostVersion, useSellingHost } from './runner';

import type { OpenDraft } from './host';

const NOTHING = () => () => undefined;

function badgeOf({ controller, guard }: OpenDraft): string | undefined {
  if (guard.getState().status === 'asking') return '?';
  const { publishing, problems, isFixing } = controller.getState();
  switch (publishing.status) {
    case 'done':
      return '✓';
    case 'failed':
      return '!';
    case 'waiting':
    case 'sending':
      return '…';
    case 'idle':
      // It was to be published, but something has to be changed first.
      return isFixing && problems.length > 0 ? '!' : undefined;
  }
}

/** On the tab "Sell", for people who look around meanwhile: being sent, has a question, or is done. */
export function useSellBadge(): string | undefined {
  const host = useSellingHost();
  useHostVersion(host);
  const draft = host?.newDraft();
  const read = () => draft && badgeOf(draft);
  useSyncExternalStore(draft?.guard.subscribe ?? NOTHING, read);
  return useSyncExternalStore(draft?.controller.subscribe ?? NOTHING, read);
}
