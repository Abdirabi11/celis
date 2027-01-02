import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { useMMKVString } from 'react-native-mmkv';

import { NO_FILTERS } from '@celis/contracts/search-filters';
import type { SearchFilters } from '@celis/contracts/search-filters';

import { storage } from '../lib/storage';

/** What the search tab shows. null: its start page, with earlier searches. */
let current: SearchFilters | null = null;
const listeners = new Set<() => void>();

export function setSearch(next: SearchFilters | null): void {
  current = next;
  if (next?.q) rememberWords(next.q);
  for (const listener of listeners) listener();
}

export const useSearch = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
  );

/** Shows results in the search tab, from anywhere in the app. */
export function openSearch(filters: Partial<SearchFilters>): void {
  setSearch({ ...NO_FILTERS, ...filters });
  router.navigate('/search');
}

const RECENT = 'recent-searches';
const MAX_RECENT = 8;

function parseRecent(saved: string | undefined): string[] {
  try {
    const words: unknown = JSON.parse(saved ?? '[]');
    return Array.isArray(words) ? words.filter((one) => typeof one === 'string') : [];
  } catch {
    return [];
  }
}

function rememberWords(words: string): void {
  const others = parseRecent(storage.getString(RECENT)).filter((other) => other !== words);
  storage.set(RECENT, JSON.stringify([words, ...others].slice(0, MAX_RECENT)));
}

/** Only on this phone. */
export function useRecentSearches(): [words: string[], forget: () => void] {
  const [saved, setSaved] = useMMKVString(RECENT, storage);
  return [
    parseRecent(saved),
    () => {
      setSaved(undefined);
    },
  ];
}
