import { getLocale, getTranslations } from 'next-intl/server';

import { ProfileForm } from '@/components/account/profile-form';
import { BackLink } from '@/components/back-link';
import { FormMessages } from '@/components/form-messages';
import { Card, Narrow } from '@/components/ui';
import { callApi, getMe } from '@/server/user';

export default async function ProfilePage() {
  const locale = await getLocale();
  const [me, { regions }] = await Promise.all([
    getMe(),
    callApi('GET /v1/locations', { query: { locale } }),
  ]);
  const t = await getTranslations();
  return (
    <Narrow>
      <BackLink href={`/${locale}/account`} label={t('account.title')} />
      <h1 className="text-2xl font-bold">{t('profile.title')}</h1>
      <Card>
        <FormMessages sections={['profile']}>
          <ProfileForm
            displayName={me.displayName}
            cityId={me.defaultCity?.id ?? null}
            cities={regions.flatMap(({ cities }) => cities.map(({ id, name }) => ({ id, name })))}
          />
        </FormMessages>
      </Card>
      <Card>
        <h2 className="font-semibold">{t('profile.contacts')}</h2>
        <ul className="mt-2 space-y-1">
          {me.identities.map(({ id, maskedValue }) => (
            <li key={id}>
              <bdi dir="ltr">{maskedValue}</bdi>
            </li>
          ))}
        </ul>
      </Card>
    </Narrow>
  );
}
