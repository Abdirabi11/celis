'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';

import { Button } from '@/components/ui';
import { parseFilters, searchHref } from '@/lib/search-url';

import type { ReactNode } from 'react';

/**
 * A plain form for the search page: it works without scripts, and with them the address gets short.
 * On small screens a sheet that a button with `popoverTarget` opens, on others a column.
 */
export function FilterForm({
  id,
  locale,
  current,
  apply,
  children,
}: {
  id: string;
  locale: string;
  /** The search that is shown, to notice when it changes elsewhere. */
  current: string;
  apply: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [isPending, startTransition] = useTransition();

  // After a filter was removed next to the results: show what counts now.
  useEffect(() => {
    form.current?.reset();
    for (const select of form.current?.querySelectorAll('select') ?? []) {
      select.value = select.dataset.value ?? '';
    }
  }, [current]);

  const show = (element: HTMLFormElement, isOtherCity = false) => {
    const filters = parseFilters(new FormData(element));
    startTransition(() => {
      router.push(searchHref(locale, isOtherCity ? { ...filters, district: null } : filters));
    });
  };

  return (
    <form
      ref={form}
      id={id}
      popover="auto"
      action={`/${locale}/search`}
      aria-busy={isPending}
      onSubmit={(event) => {
        event.preventDefault();
        show(event.currentTarget);
        event.currentTarget.hidePopover();
      }}
      onChange={(event) => {
        // The list of districts depends on it. The sheet stays open.
        if (event.target instanceof HTMLSelectElement && event.target.name === 'city') {
          show(event.currentTarget, true);
        }
      }}
      className="inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-lg bg-surface p-4 pb-0 text-ink backdrop:bg-ink/50 aria-busy:opacity-60 md:static md:block md:max-h-none md:rounded-lg md:border"
    >
      {children}
      <div className="sticky bottom-0 -mx-4 border-t bg-surface p-4">
        <Button type="submit" className="w-full">
          {apply}
        </Button>
      </div>
    </form>
  );
}
