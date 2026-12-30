import { EnvBadge } from '@/components/env-badge';
import { LanguageToggle } from '@/components/language-toggle';
import { Card } from '@/components/ui/card';
import { getConfig } from '@/server/config';
import { getMessages } from '@/server/messages';

import type { ReactNode } from 'react';

export default async function SignInLayout({ children }: { children: ReactNode }) {
  const { appName } = await getMessages();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-4">
      <div className="flex items-center gap-3">
        <span className="text-lg font-semibold">{appName}</span>
        <EnvBadge env={getConfig().appEnv} />
        <div className="ms-auto">
          <LanguageToggle />
        </div>
      </div>
      <Card className="space-y-5 p-6">{children}</Card>
    </main>
  );
}
