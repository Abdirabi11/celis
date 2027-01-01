'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui';
import { askLater, countVisit, INSTALL_OFFERED } from '@/lib/pwa/install';

export interface InstallTexts {
  title: string;
  text: string;
  install: string;
  later: string;
}

/**
 * Starts the service worker, and from the second visit on offers to put Celis on the home screen.
 * Only where the browser can do that: not on iPhones, and not when it is there already.
 */
export function InstallPrompt({ texts }: { texts: InstallTexts }) {
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    // Development builds change all the time, with the same addresses.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Private windows may refuse. The website works without it.
      });
    };
    // After everything that people are waiting for.
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
    return () => {
      window.removeEventListener('load', register);
    };
  }, []);

  useEffect(() => {
    let isWanted = false;
    try {
      isWanted = countVisit(localStorage);
    } catch {
      // Storage is switched off: visits cannot be counted, so never ask.
    }
    if (!isWanted) return;
    const offer = () => {
      if (window.celisInstall) setIsShown(true);
    };
    offer();
    window.addEventListener(INSTALL_OFFERED, offer);
    return () => {
      window.removeEventListener(INSTALL_OFFERED, offer);
    };
  }, []);

  if (!isShown) return null;
  const close = () => {
    try {
      askLater(localStorage);
    } catch {
      // See above.
    }
    setIsShown(false);
  };
  return (
    <section
      aria-label={texts.title}
      className="fixed inset-x-3 bottom-20 z-20 mx-auto max-w-md rounded-lg border bg-surface p-4 shadow-lg md:bottom-4"
    >
      <p className="font-semibold">{texts.title}</p>
      <p className="text-sm text-ink-muted">{texts.text}</p>
      <div className="mt-3 flex gap-2">
        <Button
          onClick={() => {
            const offer = window.celisInstall;
            // It works once. The browser asks for itself, and a "no" there counts like "later".
            window.celisInstall = undefined;
            void offer?.prompt();
            close();
          }}
        >
          {texts.install}
        </Button>
        <Button variant="link" onClick={close}>
          {texts.later}
        </Button>
      </div>
    </section>
  );
}
