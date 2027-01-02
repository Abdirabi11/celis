import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient, defaultShouldDehydrateQuery, focusManager } from '@tanstack/react-query';
import { AppState } from 'react-native';

import type { Schemas } from '@celis/api-client';

import { getSessionStatus, isAnonymous, onSessionChange } from './session';
import { storage } from './storage';

import type { Query } from '@tanstack/react-query';
import type {
  PersistQueryClientOptions,
  PersistedClient,
} from '@tanstack/react-query-persist-client';

const DAY = 24 * 60 * 60 * 1000;
/** Raise it when a cached answer changes shape; old copies are then thrown away. */
const CACHE_VERSION = '1';
const CACHE_KEY = 'query-cache';
/** First part of the key of everything that belongs to the signed-in user. */
export const PRIVATE = 'me';

/** Of a long list only the first page: the file is rewritten as a whole with every change. */
export function keepFirstPages(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.map((query) => {
    const data = query.state.data as { pages?: unknown[]; pageParams?: unknown[] } | undefined;
    if (!Array.isArray(data?.pages) || !Array.isArray(data.pageParams)) return query;
    const first = { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) };
    return { ...query, state: { ...query.state, data: first } };
  });
  return { ...client, clientState: { ...client.clientState, queries } };
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        // At least as long as the copy on the phone, or it would be dropped after reading it.
        gcTime: 7 * DAY,
        // The API client already repeats what is worth repeating.
        retry: false,
      },
      mutations: { retry: false },
    },
  });
}

function isKept({ meta, state }: Query): boolean {
  if (meta?.persist !== 'favorites') return meta?.persist === true;
  return (state.data as Partial<Schemas['ListingDetail']> | undefined)?.viewer?.isFavorite === true;
}

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({
    key: CACHE_KEY,
    storage: {
      getItem: (key) => storage.getString(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
      removeItem: (key) => {
        storage.remove(key);
      },
    },
    serialize: (client) => JSON.stringify(keepFirstPages(client)),
  }),
  maxAge: 7 * DAY,
  buster: CACHE_VERSION,
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => isKept(query) && defaultShouldDehydrateQuery(query),
    shouldDehydrateMutation: () => false,
  },
};

/**
 * The next person on this phone must not see the saved listings of the last one. And after signing
 * in, an open listing has to ask again: is it saved, is the seller blocked?
 */
export function forgetPrivateData(client: QueryClient): () => void {
  let wasAnonymous = false;
  const forget = () => {
    const status = getSessionStatus();
    if (isAnonymous(status)) client.removeQueries({ queryKey: [PRIVATE] });
    else if (wasAnonymous && status === 'signedIn') {
      void client.invalidateQueries({ queryKey: [PRIVATE] });
    }
    wasAnonymous = isAnonymous(status);
  };
  forget();
  return onSessionChange(forget);
}

/** Coming back to the app refreshes what is old. */
export function watchAppState(): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    focusManager.setFocused(state === 'active');
  });
  return () => {
    subscription.remove();
  };
}
