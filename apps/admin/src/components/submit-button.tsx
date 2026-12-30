'use client';

import { useSyncExternalStore } from 'react';

import { Button } from '@/components/ui/button';

import type { ReactNode } from 'react';

const never = () => () => undefined;

/**
 * Off until the page's script runs. Before that, the browser would send the form by itself and
 * put the phone number or code in the address, and so in logs and the history.
 */
export function SubmitButton({ isPending, children }: { isPending: boolean; children: ReactNode }) {
  const isInteractive = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <Button type="submit" className="w-full" disabled={isPending || !isInteractive}>
      {children}
    </Button>
  );
}
