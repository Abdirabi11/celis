import { expect, test } from '@playwright/test';

import { addPendingListing, addSeller, connect } from './database';
import { CATALOG_ADMIN, collectProblems, signInFirstTime } from './staff';

import type { Page } from '@playwright/test';
import type { Client } from 'pg';

const API = 'http://127.0.0.1:3190/v1';
interface Category {
  slug: string;
  name: string;
  attributes: { key: string; label: string; required: boolean; options?: { value: string }[] }[];
  children: Category[];
}

let db: Client;
let page: Page;
let problems: string[];

test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ browser }) => {
  db = await connect();
  page = await browser.newPage();
  problems = collectProblems(page);
  await page.goto('/');
  await signInFirstTime(page, CATALOG_ADMIN.phone);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
});
test.afterAll(async () => {
  await page.close();
  await db.end();
});

/** What the apps get. */
async function publicCategory(slug: string): Promise<Category | undefined> {
  const response = await page.request.get(`${API}/categories?locale=en`);
  const { categories } = (await response.json()) as { categories: Category[] };
  const all = (tree: Category[]): Category[] => tree.flatMap((c) => [c, ...all(c.children)]);
  return all(categories).find((category) => category.slug === slug);
}
const searchStatus = async (query: string) =>
  (await page.request.get(`${API}/listings?${query}`)).status();
const dialog = () => page.getByRole('dialog');
/** The page works only once its script runs. */
const openDialog = (button: string) =>
  expect(async () => {
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(dialog()).toBeVisible({ timeout: 1_000 });
  }).toPass();

test('a field added to Laptops is in the apps and the search at once', async () => {
  expect((await publicCategory('laptops'))?.attributes.map(({ key }) => key)).not.toContain(
    'touch_screen',
  );
  await page.goto('/catalog');
  await expect(async () => {
    await page.getByRole('button', { name: /^Laptops/ }).click();
    await expect(page.getByRole('form', { name: 'Laptops' })).toBeVisible({ timeout: 1_000 });
  }).toPass();

  await openDialog('Add a field');
  await dialog().getByLabel('Somali', { exact: true }).fill('Shaashad taabasho');
  await dialog().getByLabel('English', { exact: true }).fill('Touch screen');
  await dialog().getByLabel('Key', { exact: true }).fill('touch_screen');
  await dialog().getByLabel('Search filter').check();
  await dialog().getByLabel('Choice 1 in Somali').fill('Haa');
  await dialog().getByLabel('Choice 1 in English').fill('Yes');
  await dialog().getByLabel('Key of choice 1').fill('yes');
  const preview = dialog().getByRole('region', { name: 'Preview' });
  await preview.getByLabel('Touch screen').selectOption('Yes');
  await expect(preview.getByRole('status')).toHaveText('Accepted');
  await dialog().getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved: Shaashad taabasho')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Fields of the posting form' }).getByText('Touch screen'),
  ).toBeVisible();

  expect((await publicCategory('laptops'))?.attributes.at(-1)).toMatchObject({
    key: 'touch_screen',
    label: 'Touch screen',
    required: false,
    options: [{ value: 'yes', label: 'Yes' }],
  });
  expect(await searchStatus('category=laptops&attrs[touch_screen]=yes')).toBe(200);
  expect(await searchStatus('category=laptops&attrs[touch_screen]=maybe')).toBe(400);
});

test('a used field is removed only after a warning', async () => {
  const seller = await addSeller(db, 'Seller of laptops');
  const { listingId, caseId } = await addPendingListing(db, seller, 'Laptop with a touch screen');
  await db.query(
    `UPDATE listings SET attributes = '{"touch_screen":"yes"}',
       category_id = (SELECT id FROM categories WHERE slug = 'laptops') WHERE id = $1`,
    [listingId],
  );
  // The moderation tests count the queue.
  await db.query('DELETE FROM moderation_cases WHERE id = $1', [caseId]);
  await openDialog('Delete: Touch screen');
  await dialog().getByRole('button', { name: 'Delete' }).click();
  await expect(dialog().getByRole('alert')).toContainText('1 listings have it, 0 of them online');
  await dialog().getByRole('button', { name: 'Remove anyway' }).click();
  await expect(page.getByText('Deleted: Touch screen')).toBeVisible();
  expect((await publicCategory('laptops'))?.attributes.map(({ key }) => key)).not.toContain(
    'touch_screen',
  );
});

test('a new city opens for listings', async () => {
  await page.goto('/locations');
  await openDialog('New region');
  for (const language of ['Somali', 'English', 'Arabic']) {
    await dialog().getByLabel(language, { exact: true }).fill('Mudug');
  }
  await dialog().getByRole('button', { name: 'Save' }).click();
  const region = page.getByRole('region', { name: 'Mudug' });
  await region.getByRole('button', { name: 'New city' }).click();
  for (const language of ['Somali', 'English', 'Arabic']) {
    await dialog().getByLabel(language, { exact: true }).fill('Galkayo');
  }
  await dialog().getByRole('button', { name: 'Save' }).click();
  await region.getByRole('switch', { name: 'Open for listings: Galkayo' }).click();
  await dialog().getByRole('button', { name: 'Open' }).click();
  await expect(region.getByText('Open', { exact: true })).toBeVisible();
  const response = await page.request.get(`${API}/locations`);
  expect(await response.text()).toMatch(/"slug":"galkayo"[^}]*"isLaunchCity":true/);
});

test('a banned term is tried, saved and found', async () => {
  await page.goto('/banned-terms');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/locale=en/);
  await openDialog('Add a term');
  await dialog().getByLabel('Term', { exact: true }).fill('miracle cure');
  await dialog().getByLabel('Sample text').fill('A Miracle  cure for everything');
  await dialog().getByRole('button', { name: 'Test' }).click();
  await expect(dialog().getByText(/would go to a moderator/)).toBeVisible();
  await dialog().getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('main').getByText('miracle cure', { exact: true })).toBeVisible();
  await page.getByLabel('Sample text').fill('This miracle cure works');
  await page.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByText('Found: miracle cure')).toBeVisible();
});

test('the audit log has all of it', async () => {
  await page.goto('/audit-log');
  const rows = page.getByRole('row');
  await expect(rows.filter({ hasText: 'Field removed' })).toContainText('Catalog Admin');
  await expect(rows.filter({ hasText: 'Banned term added' })).toBeVisible();
  await page.getByLabel('What').selectOption('Place changed');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect(page).toHaveURL(/action=catalog.place_updated/);
  await expect(rows).toHaveCount(2);
  await rows.last().getByText('Show').click();
  await expect(rows.last()).toContainText('"isLaunchCity": true');
});

test('the dashboard counts', async () => {
  await page.goto('/?days=30');
  await expect(page.getByRole('figure', { name: 'New listings per day' })).toBeVisible();
  await expect(page.getByRole('row', { name: /^console \(sms\)/ })).toBeVisible();
  await expect(page.getByText('Approval rate')).toBeVisible();
  // Only the warning about the used field.
  expect(problems).toEqual([expect.stringContaining('409')]);
});
