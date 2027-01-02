import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { hasContent } from '@celis/selling/machine';
import { tabOf, TABS } from '@celis/selling/mine';
import type { Tab } from '@celis/selling/mine';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { Chip } from '../components/chip';
import { Heading } from '../components/heading';
import { Note } from '../components/note';
import { Screen } from '../components/screen';
import { Skeleton } from '../components/skeleton';
import { Text } from '../components/text';
import { useIsOnline } from '../lib/network';
import { useSessionStatus } from '../lib/session';
import { listingQuery, ownListingsQuery } from '../queries';
import { radii, space } from '../theme';

import { OwnListing } from './own-listing';
import { PhotoPicture } from './photo-picture';
import { useHostVersion, useSellingHost } from './runner';

import type { OpenDraft } from './host';
import type { ReactElement } from 'react';

const TAB_NAMES = Object.keys(TABS) as Tab[];

export function MyListings({ only }: { only: string | null }) {
  const t = useTranslations();
  const isSignedIn = useSessionStatus() === 'signedIn';
  const [chosen, setChosen] = useState<Tab | null>(null);
  if (!isSignedIn) {
    return (
      <Screen>
        <Heading title={t('mine.title')} text={t('mobile.signInText')} />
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
  if (only !== null && chosen === null) return <Single id={only} onTab={setChosen} />;
  const tab = chosen ?? 'active';
  // Another tab is another list, which begins at its top.
  return <List key={tab} tab={tab} onTab={setChosen} />;
}

function Tabs({ selected, onTab }: { selected: Tab | null; onTab: (tab: Tab) => void }) {
  const t = useTranslations('mine.tabs');
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tabs}
    >
      {TAB_NAMES.map((tab) => (
        <Chip
          key={tab}
          testID={`mine-${tab}`}
          title={t(tab)}
          isSelected={tab === selected}
          onPress={() => {
            onTab(tab);
          }}
        />
      ))}
    </ScrollView>
  );
}

function Single({ id, onTab }: { id: string; onTab: (tab: Tab) => void }) {
  const t = useTranslations('mine');
  const { data, isError, refetch } = useQuery(listingQuery(id));
  return (
    <Screen>
      <Tabs selected={data ? tabOf(data.status) : null} onTab={onTab} />
      <Note>
        <Text>{t('alreadyHere')}</Text>
      </Note>
      {data ? (
        <OwnListing listing={data} />
      ) : isError ? (
        <Failed onRetry={() => void refetch()} />
      ) : (
        <Skeleton height={160} />
      )}
    </Screen>
  );
}

function List({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const t = useTranslations('mine');
  const isOnline = useIsOnline();
  const pages = useInfiniteQuery(ownListingsQuery(TABS[tab]));
  const { isPending, isError, isFetching, hasNextPage, isFetchNextPageError } = pages;
  const refetch = () => void pages.refetch();
  const local = tab === 'drafts' ? <LocalDraft /> : null;
  let empty: ReactElement;
  if (isError || (isPending && !isOnline)) empty = <Failed onRetry={refetch} />;
  else if (isPending) empty = <Skeleton height={160} />;
  else {
    empty = (
      <View style={styles.message}>
        <Text weight="semibold">{t('emptyTitle')}</Text>
        <Text color="inkMuted">{t('emptyText')}</Text>
      </View>
    );
  }
  return (
    <FlashList
      testID="my-listings"
      data={pages.data?.listings ?? []}
      keyExtractor={({ id }) => id}
      renderItem={({ item }) => <OwnListing listing={item} />}
      ItemSeparatorComponent={Gap}
      ListHeaderComponent={
        <View style={styles.header}>
          <Tabs selected={tab} onTab={onTab} />
          {local}
        </View>
      }
      ListEmptyComponent={empty}
      ListFooterComponent={
        hasNextPage ? (
          <View style={styles.message}>
            <Button
              variant="secondary"
              title={t('more')}
              isLoading={pages.isFetchingNextPage}
              onPress={() => void pages.fetchNextPage()}
            />
          </View>
        ) : null
      }
      contentContainerStyle={styles.content}
      refreshing={pages.isRefetching && !pages.isFetchingNextPage}
      onRefresh={refetch}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (hasNextPage && !isFetching && !isFetchNextPageError) void pages.fetchNextPage();
      }}
    />
  );
}

const Gap = () => <View style={styles.gap} />;

function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations();
  return (
    <View style={styles.message}>
      <Text>{t('mobile.feedFailed')}</Text>
      <Button title={t('common.retry')} variant="secondary" onPress={onRetry} />
    </View>
  );
}

/** The draft that is not complete enough for the API yet, or could not be sent. */
function LocalDraft() {
  const host = useSellingHost();
  useHostVersion(host);
  const draft = host?.newDraft();
  return draft ? <LocalDraftCard draft={draft} /> : null;
}

function LocalDraftCard({ draft: { controller } }: { draft: OpenDraft }) {
  const t = useTranslations('mine');
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  // With an ID it is in the list below.
  if (state.listingId !== null || !hasContent(state)) return null;
  const [cover] = state.photos;
  return (
    <Card testID="local-draft">
      <View style={styles.local}>
        {cover && <PhotoPicture photo={cover} style={styles.cover} />}
        <View style={styles.texts}>
          <Text weight="semibold">{state.form.title.trim() || t('untitled')}</Text>
          <Text size="sm" color="inkMuted">
            {t('onThisPhone')}
          </Text>
        </View>
      </View>
      <Button
        title={t('continueDraft')}
        onPress={() => {
          router.navigate('/post');
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  tabs: { gap: space(2) },
  header: { gap: space(3), paddingBottom: space(3) },
  content: { padding: space(4) },
  gap: { height: space(3) },
  message: { gap: space(3), paddingVertical: space(4) },
  local: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  cover: { width: 64, height: 64, borderRadius: radii.md },
  texts: { flex: 1 },
});
