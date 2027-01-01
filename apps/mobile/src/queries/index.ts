import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import type { Locale } from '@celis/i18n/locales';

import { api } from '../lib/api';
import { PRIVATE } from '../lib/query';

const DAY = 24 * 60 * 60 * 1000;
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

/** Newest listings of a city. Only the first page is kept on the phone. */
export const feedQuery = (city: string, locale: Locale) =>
  infiniteQueryOptions({
    queryKey: ['feed', city, locale],
    queryFn: ({ pageParam, signal }) =>
      api.request('GET /v1/listings', {
        query: { city, cursor: pageParam, limit: PAGE_SIZE, fields: 'card' },
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    meta: persisted,
  });

export const meQuery = () =>
  queryOptions({
    queryKey: [PRIVATE, 'account'],
    queryFn: ({ signal }) => api.request('GET /v1/me', { signal }),
    meta: persisted,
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
    meta: persisted,
  });

export const ownListingsQuery = () =>
  infiniteQueryOptions({
    queryKey: [PRIVATE, 'listings'],
    queryFn: ({ pageParam, signal }) =>
      api.request('GET /v1/me/listings', {
        query: { cursor: pageParam, limit: PAGE_SIZE },
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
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
