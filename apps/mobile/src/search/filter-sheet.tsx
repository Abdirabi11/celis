import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';
import { categoryPath, filterableAttributes } from '@celis/contracts/catalog';
import { CONDITIONS, NO_FILTERS, SORTS } from '@celis/contracts/search-filters';
import type { SearchFilters } from '@celis/contracts/search-filters';

import { Button } from '../components/button';
import { Chip } from '../components/chip';
import { Input } from '../components/input';
import { Sheet } from '../components/sheet';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { facetsQuery } from '../queries';
import { space } from '../theme';

import {
  inOrder,
  toCents,
  toDollars,
  toggleAttribute,
  toggleCondition,
  valueLabel,
  withCategory,
  withCity,
} from './filters';
import { useCatalog } from './use-catalog';

import type { ReactNode } from 'react';

/** Somebody who taps three things quickly needs the numbers once. */
const WAIT_MS = 400;
/** Free values, such as a battery's health, can be many. */
const MAX_VALUES = 24;

interface FilterSheetProps {
  filters: SearchFilters;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
}

/** Changes a copy. The results only change with the button at the end. */
export function FilterSheet({ filters, onApply, onClose }: FilterSheetProps) {
  const t = useTranslations();
  const { locale } = useLocaleSwitch();
  const { categories, cities } = useCatalog();
  const [draft, setDraft] = useState(filters);
  const [prices, setPrices] = useState({
    min: toDollars(filters.priceMin),
    max: toDollars(filters.priceMax),
  });
  const wanted = inOrder({
    ...draft,
    priceMin: toCents(prices.min),
    priceMax: toCents(prices.max),
  });
  const { data } = useQuery(facetsQuery(useLater(wanted), locale));
  const facets = data?.facets ?? null;

  const path = categoryPath(categories, draft.category);
  const category = path.at(-1);
  const city = cities.find(({ slug }) => slug === draft.city);
  // By relevance only makes sense with words, and is then what happens without a choice.
  const standard = draft.q === '' ? 'newest' : 'relevance';

  return (
    <Sheet
      title={t('search.filters')}
      onClose={onClose}
      footer={
        <Button
          testID="apply"
          title={
            typeof data?.total === 'number'
              ? t('mobile.showCount', { count: data.total })
              : t('search.apply')
          }
          onPress={() => {
            onApply(wanted);
          }}
        />
      }
    >
      <Group title={t('search.sort')}>
        {SORTS.filter((sort) => sort !== 'relevance' || draft.q !== '').map((sort) => (
          <Chip
            key={sort}
            testID={`sort-${sort}`}
            title={t(`sorts.${sort}`)}
            isSelected={(draft.sort ?? standard) === sort}
            onPress={() => {
              setDraft({ ...draft, sort: sort === standard ? null : sort });
            }}
          />
        ))}
      </Group>
      <Group title={t('search.category')}>
        {path.map(({ id, slug, name }, level) => (
          <Chip
            key={id}
            title={name}
            isSelected
            onPress={() => {
              // One level up.
              setDraft(withCategory(draft, path[level - 1]?.slug ?? null));
            }}
            testID={`filter-category-${slug}`}
          />
        ))}
        <Choices
          options={(category?.children ?? categories).map(({ id, slug, name }) => ({
            id,
            value: slug,
            label: name,
          }))}
          counts={facets?.categories}
          name="category"
          onPress={(slug) => {
            setDraft(withCategory(draft, slug));
          }}
        />
      </Group>
      <Group title={t('search.city')}>
        <Choices
          options={cities.map(({ id, slug, name }) => ({ id, value: slug, label: name }))}
          selected={draft.city === null ? [] : [draft.city]}
          counts={facets?.cities}
          name="city"
          onPress={(slug) => {
            setDraft(withCity(draft, slug === draft.city ? null : slug));
          }}
        />
      </Group>
      {city && city.districts.length > 0 && (
        <Group title={t('search.district')}>
          <Choices
            options={city.districts.map(({ id, slug, name }) => ({ id, value: slug, label: name }))}
            selected={draft.district === null ? [] : [draft.district]}
            counts={facets?.districts}
            name="district"
            onPress={(slug) => {
              setDraft({ ...draft, district: slug === draft.district ? null : slug });
            }}
          />
        </Group>
      )}
      <View style={styles.group}>
        <Text weight="semibold" accessibilityRole="header">
          {t('search.price')}
        </Text>
        <View style={styles.prices}>
          {(['min', 'max'] as const).map((side) => (
            <View key={side} style={styles.price}>
              <Input
                testID={`price-${side}`}
                label={t(side === 'min' ? 'search.priceMin' : 'search.priceMax')}
                placeholder={toDollars(facets?.price?.[side] ?? null)}
                isLatin
                keyboardType="decimal-pad"
                maxLength={9}
                value={prices[side]}
                onChangeText={(text) => {
                  setPrices({ ...prices, [side]: text });
                }}
              />
            </View>
          ))}
        </View>
      </View>
      <Group title={t('search.condition')}>
        <Choices
          options={CONDITIONS.map((value) => ({ value, label: t(`conditions.${value}`) }))}
          selected={draft.conditions}
          counts={facets?.conditions}
          name="condition"
          onPress={(condition) => {
            setDraft(toggleCondition(draft, condition));
          }}
        />
      </Group>
      {filterableAttributes(category).map((attribute) => {
        const selected = draft.attrs[attribute.key] ?? [];
        const counts = facets ? (facets.attributes[attribute.key] ?? []) : undefined;
        const values = valuesOf(attribute, selected, counts);
        if (values.length === 0) return null;
        return (
          <Group key={attribute.key} title={attribute.label}>
            <Choices
              options={values.map((value) => ({ value, label: valueLabel(attribute, value, t) }))}
              selected={selected}
              counts={counts}
              name={attribute.key}
              onPress={(value) => {
                setDraft(toggleAttribute(draft, attribute.key, value));
              }}
            />
          </Group>
        );
      })}
      <Button
        testID="clear-filters"
        variant="secondary"
        title={t('search.clear')}
        onPress={() => {
          setDraft({ ...NO_FILTERS, q: draft.q });
          setPrices({ min: '', max: '' });
        }}
      />
    </Sheet>
  );
}

type Counts = readonly { value: string; count: number }[] | undefined;

/** All values that exist: from the category, or for free values from the results. */
function valuesOf(
  attribute: Schemas['Category']['attributes'][number],
  selected: readonly string[],
  counts: Counts,
): string[] {
  const found = (counts ?? []).map(({ value }) => value);
  switch (attribute.type) {
    case 'bool':
      return ['true', 'false'];
    case 'enum':
    case 'multi_enum':
      return attribute.options.map(({ value }) => value);
    case 'int':
    case 'decimal':
      return [...new Set([...selected, ...found.slice(0, MAX_VALUES)])].sort(
        (one, other) => Number(one) - Number(other),
      );
    case 'text':
      return [...new Set([...selected, ...found.slice(0, MAX_VALUES)])].sort();
  }
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text weight="semibold" accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

interface ChoicesProps<T extends string> {
  options: { value: T; label: string; id?: string }[];
  selected?: readonly T[];
  /** undefined: not known, so everything is offered. */
  counts: Counts;
  name: string;
  onPress: (value: T) => void;
}

/** Choices that lead to nothing are left out, unless they are chosen. */
function Choices<T extends string>({
  options,
  selected = [],
  counts,
  name,
  onPress,
}: ChoicesProps<T>) {
  return options.map(({ value, label, id }) => {
    const isSelected = selected.includes(value);
    const count = counts?.find((one) => one.value === (id ?? value))?.count;
    if (counts && count === undefined && !isSelected) return null;
    return (
      <Chip
        key={value}
        testID={`filter-${name}-${value}`}
        title={label}
        count={count}
        isSelected={isSelected}
        onPress={() => {
          onPress(value);
        }}
      />
    );
  });
}

/** The value as it was before the last quick changes. */
function useLater(filters: SearchFilters): SearchFilters {
  const next = JSON.stringify(filters);
  const [settled, setSettled] = useState(next);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(next);
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [next]);
  return JSON.parse(settled) as SearchFilters;
}

const styles = StyleSheet.create({
  group: { gap: space(2) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  prices: { flexDirection: 'row', gap: space(3) },
  price: { flex: 1 },
});
