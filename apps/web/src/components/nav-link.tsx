'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import type { ReactNode } from 'react';

/** One entry of the bar at the bottom. Knows whether its page is open. */
export function NavLink({
  href,
  isExact = false,
  children,
}: {
  href: string;
  isExact?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isOpen = pathname === href || (!isExact && pathname.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={isOpen ? 'page' : undefined}
      className="flex h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-ink-muted aria-[current=page]:text-primary [&_svg]:size-6"
    >
      {children}
    </Link>
  );
}
