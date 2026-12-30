import { getLocale, getTranslations } from 'next-intl/server';

import { LEGAL_VERSIONS } from '@celis/contracts';

import { FormMessages } from '@/components/form-messages';
import { LoginForm } from '@/components/login/login-form';
import { Card, Narrow } from '@/components/ui';
import { safeNextPath } from '@/lib/paths';

import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('login');
  return { title: t('title'), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: PageProps<'/[locale]/login'>) {
  const locale = await getLocale();
  const { next, reason } = await searchParams;
  const t = await getTranslations('login');
  return (
    <Narrow>
      {reason === 'expired' && (
        <p role="status" className="rounded-md bg-primary-soft p-3 text-primary-soft-text">
          {t('expired')}
        </p>
      )}
      <Card>
        <FormMessages sections={['login', 'consent']}>
          <LoginForm next={safeNextPath(next, `/${locale}/account`)} versions={LEGAL_VERSIONS} />
        </FormMessages>
      </Card>
    </Narrow>
  );
}
