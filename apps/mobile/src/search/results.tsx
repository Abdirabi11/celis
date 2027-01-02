import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { fitToCatalog } from '@celis/contracts/catalog';
import type { SearchFilters } from '@celis/contracts/search-filters';

import { Button } from '../components/button';
import { Chip } from '../components/chip';
import { ErrorText } from '../components/heading';
import { ListingGrid } from '../components/listing-grid';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { api } from '../lib/api';
import { useSessionStatus } from '../lib/session';
import { useSubmit } from '../lib/use-submit';
import { savedSearchesQuery, searchQuery } from '../queries';
import { space } from '../theme';

import { FilterSheet } from './filter-sheet';
import { chosenFilters, toSavedQuery } from './filters';
import { setSearch } from './store';
import { useCatalog } from './use-catalog';

export function SearchResults({ filters: asked }: { filters: SearchFilters }) {
  const t = useTranslations();
  const { locale } = useLocaleSwitch();
  const catalog = useCatalog();
  // A saved search can name a category that is gone by now. The API would refuse it.
  const filters = useMemo(
    () => (catalog.isReady ? fitToCatalog(asked, catalog) : asked),
    [asked, catalog],
  );
  const results = useInfiniteQuery(searchQuery(filters, locale));
  const [isFiltering, setIsFiltering] = useState(false);
  const chosen = chosenFilters(filters, catalog, t);
  const total = results.data?.total;
  return (
    <>
      <ListingGrid
        testID="results"
        pages={results}
        empty={{ title: t('search.emptyTitle'), text: t('search.emptyText') }}
        header={
          <View style={styles.header}>
            <View style={styles.buttons}>
              <View style={styles.grow}>
                <Button
                  testID="filters"
                  variant="secondary"
                  title={
                    chosen.length === 0
                      ? t('search.filters')
                      : t('search.filtersCount', { count: chosen.length })
                  }
                  onPress={() => {
                    setIsFiltering(true);
                  }}
                />
              </View>
              {/* For each search its own "saved". */}
              <SaveSearch key={JSON.stringify(filters)} filters={filters} />
            </View>
            {chosen.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chips}>
                  {chosen.map(({ name, without }) => (
                    <Chip
                      key={name}
                      title={name}
                      removeLabel={t('search.remove', { name })}
                      onPress={() => {
                        setSearch(without);
                      }}
                    />
                  ))}
                </View>
              </ScrollView>
            )}
            {typeof total === 'number' && total > 0 && (
              <Text testID="total" size="sm" color="inkMuted" accessibilityLiveRegion="polite">
                {t('search.count', { count: total })}
              </Text>
            )}
          </View>
        }
      />
      {isFiltering && (
        <FilterSheet
          filters={filters}
          onApply={(next) => {
            setSearch(next);
            setIsFiltering(false);
          }}
          onClose={() => {
            setIsFiltering(false);
          }}
        />
      )}
    </>
  );
}

function SaveSearch({ filters }: { filters: SearchFilters }) {
  const t = useTranslations('mobile');
  const client = useQueryClient();
  const isSignedIn = useSessionStatus() === 'signedIn';
  const { submit, isPending, error } = useSubmit();
  const [isSaved, setIsSaved] = useState(false);
  const query = toSavedQuery(filters);
  if (!query) return null;
  return (
    <View style={styles.grow}>
      {isSaved ? (
        <Text size="sm" color="success" accessibilityLiveRegion="polite">
          {t('searchSaved')}
        </Text>
      ) : (
        <Button
          testID="save-search"
          variant="secondary"
          title={t('saveSearch')}
          isLoading={isPending}
          onPress={() => {
            if (!isSignedIn) {
              router.push('/login');
              return;
            }
            submit(async () => {
              await api.request('POST /v1/saved-searches', { body: { query } });
              setIsSaved(true);
              await client.invalidateQueries({ queryKey: savedSearchesQuery().queryKey });
            });
          }}
        />
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: space(3), padding: space(1), paddingTop: space(3) },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', gap: space(2) },
});
