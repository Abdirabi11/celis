import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslations } from 'use-intl';

import { Button } from '../../components/button';
import { Heading } from '../../components/heading';
import { ListingGrid } from '../../components/listing-grid';
import { Screen } from '../../components/screen';
import { useLocaleSwitch } from '../../i18n/provider';
import { useSessionStatus } from '../../lib/session';
import { favoritesQuery } from '../../queries';

/** The first page is kept on the phone, with its photos, and so is every saved listing once opened. */
export default function Favorites() {
  const t = useTranslations();
  const status = useSessionStatus();
  if (status === 'signedIn') return <SavedListings />;
  return (
    <Screen>
      <Heading title={t('favorites.title')} text={t('mobile.signInText')} />
      <Button
        testID="sign-in"
        title={t('login.title')}
        onPress={() => {
          router.push('/login');
        }}
      />
    </Screen>
  );
}

function SavedListings() {
  const t = useTranslations('favorites');
  const { locale } = useLocaleSwitch();
  const favorites = useInfiniteQuery(favoritesQuery(locale));
  return (
    <Screen isScrollable={false}>
      <ListingGrid
        testID="favorites"
        pages={favorites}
        empty={{ title: t('emptyTitle'), text: t('emptyText') }}
      />
    </Screen>
  );
}
