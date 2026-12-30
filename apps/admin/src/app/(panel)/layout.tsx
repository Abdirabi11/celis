import { AccountMenu } from '@/components/account-menu';
import { EnvBadge } from '@/components/env-badge';
import { IdleGuard } from '@/components/idle-guard';
import { LanguageToggle } from '@/components/language-toggle';
import { MobileMenu, Sidebar } from '@/components/section-nav';
import { getConfig } from '@/server/config';
import { getMessages } from '@/server/messages';
import { requireStaff } from '@/server/staff';

import type { ReactNode } from 'react';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { user } = await requireStaff();
  const { appName, common } = await getMessages();
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3"
      >
        {common.skipToContent}
      </a>
      <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b bg-card px-3 lg:px-6">
        <MobileMenu role={user.role} />
        <span className="font-semibold max-sm:sr-only">{appName}</span>
        <EnvBadge env={getConfig().appEnv} />
        <div className="ms-auto flex items-center gap-2">
          <LanguageToggle />
          <AccountMenu name={user.displayName} role={user.role} />
        </div>
      </header>
      <div className="flex flex-1">
        <div className="w-60 shrink-0 border-e bg-card max-lg:hidden">
          <div className="sticky top-14">
            <Sidebar role={user.role} />
          </div>
        </div>
        <main id="content" tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none lg:p-8">
          {children}
        </main>
      </div>
      <IdleGuard />
    </div>
  );
}
