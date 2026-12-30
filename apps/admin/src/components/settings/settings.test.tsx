// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminRegion, BannedTerm } from '@celis/contracts';

import { Toaster } from '@/components/ui/sonner';
import { uuid } from '@/test/moderation';

import { LocationsEditor } from './locations-editor';
import { TermTest } from './term-test';
import { TermsEditor } from './terms-editor';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const post = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
beforeEach(() => {
  vi.stubGlobal('fetch', post);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
  Element.prototype.setPointerCapture = vi.fn();
  post.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  post.mockReset();
});
const sent = () =>
  post.mock.calls.map(([path, init]) => [path, JSON.parse(init.body as string) as unknown]);
const dialog = () => within(screen.getByRole('dialog'));
const press = (name: string) => userEvent.click(dialog().getByRole('button', { name }));

describe('LocationsEditor', () => {
  const placeNames = (en: string) => ({ so: `${en} so`, en, ar: `${en} ar` });
  const regions: AdminRegion[] = [
    {
      id: uuid(1),
      slug: 'banadir',
      names: placeNames('Banadir'),
      cities: [
        {
          id: uuid(2),
          regionId: uuid(1),
          slug: 'mogadishu',
          names: placeNames('Mogadishu'),
          center: { lat: 2.04, lng: 45.34 },
          isLaunchCity: true,
          listings: 12,
          districts: [
            {
              id: uuid(3),
              cityId: uuid(2),
              slug: 'hodan',
              names: placeNames('Hodan'),
              center: null,
              listings: 4,
            },
          ],
        },
      ],
    },
  ];
  const open = () =>
    render(
      <>
        <LocationsEditor regions={regions} />
        <Toaster />
      </>,
    );

  it('closes a city only after asking', async () => {
    open();
    const launch = screen.getByRole('switch', { name: 'Open for listings: Mogadishu' });
    expect(launch).toBeChecked();
    await userEvent.click(launch);
    expect(post).not.toHaveBeenCalled();
    expect(dialog().getByText(/Listings that are online stay/)).toBeInTheDocument();
    await press('Close');
    expect(sent()).toEqual([[`/api/cities/${uuid(2)}/update`, { isLaunchCity: false }]]);
    expect(await screen.findByText('Closed: Mogadishu')).toBeInTheDocument();
  });

  it('adds a district with all names, and a whole centre or none', async () => {
    open();
    await userEvent.click(screen.getByRole('button', { name: 'New district', hidden: true }));
    await userEvent.type(dialog().getByLabelText('Somali'), 'Kaxda');
    await userEvent.type(dialog().getByLabelText('Latitude'), '2.05');
    await press('Save');
    expect(dialog().getByLabelText('English')).toHaveAttribute('aria-invalid', 'true');
    expect(dialog().getByLabelText('Longitude')).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();
    await userEvent.type(dialog().getByLabelText('English'), 'Kahda');
    await userEvent.type(dialog().getByLabelText('Arabic'), 'كحدا');
    await userEvent.type(dialog().getByLabelText('Longitude'), '45.28');
    await press('Save');
    expect(sent()).toEqual([
      [
        '/api/districts',
        {
          cityId: uuid(2),
          slug: 'kaxda',
          names: { so: 'Kaxda', en: 'Kahda', ar: 'كحدا' },
          center: { lat: 2.05, lng: 45.28 },
        },
      ],
    ]);
  });

  it('explains why a place stays', async () => {
    post.mockResolvedValue(
      Response.json(
        { error: { code: 'CONFLICT', details: { reason: 'in_use', listings: 4 } } },
        { status: 409 },
      ),
    );
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Delete: Hodan', hidden: true }));
    await press('Delete');
    expect(await screen.findByText(/Listings or users have this place/)).toBeInTheDocument();
  });
});

describe('banned terms', () => {
  const term: BannedTerm = {
    id: uuid(5),
    locale: 'en',
    kind: 'literal',
    pattern: 'snake oil',
    action: 'block',
    updatedAt: '2027-01-31T10:00:00.000Z',
  };
  const found = (text: string, matches: object[]) => {
    post.mockResolvedValueOnce(Response.json({ text, matches }));
  };

  it('moderators read, seniors change', async () => {
    const { rerender } = render(<TermsEditor terms={[term]} locale="en" canEdit={false} />);
    expect(screen.getByText('snake oil')).toBeInTheDocument();
    expect(screen.getByText('Reject the listing')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<TermsEditor terms={[term]} locale="en" canEdit />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete: snake oil' }));
    await press('Delete');
    expect(sent()).toEqual([[`/api/banned-terms/${uuid(5)}/delete`, {}]]);
  });

  it('a new one can be tried before it is saved', async () => {
    render(<TermsEditor terms={[]} locale="ar" canEdit />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a term' }));
    expect(dialog().getByLabelText('Language')).toHaveValue('ar');
    await userEvent.type(dialog().getByLabelText('Term'), 'blorbs?');
    await userEvent.selectOptions(dialog().getByLabelText('Matches'), 'A pattern');
    await userEvent.selectOptions(dialog().getByLabelText('What happens'), 'Reject the listing');
    await userEvent.type(dialog().getByLabelText('Sample text'), 'My blorb');
    found('My blorb', [{ start: 3, end: 8, kind: 'regex', pattern: 'blorbs?', action: null }]);
    await press('Test');
    expect(await dialog().findByText(/This listing would be rejected/)).toBeInTheDocument();
    expect(dialog().getByText('blorb').tagName).toBe('MARK');

    // The answer was about another pattern.
    await userEvent.type(dialog().getByLabelText('Term'), 'x');
    expect(dialog().queryByText(/would be rejected/)).not.toBeInTheDocument();

    // The API knows which patterns are too slow.
    post.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'VALIDATION_FAILED', details: [{ path: 'pattern' }] } },
        { status: 400 },
      ),
    );
    await press('Save');
    await vi.waitFor(() => {
      expect(dialog().getByLabelText('Term')).toHaveAttribute('aria-invalid', 'true');
    });
    expect(sent()).toEqual([
      ['/api/banned-terms/test', { text: 'My blorb', term: { kind: 'regex', pattern: 'blorbs?' } }],
      ['/api/banned-terms', { locale: 'ar', kind: 'regex', pattern: 'blorbs?x', action: 'block' }],
    ]);
  });

  it('the test box says when nothing matches', async () => {
    render(<TermTest />);
    await userEvent.type(screen.getByLabelText('Sample text'), 'A table');
    found('A table', []);
    await userEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(await screen.findByText('No match.')).toBeInTheDocument();
    expect(sent()).toEqual([['/api/banned-terms/test', { text: 'A table' }]]);
  });
});
