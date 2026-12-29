import { buildSynonyms } from './synonyms.js';

import type { ListingDocument } from '../listing-document.js';
import type { Settings } from 'meilisearch';

/** Relevance pages end here. The other sorts have no limit: they do not use offsets. */
export const MAX_RELEVANCE_RESULTS = 1000;

/** Every field name is checked against the document. */
const name = <T extends keyof ListingDocument>(field: T): T => field;

/**
 * True for an index from before a new filterable field. Its documents do not
 * have the field either, so new settings are not enough: it must be rebuilt.
 */
export function lacksFields(live: Pick<Settings, 'filterableAttributes'>): boolean {
  const fields = new Set((live.filterableAttributes ?? []).filter((f) => typeof f === 'string'));
  return (listingIndexSettings().filterableAttributes ?? []).some(
    (field) => typeof field === 'string' && !fields.has(field),
  );
}

/** Settings of the "listings" index. Applied by the worker at start and by search:reindex. */
export function listingIndexSettings(): Settings {
  return {
    // Order = importance.
    searchableAttributes: [name('title'), name('description'), name('category_names')],
    filterableAttributes: [
      name('id'),
      name('status'),
      name('expires_at'),
      name('category_ids'),
      name('city_id'),
      name('district_id'),
      name('seller_id'),
      name('price_minor'),
      name('condition'),
      name('published_at'),
      name('bumped_at'),
      name('rank_at'),
      // New category attributes need no change here.
      {
        attributePatterns: ['attr_*'],
        features: { facetSearch: false, filter: { equality: true, comparison: true } },
      },
    ],
    sortableAttributes: [
      name('id'),
      name('published_at'),
      name('bumped_at'),
      name('rank_at'),
      name('price_minor'),
    ],
    // "sort" first: "cheapest" must mean cheapest. Without a sort it does nothing.
    rankingRules: [
      'sort',
      'words',
      'typo',
      'proximity',
      'attribute',
      'exactness',
      `${name('rank_at')}:desc`,
    ],
    // "iPhone 13" must not find "iPhone 14".
    typoTolerance: { enabled: true, disableOnNumbers: true },
    // Arabic "the". Meilisearch cuts it off the noun and would treat it as a word of
    // its own, which nearly every Arabic text contains.
    stopWords: ['ال'],
    synonyms: buildSynonyms(),
    faceting: { maxValuesPerFacet: 200 },
    pagination: { maxTotalHits: MAX_RELEVANCE_RESULTS },
  };
}
