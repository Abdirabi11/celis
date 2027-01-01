import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';

import { LANGUAGE_NAMES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { APP_VERSION } from '../lib/api';
import { healthQuery } from '../queries';

function Languages() {
  const { locale, setLocale } = useLocaleSwitch();
  return (
    <Card accessibilityRole="radiogroup">
      {LOCALES.map((option) => (
        <Button
          key={option}
          title={LANGUAGE_NAMES[option]}
          variant={option === locale ? 'primary' : 'secondary'}
          accessibilityRole="radio"
          aria-checked={option === locale}
          onPress={() => {
            setLocale(option);
          }}
        />
      ))}
    </Card>
  );
}

/** Tells a problem with the phone's internet from one with our server. */
function ServerStatus() {
  const t = useTranslations('mobile');
  const tCommon = useTranslations('common');
  const { isSuccess, isError, isFetching, refetch } = useQuery(healthQuery());
  const status = isSuccess ? 'serverOk' : 'serverDown';
  return (
    <Card>
      <Text weight="semibold">{t('server')}</Text>
      <Text color={isSuccess ? 'success' : isError ? 'danger' : 'inkMuted'}>
        {isSuccess || isError ? t(status) : tCommon('loading')}
      </Text>
      <Button
        title={tCommon('retry')}
        variant="secondary"
        isLoading={isFetching}
        onPress={() => {
          void refetch();
        }}
      />
      <Text size="sm" color="inkMuted">
        {t('version', { version: APP_VERSION })}
      </Text>
    </Card>
  );
}

export default function Settings() {
  return (
    <Screen>
      <Languages />
      <ServerStatus />
    </Screen>
  );
}
