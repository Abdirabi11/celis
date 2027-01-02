import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useLocaleSwitch } from '../i18n/provider';
import { categoriesQuery, locationsQuery } from '../queries';

import type { Catalog } from './filters';

/** Categories and places with their names. Kept on the phone, so nearly always there. */
export function useCatalog(): Catalog & { isReady: boolean } {
  const { locale } = useLocaleSwitch();
  const { data: categories } = useQuery(categoriesQuery(locale));
  const { data: locations } = useQuery(locationsQuery(locale));
  return useMemo(
    () => ({
      categories: categories?.categories ?? [],
      cities: (locations?.regions.flatMap(({ cities }) => cities) ?? []).sort(
        (one, other) => Number(other.isLaunchCity) - Number(one.isLaunchCity),
      ),
      isReady: categories !== undefined && locations !== undefined,
    }),
    [categories, locations],
  );
}
