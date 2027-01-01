import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';

import type { Locale } from '@celis/i18n/locales';

import { useLocaleSwitch } from '../i18n/provider';
import { LAUNCH_CITY } from '../lib/preferences';
import { locationsQuery } from '../queries';

import { Options } from './options';
import { Skeleton } from './skeleton';

/** For a first start without internet: nobody should be stuck on this question. */
const LAUNCH_CITY_NAMES: Record<Locale, string> = {
  so: 'Muqdisho',
  en: 'Mogadishu',
  ar: 'مقديشو',
};

interface CityOptionsProps {
  selected: string;
  onSelect: (slug: string) => void;
}

export function CityOptions({ selected, onSelect }: CityOptionsProps) {
  const t = useTranslations('mobile');
  const { locale } = useLocaleSwitch();
  const { data, isFetching } = useQuery(locationsQuery(locale));
  const cities = data?.regions.flatMap((region) => region.cities) ?? [
    { slug: LAUNCH_CITY, name: LAUNCH_CITY_NAMES[locale], isLaunchCity: true },
  ];
  return (
    <>
      <Options
        options={[...cities]
          .sort((one, other) => Number(other.isLaunchCity) - Number(one.isLaunchCity))
          .map(({ slug, name, isLaunchCity }) => ({
            value: slug,
            title: name,
            hint: isLaunchCity ? t('launchCity') : undefined,
          }))}
        selected={selected}
        onSelect={onSelect}
      />
      {!data && isFetching && <Skeleton height={56} />}
    </>
  );
}
