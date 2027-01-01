import { router } from 'expo-router';
import { useTranslations } from 'use-intl';

import { Button } from '../components/button';
import { Screen } from '../components/screen';
import { Text } from '../components/text';

export default function NotFound() {
  const t = useTranslations();
  return (
    <Screen>
      <Text>{t('errors.notFoundText')}</Text>
      <Button
        title={t('common.home')}
        onPress={() => {
          router.replace('/');
        }}
      />
    </Screen>
  );
}
