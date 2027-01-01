import { useTranslations } from 'use-intl';

import { CityOptions } from '../components/city-options';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useCity } from '../lib/preferences';

export default function City() {
  const t = useTranslations('mobile');
  const [city, setCity] = useCity();
  return (
    <Screen>
      <Text color="inkMuted">{t('cityText')}</Text>
      <CityOptions selected={city} onSelect={setCity} />
    </Screen>
  );
}
