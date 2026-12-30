'use client';

import { useEffect, useRef } from 'react';

/** By `KeyboardEvent.key`; letters in lower case. */
export type Shortcuts = Partial<Record<string, () => void>>;

const TYPING = 'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]';

/**
 * Single keys for the whole page. They do nothing while somebody types or a dialog or menu is
 * open, with Ctrl/Alt/Cmd, and when a key is held down: one press, one decision.
 */
export function useShortcuts(shortcuts: Shortcuts): void {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(TYPING) || document.querySelector('[role="dialog"]')) return;
      // These already do something with Enter.
      if (event.key === 'Enter' && target?.closest('a, button')) return;
      const run = latest.current[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
