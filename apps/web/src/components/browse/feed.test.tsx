// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Card } from '@/lib/card';

import { Feed } from './feed';

const fetchPage = vi.fn<(url: string) => Promise<Response>>();
/** Tells the feed that its end is on the screen. */
let reachEnd: (() => void) | undefined;
beforeEach(() => {
  vi.stubGlobal('fetch', fetchPage);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
        reachEnd = () => {
          notify([{ isIntersecting: true }]);
        };
      }
      observe() {
        /* Only when the test says so. */
      }
      disconnect() {
        reachEnd = undefined;
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchPage.mockReset();
});

const card = (id: string): Card => ({
  id,
  href: `/en/listings/${id}`,
  title: `Listing ${id}`,
  price: '$5',
  place: 'Hodan',
  age: 'today',
  publishedAt: '2026-12-30T00:00:00.000Z',
  image: null,
  placeholder: null,
});
const texts = { more: 'More', loading: 'Loading', failed: 'Failed', showPhoto: 'Show' };
const open = (query: string, first = { cards: [card('a')], nextCursor: 'c1' as string | null }) =>
  render(<Feed first={first} query={query} moreHref="/more" texts={texts} />);
const answer = (ids: string[], nextCursor: string | null) => {
  fetchPage.mockResolvedValueOnce(Response.json({ cards: ids.map(card), nextCursor }));
};
const shown = () => screen.getAllByRole('link').map((link) => link.textContent);
const scroll = () =>
  act(async () => {
    reachEnd?.();
    await Promise.resolve();
  });

it('adds pages, each listing once, and stops at the end', async () => {
  open('q=1');
  answer(['a', 'b'], 'c2');
  await scroll();
  await screen.findByText('Listing b');
  expect(fetchPage).toHaveBeenCalledWith('/api/listings?q=1&cursor=c1');
  answer(['c'], null);
  await scroll();
  await screen.findByText('Listing c');
  expect(shown()).toEqual(['Listing a', 'Listing b', 'Listing c']);
  expect(screen.queryByRole('button')).toBeNull();
  expect(reachEnd).toBeUndefined();
});

it('asks before the fifth page', async () => {
  open('q=2');
  for (const n of [2, 3, 4]) {
    answer([String(n)], `c${String(n)}`);
    await scroll();
    await screen.findByText(`Listing ${String(n)}`);
  }
  expect(reachEnd).toBeUndefined();
  answer(['5'], null);
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  expect(await screen.findByText('Listing 5')).toBeInTheDocument();
});

it('after a failure, tries again only when asked', async () => {
  open('q=3');
  fetchPage.mockRejectedValueOnce(new TypeError('offline'));
  await scroll();
  expect(await screen.findByText('Failed')).toBeInTheDocument();
  expect(reachEnd).toBeUndefined();
  answer(['b'], null);
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  await screen.findByText('Listing b');
  expect(screen.queryByText('Failed')).toBeNull();
});

it('coming back shows what was loaded, for the same search only', async () => {
  const { unmount } = open('q=4');
  answer(['b'], 'c2');
  await scroll();
  await screen.findByText('Listing b');
  unmount();
  open('q=4').unmount();
  open('q=5');
  expect(shown()).toEqual(['Listing a']);
  open('q=4');
  expect(shown()).toEqual(['Listing a', 'Listing a', 'Listing b']);
});
