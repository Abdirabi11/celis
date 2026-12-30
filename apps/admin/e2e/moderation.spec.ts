import { expect, test } from '@playwright/test';

import {
  addAppeal,
  addPendingListing,
  addSeller,
  addUserReport,
  connect,
  userId,
} from './database';
import { collectProblems, QUEUE_MODERATOR, QUEUE_SENIOR, signInFirstTime } from './staff';

import type { SeededListing } from './database';
import type { Page } from '@playwright/test';
import type { Client } from 'pg';

/** One grey pixel, for every photo. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mOsrwcAAYkBCFwgQ6kAAAAASUVORK5CYII=',
  'base64',
);

let db: Client;
test.beforeAll(async () => {
  db = await connect();
});
test.afterAll(() => db.end());

const keys = (page: Page, ...pressed: string[]) =>
  pressed.reduce((before, key) => before.then(() => page.keyboard.press(key)), Promise.resolve());

/** The audit log about these entries, oldest first. */
async function audit(entityIds: string[], action: string) {
  const { rows } = await db.query<{ entity_id: string; actor: string; diff: unknown }>(
    `SELECT a.entity_id, u.display_name AS actor, a.diff
       FROM audit_log a JOIN users u ON u.id = a.actor_id
      WHERE a.action = $1 AND a.entity_id = ANY($2) ORDER BY a.id`,
    [action, entityIds],
  );
  return rows;
}
async function statuses(listings: SeededListing[]): Promise<(string | undefined)[]> {
  const { rows } = await db.query<{ id: string; status: string }>(
    'SELECT id, status FROM listings WHERE id = ANY($1)',
    [listings.map(({ listingId }) => listingId)],
  );
  return listings.map(({ listingId }) => rows.find(({ id }) => id === listingId)?.status);
}

test.describe('a moderator', () => {
  test.describe.configure({ mode: 'serial' });
  let page: Page;
  let problems: string[];
  let seller: string;
  const heading = () => page.getByRole('main').getByRole('heading', { level: 2 });
  const approve = () => page.getByRole('button', { name: /^Approve/ });

  test.beforeAll(async ({ browser }) => {
    seller = await addSeller(db, 'Seller of phones');
    page = await browser.newPage();
    problems = collectProblems(page);
    await page.route('http://media.test/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL }),
    );
    await page.goto('/');
    await signInFirstTime(page, QUEUE_MODERATOR.phone);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  });
  test.afterAll(() => page.close());

  test('approves 3 listings and rejects 1', async () => {
    const listings: SeededListing[] = [];
    for (const n of [1, 2, 3, 4]) {
      listings.push(await addPendingListing(db, seller, `First phone ${String(n)}`));
    }
    await page.goto('/queue');
    await expect(page.getByTestId('queue-count')).toHaveText('4 waiting');
    await page.getByRole('button', { name: 'First phone 1' }).click();

    for (const n of [1, 2, 3]) {
      await expect(heading()).toHaveText(`First phone ${String(n)}`);
      await expect(page.getByRole('img', { name: 'Photo 1 of 1' })).toBeVisible();
      await approve().click();
      await expect(page.getByText(`Approved: First phone ${String(n)}`)).toBeVisible();
    }
    await expect(heading()).toHaveText('First phone 4');
    await page.getByRole('button', { name: /^Reject/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Choose a reason.');
    await dialog.getByRole('radio', { name: /Poor photos/ }).check();
    await expect(page.getByTestId('seller-message')).toContainText('First phone 4');
    await dialog.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText('Rejected: First phone 4')).toBeVisible();
    await expect(page.getByText('Nothing is waiting.')).toBeVisible();

    expect(await statuses(listings)).toEqual(['active', 'active', 'active', 'rejected']);
    expect(await decisionsOf(listings)).toEqual(listings.map(() => 'Queue Moderator'));
  });

  test('clears a queue of 20 listings with the keyboard alone', async () => {
    const listings: SeededListing[] = [];
    for (let n = 1; n <= 20; n++) {
      listings.push(await addPendingListing(db, seller, `Phone no. ${String(n)}`));
    }
    await page.goto('/queue');
    await expect(page.getByTestId('queue-count')).toHaveText('20 waiting');
    // The page listens to keys once its scripts have started.
    await expect(async () => {
      await keys(page, '?');
      await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible({
        timeout: 500,
      });
    }).toPass();
    await keys(page, 'Escape', 'j', 'k', 'Enter');

    for (const [index, { title }] of listings.entries()) {
      await expect(heading()).toHaveText(title);
      await expect(approve()).toBeEnabled();
      if (index % 5 === 4) {
        await keys(page, 'r');
        await expect(page.getByRole('dialog')).toBeVisible();
        await keys(page, '7', 'Enter');
      } else {
        await keys(page, 'a');
      }
    }
    await expect(page.getByText('Nothing is waiting.')).toBeVisible();
    await expect(page.getByTestId('queue-count')).toHaveText('0 waiting');

    const expected = listings.map((_, index) => (index % 5 === 4 ? 'rejected' : 'active'));
    await expect.poll(() => statuses(listings)).toEqual(expected);
    expect(await decisionsOf(listings)).toEqual(listings.map(() => 'Queue Moderator'));
  });

  test('gives a skipped case back', async () => {
    const [first] = [
      await addPendingListing(db, seller, 'Skipped phone'),
      await addPendingListing(db, seller, 'Next phone'),
    ];
    await page.goto('/queue');
    await expect(async () => {
      await keys(page, 'Enter');
      await expect(heading()).toHaveText('Skipped phone', { timeout: 500 });
    }).toPass();
    await expect(page.getByText(/Reserved for you until/)).toBeVisible();
    await keys(page, 'j');
    await expect(heading()).toHaveText('Next phone');
    await expect
      .poll(async () => (await audit([first.caseId], 'moderation.case_released')).length)
      .toBe(1);
    expect(await audit([first.caseId], 'moderation.case_claimed')).toHaveLength(1);
  });

  test('sees appeals, but not those against own decisions', async () => {
    const own = await userId(db, 'Queue Moderator');
    const other = await userId(db, 'Queue Senior');
    await addAppeal(db, seller, own, 'I rejected this');
    await addAppeal(db, seller, other, 'Somebody else rejected this');
    await page.goto('/appeals');
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('article')).toHaveAccessibleName('Somebody else rejected this');
    await page.goto('/queue?source=appeal');
    await expect(page.getByTestId('queue-count')).toHaveText('1 waiting');
  });

  test('finds every other action in the audit log too', async () => {
    const dialog = page.getByRole('dialog');
    const actor = [{ actor: 'Queue Moderator' }];
    const [reported, closed] = [
      await addSeller(db, 'Reported seller'),
      await addSeller(db, 'Harmless seller'),
    ];

    await test.step('answering a report', async () => {
      const { reportId } = await addUserReport(db, seller, reported);
      await page.goto('/reports');
      const card = page.getByRole('article', { name: 'Reported seller' });
      await expect(card.getByTestId('reliability')).toHaveText('First report');
      await card.getByRole('button', { name: 'Uphold' }).click();
      await expect(page.getByText('Report upheld')).toBeVisible();
      expect(await audit([reportId], 'moderation.report_resolved')).toMatchObject(actor);
    });

    await test.step('stopping somebody from posting', async () => {
      await page.goto(`/users/${reported}`);
      await page.getByRole('button', { name: 'Stop posting' }).click();
      await keys(page, '8');
      await dialog.getByLabel('Days').fill('7');
      await dialog.getByLabel('Note for colleagues').fill('Many reports');
      await dialog.getByRole('button', { name: 'Stop posting' }).click();
      await expect(page.getByText('Posting stopped for Reported seller')).toBeVisible();
      expect(await audit([reported], 'moderation.user_status_changed')).toMatchObject(actor);
    });

    await test.step('closing a case', async () => {
      const { caseId } = await addUserReport(db, seller, closed);
      await page.goto(`/queue?source=report&case=${caseId}`);
      await page.getByRole('button', { name: /^Nothing wrong/ }).click();
      await dialog.getByLabel('Note for colleagues').fill('A joke');
      await dialog.getByRole('button', { name: 'Nothing wrong' }).click();
      await expect(page.getByText('Case closed')).toBeVisible();
      expect(await audit([caseId], 'moderation.case_closed')).toMatchObject(actor);
    });

    await test.step('answering an appeal', async () => {
      await page.goto('/appeals');
      await page.getByRole('button', { name: 'Reject', exact: true }).click();
      await dialog.getByLabel('Note for colleagues').fill('Same photos');
      await dialog.getByRole('button', { name: 'Reject' }).click();
      await expect(page.getByText('Appeal rejected')).toBeVisible();
      await expect(page.getByText('No appeals for you.')).toBeVisible();
      const { rows } = await db.query<{ actor: string }>(
        `SELECT u.display_name AS actor FROM audit_log a JOIN users u ON u.id = a.actor_id
          WHERE a.action = 'moderation.appeal_decided'`,
      );
      expect(rows).toEqual(actor);
    });

    await test.step('removing a listing from its own page', async () => {
      const listing = await addPendingListing(db, reported, 'Forbidden phone');
      await page.goto(`/listings/${listing.listingId}`);
      await page.getByRole('button', { name: /^Remove/ }).click();
      await expect(dialog).toContainText('strike 1 of 3');
      await keys(page, '1', 'Enter');
      await expect(page.getByText('Removed: Forbidden phone')).toBeVisible();
      expect(await statuses([listing])).toEqual(['removed']);
      expect(await decisionsOf([listing])).toEqual(['Queue Moderator']);
    });
  });

  test('cannot ban', async () => {
    await page.goto(`/users/${seller}`);
    const actions = page.getByRole('group', { name: 'Actions' });
    await expect(actions.getByRole('button')).toHaveText(['Stop posting']);
    expect(problems).toEqual([]);
  });

  /** Who decided each listing, by the audit log. */
  async function decisionsOf(listings: SeededListing[]) {
    const rows = await audit(
      listings.flatMap(({ listingId, caseId }) => [listingId, caseId]),
      'moderation.listing_decided',
    );
    return rows.map(({ actor }) => actor);
  }
});

test('a senior moderator bans somebody, and lifts it again', async ({ page }) => {
  const problems = collectProblems(page);
  const id = await addSeller(db, 'Seller of nothing');
  await page.goto(`/users/${id}`);
  await signInFirstTime(page, QUEUE_SENIOR.phone);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seller of nothing');
  const status = page.getByTestId('user-status');

  await page.getByRole('button', { name: 'Ban', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Ban', exact: true });
  await dialog.getByRole('radio', { name: /Suspected scam/ }).check();
  await confirm.click();
  await expect(dialog.getByRole('alert')).toHaveText([
    'Write a note.',
    'Confirm that this is the right person.',
  ]);
  await dialog.getByLabel('Note for colleagues').fill('Took deposits for phones');
  await dialog.getByRole('checkbox').check();
  await confirm.click();
  await expect(page.getByText('Seller of nothing is banned')).toBeVisible();
  await expect(page.getByText('Recorded in the audit log.')).toBeVisible();
  await expect(status).toHaveText('Banned');
  await expect(page.getByText('“Took deposits for phones”')).toBeVisible();

  await page.getByRole('button', { name: 'Lift restriction' }).click();
  await dialog.getByLabel('Note for colleagues').fill('Wrong person');
  await dialog.getByRole('button', { name: 'Lift restriction' }).click();
  await expect(page.getByText('Restriction lifted for Seller of nothing')).toBeVisible();
  await expect(status).toHaveText('Active');

  expect(await audit([id], 'moderation.user_status_changed')).toMatchObject([
    { actor: 'Queue Senior', diff: { to: 'banned' } },
    { actor: 'Queue Senior', diff: { to: 'active' } },
  ]);
  expect(problems).toEqual([]);
});
