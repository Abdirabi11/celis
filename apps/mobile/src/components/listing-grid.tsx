import { FlashList } from '@shopify/flash-list';
import { useCallback, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';

import { useLowData } from '../lib/low-data';
import { useIsOnline } from '../lib/network';
import { space } from '../theme';

import { Button } from './button';
import { cardSize, ListingCard } from './listing-card';
import { Skeleton } from './skeleton';
import { Text } from './text';

import type { CardSize } from './listing-card';
import type { ReactElement } from 'react';

type Listing = Schemas['ListingCard'] & { status?: 'active' | 'sold' };

/** The parts of an infinite query that a list needs. */
interface Pages {
  data: { listings: Listing[] } | undefined;
  isError: boolean;
  isPending: boolean;
  isFetching: boolean;
  isRefetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  hasNextPage: boolean;
  refetch: () => unknown;
  fetchNextPage: () => unknown;
}

interface ListingGridProps {
  pages: Pages;
  header?: ReactElement | null;
  /** When there is really nothing. */
  empty: { title: string; text: string };
  testID?: string;
}

const COLUMNS = 2;
const EDGE = space(2);
/** Around every card: half of the room between two. */
const GAP = space(1);
const NONE: Listing[] = [];
const keyOf = ({ id }: Listing) => id;

export function useCardSize(columns = COLUMNS): CardSize {
  const { width, fontScale } = useWindowDimensions();
  return useMemo(
    () => cardSize(Math.floor((width - 2 * EDGE) / columns) - 2 * GAP, fontScale),
    [width, fontScale, columns],
  );
}

/** Two columns of cards that load more while scrolling. */
export function ListingGrid({ pages, header = null, empty, testID }: ListingGridProps) {
  const size = useCardSize();
  const [isLowData] = useLowData();
  const isOnline = useIsOnline();
  // The same function while nothing changes, or every row would be drawn again.
  const renderItem = useCallback(
    ({ item }: { item: Listing }) => (
      <View style={styles.cell}>
        <ListingCard listing={item} size={size} isLowData={isLowData} />
      </View>
    ),
    [size, isLowData],
  );
  // Offline, a first request waits and would show "loading" for ever.
  const hasFailed = pages.isError || (pages.isPending && !isOnline);
  const refetch = () => void pages.refetch();
  return (
    <FlashList
      testID={testID}
      data={pages.data?.listings ?? NONE}
      numColumns={COLUMNS}
      keyExtractor={keyOf}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={
        hasFailed ? (
          <Failed onRetry={refetch} />
        ) : pages.isPending ? (
          <Loading size={size} />
        ) : (
          <View style={styles.message}>
            <Text weight="semibold">{empty.title}</Text>
            <Text color="inkMuted">{empty.text}</Text>
          </View>
        )
      }
      ListFooterComponent={
        <More pages={pages} isLoading={pages.isFetchingNextPage} height={size.height / 2} />
      }
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshing={pages.isRefetching && !pages.isFetchingNextPage}
      onRefresh={refetch}
      // Starts before the end is in view: half a screen is the time a page needs on 3G.
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        // After an error only the button tries again, or it would ask for ever.
        if (pages.hasNextPage && !pages.isFetching && !pages.isFetchNextPageError) {
          pages.fetchNextPage();
        }
      }}
    />
  );
}

function Loading({ size }: { size: CardSize }) {
  const t = useTranslations('common');
  return (
    <View accessible accessibilityLabel={t('loading')} style={styles.loading}>
      {[0, 1, 2, 3].map((card) => (
        <View key={card} style={styles.cell}>
          <Skeleton width={size.width} height={size.height} />
        </View>
      ))}
    </View>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations();
  return (
    <View style={styles.message}>
      <Text>{t('mobile.feedFailed')}</Text>
      <Button title={t('common.retry')} variant="secondary" onPress={onRetry} />
    </View>
  );
}

function More({ pages, isLoading, height }: { pages: Pages; isLoading: boolean; height: number }) {
  const t = useTranslations();
  if (isLoading) {
    return (
      <View accessible accessibilityLabel={t('common.loading')} style={styles.cell}>
        <Skeleton height={height} />
      </View>
    );
  }
  if (!pages.isFetchNextPageError) return null;
  return (
    <View style={styles.message}>
      <Text>{t('browse.moreFailed')}</Text>
      <Button
        title={t('common.retry')}
        variant="secondary"
        onPress={() => {
          pages.fetchNextPage();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: EDGE, paddingBottom: space(4) },
  cell: { padding: GAP },
  loading: { flexDirection: 'row', flexWrap: 'wrap' },
  message: { gap: space(3), padding: space(2), paddingTop: space(6) },
});
