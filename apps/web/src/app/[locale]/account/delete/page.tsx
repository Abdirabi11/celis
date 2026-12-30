import { getLocale, getTranslations } from 'next-intl/server';

import { DeleteForm } from '@/components/account/delete-form';
import { BackLink } from '@/components/back-link';
import { FormMessages } from '@/components/form-messages';
import { buttonClass, Card, FormError, Narrow } from '@/components/ui';
import { getMe } from '@/server/user';

export default async function DeletePage({ searchParams }: PageProps<'/[locale]/account/delete'>) {
  const locale = await getLocale();
  // Sends people who are signed out to the sign-in page.
  await getMe();
  const t = await getTranslations();
  const hasFailed = (await searchParams).export === 'failed';
  return (
    <Narrow>
      <BackLink href={`/${locale}/account`} label={t('account.title')} />
      <h1 className="text-2xl font-bold">{t('deletion.title')}</h1>
      <Card className="space-y-3">
        <h2 className="font-semibold">{t('deletion.exportTitle')}</h2>
        <p className="text-ink-muted">{t('deletion.exportText')}</p>
        <a href={`/api/account/export?locale=${locale}`} className={buttonClass('outline')}>
          {t('deletion.export')}
        </a>
        <FormError text={hasFailed ? t('deletion.exportFailed') : null} />
      </Card>
      <Card>
        <FormMessages sections={['deletion']}>
          <DeleteForm />
        </FormMessages>
      </Card>
    </Narrow>
  );
}
