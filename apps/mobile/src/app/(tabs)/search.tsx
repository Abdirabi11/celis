import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { NO_FILTERS } from '@celis/contracts/search-filters';

import { Icon } from '../../components/icon';
import { Screen } from '../../components/screen';
import { TopBar } from '../../components/top-bar';
import { useCity } from '../../lib/preferences';
import { SearchResults } from '../../search/results';
import { SearchStart } from '../../search/start';
import { setSearch, useSearch } from '../../search/store';
import { colors, radii, space, tapTarget, textStyle } from '../../theme';

export default function Search() {
  const search = useSearch();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  return (
    <Screen isScrollable={false}>
      <TopBar>
        {/* A new field for new words: a search can also start from elsewhere. */}
        <SearchField key={search?.q ?? ''} words={search?.q ?? ''} autoFocus={focus === '1'} />
      </TopBar>
      {search ? <SearchResults filters={search} /> : <SearchStart />}
    </Screen>
  );
}

/** Searches when asked to, not with every letter: that would cost data. */
function SearchField({ words, autoFocus }: { words: string; autoFocus: boolean }) {
  const t = useTranslations();
  const search = useSearch();
  const [city] = useCity();
  const [typed, setTyped] = useState(words);
  return (
    <View style={styles.field}>
      <Icon name="search" size={20} color="inkMuted" />
      <TextInput
        testID="search"
        value={typed}
        onChangeText={setTyped}
        autoFocus={autoFocus && words === ''}
        placeholder={t('nav.searchPlaceholder')}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={t('nav.searchLabel')}
        returnKeyType="search"
        autoCorrect={false}
        maxLength={100}
        onSubmitEditing={() => {
          const q = typed.normalize('NFC').replace(/\s+/g, ' ').trim();
          if (q === '' && !search) return;
          // A new search begins in the city of the home screen. The filter can be removed.
          setSearch({ ...(search ?? { ...NO_FILTERS, city }), q });
        }}
        style={styles.input}
      />
      {(typed !== '' || search) && (
        <Pressable
          testID="clear-search"
          accessibilityRole="button"
          accessibilityLabel={t('search.clear')}
          onPress={() => {
            setTyped('');
            setSearch(null);
          }}
          style={styles.clear}
        >
          <Icon name="close" size={20} color="inkMuted" />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: tapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingStart: space(3),
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    ...textStyle('base'),
    // See input.tsx.
    lineHeight: undefined,
    paddingVertical: space(2),
    color: colors.ink,
    textAlign: 'start',
  },
  clear: {
    width: tapTarget,
    height: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
