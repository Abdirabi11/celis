import { getTranslations } from 'next-intl/server';

import type { ListingCard, SearchFacets } from '@celis/contracts';
import { listingPath } from '@celis/contracts/listing-url';
import type { Locale } from '@celis/i18n';

import type { Card, CardPage } from '@/lib/card';
import { toApiQuery } from '@/lib/search-url';
import type { SearchFilters } from '@/lib/search-url';

import { createApi } from './api';
import { formatAge, formatPrice } from './format';
import { placeholderOf } from './placeholder';

export interface Results extends CardPage {
  /** null: not known, on later pages or while the search engine is down. */
  total: number | null;
  facets: SearchFacets | null;
}

interface Options {
  cursor?: string;
  facets?: boolean;
  limit?: number;
  /** Seconds that all visitors may see the same answer. Default: always ask. */
  keepFor?: number;
  /** X-Forwarded-For of the visitor, when one is waiting for this answer. */
  forwardedFor?: string | null;
}

/** One page of a search, ready to show. */
export async function findListings(
  locale: Locale,
  filters: SearchFilters,
  { cursor, facets = false, limit, keepFor, forwardedFor }: Options = {},
): Promise<Results> {
  const api = createApi({ keepFor, forwardedFor });
  const [t, results] = await Promise.all([
    getTranslations({ locale, namespace: 'browse' }),
    api.request('GET /v1/listings', {
      query: {
        ...toApiQuery(filters),
        locale,
        facets: facets ? '1' : '0',
        ...(cursor ? { cursor } : {}),
        ...(limit ? { limit } : {}),
      },
    }),
  ]);
  const context = { locale, free: t('free'), withCity: filters.city === null };
  return {
    cards: results.listings.map((listing) => toCard(listing, context)),
    nextCursor: results.nextCursor,
    total: results.total,
    facets: results.facets,
  };
}

export function toCard(
  listing: ListingCard,
  { locale, free, withCity }: { locale: Locale; free: string; withCity: boolean },
): Card {
  const { id, title, priceMinor, currency, city, district, image, blurhash, publishedAt } = listing;
  return {
    id,
    href: `/${locale}${listingPath(id, title)}`,
    title,
    price: priceMinor === 0 ? free : formatPrice(priceMinor, currency, locale),
    // On the pages of one city, its name says nothing new.
    place: [district, ...(withCity || !district ? [city] : [])].filter(Boolean).join(' · '),
    age: formatAge(new Date(publishedAt), locale),
    publishedAt,
    image,
    placeholder: placeholderOf(blurhash),
  };
}
