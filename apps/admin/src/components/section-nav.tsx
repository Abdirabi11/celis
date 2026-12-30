'use client';

import {
  BanIcon,
  FlagIcon,
  HistoryIcon,
  InboxIcon,
  LayoutDashboardIcon,
  MapPinIcon,
  MenuIcon,
  ScaleIcon,
  ShapesIcon,
  TagIcon,
  UsersIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment } from 'react';

import type { StaffRole } from '@celis/contracts';

import { useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { isInSection, sectionsFor } from '@/lib/access';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  '/': LayoutDashboardIcon,
  '/queue': InboxIcon,
  '/listings': TagIcon,
  '/users': UsersIcon,
  '/reports': FlagIcon,
  '/appeals': ScaleIcon,
  '/catalog': ShapesIcon,
  '/locations': MapPinIcon,
  '/banned-terms': BanIcon,
  '/audit-log': HistoryIcon,
};

/** The menu beside the page, on wide screens. */
export function Sidebar({ role }: { role: StaffRole }) {
  const { nav } = useMessages();
  const pathname = usePathname();
  return (
    <nav aria-label={nav.label} className="space-y-5 p-3">
      {sectionsFor(role).map((group) => (
        <div key={group.label}>
          <h2 className="px-3 pb-1 text-xs font-medium text-muted-foreground">
            {nav[group.label]}
          </h2>
          <ul>
            {group.sections.map(({ path, label }) => {
              const Icon = ICONS[path];
              const isCurrent = isInSection(pathname, path);
              return (
                <li key={path}>
                  <Link
                    href={path}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={cn(
                      'flex min-h-10 items-center gap-3 rounded-md px-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                      isCurrent && 'bg-accent font-semibold text-accent-foreground',
                    )}
                  >
                    {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
                    {nav[label]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** The same menu behind a button, on narrow screens. */
export function MobileMenu({ role }: { role: StaffRole }) {
  const { nav } = useMessages();
  const pathname = usePathname();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label={nav.label}>
          <MenuIcon aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {sectionsFor(role).map((group) => (
          <Fragment key={group.label}>
            <DropdownMenuLabel>{nav[group.label]}</DropdownMenuLabel>
            {group.sections.map(({ path, label }) => {
              const Icon = ICONS[path];
              const isCurrent = isInSection(pathname, path);
              return (
                <DropdownMenuItem key={path} asChild className={cn(isCurrent && 'font-semibold')}>
                  <Link href={path} aria-current={isCurrent ? 'page' : undefined}>
                    {Icon && <Icon aria-hidden />}
                    {nav[label]}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
