import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { QrCode } from '@/components/qr-code';
import { TwoFactorForm } from '@/components/two-factor-form';
import { safeNextPath } from '@/lib/next-path';
import { getMessages } from '@/server/messages';
import { readSession } from '@/server/session';

export default async function TwoFactorPage({ searchParams }: PageProps<'/login/two-factor'>) {
  const session = await readSession(await cookies());
  if (!session) redirect('/login');
  const { twoFactor } = await getMessages();
  const { setupUrl } = session;
  const secret = setupUrl && new URL(setupUrl).searchParams.get('secret');
  return (
    <>
      <h1 className="text-xl font-semibold">{setupUrl ? twoFactor.setupTitle : twoFactor.title}</h1>
      <p className="text-sm text-muted-foreground">
        {setupUrl ? twoFactor.setupText : twoFactor.text}
      </p>
      {setupUrl && (
        <>
          <QrCode value={setupUrl} label={twoFactor.qrLabel} />
          <p className="text-center text-sm">
            {twoFactor.secretLabel}
            <code className="mt-1 block font-mono break-all" data-testid="totp-secret">
              {secret}
            </code>
          </p>
        </>
      )}
      <TwoFactorForm next={safeNextPath((await searchParams).next)} />
    </>
  );
}
