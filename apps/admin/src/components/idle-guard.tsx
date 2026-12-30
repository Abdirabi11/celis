'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';

import { useMessages } from '@/components/messages';
import { IDLE_LIMIT_MS } from '@/lib/idle';
import { loadPage } from '@/lib/navigate';
import { postJson } from '@/lib/post';

const WARN_BEFORE_MS = 60 * 1000;
/** Tells the server about activity that loads nothing, such as reading a long case. */
const KEEP_ALIVE_MS = 5 * 60 * 1000;
const CHECK_MS = 5 * 1000;
/** Shared by all tabs: work in one keeps the others open. Holds a time, nothing else. */
const STORAGE_KEY = 'celis-admin-active-at';
const TOAST_ID = 'idle';

/**
 * Takes the page off the screen after 30 minutes without activity. The server ends the
 * session by itself (src/proxy.ts); this is for the data that is still visible.
 */
export function IdleGuard() {
  const { idle } = useMessages();
  useEffect(() => {
    let lastActive = Date.now();
    let lastKeepAlive = lastActive;
    let isOver = false;
    localStorage.setItem(STORAGE_KEY, String(lastActive));

    const check = () => {
      if (isOver) return;
      lastActive = Math.max(lastActive, Number(localStorage.getItem(STORAGE_KEY) ?? 0));
      const quietFor = Date.now() - lastActive;
      if (quietFor >= IDLE_LIMIT_MS) {
        isOver = true;
        const leave = () => {
          loadPage('/login?reason=idle');
        };
        postJson('/api/auth/logout').then(leave, leave);
      } else if (quietFor >= IDLE_LIMIT_MS - WARN_BEFORE_MS) {
        toast.warning(idle.warning, {
          id: TOAST_ID,
          duration: Infinity,
          action: { label: idle.stay, onClick: noteActivity },
        });
      } else {
        toast.dismiss(TOAST_ID);
        if (lastActive - lastKeepAlive >= KEEP_ALIVE_MS) {
          lastKeepAlive = lastActive;
          postJson('/api/auth/keep-alive').catch(() => undefined);
        }
      }
    };
    const noteActivity = () => {
      const now = Date.now();
      // Moving the mouse is hundreds of events. After sleep: first see whether time is up.
      if (now - lastActive < 1000) return;
      if (now - lastActive >= IDLE_LIMIT_MS) {
        check();
        return;
      }
      lastActive = now;
      localStorage.setItem(STORAGE_KEY, String(now));
      check();
    };

    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const;
    for (const event of events) {
      window.addEventListener(event, noteActivity, { passive: true, capture: true });
    }
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, CHECK_MS);
    return () => {
      for (const event of events) {
        window.removeEventListener(event, noteActivity, { capture: true });
      }
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [idle]);
  return null;
}
