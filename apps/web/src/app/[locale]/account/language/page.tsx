import { getLocale, getTranslations } from 'next-intl/server';

import { LANGUAGE_NAMES } from '@celis/i18n/app';

import { LanguageForm } from '@/components/account/language-form';
import { BackLink } from '@/components/back-link';
import { FormMessages } from '@/components/form-messages';
import { Narrow } from '@/components/ui';
import { getMe } from '@/server/user';

export default async function LanguagePage() {
  const locale = await getLocale();
  const me = await getMe();
  const t = await getTranslations();
  return (
    <Narrow>
      <BackLink href={`/${locale}/account`} label={t('account.title')} />
      <div>
        <h1 className="text-2xl font-bold">{t('language.title')}</h1>
        <p className="mt-1 text-ink-muted">{t('language.text')}</p>
      </div>
      <FormMessages sections={[]}>
        <LanguageForm
          label={t('language.title')}
          names={LANGUAGE_NAMES}
          chosen={me.locale === locale ? locale : null}
        />
      </FormMessages>
    </Narrow>
  );
}
