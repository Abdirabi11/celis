import { useTranslations } from 'use-intl';

import { LANGUAGE_NAMES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';

import { Options } from '../components/options';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { tellLanguage } from '../lib/account';

export default function Language() {
  const t = useTranslations('language');
  const { locale, setLocale } = useLocaleSwitch();
  return (
    <Screen>
      <Text color="inkMuted">{t('text')}</Text>
      <Options
        options={LOCALES.map((value) => ({ value, title: LANGUAGE_NAMES[value] }))}
        selected={locale}
        onSelect={(next) => {
          setLocale(next);
          void tellLanguage(next);
        }}
      />
    </Screen>
  );
}
