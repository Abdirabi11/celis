import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import { ApiError } from '@celis/api-client';
import type { ResponseOf } from '@celis/api-client';
import type { ListingStatus } from '@celis/contracts';
import { NO_FILTERS, toApiQuery } from '@celis/contracts/search-filters';
import type { SearchFilters } from '@celis/contracts/search-filters';
import type { Locale } from '@celis/i18n/locales';

import { api } from '../lib/api';
import { PRIVATE } from '../lib/query';

import type { QueryClient } from '@tanstack/react-query';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const PAGE_SIZE = 20;
/** Shown at once at the next start, then refreshed (blueprint §1.4, offline-first reads). */
const persisted = { persist: true };

export const categoriesQuery = (locale: Locale) =>
  queryOptions({
    queryKey: ['categories', locale],
    queryFn: ({ signal }) => api.request('GET /v1/categories', { query: { locale }, signal }),
    staleTime: DAY,
    meta: persisted,
  });

export const locationsQuery = (locale: Locale) =>
  queryOptions({
    queryKey: ['locations', locale],
    queryFn: ({ signal }) => api.request('GET /v1/locations', { query: { locale }, signal }),
    staleTime: DAY,
    meta: persisted,
  });

/**
 * All pages as one list. A listing that moved in the meantime can come twice: the first one stays,
 * so that no card is drawn again.
 */
function joinPages<T extends { id: string }>({ pages }: { pages: { listings: T[] }[] }): T[] {
  const byId = new Map<string, T>();
  for (const one of pages.flatMap(({ listings }) => listings)) {
    if (!byId.has(one.id)) byId.set(one.id, one);
  }
  return [...byId.values()];
}
type SearchPage = ResponseOf<'GET /v1/listings'>;
const joinSearchPages = (data: { pages: SearchPage[] }) => ({
  listings: joinPages(data),
  /** null: not known while the search engine is down. */
  total: data.pages[0]?.total ?? null,
});

const pagesOf = (filters: SearchFilters, locale: Locale) => ({
  queryFn: ({ pageParam, signal }: { pageParam: string | undefined; signal: AbortSignal }) =>
    api.request('GET /v1/listings', {
      query: {
        ...toApiQuery(filters),
        locale,
        cursor: pageParam,
        limit: PAGE_SIZE,
        fields: 'card',
      },
      signal,
    }),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page: SearchPage) => page.nextCursor ?? undefined,
  select: joinSearchPages,
});

/** Newest listings of a city. Only the first page is kept on the phone. */
export const feedQuery = (city: string, locale: Locale) =>
  infiniteQueryOptions({
    queryKey: ['feed', city, locale],
    ...pagesOf({ ...NO_FILTERS, city }, locale),
    meta: persisted,
  });

export const searchQuery = (filters: SearchFilters, locale: Locale) =>
  infiniteQueryOptions({
    queryKey: ['search', filters, locale],
    ...pagesOf(filters, locale),
    gcTime: 10 * MINUTE,
  });

/** How many results each choice would give. Apart from the results: most searches never need it. */
export const facetsQuery = (filters: SearchFilters, locale: Locale) =>
  queryOptions({
    queryKey: ['facets', filters, locale],
    queryFn: async ({ signal }) => {
      const { facets, total } = await api.request('GET /v1/listings', {
        query: { ...toApiQuery(filters), locale, facets: '1', limit: 1 },
        signal,
      });
      return { facets, total };
    },
    gcTime: 10 * MINUTE,
    // The sheet must not jump while the next numbers are on their way.
    placeholderData: keepPreviousData,
  });

/** Private, because it says whether this person saved it or blocked the seller. */
export const listingQuery = (id: string) =>
  queryOptions({
    queryKey: [PRIVATE, 'listing', id],
    queryFn: async ({ signal }) => {
      const load = (auth: boolean) =>
        api.request('GET /v1/listings/{id}', { path: { id }, auth, signal });
      try {
        return await load(true);
      } catch (error) {
        // The session has just ended. Everybody may read a listing.
        if (error instanceof ApiError && error.status === 401) return load(false);
        throw error;
      }
    },
    meta: { persist: 'favorites' },
  });

export const savedSearchesQuery = () =>
  queryOptions({
    queryKey: [PRIVATE, 'saved-searches'],
    queryFn: ({ signal }) => api.request('GET /v1/saved-searches', { signal }),
    meta: persisted,
  });

export const meQuery = () =>
  queryOptions({
    queryKey: [PRIVATE, 'account'],
    queryFn: ({ signal }) => api.request('GET /v1/me', { signal }),
    meta: persisted,
  });

const joinFavorites = (data: { pages: ResponseOf<'GET /v1/me/favorites'>[] }) => ({
  listings: joinPages(data),
});

export const favoritesQuery = (locale: Locale) =>
  infiniteQueryOptions({
    queryKey: [PRIVATE, 'favorites', locale],
    queryFn: ({ pageParam, signal }) =>
      api.request('GET /v1/me/favorites', {
        query: { cursor: pageParam, limit: PAGE_SIZE, locale },
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    select: joinFavorites,
    meta: persisted,
  });

const joinOwnListings = (data: { pages: ResponseOf<'GET /v1/me/listings'>[] }) => ({
  listings: joinPages(data),
});

/** What changes when a listing of this person is published, sold or deleted. */
export const refreshOwnListings = (client: QueryClient) =>
  Promise.all(
    [[PRIVATE, 'listings'], [PRIVATE, 'listing'], ['feed']].map((queryKey) =>
      client.invalidateQueries({ queryKey }),
    ),
  );

export const ownListingsQuery = (status: ListingStatus) =>
  infiniteQueryOptions({
    queryKey: [PRIVATE, 'listings', status],
    queryFn: ({ pageParam, signal }) =>
      api.request('GET /v1/me/listings', {
        query: { status, cursor: pageParam, limit: PAGE_SIZE },
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    select: joinOwnListings,
    meta: persisted,
  });

/** Is the API there? Never cached: an old answer would say nothing. */
export const healthQuery = () =>
  queryOptions({
    queryKey: ['health'],
    queryFn: ({ signal }) => api.request('GET /health/live', { auth: false, signal }),
    staleTime: 0,
    gcTime: 0,
  });
