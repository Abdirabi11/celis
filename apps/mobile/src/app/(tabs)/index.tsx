import { useInfiniteQuery } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Button } from '../../components/button';
import { Card } from '../../components/card';
import { categoryIcon, Icon } from '../../components/icon';
import { ListingGrid } from '../../components/listing-grid';
import { Screen } from '../../components/screen';
import { Text } from '../../components/text';
import { TopBar } from '../../components/top-bar';
import { useLocaleSwitch } from '../../i18n/provider';
import { useLowDataOffer } from '../../lib/low-data';
import { useCity, useIsOnboarded } from '../../lib/preferences';
import { feedQuery } from '../../queries';
import { openSearch, setSearch } from '../../search/store';
import { useCatalog } from '../../search/use-catalog';
import { colors, radii, space, tapTarget } from '../../theme';

export default function Home() {
  const [isOnboarded] = useIsOnboarded();
  return isOnboarded ? <Feed /> : <Redirect href="/onboarding" />;
}

function Feed() {
  const t = useTranslations('home');
  const { locale } = useLocaleSwitch();
  const [city] = useCity();
  const { categories, cities } = useCatalog();
  const feed = useInfiniteQuery(feedQuery(city, locale));
  const cityName = cities.find(({ slug }) => slug === city)?.name ?? '';
  return (
    <Screen isScrollable={false}>
      <TopBar>
        <CityButton name={cityName} />
        <SearchButton />
      </TopBar>
      <ListingGrid
        testID="feed"
        pages={feed}
        empty={{ title: t('emptyTitle'), text: t('emptyText') }}
        header={
          <View style={styles.header}>
            <LowDataOffer />
            {categories.length > 0 && (
              <View style={styles.categories}>
                {categories.map(({ id, slug, name, icon }) => (
                  <Pressable
                    key={id}
                    testID={`category-${slug}`}
                    accessibilityRole="button"
                    accessibilityLabel={name}
                    onPress={() => {
                      openSearch({ category: slug, city });
                    }}
                    style={styles.category}
                  >
                    <View style={styles.circle}>
                      <Icon name={categoryIcon(icon)} color="primarySoftText" />
                    </View>
                    <Text size="xs" numberOfLines={2} style={styles.name}>
                      {name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Text size="lg" weight="semibold" accessibilityRole="header">
              {t('recent', { city: cityName })}
            </Text>
          </View>
        }
      />
    </Screen>
  );
}

function CityButton({ name }: { name: string }) {
  const t = useTranslations('home');
  return (
    <Pressable
      testID="city"
      accessibilityRole="button"
      accessibilityLabel={`${t('city')}: ${name}`}
      onPress={() => {
        router.push('/city');
      }}
      style={styles.city}
    >
      <Icon name="pin" size={20} color="primary" />
      <Text size="lg" weight="semibold">
        {name || t('chooseCity')}
      </Text>
      <Icon name="chevron" size={18} color="inkMuted" />
    </Pressable>
  );
}

/** Looks like a search field. The real one is on the search tab. */
function SearchButton() {
  const t = useTranslations('nav');
  return (
    <Pressable
      testID="search-button"
      accessibilityRole="button"
      accessibilityLabel={t('searchLabel')}
      onPress={() => {
        setSearch(null);
        router.navigate('/search?focus=1');
      }}
      style={styles.search}
    >
      <Icon name="search" size={20} color="inkMuted" />
      <Text color="inkMuted" numberOfLines={1} style={styles.searchText}>
        {t('searchPlaceholder')}
      </Text>
    </Pressable>
  );
}

function LowDataOffer() {
  const t = useTranslations('mobile');
  const { isOffered, answer } = useLowDataOffer();
  if (!isOffered) return null;
  return (
    <Card>
      <Text weight="semibold">{t('slowTitle')}</Text>
      <Text>{t('slowText')}</Text>
      <Button
        testID="low-data-yes"
        title={t('turnOn')}
        onPress={() => {
          answer(true);
        }}
      />
      <Button
        variant="secondary"
        title={t('later')}
        onPress={() => {
          answer(false);
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { gap: space(4), padding: space(1), paddingTop: space(4), paddingBottom: space(2) },
  city: { minHeight: tapTarget, flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  search: {
    minHeight: tapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(3),
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  searchText: { flex: 1 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space(3) },
  category: { width: '25%', alignItems: 'center', gap: space(1), paddingHorizontal: space(1) },
  circle: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  name: { textAlign: 'center' },
});
