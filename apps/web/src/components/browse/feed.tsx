'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { Button, buttonClass, FormError } from '@/components/ui';
import type { Card, CardPage } from '@/lib/card';

import { ListingCard } from './listing-card';

/** After so many pages people have to ask, so that the end of the page and a data bundle survive. */
const PAGES_WITHOUT_ASKING = 4;

export interface FeedTexts {
  more: string;
  loading: string;
  failed: string;
  showPhoto: string;
}

/** What was loaded last, for coming back from a listing: the browser then finds its old place. */
let kept: { key: string; page: CardPage } | undefined;

export function Feed({
  first,
  query,
  moreHref,
  texts,
  titleAs,
}: {
  first: CardPage;
  /** Of the route handler /api/listings, without a cursor. */
  query: string;
  /** The next page as a page of its own, for browsers without scripts. */
  moreHref: string;
  texts: FeedTexts;
  titleAs?: 'h2' | 'h3' | undefined;
}) {
  const key = `${query} ${first.cards[0]?.id ?? ''}`;
  const [page, setPage] = useState(() => (kept?.key === key ? kept.page : first));
  const [state, setState] = useState<'ready' | 'loading' | 'failed'>('ready');
  const [pagesLoaded, setPagesLoaded] = useState(1);
  const end = useRef<HTMLDivElement>(null);
  const isLoading = useRef(false);
  const { cards, nextCursor } = page;

  const loadMore = useCallback(async () => {
    if (nextCursor === null || isLoading.current) return;
    isLoading.current = true;
    setState('loading');
    try {
      const response = await fetch(`/api/listings?${query}&cursor=${nextCursor}`);
      if (!response.ok) throw new Error(String(response.status));
      const more = (await response.json()) as CardPage;
      const known = new Set(cards.map(({ id }) => id));
      const next = {
        // A listing that moved in the meantime can come twice.
        cards: [...cards, ...more.cards.filter(({ id }) => !known.has(id))],
        nextCursor: more.nextCursor,
      };
      kept = { key, page: next };
      setPage(next);
      setPagesLoaded((count) => count + 1);
      setState('ready');
    } catch {
      setState('failed');
    } finally {
      isLoading.current = false;
    }
  }, [cards, key, nextCursor, query]);

  const loadsItself =
    state === 'ready' && nextCursor !== null && pagesLoaded < PAGES_WITHOUT_ASKING;
  useEffect(() => {
    if (!loadsItself || !end.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) void loadMore();
      },
      { rootMargin: '300px' },
    );
    observer.observe(end.current);
    return () => {
      observer.disconnect();
    };
  }, [loadsItself, loadMore]);

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="feed">
        {cards.map((card: Card) => (
          <li key={card.id}>
            <ListingCard card={card} showPhoto={texts.showPhoto} titleAs={titleAs} />
          </li>
        ))}
      </ul>
      <div ref={end} className="mt-4 flex flex-col items-center gap-2">
        <FormError text={state === 'failed' ? texts.failed : null} />
        {nextCursor !== null && (
          <>
            <Button
              variant="outline"
              disabled={state === 'loading'}
              onClick={() => void loadMore()}
              className="noscript:hidden"
            >
              {state === 'loading' ? texts.loading : texts.more}
            </Button>
            <noscript>
              <a href={moreHref} className={buttonClass('outline')}>
                {texts.more}
              </a>
            </noscript>
          </>
        )}
      </div>
    </div>
  );
}
