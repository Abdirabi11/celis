import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useLocaleSwitch } from '../i18n/provider';
import { useIsOnline } from '../lib/network';
import { feedQuery } from '../queries';
import { space } from '../theme';

import { Button } from './button';
import { ListingCard } from './listing-card';
import { Skeleton } from './skeleton';
import { Text } from './text';

const Gap = () => <View style={styles.gap} />;

/** Nothing to show yet: still loading, failed, or really empty. */
function NoListings({
  state,
  onRetry,
}: {
  state: 'loading' | 'failed' | 'empty';
  onRetry: () => void;
}) {
  const t = useTranslations();
  if (state === 'loading') {
    return (
      <View accessible accessibilityLabel={t('common.loading')} style={styles.message}>
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} height={114} />
        ))}
      </View>
    );
  }
  if (state === 'empty') {
    return (
      <View style={styles.message}>
        <Text weight="semibold">{t('home.emptyTitle')}</Text>
        <Text color="inkMuted">{t('home.emptyText')}</Text>
      </View>
    );
  }
  return (
    <View style={styles.message}>
      <Text>{t('mobile.feedFailed')}</Text>
      <Button title={t('common.retry')} variant="secondary" onPress={onRetry} />
    </View>
  );
}

export function Feed({ city }: { city: string }) {
  const t = useTranslations('mobile');
  const { locale } = useLocaleSwitch();
  const { bottom } = useSafeAreaInsets();
  const isOnline = useIsOnline();
  const feed = useInfiniteQuery(feedQuery(city, locale));
  const listings = feed.data?.pages.flatMap((page) => page.listings) ?? [];

  // Offline, a first request waits and would show "loading" for ever.
  const hasFailed = feed.isError || (feed.isPending && !isOnline);
  const state = hasFailed ? 'failed' : feed.isPending ? 'loading' : 'empty';
  return (
    <FlashList
      data={listings}
      keyExtractor={(listing) => listing.id}
      renderItem={({ item }) => <ListingCard listing={item} />}
      ItemSeparatorComponent={Gap}
      ListHeaderComponent={
        <Text size="lg" weight="semibold" accessibilityRole="header" style={styles.title}>
          {t('latest')}
        </Text>
      }
      ListEmptyComponent={<NoListings state={state} onRetry={() => void feed.refetch()} />}
      contentContainerStyle={{ padding: space(4), paddingBottom: bottom + space(4) }}
      refreshing={feed.isRefetching && !feed.isFetchingNextPage}
      onRefresh={() => void feed.refetch()}
      onEndReached={() => {
        if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage();
      }}
    />
  );
}

const styles = StyleSheet.create({
  gap: { height: space(3) },
  title: { marginBottom: space(3) },
  message: { gap: space(3) },
});
