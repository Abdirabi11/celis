// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ModerationCase } from '@celis/contracts';

import { Toaster } from '@/components/ui/sonner';
import type { ReviewView } from '@/lib/review';
import { makeCase, makeReview, uuid } from '@/test/moderation';

import { QueueWorkspace } from './queue-workspace';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const fetchMock = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
/** Answers by the start of "METHOD path"; the latest one that fits wins. */
let answers: [string, () => Response | Promise<Response>][];
const reviews = new Map<string, ReviewView>();
const refuse = (status: number, code: string) => () =>
  Response.json({ error: { code } }, { status });

beforeEach(() => {
  reviews.clear();
  answers = [];
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.setPointerCapture = vi.fn();
  window.history.replaceState(null, '', '/queue');
  fetchMock.mockImplementation(async (path, init) => {
    const request = `${init?.method ?? 'GET'} ${path}`;
    const own = answers.findLast(([start]) => request.startsWith(start));
    if (own) return own[1]();
    const id = /\/api\/listings\/([^/]+)\/review/.exec(path)?.[1];
    if (id) return Response.json(reviews.get(id) ?? makeReview(Number(id.slice(-3)) - 100));
    if (path.endsWith('/claim')) return Response.json({ until: '2026-12-30T09:00:00.000Z' });
    if (path.endsWith('/decision')) {
      return Response.json({
        caseId: uuid(1),
        listingStatus: 'active',
        seller: { id: uuid(900), status: 'active', strikes: 1 },
      });
    }
    return new Response(null, { status: 204 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const sent = (end: string) =>
  fetchMock.mock.calls
    .filter(([path]) => path.endsWith(end))
    .map(([path, init]) => ({
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    }));

function open(cases: ModerationCase[], total = cases.length) {
  render(
    <>
      <QueueWorkspace
        initial={{ cases, total, nextCursor: null }}
        filters=""
        names={{ cities: {}, categories: {} }}
        initialCaseId={null}
        now={Date.parse('2026-12-30T08:40:00Z')}
      />
      <Toaster />
    </>,
  );
}
const threeCases = () => [makeCase(1), makeCase(2), makeCase(3)];
const title = () => screen.getByRole('heading', { level: 2 }).textContent;
const isReady = (name = 'Approve') =>
  waitFor(() => {
    expect(screen.getByRole('button', { name: new RegExp(name) })).toBeEnabled();
  });
const press = (keys: string) => userEvent.keyboard(keys);

describe('the list', () => {
  it('moves with J and K and opens with Enter', async () => {
    open(threeCases());
    const current = () => document.querySelector('tr[aria-current]')?.textContent;
    expect(current()).toContain('Phone 1');
    await press('k');
    expect(current()).toContain('Phone 1');
    await press('jjj');
    expect(current()).toContain('Phone 3');
    await press('K{Enter}');
    expect(title()).toBe('Phone 2');
    expect(window.location.search).toBe(`?case=${uuid(2)}`);
    await press('{Escape}');
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('shows the keys with "?", and ignores the others meanwhile', async () => {
    open(threeCases());
    await press('?');
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    await press('j');
    await press('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('tr[aria-current]')).toHaveTextContent('Phone 1');
  });

  it('keeps the count up to date', async () => {
    vi.useFakeTimers();
    answers.push(['GET /api/queue/count', () => Response.json({ total: 12 })]);
    open(threeCases(), 3);
    expect(screen.getByTestId('queue-count')).toHaveTextContent('3 waiting');
    answers.push([
      'GET /api/queue?',
      () => Response.json({ cases: [makeCase(3), makeCase(4)], total: 12, nextCursor: null }),
    ]);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.getByTestId('queue-count')).toHaveTextContent('12 waiting');
    expect(screen.getAllByRole('row')).toHaveLength(1 + 4);
  });
});

describe('an open case', () => {
  it('is reserved, and given back when skipped', async () => {
    open(threeCases());
    await press('{Enter}');
    await isReady();
    expect(screen.getByText(/Reserved for you until/)).toBeInTheDocument();
    await press('j');
    await waitFor(() => {
      expect(sent('/release').map(({ path }) => path)).toEqual([`/api/cases/${uuid(1)}/release`]);
    });
    expect(sent('/claim')).toHaveLength(2);
  });

  it('A approves, goes on at once and confirms with the audit log', async () => {
    open(threeCases());
    await press('{Enter}');
    await isReady();
    await press('a');
    expect(title()).toBe('Phone 2');
    expect(screen.getByTestId('queue-count')).toHaveTextContent('2 waiting');
    expect(await screen.findByText('Approved: Phone 1')).toBeInTheDocument();
    expect(screen.getByText('Recorded in the audit log.')).toBeInTheDocument();
    expect(sent('/decision')).toEqual([
      { path: `/api/listings/${uuid(101)}/decision`, body: { decision: 'approve' } },
    ]);
    // The API closed the case; there is nothing to give back.
    expect(sent('/release')).toEqual([]);
  });

  it('ignores keys until it is reserved and loaded, and keys held down', async () => {
    let claimed!: (response: Response) => void;
    answers.push([
      `POST /api/cases/${uuid(1)}/claim`,
      () => new Promise((resolve) => (claimed = resolve)),
    ]);
    open(threeCases());
    await press('{Enter}');
    await screen.findByText('Used for a year');
    await press('a');
    act(() => {
      claimed(Response.json({ until: '2026-12-30T09:00:00.000Z' }));
    });
    await isReady();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', repeat: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true }));
    });
    expect(sent('/decision')).toEqual([]);
    expect(title()).toBe('Phone 1');
  });

  it('comes back when the API refuses the decision', async () => {
    answers.push([
      `POST /api/listings/${uuid(101)}/decision`,
      refuse(409, 'LISTING_STATE_INVALID'),
    ]);
    open(threeCases());
    await press('{Enter}');
    await isReady();
    await press('a');
    expect(await screen.findByText('Not saved: Phone 1')).toBeInTheDocument();
    expect(screen.queryByText('Recorded in the audit log.')).toBeNull();
    expect(screen.getByTestId('queue-count')).toHaveTextContent('3 waiting');
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(title()).toBe('Phone 1');
  });

  it('cannot be decided while a colleague has it', async () => {
    answers.push([`POST /api/cases/${uuid(1)}/claim`, refuse(409, 'CASE_CLAIMED')]);
    const claim = {
      moderatorId: uuid(5),
      moderatorName: 'Hodan',
      until: '2026-12-30T08:45:00.000Z',
    };
    open([makeCase(1, { claim }), makeCase(2)]);
    await press('{Enter}');
    expect(await screen.findByText(/With Hodan until/)).toBeInTheDocument();
    await screen.findByText('Used for a year');
    await press('a');
    expect(sent('/decision')).toEqual([]);
    expect(screen.getByRole('button', { name: /Approve/ })).toBeDisabled();
  });

  it('leaves the list when somebody else has decided it', async () => {
    answers.push([`POST /api/cases/${uuid(1)}/claim`, refuse(409, 'CONFLICT')]);
    open(threeCases());
    await press('{Enter}');
    await waitFor(() => {
      expect(title()).toBe('Phone 2');
    });
    expect(screen.getByText('This case was decided in the meantime.')).toBeInTheDocument();
  });

  it('about a profile is closed with a note', async () => {
    open([makeCase(1, { targetType: 'user', targetId: uuid(900), listing: null }), makeCase(2)]);
    await press('{Enter}');
    await isReady('Nothing wrong');
    await press('a');
    await press('Looks fine{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(sent('/close')).toEqual([
        { path: `/api/cases/${uuid(1)}/close`, body: { note: 'Looks fine' } },
      ]);
    });
  });

  it('about an appeal is answered as an appeal', async () => {
    const appeal = { id: uuid(70), message: 'It is mine!', isOwnDecision: false, decision: null };
    open([makeCase(1, { source: 'appeal', appeal })]);
    await press('{Enter}');
    expect(await screen.findByText('It is mine!')).toBeInTheDocument();
    await isReady('Accept');
    await press('x');
    expect(screen.queryByRole('dialog')).toBeNull();
    await press('r');
    await press('Same photo{Control>}{Enter}{/Control}');
    expect(await screen.findByText('Appeal rejected')).toBeInTheDocument();
    expect(sent('/decision')).toEqual([
      {
        path: `/api/appeals/${uuid(70)}/decision`,
        body: { decision: 'reject', note: 'Same photo' },
      },
    ]);
  });
});

describe('the decision dialog', () => {
  const openDialog = async (key: 'r' | 'x') => {
    open(threeCases());
    await press('{Enter}');
    await isReady();
    await press(key);
    return screen.getByRole('dialog');
  };

  it('R, a number and Enter reject with that reason', async () => {
    const dialog = await openDialog('r');
    expect(within(dialog).getByText(/Choose a reason to see/)).toBeInTheDocument();
    await press('5{Enter}');
    expect(await screen.findByText('Rejected: Phone 1')).toBeInTheDocument();
    expect(sent('/decision')[0]?.body).toEqual({ decision: 'reject', reasonCode: 'poor_photos' });
    expect(title()).toBe('Phone 2');
  });

  it('needs a reason', async () => {
    const dialog = await openDialog('r');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Choose a reason.');
    expect(sent('/decision')).toEqual([]);
  });

  it('needs a note for "other"; digits in the note are only text', async () => {
    const dialog = await openDialog('r');
    await press('0{Enter}');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Write a note.');
    await press('Seen 3 times{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(sent('/decision')[0]?.body).toEqual({
        decision: 'reject',
        reasonCode: 'other',
        note: 'Seen 3 times',
      });
    });
  });

  it('shows the message in the language of the seller', async () => {
    reviews.set(uuid(101), makeReview(1, { seller: { locale: 'ar' } }));
    await openDialog('r');
    await press('1');
    const message = screen.getByTestId('seller-message');
    expect(message).toHaveAttribute('lang', 'ar');
    expect(message).toHaveAttribute('dir', 'rtl');
    expect(message).toHaveTextContent('Phone 1');
  });

  it.each([
    [0, /strike 1 of 3/],
    [1, /cannot post for 7 days/],
    [2, /banned for good/],
  ])('says what removing does after %i strikes', async (strikes, text) => {
    reviews.set(uuid(101), makeReview(1, { seller: { strikes } }));
    expect(await openDialog('x')).toHaveTextContent(text);
  });

  it('knows the strike that this seller got a moment ago', async () => {
    await openDialog('x');
    await press('1{Enter}');
    expect(await screen.findByText('Removed: Phone 1')).toBeInTheDocument();
    await isReady();
    await press('x');
    // The listing was loaded before the first decision.
    expect(screen.getByRole('dialog')).toHaveTextContent('strike 2 of 3');
  });

  it('closes with Escape and decides nothing', async () => {
    await openDialog('x');
    await press('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(title()).toBe('Phone 1');
    expect(sent('/decision')).toEqual([]);
  });
});

describe('the review', () => {
  it('marks banned terms, and says that contact details were removed', async () => {
    const view = makeReview(1, {
      terms: [{ field: 'description', start: 0, end: 4, pattern: 'used', action: 'block' }],
    });
    view.listing.owner = {
      rejectionReason: null,
      contactInfoRemoved: true,
      expiresAt: null,
      renewalsLeft: 3,
      nextBumpAt: null,
    };
    reviews.set(uuid(101), view);
    open(threeCases());
    await press('{Enter}');
    const mark = await screen.findByText('Used');
    expect(mark.tagName).toBe('MARK');
    expect(mark).toHaveAttribute('title', 'Banned word: used');
    expect(screen.getByText(/Contact details were removed/)).toBeInTheDocument();
  });

  it('compares the price with the category', async () => {
    const priceRange = { count: 40, lowMinor: 20_000, medianMinor: 30_000, highMinor: 50_000 };
    reviews.set(uuid(101), makeReview(1, { priceRange }));
    open(threeCases());
    await press('{Enter}');
    expect(await screen.findByTestId('price-check')).toHaveTextContent('Below usual');
  });
});
