import sharp from 'sharp';

import type { Locale } from '@celis/i18n';
import { APP_MESSAGES } from '@celis/i18n/app';

import { phonePhoto } from '../src/test/photo';

import { connect } from './database';
import { expect, test } from './fixtures';
import { collectProblems, signUp } from './visitor';

import type { CDPSession, Page } from '@playwright/test';
import type pg from 'pg';

/** Blueprint §1.4: "Typical 4 MB photo → 250–400 KB". */
const MAX_PHOTO_BYTES = 400_000;
const FURNITURE = { so: 'Fanishar', en: 'Furniture', ar: 'الأثاث' };

let db: pg.Client;
const made = new Map<number, Buffer>();
/** Made when a test needs them, one by one: each takes a lot of memory. */
async function photosOf(...seeds: number[]): Promise<Buffer[]> {
  for (const seed of seeds) if (!made.has(seed)) made.set(seed, await phonePhoto(seed));
  return seeds.flatMap((seed) => made.get(seed) ?? []);
}
test.beforeAll(async () => {
  db = await connect();
});
test.afterAll(async () => {
  await db.end();
});

const filesOf = (some: Buffer[]) =>
  some.map((buffer, i) => ({ name: `IMG_${String(i)}.jpg`, mimeType: 'image/jpeg', buffer }));
const cards = (page: Page, status = '') =>
  page.locator(`[data-photo-id]${status && `[data-status="${status}"]`}`);

/** The page works only once its script runs. */
async function openPost(page: Page, locale: Locale): Promise<void> {
  await page.goto(`/${locale}/post`);
  await expect(page.getByLabel(APP_MESSAGES[locale].sell.addPhotos)).toBeAttached();
}
const addPhotos = (page: Page, locale: Locale, some: Buffer[]) =>
  page.getByLabel(APP_MESSAGES[locale].sell.addPhotos).setInputFiles(filesOf(some));

/** From the photos to the review. Needs no network. */
async function fillIn(page: Page, locale: Locale, title: string, price: string): Promise<void> {
  const { sell, conditions } = APP_MESSAGES[locale];
  const next = page.getByRole('button', { name: sell.next, exact: true });
  const heading = page.getByRole('heading', { level: 1 });
  await next.click();
  await expect(heading).toHaveText(sell.steps.category);
  await page.getByRole('button', { name: FURNITURE[locale] }).click();
  await expect(heading).toHaveText(sell.steps.details);
  await page.getByLabel(sell.titleLabel).fill(title);
  await page
    .getByLabel(sell.description, { exact: true })
    .fill(`${title}. Solid, clean, no scratches.`);
  await next.click();
  await page.getByLabel(sell.price).fill(price);
  await page.getByRole('radio', { name: conditions.good, exact: true }).check();
  await next.click();
  // The only launch city is chosen already.
  await expect(page.getByLabel(sell.city).locator('option:checked')).toHaveText(/\S/);
  await expect(page.getByLabel(sell.city)).not.toHaveValue('');
  await next.click();
  await expect(heading).toHaveText(sell.steps.contact);
  await next.click();
  await expect(heading).toHaveText(sell.steps.review);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}
const publish = (page: Page, locale: Locale) =>
  page.getByRole('button', { name: APP_MESSAGES[locale].sell.publish, exact: true }).click();

const network = async (page: Page): Promise<CDPSession> => {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  return session;
};
const setNetwork = (session: CDPSession, offline: boolean, uploadThroughput = -1) =>
  session.send('Network.emulateNetworkConditions', {
    offline,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput,
  });

const listingsOf = async (phone: string) => {
  const { rows } = await db.query<{ title: string; status: string; hashes: string[] }>(
    `SELECT listing.title, listing.status::text, array(
       SELECT trim(media.sha256) FROM listing_media link JOIN media ON media.id = link.media_id
       WHERE link.listing_id = listing.id ORDER BY link.position) AS hashes
     FROM listings listing JOIN user_identities identity ON identity.user_id = listing.seller_id
     WHERE identity.value_normalized = $1 ORDER BY listing.created_at`,
    [phone],
  );
  return rows;
};

/** The draft in the browser, with the photos as they are uploaded. */
async function readDraft(page: Page) {
  const found = await page.evaluate(
    () =>
      new Promise<{
        title: string;
        photos: { sha256: string | null; from: number | null; base64: string }[];
      }>((resolve, reject) => {
        const request = indexedDB.open('celis-selling');
        request.onerror = () => {
          reject(new Error('No drafts'));
        };
        request.onsuccess = () => {
          const all = request.result.transaction('drafts').objectStore('drafts').getAll();
          all.onsuccess = async () => {
            request.result.close();
            const [stored] = all.result as {
              draft: {
                form: { title: string };
                photos: { blob: Blob; sha256: string | null; originalBytes: number | null }[];
              };
            }[];
            const read = (stored?.draft.photos ?? []).map(
              async ({ blob, sha256, originalBytes }) => {
                const bytes = new Uint8Array(await blob.arrayBuffer());
                let text = '';
                for (const byte of bytes) text += String.fromCharCode(byte);
                return { sha256, from: originalBytes, base64: btoa(text) };
              },
            );
            resolve({ title: stored?.draft.form.title ?? '', photos: await Promise.all(read) });
          };
        };
      }),
  );
  return {
    title: found.title,
    photos: found.photos.map(({ base64, ...rest }) => ({
      ...rest,
      bytes: Buffer.from(base64, 'base64'),
    })),
  };
}

test('en: three photos, online at once, again, edited, sold', async ({ page }, info) => {
  test.setTimeout(240_000);
  const { sell, mine } = APP_MESSAGES.en;
  await signUp(page, 'en', '61 235 0001');
  // Not new any more: goes online without a review.
  await db.query(
    `UPDATE users SET created_at = now() - interval '30 days', trust_score = 60
     WHERE id = (SELECT user_id FROM user_identities WHERE value_normalized = '+252612350001')`,
  );
  const problems = collectProblems(page);

  await openPost(page, 'en');
  await page.getByRole('button', { name: sell.next, exact: true }).click();
  await expect(page.getByText(sell.problems.photosNeeded)).toBeVisible();
  await addPhotos(page, 'en', await photosOf(1, 2, 3));
  await expect(cards(page, 'ready')).toHaveCount(3, { timeout: 60_000 });

  // What was really sent: small, upright pixels and nothing else of the file.
  await expect.poll(async () => (await readDraft(page)).photos.length).toBe(3);
  const { photos: sent } = await readDraft(page);
  for (const [i, { bytes, from }] of sent.entries()) {
    const metadata = await sharp(bytes).metadata();
    const report = `photo ${String(i + 1)}: ${String(from)} → ${String(bytes.length)} bytes, ${metadata.format} ${String(metadata.width)}×${String(metadata.height)}`;
    info.annotations.push({ type: 'compression', description: report });
    // eslint-disable-next-line no-console -- the number is part of the result
    console.log(report);
    expect(from).toBeGreaterThan(3_500_000);
    expect(bytes.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(Math.max(metadata.width, metadata.height)).toBe(1600);
    expect(metadata.exif).toBeUndefined();
    expect(bytes.includes('Tecno')).toBe(false);
  }

  // The third becomes the cover; then the second place is dragged to the third.
  const [first, second, third] = sent.map(({ sha256 }) => sha256);
  await page.getByRole('button', { name: sell.makeCover.replace('{number}', '3') }).click();
  const handle = page.locator('[data-handle]').nth(1);
  const target = cards(page).nth(2);
  await handle.scrollIntoViewIfNeeded();
  await handle.hover();
  await page.mouse.down();
  await target.hover({ force: true });
  await page.mouse.up();

  const title = 'Solid wooden table with four chairs';
  await fillIn(page, 'en', title, '120');
  await publish(page, 'en');
  await expect(page.locator('[data-outcome="active"]')).toContainText(sell.liveTitle);
  expect(await listingsOf('+252612350001')).toEqual([
    { title, status: 'active', hashes: [third, second, first] },
  ]);
  await page.getByRole('link', { name: sell.seeListing }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);

  // The same once more: refused, with the way to the one that is there.
  await openPost(page, 'en');
  await addPhotos(page, 'en', await photosOf(1));
  await expect(cards(page, 'ready')).toHaveCount(1);
  await fillIn(page, 'en', title, '120');
  await publish(page, 'en');
  await expect(page.getByText(sell.refusals.DUPLICATE_LISTING)).toBeVisible();
  await page.getByRole('link', { name: sell.renewInstead }).click();
  await expect(page.getByText(mine.alreadyHere)).toBeVisible();
  const listing = page.getByTestId('my-listings').getByRole('article');
  await expect(listing).toContainText('3 renewals left');
  // 30 days are left: too early.
  await expect(listing.getByRole('button', { name: mine.renew })).toBeDisabled();

  await listing.getByRole('button', { name: mine.bump }).click();
  await expect(listing.getByRole('button', { name: mine.bump })).toBeDisabled();

  // A lower price needs no review. Another category does, and says so before.
  await listing.getByRole('link', { name: mine.edit }).click();
  await page
    .getByRole('button', { name: sell.changeStep.replace('{name}', sell.steps.category) })
    .click();
  await expect(page.getByText(sell.categoryWarning)).toBeVisible();
  await page.getByRole('button', { name: sell.back }).click();
  await page
    .getByRole('button', { name: sell.changeStep.replace('{name}', sell.steps.price) })
    .click();
  await page.getByLabel(sell.price).fill('99');
  await page.getByRole('button', { name: sell.done, exact: true }).click();
  await page.getByRole('button', { name: sell.saveChanges }).click();
  await expect(page.locator('[data-outcome="active"]')).toBeVisible();

  await page.getByRole('link', { name: sell.myListings }).click();
  await expect(listing).toContainText('99');
  await listing.getByRole('button', { name: mine.markSold }).click();
  await page.getByRole('dialog').getByRole('button', { name: mine.markSold }).click();
  await expect(page.getByText(mine.emptyTitle)).toBeVisible();
  await page.getByRole('link', { name: mine.tabs.sold }).click();
  await expect(listing).toHaveAttribute('data-status', 'sold');
  expect((await listingsOf('+252612350001')).map(({ status }) => status)).toContain('sold');
  // 409: the duplicate.
  expect(problems.filter((text) => !text.includes('status of 409'))).toEqual([]);
});

test('so: the connection breaks in the middle of the uploads, and comes back', async ({ page }) => {
  test.setTimeout(180_000);
  const { sell, mine } = APP_MESSAGES.so;
  await signUp(page, 'so', '61 235 0002');
  await openPost(page, 'so');
  const cdp = await network(page);
  const photos = await photosOf(1, 2, 3);
  // A photo takes several seconds.
  await setNetwork(cdp, false, 60_000);
  await addPhotos(page, 'so', photos);
  await expect
    .poll(
      () =>
        page
          .locator('progress')
          .evaluateAll((all) => all.some((one) => (one as HTMLProgressElement).value > 0)),
      {
        timeout: 60_000,
      },
    )
    .toBe(true);
  await setNetwork(cdp, true);
  await expect(cards(page, 'waiting')).toHaveCount(3, { timeout: 60_000 });

  // The seller goes on meanwhile.
  const title = 'Miis alwaax ah oo aad u adag';
  await fillIn(page, 'so', title, '75');
  await publish(page, 'so');
  await expect(page.getByTestId('publishing')).toContainText('0 ee 3');
  expect(await listingsOf('+252612350002')).toEqual([]);

  await setNetwork(cdp, false);
  // A new seller: somebody looks at it first.
  await expect(page.locator('[data-outcome="pending_review"]')).toContainText(sell.reviewTitle, {
    timeout: 60_000,
  });
  const listings = await listingsOf('+252612350002');
  expect(listings).toMatchObject([{ title, status: 'pending_review' }]);
  expect(listings[0]?.hashes).toHaveLength(3);
  await page.getByRole('link', { name: sell.myListings }).click();
  await page.getByRole('link', { name: mine.tabs.review }).click();
  await expect(page.getByTestId('my-listings')).toContainText(title);
});

test('ar: closed while it waits for the network, goes on when it is opened again', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const { sell } = APP_MESSAGES.ar;
  await signUp(page, 'ar', '61 235 0003');
  await openPost(page, 'ar');
  await addPhotos(page, 'ar', await photosOf(1));
  await expect(cards(page, 'ready')).toHaveCount(1);

  // Halfway through, a reload loses nothing.
  await page.getByRole('button', { name: sell.next, exact: true }).click();
  await page.getByRole('button', { name: FURNITURE.ar }).click();
  await page.getByLabel(sell.titleLabel).fill('طاولة خشبية');
  await expect(page.getByTestId('saving')).toHaveText(sell.savedHere);
  await expect.poll(async () => (await readDraft(page)).title).toBe('طاولة خشبية');
  await page.reload();
  await expect(page.getByText(sell.resumed)).toBeVisible();
  await expect(page.getByLabel(sell.titleLabel)).toHaveValue('طاولة خشبية');
  for (const step of [sell.steps.category, sell.steps.photos]) {
    await page.getByRole('button', { name: sell.back, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(step);
  }

  const cdp = await network(page);
  await setNetwork(cdp, true);
  const title = 'طاولة خشبية بحالة ممتازة';
  await fillIn(page, 'ar', title, '60');
  await publish(page, 'ar');
  await expect(page.getByTestId('publishing')).toContainText(sell.waitingNetwork);
  await page.close();
  expect(await listingsOf('+252612350003')).toEqual([]);

  const again = await context.newPage();
  await again.goto('/ar/post');
  await expect(again.locator('[data-outcome="pending_review"]')).toBeVisible({ timeout: 60_000 });
  expect(await listingsOf('+252612350003')).toMatchObject([{ title, status: 'pending_review' }]);
});

test('en: refused, with the reason and a way to change it', async ({ page }) => {
  const { sell } = APP_MESSAGES.en;
  await signUp(page, 'en', '61 235 0004');
  await openPost(page, 'en');
  await addPhotos(page, 'en', await photosOf(2));
  await expect(cards(page, 'ready')).toHaveCount(1);
  const title = 'Old rifle in good condition';
  await fillIn(page, 'en', title, '60');
  await publish(page, 'en');
  const outcome = page.locator('[data-outcome="rejected"]');
  await expect(outcome).toContainText(sell.rejectedTitle);
  await page.getByRole('link', { name: sell.rejectedEdit }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(sell.steps.review);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});
