import { getLocale, getTranslations } from 'next-intl/server';

import type { CardPage } from '@/lib/card';
import { toSearchParams } from '@/lib/search-url';
import type { SearchFilters } from '@/lib/search-url';

import { Feed } from './feed';

/** The first page of a search, drawn on the server; the browser loads the others. */
export async function ListingFeed({
  first,
  filters,
  titleAs,
}: {
  first: CardPage;
  filters: SearchFilters;
  /** See ListingCard. */
  titleAs?: 'h2' | 'h3';
}) {
  const locale = await getLocale();
  const [t, common] = await Promise.all([getTranslations('browse'), getTranslations('common')]);
  const params = toSearchParams(filters);
  const more = new URLSearchParams(params);
  if (first.nextCursor !== null) more.set('cursor', first.nextCursor);
  params.set('locale', locale);
  const query = params.toString();
  return (
    <Feed
      // Another search starts from the top.
      key={query}
      first={{ cards: first.cards, nextCursor: first.nextCursor }}
      query={query}
      titleAs={titleAs}
      moreHref={`/${locale}/search?${more.toString()}`}
      texts={{
        more: t('more'),
        loading: common('loading'),
        failed: t('moreFailed'),
        showPhoto: t('showPhoto'),
      }}
    />
  );
}
