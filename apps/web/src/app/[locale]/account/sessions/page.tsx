import { getLocale, getTranslations } from 'next-intl/server';

import { SignOutDeviceButton } from '@/components/account/sign-out-device-button';
import { BackLink } from '@/components/back-link';
import { FormMessages } from '@/components/form-messages';
import { Card, Narrow } from '@/components/ui';
import { callApi } from '@/server/user';

export default async function SessionsPage() {
  const locale = await getLocale();
  const { sessions } = await callApi('GET /v1/me/sessions');
  const t = await getTranslations();
  return (
    <Narrow>
      <BackLink href={`/${locale}/account`} label={t('account.title')} />
      <div>
        <h1 className="text-2xl font-bold">{t('sessions.title')}</h1>
        <p className="mt-1 text-ink-muted">{t('sessions.text')}</p>
      </div>
      <FormMessages sections={['sessions']}>
        <ul className="space-y-3" aria-label={t('sessions.title')}>
          {sessions.map(({ id, platform, signedInAt, lastActiveAt, isCurrent }) => (
            <li key={id}>
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {t(`sessions.${platform}`)}
                    {isCurrent && (
                      <span className="ms-2 rounded-sm bg-success-soft px-2 py-0.5 text-sm text-success">
                        {t('sessions.current')}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {t('sessions.active', { date: new Date(lastActiveAt) })}
                    {' · '}
                    {t('sessions.since', { date: new Date(signedInAt) })}
                  </p>
                </div>
                {!isCurrent && (
                  <SignOutDeviceButton
                    id={id}
                    label={t('sessions.signOutLabel', {
                      device: t(`sessions.${platform}`),
                      date: new Date(signedInAt),
                    })}
                  />
                )}
              </Card>
            </li>
          ))}
        </ul>
      </FormMessages>
    </Narrow>
  );
}
