import type { SearchFacets } from '@celis/contracts';

import { encodeCursor } from './cursor.js';

import type { CursorPosition } from './cursor.js';
import type { ResolvedSearch } from './resolve-search.js';

/** One result, the same from both search engines. */
export interface SearchHit {
  id: string;
  title: string;
  priceMinor: number;
  currency: string;
  cityId: string;
  districtId: string | null;
  image: string | null;
  blurhash: string | null;
  publishedAt: number;
  rankAt: number;
}

export interface SearchPage {
  hits: SearchHit[];
  nextCursor: string | null;
  total: number | null;
  facets: SearchFacets | null;
}

/** Cuts the extra hit that was fetched to know whether there is a next page. */
export function cutPage(
  search: ResolvedSearch,
  hits: SearchHit[],
  now: number,
): Pick<SearchPage, 'hits' | 'nextCursor'> {
  const page = hits.slice(0, search.limit);
  const last = page.at(-1);
  if (hits.length <= search.limit || !last) return { hits: page, nextCursor: null };
  return {
    hits: page,
    nextCursor: encodeCursor(search.fingerprint, positionAfter(search, last, now)),
  };
}

function positionAfter(search: ResolvedSearch, last: SearchHit, now: number): CursorPosition {
  switch (search.sort) {
    case 'newest':
      return { k: last.rankAt, id: last.id };
    case 'price_asc':
    case 'price_desc':
      return { k: last.priceMinor, id: last.id };
    case 'relevance': {
      const { offset, onlineAt } = relevancePosition(search, now);
      return { o: offset + search.limit, t: onlineAt };
    }
  }
}

/** Listings newer than the first page stay out, or they would push others onto the next page. */
export function relevancePosition(
  { after }: Pick<ResolvedSearch, 'after'>,
  now: number,
): { offset: number; onlineAt: number } {
  return after && 'o' in after
    ? { offset: after.o, onlineAt: after.t }
    : { offset: 0, onlineAt: now };
}
