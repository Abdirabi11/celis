import { useTranslations } from 'use-intl';

import { CityOptions } from '../components/city-options';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useCity } from '../lib/preferences';
import { goBack } from '../login/after-sign-in';

export default function City() {
  const t = useTranslations('mobile');
  const [city, setCity] = useCity();
  return (
    <Screen>
      <Text color="inkMuted">{t('cityText')}</Text>
      <CityOptions
        selected={city}
        onSelect={(slug) => {
          setCity(slug);
          goBack();
        }}
      />
    </Screen>
  );
}
