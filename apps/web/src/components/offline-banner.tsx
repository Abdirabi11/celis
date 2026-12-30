'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** Lies over the page, so that nothing moves when the connection comes and goes. */
export function OfflineBanner({ text }: { text: string }) {
  const isOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  return (
    <div role="status" className="fixed inset-x-0 bottom-16 z-20 md:bottom-0">
      {!isOnline && (
        <p className="bg-warning-soft px-4 py-2 text-center text-sm font-medium text-warning-soft-text">
          {text}
        </p>
      )}
    </div>
  );
}
