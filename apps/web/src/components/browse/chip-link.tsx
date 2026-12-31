import Link from 'next/link';

import { LinkPending } from './link-pending';

import type { ReactNode } from 'react';

export function ChipLink({
  href,
  label,
  children,
}: {
  href: string;
  /** When the text alone does not say what it does. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={label}
      className="relative inline-flex min-h-tap items-center gap-2 rounded-full border bg-surface px-4 text-sm font-medium whitespace-nowrap hover:bg-primary-soft"
    >
      {children}
      <LinkPending />
    </Link>
  );
}
