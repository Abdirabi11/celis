// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminCategory } from '@celis/contracts';

import { Toaster } from '@/components/ui/sonner';
import { makeAttribute, makeCategory, names } from '@/test/catalog';
import { uuid } from '@/test/moderation';

import { CatalogEditor } from './catalog-editor';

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
  refresh.mockReset();
});
const sent = () =>
  post.mock.calls.map(([path, init]) => [path, JSON.parse(init.body as string) as unknown]);
const refuse = (code: string, details: unknown, status = 409) => {
  post.mockResolvedValueOnce(Response.json({ error: { code, details } }, { status }));
};

const laptops = makeCategory({
  id: uuid(11),
  parentId: uuid(10),
  slug: 'laptops',
  names: names('Laptop', 'Laptops'),
  icon: 'laptop',
  listings: { total: 3, active: 2 },
  attributes: [
    makeAttribute({ categoryId: uuid(11) }),
    makeAttribute({ id: uuid(51), key: 'ram_gb', type: 'int', labels: names('RAM'), options: [] }),
  ],
});
const tree: AdminCategory[] = [
  makeCategory(),
  laptops,
  makeCategory({ id: uuid(12), parentId: uuid(10), slug: 'desktops', names: names('Desktop') }),
  makeCategory({ id: uuid(13), slug: 'books', names: names('Buugaag', 'Books'), isActive: false }),
];
const open = (category?: string) => {
  render(
    <>
      <CatalogEditor categories={tree} />
      <Toaster />
    </>,
  );
  const button = category && screen.getByRole('button', { name: new RegExp(`^${category}`) });
  return button ? userEvent.click(button) : Promise.resolve();
};
const press = (name: string, inside = screen.getByRole('dialog')) =>
  userEvent.click(within(inside).getByRole('button', { name }));
async function fill(element: HTMLElement, text: string) {
  await userEvent.clear(element);
  await userEvent.type(element, text);
}

describe('the tree', () => {
  it('shows every category, also those that are switched off', async () => {
    await open();
    const nav = screen.getByRole('navigation', { name: 'Categories' });
    expect(within(nav).getByRole('button', { name: /^Laptops\s*2 online/ })).toBeInTheDocument();
    // No English name: Somali, as in the apps.
    expect(within(nav).getByRole('button', { name: 'Desktop' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: /^Books\s*Off/ })).toBeInTheDocument();
  });

  it('moves a category among its siblings', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Move Laptops up' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Move Laptops down' }));
    expect(sent()).toEqual([
      ['/api/categories/order', { parentId: uuid(10), ids: [uuid(12), uuid(11)] }],
    ]);
    await waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
  });

  it('says so when a colleague changed the list, and loads it again', async () => {
    await open();
    refuse('CONFLICT', { reason: 'outdated' });
    await userEvent.click(screen.getByRole('button', { name: 'Move Laptops down' }));
    expect(await screen.findByText(/Somebody changed this list/)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });
});

describe('a category', () => {
  it('is saved with prices in cents', async () => {
    await open('Laptops');
    const form = screen.getByRole('form', { name: 'Laptops' });
    const field = (label: string | RegExp) => within(form).getByLabelText(label);
    await fill(field('Arabic'), 'حواسيب محمولة');
    await fill(field('Days online'), '45');
    await fill(field('Highest price (USD)'), '5,000.50');
    await userEvent.click(field('Listings need review'));
    await fill(field('Review from this price (USD)'), '300');
    await userEvent.selectOptions(field('Inside'), 'Main category');
    await press('Save', form);
    expect(sent()).toEqual([
      [
        `/api/categories/${uuid(11)}/update`,
        {
          names: names('Laptop', 'Laptops', 'حواسيب محمولة'),
          parentId: null,
          icon: 'laptop',
          isActive: true,
          requiresReview: true,
          reviewAbovePriceMinor: 30_000,
          maxPriceMinor: 500_050,
          listingTtlDays: 45,
        },
      ],
    ]);
    expect(await screen.findByText('Saved: Laptop')).toBeInTheDocument();
  });

  it('marks what is wrong and sends nothing', async () => {
    await open('Laptops');
    const form = screen.getByRole('form', { name: 'Laptops' });
    await userEvent.clear(within(form).getByLabelText('Somali'));
    await fill(within(form).getByLabelText('Days online'), '0');
    await fill(within(form).getByLabelText('Highest price (USD)'), 'a lot');
    await press('Save', form);
    for (const label of ['Somali', 'Days online', 'Highest price (USD)']) {
      expect(within(form).getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
    }
    expect(within(form).getByLabelText('English')).toHaveAttribute('aria-invalid', 'false');
    expect(post).not.toHaveBeenCalled();
  });

  it('is new with an address made from its name', async () => {
    post.mockResolvedValue(Response.json(makeCategory({ id: uuid(20) }), { status: 201 }));
    await open('Computers');
    await userEvent.click(screen.getByRole('button', { name: 'New subcategory' }));
    const form = screen.getByRole('form', { name: 'New category' });
    await userEvent.type(within(form).getByLabelText('Somali'), 'Khadadka');
    await userEvent.type(within(form).getByLabelText('English'), 'Cables & chargers');
    await userEvent.tab();
    expect(within(form).getByLabelText('Address name')).toHaveValue('khadadka');
    await fill(within(form).getByLabelText('Address name'), 'cables');
    await press('Save', form);
    expect(sent()).toMatchObject([
      ['/api/categories', { slug: 'cables', parentId: uuid(10), listingTtlDays: 30 }],
    ]);
  });

  it('cannot be deleted while it has listings', async () => {
    await open('Laptops');
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    refuse('CONFLICT', { reason: 'has_listings', listings: 3 });
    await press('Delete');
    expect(await screen.findByText(/It has listings/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a field of the posting form', () => {
  it('is added, with a preview that checks like the apps', async () => {
    await open('Laptops');
    await userEvent.click(screen.getByRole('button', { name: 'Add a field' }));
    const dialog = screen.getByRole('dialog', { name: 'New field' });
    const field = (label: string) => within(dialog).getByLabelText(label);
    await userEvent.type(field('Somali'), 'Cabbirka shaashadda');
    await userEvent.type(field('English'), 'Screen size');
    await userEvent.selectOptions(field('Type'), 'Number');
    await fill(field('Key'), 'screen_in');
    await userEvent.type(field('Smallest value'), '7');
    await userEvent.type(field('Largest value'), '20');
    await userEvent.type(field('Unit'), 'in');
    await userEvent.click(field('Required'));
    await userEvent.click(field('Search filter'));

    const preview = within(within(dialog).getByRole('region', { name: 'Preview' }));
    expect(preview.getByRole('status')).toHaveTextContent('Fill this in.');
    const input = preview.getByLabelText('Screen size (in) *');
    await userEvent.type(input, '25');
    expect(preview.getByRole('status')).toHaveTextContent('20 or less.');
    await fill(input, '15.6');
    expect(preview.getByRole('status')).toHaveTextContent('Accepted');
    await userEvent.selectOptions(preview.getByLabelText('Language of the preview'), 'Somali');
    expect(preview.getByLabelText('Cabbirka shaashadda (in) *')).toBeInTheDocument();

    await press('Save');
    expect(sent()).toEqual([
      [
        `/api/categories/${uuid(11)}/attributes`,
        {
          key: 'screen_in',
          type: 'decimal',
          labels: names('Cabbirka shaashadda', 'Screen size'),
          required: true,
          filterable: true,
          unit: 'in',
          validation: { min: 7, max: 20 },
          options: [],
        },
      ],
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('with choices: added, ordered and previewed', async () => {
    await open('Laptops');
    await userEvent.click(screen.getByRole('button', { name: 'Add a field' }));
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Somali'), 'Xaalad');
    await press('Save');
    // The first choice is still empty.
    expect(dialog.getByLabelText('Choice 1 in Somali')).toHaveAttribute('aria-invalid', 'true');
    expect(post).not.toHaveBeenCalled();

    await userEvent.type(dialog.getByLabelText('Choice 1 in Somali'), 'Cusub');
    await userEvent.click(dialog.getByRole('button', { name: 'Add a choice' }));
    await userEvent.type(dialog.getByLabelText('Choice 2 in Somali'), 'Duug ah');
    await userEvent.tab();
    expect(dialog.getByLabelText('Key of choice 2')).toHaveValue('duug_ah');
    await userEvent.click(dialog.getByRole('button', { name: 'Move choice 2 up' }));
    await userEvent.selectOptions(dialog.getByLabelText('Xaalad'), 'Duug ah');
    expect(dialog.getByRole('status')).toHaveTextContent('Accepted');
    await press('Save');
    expect(sent()).toMatchObject([
      [
        `/api/categories/${uuid(11)}/attributes`,
        { key: 'xaalad', type: 'enum', options: [{ value: 'duug_ah' }, { value: 'cusub' }] },
      ],
    ]);
  });

  it('keeps key and type, and warns before a used choice goes away', async () => {
    await open('Laptops');
    await userEvent.click(screen.getByRole('button', { name: 'Edit: Color' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Edit Color' }));
    expect(dialog.getByLabelText('Key')).toBeDisabled();
    expect(dialog.getByLabelText('Type')).toBeDisabled();
    expect(dialog.getByLabelText('Key of choice 1')).toBeDisabled();
    await userEvent.click(dialog.getByRole('button', { name: 'Remove choice 1' }));
    refuse('ATTRIBUTE_IN_USE', {
      isRequired: false,
      listings: 4,
      activeListings: 2,
      savedSearches: 1,
    });
    await press('Save');
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      '4 listings have it, 2 of them online',
    );
    await press('Save anyway');
    expect(sent().map(([, body]) => (body as { acknowledged?: boolean }).acknowledged)).toEqual([
      undefined,
      true,
    ]);
  });

  it('is removed only after the numbers were seen', async () => {
    await open('Laptops');
    await userEvent.click(screen.getByRole('button', { name: 'Delete: RAM' }));
    refuse('ATTRIBUTE_IN_USE', {
      isRequired: true,
      listings: 0,
      activeListings: 0,
      savedSearches: 2,
    });
    await press('Delete');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('It is required');
    expect(alert).toHaveTextContent('2 saved searches');
    expect(alert).not.toHaveTextContent('listings have it');
    await press('Remove anyway');
    expect(sent()).toEqual([
      [`/api/attributes/${uuid(51)}/delete`, { acknowledged: 'false' }],
      [`/api/attributes/${uuid(51)}/delete`, { acknowledged: 'true' }],
    ]);
    expect(await screen.findByText('Deleted: RAM')).toBeInTheDocument();
  });
});
