import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { NO_FILTERS } from '@celis/contracts/search-filters';

import { Chip } from '../components/chip';
import { Icon } from '../components/icon';
import { Row } from '../components/row';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { api } from '../lib/api';
import { useCity } from '../lib/preferences';
import { useSessionStatus } from '../lib/session';
import { savedSearchesQuery } from '../queries';
import { space, tapTarget } from '../theme';

import { chosenFilters, fromSavedQuery } from './filters';
import { setSearch, useRecentSearches } from './store';
import { useCatalog } from './use-catalog';

/** Before a search: what this person looked for earlier. */
export function SearchStart() {
  const isSignedIn = useSessionStatus() === 'signedIn';
  return (
    <Screen>
      <Recent />
      {isSignedIn && <Saved />}
    </Screen>
  );
}

function Recent() {
  const t = useTranslations('mobile');
  const [city] = useCity();
  const [recent, forget] = useRecentSearches();
  if (recent.length === 0) return null;
  return (
    <View style={styles.section}>
      <View style={styles.row}>
        <Text weight="semibold" accessibilityRole="header" style={styles.grow}>
          {t('recentSearches')}
        </Text>
        <Chip testID="forget-searches" title={t('forget')} onPress={forget} />
      </View>
      <View style={styles.chips}>
        {recent.map((q) => (
          <Chip
            key={q}
            title={q}
            onPress={() => {
              setSearch({ ...NO_FILTERS, city, q });
            }}
          />
        ))}
      </View>
    </View>
  );
}

function Saved() {
  const t = useTranslations();
  const catalog = useCatalog();
  const client = useQueryClient();
  const { data } = useQuery(savedSearchesQuery());
  const remove = useMutation({
    mutationFn: (id: string) => api.request('DELETE /v1/saved-searches/{id}', { path: { id } }),
    onSettled: () => client.invalidateQueries({ queryKey: savedSearchesQuery().queryKey }),
  });
  const saved = data?.savedSearches.filter(({ id }) => id !== remove.variables) ?? [];
  if (saved.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text weight="semibold" accessibilityRole="header">
        {t('mobile.savedSearches')}
      </Text>
      {saved.map(({ id, query }) => {
        const filters = fromSavedQuery(query);
        const name = [filters.q, ...chosenFilters(filters, catalog, t).map((one) => one.name)]
          .filter(Boolean)
          .join(' · ');
        return (
          <View key={id} style={styles.row}>
            <View style={styles.grow}>
              <Row
                title={name || t('search.title')}
                onPress={() => {
                  setSearch(filters);
                }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('mobile.removeSearch', { name })}
              onPress={() => {
                remove.mutate(id);
              }}
              style={styles.remove}
            >
              <Icon name="close" size={20} color="inkMuted" />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  remove: {
    width: tapTarget,
    height: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
